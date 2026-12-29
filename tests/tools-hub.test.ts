import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  COMMERCIAL_TOOLS_CATALOG,
  buildToolsHubJsonLd,
} from '../src/utils/commercialToolsRegistry.js';
import { ToolsHubScreen } from '../src/screens/ToolsHubScreen.js';

test('COMMERCIAL_TOOLS_CATALOG has unique IDs, leading-slash routes, and non-empty descriptions', () => {
  const ids = new Set<string>();
  const routes = new Set<string>();
  assert.equal(COMMERCIAL_TOOLS_CATALOG.length, 6);

  for (const tool of COMMERCIAL_TOOLS_CATALOG) {
    assert.ok(tool.id.trim().length > 0);
    assert.equal(ids.has(tool.id), false, `Duplicate tool id: ${tool.id}`);
    ids.add(tool.id);

    assert.ok(tool.route.startsWith('/'), `Route must start with /: ${tool.route}`);
    assert.equal(routes.has(tool.route), false, `Duplicate route: ${tool.route}`);
    routes.add(tool.route);

    assert.ok(tool.title.trim().length > 5);
    assert.ok(tool.subtitle.trim().length > 15);
    assert.ok(tool.estimatedTime.trim().length > 0);
  }
});

test('buildToolsHubJsonLd produces valid CollectionPage and ItemList JSON-LD with canonical URLs', () => {
  const ld = buildToolsHubJsonLd('https://www.theleasingcompany.in') as Record<string, any>;
  assert.equal(ld['@context'], 'https://schema.org');
  assert.equal(ld['@type'], 'CollectionPage');
  assert.equal(ld.url, 'https://www.theleasingcompany.in/tools');
  assert.equal(ld.mainEntity['@type'], 'ItemList');
  assert.equal(ld.mainEntity.numberOfItems, 6);
  assert.equal(ld.mainEntity.itemListElement[0].position, 1);
  assert.equal(
    ld.mainEntity.itemListElement[0].url,
    'https://www.theleasingcompany.in/space-calculator'
  );
});

test('ToolsHubScreen renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(React.createElement(ToolsHubScreen));
  assert.ok(html.includes('Pune Commercial Calculators &amp; Insights Hub'));
  assert.ok(html.includes('Office Space &amp; Seating Calculator'));
  assert.ok(html.includes('Maharashtra Lease &amp; Stamp Duty Calculator'));
  assert.ok(html.includes('Pre-Leased 9-Year ROI &amp; Yield Analyzer'));
  assert.ok(html.includes('Fit-Out CapEx vs. Furnished Break-Even'));
  assert.ok(html.includes('Commercial Lease vs. Buy Analyzer'));
  assert.ok(html.includes('Pune Micro-Market Comparison'));
  assert.ok(html.includes('WhatsApp Advisory'));
});
