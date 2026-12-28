import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  type ChatbotIncomingMessage,
  type MetaInteractivePayload,
  buildMetaListMessage,
  buildMetaReplyButtonsMessage,
  createInMemoryChatbotSessionStore,
  createWhatsAppChatbotEngine,
  expandPuneProjectAbbreviations,
  fuzzySearchProjects,
  parseGoogleMapsResolvedUrl,
  parseInlineAreaAndBasis,
  parsePriceOrPsfExpression,
} from '../server/webhooks/whatsappChatbotIntake.js';
import { extractIncomingWhatsAppMessages } from '../server/webhooks/whatsappIntake.js';

function createRecorder() {
  const texts: Array<{ to: string; body: string }> = [];
  const interactives: Array<{ to: string; payload: MetaInteractivePayload }> = [];
  const uploads: Array<{ sha256: string; mimeType: string; waMessageId: string }> = [];
  return {
    texts,
    interactives,
    uploads,
    adapter: {
      async downloadMedia(mediaId: string) {
        return { buffer: Buffer.from(`media-${mediaId}`), mimeType: 'image/jpeg' };
      },
      async uploadToStorage(params: { sha256: string; mimeType: string; buffer: Buffer; waMessageId: string }) {
        uploads.push({ sha256: params.sha256, mimeType: params.mimeType, waMessageId: params.waMessageId });
        return `https://storage.example.com/${params.waMessageId}.jpg`;
      },
      async sendWhatsAppReply(to: string, body: string) {
        texts.push({ to, body });
      },
      async sendInteractiveMessage(to: string, payload: MetaInteractivePayload) {
        interactives.push({ to, payload });
      },
    },
  };
}

test('Meta interactive payload builders enforce 3-button / 20-char and 10-row / 24-char limits', () => {
  const btn = buildMetaReplyButtonsMessage('Choose option:', [
    { id: 'b1', title: 'Carpet Area Very Long Label Here' },
    { id: 'b2', title: 'Built-up Area' },
    { id: 'b3', title: 'Saleable Area' },
  ]);
  const buttons = btn.action.buttons as Array<{ reply: { id: string; title: string } }>;
  assert.equal(buttons.length, 3);
  for (const b of buttons) {
    assert.ok(b.reply.title.length <= 20, `Button title too long: ${b.reply.title}`);
  }
  assert.throws(() =>
    buildMetaReplyButtonsMessage('Too many', [
      { id: '1', title: 'A' },
      { id: '2', title: 'B' },
      { id: '3', title: 'C' },
      { id: '4', title: 'D' },
    ])
  );

  const list = buildMetaListMessage(
    'Pick a project',
    'Select Project Menu Button Label',
    'Projects Section Title Too Long',
    Array.from({ length: 10 }, (_, i) => ({
      id: `p_${i}`,
      title: `Commercial Tower Project Name ${i}`,
    }))
  );
  assert.ok(String(list.action.button).length <= 20);
  const rows = (list.action.sections as Array<{ title: string; rows: Array<{ id: string; title: string }> }>)[0].rows;
  assert.equal(rows.length, 10);
  for (const r of rows) {
    assert.ok(r.title.length <= 24, `Row title too long: ${r.title}`);
  }
  assert.throws(() =>
    buildMetaListMessage(
      'Too many rows',
      'Menu',
      'Sec',
      Array.from({ length: 11 }, (_, i) => ({ id: `r_${i}`, title: `Row ${i}` }))
    )
  );
});

test('Coexistence gate ignores normal human chat, supports cancel, and deduplicates by message.id', async () => {
  const rec = createRecorder();
  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: rec.adapter,
    debounceMs: 50,
  });

  // Normal human conversation MUST be ignored
  const casual = await engine.tryHandleMessage({
    wa_message_id: 'm1',
    sender_phone: '919822001122',
    message_type: 'text',
    raw_text: 'Hey Pawan, call me at 5pm for coffee',
    media_id: null,
    media_mime: null,
  });
  assert.equal(casual.handled, false);
  assert.equal(rec.texts.length, 0);

  // Explicit trigger starts session
  const start = await engine.tryHandleMessage({
    wa_message_id: 'm2',
    sender_phone: '919822001122',
    message_type: 'text',
    raw_text: 'I want to post a property',
    media_id: null,
    media_mime: null,
  });
  assert.equal(start.handled, true);
  assert.equal(start.reason, 'session_started');

  // Duplicate message.id is ignored
  const dup = await engine.tryHandleMessage({
    wa_message_id: 'm2',
    sender_phone: '919822001122',
    message_type: 'text',
    raw_text: 'I want to post a property',
    media_id: null,
    media_mime: null,
  });
  assert.equal(dup.reason, 'duplicate_message_id');

  // Cancel closes session cleanly so normal chat resumes
  const cancel = await engine.tryHandleMessage({
    wa_message_id: 'm3',
    sender_phone: '919822001122',
    message_type: 'text',
    raw_text: 'cancel',
    media_id: null,
    media_mime: null,
  });
  assert.equal(cancel.reason, 'cancelled');

  const afterCancel = await engine.tryHandleMessage({
    wa_message_id: 'm4',
    sender_phone: '919822001122',
    message_type: 'text',
    raw_text: 'Thanks, see you tomorrow!',
    media_id: null,
    media_mime: null,
  });
  assert.equal(afterCancel.handled, false);
  engine.clearPendingTimers();
});

test('4s debounce bundles burst album messages and external sender defaults phone & routes to pending_review', async () => {
  const rec = createRecorder();
  let publishedArgs: { publishLive: boolean; contactPhone: string | null } | null = null;
  let cacheInvalidated = 0;

  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: rec.adapter,
    debounceMs: 40,
    listProjects: async () => [
      { id: 'CP-0101', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', reraNumber: 'P52100000101' },
    ],
    listProperties: async () => [],
    onAfterPublish: () => {
      cacheInvalidated += 1;
    },
    publishProperty: async ({ session, publishLive }) => {
      publishedArgs = { publishLive, contactPhone: session.contact_phone };
      return {
        id: 'ext-1',
        propertyCode: 'WA-1001',
        status: publishLive ? 'published' : 'pending_review',
      };
    },
  });

  // Trigger external broker
  await engine.tryHandleMessage({
    wa_message_id: 'e1',
    sender_phone: '919822112233',
    message_type: 'text',
    raw_text: 'post property',
    media_id: null,
    media_mime: null,
    push_name: 'Rohan Broker',
  });

  // Burst message 1 (text with ambiguous area basis, no phone)
  const msg1: ChatbotIncomingMessage = {
    wa_message_id: 'e2',
    sender_phone: '919822112233',
    message_type: 'text',
    raw_text: 'Gera Imperium Alpha, Kharadi\nOffice for lease\n1200 sq ft\nRent 1.1 Lac',
    media_id: null,
    media_mime: null,
  };
  await engine.tryHandleMessage(msg1);

  // Burst message 2 (photo)
  await engine.tryHandleMessage({
    wa_message_id: 'e3',
    sender_phone: '919822112233',
    message_type: 'image',
    raw_text: null,
    media_id: 'img-1',
    media_mime: 'image/jpeg',
  });

  // Wait for debounce flush
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(rec.uploads.length, 1);

  // Should ask explicitly for Area Basis (never silently assume Carpet!)
  const lastInt = rec.interactives[rec.interactives.length - 1];
  assert.equal(lastInt.payload.type, 'button');
  assert.match(lastInt.payload.body.text, /Area Basis/i);

  // Tap Carpet Area
  await engine.tryHandleMessage({
    wa_message_id: 'e4',
    sender_phone: '919822112233',
    message_type: 'interactive',
    raw_text: 'Carpet Area',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'area_carpet',
    interactive_reply_title: 'Carpet Area',
  });

  // Should NOT ask external sender for contact phone — defaults to 9822112233, asks Source Role!
  const rolePrompt = rec.interactives[rec.interactives.length - 1];
  assert.match(rolePrompt.payload.body.text, /Source Role/i);

  // Tap Broker Partner
  await engine.tryHandleMessage({
    wa_message_id: 'e5',
    sender_phone: '919822112233',
    message_type: 'interactive',
    raw_text: 'Broker Partner',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'role_broker',
    interactive_reply_title: 'Broker Partner',
  });

  // Now in Preview Card — tap Confirm & Submit
  const confirmCard = rec.interactives[rec.interactives.length - 1];
  assert.match(confirmCard.payload.body.text, /Review Property Summary/i);
  assert.match(confirmCard.payload.body.text, /9822112233/);

  await engine.tryHandleMessage({
    wa_message_id: 'e6',
    sender_phone: '919822112233',
    message_type: 'interactive',
    raw_text: 'Confirm & Submit',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_confirm',
    interactive_reply_title: 'Confirm & Submit',
  });

  assert.deepEqual(publishedArgs, { publishLive: false, contactPhone: '9822112233' });
  assert.equal(cacheInvalidated, 0);
  assert.ok(rec.texts.some((t) => /Review Queue/i.test(t.body) && /WA-1001/.test(t.body)));
  engine.clearPendingTimers();
});

test('Staff sender (9766080099) is prompted for contact phone instead of auto-defaulting, publishes LIVE, invalidates cache, and sends sanitized pitch', async () => {
  const rec = createRecorder();
  let cacheInvalidated = 0;
  let publishedArgs: { publishLive: boolean; contactPhone: string | null } | null = null;

  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: rec.adapter,
    listProjects: async () => [
      { id: 'CP-0101', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', reraNumber: 'P52100000101' },
    ],
    listProperties: async () => [],
    onAfterPublish: () => {
      cacheInvalidated += 1;
    },
    publishProperty: async ({ session, publishLive }) => {
      publishedArgs = { publishLive, contactPhone: session.contact_phone };
      return {
        id: 'live-1',
        propertyCode: 'WA-9001',
        liveUrl: 'https://www.theleasingcompany.in/property/gera-imperium-alpha-office-kharadi',
        status: 'published',
      };
    },
  });

  // Start as staff 9766080099
  await engine.tryHandleMessage({
    wa_message_id: 's1',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: '#intake',
    media_id: null,
    media_mime: null,
  });

  await engine.tryHandleMessage({
    wa_message_id: 's2',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: `RECORD_TYPE: PROPERTY_UNIT
PROJECT: Gera Imperium Alpha
LOCALITY: Kharadi
TX: lease
TYPE: Office
UNIT: 707
CARPET: 1500
RENT: 1.5 Lac`,
    media_id: null,
    media_mime: null,
  });

  // Flush immediately via Done Uploading button
  await engine.tryHandleMessage({
    wa_message_id: 's3',
    sender_phone: '919766080099',
    message_type: 'interactive',
    raw_text: 'Done Uploading',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_done_uploading',
  });

  // Staff MUST be asked whether to Use My Number or Enter Owner/CP No.
  const phonePrompt = rec.interactives[rec.interactives.length - 1];
  assert.match(phonePrompt.payload.body.text, /private vault/i);

  // Choose Enter Owner/CP No. and type owner's phone
  await engine.tryHandleMessage({
    wa_message_id: 's4',
    sender_phone: '919766080099',
    message_type: 'interactive',
    raw_text: 'Enter Owner/CP No.',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'phone_enter_other',
  });
  await engine.tryHandleMessage({
    wa_message_id: 's5',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: '9850011223',
    media_id: null,
    media_mime: null,
  });

  // Source Role -> Direct Owner
  await engine.tryHandleMessage({
    wa_message_id: 's6',
    sender_phone: '919766080099',
    message_type: 'interactive',
    raw_text: 'Direct Owner',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'role_owner',
  });

  // Confirm & Submit -> publishes LIVE + cache invalidated + sanitized pitch sent as 2nd message
  await engine.tryHandleMessage({
    wa_message_id: 's7',
    sender_phone: '919766080099',
    message_type: 'interactive',
    raw_text: 'Confirm & Submit',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_confirm',
  });

  assert.deepEqual(publishedArgs, { publishLive: true, contactPhone: '9850011223' });
  assert.equal(cacheInvalidated, 1);

  const lastTwo = rec.texts.slice(-2);
  assert.match(lastTwo[0].body, /Published LIVE/i);
  assert.match(lastTwo[0].body, /https:\/\/www\.theleasingcompany\.in\/property\//);
  // Second message is sanitized pitch (no private owner phone or unit #707!)
  assert.match(lastTwo[1].body, /The Leasing Company/i);
  assert.doesNotMatch(lastTwo[1].body, /9850011223/);
  assert.doesNotMatch(lastTwo[1].body, /707/);
  engine.clearPendingTimers();
});

test('ShareIntakeScreen includes Post via WhatsApp CTA linking to 919766080099', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ShareIntakeScreen.tsx'),
    'utf8'
  );
  assert.match(src, /data-post-via-whatsapp="true"/);
  assert.match(src, /https:\/\/wa\.me\/919766080099\?text=I%20want%20to%20post%20a%20property/);
});

test('Standalone tlc27 opens AWAITING_MATERIAL and inline tlc27 strips prefix & feeds 4s buffer directly', async () => {
  const rec = createRecorder();
  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: rec.adapter,
    debounceMs: 40,
    listProjects: async () => [
      { id: 'CP-0101', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', reraNumber: 'P52100000101' },
    ],
    listProperties: async () => [],
  });

  // Standalone tlc27
  const standalone = await engine.tryHandleMessage({
    wa_message_id: 't1',
    sender_phone: '919822990011',
    message_type: 'text',
    raw_text: 'tlc27',
    media_id: null,
    media_mime: null,
  });
  assert.equal(standalone.handled, true);
  assert.equal(standalone.reason, 'session_started');
  assert.ok(rec.interactives.some((m) => m.payload.type === 'button'));

  // Inline #tlc27 on another sender feeds text straight into debounce buffer without re-prompting upload
  const inline = await engine.tryHandleMessage({
    wa_message_id: 't2',
    sender_phone: '919822990022',
    message_type: 'text',
    raw_text: '#tlc27 Gera Imperium Alpha 494 carpet 55k',
    media_id: null,
    media_mime: null,
  });
  assert.equal(inline.handled, true);
  assert.equal(inline.reason, 'session_started_inline_buffered');

  await new Promise((r) => setTimeout(r, 120));
  assert.ok(
    rec.interactives.length >= 2,
    'Inline tlc27 should flush and reply with interactive slot-filling prompt automatically'
  );
  engine.clearPendingTimers();
});

test('GET /api/whatsapp/status returns safe non-secret booleans and telemetry with Cache-Control: no-store', async () => {
  const { createTlcApiApp } = await import('../server/app.js');
  const app = createTlcApiApp({
    config: { isProduction: true, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => null },
    db: { isConfigured: () => false },
  } as any);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address() as { port: number };
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/whatsapp/status`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') || '', /no-store/i);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(typeof body.hasAccessToken, 'boolean');
    assert.equal(typeof body.hasPhoneNumberId, 'boolean');
    assert.equal(typeof body.hasVerifyToken, 'boolean');
    assert.ok(body.sessionStoreMode === 'postgres' || body.sessionStoreMode === 'memory');
    assert.ok('lastWebhookReceivedAt' in body);
    assert.ok('lastWebhookEventTypes' in body);
    assert.ok('lastOutboundStatus' in body);
    assert.ok('lastOutboundErrorCode' in body);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Debounce + Done Uploading single-execution lock prevents duplicate prompts and retains all media', async () => {
  const rec = createRecorder();
  let extractCalls = 0;
  const slowAdapter = {
    ...rec.adapter,
    async downloadMedia(mediaId: string) {
      await new Promise((r) => setTimeout(r, 25));
      return { buffer: Buffer.from(`media-${mediaId}`), mimeType: 'image/jpeg' };
    },
  };
  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: slowAdapter,
    debounceMs: 30,
    extract: async (input) => {
      extractCalls += 1;
      return {
        extracted: {} as any,
        parsed: {
          kind: 'supply',
          brand: 'TLC',
          project: { name: 'Gera Imperium Alpha', developer: null, micro_market: 'Kharadi', maharera: null, phase_or_tower: null },
          units: [
            {
              unit_number: null,
              floor: null,
              label: null,
              asset_type: 'Office',
              transaction_type: 'lease',
              area_sqft: null,
              area_basis: 'unknown',
              carpet_sqft: null,
              usable_sqft: null,
              built_up_sqft: null,
              saleable_sqft: null,
              rent_monthly: null,
              asking_price: null,
              deposit: null,
              deposit_months: null,
              lease_tenure: null,
              lock_in: null,
              escalation: null,
              fitout_status: null,
              parking: null,
              preleased_tenant_category: null,
              gross_yield_pct: null,
              features: [],
              cost_breakdown: null,
            },
          ],
          contacts_vault: [],
          missing_fields: [],
          warnings: [],
        },
        missingForProject: [],
        missingForUnit: [],
        usedAi: false,
        warnings: [],
      };
    },
    listProjects: async () => [
      { id: 'CP-0101', officialName: 'Gera Imperium Alpha', locality: 'Kharadi', reraNumber: 'P52100000101' },
    ],
  });

  await engine.tryHandleMessage({
    wa_message_id: 'lock1',
    sender_phone: '919822009911',
    message_type: 'text',
    raw_text: 'post property',
    media_id: null,
    media_mime: null,
  });
  await engine.tryHandleMessage({
    wa_message_id: 'lock2',
    sender_phone: '919822009911',
    message_type: 'image',
    raw_text: null,
    media_id: 'img-a',
    media_mime: 'image/jpeg',
  });
  await engine.tryHandleMessage({
    wa_message_id: 'lock3',
    sender_phone: '919822009911',
    message_type: 'image',
    raw_text: null,
    media_id: 'img-b',
    media_mime: 'image/jpeg',
  });
  await engine.tryHandleMessage({
    wa_message_id: 'lock4',
    sender_phone: '919822009911',
    message_type: 'document',
    raw_text: null,
    media_id: 'pdf-1',
    media_mime: 'application/pdf',
    media_filename: 'SBH 3 BNR SHOWROOM NO.1.pdf',
  });

  // Fire Done Uploading and flush concurrently
  await Promise.all([
    engine.tryHandleMessage({
      wa_message_id: 'lock5',
      sender_phone: '919822009911',
      message_type: 'interactive',
      raw_text: 'Done Uploading',
      media_id: null,
      media_mime: null,
      interactive_reply_id: 'action_done_uploading',
    }),
    engine.flushSenderBuffer('9822009911'),
  ]);
  await new Promise((r) => setTimeout(r, 80));

  assert.equal(extractCalls, 1, 'Extraction must execute exactly once');
  assert.equal(rec.uploads.length, 3, 'All 3 buffered media items (2 images + 1 PDF) must be retained');
  engine.clearPendingTimers();
});

test('Google Maps URL parsing, Pune abbreviation expansion (SBH -> Solitaire Business Hub), and fuzzy top-5 search', () => {
  const parsedMaps = parseGoogleMapsResolvedUrl(
    'https://www.google.com/maps/place/Solitaire+Business+Hub+3,+Baner/@18.5590,73.7868,17z'
  );
  assert.equal(parsedMaps.placeName, 'Solitaire Business Hub 3');
  assert.equal(parsedMaps.locality, 'Baner');
  assert.equal(parsedMaps.latitude, 18.559);
  assert.equal(parsedMaps.longitude, 73.7868);

  assert.equal(
    expandPuneProjectAbbreviations('SBH 3 BNR SHOWROOM'),
    'Solitaire Business Hub 3 Baner SHOWROOM'
  );
  const results = fuzzySearchProjects(
    [
      { id: 'CP-1', officialName: 'Solitaire Business Hub 3', locality: 'Baner' },
      { id: 'CP-2', officialName: 'Gera Imperium Alpha', locality: 'Kharadi' },
      { id: 'CP-3', officialName: 'World Trade Center', locality: 'Kharadi' },
    ],
    'SBH 3 Baner',
    5
  );
  assert.equal(results[0]?.id, 'CP-1');
});

test('Inline area+basis ("4020 carpet") skips Area Basis prompt and PSF rent ("230 rs oer sq.ft on carpet") computes ₹9.25 Lac/mo', async () => {
  const inlineArea = parseInlineAreaAndBasis('4020 carpet');
  assert.deepEqual(inlineArea, { areaSqft: 4020, areaBasis: 'carpet' });
  assert.deepEqual(parseInlineAreaAndBasis('1250 bua'), { areaSqft: 1250, areaBasis: 'built_up' });
  assert.deepEqual(parseInlineAreaAndBasis('900 saleable'), { areaSqft: 900, areaBasis: 'saleable' });

  const psf = parsePriceOrPsfExpression('230 rs oer sq.ft on carpet', 4020, 'lease');
  assert.equal(psf.totalAmount, 924600);
  assert.equal(psf.psf, 230);
  assert.equal(psf.areaBasisHint, 'carpet');
  assert.equal(psf.isPsfRate, true);

  // Full interactive walkthrough: area -> skipped basis -> PSF rent -> summary
  const rec = createRecorder();
  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: rec.adapter,
    listProjects: async () => [
      { id: 'CP-SBH3', officialName: 'Solitaire Business Hub 3', locality: 'Baner' },
    ],
    listProperties: async () => [],
  });

  await engine.tryHandleMessage({
    wa_message_id: 'p1',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: 'post property',
    media_id: null,
    media_mime: null,
  });
  await engine.tryHandleMessage({
    wa_message_id: 'p2',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: 'SBH 3 Baner Showroom for lease',
    media_id: null,
    media_mime: null,
  });
  await engine.tryHandleMessage({
    wa_message_id: 'p3',
    sender_phone: '919766080099',
    message_type: 'interactive',
    raw_text: 'Done Uploading',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_done_uploading',
  });

  // Should prompt for area_sqft
  assert.match(rec.texts[rec.texts.length - 1].body, /Area in sq\.ft/i);

  // Reply "4020 carpet" — MUST skip Area Basis button prompt and ask Monthly Rent directly!
  await engine.tryHandleMessage({
    wa_message_id: 'p4',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: '4020 carpet',
    media_id: null,
    media_mime: null,
  });
  assert.match(rec.texts[rec.texts.length - 1].body, /Monthly Rent/i);

  // Reply PSF with typo "230 rs oer sq.ft on carpet"
  await engine.tryHandleMessage({
    wa_message_id: 'p5',
    sender_phone: '919766080099',
    message_type: 'text',
    raw_text: '230 rs oer sq.ft on carpet',
    media_id: null,
    media_mime: null,
  });

  // Staff is asked for contact phone -> supply a Contact Card (vCard)!
  await engine.tryHandleMessage({
    wa_message_id: 'p6',
    sender_phone: '919766080099',
    message_type: 'contacts',
    raw_text: 'Ramesh Owner 9850099887',
    media_id: null,
    media_mime: null,
    contact_card_phone: '9850099887',
    contact_card_name: 'Ramesh Owner',
  });

  // Select Source Role -> Direct Owner
  await engine.tryHandleMessage({
    wa_message_id: 'p7',
    sender_phone: '919766080099',
    message_type: 'interactive',
    raw_text: 'Direct Owner',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'role_owner',
  });

  const summary = rec.interactives[rec.interactives.length - 1].payload.body.text;
  assert.match(summary, /₹9\.25 Lac\/mo \(₹230\/sq\.ft\. on Carpet\)/);
  assert.match(summary, /9850099887/);
  assert.match(summary, /Ramesh Owner/);
  assert.match(summary, /publish LIVE immediately/i);
  engine.clearPendingTimers();
});

test('extractIncomingWhatsAppMessages parses native contacts (vCard), location pin, and document filename', () => {
  const messages = extractIncomingWhatsAppMessages({
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              contacts: [{ profile: { name: 'Pawan' } }],
              messages: [
                {
                  id: 'wamid.card1',
                  from: '919766080099',
                  type: 'contacts',
                  contacts: [
                    {
                      name: { formatted_name: 'Aarti Salvi' },
                      phones: [{ phone: '+91 97634 60613' }],
                    },
                  ],
                },
                {
                  id: 'wamid.loc1',
                  from: '919766080099',
                  type: 'location',
                  location: {
                    name: 'Solitaire Business Hub 3',
                    address: 'Baner, Pune',
                    latitude: 18.559,
                    longitude: 73.7868,
                  },
                },
                {
                  id: 'wamid.doc1',
                  from: '919766080099',
                  type: 'document',
                  document: {
                    id: 'media-doc-1',
                    mime_type: 'application/pdf',
                    filename: 'SBH 3 BNR SHOWROOM NO.1.pdf',
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  assert.equal(messages.length, 3);
  assert.equal(messages[0].message_type, 'contacts');
  assert.equal(messages[0].contact_card_phone, '9763460613');
  assert.equal(messages[0].contact_card_name, 'Aarti Salvi');

  assert.equal(messages[1].message_type, 'location');
  assert.equal(messages[1].location_name, 'Solitaire Business Hub 3');
  assert.equal(messages[1].latitude, 18.559);

  assert.equal(messages[2].message_type, 'document');
  assert.equal(messages[2].media_filename, 'SBH 3 BNR SHOWROOM NO.1.pdf');
});

test('Accurate Verification Queue copy, engaging website CTA, and Post Another Property button', async () => {
  const rec = createRecorder();
  const engine = createWhatsAppChatbotEngine({
    sessionStore: createInMemoryChatbotSessionStore(),
    messaging: rec.adapter,
    listProjects: async () => [],
    listProperties: async () => [],
  });

  await engine.tryHandleMessage({
    wa_message_id: 'q1',
    sender_phone: '919822445566',
    message_type: 'text',
    raw_text: 'post property',
    media_id: null,
    media_mime: null,
  });
  await engine.tryHandleMessage({
    wa_message_id: 'q2',
    sender_phone: '919822445566',
    message_type: 'text',
    raw_text: 'Office for lease\n1000 carpet\nRent 80k',
    media_id: null,
    media_mime: null,
  });
  await engine.tryHandleMessage({
    wa_message_id: 'q3',
    sender_phone: '919822445566',
    message_type: 'interactive',
    raw_text: 'Done Uploading',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_done_uploading',
  });

  // Type-to-Search prompt with Unlisted Building button (NOT blind 10-item list!)
  const projPrompt = rec.interactives[rec.interactives.length - 1];
  assert.equal(projPrompt.payload.type, 'button');
  assert.match(projPrompt.payload.body.text, /Which building\/project is this/i);

  // Tap Unlisted Building -> asks Source Role
  await engine.tryHandleMessage({
    wa_message_id: 'q4',
    sender_phone: '919822445566',
    message_type: 'interactive',
    raw_text: 'Unlisted Building',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'proj_unlisted',
  });
  await engine.tryHandleMessage({
    wa_message_id: 'q5',
    sender_phone: '919822445566',
    message_type: 'interactive',
    raw_text: 'Broker Partner',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'role_broker',
  });

  // Verify confirm copy says Verification Queue (NOT publish LIVE!)
  const confirmCard = rec.interactives[rec.interactives.length - 1].payload.body.text;
  assert.match(confirmCard, /TLC Verification Queue/i);
  assert.doesNotMatch(confirmCard, /publish LIVE immediately/i);

  await engine.tryHandleMessage({
    wa_message_id: 'q6',
    sender_phone: '919822445566',
    message_type: 'interactive',
    raw_text: 'Confirm & Submit',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_confirm',
  });

  // Check engaging website CTA and Post Another Property button
  assert.ok(rec.texts.some((t) => /https:\/\/www\.theleasingcompany\.in/.test(t.body)));
  const postAnother = rec.interactives[rec.interactives.length - 1];
  assert.equal(postAnother.payload.type, 'button');
  const buttons = postAnother.payload.action.buttons as Array<{ reply: { id: string; title: string } }>;
  assert.equal(buttons[0].reply.id, 'action_post_another');

  // Tapping Post Another Property cleanly starts a new session
  const restart = await engine.tryHandleMessage({
    wa_message_id: 'q7',
    sender_phone: '919822445566',
    message_type: 'interactive',
    raw_text: 'Post Another Property',
    media_id: null,
    media_mime: null,
    interactive_reply_id: 'action_post_another',
  });
  assert.equal(restart.reason, 'session_started');
  engine.clearPendingTimers();
});


