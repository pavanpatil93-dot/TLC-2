import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  SERVICE_CATEGORIES,
  SERVICE_DESK_CODE,
  SERVICE_TRACKS,
  resolveDeskEnquiryTarget,
} from '../src/utils/deskEnquiryTargets.js';
import { UserRole, type PropertyEnquiry } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

const activeClient: AuthenticatedPrincipal = {
  id: 'client-dev02-p008',
  role: UserRole.CLIENT,
  status: 'Active',
  tokenVerified: true,
  email: 'client-p008@example.invalid',
  name: 'Synthetic Client',
  phone: '9822012345',
  division: 'Commercial',
  authProvider: 'email',
};

test('TLC-DEV02-P008: Managed Offices & Turnkey Suites track is represented in Commercial Services and routes to CRM', async () => {
  assert.ok(SERVICE_CATEGORIES.includes('Managed Offices & Turnkey Suites'));
  const track = SERVICE_TRACKS.find((t) => t.id === 'track-managed-offices');
  assert.ok(track);
  assert.equal(track.category, 'Managed Offices & Turnkey Suites');

  const resolved = resolveDeskEnquiryTarget('track-managed-offices', SERVICE_DESK_CODE, 'Pune');
  assert.deepEqual(resolved, {
    propertyId: 'track-managed-offices',
    propertyCode: 'TLC-SERVICE',
    projectName: 'Service Quote: Managed Offices & Enterprise Workspace Setup',
    location: 'Pune',
  });

  const created: PropertyEnquiry[] = [];
  const deps = {
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => activeClient },
    db: {
      getPropertyByIdOrCode: async () => null,
      listProjects: async () => [],
      listProperties: async () => [],
      createEnquiry: async (enquiry: PropertyEnquiry) => {
        created.push(enquiry);
        return enquiry;
      },
    },
    masterSheet: {
      confirmedInventoryCodes: async () => new Set<string>(),
    },
  } as unknown as TlcServerDeps;

  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/enquiries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer synthetic',
        'Idempotency-Key': 'svc-managed-office-0001',
      },
      body: JSON.stringify({
        kind: 'Property Enquiry',
        propertyId: 'track-managed-offices',
        propertyCode: SERVICE_DESK_CODE,
        projectName: 'Client Attempted Override',
        location: 'Pune',
        message: 'Managed office setup for 45 seats in Kharadi',
        contactConsent: true,
      }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as { ok: boolean; enquiry: PropertyEnquiry };
    assert.equal(body.ok, true);
    assert.equal(body.enquiry.propertyId, 'track-managed-offices');
    assert.equal(body.enquiry.projectName, 'Service Quote: Managed Offices & Enterprise Workspace Setup');
    assert.equal(created.length, 1);
  } finally {
    server.close();
  }
});

test('TLC-DEV02-P008: CommercialServicesScreen & FlexCoworkingScreen surface empty-state reset and workspace metadata', () => {
  const services = read('src/screens/CommercialServicesScreen.tsx');
  assert.match(services, /Zero online fees in beta/);
  assert.match(services, /No commercial service tracks match this filter/);
  assert.match(services, /Clear Search &amp; Filters/);

  const flex = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flex, /openPropertyPage\(space\)/);
  assert.match(flex, /View Details/);
  assert.match(flex, /Reset Filters/);
  assert.match(flex, /space\.workstations != null && space\.workstations > 0/);
  assert.match(flex, /space\.cabins != null && space\.cabins > 0/);
  assert.match(flex, /space\.conferenceRooms != null && space\.conferenceRooms > 0/);
});

test('TLC-DEV02-P008: ExploreScreen provides desktop split list/map, Q025 filters with POR privacy gates, and PII-safe recent searches', () => {
  const explore = read('src/screens/ExploreScreen.tsx');
  assert.match(explore, /xl:grid-cols-12 gap-4 items-start/);
  assert.match(explore, /Map split search results/);
  assert.match(explore, /isSafeRecentQuery/);
  assert.match(explore, /aria-label="Recent searches"/);
  assert.match(explore, /id="explore-project-filter"/);
  assert.match(explore, /id="explore-grade-filter"/);
  assert.match(explore, /id="explore-availability-filter"/);
  assert.match(explore, /Built-up rate \(₹\/sq\.ft\.\)/);
  assert.match(explore, /Minimum workstations/);
  assert.match(explore, /Minimum gross yield/);
  assert.match(explore, /if \(isPricePrivate\(p\)\) return false/);
  assert.match(explore, /if \(isPricePrivate\(p\) \|\| p\.tab !== InventoryTab\.PRE_LEASED\) return false/);
});

test('TLC-DEV02-P008: PropertyDetailPage, Homepage footer, ProjectDirectory, store and AppShell wire Compare shortcut, Developer directory, and Broker Discovery links', () => {
  const propPage = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propPage, /!isStaff && compareIds\.length > 0/);
  assert.match(propPage, /Compare \(\{compareIds\.length\}\)/);

  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /id="home-faq-section"/);
  assert.match(dashboard, /Developer directory/);
  assert.match(dashboard, /Brokerage &amp; verification FAQs/);

  const projectDir = read('src/screens/ProjectDirectoryScreen.tsx');
  assert.match(projectDir, /path\.startsWith\('\/developers'\)/);
  assert.match(projectDir, /tlc\.projects\.initialTab/);

  const store = read('src/store/useTlcStore.ts');
  const seoUrls = read('src/utils/seoUrls.ts');
  assert.match(`${store}\n${seoUrls}`, /page === '\/projects' \|\| page === '\/developers'/);

  const shell = read('src/components/AppShell.tsx');
  const brokerSection = shell.slice(shell.indexOf("case 'broker':"), shell.indexOf("case 'owner':"));
  assert.match(brokerSection, /label: 'Flex Coworking'/);
  assert.match(brokerSection, /label: 'TLC Reels'/);
  assert.match(brokerSection, /label: 'Commercial Services'/);
});
