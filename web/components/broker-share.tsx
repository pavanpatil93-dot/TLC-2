"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authenticatedFetch } from "../lib/auth-client";

const storageKey = "tlc-broker-referrals";

export function cachedBrokerReferrals() {
  try {
    const tokens: unknown = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    return Array.isArray(tokens) ? tokens.filter((item): item is string => typeof item === "string").slice(0, 5) : [];
  } catch { return []; }
}

export default function BrokerShare({ unitCode, verifiedReferral }: { unitCode: string; verifiedReferral?: string }) {
  const [account, setAccount] = useState<"checking" | "visitor" | "broker" | "other">("checking");
  const [message, setMessage] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (verifiedReferral) {
      const tokens = cachedBrokerReferrals();
      try { sessionStorage.setItem(storageKey, JSON.stringify([verifiedReferral, ...tokens.filter(x => x !== verifiedReferral)].slice(0, 5))); }
      catch { /* Direct enquiry links still carry the referral. */ }
    }
    let open = true;
    void authenticatedFetch("/api/v1/auth/me").then(async result => {
      const data = await result.json();
      if (open) setAccount(result.ok ? data.account?.kind === "broker" ? "broker" : "other" : "visitor");
    }).catch(() => { if (open) setAccount("visitor"); });
    return () => { open = false; };
  }, [verifiedReferral]);

  async function prepareShare() {
    setBusy(true);
    setMessage("");
    try {
      const response = await authenticatedFetch("/api/v1/referrals", { method: "POST", body: JSON.stringify({ unitCode }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setWhatsapp(result.whatsappUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not prepare the WhatsApp draft.");
    } finally { setBusy(false); }
  }

  if (account === "checking" || account === "other") return null;
  return <div className="space-y-2">
    {account === "visitor" && <Link className="btn btn-outline" href={"/login?share=" + encodeURIComponent(unitCode)}>Broker sign-in to share with your name</Link>}
    {account === "broker" && (whatsapp
      ? <a className="btn btn-outline" href={whatsapp} target="_blank" rel="noopener noreferrer">Open WhatsApp draft ↗</a>
      : <button className="btn btn-outline" type="button" disabled={busy} onClick={() => void prepareShare()}>{busy ? "Preparing…" : "Share with Client"}</button>)}
    {message && <p role="status">{message}</p>}
  </div>;
}
