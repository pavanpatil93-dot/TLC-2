import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('DEV02 P006 ProjectDirectoryScreen surfaces mobile result status and Reset bar', () => {
  const dir = read('src/screens/ProjectDirectoryScreen.tsx');
  assert.match(dir, /Mobile Result Status & Quick Reset/);
  assert.match(dir, /lg:hidden flex items-center justify-between/);
  assert.match(dir, /available projects/);
});

test('DEV02 P006 FlexCoworkingScreen & CommercialServicesScreen link modal labels via accessibleField and close on Escape', () => {
  const flex = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flex, /accessibleField\(modalScope, 'flex-name'/);
  assert.match(flex, /accessibleField\(modalScope, 'flex-phone'/);
  assert.match(flex, /accessibleField\(modalScope, 'flex-seats'/);
  assert.match(flex, /accessibleField\(modalScope, 'flex-date'/);
  assert.match(flex, /event\.key === 'Escape'/);

  const services = read('src/screens/CommercialServicesScreen.tsx');
  assert.match(services, /accessibleField\(modalScope, 'service-company'/);
  assert.match(services, /accessibleField\(modalScope, 'service-phone'/);
  assert.match(services, /accessibleField\(modalScope, 'service-area'/);
  assert.match(services, /accessibleField\(modalScope, 'service-property'/);
  assert.match(services, /event\.key === 'Escape'/);
});

test('DEV02 P006 DashboardScreen footer includes PWA install action, Pre-Leased Investments, and Partner/Broker sign in', () => {
  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /import \{ InstallAppButton \} from '\.\.\/components\/InstallAppButton';/);
  assert.match(dashboard, /<InstallAppButton \/>/);
  assert.match(dashboard, /Pre-leased investments/);
  assert.match(dashboard, /Partner &amp; Broker sign in/);
});

test('DEV02 P006 mobile-project-directory-browser.test.py aligns with mobile Account drawer and current directory selectors', () => {
  const py = read('tests/mobile-project-directory-browser.test.py');
  assert.match(py, /get_by_role\('button', name='Account', exact=True\)\.click\(\)/);
  assert.match(py, /get_by_role\('dialog', name='Navigation menu'\)\.get_by_role\('button', name='Projects', exact=True\)\.click\(\)/);
  assert.match(py, /Commercial Projects in Pune/);
  assert.match(py, /Search project, developer, locality or RERA number/);
  assert.match(py, /Open Gera Imperium Alpha project page/);
  assert.match(py, /Overview & Technical Specifications/);
  assert.match(py, /Live Inventory in Gera Imperium Alpha/);
});
