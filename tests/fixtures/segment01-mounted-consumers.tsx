import React, { StrictMode, useSyncExternalStore, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '../../src/components/AppShell';
import { StickyEnquiryBookingRail } from '../../src/components/StickyEnquiryBookingRail';
import { UserRole } from '../../src/types/tlc';
import { snapshot, subscribe, fixture } from './segment01-mounted-store';
function AuthProbe() {
  const s = useSyncExternalStore(subscribe, snapshot);
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { if (s.authMode) ref.current?.focus(); }, [s.authMode]);
  return s.authMode ? <section role="dialog" aria-label="Mock authentication"><button ref={ref} onClick={() => fixture.closeAuth()}>Close mock authentication</button></section> : null;
}
function Root() {
  useSyncExternalStore(subscribe, snapshot);
  return <AppShell onAddProperty={() => {}}>
    <StickyEnquiryBookingRail mode="project" project={null} mapsUrl="#maps" canonicalUrl="https://example.invalid/project" />
    <AuthProbe />
  </AppShell>;
}
Object.assign(window, { fixture, roles: UserRole });
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
