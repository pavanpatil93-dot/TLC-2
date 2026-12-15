import React, { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '../../src/components/AppShell';
import { StickyEnquiryBookingRail } from '../../src/components/StickyEnquiryBookingRail';
import { AuthModal } from '../../src/components/AuthModal';
import { UserRole } from '../../src/types/tlc';
import { snapshot, subscribe, fixture } from './segment01-mounted-store';
function Root() {
  useSyncExternalStore(subscribe, snapshot);
  return <AppShell onAddProperty={() => {}}>
    <StickyEnquiryBookingRail mode="project" project={null} mapsUrl="#maps" canonicalUrl="https://example.invalid/project" />
    <AuthModal />
  </AppShell>;
}
Object.assign(window, { fixture, roles: UserRole });
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
