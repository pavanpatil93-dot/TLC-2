import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createAiRouter } from '../server/ai/routes.js';
import type { GeminiInteractionsClient } from '../server/ai/client.js';
import {
  computeMissingIntakeChecklist,
  deterministicExtractShareText,
  extractShareIntakePackage,
  normalizeShareIntakeFields,
} from '../server/ai/shareIntakeExtractor.js';

test('PWA manifest.webmanifest and sw.js configure Android Share Target /intake/share', () => {
  const manifestRaw = fs.readFileSync(
    path.resolve(process.cwd(), 'public/manifest.webmanifest'),
    'utf8'
  );
  const manifest = JSON.parse(manifestRaw) as {
    share_target?: {
      action?: string;
      method?: string;
      enctype?: string;
      params?: {
        title?: string;
        text?: string;
        url?: string;
        files?: Array<{ name?: string; accept?: string[] }>;
      };
    };
  };
  assert.equal(
    manifest.share_target?.action,
    'https://www.theleasingcompany.in/intake/share'
  );
  assert.equal(manifest.share_target?.method, 'POST');
  assert.equal(manifest.share_target?.enctype, 'multipart/form-data');
  assert.equal(manifest.share_target?.params?.title, 'title');
  assert.equal(manifest.share_target?.params?.text, 'text');
  assert.equal(manifest.share_target?.params?.url, 'url');
  const accept = manifest.share_target?.params?.files?.[0]?.accept || [];
  assert.ok(accept.includes('application/pdf'));
  assert.ok(accept.includes('.pdf'));
  assert.ok(accept.includes('image/*'));
  assert.ok(accept.includes('.webp'));

  const swRaw = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  assert.ok(swRaw.includes("url.pathname === '/intake/share'"));
  assert.ok(swRaw.includes('https://www.theleasingcompany.in/intake/share'));
  assert.ok(swRaw.includes('request.formData()'));
  assert.ok(swRaw.includes("Response.redirect('/intake/share?receiving=1', 303)"));
});

test('shareIntakeExtractor never fabricates missing fields and builds missing checklist', async () => {
  const det = deterministicExtractShareText(
    'Gera Imperium Alpha\nKharadi, Pune\nMahaRERA: P52100012345\n1500 sq.ft carpet\n14 floors\nReady to Move\n₹95/sqft'
  );
  assert.equal(det.projectName, 'Gera Imperium Alpha');
  assert.equal(det.microMarket, 'Kharadi');
  assert.equal(det.mahareraNumber, 'P52100012345');
  assert.equal(det.carpetAreaSqft, 1500);
  assert.equal(det.totalFloors, 14);
  assert.equal(det.possessionStatus, 'Ready to Move');
  assert.equal(det.askingPsf, 95);
  assert.equal(det.askingRent, null);
  assert.equal(det.developerName, null);

  const normalized = normalizeShareIntakeFields({
    projectName: 'Panchshil Business Park',
    developerName: 'Panchshil Realty',
    mahareraNumber: 'INVALID-RERA',
    microMarket: 'Viman Nagar',
    amenities: ['Cafeteria', 'Cafeteria', 'EV Charging'],
  });
  assert.equal(normalized.mahareraNumber, null);
  assert.deepEqual(normalized.amenities, ['Cafeteria', 'EV Charging']);

  const checklist = computeMissingIntakeChecklist(det);
  assert.ok(checklist.missingForProject.some((c) => c.field === 'developerName'));
  assert.ok(checklist.missingForUnit.some((c) => c.field === 'unitNumber'));
  assert.ok(checklist.missingForUnit.some((c) => c.field === 'contact'));

  const mockClient: GeminiInteractionsClient = {
    interactions: {
      create: async () => ({
        output_text: JSON.stringify({
          projectName: 'EON Free Zone Phase 2',
          developerName: 'Panchshil Realty',
          mahareraNumber: 'P52100054321',
          microMarket: 'Kharadi',
          address: 'MIDC Knowledge Park, Kharadi, Pune',
          totalTowers: 2,
          totalFloors: 16,
          totalUnits: 120,
          possessionStatus: 'Ready to Move',
          possessionDate: 'Immediate',
          unitSizes: '2,500 - 25,000 sq.ft',
          typicalFloorPlate: '35,000 sq.ft',
          carpetAreaSqft: 2500,
          loadingPercent: 32,
          parkingRatio: '1:1000',
          powerBackup: '100% DG',
          floorHeight: '3.9m',
          askingPsf: null,
          askingRent: null,
          amenities: ['LEED Gold', 'Food Court'],
          highlights: ['IT/ITES SEZ Grade A'],
          description: 'Grade-A commercial campus in Kharadi.',
        }),
      }),
    },
  };

  const aiResult = await extractShareIntakePackage({
    pdf: {
      data: Buffer.from('%PDF-1.4\n%mock brochure').toString('base64'),
      mimeType: 'application/pdf',
      fileName: 'eon-brochure.pdf',
    },
    clientOverride: mockClient,
  });
  assert.equal(aiResult.usedAi, true);
  assert.equal(aiResult.extracted.projectName, 'EON Free Zone Phase 2');
  assert.equal(aiResult.extracted.askingPsf, null);
  assert.equal(aiResult.extracted.askingRent, null);
  assert.ok(aiResult.missingForUnit.some((c) => c.field === 'askingPriceOrRent'));
});

test('POST /api/ai/assistant/extract-share-intake enforces team auth guard', async () => {
  let allowStaff = false;
  const app = express();
  app.use(
    '/api/ai/assistant',
    createAiRouter({
      authMiddleware: (_req, res, next) => {
        if (!allowStaff) {
          res.status(403).json({ ok: false, message: 'TLC team access required.' });
          return;
        }
        next();
      },
      clientOverride: {
        interactions: {
          create: async () => ({
            output_text: JSON.stringify({
              projectName: 'Amar Business Zone',
              developerName: 'Amar Builders',
              mahareraNumber: null,
              microMarket: 'Baner',
              address: null,
              totalTowers: null,
              totalFloors: null,
              totalUnits: null,
              possessionStatus: null,
              possessionDate: null,
              unitSizes: null,
              typicalFloorPlate: null,
              carpetAreaSqft: null,
              loadingPercent: null,
              parkingRatio: null,
              powerBackup: null,
              floorHeight: null,
              askingPsf: null,
              askingRent: null,
              amenities: [],
              highlights: [],
              description: null,
            }),
          }),
        },
      },
    })
  );

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const blocked = await fetch(`${baseUrl}/api/ai/assistant/extract-share-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Amar Business Zone Baner' }),
    });
    assert.equal(blocked.status, 403);

    allowStaff = true;
    const allowed = await fetch(`${baseUrl}/api/ai/assistant/extract-share-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Amar Business Zone Baner' }),
    });
    assert.equal(allowed.status, 200);
    const json = (await allowed.json()) as {
      ok: boolean;
      result: { extracted: { projectName: string | null; microMarket: string | null } };
    };
    assert.equal(json.ok, true);
    assert.equal(json.result.extracted.projectName, 'Amar Business Zone');
    assert.equal(json.result.extracted.microMarket, 'Baner');
  } finally {
    server.close();
  }
});
