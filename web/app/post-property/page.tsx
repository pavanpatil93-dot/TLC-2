"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import SubmissionPhotoPicker from "../../components/submission-photo-picker";
import type {PhotoDraft} from "../../lib/submission-photos";
import { authenticatedFetch, authClient, clientAuthConfigured } from "../../lib/auth-client";

const initialForm = {
  projectName: "", location: "", unitNumber: "", floor: "", assetType: "office",
  transactionType: "lease", carpetSqFt: "", builtupSqFt: "", askingRentInr: "",
  askingPriceInr: "", configuration: "", contactPhone: "", furnishing: "", parking: "", availability: "",
  maintenance: "", deposit: "", frontage: "", workstations: "", cabins: "",
  conferenceRooms: "", tenantRent: "", leaseTerm: "", lockIn: "", escalation: "", description: ""
};

export default function PostProperty() {
  const [role, setRole] = useState<"broker" | "owner">("broker");
  const [signedIn, setSignedIn] = useState(false);
  const [staff, setStaff] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [segment, setSegment] = useState<"commercial" | "residential">("commercial");
  const [form, setForm] = useState(initialForm);
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const [photoDraft,setPhotoDraft]=useState<PhotoDraft|null>(null);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoCount,setPhotoCount]=useState(0);
  const requestId = useRef<string>("");
  const lease = form.transactionType === "lease";
  const preLeased = form.transactionType === "pre_leased_sale";

  useEffect(() => {
    const client = authClient();
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      if(!session){setPhotoDraft(null);setPhotoBusy(false);setReference("");setPhotoCount(0);requestId.current="";setStaff(false);setCanReview(false);setForm(initialForm);setConsent(false);}
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    if (signedIn) void authenticatedFetch("/api/v1/auth/me").then(async (response) => {
      if (!response.ok || !active) return;
      const profile = await response.json();
      if (!active) return;
      setStaff(profile.account?.kind === "employee");
      setCanReview(profile.permissions?.includes("submission:review") === true);
    }).catch(() => {});
    return () => { active = false; };
  }, [signedIn]);

  function input(key: keyof typeof initialForm, label: string, required = false, inputMode?: "decimal" | "tel") {
    return <div className="field" key={key}>
      <label htmlFor={key}>{label}{required ? " *" : ""}</label>
      <input id={key} required={required} value={form[key]} inputMode={inputMode}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
    </div>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || reference || photoBusy) return;
    requestId.current ||= crypto.randomUUID();
    setSaving(true);
    setMessage("");
    try {
      const response = await authenticatedFetch("/api/v1/submissions", {
        method: "POST",
        body: JSON.stringify({ ...form, requestId: requestId.current, askingRentInr: lease ? form.askingRentInr : null,
          askingPriceInr: lease ? null : form.askingPriceInr, ownerContactConsent: consent, ...(photoDraft?{photoDraft}:{}) })
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(response.status === 503 ? "Submission is temporarily unavailable. Your form is still here." : data.error || "Unable to submit.");
        return;
      }
      setPhotoCount(typeof data.item.photoCount==="number"?data.item.photoCount:0);
      setPhotoDraft(null);
      setReference(data.item.id);
    } catch {
      setMessage("Unable to save. Check your connection and staff-issued sign-in, then try again.");
    } finally {
      setSaving(false);
    }
  }

  return <><SiteHeader/><main className="container workspace">
    <h1>{staff && signedIn ? "Post a property" : role === "broker" ? "List with TLC as a broker" : "List your property with TLC"}</h1>
    {staff && signedIn ? <p className="section-lede">Save the listing for review. An authorised TLC publisher can then make it live.</p> : <><div role="group" aria-label="Choose your role">
      <button type="button" className="btn btn-outline" aria-pressed={role === "broker"} onClick={() => setRole("broker")}>Broker</button>{" "}
      <button type="button" className="btn btn-outline" aria-pressed={role === "owner"} onClick={() => setRole("owner")}>Property owner</button>
    </div>
    <p className="section-lede">{role === "broker"
      ? "Browse Pune commercial inventory, share listing links with clients and submit your stock for TLC review."
      : "Submit your space for TLC review. Approved listings can be presented on their own property page with a TLC enquiry link."}</p></>}
    {reference ? <div className="form-status" role="status"><p>Property saved for review. {photoCount>0?photoCount+" private photo thumbnails saved.":"No review photographs saved."}</p>{canReview && <Link className="btn" href={`/dashboard/submissions?submission=${encodeURIComponent(reference)}`}>Review this property</Link>}</div>
      : !signedIn ? <>
        <p>{clientAuthConfigured() ? "Sign in with your verified account to submit a property." : "Online submissions are currently unavailable."}</p>
        <Link className="btn" href={clientAuthConfigured() ? "/login?next=post-property" : "/"}>{clientAuthConfigured() ? "Sign in to post a property" : "Explore Inventory"}</Link>
        {clientAuthConfigured() && <p><Link href="/staff">TLC staff sign-in</Link></p>}
      </> : <form className="property-editor" onSubmit={submit}>
        <div className="editor-fields">
          {staff && <div className="field"><label htmlFor="segment">Property category</label><select id="segment" value={segment} onChange={(event) => {
            const next = event.target.value === "residential" ? "residential" : "commercial";
            setSegment(next);
            setForm({ ...form, assetType: next === "residential" ? "apartment" : "office", configuration: "", transactionType: next === "residential" && preLeased ? "sale" : form.transactionType });
          }}><option value="commercial">Commercial</option><option value="residential">Residential</option></select></div>}
          <div className="field"><label htmlFor="assetType">Property Type</label><select id="assetType" value={form.assetType} onChange={(event) => setForm({ ...form, assetType: event.target.value })}>
            {segment === "residential" ? <><option value="apartment">Apartment</option><option value="penthouse">Penthouse</option><option value="villa">Villa</option><option value="bungalow">Bungalow</option><option value="residential_plot">Residential Plot</option></> : <><option value="office">Office</option><option value="shop">Shop</option><option value="showroom">Showroom</option><option value="warehouse">Warehouse</option><option value="commercial_land">Commercial Land</option><option value="other">Other Commercial</option></>}
          </select></div>
          <div className="field"><label htmlFor="transactionType">Transaction</label><select id="transactionType" value={form.transactionType} onChange={(event) => setForm({ ...form, transactionType: event.target.value })}>
            <option value="lease">Lease</option><option value="sale">Outright Sale</option>{segment === "commercial" && <option value="pre_leased_sale">Pre-Leased Sale</option>}
          </select></div>
          {input("projectName", "Project / Building", true)}{input("location", "Location / Locality", true)}
          {segment === "residential" && input("configuration", "Configuration (for example, 3 BHK)", true)}
          {input("carpetSqFt", "Carpet Area · sq.ft.", staff, "decimal")}{input("builtupSqFt", "Built-up Area · sq.ft.", false, "decimal")}
          {input(lease ? "askingRentInr" : "askingPriceInr", lease ? "Asking Monthly Rent · ₹" : "Asking Price · ₹", true, "decimal")}
          {input("contactPhone", "Contact Number for TLC Review", false, "tel")}
        </div>
        <details open={preLeased}>
          <summary>Additional property details</summary>
          <div className="editor-fields">
            {input("unitNumber", "Unit Number · private")}{input("floor", "Floor")}
            {input("availability", "Availability / Possession")}{input("parking", "Parking")}
            {form.assetType === "office" && <>{input("furnishing", "Furnishing / Fit-out")}{input("workstations", "Workstations")}{input("cabins", "Cabins")}{input("conferenceRooms", "Conference Rooms")}</>}
            {["shop", "showroom"].includes(form.assetType) && input("frontage", "Frontage")}
            {lease && <>{input("maintenance", "Maintenance")}{input("deposit", "Security Deposit")}</>}
            {preLeased && <>{input("tenantRent", "Current Monthly Rent · ₹", false, "decimal")}{input("leaseTerm", "Lease Term")}{input("lockIn", "Lock-in")}{input("escalation", "Escalation")}</>}
          </div>
          <div className="field"><label htmlFor="description">Notes for TLC Review</label><textarea id="description" maxLength={1000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })}/></div>
        </details>
        <SubmissionPhotoPicker draft={photoDraft} onChange={setPhotoDraft} onBusyChange={setPhotoBusy} disabled={saving}/>
        <label className="checkbox-row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required/>I am authorised to submit this property for private review.</label>
        <button className="btn" disabled={saving || photoBusy || !consent} type="submit">{saving ? "Submitting…" : "Submit for Review"}</button>
        {message && <p role="status" className="form-status">{message}</p>}
      </form>}
  </main><SiteFooter/></>;
}
