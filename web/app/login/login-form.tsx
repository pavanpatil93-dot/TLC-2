"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import { authenticatedFetch, authClient, clientAuthConfigured } from "../../lib/auth-client";

function destination() {
  const params = new URLSearchParams(window.location.search);
  const enquiry = params.get("enquiry");
  if (enquiry && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(enquiry)) {
    return "/dashboard/enquiries?enquiry=" + enquiry;
  }
  const share = params.get("share");
  if (share && /^[a-z0-9_-]{1,64}$/i.test(share)) return "/property/" + encodeURIComponent(share);
  const listing = params.get("submission");
  if (listing && /^[\da-f-]{36}$/i.test(listing)) return "/dashboard/submissions?submission=" + listing;
  const next = params.get("next");
  if (next === "inventory") return "/?view=admin";
  if (next === "post-property") return "/post-property";
  return "/dashboard";
}

export default function Login() {
  const [stage, setStage] = useState<"email" | "code" | "profile">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [profile, setProfile] = useState({ role: "client", name: "", mobile: "", agency: "", areas: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function continueWithSession(name?: string) {
    const response = await authenticatedFetch("/api/v1/auth/me");
    if (response.ok) {
      window.location.assign(destination());
      return;
    }
    if (response.status !== 401) throw new Error("TLC could not check your account.");
    setProfile((old) => ({ ...old, name: name || old.name }));
    setStage("profile");
  }

  useEffect(() => {
    const client = authClient();
    const params = new URLSearchParams(window.location.search);
    const authCode = params.get("code");
    if (!client || !authCode) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("code");
    window.history.replaceState(null, "", url);
    setBusy(true);
    void client.auth.exchangeCodeForSession(authCode).then(async ({ data, error }) => {
      if (error) throw error;
      await continueWithSession(data.user?.user_metadata?.full_name);
    }).catch(() => setMessage("Google sign-in could not be completed. Try again or use email."))
      .finally(() => setBusy(false));
  }, []);

  async function google() {
    const client = authClient();
    if (!client) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.href } });
      if (error) throw error;
    } catch {
      setMessage("Google sign-in is unavailable. You can try signing in by email.");
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = authClient();
    if (!client || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (stage === "email") {
        const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
        if (error) throw error;
        setStage("code");
        setMessage("Check your email for the verification code.");
      } else if (stage === "code") {
        const { error } = await client.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
        if (error) throw error;
        await continueWithSession();
      } else {
        const response = await authenticatedFetch("/api/v1/auth/profile", { method: "POST", body: JSON.stringify(profile) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        window.location.assign(destination() === "/dashboard" ? "/" : destination());
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  }

  return <><SiteHeader/><main className="account-page"><div className="account-card">
    <h1>{stage === "profile" ? "Complete your TLC profile" : "Sign in to The Leasing Company"}</h1>
    {!clientAuthConfigured() ? <p className="empty-note">Secure sign-in is currently unavailable.</p> : <>
      {stage === "email" && <button className="btn btn-outline" type="button" disabled={busy} onClick={() => void google()}>Continue with Google</button>}
      <form onSubmit={submit}>
        {stage === "email" && <><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}/></>}
        {stage === "code" && <><label htmlFor="code">Email verification code</label><input id="code" inputMode="numeric" minLength={6} maxLength={8} autoComplete="one-time-code" required value={code} onChange={e => setCode(e.target.value)}/></>}
        {stage === "profile" && <>
          <label htmlFor="role">I am a</label>
          <select id="role" value={profile.role} onChange={e => setProfile({ ...profile, role: e.target.value })}>
            <option value="client">Client</option><option value="broker">Broker</option><option value="owner">Property owner</option>
          </select>
          <label htmlFor="name">Full name</label><input id="name" autoComplete="name" minLength={2} maxLength={120} required value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })}/>
          <label htmlFor="mobile">Mobile number</label><input id="mobile" type="tel" autoComplete="tel" required value={profile.mobile} onChange={e => setProfile({ ...profile, mobile: e.target.value })}/>
          {profile.role === "broker" && <>
            <label htmlFor="agency">Agency (optional)</label><input id="agency" maxLength={120} value={profile.agency} onChange={e => setProfile({ ...profile, agency: e.target.value })}/>
            <label htmlFor="areas">Areas or property segments (optional)</label><input id="areas" maxLength={200} value={profile.areas} onChange={e => setProfile({ ...profile, areas: e.target.value })}/>
          </>}
        </>}
        <button className="btn" disabled={busy} type="submit">{busy ? "Please wait…" : stage === "email" ? "Send email code" : stage === "code" ? "Verify and continue" : "Save profile"}</button>
      </form>
    </>}
    {message && <p role="status" className="form-status">{message}</p>}
    <p><Link href="/staff">TLC staff sign-in</Link> · <Link href="/">Explore inventory</Link></p>
  </div></main><SiteFooter/></>;
}
