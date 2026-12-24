import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sanitizePublicDeveloperName,
  sanitizePublicReraNumber,
} from '../src/utils/projectDirectoryClassifier.js';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('DEV02 P005 PropertyDetailPage and PropertyDetailDrawer sanitize developer and RERA metadata', () => {
  assert.equal(sanitizePublicDeveloperName('N/A'), null);
  assert.equal(sanitizePublicDeveloperName('Unknown Developer'), null);
  assert.equal(sanitizePublicDeveloperName('Private Developer'), null);
  assert.equal(sanitizePublicDeveloperName('Panchshil Realty'), 'Panchshil Realty');
  assert.equal(sanitizePublicReraNumber('Verification Pending'), null);
  assert.equal(sanitizePublicReraNumber('P52100000123'), 'P52100000123');

  const propPage = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propPage, /sanitizePublicDeveloperName\(property\.developerName\)/);
  assert.match(propPage, /sanitizePublicDeveloperName\(parentProject\.developerName\)/);
  assert.match(propPage, /sanitizePublicReraNumber\(parentProject\.reraNumber\)/);

  const drawer = read('src/components/PropertyDetailDrawer.tsx');
  assert.match(drawer, /sanitizePublicDeveloperName\(property\.developerName\)/);
  assert.match(drawer, /sanitizePublicDeveloperName\(matchedProject\.developerName\)/);
  assert.match(drawer, /sanitizePublicReraNumber\(matchedProject\.reraNumber\)/);
});

test('DEV02 P005 ProjectDetailPage includes sticky mobile Call/WhatsApp/Site Visit bar and bottom clearance', () => {
  const projectPage = read('src/screens/ProjectDetailPage.tsx');
  assert.match(projectPage, /Sticky mobile project actions/);
  assert.match(projectPage, /pb-24 lg:pb-0/);
  assert.match(projectPage, /href=\{callHref\}/);
  assert.match(projectPage, /href=\{projectWhatsAppUrl\}/);
  assert.match(projectPage, /href="#tlc-project-enquiry"/);
});

test('DEV02 P005 Homepage surfaces quick discovery shortcuts and factual FAQs', () => {
  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /aria-label="Quick discovery shortcuts"/);
  assert.match(dashboard, /For Lease/);
  assert.match(dashboard, /For Sale/);
  assert.match(dashboard, /Pre-Leased/);
  assert.match(dashboard, /Coworking & Flex/);
  assert.match(dashboard, /makePublicSearchSnapshot\(/);
  assert.match(dashboard, /aria-label="Frequently asked questions"/);
  assert.match(dashboard, /How are commercial listings verified on TLC\?/);
});

test('DEV02 P005 AppShell drawer and store support Tools & Insights and direct /calculators & /intelligence URLs', () => {
  const shell = read('src/components/AppShell.tsx');
  assert.match(shell, /label: 'Tools & Insights'/);
  assert.match(shell, /label: 'Discovery & Tools'/);
  assert.match(shell, /label: 'Compare Properties'/);
  assert.match(shell, /label: 'Commercial Calculators'/);
  assert.match(shell, /label: 'Market Intelligence'/);

  const store = read('src/store/useTlcStore.ts');
  assert.match(store, /'\/calculators'/);
  assert.match(store, /'\/intelligence'/);
});
