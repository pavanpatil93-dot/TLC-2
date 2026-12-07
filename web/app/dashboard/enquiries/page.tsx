"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SiteHeader from "../../../components/site-header";
import SiteFooter from "../../../components/site-footer";
import { authenticatedFetch } from "../../../lib/auth-client";

type Referral = { brokerId: string; brokerName: string; sharedProperty: string };
type Enquiry = {
  visit_handoff: { contacts: { label: string; url: string }[]; message: string } | null;
  id: string; contact_name: string; contact_phone_e164: string; property_public_ref: string | null;
  requested_location: string | null; requirement: string; status: string;
  web_broker_referrals: Referral[]; web_credited_broker: string | null; web_visit_requested_at: string | null;
};

export default function Enquiries() {
  const [items, setItems] = useState<Enquiry[]>([]);
  const [message, setMessage] = useState("Loading private CRM enquiries…");
  const [canCredit, setCanCredit] = useState(false);
  const [pending, setPending] = useState("");
  const [signInUrl, setSignInUrl] = useState("/login");
  const [signInNeeded, setSignInNeeded] = useState(false);

  useEffect(() => {
    const selected = new URLSearchParams(window.location.search).get("enquiry");
    if (selected) setSignInUrl("/login?enquiry=" + encodeURIComponent(selected));
    void authenticatedFetch("/api/v1/admin/enquiries" + (selected ? "?enquiry=" + encodeURIComponent(selected) : ""))
      .then(async result => {
        const data = await result.json();
        if (!result.ok) throw new Error(data.error || "Private CRM unavailable");
        setItems(data.items);
        setCanCredit(data.canCredit === true);
        setMessage("");
      })
      .catch(error => {
        setSignInNeeded(["LOGIN_REQUIRED", "AUTHENTICATION_REQUIRED"].includes(error.message));
        setMessage("Sign in with your staff account to access enquiries. If you are already signed in, the service may be unavailable.");
      });
  }, []);

  async function credit(item: Enquiry, brokerId: string | null) {
    setPending(item.id);
    setMessage("");
    try {
      const response = await authenticatedFetch("/api/v1/admin/enquiries/referral", {
        method: "PATCH",
        body: JSON.stringify({ enquiryId: item.id, brokerId, previousBrokerId: item.web_credited_broker })
      });
      if (!response.ok) throw new Error("Referral credit could not be saved. Reload the enquiry and try again.");
      setItems(current => current.map(candidate => candidate.id === item.id ? { ...candidate, web_credited_broker: brokerId } : candidate));
      setMessage("Referral decision saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save referral credit.");
    } finally { setPending(""); }
  }

  return <><SiteHeader/><main className="container workspace">
    <div className="workspace-head"><div><h1>Website Enquiries</h1><p>Review enquiries, visit requests and broker referrals.</p></div><Link href="/dashboard" className="btn btn-outline">Workspace</Link></div>
    {message && <div className="empty-note" role="status">{message} {signInNeeded && <Link href={signInUrl}>Staff sign-in</Link>}</div>}
    <div className="workspace-table">
      {items.map(item => {
        const credited = item.web_broker_referrals.find(referral => referral.brokerId === item.web_credited_broker);
        const slot = item.web_visit_requested_at && new Date(item.web_visit_requested_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
        return <div key={item.id} className="workspace-row"><div>
          <strong>{item.contact_name} · {item.requested_location || "Area not given"}</strong>
          <p>{item.requirement}</p><p>{item.property_public_ref || "General requirement"}</p>
          {slot && <p><strong>Requested visit:</strong> {slot} IST · Pending confirmation</p>}
          {item.web_broker_referrals.length > 0 && <div>
            <p><strong>Broker credit:</strong> {credited?.brokerName || "Pending Admin confirmation"}</p>
            <ul>{item.web_broker_referrals.map(referral => <li key={referral.brokerId}>
              {referral.brokerName} · Shared {referral.sharedProperty}{" "}
              {canCredit && credited?.brokerId !== referral.brokerId && <button className="btn btn-outline" type="button" disabled={Boolean(pending)} onClick={() => void credit(item, referral.brokerId)}>Confirm credit</button>}
            </li>)}</ul>
            {canCredit && credited && <button className="btn btn-outline" type="button" disabled={Boolean(pending)} onClick={() => void credit(item, null)}>Clear credit</button>}
          </div>}
        </div><div>
          <a className="btn btn-outline" href={"tel:" + item.contact_phone_e164}>Call client</a>{" "}
          {slot && <a className="btn btn-outline" target="_blank" rel="noopener noreferrer" href={"https://wa.me/" + item.contact_phone_e164.replace(/^\+/, "") + "?text=" + encodeURIComponent(`Hi ${item.contact_name}, TLC received your site visit request for ${item.property_public_ref} on ${slot} IST. We'll check availability and confirm the slot.`)}>WhatsApp client ↗</a>}
          {item.visit_handoff?.contacts.map(contact => <span key={contact.label}>{" "}
            <a className="btn btn-outline" href={contact.url} target="_blank" rel="noopener noreferrer">{contact.label} ↗</a>
          </span>)}
          {item.visit_handoff?.message && <p>{item.visit_handoff.message}</p>}
        </div></div>;
      })}
    </div>
    {!message && !items.length && <div className="empty-note">No private website enquiries received.</div>}
  </main><SiteFooter/></>;
}
