"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import SiteHeader from "../../../components/site-header";
import SiteFooter from "../../../components/site-footer";
import { authenticatedFetch } from "../../../lib/auth-client";

type Submission = {
  id: string;
  state: string;
  created_at: string;
  proposed_values: Record<string, unknown>;
  published_key?: string;
};

const stateLabels: Record<string, string> = {
  approved: "Approved for publishing", submitted: "Awaiting review", under_review: "In review",
  returned: "Returned for corrections", rejected: "Rejected"
};
import type { SubmissionAttachment } from "../../../lib/submission-media";

const residential = ["apartment", "penthouse", "villa", "bungalow", "residential_plot"];

function publicLink(key: string) {
  return `/property/${encodeURIComponent(key.slice(key.indexOf(":") + 1))}`;
}

export default function Submissions() {
  const [focusId, setFocusId] = useState("");
  const [items, setItems] = useState<Submission[]>([]);
  const [status, setStatus] = useState("Loading submissions…");
  const [canReview, setCanReview] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [canPublishResidential, setCanPublishResidential] = useState(false);
  const [publisher, setPublisher] = useState("");
  const [busyId, setBusyId] = useState("");
  const [evidence, setEvidence] = useState("");
  const [verified, setVerified] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  async function downloadAttachment(submissionId: string, object: string) {
    setActionMessage("");
    try {
      const response = await authenticatedFetch("/api/v1/submissions/media", {
        method: "POST", body: JSON.stringify({ submissionId, object })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Attachment unavailable.");
      window.location.assign(data.url);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Could not download the attachment.");
    }
  }

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("submission");
    setFocusId(id || "");
    authenticatedFetch(`/api/v1/submissions${id ? `?submission=${encodeURIComponent(id)}` : ""}`).then(async (response) => {
      const data = await response.json();
      if (!response.ok) {
        setStatus(response.status === 403 ? "Your account cannot view these submissions." : "The submissions list is temporarily unavailable.");
        return;
      }
      setItems(data.items || []);
      setCanReview(data.canReview === true);
      setCanPublish(data.canPublish === true);
      setCanPublishResidential(data.canPublishResidential === true);
      setStatus("");
    }).catch((error) => setStatus(error instanceof Error && error.message === "LOGIN_REQUIRED"
      ? "Sign in to view property submissions." : "The submissions list is temporarily unavailable."));
  }, []);

  async function returnForCorrection(id: string) {
    const reason = window.prompt("What details should be corrected?");
    if (!reason || reason.trim().length < 6) return;
    setBusyId(id);
    setActionMessage("");
    try {
      const response = await authenticatedFetch(`/api/v1/submissions/${encodeURIComponent(id)}`, {
        method: "PATCH", body: JSON.stringify({ state: "returned", reason })
      });
      if (!response.ok) throw new Error();
      setItems((old) => old.map((item) => item.id === id ? { ...item, state: "returned" } : item));
      setActionMessage("Returned for corrections.");
    } catch {
      setActionMessage("The review could not be saved. Try again.");
    } finally {
      setBusyId("");
    }
  }

  function openReview(id: string) {
    setPublisher(id);
    setVerified(false);
    setEvidence("");
    setActionMessage("");
  }

  async function publish(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    if (busyId || !verified || evidence.trim().length < 3) return;
    setBusyId(id);
    setActionMessage("");
    try {
      const response = await authenticatedFetch(`/api/v1/submissions/${encodeURIComponent(id)}/publish`, {
        method: "POST", body: JSON.stringify({ verified, evidenceReference: evidence })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setItems((old) => old.map((item) => item.id === id ? { ...item, state: "approved", published_key: data.propertyCode } : item));
      setPublisher("");
      setActionMessage("Published to the website.");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Publishing could not be confirmed. Try again.");
    } finally {
      setBusyId("");
    }
  }

  return <><SiteHeader/><main className="container workspace">
    <div className="workspace-head"><div><h1>Property submissions</h1><p>Check the listing details before publishing.</p></div><Link href="/dashboard" className="btn btn-outline">Workspace</Link></div>
    {status && <div className="empty-note" role="status">{status} <Link href="/staff">TLC staff sign-in</Link></div>}
    {!status && items.length === 0 && <p className="empty-note">No submissions to display.</p>}
    {actionMessage && <p className="form-status" role="status">{actionMessage}</p>}
    <div className="workspace-table">{items.map((item) => {
      const attachments = Array.isArray(item.proposed_values.attachments)
        ? item.proposed_values.attachments as SubmissionAttachment[] : [];
      const itemIsResidential = residential.includes(String(item.proposed_values.assetType));
      const reviewable = ["submitted", "under_review", "returned"].includes(item.state);
      const publishable = canPublish && !item.published_key && (reviewable || item.state === "approved") && (!itemIsResidential || canPublishResidential);
      return <div className="property-editor submission-review" key={item.id}>
        <h2>{String(item.proposed_values.projectName || "Property submission")}</h2>
        <p>{String(item.proposed_values.location || "Location to verify")} · {item.published_key ? "Published" : stateLabels[item.state] || item.state}</p>
        <details open={item.id === focusId || item.id === publisher}>
          <summary>Submitted details</summary>
          <dl>{Object.entries(item.proposed_values).filter(([key, value]) => key !== "attachments" && value !== "" && value != null).map(([key, value]) => <div key={key}>
            <dt>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</dt>
            <dd>{typeof value === "boolean" ? value ? "Yes" : "No" : String(value)}</dd>
          </div>)}</dl>
          {canReview && attachments.length > 0 && <><h3>Private attachments</h3><ul>{attachments.map(file =>
            <li key={file.object}><button className="btn btn-outline" type="button" onClick={() => void downloadAttachment(item.id, file.object)}>Download {file.name}</button></li>
          )}</ul></>}
        </details>
        {item.published_key && <Link className="btn" href={publicLink(item.published_key)}>View live listing</Link>}
        {publisher === item.id ? <form className="account-card submission-publish" onSubmit={(event) => void publish(event, item.id)}>
          <label htmlFor={`proof-${item.id}`}>Owner’s permission reference (private)</label>
          <input id={`proof-${item.id}`} minLength={3} maxLength={500} required placeholder="For example, approval email and date" value={evidence} onChange={(event) => setEvidence(event.target.value)}/>
          <label className="checkbox-row"><input type="checkbox" required checked={verified} onChange={(event) => setVerified(event.target.checked)}/>I checked the owner’s permission, listing details, availability and duplicates.</label>
          <button className="btn" type="submit" disabled={Boolean(busyId) || !verified}>{busyId === item.id ? "Publishing…" : "Publish listing"}</button>
        </form> : <div className="review-actions">
          {canReview && reviewable && <button className="btn btn-outline" type="button" disabled={Boolean(busyId)} onClick={() => void returnForCorrection(item.id)}>Return for corrections</button>}
          {publishable && <button className="btn" type="button" disabled={Boolean(busyId)} onClick={() => openReview(item.id)}>Verify and publish</button>}
        </div>}
      </div>;
    })}</div>
  </main><SiteFooter/></>;
}
