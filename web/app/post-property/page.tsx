"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import { authenticatedFetch, authClient, clientAuthConfigured } from "../../lib/auth-client";

import { mediaLimit, mediaType, submissionMediaBucket, type SubmissionAttachment } from "../../lib/submission-media";
import { floors, furnishingOptions, rentPreview, zones } from "../../lib/listing-intake";

const initialForm = {
  projectName: "", location: "", unitNumber: "", floor: "", assetType: "office",
  transactionType: "lease", carpetSqFt: "", builtupSqFt: "", askingRentInr: "",
  askingPriceInr: "", configuration: "", zone: "", furnishing: "", parking: "", availability: "",
  maintenance: "", deposit: "", frontage: "", workstations: "", cabins: "",
  conferenceRooms: "", powerBackup: "", washrooms: "", tenantProfile: "", tenantRent: "", leaseTerm: "", lockIn: "", escalation: "", description: ""
};

export default function PostProperty() {
  const [role, setRole] = useState<"broker" | "owner">("broker");
  const [signedIn, setSignedIn] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [canSubmit, setCanSubmit] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [staff, setStaff] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [segment, setSegment] = useState<"commercial" | "residential">("commercial");
  const [form, setForm] = useState(initialForm);
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const uploadedFiles = useRef(new Map<File, SubmissionAttachment>());
  const requestId = useRef<string>("");
  const lease = form.transactionType === "lease";
  const preLeased = form.transactionType === "pre_leased_sale";

  useEffect(() => {
    const client = authClient();
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    setProfileChecked(false);
    setCanSubmit(false);
    if (signedIn) void authenticatedFetch("/api/v1/auth/me").then(async (response) => {
      if (!response.ok || !active) return;
      const profile = await response.json();
      if (!active) return;
      setProfileName(profile.account?.displayName || "");
      setCanSubmit(profile.permissions?.includes("submission:create") === true);
      setStaff(profile.account?.kind === "employee");
      setCanReview(profile.permissions?.includes("submission:review") === true);
    }).catch(() => {}).finally(() => { if (active) setProfileChecked(true); });
    return () => { active = false; };
  }, [signedIn]);

  function input(key: keyof typeof initialForm, label: string, required = false, inputMode?: "decimal" | "numeric", options: React.InputHTMLAttributes<HTMLInputElement> = {}) {
    return <div className="field" key={key}>
      <label htmlFor={key}>{label}{required ? " *" : ""}</label>
      <input {...options} id={key} required={required} value={form[key]} inputMode={inputMode}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
      {key === "askingRentInr" && <small aria-live="polite">{rentPreview(form.askingRentInr) || "Enter the monthly amount in rupees."}</small>}
    </div>;
  }

  function select(key: keyof typeof initialForm, label: string, choices: readonly string[]) {
    return <div className="field"><label htmlFor={key}>{label}</label><select id={key} value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}>
      <option value="">Select {label.toLowerCase()}</option>{choices.map(value => <option key={value}>{value}</option>)}
    </select></div>;
  }

  const count = (key: keyof typeof initialForm, label: string) =>
    input(key, label, false, "numeric", { type: "number", min: 0, max: 99999, step: 1 });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" }).format(new Date());

  function addFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (files.length + selected.length > mediaLimit) {
      setMessage("Choose up to 15 attachments.");
      return;
    }
    if (selected.some(file => { const type = mediaType(file.type); return !type || !file.size || file.size > type.limit; })) {
      setMessage("Choose supported files within the limits shown below.");
      return;
    }
    setFiles(previous => [...previous, ...selected]);
    setMessage("");
  }

  async function uploadAttachments() {
    const pending = files.filter(file => !uploadedFiles.current.has(file));
    if (pending.length) {
      const client = authClient();
      if (!client) throw new Error("Sign in again before uploading.");
      const reply = await authenticatedFetch("/api/v1/submissions/media", {
        method: "POST", body: JSON.stringify({ requestId: requestId.current, files: pending.map(file => ({ mime: file.type, size: file.size })) })
      });
      const data = await reply.json();
      if (!reply.ok) throw new Error(data.error || "Could not prepare uploads.");
      for (const [i, file] of pending.entries()) {
        const upload = data.uploads[i];
        setMessage("Uploading " + file.name + "…");
        const { error } = await client.storage.from(submissionMediaBucket)
          .uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type });
        if (error) throw new Error("Could not upload " + file.name + ". Try again.");
        uploadedFiles.current.set(file, { object: upload.object, name: file.name, mime: file.type });
      }
    }
    return files.map(file => uploadedFiles.current.get(file));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || reference || !canSubmit) return;
    requestId.current ||= crypto.randomUUID();
    setSaving(true);
    setMessage("");
    try {
      const attachments = await uploadAttachments();
      const response = await authenticatedFetch("/api/v1/submissions", {
        method: "POST",
        body: JSON.stringify({ ...form, attachments, requestId: requestId.current, askingRentInr: lease ? form.askingRentInr : null,
          askingPriceInr: lease ? null : form.askingPriceInr, ownerContactConsent: consent })
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(response.status === 503 ? "Submission is temporarily unavailable. Your form is still here." : data.error || "Unable to submit.");
        return;
      }
      setReference(data.item.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return <><SiteHeader account={signedIn ? <Link href="/dashboard">My Workspace</Link> : undefined}/><main className="container workspace">
    <h1>{staff && signedIn ? "Post a property" : role === "broker" ? "List with TLC as a broker" : "List your property with TLC"}</h1>
    {staff && signedIn ? <p className="section-lede">Save the listing for review. An authorised TLC publisher can then make it live.</p> : <><div role="group" aria-label="Choose your role">
      <button type="button" className="btn btn-outline" aria-pressed={role === "broker"} onClick={() => setRole("broker")}>Broker</button>{" "}
      <button type="button" className="btn btn-outline" aria-pressed={role === "owner"} onClick={() => setRole("owner")}>Property owner</button>
    </div>
    <p className="section-lede">{role === "broker"
      ? "Browse Pune commercial inventory, share listing links with clients and submit your stock for TLC review."
      : "Submit your space for TLC review. Approved listings can be presented on their own property page with a TLC enquiry link."}</p></>}
    {reference ? <div className="form-status" role="status"><p>Property saved for review.</p>{canReview && <Link className="btn" href={`/dashboard/submissions?submission=${encodeURIComponent(reference)}`}>Review this property</Link>}</div>
      : !signedIn ? <>
        <p>{clientAuthConfigured() ? "Sign in with your verified account to submit a property." : "Online submissions are currently unavailable."}</p>
        <Link className="btn" href={clientAuthConfigured() ? "/login?next=post-property" : "/"}>{clientAuthConfigured() ? "Sign in to post a property" : "Explore Inventory"}</Link>
        {clientAuthConfigured() && <p><Link href="/staff">TLC staff sign-in</Link></p>}
      </> : !profileChecked ? <p role="status">Checking your TLC profile…</p> : !canSubmit ? <p role="status">This account cannot submit properties. Contact TLC to check your access.</p> : <form className="property-editor" onSubmit={submit}>
        <p className="section-lede">Submitting as <strong>{profileName}</strong>. TLC will use your profile contact details for private review.</p>
        <div className="editor-fields">
          {staff && <div className="field"><label htmlFor="segment">Property category</label><select id="segment" value={segment} onChange={(event) => {
            const next = event.target.value === "residential" ? "residential" : "commercial";
            setSegment(next);
            setForm({ ...form, assetType: next === "residential" ? "apartment" : "office", configuration: "", furnishing: "", transactionType: next === "residential" && preLeased ? "sale" : form.transactionType });
          }}><option value="commercial">Commercial</option><option value="residential">Residential</option></select></div>}
          <div className="field"><label htmlFor="assetType">Property Type</label><select id="assetType" value={form.assetType} onChange={(event) => setForm({ ...form, assetType: event.target.value, furnishing: "" })}>
            {segment === "residential" ? <><option value="apartment">Apartment</option><option value="penthouse">Penthouse</option><option value="villa">Villa</option><option value="bungalow">Bungalow</option><option value="residential_plot">Residential Plot</option></> : <><option value="office">Office</option><option value="shop">Shop</option><option value="showroom">Showroom</option><option value="warehouse">Warehouse</option><option value="commercial_land">Commercial Land</option><option value="other">Other Commercial</option></>}
          </select></div>
          <div className="field"><label htmlFor="transactionType">Transaction</label><select id="transactionType" value={form.transactionType} onChange={(event) => setForm({ ...form, transactionType: event.target.value })}>
            <option value="lease">Lease</option><option value="sale">Outright Sale</option>{segment === "commercial" && <option value="pre_leased_sale">Pre-Leased Sale</option>}
          </select></div>
          {input("projectName", "Project / Building", true)}{input("location", "Location / Locality", true)}
          {segment === "residential" && input("configuration", "Configuration (for example, 3 BHK)", true)}
          {input("carpetSqFt", "Carpet Area · sq.ft.", staff, "decimal")}{input("builtupSqFt", "Built-up Area · sq.ft.", false, "decimal")}
          {input(lease ? "askingRentInr" : "askingPriceInr", lease ? "Asking Monthly Rent · ₹" : "Asking Price · ₹", true, "decimal")}
          {select("zone", "Pune zone", zones)}
        </div>
        <details>
          <summary>Additional property details</summary>
          <div className="editor-fields">
            {input("unitNumber", "Unit Number · private", false, undefined, { maxLength: 60, pattern: "[a-zA-Z0-9][a-zA-Z0-9 \\/\\-]{0,59}", title: "Use letters, numbers, spaces, hyphens or slashes." })}
            {select("floor", "Floor", floors)}
            <div className="field"><label htmlFor="availability">Availability / Possession</label><input id="availability" type="date" value={form.availability} onClick={event => { try { event.currentTarget.showPicker?.(); } catch {} }} onChange={event => setForm({ ...form, availability: event.target.value })}/><button type="button" className={form.availability === today ? "btn" : "btn btn-outline"} aria-pressed={form.availability === today} onClick={() => setForm({ ...form, availability: today })}>Today · immediate possession</button></div>
            {input("parking", "Parking spaces", false, "numeric", { type: "number", min: 0, max: 99999, step: 1, list: "parking-counts" })}
            <datalist id="parking-counts">{[0,1,2,3,4,5].map(n => <option key={n} value={n}/>)}</datalist>
            {furnishingOptions(form.assetType).length > 0 && select("furnishing", "Furnishing / Fit-out", furnishingOptions(form.assetType))}
            {form.assetType === "office" && <>{count("workstations", "Workstations")}{count("cabins", "Cabins")}{count("conferenceRooms", "Conference rooms")}{count("washrooms", "Washrooms")}{select("powerBackup", "Power backup", ["Full", "Partial", "None"])}</>}
            {["shop", "showroom"].includes(form.assetType) && input("frontage", "Frontage · ft.", false, "decimal", { type: "number", min: "0.01", step: "0.01" })}
            {(lease || preLeased) && <>{input("maintenance", "Monthly maintenance · ₹", false, "decimal")}{input("deposit", "Total security deposit · ₹", false, "decimal")}</>}
            {preLeased && <>{input("tenantProfile", "Tenant profile · private")}{input("tenantRent", "Current Monthly Rent · ₹", false, "decimal")}{input("leaseTerm", "Lease term")}{input("lockIn", "Lock-in")}{input("escalation", "Escalation")}</>}
          </div>
        </details>
        <div className="field"><label htmlFor="description">Notes for TLC Review</label><textarea id="description" maxLength={1000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })}/></div>
        <fieldset disabled={saving}>
          <legend>Private attachments</legend>
          <div className="editor-fields">
            <div className="field"><label htmlFor="listing-photos">Photos</label><input id="listing-photos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic" onChange={addFiles}/><small>Up to 10 MB each</small></div>
            <div className="field"><label htmlFor="listing-videos">Videos</label><input id="listing-videos" type="file" multiple accept="video/mp4,video/quicktime" onChange={addFiles}/><small>MP4 or MOV, up to 50 MB each</small></div>
            <div className="field"><label htmlFor="listing-docs">PDF brochures and documents</label><input id="listing-docs" type="file" multiple accept="application/pdf" onChange={addFiles}/><small>Up to 20 MB each</small></div>
          </div>
          {files.length > 0 && <ul>{files.map((file, index) => <li key={index}>{file.name}{" "}<button type="button" className="btn btn-outline" aria-label={"Remove " + file.name} onClick={() => setFiles(previous => previous.filter((_, i) => i !== index))}>Remove</button></li>)}</ul>}
        </fieldset>
        <label className="checkbox-row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required/>I am authorised to submit this property for private review.</label>
        <button className="btn" disabled={saving || !consent} type="submit">{saving ? "Submitting…" : "Submit for Review"}</button>
        {message && <p role="status" className="form-status">{message}</p>}
      </form>}
  </main><SiteFooter/></>;
}
