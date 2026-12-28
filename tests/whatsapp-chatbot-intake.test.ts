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
} from '../server/webhooks/whatsappChatbotIntake.js';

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

