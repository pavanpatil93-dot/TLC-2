"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { cachedBrokerReferrals } from "./broker-share";
import { useEnquiryVerification } from "../lib/use-enquiry-verification";
import styles from "./property-enquiry.module.css";

export type EnquiryProperty = {
  name: string;
  reference: string;
  location: string;
  price: string;
  carpetArea: number | null;
  url: string;
  verifiedReferral?: string;
};

const requestTopics = [
  { label: "Availability & terms", request: "Confirm current availability and commercial terms." },
  { label: "Photos, floor plan & brochure", request: "Share available photos, floor plans and the brochure." },
  { label: "Arrange a site visit", request: "Help arrange a site visit." }
];

function enquiryPhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  return /^\d{10}$/.test(compact) ? `+91${compact}` : compact;
}

export function PropertyEnquiryButton({ property, className = "btn" }: { property: EnquiryProperty; className?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog">Request details</button>
    {open && <PropertyEnquiryDialog property={property} onDismiss={() => setOpen(false)} />}
  </>;
}

export function PropertyEnquiryDialog({ property, onDismiss }: { property: EnquiryProperty; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const topicName = useId();
  const [topicIndex, setTopicIndex] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState(false);
  const [formUnavailable, setFormUnavailable] = useState(false);
  const verification = useEnquiryVerification();
  const topic = requestTopics[topicIndex];
  const formActive = verification.configured && !formUnavailable;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (received) doneButton.current?.focus({ preventScroll: true });
  }, [received]);

  const whatsappMessage = [
    `Hi TLC, I’m interested in ${property.name} (${property.reference}) in ${property.location}.`,
    `Please ${topic.request.charAt(0).toLowerCase() + topic.request.slice(1)}`,
    property.url
  ].join("\n");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verification.token || busy || received) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "").trim();
    const phone = enquiryPhone(String(data.get("phone") || ""));
    if (name.length < 2 || !/^\+[1-9][0-9]{7,14}$/.test(phone)) {
      setError("Enter your name and a valid mobile number. Add the country code for international numbers.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/v1/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, phone,
          propertyRef: property.reference,
          location: property.location,
          requirement: `${property.name}\n${topic.request}`,
          referrals: [...new Set([...(property.verifiedReferral ? [property.verifiedReferral] : []), ...cachedBrokerReferrals()])].slice(0, 5),
          consent: true,
          captchaToken: verification.token
        })
      });
      if (response.status === 403) {
        setError("Verification expired. Complete the check again, or continue on WhatsApp.");
      } else if (response.status !== 201) {
        if (response.status === 503) setFormUnavailable(true);
        setError("TLC couldn’t receive the enquiry. You can continue on WhatsApp.");
      } else {
        setReceived(true);
        return;
      }
    } catch {
      setError("The enquiry could not be confirmed. You can contact TLC on WhatsApp.");
    } finally {
      setBusy(false);
    }
    verification.reset();
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}>
      <div className={styles.content}>
        <header className={styles.header}>
          <h2 id={titleId}>Request more information</h2>
          <button type="button" className={styles.close} onClick={onDismiss} aria-label="Close enquiry"><X size={20} aria-hidden="true" /></button>
        </header>

        <div className={styles.property}>
          <strong>{property.name}</strong>
          <span>{property.location} · Ref {property.reference}</span>
          <p>{[property.price, property.carpetArea ? `${property.carpetArea.toLocaleString("en-IN")} sq.ft. carpet` : ""].filter(Boolean).join(" · ")}</p>
        </div>

        {received ? (
          <div className={styles.received}>
            <p role="status"><strong>Enquiry received.</strong> TLC will contact you about this property.</p>
            <button ref={doneButton} type="button" className={styles.primary} onClick={onDismiss}>Done</button>
          </div>
        ) : (
          <>
            <fieldset className={styles.topics} disabled={busy}>
              <legend>What do you need?</legend>
              <div className={styles.topicOptions}>
                {requestTopics.map(({ label }, index) => (
                  <label key={label} className={styles.topic}>
                    <input type="radio" name={topicName} checked={topicIndex === index} onChange={() => setTopicIndex(index)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {formActive && (
              <form className={styles.form} onSubmit={submit}>
                <div className={styles.contactFields}>
                  <label>Your name<input name="name" autoComplete="name" minLength={2} maxLength={120} required disabled={busy} /></label>
                  <label>Mobile / WhatsApp<input name="phone" type="tel" autoComplete="tel" maxLength={24} placeholder="+91" required disabled={busy} /></label>
                </div>
                <p className={styles.note}>By sending, you agree TLC may contact you about this property.</p>
                <div ref={verification.container} className={styles.verification} aria-label="Enquiry spam verification" />
                {verification.unavailable && <p className={styles.note} role="status">Verification is unavailable. You can continue on WhatsApp.</p>}
                <button className={styles.primary} type="submit" disabled={busy || !verification.token}>{busy ? "Sending…" : "Send enquiry"}</button>
              </form>
            )}
            {error && <p className={styles.error} role="alert">{error}</p>}

            <a className={formActive ? styles.secondary : styles.primary}
              href={`https://wa.me/919766880099?text=${encodeURIComponent(whatsappMessage)}`} target="_blank" rel="noopener noreferrer">
              Continue on WhatsApp <ArrowUpRight size={17} aria-hidden="true" />
            </a>
          </>
        )}
      </div>
    </dialog>
  );
}
