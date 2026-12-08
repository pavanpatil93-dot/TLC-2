"use client";

import { useState, type FormEvent } from "react";
import { authenticatedFetch, authClient } from "../../lib/auth-client";

export default function StaffSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = authClient();
    if (!client || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setMessage("Sign-in failed. Check your staff email and password, or contact your TLC administrator.");
        return;
      }
      const response = await authenticatedFetch("/api/v1/auth/me");
      const session = response.ok ? await response.json() : null;
      if (session?.account?.kind !== "employee") {
        await client.auth.signOut({ scope: "local" });
        setMessage("Your account needs TLC staff access. Please contact your TLC administrator.");
        return;
      }
      window.location.assign("/dashboard");
    } catch {
      setMessage("Staff sign-in is temporarily unavailable. Please try again.");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return <form onSubmit={signIn}>
    <label htmlFor="staff-email">Staff email</label>
    <input id="staff-email" name="username" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)}/>
    <label htmlFor="staff-password">Password</label>
    <input id="staff-password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)}/>
    <button className="btn" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    {message && <p role="status" className="form-status">{message}</p>}
  </form>;
}
