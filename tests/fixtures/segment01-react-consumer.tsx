import React, { StrictMode, useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { openModal } from '../../src/utils/modalLifecycle';
import { accessibleField } from '../../src/utils/formAccessibility';

// Proposed consumer pattern only. No application store, API or real attribution.
type Mode = 'drawer' | 'enquiry';
type MockRecord = { name: string; phone: string; consent: boolean; attribution: string };
const records: MockRecord[] = [];

function NativeModal({ name, onDismiss, busy, children }: {
  name: string; onDismiss: () => void; busy: React.RefObject<boolean>; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const controller = useRef<ReturnType<typeof openModal> | null>(null);
  const latestDismiss = useRef(onDismiss);
  useLayoutEffect(() => { latestDismiss.current = onDismiss; }, [onDismiss]);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const originalOverflow = document.body.style.overflow;
    const handle = openModal(dialog, {
      initialFocus: dialog.querySelector<HTMLElement>('[data-initial-focus]') ?? close.current ?? undefined,
      canDismiss: () => !busy.current,
      onDismiss: () => latestDismiss.current(),
    });
    controller.current = handle;
    document.body.style.overflow = 'hidden';
    return () => {
      handle.dispose(); controller.current = null;
      document.body.style.overflow = originalOverflow;
    };
  }, [busy]);
  return <dialog ref={ref} aria-label={name} className={name === 'Navigation' ? 'drawer' : 'enquiry'}>
    <button ref={close} type="button" onClick={() => controller.current?.requestDismiss('button')}>Close {name}</button>
    {children}
  </dialog>;
}

function Enquiry({ submit, busy, received }: {
  submit: (data: FormData) => void; busy: boolean; received: boolean;
}) {
  const scope = useId();
  const [error, setError] = useState('');
  const name = accessibleField(scope, 'name', { required: true });
  const phone = accessibleField(scope, 'phone', { required: true, help: '10 digits', error });
  return <form onSubmit={e => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
    <label {...name.labelProps}>Name</label><input {...name.controlProps} name="name" required data-initial-focus />
    <label {...phone.labelProps}>Mobile</label><input {...phone.controlProps} name="phone" type="tel" pattern="[0-9]{10}" required onInvalid={() => setError('Enter a valid mobile')} onInput={() => setError('')} />
    {phone.help && <p id={phone.help.id}>{phone.help.text}</p>}
    {phone.error && <p id={phone.error.id} role="alert">{phone.error.text}</p>}
    <label><input type="checkbox" name="consent" required />Agree to contact</label>
    <button type="submit" disabled={busy || received}>Request visit</button>
    <p role="status">{received ? 'Request received' : busy ? 'Submitting' : ''}</p>
  </form>;
}

function Fixture() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [context, setContext] = useState(0);
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState(false);
  const busyRef = useRef(false);
  const pending = useRef<{ id: number; record: MockRecord } | null>(null);
  const nextRequest = useRef(0);
  const main = useRef<HTMLElement>(null);
  const moveFocus = useRef(false);
  const reset = useCallback(() => {
    pending.current = null; busyRef.current = false; setBusy(false); setReceived(false);
    moveFocus.current = true; setMode(null); setContext(v => v + 1);
  }, []);
  const dismiss = useCallback(() => { setMode(null); setReceived(false); }, []);
  useLayoutEffect(() => {
    if (mode === null && moveFocus.current) { moveFocus.current = false; main.current?.focus(); }
  }, [mode, context]);
  useLayoutEffect(() => {
    const media = matchMedia('(min-width:1024px)');
    const resize = () => { if (media.matches && mode === 'drawer') reset(); };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, [mode, reset]);
  useLayoutEffect(() => {
    const complete = (event: Event) => {
      if (!(event instanceof CustomEvent) || !pending.current || event.detail !== pending.current.id) return;
      records.push(pending.current.record); pending.current = null; busyRef.current = false;
      setBusy(false); setReceived(true);
    };
    window.addEventListener('fixture-context', reset);
    window.addEventListener('fixture-complete', complete);
    return () => {
      window.removeEventListener('fixture-context', reset);
      window.removeEventListener('fixture-complete', complete);
    };
  }, [reset]);
  function submit(data: FormData) {
    if (busyRef.current || received || data.get('consent') !== 'on') return;
    busyRef.current = true; setBusy(true);
    pending.current = { id: ++nextRequest.current, record: { name: String(data.get('name')), phone: String(data.get('phone')), consent: true, attribution: 'fixture-trusted-partner' } };
  }
  return <>
    <button id="menu" aria-expanded={mode === 'drawer'} onClick={() => setMode('drawer')}>Menu</button>
    <button onClick={() => setMode('enquiry')}>Enquire</button>
    <main id="main" ref={main} tabIndex={-1}>Context {context}</main>
    {mode && <NativeModal key={mode} name={mode === 'drawer' ? 'Navigation' : 'Commercial enquiry'} busy={busyRef} onDismiss={dismiss}>
      {mode === 'drawer' ? <button onClick={reset}>Properties</button> : <Enquiry key={context} submit={submit} busy={busy} received={received} />}
    </NativeModal>}
    <output id="records" hidden>{JSON.stringify(records)}</output>
    <output id="pending" hidden>{pending.current?.id ?? ''}</output>
  </>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Fixture /></StrictMode>);
