import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TlcProvider } from '../src/store/useTlcStore.ts';
import {
  projectPublicRequirement,
  type CommercialRequirementRow,
} from '../server/commercialRequirementsRoute.ts';
import { analyzeCommercialLeaseText } from '../server/leaseCheckerRoute.ts';
import { RequirementsBoardScreen } from '../src/screens/RequirementsBoardScreen.tsx';
import { LeaseCheckerScreen } from '../src/screens/LeaseCheckerScreen.tsx';
import { VastuScannerScreen } from '../src/screens/VastuScannerScreen.tsx';

test('commercialRequirements: strictly strips client/company/phone/email PII and renders SSR cleanly', () => {
  const row: CommercialRequirementRow = {
    id: 'req-1',
    req_code: 'REQ-2026-041',
    transaction_type: 'Lease',
    property_type: 'Office',
    micro_markets: ['Kharadi', 'Viman Nagar'],
    carpet_area_band: '3,000–5,000 sq. ft.',
    furnishing: 'Furnished',
    workstations_cabins: '45 WS / 4 Cabins',
    budget_range_inr: '₹3.5L – ₹5.0L / mo',
    move_in_timeline: '30 days',
    public_notes: 'Close to Metro corridor preferred.',
    status: 'active',
    client_name: 'Confidential VP Name',
    company_name: 'Secret Global Corp',
    client_phone: '9876543210',
    client_email: 'vp@secretglobal.com',
    created_by: 'admin@theleasingcompany.in',
    approved_at: '2026-12-29T10:00:00Z',
    created_at: '2026-12-29T09:00:00Z',
    updated_at: '2026-12-29T10:00:00Z',
  };

  const pub = projectPublicRequirement(row, 3);
  assert.equal(pub.reqCode, 'REQ-2026-041');
  assert.equal(pub.pitchCount, 3);
  const json = JSON.stringify(pub);
  assert.ok(!json.includes('Confidential VP Name'));
  assert.ok(!json.includes('Secret Global Corp'));
  assert.ok(!json.includes('9876543210'));
  assert.ok(!json.includes('vp@secretglobal.com'));
  assert.ok(!json.includes('admin@theleasingcompany.in'));

  const html = renderToStaticMarkup(
    React.createElement(
      TlcProvider,
      null,
      React.createElement(RequirementsBoardScreen, { initialRequirements: [pub] })
    )
  );
  assert.match(html, /REQ-2026-041/);
  assert.match(html, /I Have This Space/);
  assert.match(html, /Submit Your Requirement/);
  assert.ok(!html.includes('Secret Global Corp'));
  assert.ok(!html.includes('9876543210'));
});

test('leaseChecker: detects Pune commercial lease red flags and gates full report after top 2 findings', () => {
  const sampleClause = `
    The Lessee agrees to a lock-in period of 36 months and early exit requires payment of entire balance rent.
    CAM and maintenance charges shall be payable at actuals as decided by the Lessor.
    Rent escalation of 10% annually applies to the interest-free security deposit held without fixed refund timeline.
    Termination at the sole option of the Lessor with notice period of 6 months.
    Upon exit, the Lessee shall demolish and restore the premises to bare shell original condition.
    The Lessee shall not sub-let or assign the premises.
  `;
  const analysis = analyzeCommercialLeaseText(sampleClause);
  assert.equal(analysis.overallRiskScore, 'High');
  assert.ok(analysis.redFlagCount >= 4);
  assert.equal(analysis.findings.length, 6);
  assert.match(analysis.disclaimer, /not formal legal advice/);

  const html = renderToStaticMarkup(
    React.createElement(LeaseCheckerScreen, { initialAnalysis: analysis })
  );
  assert.match(html, /High Risk/);
  assert.match(html, /Unlock 4 More Clause Findings/);
  assert.match(html, /not formal legal advice/);
});

test('VastuScannerScreen: renders 16-zone compass, office elements, disclaimer, and review CTA in Node SSR', () => {
  const html = renderToStaticMarkup(React.createElement(VastuScannerScreen));
  assert.match(html, /Floor Plan &amp; Commercial Vastu Directional Scanner/);
  assert.match(html, /Main Entrance/);
  assert.match(html, /Owner \/ Director Cabin/);
  assert.match(html, /Pantry \/ Server Room/);
  assert.match(html, /Request Architect \/ Vastu Layout Review/);
  assert.match(html, /Indicative commercial Vastu guide/);
});
