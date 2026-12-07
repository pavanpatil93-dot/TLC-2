import "server-only";
import { google } from "googleapis";

export async function readMasterInventory(tabs: readonly string[]) {
  const spreadsheetId = process.env.TLC_MASTER_SHEET_ID;
  const email = process.env.TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.TLC_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!spreadsheetId || !email || !key) throw new Error('Master Sheet connection unavailable');

  const auth = new google.auth.JWT({ email, key, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const sheets = google.sheets({ version: 'v4', auth });
  const { data } = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: tabs.map((tab) => `'${tab}'!A1:BN`),
    valueRenderOption: 'UNFORMATTED_VALUE'
  }, { timeout: 5000, retry: false });
  if (data.valueRanges?.length !== tabs.length) throw new Error('Incomplete sheet response');
  return data.valueRanges.flatMap(({ values }, index) => {
    const [header, ...rows] = values ?? [];
    const columns = header?.map((name) => String(name ?? '').trim());
    if (!columns?.includes('Unit ID')) throw new Error('Missing unit ID column');
    return rows.flatMap((row, rowIndex) => {
      if (!row.some((value) => String(value ?? '').trim())) return [];
      const record = Object.fromEntries(columns.flatMap((name, column) =>
        name ? [[name, String(row[column] ?? '').trim()]] : []
      ));
      return [Object.assign(record, { tab: tabs[index], sheetRow: rowIndex + 2 })];
    });
  });
}
