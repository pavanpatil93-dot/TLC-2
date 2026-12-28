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
  diagnoseWhatsAppWebhookSignature,
  extractIncomingWhatsAppMessages,
  formatIntakeTitleFallback,
  formatInternalTeamConfirmationReply,
  formatLivePublishedWhatsAppNotification,
  isInternalTeamSender,
  markQueueRowPublishedAndNotify,
  processQueuedWhatsAppMessage,
  stripTriggerKeyword,
  stripVaultFromPayload,
  verifyWhatsAppWebhookSignature,
} from '../server/webhooks/whatsappIntake.js';
import {
  isWithinRoundingTolerance,
  validateCommercialAskingPrice,
} from '../server/inventoryPricingPolicy.js';
import { UserRole } from '../src/types/tlc.js';
import {
  emptyUnit,
  findSilentDuplicateUnitMatches,
} from '../src/utils/aiPropertyParser.js';
import { canAccessRoute } from '../src/utils/permissions.js';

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
      brand: 'TLC',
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
    assert.deepEqual(await first.json(), { ok: true, queued: 1, buffered: 0, ignored: 0 });

    // Duplicate delivery with same wa_message_id -> queued: 0, buffered: 0, ignored: 1
    const second = await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body,
    });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { ok: true, queued: 0, buffered: 0, ignored: 1 });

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

test('webhook router logs concise non-sensitive status, counts, and signature failure reasons', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter } = makeFakeMediaAdapter();
  const logs: string[] = [];
  const logger = {
    info: (...args: unknown[]) => logs.push(args.join(' ')),
    warn: (...args: unknown[]) => logs.push(args.join(' ')),
    error: (...args: unknown[]) => logs.push(args.join(' ')),
  };
  const verifyToken = 'tlc-verify-log-secret';
  const appSecret = 'tlc-app-log-secret';

  const app = express();
  app.use(
    createWhatsAppIntakeRouter({
      queueStore,
      mediaAdapter: adapter,
      verifyToken,
      appSecret,
      logger,
      extract: async () => makeCompleteExtraction(),
    })
  );

  assert.equal(
    diagnoseWhatsAppWebhookSignature(Buffer.from('{}'), undefined, appSecret).valid
      ? 'ok'
      : (diagnoseWhatsAppWebhookSignature(Buffer.from('{}'), undefined, appSecret) as { reason: string }).reason,
    'missing_signature_header'
  );
  assert.equal(
    (diagnoseWhatsAppWebhookSignature(Buffer.from('{}'), 'md5=abc', appSecret) as { reason: string }).reason,
    'invalid_signature_prefix'
  );
  assert.equal(
    (diagnoseWhatsAppWebhookSignature(Buffer.from('{}'), 'sha256=not-hex', appSecret) as { reason: string }).reason,
    'invalid_signature_format'
  );

  await withServer(app, async (baseUrl) => {
    await fetch(
      `${baseUrl}/api/webhooks/whatsapp-intake?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`
    );

    const payload = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  {
                    id: 'wamid.log1',
                    from: '919766080099',
                    type: 'text',
                    text: { body: 'Sensitive internal note 9763460613' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + 'a'.repeat(64) },
      body: payload,
    });

    const sig = signBody(payload, appSecret);
    await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: payload,
    });
    await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: payload,
    });
  });

  const joined = logs.join('\n');
  assert.match(joined, /GET webhook status=403 reason=verify_token_mismatch/);
  assert.match(joined, /POST webhook status=401 reason=signature_mismatch/);
  assert.match(joined, /POST webhook status=200 messageCount=1 queued=1 buffered=0 ignored=0/);
  assert.match(joined, /POST webhook status=200 messageCount=1 queued=0 buffered=0 ignored=1/);
  // Never log secrets, phones, or message content
  assert.doesNotMatch(joined, /tlc-verify-log-secret|tlc-app-log-secret|9766080099|9763460613|Sensitive internal/);
});

test('internal team senders (9766880099, 9766080099) log to needs_review with short confirmation reply only', async () => {
  assert.equal(isInternalTeamSender('9766880099'), true);
  assert.equal(isInternalTeamSender('+91 97660 80099'), true);
  assert.equal(isInternalTeamSender('919766080099'), true);
  assert.equal(isInternalTeamSender('09766880099'), true);
  assert.equal(isInternalTeamSender('919822000111'), false);

  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter, replies, uploads } = makeFakeMediaAdapter();
  let extractCalled = false;
  let publishCalled = false;

  const textMsg = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.team1',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: 'Gera Imperium Alpha, Kharadi, 1200 sq ft office, rent 1.1L/mo',
    media_id: null,
    media_mime: null,
  });

  const docMsg = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.team2',
    sender_phone: '9766880099',
    message_type: 'document',
    raw_text: 'SBH3 Baner Showroom Print.pdf',
    media_id: 'media-team-pdf',
    media_mime: 'application/pdf',
  });

  const deps = {
    queueStore,
    mediaAdapter: adapter,
    extract: async () => {
      extractCalled = true;
      return makeCompleteExtraction();
    },
    publishListing: async () => {
      publishCalled = true;
      return { projectId: 'p', unitId: 'u', slug: 's' };
    },
  };

  const resText = await processQueuedWhatsAppMessage(textMsg.row, deps);
  const resDoc = await processQueuedWhatsAppMessage(docMsg.row, deps);

  assert.equal(extractCalled, false);
  assert.equal(publishCalled, false);
  assert.equal(resText?.status, 'needs_review');
  assert.equal(resDoc?.status, 'needs_review');
  assert.equal(uploads.length, 1, 'Expected internal document attachment to be archived');
  assert.equal(resText?.parsed_payload?.internalTeamSender, true);
  assert.equal('sender_phone' in (resText?.parsed_payload ?? {}), false);
  assert.equal(resText?.contacts_vault[0]?.phone, '9766080099');
  assert.equal(resDoc?.contacts_vault[0]?.phone, '9766880099');

  assert.equal(replies.length, 2);
  for (const r of replies) {
    assert.equal(r.body, formatInternalTeamConfirmationReply({ queueId: r.to === '919766080099' ? textMsg.row.id : docMsg.row.id }));
    assert.doesNotMatch(r.body, /\?|Missing:|Flagged:|Review Link:/i);
  }

  // Also ensure media download failure still logs internal message cleanly as needs_review
  const failingMediaAdapter: WhatsAppMediaAndMessagingAdapter = {
    ...adapter,
    async downloadMedia() {
      throw new Error('Missing token');
    },
  };
  const failDocMsg = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.team3',
    sender_phone: '919766080099',
    message_type: 'document',
    raw_text: 'Flyer',
    media_id: 'media-missing',
    media_mime: 'application/pdf',
  });
  const resFailDoc = await processQueuedWhatsAppMessage(failDocMsg.row, {
    ...deps,
    mediaAdapter: failingMediaAdapter,
  });
  assert.equal(resFailDoc?.status, 'needs_review');
  assert.equal(resFailDoc?.error_reason, null);
  assert.ok(resFailDoc?.discrepancy_notes.length === 1);
});

test('universal tlc27 trigger gateway buffers any sender, rejects empty triggers, and keeps external replies private', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter, replies } = makeFakeMediaAdapter();
  const logs: string[] = [];
  const logger = {
    info: (...args: unknown[]) => logs.push(args.join(' ')),
    warn: (...args: unknown[]) => logs.push(args.join(' ')),
    error: (...args: unknown[]) => logs.push(args.join(' ')),
  };
  const appSecret = 'tlc-trigger-secret';
  let now = 1_000_000;
  let publishCalled = false;

  const app = express();
  app.use(
    createWhatsAppIntakeRouter({
      queueStore,
      mediaAdapter: adapter,
      appSecret,
      logger,
      requireTriggerKeyword: true,
      nowMs: () => now,
      isAuthorizedStaffSender: async (phone) => String(phone || '').endsWith('9766080099'),
      extract: async () => makeCompleteExtraction(),
      publishListing: async () => {
        publishCalled = true;
        return { projectId: 'p', unitId: 'u', slug: 's' };
      },
    })
  );

  const sendWebhook = async (baseUrl: string, id: string, from: string, text: string) => {
    const body = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [{ id, from, type: 'text', text: { body: text } }],
              },
            },
          ],
        },
      ],
    });
    const res = await fetch(`${baseUrl}/api/webhooks/whatsapp-intake`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signBody(body, appSecret),
      },
      body,
    });
    return res.json();
  };

  await withServer(app, async (baseUrl) => {
    // 1. Standalone tlc27 with empty buffer -> no queue row, helpful reply
    const emptyTrig = await sendWebhook(baseUrl, 'wamid.empty1', '919999999999', 'tlc27');
    assert.deepEqual(emptyTrig, { ok: true, queued: 0, buffered: 0, ignored: 1 });
    assert.equal((await queueStore.listRecent(10)).length, 0);

    // 2. External sender normal message -> buffered silently, NOT dropped
    const extBuf = await sendWebhook(
      baseUrl,
      'wamid.ext1',
      '919999999999',
      'Baner 1800 sq ft office for lease'
    );
    assert.deepEqual(extBuf, { ok: true, queued: 0, buffered: 1, ignored: 0 });
    assert.equal((await queueStore.listRecent(10)).length, 0);

    // 3. External sender follow-up trigger within 90s -> ONE needs_review draft, stripped text
    now += 20_000;
    const extTrig = await sendWebhook(baseUrl, 'wamid.ext2', '919999999999', 'tlc 27');
    assert.deepEqual(extTrig, { ok: true, queued: 1, buffered: 0, ignored: 0 });

    // 4. Staff sender normal message + trigger -> buffered then ONE needs_review draft
    const buf = await sendWebhook(
      baseUrl,
      'wamid.staff1',
      '919766080099',
      'Gera Imperium Alpha Kharadi 2500 sq ft bare shell'
    );
    assert.deepEqual(buf, { ok: true, queued: 0, buffered: 1, ignored: 0 });

    now += 30_000;
    const trig = await sendWebhook(baseUrl, 'wamid.staff2', '919766080099', 'tlc 27');
    assert.deepEqual(trig, { ok: true, queued: 1, buffered: 0, ignored: 0 });

    // Allow setImmediate background workers to complete
    await new Promise((resolve) => setTimeout(resolve, 60));

    const recent = await queueStore.listRecent(10);
    assert.equal(recent.length, 2);
    for (const row of recent) {
      assert.equal(row.status, 'needs_review');
      assert.doesNotMatch(row.raw_text ?? '', /\btlc\s*27\b/i);
    }

    // Delete works cleanly
    const deleted = await queueStore.deleteById(recent[0].id);
    assert.equal(deleted, true);
  });

  assert.equal(publishCalled, false, 'Trigger gateway must never auto-publish directly');
  assert.doesNotMatch(logs.join('\n'), /ignored external sender/);

  const extEmptyReply = replies.find((r) => r.to === '919999999999' && /No property details found/.test(r.body));
  assert.ok(extEmptyReply, 'Expected empty-buffer reply for standalone tlc27');

  const extConfirmReply = replies.find((r) => r.to === '919999999999' && /Received!/.test(r.body));
  assert.ok(extConfirmReply, 'Expected safe confirmation reply for external sender');
  assert.doesNotMatch(extConfirmReply!.body, /\/share-intake|reviewId=/i);

  assert.equal(stripTriggerKeyword('Office in Baner tlc 27'), 'Office in Baner');
  assert.equal(
    formatIntakeTitleFallback({
      projectName: '<UNTRUSTED_INPUT>',
      rawText: '<UNTRUSTED_INPUT> Solitaire Business Hub Baner showroom',
    }),
    'Solitaire Business Hub Baner showroom'
  );
  assert.equal(
    formatIntakeTitleFallback({ rawText: '<UNTRUSTED_INPUT></UNTRUSTED_INPUT>' }),
    'New WhatsApp Forward'
  );
});

test('markQueueRowPublishedAndNotify sends one LIVE notification without internal links and never blocks on WA failure', async () => {
  const queueStore = createInMemoryWhatsAppIntakeQueueStore();
  const { adapter, replies } = makeFakeMediaAdapter();

  const enqueued = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.pubnotify1',
    sender_phone: '919822000555',
    message_type: 'text',
    raw_text: 'Gera Imperium Alpha Kharadi 1200 sqft office',
    media_id: null,
    media_mime: null,
  });

  const liveUrl = 'https://www.theleasingcompany.in/commercial/office-for-lease-kharadi-pune-123';
  const expectedText = formatLivePublishedWhatsAppNotification({
    title: 'Gera Imperium Alpha',
    liveUrl,
  });
  assert.equal(
    expectedText,
    [
      '✅ Your property is now LIVE on The Leasing Company!',
      'Title: Gera Imperium Alpha',
      `Link: ${liveUrl}`,
    ].join('\n')
  );
  assert.doesNotMatch(expectedText, /\/share-intake|reviewId=|contacts_vault/i);

  // First publish -> sends notification & stores published_notification_sent_at
  const first = await markQueueRowPublishedAndNotify({
    id: enqueued.row.id,
    title: 'Gera Imperium Alpha',
    liveUrl,
    linkedUnitId: 'unit-123',
    queueStore,
    mediaAdapter: adapter,
  });
  assert.equal(first.ok, true);
  assert.equal(first.notificationSent, true);
  assert.equal(first.alreadyNotified, false);
  assert.equal(first.row?.status, 'published');
  assert.ok(first.row?.parsed_payload?.published_notification_sent_at);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].to, '919822000555');
  assert.equal(replies[0].body, expectedText);

  // Re-save / edit -> must NOT send duplicate WhatsApp message
  const second = await markQueueRowPublishedAndNotify({
    id: enqueued.row.id,
    title: 'Gera Imperium Alpha Updated',
    liveUrl,
    queueStore,
    mediaAdapter: adapter,
  });
  assert.equal(second.ok, true);
  assert.equal(second.notificationSent, false);
  assert.equal(second.alreadyNotified, true);
  assert.equal(replies.length, 1);

  // Non-blocking error handling when WhatsApp rejects (e.g. outside 24h window)
  const enqueuedFail = await queueStore.enqueueIfAbsent({
    wa_message_id: 'wamid.pubnotify2',
    sender_phone: '919822000666',
    message_type: 'text',
    raw_text: 'SBH3 Baner showroom',
    media_id: null,
    media_mime: null,
  });
  const warnLogs: string[] = [];
  const failRes = await markQueueRowPublishedAndNotify({
    id: enqueuedFail.row.id,
    title: 'SBH3 Baner',
    liveUrl: 'https://www.theleasingcompany.in/projects/sbh3-baner',
    queueStore,
    mediaAdapter: {
      async sendWhatsAppReply() {
        throw new Error('Outside 24h customer service window');
      },
    },
    logger: {
      info: () => {},
      warn: (...args: unknown[]) => warnLogs.push(args.join(' ')),
      error: () => {},
    },
  });
  assert.equal(failRes.ok, true);
  assert.equal(failRes.notificationSent, false);
  assert.equal(failRes.row?.status, 'published');
  assert.match(warnLogs.join('\n'), /\[wa-intake\] publish notify skipped\/failed/);
});

test('pricing policy enforces ±2% rounding tolerance and allows pre-leased Sale + Monthly Rent together', () => {
  assert.equal(isWithinRoundingTolerance(10_000_000, 10_180_000, 0.02), true);
  assert.equal(isWithinRoundingTolerance(10_000_000, 10_500_000, 0.02), false);

  const tolPass = validateCommercialAskingPrice(
    'sale',
    { priceOrRent: 10_000_000, priceSale: 10_180_000 },
    'INR'
  );
  assert.equal(tolPass.ok, true);

  const tolFail = validateCommercialAskingPrice(
    'sale',
    { priceOrRent: 10_000_000, priceSale: 10_500_000 },
    'INR'
  );
  assert.equal(tolFail.ok, false);

  const preLeasedOk = validateCommercialAskingPrice(
    'pre-leased',
    { priceOrRent: 25_000_000, priceSale: 25_000_000, rent: 165_000 },
    'INR'
  );
  assert.equal(preLeasedOk.ok, true);
});

test('findSilentDuplicateUnitMatches matches project + normalized unit + tx group and ignores archived, other tx, other unit, and self', () => {
  const existing = [
    {
      id: 'prop-self',
      projectId: 'prj-1',
      projectName: 'Gera Imperium Alpha',
      unitNumber: 'Unit 602',
      transactionType: 'Lease',
      portfolio: 'Commercial',
      archiveStatus: 'Active',
      propertyCode: 'TLC-001',
    },
    {
      id: 'prop-match',
      projectId: 'prj-1',
      projectName: 'Gera Imperium Alpha',
      unitNumber: '602',
      transactionType: 'Lease',
      portfolio: 'Commercial',
      archiveStatus: 'Active',
      propertyCode: 'TLC-002',
    },
    {
      id: 'prop-archived',
      projectId: 'prj-1',
      projectName: 'Gera Imperium Alpha',
      unitNumber: '602',
      transactionType: 'Lease',
      portfolio: 'Commercial',
      archiveStatus: 'Archived',
      propertyCode: 'TLC-003',
    },
    {
      id: 'prop-other-tx',
      projectId: 'prj-1',
      projectName: 'Gera Imperium Alpha',
      unitNumber: '602',
      transactionType: 'Sale',
      portfolio: 'Commercial',
      archiveStatus: 'Active',
      propertyCode: 'TLC-004',
    },
    {
      id: 'prop-other-unit',
      projectId: 'prj-1',
      projectName: 'Gera Imperium Alpha',
      unitNumber: '704',
      transactionType: 'Lease',
      portfolio: 'Commercial',
      archiveStatus: 'Active',
      propertyCode: 'TLC-005',
    },
  ];
  const matches = findSilentDuplicateUnitMatches(
    {
      id: 'prop-self',
      projectId: 'prj-1',
      projectName: 'Gera Imperium Alpha',
      unitNumber: 'Office 602',
      transactionType: 'Lease',
    },
    existing
  );
  assert.deepEqual(
    matches.map((m) => m.id),
    ['prop-match']
  );
});

test('canAccessRoute allows share-intake only for active submission/staff roles', () => {
  const allowed = [
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL_MANAGER,
    UserRole.RESIDENTIAL_MANAGER,
    UserRole.INVENTORY_MANAGER,
    UserRole.SALES_EXECUTIVE,
    UserRole.DEVELOPER,
    UserRole.BROKER,
    UserRole.OWNER,
  ];
  const blocked = [UserRole.GUEST, UserRole.CLIENT, UserRole.READ_ONLY];

  for (const role of allowed) {
    assert.equal(canAccessRoute(role, 'share-intake'), true, `Expected ${role} to access share-intake`);
  }
  for (const role of blocked) {
    assert.equal(canAccessRoute(role, 'share-intake'), false, `Expected ${role} to be blocked from share-intake`);
  }
});

test('Unified + Add / Intake and Admin Review Queue static wiring checks', () => {
  const shareSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  const approvalsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SuperAdminApprovalsCenter.tsx'),
    'utf8'
  );

  assert.match(shareSrc, /markWhatsappIntakePublished/);
  assert.match(shareSrc, /publishAdminProjectDraft/);
  assert.match(shareSrc, /data-admin-mode-cards="true"/);
  assert.match(shareSrc, /data-developer-mode-cards="true"/);
  assert.match(shareSrc, /data-property-location-mode="true"/);
  assert.match(shareSrc, /data-owner-simplified-mode="true"/);
  assert.match(shareSrc, /localStorage/);
  assert.doesNotMatch(shareSrc, /publicationState\s*:\s*effectivePublish/);
  assert.doesNotMatch(shareSrc, /ascend|aurea/i);

  assert.match(approvalsSrc, /data-unlisted-project-badge="true"/);
  assert.match(approvalsSrc, /data-silent-duplicate-banner="true"/);
  assert.match(approvalsSrc, /findSilentDuplicateUnitMatches/);
  assert.match(approvalsSrc, /publishAdminProjectDraft/);
  assert.match(approvalsSrc, /confirmDistinctUnit:\s*true/);
});

