import { NextResponse } from 'next/server';
import { google } from 'googleapis';
import { hasPermission, privateNoStore, resolveVerifiedPrincipal } from '../../../../../lib/server/authorization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const commercialTabs = ['Commercial Lease Inventory', 'Commercial Resale Inventory'];

export async function GET(request: Request) {
  const reply = (body: unknown, status = 200) =>
    NextResponse.json(body, { status, headers: privateNoStore });
  const principal = await resolveVerifiedPrincipal(request);
  if (!principal) return reply({ error: 'Sign in with your staff account to view the full inventory and contacts.' }, 401);
  if (!hasPermission(principal, 'property:read_private')) return reply({ error: 'Staff inventory access is required.' }, 403);

  const spreadsheetId = process.env.TLC_MASTER_SHEET_ID;
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!spreadsheetId || !email || !key) return reply({ error: 'The server-side Master Sheet connection is unavailable.' }, 503);

  try {
    const auth = new google.auth.JWT({ email, key, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
    const sheets = google.sheets({ version: 'v4', auth });
    const { data } = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: commercialTabs.map((tab) => `'${tab}'!A1:BN`),
      valueRenderOption: 'UNFORMATTED_VALUE'
    });
    if (data.valueRanges?.length !== commercialTabs.length) throw new Error('Incomplete sheet response');
    const listings = data.valueRanges.flatMap(({ values }, index) => {
      const [header, ...rows] = values ?? [];
      const columns = header?.map((name) => String(name ?? '').trim());
      if (!columns?.includes('Unit ID')) throw new Error('Missing unit ID column');
      return rows.flatMap((row, rowIndex) => {
        if (!row.some((value) => String(value ?? '').trim())) return [];
        const record = Object.fromEntries(columns.flatMap((name, column) =>
          name ? [[name, String(row[column] ?? '').trim()]] : []
        ));
        return [{ ...record, tab: commercialTabs[index], sheetRow: rowIndex + 2 }];
      });
    });
    return reply({
      listings,
      canEdit: hasPermission(principal, 'property:edit'),
      canPublish: hasPermission(principal, 'property:publish')
    });
  } catch {
    return reply({ error: 'The Master Sheet could not be read.' }, 503);
  }
}
