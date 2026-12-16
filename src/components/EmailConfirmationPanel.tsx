import { useState } from 'react';
import { prepareEmailConfirmation, type ConfirmationState } from '../lib/emailConfirmationFlow';

type Controller=ReturnType<typeof prepareEmailConfirmation>;
/** Isolated presentation. Host constructs controller before rendering/analytics
 * and after callback URL is scrubbed. No automatic provider exchange. */
export function EmailConfirmationPanel({controller,onSignIn}:{controller:Controller;onSignIn:()=>void}) {
  const [state,setState]=useState<ConfirmationState>(()=>controller.state());
  const [consent,setConsent]=useState(false);
  const busy=state==='submitting';
  const ready=state==='ready';
  const submit=async()=>{
    if(!consent||!ready)return;
    const request=controller.confirm(true);
    setState(controller.state());
    setState(await request);
  };
  const signIn=()=>{controller.signIn();onSignIn();};
  return <section aria-labelledby="tlc-confirm-email-title" className="mx-auto max-w-md rounded-xl border p-6">
    <h1 id="tlc-confirm-email-title" className="text-xl font-semibold">Confirm your email address</h1>
    <p className="mt-2 text-sm">Confirm the email link to finish verification. You will still need to sign in.</p>
    <div role="status" aria-live="polite" className="mt-4 text-sm">
      {busy?'Confirming your email…':state==='confirmed'?'Email confirmed. Continue to sign in.':state==='unconfirmed'?'Confirmation could not be verified. Sign in or request a new email link.':state==='invalid'?'This link is invalid or expired. Request a new link.':state==='cancelled'?'Confirmation cancelled.':''}
    </div>
    {ready&&<label className="mt-4 flex items-start gap-2"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>I want to confirm this email link.</span></label>}
    <div className="mt-5 flex flex-wrap gap-3">
      {(ready||busy)&&<button type="button" disabled={!consent||busy} onClick={()=>void submit()} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">{busy?'Confirming…':'Confirm email'}</button>}
      {ready&&<button type="button" onClick={()=>{controller.cancel();setState(controller.state());}} className="rounded-lg border px-4 py-2">Cancel</button>}
      {!busy&&<button type="button" onClick={signIn} className="rounded-lg border px-4 py-2">Continue to sign in</button>}
    </div>
  </section>;
}
