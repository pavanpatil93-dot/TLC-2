import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildCoBrokeShareUrl,
  buildWhiteLabelBrokerPitch,
  loadBrokerProfile,
  scrubPrivatePhonesFromText,
  stripReferralParamsForCanonical,
} from '../src/utils/brokerCoBrokeShare.js';
import { BrokerWhiteLabelModal } from '../src/components/BrokerWhiteLabelModal.js';

test('buildWhiteLabelBrokerPitch strictly scrubs vault PII, owner/CP numbers, and TLC numbers', () => {
  const scrubbed = scrubPrivatePhonesFromText('Call owner on +91 98765 43210 or TLC 97660 80099 now');
  assert.equal(scrubbed.includes('98765'), false);
  assert.equal(scrubbed.includes('97660'), false);

  const pitchWithBroker = buildWhiteLabelBrokerPitch(
    {
      id: 'prop-101',
      projectName: 'Gera Imperium Alpha',
      propertyType: 'Office',
      tab: 'Office Lease',
      location: 'Kharadi',
      carpetAreaSqFt: 2500,
      monthlyRent: 225000,
      furnishing: 'Warm Shell',
      description: 'Corner unit call 9876543210 or 9766080099 directly',
      ownerName: 'Secret Landlord',
      ownerPhone: '9876543210',
      unitNumber: 'A-1204',
      brokerPhone: '9123456789',
      pocPhone: '9999988888',
      tenantBrandPrivate: 'Confidential Bank',
    },
    { officialName: 'Gera Imperium Alpha', locality: 'Kharadi' },
    { brokerName: 'Suresh Nair', firmName: 'Apex Commercial', brokerPhone: '98220 11223' },
    { shareUrl: 'https://www.theleasingcompany.in/property/gera-imperium-alpha?ref=cp_apexcommercial' }
  );

  assert.equal(pitchWithBroker.includes('Secret Landlord'), false);
  assert.equal(pitchWithBroker.includes('9876543210'), false);
  assert.equal(pitchWithBroker.includes('A-1204'), false);
  assert.equal(pitchWithBroker.includes('9123456789'), false);
  assert.equal(pitchWithBroker.includes('9999988888'), false);
  assert.equal(pitchWithBroker.includes('9766080099'), false);
  assert.equal(pitchWithBroker.includes('Confidential Bank'), false);
  assert.ok(pitchWithBroker.includes('Contact: Suresh Nair (Apex Commercial) • 98220 11223'));
  assert.ok(pitchWithBroker.includes('2,500 sq.ft (Carpet)'));

  const neutralPitch = buildWhiteLabelBrokerPitch(
    {
      projectName: 'EON IT Park',
      propertyType: 'Office',
      tab: 'Office Outright',
      location: 'Kharadi',
      carpetAreaSqFt: 1000,
      salePrice: 15000000,
    },
    null,
    {}
  );
  assert.ok(neutralPitch.includes('Reply to schedule a site visit.'));
  assert.equal(neutralPitch.includes('97660'), false);
});

test('buildCoBrokeShareUrl sanitizes referral codes and stripReferralParamsForCanonical removes cp refs', () => {
  const plain = buildCoBrokeShareUrl('https://www.theleasingcompany.in/property/test-123');
  assert.equal(plain, 'https://www.theleasingcompany.in/property/test-123?ref=cp');

  const coded = buildCoBrokeShareUrl(
    'https://www.theleasingcompany.in/property/test-123',
    'Apex Commercial!'
  );
  assert.equal(coded, 'https://www.theleasingcompany.in/property/test-123?ref=cp_apexcommercial');

  assert.equal(
    stripReferralParamsForCanonical(coded),
    'https://www.theleasingcompany.in/property/test-123'
  );
  assert.equal(
    stripReferralParamsForCanonical('https://www.theleasingcompany.in/property/test-123?utm_source=wa&ref=cp_abc'),
    'https://www.theleasingcompany.in/property/test-123?utm_source=wa'
  );
});

test('loadBrokerProfile and BrokerWhiteLabelModal are SSR-safe in Node', () => {
  assert.deepEqual(loadBrokerProfile(), {});

  const closedHtml = renderToStaticMarkup(
    React.createElement(BrokerWhiteLabelModal, {
      open: false,
      property: { projectName: 'Test Tower', location: 'Baner' },
      canonicalUrl: 'https://www.theleasingcompany.in/property/test-tower',
      onClose: () => {},
    })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToStaticMarkup(
    React.createElement(BrokerWhiteLabelModal, {
      open: true,
      property: {
        projectName: 'Test Tower',
        location: 'Baner',
        propertyType: 'Office',
        tab: 'Office Lease',
        carpetAreaSqFt: 1800,
        monthlyRent: 144000,
      },
      canonicalUrl: 'https://www.theleasingcompany.in/property/test-tower',
      onClose: () => {},
    })
  );
  assert.ok(openHtml.includes('Broker Share (White-Label)'));
  assert.ok(openHtml.includes('Vault Protected'));
  assert.ok(openHtml.includes('Copy White-Label Pitch'));
  assert.ok(openHtml.includes('Share on WhatsApp'));
});
