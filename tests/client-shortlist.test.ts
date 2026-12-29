import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildShortlistShareUrl,
  buildShortlistWhatsAppSummary,
  clearShortlist,
  getShortlistIds,
  normalizeShortlistIds,
  parseShortlistIdsFromSearch,
  toggleShortlistId,
} from '../src/utils/clientShortlist.js';
import { TlcProvider } from '../src/store/useTlcStore.js';
import { ShortlistFloatingBar } from '../src/components/ShortlistFloatingBar.js';
import { ShortlistDeckScreen } from '../src/screens/ShortlistDeckScreen.js';

test('client shortlist enforces max-5 cap, deduplication, and clean ?ids= URL parsing', () => {
  const deduped = normalizeShortlistIds(['p1', 'p2', 'p1', 'p3', 'p4', 'p5', 'p6', 'bad id!']);
  assert.deepEqual(deduped, ['p1', 'p2', 'p3', 'p4', 'p5']);

  // Toggle adds up to 5, rejects 6th, removes existing
  let list: string[] = [];
  list = toggleShortlistId('a1', list);
  list = toggleShortlistId('a2', list);
  list = toggleShortlistId('a3', list);
  list = toggleShortlistId('a4', list);
  list = toggleShortlistId('a5', list);
  assert.equal(list.length, 5);
  assert.equal(toggleShortlistId('a6', list).length, 5);
  list = toggleShortlistId('a3', list);
  assert.deepEqual(list, ['a1', 'a2', 'a4', 'a5']);

  const shareUrl = buildShortlistShareUrl('https://www.theleasingcompany.in/', list);
  assert.equal(shareUrl, 'https://www.theleasingcompany.in/shortlist?ids=a1%2Ca2%2Ca4%2Ca5');

  const parsed = parseShortlistIdsFromSearch('?ids=a1,a2,a2,a3,a4,a5,a6');
  assert.deepEqual(parsed, ['a1', 'a2', 'a3', 'a4', 'a5']);
  assert.deepEqual(parseShortlistIdsFromSearch(''), []);
});

test('buildShortlistWhatsAppSummary strictly strips owner/CP phone numbers, names, and unit numbers', () => {
  const shareUrl = 'https://www.theleasingcompany.in/shortlist?ids=prop-1,prop-2';
  const msg = buildShortlistWhatsAppSummary(
    [
      {
        id: 'prop-1',
        projectName: 'Gera Imperium Alpha',
        propertyType: 'Office',
        tab: 'Office Lease',
        location: 'Kharadi',
        carpetAreaSqFt: 2000,
        monthlyRent: 180000,
        furnishing: 'Warm Shell',
        ownerName: 'Hidden Landlord',
        ownerPhone: '9876543210',
        unitNumber: 'C-501',
        brokerPhone: '9123456789',
        tenantBrandPrivate: 'Secret Bank',
      },
    ],
    shareUrl
  );

  assert.ok(msg.includes('Gera Imperium Alpha'));
  assert.ok(msg.includes('Kharadi'));
  assert.ok(msg.includes('2,000 sq.ft'));
  assert.ok(msg.includes(shareUrl));
  assert.equal(msg.includes('Hidden Landlord'), false);
  assert.equal(msg.includes('9876543210'), false);
  assert.equal(msg.includes('C-501'), false);
  assert.equal(msg.includes('9123456789'), false);
  assert.equal(msg.includes('Secret Bank'), false);
});

test('ShortlistFloatingBar and ShortlistDeckScreen render cleanly in Node SSR without window/localStorage', () => {
  assert.deepEqual(getShortlistIds(), []);
  assert.deepEqual(clearShortlist(), []);

  const emptyBar = renderToStaticMarkup(
    React.createElement(ShortlistFloatingBar, { ids: [], onClear: () => {} })
  );
  assert.equal(emptyBar, '');

  const barHtml = renderToStaticMarkup(
    React.createElement(ShortlistFloatingBar, {
      ids: ['p1', 'p2'],
      onClear: () => {},
      origin: 'https://www.theleasingcompany.in',
    })
  );
  assert.ok(barHtml.includes('Spaces Shortlisted'));
  assert.ok(barHtml.includes('Open Shortlist'));
  assert.ok(barHtml.includes('Copy Share Link'));

  const deckHtml = renderToStaticMarkup(
    React.createElement(TlcProvider, null, React.createElement(ShortlistDeckScreen))
  );
  assert.ok(deckHtml.includes('Curated Commercial Shortlist'));
  assert.ok(deckHtml.includes('Vault-safe presentation deck'));
});
