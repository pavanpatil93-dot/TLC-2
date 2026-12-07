import "server-only";

export async function sendAdminAlert(key: string, subject: string, text: string) {
  const apiKey = process.env.TLC_RESEND_API_KEY;
  const to = process.env.TLC_ADMIN_ALERT_TO;
  const from = process.env.TLC_ADMIN_ALERT_FROM;
  if (!apiKey || !to || !from) return false;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(5000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function adminSiteUrl() {
  return "https://www.theleasingcompany.in";
}
