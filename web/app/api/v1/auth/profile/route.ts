import { NextResponse } from "next/server";
import { privateNoStore, verifyIdentity, withSubjectTransaction } from "../../../../../lib/server/authorization";
import { adminSiteUrl, sendAdminAlert } from "../../../../../lib/server/admin-email";
import { safeText } from "../../../../../lib/server/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: privateNoStore });
  if (process.env.TLC_STAFF_SIGN_IN === "enabled" && process.env.TLC_PUBLIC_ONBOARDING !== "enabled") {
    return reply({ error: "New public profiles are currently unavailable." }, 503);
  }
  const identity = await verifyIdentity(request);
  if (!identity?.email) return reply({ error: "Verified email sign-in is required." }, 401);

  const input = await request.json().catch(() => null);
  const role = safeText(input?.role, 20);
  const name = safeText(input?.name, 120);
  const digits = safeText(input?.mobile, 30).replace(/[\s()-]/g, "");
  const phone = /^[6-9]\d{9}$/.test(digits) ? "+91" + digits : digits;
  const agency = role === "broker" ? safeText(input?.agency, 120) : "";
  const areas = role === "broker" ? safeText(input?.areas, 200) : "";
  if (!["broker", "owner", "client"].includes(role) || name.length < 2 || !/^\+[1-9]\d{7,14}$/.test(phone)) {
    return reply({ error: "Enter your name and a valid mobile number, and choose a role." }, 422);
  }

  try {
    const id = await withSubjectTransaction(identity.subject, async (db) => {
      const inserted = await db.query<{ id: string }>(
        "INSERT INTO tlc.accounts (auth_subject, account_kind, display_name, email, phone_e164, approval_state, agency_name, service_areas) VALUES ($1,$2,$3,$4,$5,'active',$6,$7) ON CONFLICT (auth_subject) DO NOTHING RETURNING id",
        [identity.subject, role, name, identity.email, phone, agency || null, areas || null]
      );
      const id = inserted.rows[0]?.id;
      if (!id) return null;
      await db.query("INSERT INTO tlc.account_roles (account_id, role) VALUES ($1,$2)", [id, role]);
      return id;
    }, true);
    if (!id) return reply({ error: "This email already has a TLC profile. Please sign in again." }, 409);

    const alertDelivered = await sendAdminAlert("profile/" + id, "New TLC " + role + " profile", [
      `Name: ${name}`, `Email: ${identity.email}`, `Mobile: ${phone} (unverified)`,
      agency && `Agency: ${agency}`, areas && `Areas: ${areas}`, `Workspace: ${adminSiteUrl()}/dashboard`
    ].filter(Boolean).join("\n"));
    return reply({ accountId: id, alertDelivered }, 201);
  } catch {
    return reply({ error: "Profile setup is temporarily unavailable." }, 503);
  }
}
