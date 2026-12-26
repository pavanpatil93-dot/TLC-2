import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import {
  type ShareIntakeExtractionResult,
} from '../server/ai/shareIntakeExtractor.js';
import {
  type PublicAutoPublishPayload,
  type WhatsAppMediaAndMessagingAdapter,
  createInMemoryWhatsAppIntakeQueueStore,
  createWhatsAppIntakeRouter,
  extractIncomingWhatsAppMessages,
  processQueuedWhatsAppMessage,
  stripVaultFromPayload,
  verifyWhatsAppWebhookSignature,
} from '../server/webhooks/whatsappIntake.js';
import { emptyUnit } from '../src/utils/aiPropertyParser.js';

function signBody(body: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(Buffer.from(body, 'utf8')).digest('hex')}`;
}

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

function makeCompleteExtraction(overrides?: {
  maharera?: string | null;
  constructionStatus?: string | null;
  areaBasis?: 'carpet' | 'built_up' | 'saleable' | 'unknown';
  discrepancyWarning?: boolean;
}): ShareIntakeExtractionResult {
  const unit = emptyUnit();
  unit.unit_number = '702-A';
  unit.floor = '7';
  unit.label = 'Office 702-A';
  unit.asset_type = 'Office';
  unit.transaction_type = 'lease';
  unit.area_sqft = 2400;
  unit.area_basis = overrides?.areaBasis ?? 'carpet';
  unit.carpet_sqft = 2400;
  unit.rent_monthly = 180_000;
  if (overrides?.discrepancyWarning) {
    unit.parking_note = 'Inclusive of GST';
    unit.cost_breakdown = {
      psf: 10000,
      agreement_value: 20_000_000,
      stamp_duty: null,
      gst: 2_400_000,
      gst_rate_pct: 12,
      gst_segment_cue: 'commercial',
      registration: null,
      parking_cost: null,
      parking_note: null,
      other_charges: null,
      total_all_inclusive: 25_000_000,
    };
  }
  return {
    extracted: {
      projectName: 'Epitome Business Centre',
      developerName: 'Epitome Group',
      mahareraNumber: overrides?.maharera ?? null,
      microMarket: 'Hadapsar',
      address: 'Hadapsar, Pune',
      totalTowers: 1,
      totalFloors: 12,
      totalUnits: 60,
      possessionStatus: overrides?.constructionStatus === undefined ? 'Ready to Move' : overrides.constructionStatus,
      possessionDate: null,
      unitSizes: '2,400 sq.ft.',
      typicalFloorPlate: null,
      carpetAreaSqft: 2400,
      loadingPercent: null,
      parkingRatio: null,
      powerBackup: null,
      floorHeight: null,
      askingPsf: null,
      askingRent: 180_000,
      amenities: [],
      highlights: [],
      description: 'Warm shell office in Hadapsar',
    },
    parsed: {
      kind: 'supply',
      brand: 'tlc',
      project: {
        name: 'Epitome Business Centre',
        developer: 'Epitome Group',
        micro_market: 'Hadapsar',
        maharera: overrides?.maharera ?? null,
        phase_or_tower: null,
      },
      units: [unit],
      contacts_vault: [
        {
          name: 'Raj Broker',
          phone: '9822044112',
          firm: 'Pune Estates',
          role: 'broker',
        },
      ],
      missing_fields: [],
      warnings: [],
    },
    missingForProject: [],
    missingForUnit: [],
    usedAi: true,
    warnings: [],
  };
}

function makeFakeMediaAdapter(mediaBytes?: Buffer) {
  const replies: Array<{ to: string; body: string }> = [];
  const uploads: string[] = [];
  const adapter: WhatsAppMediaAndMessagingAdapter = {
    async downloadMedia() {
      return {
        buffer: mediaBytes ?? Buffer.from('%PDF-1.4 fake-brochure-bytes'),
        mimeType: 'application/pdf',
      };
    },
    async uploadToStorage({ sha256, mimeType }) {
      const ext = mimeType.includes('pdf') ? 'pdf' : 'jpg';
      const pathKey = `whatsapp-intake/${sha256}.${ext}`;
      uploads.push(pathKey);
      return pathKey;
    },
    async sendWhatsAppReply(to, body) {
      replies.push({ to, body });
    },
  };
  return { adapter, replies, uploads };
}

test('SQL migration defines whatsapp_intake_queue with idempotency unique key and RLS', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261226120000_whatsapp_intake_queue.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.whatsapp_intake_queue/i);
  assert.match(sql, /wa_message_id TEXT UNIQUE NOT NULL/i);
  assert.match(sql, /media_sha256 TEXT/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
});

test('verifyWhatsAppWebhookSignature validates HMAC-SHA256 and rejects tampered payloads', () => {
  const secret = 'test-meta-app-secret';
  const raw = Buffer.from('{"object":"whatsapp_business_account"}', 'utf8');
  const validSig = signBody(raw.toString('utf8'), secret);

  assert.equal(verifyWhatsAppWebhookSignature(raw, validSig, secret), true);
  assert.equal(verifyWhatsAppWebhookSignature(raw, validSig, 'wrong-secret'), false);
  assert.equal(
    verifyWhatsAppWebhookSignature(Buffer.from('{"tampered":true}'), validSig, secret),
    false
  );
  assert.equal(verifyWhatsAppWebhookSignature(raw, undefined, secret), false);
  assert.equal(verifyWhatsAppWebhookSignature(raw, 'sha256=bad', secret), false);
});

test('webhook GET handshake, POST signature check, status receipt ignore, and wa_message_id idempotency', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter } = makeFakeMediaAdapter();
  const verifyToken = 'tlc-verify-123';
  const appSecret = 'tlc-secret-456';

  const app = express();
  app.use(
    createWhatsAppIntakeRouter({
      queueStore,
      mediaAdapter: adapter,
      verifyToken,
      appSecret,
      extract: async () => makeCompleteExtraction(),
    })
  );

  await withServer(app, async (baseUrl) => {
    // GET handshake valid
    const okRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp-intake?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=CHALLENGE_99`
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), 'CHALLENGE_99');

    // GET handshake invalid
    const badRes = await fetch(
      `${baseUrl}/api/webhooks/whatsapp-intake?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE_99`
    );
    assert.equal(badRes.status, 403);

    // POST missing/bad signature -> 401
    const body = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                statuses: [{ id: 'wamid.receipt1', status: 'read' }],
                messages: [
                  {
                    id: 'wamid.msg1',
                    from: '919822000111',
                    type: 'text',
                    text: { body: 'Office for lease at Epitome Business Centre' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const unauth = await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) },
      body,
    });
    assert.equal(unauth.status, 401);

    // First valid POST -> queued: 1, ignored: 0
    const sig = signBody(body, appSecret);
    const first = await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body,
    });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { ok: true, queued: 1, ignored: 0 });

    // Duplicate delivery with same wa_message_id -> queued: 0, ignored: 1
    const second = await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body,
    });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { ok: true, queued: 0, ignored: 1 });

    // Status-only webhook ignored completely
    const msgs = extractIncomingWhatsAppMessages({
      entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'r1', status: 'read' }] } }] }],
    });
    assert.equal(msgs.length, 0);
  });
});

test('SHA-256 dedupe skips re-parsing duplicate media while still linking the second message', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const samePdf = Buffer.from('%PDF-1.4 identical-brochure-content-for-dedupe');
  const { adapter, replies } = makeFakeMediaAdapter(samePdf);
  let extractCalls = 0;

  const deps = {
    queueStore,
    mediaAdapter: adapter,
    extract: async () => {
      extractCalls += 1;
      return makeCompleteExtraction({ maharera: null });
    },
    publishListing: async () => ({
      projectId: 'prj-cp-0100',
      unitId: 'unit-702-a',
      slug: 'epitome-business-centre-702-a',
    }),
  };

  const first = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.pdf1',
    sender_phone: '919822000111',
    message_type: 'document',
    raw_text: null,
    media_id: 'media-1',
    media_mime: 'application/pdf',
  });
  const res1 = await processQueuedWhatsAppMessage(first.row, deps);
  assert.equal(res1?.status, 'published');
  assert.equal(extractCalls, 1);

  const second = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.pdf2',
    sender_phone: '919822000222',
    message_type: 'document',
    raw_text: null,
    media_id: 'media-2',
    media_mime: 'application/pdf',
  });
  const res2 = await processQueuedWhatsAppMessage(second.row, deps);
  assert.equal(extractCalls, 1, 'Expected Gemini extractor NOT to be re-invoked for identical SHA-256');
  assert.equal(res2?.status, 'published');
  assert.equal(res2?.linked_project_id, 'prj-cp-0100');
  assert.equal(res2?.linked_unit_id, 'unit-702-a');
  assert.equal(res2?.parsed_payload?.dedupedFromMessageId, 'wamid.pdf1');
  assert.ok(replies.some((r) => r.to === '919822000222' && /Duplicate file already processed/i.test(r.body)));
});

test('auto-publish succeeds without MahaRERA, enforces TLC brand, strips vault, and sends live + /share/:slug links', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter, replies } = makeFakeMediaAdapter();
  let capturedPublic: PublicAutoPublishPayload | null = null;
  let capturedVaultSender: string | null = null;
  let capturedVaultCount = 0;

  const enqueued = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.auto1',
    sender_phone: '919822099988',
    message_type: 'text',
    raw_text: 'Epitome Business Centre 702-A ready to move office 2400 sqft carpet rent 1.8 Lac',
    media_id: null,
    media_mime: null,
  });

  const result = await processQueuedWhatsAppMessage(enqueued.row, {
    queueStore,
    mediaAdapter: adapter,
    extract: async () => makeCompleteExtraction({ maharera: null }),
    publishListing: async (pub, vault) => {
      capturedPublic = pub;
      capturedVaultSender = vault.senderPhone;
      capturedVaultCount = vault.contactsVault.length;
      return {
        projectId: 'prj-cp-0200',
        unitId: 'prop-702-a',
        slug: pub.shareSlug,
      };
    },
  });

  assert.equal(result?.status, 'published');
  assert.equal(capturedPublic?.brand, 'TLC');
  assert.equal(capturedPublic?.mahareraNumber, null);
  assert.equal(capturedVaultSender, '919822099988');
  assert.equal(capturedVaultCount, 2, 'Expected both extracted broker and WA sender in internal vault');
  assert.equal('contacts_vault' in (capturedPublic as unknown as Record<string, unknown>), false);
  assert.equal('sender_phone' in (capturedPublic as unknown as Record<string, unknown>), false);

  const reply = replies[0]?.body ?? '';
  assert.match(reply, /Published on TLC/i);
  assert.match(reply, /Epitome Business Centre/);
  assert.match(reply, /Hadapsar/);
  assert.match(reply, /https:\/\/www\.theleasingcompany\.in\/properties\/prop-702-a/);
  assert.match(reply, /https:\/\/www\.theleasingcompany\.in\/share\//);
  assert.doesNotMatch(reply, /9822044112|9822099988/);
});

test('missing checklist field or non-empty discrepancy_notes routes to needs_review without auto-publishing', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter, replies } = makeFakeMediaAdapter();
  let publishCalled = false;

  const missingStatus = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.rev1',
    sender_phone: '919822000333',
    message_type: 'text',
    raw_text: 'Draft missing construction status',
    media_id: null,
    media_mime: null,
  });
  const res1 = await processQueuedWhatsAppMessage(missingStatus.row, {
    queueStore,
    mediaAdapter: adapter,
    extract: async () => makeCompleteExtraction({ constructionStatus: null }),
    publishListing: async () => {
      publishCalled = true;
      return { projectId: 'p', unitId: 'u', slug: 's' };
    },
  });
  assert.equal(publishCalled, false);
  assert.equal(res1?.status, 'needs_review');
  assert.ok(res1?.missing_fields.includes('Construction Status'));
  assert.match(replies[0]?.body ?? '', /Saved to TLC Review Queue/i);
  assert.match(replies[0]?.body ?? '', /Construction Status/);
  assert.match(replies[0]?.body ?? '', /\/share-intake\?reviewId=/);

  const withDiscrepancy = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.rev2',
    sender_phone: '919822000444',
    message_type: 'text',
    raw_text: 'Draft with GST/package discrepancy',
    media_id: null,
    media_mime: null,
  });
  const res2 = await processQueuedWhatsAppMessage(withDiscrepancy.row, {
    queueStore,
    mediaAdapter: adapter,
    extract: async () => makeCompleteExtraction({ discrepancyWarning: true }),
    publishListing: async () => {
      publishCalled = true;
      return { projectId: 'p', unitId: 'u', slug: 's' };
    },
  });
  assert.equal(publishCalled, false);
  assert.equal(res2?.status, 'needs_review');
  assert.ok((res2?.discrepancy_notes.length ?? 0) > 0);
  assert.match(replies[1]?.body ?? '', /Flagged:/i);
});

test('stripVaultFromPayload removes nested vault fields and base64 strings recursively', () => {
  const cleaned = stripVaultFromPayload({
    title: 'Office A',
    sender_phone: '919822044112',
    contacts_vault: [{ phone: '9822044112' }],
    nested: {
      ownerPhone: '9822000111',
      broker_phone: '9822000222',
      photo: 'data:image/png;base64,iVBORw0KGgo=',
      area: 1200,
    },
  });
  assert.equal('sender_phone' in cleaned, false);
  assert.equal('contacts_vault' in cleaned, false);
  assert.equal('ownerPhone' in cleaned.nested, false);
  assert.equal('broker_phone' in cleaned.nested, false);
  assert.equal(cleaned.nested.area, 1200);
  assert.doesNotMatch(JSON.stringify(cleaned), /iVBORw0KGgo|9822044112|9822000111|9822000222/);
});
