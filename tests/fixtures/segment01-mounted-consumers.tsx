import { PropertyUploadScreen } from '../../src/screens/PropertyUploadScreen';
import React, { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '../../src/components/AppShell';
import { StickyEnquiryBookingRail } from '../../src/components/StickyEnquiryBookingRail';
import { AuthModal } from '../../src/components/AuthModal';
import { UserRole, InventoryTab, type PropertyItem, type DirectoryProject } from '../../src/types/tlc';
import { snapshot, subscribe, fixture } from './segment01-mounted-store';
function Root() {
  const s = useSyncExternalStore(subscribe, snapshot);
  if (s.route==='upload-fixture') return <PropertyUploadScreen onOpenProperty={()=>{}}/>;
  const project = s.giaEnabled ? { id:'project-fixture-1', officialName:'Synthetic commercial project', locality:'Kharadi', division:'Commercial', category:'Office', subcategory:'Office' } as DirectoryProject : null;
  const units = s.giaIds.map(id => ({id, projectId:'project-fixture-1', propertyCode:'SYN-'+id, propertyType:'Office', tab:InventoryTab.OFFICE_LEASE, builtUpAreaSqFt:id === 'null-area' ? null : id === 'zero-area' ? 0 : id === 'negative-area' ? -10 : id === 'invalid-area' ? Infinity : 1000} as PropertyItem));
  return <AppShell onAddProperty={() => {}}>
    <StickyEnquiryBookingRail mode="project" project={project} eligibleProjectUnits={units} mapsUrl={s.mapUrl} mapsLabel={s.mapLabel} canonicalUrl="https://example.invalid/project" />
    <AuthModal />
  </AppShell>;
}
Object.assign(window, { fixture, roles: UserRole });
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
