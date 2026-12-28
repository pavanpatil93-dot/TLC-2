import crypto from 'node:crypto';
import type { Pool } from 'pg';
import {
  type AiPropertyParsePayload,
  type DirectoryProjectGroundCandidate,
  type IntakeDuplicateUnitCandidate,
  type ParsedAreaBasis,
  type ParsedPropertyUnit,
  buildVaultStrippedShareText,
  computeDeterministicUnitFinancials,
  deterministicParsePropertyUpload,
  emptyUnit,
  findIntakeDuplicateUnitMatches,
  groundParsedProjectAgainstDirectory,
  normalizeIndianPhone10,
  parseIndianMoney,
} from '../../src/utils/aiPropertyParser.js';
import type { ShareIntakeExtractionInput, ShareIntakeExtractionResult } from '../ai/shareIntakeExtractor.js';

export const CHATBOT_STAFF_PHONES: readonly string[] = ['9766080099', '9766880099', '9766668099'];
export const CHATBOT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const CHATBOT_DEBOUNCE_MS = 4000; // 4 seconds album/burst debounce

export const CHATBOT_TRIGGER_REGEX =
  /^(i want (to )?post (a )?property|post property|add property|#intake|#?tlc\s*27)\b/i;
export const CHATBOT_INLINE_TLC27_PREFIX_REGEX = /^#?tlc\s*27\b[:\-\s]*/i;
export const CHATBOT_CANCEL_REGEX = /^(cancel|exit|stop|abort|quit)$/i;
export const CHATBOT_DONE_REGEX = /^(done|done uploading|finish|proceed)$/i;

export type ChatbotSessionState =
  | 'IDLE'
  | 'AWAITING_MATERIAL'
  | 'AWAITING_SLOT'
  | 'AWAITING_CONFIRM'
  | 'CANCELLED'
  | 'COMPLETED';

export type ChatbotSlotKey =
  | 'multi_unit_choice'
  | 'project_match'
  | 'asset_type'
  | 'transaction_type'
  | 'area_sqft'
  | 'area_basis'
  | 'price_or_rent'
  | 'contact_phone_choice'
  | 'contact_phone'
  | 'source_role'
  | 'edit_field_menu';

export interface ChatbotIncomingMessage {
  wa_message_id: string;
  sender_phone: string | null;
  message_type: 'text' | 'image' | 'document' | 'audio' | 'interactive' | 'unsupported';
  raw_text: string | null;
  media_id: string | null;
  media_mime: string | null;
  interactive_reply_id?: string | null;
  interactive_reply_title?: string | null;
  push_name?: string | null;
}

export interface ChatbotSessionRecord {
  sender_phone: string; // normalized 10-digit Indian phone
  state: ChatbotSessionState;
  current_slot: ChatbotSlotKey | null;
  push_name: string | null;
  is_staff: boolean;
  buffer_messages: ChatbotIncomingMessage[];
  extracted_payload: AiPropertyParsePayload | null;
  media_paths: string[];
  matched_project_id: string | null;
  candidate_project_ids: string[];
  selected_unit_index: number;
  contact_phone: string | null;
  contact_name: string | null;
  source_role: 'Direct Owner' | 'Broker Partner' | 'Developer' | null;
  duplicate_warnings: string[];
  processed_message_ids: string[];
  last_activity_at: string;
  created_at: string;
  updated_at: string;
}

export interface ChatbotSessionStore {
  get(senderPhone10: string): Promise<ChatbotSessionRecord | null>;
  upsert(session: ChatbotSessionRecord): Promise<ChatbotSessionRecord>;
}

export interface MetaReplyButton {
  id: string;
  title: string;
}

export interface MetaListRow {
  id: string;
  title: string;
  description?: string;
}

export interface MetaInteractivePayload {
  type: 'button' | 'list';
  body: { text: string };
  action: Record<string, unknown>;
}

function clampText(value: string, maxLen: number): string {
  const clean = String(value || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen).trim();
}

/**
 * Builds a Meta Cloud API compliant Reply Buttons payload:
 * - Max 3 buttons
 * - Button title strictly <= 20 chars
 * - Unique deterministic IDs
 */
export function buildMetaReplyButtonsMessage(
  bodyText: string,
  buttons: readonly MetaReplyButton[]
): MetaInteractivePayload {
  if (buttons.length === 0 || buttons.length > 3) {
    throw new Error(`Meta Reply Buttons must contain 1-3 buttons (got ${buttons.length}).`);
  }
  const seen = new Set<string>();
  const normalized = buttons.map((b) => {
    const id = clampText(b.id, 256);
    if (!id || seen.has(id)) {
      throw new Error(`Duplicate or empty Meta button id: ${b.id}`);
    }
    seen.add(id);
    return {
      type: 'reply',
      reply: {
        id,
        title: clampText(b.title, 20),
      },
    };
  });
  return {
    type: 'button',
    body: { text: clampText(bodyText, 1024) },
    action: { buttons: normalized },
  };
}

/**
 * Builds a Meta Cloud API compliant List Message payload:
 * - Menu button strictly <= 20 chars
 * - Max 10 rows total
 * - Row title strictly <= 24 chars
 * - Unique deterministic IDs
 */
export function buildMetaListMessage(
  bodyText: string,
  menuButtonText: string,
  sectionTitle: string,
  rows: readonly MetaListRow[]
): MetaInteractivePayload {
  if (rows.length === 0 || rows.length > 10) {
    throw new Error(`Meta List Message must contain 1-10 rows (got ${rows.length}).`);
  }
  const seen = new Set<string>();
  const normalizedRows = rows.map((r) => {
    const id = clampText(r.id, 200);
    if (!id || seen.has(id)) {
      throw new Error(`Duplicate or empty Meta list row id: ${r.id}`);
    }
    seen.add(id);
    return {
      id,
      title: clampText(r.title, 24),
      ...(r.description ? { description: clampText(r.description, 72) } : {}),
    };
  });
  return {
    type: 'list',
    body: { text: clampText(bodyText, 1024) },
    action: {
      button: clampText(menuButtonText, 20),
      sections: [
        {
          title: clampText(sectionTitle, 24),
          rows: normalizedRows,
        },
      ],
    },
  };
}

export function createInMemoryChatbotSessionStore(): ChatbotSessionStore {
  const map = new Map<string, ChatbotSessionRecord>();
  return {
    async get(senderPhone10) {
      const existing = map.get(senderPhone10);
      return existing ? structuredClone(existing) : null;
    },
    async upsert(session) {
      const copy = structuredClone(session);
      map.set(copy.sender_phone, copy);
      return structuredClone(copy);
    },
  };
}

export function createPostgresChatbotSessionStore(pool: Pool): ChatbotSessionStore {
  return {
    async get(senderPhone10) {
      const res = await pool.query<{
        sender_phone: string;
        state: ChatbotSessionState;
        current_slot: ChatbotSlotKey | null;
        push_name: string | null;
        is_staff: boolean;
        buffer_messages: ChatbotIncomingMessage[];
        extracted_payload: AiPropertyParsePayload | null;
        media_paths: string[];
        matched_project_id: string | null;
        candidate_project_ids: string[];
        selected_unit_index: number;
        contact_phone: string | null;
        contact_name: string | null;
        source_role: ChatbotSessionRecord['source_role'];
        duplicate_warnings: string[];
        processed_message_ids: string[];
        last_activity_at: Date | string;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.tlc_whatsapp_intake_sessions WHERE sender_phone = $1 LIMIT 1`,
        [senderPhone10]
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        ...row,
        buffer_messages: Array.isArray(row.buffer_messages) ? row.buffer_messages : [],
        media_paths: Array.isArray(row.media_paths) ? row.media_paths : [],
        candidate_project_ids: Array.isArray(row.candidate_project_ids) ? row.candidate_project_ids : [],
        duplicate_warnings: Array.isArray(row.duplicate_warnings) ? row.duplicate_warnings : [],
        processed_message_ids: Array.isArray(row.processed_message_ids) ? row.processed_message_ids : [],
        last_activity_at: row.last_activity_at instanceof Date ? row.last_activity_at.toISOString() : String(row.last_activity_at),
        created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      };
    },
    async upsert(session) {
      await pool.query(
        `INSERT INTO public.tlc_whatsapp_intake_sessions (
          sender_phone, state, current_slot, push_name, is_staff,
          buffer_messages, extracted_payload, media_paths, matched_project_id,
          candidate_project_ids, selected_unit_index, contact_phone, contact_name,
          source_role, duplicate_warnings, processed_message_ids,
          last_activity_at, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6::jsonb, $7::jsonb, $8::jsonb, $9,
          $10::jsonb, $11, $12, $13,
          $14, $15::jsonb, $16::jsonb,
          $17::timestamptz, $18::timestamptz, NOW()
        )
        ON CONFLICT (sender_phone) DO UPDATE SET
          state = EXCLUDED.state,
          current_slot = EXCLUDED.current_slot,
          push_name = EXCLUDED.push_name,
          is_staff = EXCLUDED.is_staff,
          buffer_messages = EXCLUDED.buffer_messages,
          extracted_payload = EXCLUDED.extracted_payload,
          media_paths = EXCLUDED.media_paths,
          matched_project_id = EXCLUDED.matched_project_id,
          candidate_project_ids = EXCLUDED.candidate_project_ids,
          selected_unit_index = EXCLUDED.selected_unit_index,
          contact_phone = EXCLUDED.contact_phone,
          contact_name = EXCLUDED.contact_name,
          source_role = EXCLUDED.source_role,
          duplicate_warnings = EXCLUDED.duplicate_warnings,
          processed_message_ids = EXCLUDED.processed_message_ids,
          last_activity_at = EXCLUDED.last_activity_at,
          updated_at = NOW()`,
        [
          session.sender_phone,
          session.state,
          session.current_slot,
          session.push_name,
          session.is_staff,
          JSON.stringify(session.buffer_messages),
          session.extracted_payload ? JSON.stringify(session.extracted_payload) : null,
          JSON.stringify(session.media_paths),
          session.matched_project_id,
          JSON.stringify(session.candidate_project_ids),
          session.selected_unit_index,
          session.contact_phone,
          session.contact_name,
          session.source_role,
          JSON.stringify(session.duplicate_warnings),
          JSON.stringify(session.processed_message_ids),
          session.last_activity_at,
          session.created_at,
        ]
      );
      return session;
    },
  };
}

export interface ChatbotMessagingAdapter {
  downloadMedia(mediaId: string): Promise<{ buffer: Buffer; mimeType: string }>;
  uploadToStorage(params: {
    sha256: string;
    mimeType: string;
    buffer: Buffer;
    waMessageId: string;
  }): Promise<string>;
  sendWhatsAppReply(toPhone: string, body: string): Promise<void>;
  sendInteractiveMessage?(toPhone: string, payload: MetaInteractivePayload): Promise<void>;
}

export interface ChatbotPublishInput {
  session: ChatbotSessionRecord;
  unit: ParsedPropertyUnit;
  projectName: string;
  microMarket: string;
  projectId: string | null;
  publishLive: boolean; // true for authorized staff/admin, false for external pending_review
}

export interface ChatbotPublishResult {
  id: string;
  propertyCode: string;
  liveUrl?: string;
  status: 'published' | 'pending_review';
}

export interface WhatsAppChatbotEngineDeps {
  sessionStore: ChatbotSessionStore;
  messaging: ChatbotMessagingAdapter;
  extract?: (input: ShareIntakeExtractionInput) => Promise<ShareIntakeExtractionResult>;
  listProjects?: () => Promise<DirectoryProjectGroundCandidate[]>;
  listProperties?: () => Promise<IntakeDuplicateUnitCandidate[]>;
  isAuthorizedStaffSender?: (senderPhone10: string | null) => Promise<boolean>;
  publishProperty?: (input: ChatbotPublishInput) => Promise<ChatbotPublishResult>;
  onAfterPublish?: () => void;
  internalStaffPhones?: readonly string[];
  debounceMs?: number;
  sessionTtlMs?: number;
  nowMs?: () => number;
  logger?: Pick<Console, 'info' | 'warn' | 'error'>;
}

export interface WhatsAppChatbotEngine {
  tryHandleMessage(
    msg: ChatbotIncomingMessage
  ): Promise<{ handled: boolean; reason?: string; flushed?: boolean }>;
  flushSenderBuffer(senderPhone10: string): Promise<void>;
  clearPendingTimers(): void;
}

const COMMERCIAL_ASSET_OPTIONS: readonly MetaListRow[] = [
  { id: 'asset_office', title: 'Office Space' },
  { id: 'asset_retail', title: 'Retail / Shop' },
  { id: 'asset_showroom', title: 'Showroom' },
  { id: 'asset_warehouse', title: 'Warehouse' },
  { id: 'asset_industrial', title: 'Industrial' },
  { id: 'asset_coworking', title: 'Coworking / Flex' },
  { id: 'asset_fnb', title: 'Food & Beverage' },
  { id: 'asset_healthcare', title: 'Healthcare' },
  { id: 'asset_education', title: 'Education' },
  { id: 'asset_land', title: 'Commercial Land' },
];

const ASSET_ID_TO_LABEL: Record<string, string> = {
  asset_office: 'Office',
  asset_retail: 'Retail',
  asset_showroom: 'Showroom',
  asset_warehouse: 'Warehouse / Logistics',
  asset_industrial: 'Industrial',
  asset_coworking: 'Coworking / Flex',
  asset_fnb: 'Food & Beverage',
  asset_healthcare: 'Healthcare / Wellness',
  asset_education: 'Education / Institutional',
  asset_land: 'Commercial Land',
};

function isActiveSession(session: ChatbotSessionRecord | null, now: number, ttlMs: number): boolean {
  if (!session) return false;
  if (
    session.state !== 'AWAITING_MATERIAL' &&
    session.state !== 'AWAITING_SLOT' &&
    session.state !== 'AWAITING_CONFIRM'
  ) {
    return false;
  }
  const last = Date.parse(session.last_activity_at);
  if (!Number.isFinite(last)) return false;
  return now - last <= ttlMs;
}

function getActiveUnit(session: ChatbotSessionRecord): ParsedPropertyUnit {
  const units = session.extracted_payload?.units ?? [];
  return units[session.selected_unit_index] ?? units[0] ?? emptyUnit();
}

function setActiveUnit(session: ChatbotSessionRecord, unit: ParsedPropertyUnit): void {
  if (!session.extracted_payload) {
    session.extracted_payload = {
      kind: 'supply',
      brand: 'TLC',
      project: { name: null, developer: null, micro_market: null, maharera: null, phase_or_tower: null },
      units: [unit],
      contacts_vault: [],
      missing_fields: [],
      warnings: [],
    };
    return;
  }
  const nextUnits = [...session.extracted_payload.units];
  const idx = session.selected_unit_index >= 0 && session.selected_unit_index < nextUnits.length
    ? session.selected_unit_index
    : 0;
  nextUnits[idx] = unit;
  session.extracted_payload = {
    ...session.extracted_payload,
    units: nextUnits,
  };
}

function appendMessageId(ids: readonly string[], msgId: string): string[] {
  const next = [...ids.filter((id) => id !== msgId), msgId];
  return next.slice(-50);
}

function determineNextMissingSlot(session: ChatbotSessionRecord): ChatbotSlotKey | null {
  const payload = session.extracted_payload;
  const unit = getActiveUnit(session);

  if (payload && payload.units.length > 1 && session.selected_unit_index < 0) {
    return 'multi_unit_choice';
  }
  if (!session.matched_project_id && !payload?.project.name) {
    return 'project_match';
  }
  if (!unit.asset_type) {
    return 'asset_type';
  }
  if (!unit.transaction_type || unit.transaction_type === 'unknown') {
    return 'transaction_type';
  }
  if (!unit.area_sqft || unit.area_sqft <= 0) {
    return 'area_sqft';
  }
  if (!unit.area_basis || unit.area_basis === 'unknown') {
    return 'area_basis';
  }
  const hasPrice = Boolean((unit.rent_monthly && unit.rent_monthly > 0) || (unit.asking_price && unit.asking_price > 0));
  if (!hasPrice) {
    return 'price_or_rent';
  }
  if (!session.contact_phone) {
    return session.is_staff ? 'contact_phone_choice' : 'contact_phone';
  }
  if (!session.source_role) {
    return 'source_role';
  }
  return null;
}

function buildPreviewSummary(session: ChatbotSessionRecord): string {
  const unit = getActiveUnit(session);
  const projectName = session.extracted_payload?.project.name || 'Unlisted Building';
  const locality = session.extracted_payload?.project.micro_market || 'Pune';
  const fmtMoney = (n?: number | null) => {
    if (!n || n <= 0) return 'TBD';
    if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(n % 10_000_000 === 0 ? 0 : 2)} Cr`;
    if (n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 === 0 ? 0 : 2)} Lac`;
    return `₹${Math.round(n).toLocaleString('en-IN')}`;
  };
  const basisLabel =
    unit.area_basis === 'built_up'
      ? 'Built-up'
      : unit.area_basis === 'saleable'
        ? 'Saleable'
        : 'Carpet';

  const lines = [
    '*Review Property Summary*',
    `• Project: ${projectName} (${locality})${session.matched_project_id ? ` [${session.matched_project_id}]` : ' [Review Queue — Unlisted]'}`,
    `• Type: ${unit.asset_type || 'Office'} · ${unit.transaction_type}`,
    `• Area: ${unit.area_sqft?.toLocaleString('en-IN') || 'TBD'} sq.ft. (${basisLabel})`,
    ...(unit.rent_monthly ? [`• Rent: ${fmtMoney(unit.rent_monthly)}/mo`] : []),
    ...(unit.asking_price ? [`• Price: ${fmtMoney(unit.asking_price)}`] : []),
    ...(unit.deposit ? [`• Deposit: ${fmtMoney(unit.deposit)}`] : []),
    ...(unit.gross_yield_pct ? [`• Gross ROI: ${unit.gross_yield_pct}%`] : []),
    `• Contact: ${session.contact_phone || 'Missing'} (${session.source_role || 'Role TBD'})`,
    `• Photos/Docs: ${session.media_paths.length}`,
  ];
  if (session.duplicate_warnings.length > 0) {
    lines.push('', `⚠️ *Possible Duplicate:* ${session.duplicate_warnings.join('; ')}`);
  }
  lines.push(
    '',
    session.is_staff
      ? 'Tap *Confirm & Submit* to publish LIVE immediately.'
      : 'Tap *Confirm & Submit* to send to TLC Review Queue.'
  );
  return lines.join('\n');
}

export function createWhatsAppChatbotEngine(deps: WhatsAppChatbotEngineDeps): WhatsAppChatbotEngine {
  const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const staffPhoneSet = new Set(
    (deps.internalStaffPhones ?? CHATBOT_STAFF_PHONES)
      .map((p) => normalizeIndianPhone10(p))
      .filter((p): p is string => Boolean(p))
  );
  const debounceMs = deps.debounceMs ?? CHATBOT_DEBOUNCE_MS;
  const sessionTtlMs = deps.sessionTtlMs ?? CHATBOT_SESSION_TTL_MS;
  const nowFn = deps.nowMs ?? (() => Date.now());
  const logger = deps.logger ?? console;

  async function sendInteractiveOrFallback(toPhone: string, payload: MetaInteractivePayload): Promise<void> {
    if (deps.messaging.sendInteractiveMessage) {
      await deps.messaging.sendInteractiveMessage(toPhone, payload);
      return;
    }
    const textOptions =
      payload.type === 'button'
        ? ((payload.action.buttons as Array<{ reply: { title: string } }>) || [])
            .map((b, i) => `${i + 1}. ${b.reply.title}`)
            .join('\n')
        : ((payload.action.sections as Array<{ rows: Array<{ title: string }> }>)?.[0]?.rows || [])
            .map((r, i) => `${i + 1}. ${r.title}`)
            .join('\n');
    await deps.messaging.sendWhatsAppReply(toPhone, `${payload.body.text}\n\n${textOptions}`);
  }

  async function checkIsStaff(senderPhone10: string): Promise<boolean> {
    if (staffPhoneSet.has(senderPhone10)) return true;
    if (deps.isAuthorizedStaffSender) {
      return Boolean(await deps.isAuthorizedStaffSender(senderPhone10).catch(() => false));
    }
    return false;
  }

  function clearTimer(senderPhone10: string): void {
    const t = debounceTimers.get(senderPhone10);
    if (t) {
      clearTimeout(t);
      debounceTimers.delete(senderPhone10);
    }
  }

  async function promptForSlot(session: ChatbotSessionRecord, slot: ChatbotSlotKey): Promise<void> {
    const to = session.sender_phone;
    if (slot === 'multi_unit_choice') {
      const units = session.extracted_payload?.units ?? [];
      const rows: MetaListRow[] = units.slice(0, 10).map((u, idx) => ({
        id: `unit_${idx}`,
        title: clampText(u.unit_number ? `Unit ${u.unit_number}` : `Option ${idx + 1}`, 24),
        description: clampText(`${u.area_sqft || '?'} sq.ft ${u.asset_type || ''}`, 72),
      }));
      await sendInteractiveOrFallback(
        to,
        buildMetaListMessage(
          `Found ${units.length} units. Which one would you like to post first?`,
          'Select Unit',
          'Parsed Units',
          rows
        )
      );
      return;
    }

    if (slot === 'project_match') {
      const allProjects = deps.listProjects ? await deps.listProjects().catch(() => []) : [];
      const query = (session.extracted_payload?.project.name || '').toLowerCase();
      const matched = query
        ? allProjects
            .filter(
              (p) =>
                p.officialName.toLowerCase().includes(query) ||
                (p.alternateName || '').toLowerCase().includes(query) ||
                (p.locality || '').toLowerCase().includes(query)
            )
            .slice(0, 9)
        : allProjects.slice(0, 9);
      session.candidate_project_ids = matched.map((p) => p.id);
      if (matched.length === 0) {
        await deps.messaging.sendWhatsAppReply(
          to,
          'Please reply with the *Project / Building Name* and *Locality* (e.g., Gera Imperium Alpha, Kharadi).'
        );
        return;
      }
      const rows: MetaListRow[] = [
        ...matched.map((p) => ({
          id: `proj_${p.id}`,
          title: clampText(p.officialName, 24),
          description: clampText(`${p.id}${p.locality ? ` · ${p.locality}` : ''}`, 72),
        })),
        { id: 'proj_unlisted', title: 'Unlisted Building', description: 'Send to TLC Review Queue' },
      ];
      await sendInteractiveOrFallback(
        to,
        buildMetaListMessage(
          'Select the matching commercial project (or choose Unlisted Building):',
          'Choose Project',
          'Projects',
          rows
        )
      );
      return;
    }

    if (slot === 'asset_type') {
      await sendInteractiveOrFallback(
        to,
        buildMetaListMessage(
          'Select the commercial *Asset Type*:',
          'Asset Type',
          'Commercial Categories',
          COMMERCIAL_ASSET_OPTIONS
        )
      );
      return;
    }

    if (slot === 'transaction_type') {
      await sendInteractiveOrFallback(
        to,
        buildMetaReplyButtonsMessage('Select the *Transaction Type*:', [
          { id: 'tx_lease', title: 'Lease' },
          { id: 'tx_sale', title: 'Sale' },
          { id: 'tx_pre_leased', title: 'Pre-Leased' },
        ])
      );
      return;
    }

    if (slot === 'area_sqft') {
      await deps.messaging.sendWhatsAppReply(
        to,
        'Please enter the *Area in sq.ft.* (numbers only, e.g., 1250).'
      );
      return;
    }

    if (slot === 'area_basis') {
      await sendInteractiveOrFallback(
        to,
        buildMetaReplyButtonsMessage('Confirm the *Area Basis* (required — no guessing):', [
          { id: 'area_carpet', title: 'Carpet Area' },
          { id: 'area_builtup', title: 'Built-up Area' },
          { id: 'area_saleable', title: 'Saleable Area' },
        ])
      );
      return;
    }

    if (slot === 'price_or_rent') {
      const unit = getActiveUnit(session);
      const label = unit.transaction_type === 'sale' ? 'Sale Price' : 'Monthly Rent';
      await deps.messaging.sendWhatsAppReply(
        to,
        `Please enter the *${label}* (e.g., 55k, 1.2 Lac, 1.51 Cr).`
      );
      return;
    }

    if (slot === 'contact_phone_choice') {
      await sendInteractiveOrFallback(
        to,
        buildMetaReplyButtonsMessage(
          'No contact phone was found in the listing. Which number should be saved in the private vault?',
          [
            { id: 'phone_use_mine', title: 'Use My Number' },
            { id: 'phone_enter_other', title: 'Enter Owner/CP No.' },
            { id: 'action_cancel', title: 'Cancel' },
          ]
        )
      );
      return;
    }

    if (slot === 'contact_phone') {
      await deps.messaging.sendWhatsAppReply(
        to,
        'Please enter the *10-digit Owner / CP mobile number* (saved privately in TLC Vault).'
      );
      return;
    }

    if (slot === 'source_role') {
      await sendInteractiveOrFallback(
        to,
        buildMetaReplyButtonsMessage('Select the *Source Role*:', [
          { id: 'role_owner', title: 'Direct Owner' },
          { id: 'role_broker', title: 'Broker Partner' },
          { id: 'role_developer', title: 'Developer' },
        ])
      );
      return;
    }

    if (slot === 'edit_field_menu') {
      await sendInteractiveOrFallback(
        to,
        buildMetaListMessage('Which field would you like to edit?', 'Edit Field', 'Listing Fields', [
          { id: 'edit_asset_type', title: 'Asset Type' },
          { id: 'edit_tx', title: 'Transaction Type' },
          { id: 'edit_area', title: 'Area (sq.ft.)' },
          { id: 'edit_area_basis', title: 'Area Basis' },
          { id: 'edit_price', title: 'Price / Rent' },
          { id: 'edit_phone', title: 'Contact Phone' },
          { id: 'edit_role', title: 'Source Role' },
        ])
      );
    }
  }

  async function advanceSession(session: ChatbotSessionRecord): Promise<void> {
    const nextSlot = determineNextMissingSlot(session);
    if (nextSlot) {
      session.state = 'AWAITING_SLOT';
      session.current_slot = nextSlot;
      session.last_activity_at = new Date(nowFn()).toISOString();
      await deps.sessionStore.upsert(session);
      await promptForSlot(session, nextSlot);
      return;
    }

    // Run duplicate check before final confirmation preview
    const unit = getActiveUnit(session);
    const existing = deps.listProperties ? await deps.listProperties().catch(() => []) : [];
    const dupMatches = findIntakeDuplicateUnitMatches(
      {
        projectId: session.matched_project_id,
        projectName: session.extracted_payload?.project.name,
        unitNumber: unit.unit_number,
        ownerPhone: session.contact_phone,
        carpetAreaSqFt: unit.area_sqft,
      },
      existing
    );
    session.duplicate_warnings = dupMatches
      .slice(0, 3)
      .map((m) => `${m.item.propertyCode || m.item.id} (${m.reasons.join(', ')})`);

    session.state = 'AWAITING_CONFIRM';
    session.current_slot = null;
    session.last_activity_at = new Date(nowFn()).toISOString();
    await deps.sessionStore.upsert(session);

    await sendInteractiveOrFallback(
      session.sender_phone,
      buildMetaReplyButtonsMessage(buildPreviewSummary(session), [
        { id: 'action_confirm', title: 'Confirm & Submit' },
        { id: 'action_edit', title: 'Edit Field' },
        { id: 'action_cancel', title: 'Cancel' },
      ])
    );
  }

  async function flushSenderBuffer(senderPhone10: string): Promise<void> {
    clearTimer(senderPhone10);
    const session = await deps.sessionStore.get(senderPhone10);
    if (!session || session.state !== 'AWAITING_MATERIAL') return;

    const buffered = [...session.buffer_messages];
    session.buffer_messages = [];

    const textParts: string[] = [];
    const newMediaPaths: string[] = [...session.media_paths];
    let firstImage: { data: string; mimeType: string; fileName?: string } | undefined;
    let firstPdf: { data: string; mimeType: string; fileName?: string } | undefined;

    for (const item of buffered) {
      if (item.raw_text && !CHATBOT_DONE_REGEX.test(item.raw_text.trim())) {
        textParts.push(item.raw_text.trim());
      }
      if (
        item.media_id &&
        (item.message_type === 'image' || item.message_type === 'document' || item.message_type === 'audio')
      ) {
        try {
          const downloaded = await deps.messaging.downloadMedia(item.media_id);
          const sha256 = crypto.createHash('sha256').update(downloaded.buffer).digest('hex');
          const storagePath = await deps.messaging.uploadToStorage({
            sha256,
            mimeType: downloaded.mimeType,
            buffer: downloaded.buffer,
            waMessageId: item.wa_message_id,
          });
          if (storagePath && !newMediaPaths.includes(storagePath)) {
            newMediaPaths.push(storagePath);
          }
          if (item.message_type === 'image' && !firstImage) {
            firstImage = {
              data: downloaded.buffer.toString('base64'),
              mimeType: downloaded.mimeType,
            };
          } else if (item.message_type === 'document' && !firstPdf) {
            firstPdf = {
              data: downloaded.buffer.toString('base64'),
              mimeType: downloaded.mimeType,
            };
          }
        } catch (err) {
          logger.warn('[wa-chatbot] media download/upload failed:', err);
        }
      }
    }

    session.media_paths = newMediaPaths;
    const combinedText = textParts.join('\n').trim();

    if (!combinedText && !firstImage && !firstPdf) {
      await deps.messaging.sendWhatsAppReply(
        senderPhone10,
        'I did not receive any property text, photo, or PDF yet. Please send the listing details or tap Cancel.'
      );
      await deps.sessionStore.upsert(session);
      return;
    }

    let parsedPayload: AiPropertyParsePayload;
    if (deps.extract && (firstImage || firstPdf || combinedText)) {
      try {
        const res = await deps.extract({
          text: combinedText || undefined,
          images: firstImage ? [firstImage] : undefined,
          pdf: firstPdf,
        });
        parsedPayload = res.parsed;
      } catch {
        parsedPayload = deterministicParsePropertyUpload({ text: combinedText });
      }
    } else {
      parsedPayload = deterministicParsePropertyUpload({ text: combinedText });
    }

    // Ensure at least one unit exists for slot-filling
    if (!parsedPayload.units || parsedPayload.units.length === 0) {
      parsedPayload.units = [emptyUnit()];
    }

    // Ground building against live tlc_projects directory
    const directory = deps.listProjects ? await deps.listProjects().catch(() => []) : [];
    const grounded = groundParsedProjectAgainstDirectory(
      {
        projectName: parsedPayload.project.name,
        microMarket: parsedPayload.project.micro_market,
        maharera: parsedPayload.project.maharera,
      },
      directory
    );
    if (grounded.matchedProject) {
      session.matched_project_id = grounded.projectId;
      parsedPayload.project.name = grounded.officialName;
      parsedPayload.project.micro_market = grounded.microMarket || parsedPayload.project.micro_market;
      parsedPayload.project.maharera = grounded.mahareraNo || parsedPayload.project.maharera;
    }

    // Apply deterministic PSF/Deposit/ROI math to every parsed unit
    parsedPayload.units = parsedPayload.units.map((u) => {
      const fin = computeDeterministicUnitFinancials({
        transactionType: u.transaction_type,
        areaSqft: u.area_sqft,
        psf: u.cost_breakdown?.psf ?? null,
        rentMonthly: u.rent_monthly,
        askingPrice: u.asking_price,
        deposit: u.deposit,
        depositMonths: u.deposit_months ?? null,
      });
      return {
        ...u,
        rent_monthly: fin.rentMonthly,
        asking_price: fin.askingPrice,
        deposit: fin.deposit,
        gross_yield_pct: fin.grossYieldPct,
      };
    });

    session.extracted_payload = parsedPayload;
    session.selected_unit_index = parsedPayload.units.length > 1 ? -1 : 0;

    // Smart contact phone default
    const explicitPhone = parsedPayload.contacts_vault
      .map((c) => normalizeIndianPhone10(c.phone))
      .find((p): p is string => Boolean(p));
    if (explicitPhone) {
      session.contact_phone = explicitPhone;
      session.contact_name = parsedPayload.contacts_vault[0]?.name || session.push_name || null;
    } else if (!session.is_staff) {
      session.contact_phone = senderPhone10;
      session.contact_name = session.push_name || null;
    } else {
      session.contact_phone = null;
    }

    await advanceSession(session);
  }

  async function tryHandleMessage(
    msg: ChatbotIncomingMessage
  ): Promise<{ handled: boolean; reason?: string; flushed?: boolean }> {
    const senderPhone10 = normalizeIndianPhone10(msg.sender_phone);
    if (!senderPhone10) {
      return { handled: false, reason: 'invalid_sender_phone' };
    }

    const now = nowFn();
    const existing = await deps.sessionStore.get(senderPhone10);
    const active = isActiveSession(existing, now, sessionTtlMs);
    const replyId = String(msg.interactive_reply_id || '').trim();
    const text = String(msg.raw_text || msg.interactive_reply_title || '').trim();

    // Coexistence Safety Gate: ignore normal human chat when no active session and no trigger.
    const isTrigger = CHATBOT_TRIGGER_REGEX.test(text);
    if (!active && !isTrigger) {
      return { handled: false, reason: 'coexistence_ignored' };
    }

    // Deduplicate by Meta message.id
    if (existing && existing.processed_message_ids.includes(msg.wa_message_id)) {
      return { handled: true, reason: 'duplicate_message_id' };
    }

    // Handle Cancel / Exit anywhere
    if (active && (replyId === 'action_cancel' || CHATBOT_CANCEL_REGEX.test(text))) {
      clearTimer(senderPhone10);
      existing!.state = 'CANCELLED';
      existing!.current_slot = null;
      existing!.buffer_messages = [];
      existing!.processed_message_ids = appendMessageId(existing!.processed_message_ids, msg.wa_message_id);
      existing!.last_activity_at = new Date(now).toISOString();
      await deps.sessionStore.upsert(existing!);
      await deps.messaging.sendWhatsAppReply(
        senderPhone10,
        'Property intake cancelled. Normal chat resumed — send *post property* anytime to start again.'
      );
      return { handled: true, reason: 'cancelled' };
    }

    // Start new session on explicit trigger
    if (!active && isTrigger) {
      clearTimer(senderPhone10);
      const isStaff = await checkIsStaff(senderPhone10);
      const fresh: ChatbotSessionRecord = {
        sender_phone: senderPhone10,
        state: 'AWAITING_MATERIAL',
        current_slot: null,
        push_name: msg.push_name || null,
        is_staff: isStaff,
        buffer_messages: [],
        extracted_payload: null,
        media_paths: [],
        matched_project_id: null,
        candidate_project_ids: [],
        selected_unit_index: 0,
        contact_phone: null,
        contact_name: null,
        source_role: null,
        duplicate_warnings: [],
        processed_message_ids: [msg.wa_message_id],
        last_activity_at: new Date(now).toISOString(),
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
      };
      const isInlineTlc27 = CHATBOT_INLINE_TLC27_PREFIX_REGEX.test(text);
      const inlineRemainder = isInlineTlc27
        ? text.replace(CHATBOT_INLINE_TLC27_PREFIX_REGEX, '').trim()
        : '';
      const hasInlineMedia = Boolean(
        msg.media_id &&
          (msg.message_type === 'image' || msg.message_type === 'document' || msg.message_type === 'audio')
      );

      if (isInlineTlc27 && (inlineRemainder || hasInlineMedia)) {
        const inlineMsg: ChatbotIncomingMessage = {
          ...msg,
          raw_text: inlineRemainder || null,
        };
        fresh.buffer_messages = [inlineMsg];
        await deps.sessionStore.upsert(fresh);
        clearTimer(senderPhone10);
        const timer = setTimeout(() => {
          void flushSenderBuffer(senderPhone10).catch((err) => {
            logger.error('[wa-chatbot] inline tlc27 debounce flush failed:', err);
          });
        }, debounceMs);
        if (typeof timer.unref === 'function') timer.unref();
        debounceTimers.set(senderPhone10, timer);
        return { handled: true, reason: 'session_started_inline_buffered' };
      }

      await deps.sessionStore.upsert(fresh);
      await deps.messaging.sendWhatsAppReply(
        senderPhone10,
        'Welcome to TLC Property Intake! Send your raw listing text, forwarded note, PDF brochure, calculation screenshot, photos, or voice note.'
      );
      await sendInteractiveOrFallback(
        senderPhone10,
        buildMetaReplyButtonsMessage('Tap *Done Uploading* when finished (or *Cancel* to exit).', [
          { id: 'action_done_uploading', title: 'Done Uploading' },
          { id: 'action_cancel', title: 'Cancel' },
        ])
      );
      return { handled: true, reason: 'session_started' };
    }

    const session = existing!;
    session.processed_message_ids = appendMessageId(session.processed_message_ids, msg.wa_message_id);
    if (msg.push_name && !session.push_name) {
      session.push_name = msg.push_name;
    }
    session.last_activity_at = new Date(now).toISOString();

    // State: AWAITING_MATERIAL (4s burst/album debounce)
    if (session.state === 'AWAITING_MATERIAL') {
      const flushNow = replyId === 'action_done_uploading' || CHATBOT_DONE_REGEX.test(text);
      if (!flushNow) {
        session.buffer_messages = [...session.buffer_messages, msg];
      }
      await deps.sessionStore.upsert(session);
      if (flushNow) {
        await flushSenderBuffer(senderPhone10);
        return { handled: true, reason: 'flushed_manual', flushed: true };
      }
      clearTimer(senderPhone10);
      const timer = setTimeout(() => {
        void flushSenderBuffer(senderPhone10).catch((err) => {
          logger.error('[wa-chatbot] debounce flush failed:', err);
        });
      }, debounceMs);
      if (typeof timer.unref === 'function') timer.unref();
      debounceTimers.set(senderPhone10, timer);
      return { handled: true, reason: 'buffered' };
    }

    // State: AWAITING_CONFIRM
    if (session.state === 'AWAITING_CONFIRM') {
      if (replyId === 'action_edit' || /^edit/i.test(text)) {
        session.state = 'AWAITING_SLOT';
        session.current_slot = 'edit_field_menu';
        await deps.sessionStore.upsert(session);
        await promptForSlot(session, 'edit_field_menu');
        return { handled: true, reason: 'edit_menu' };
      }
      if (replyId === 'action_confirm' || /^(confirm|submit|yes|publish)$/i.test(text)) {
        const unit = getActiveUnit(session);
        const projectName = session.extracted_payload?.project.name || 'Unlisted Building';
        const microMarket = session.extracted_payload?.project.micro_market || 'Pune';
        const publishLive = session.is_staff && Boolean(session.matched_project_id);

        let result: ChatbotPublishResult;
        if (deps.publishProperty) {
          result = await deps.publishProperty({
            session,
            unit,
            projectName,
            microMarket,
            projectId: session.matched_project_id,
            publishLive,
          });
        } else {
          result = {
            id: `wa-${Date.now()}`,
            propertyCode: `WA-${Date.now().toString().slice(-4)}`,
            status: publishLive ? 'published' : 'pending_review',
          };
        }

        if (publishLive) {
          deps.onAfterPublish?.();
          await deps.messaging.sendWhatsAppReply(
            senderPhone10,
            `✅ Published LIVE on TLC!\nRef: ${result.propertyCode}${result.liveUrl ? `\nLink: ${result.liveUrl}` : ''}`
          );
          const sanitizedPitch = buildVaultStrippedShareText({
            projectName,
            microMarket,
            unit,
            highlights: unit.features,
          });
          await deps.messaging.sendWhatsAppReply(senderPhone10, sanitizedPitch);
        } else {
          await deps.messaging.sendWhatsAppReply(
            senderPhone10,
            `✅ Submitted to TLC Review Queue!\nReference ID: ${result.propertyCode}\nOur team will verify and publish shortly.`
          );
        }

        session.state = 'COMPLETED';
        session.current_slot = null;
        await deps.sessionStore.upsert(session);
        return { handled: true, reason: publishLive ? 'published_live' : 'submitted_review' };
      }

      await sendInteractiveOrFallback(
        senderPhone10,
        buildMetaReplyButtonsMessage('Please tap one of the buttons to proceed:', [
          { id: 'action_confirm', title: 'Confirm & Submit' },
          { id: 'action_edit', title: 'Edit Field' },
          { id: 'action_cancel', title: 'Cancel' },
        ])
      );
      return { handled: true, reason: 'confirm_reprompt' };
    }

    // State: AWAITING_SLOT
    const slot = session.current_slot;
    const unit = { ...getActiveUnit(session) };

    if (slot === 'edit_field_menu') {
      const nextMap: Record<string, ChatbotSlotKey> = {
        edit_asset_type: 'asset_type',
        edit_tx: 'transaction_type',
        edit_area: 'area_sqft',
        edit_area_basis: 'area_basis',
        edit_price: 'price_or_rent',
        edit_phone: 'contact_phone',
        edit_role: 'source_role',
      };
      const target = nextMap[replyId] ?? 'area_basis';
      session.current_slot = target;
      await deps.sessionStore.upsert(session);
      await promptForSlot(session, target);
      return { handled: true, reason: 'edit_slot_selected' };
    }

    if (slot === 'multi_unit_choice') {
      const idxMatch = replyId.match(/^unit_(\d+)$/);
      session.selected_unit_index = idxMatch ? Number(idxMatch[1]) : 0;
    } else if (slot === 'project_match') {
      if (replyId === 'proj_unlisted') {
        session.matched_project_id = null;
        if (!session.extracted_payload?.project.name) {
          session.extracted_payload = session.extracted_payload ?? {
            kind: 'supply',
            brand: 'TLC',
            project: { name: 'Unlisted Building', developer: null, micro_market: 'Pune', maharera: null, phase_or_tower: null },
            units: [unit],
            contacts_vault: [],
            missing_fields: [],
            warnings: [],
          };
          session.extracted_payload.project.name = 'Unlisted Building';
        }
      } else if (replyId.startsWith('proj_')) {
        const pid = replyId.slice('proj_'.length);
        session.matched_project_id = pid;
        if (deps.listProjects) {
          const proj = (await deps.listProjects().catch(() => [])).find((p) => p.id === pid);
          if (proj && session.extracted_payload) {
            session.extracted_payload.project.name = proj.officialName;
            session.extracted_payload.project.micro_market = proj.locality || session.extracted_payload.project.micro_market;
            session.extracted_payload.project.maharera = proj.reraNumber || session.extracted_payload.project.maharera;
          }
        }
      } else if (text) {
        if (!session.extracted_payload) {
          session.extracted_payload = {
            kind: 'supply',
            brand: 'TLC',
            project: { name: text, developer: null, micro_market: 'Pune', maharera: null, phase_or_tower: null },
            units: [unit],
            contacts_vault: [],
            missing_fields: [],
            warnings: [],
          };
        } else {
          session.extracted_payload.project.name = text;
        }
      }
    } else if (slot === 'asset_type') {
      unit.asset_type = ASSET_ID_TO_LABEL[replyId] || text || 'Office';
      setActiveUnit(session, unit);
    } else if (slot === 'transaction_type') {
      if (replyId === 'tx_lease' || /lease|rent/i.test(text)) unit.transaction_type = 'lease';
      else if (replyId === 'tx_sale' || /sale|buy/i.test(text)) unit.transaction_type = 'sale';
      else if (replyId === 'tx_pre_leased' || /pre/i.test(text)) unit.transaction_type = 'pre_leased';
      setActiveUnit(session, unit);
    } else if (slot === 'area_sqft') {
      const parsedArea = parseIndianMoney(text);
      if (!parsedArea || parsedArea <= 0) {
        await deps.messaging.sendWhatsAppReply(senderPhone10, 'Please enter a valid positive area in sq.ft. (e.g., 1250).');
        return { handled: true, reason: 'invalid_area' };
      }
      unit.area_sqft = parsedArea;
      setActiveUnit(session, unit);
    } else if (slot === 'area_basis') {
      let basis: ParsedAreaBasis = 'unknown';
      if (replyId === 'area_carpet' || /carpet/i.test(text)) basis = 'carpet';
      else if (replyId === 'area_builtup' || /built/i.test(text)) basis = 'built_up';
      else if (replyId === 'area_saleable' || /saleable/i.test(text)) basis = 'saleable';
      if (basis === 'unknown') {
        await promptForSlot(session, 'area_basis');
        return { handled: true, reason: 'area_basis_reprompt' };
      }
      unit.area_basis = basis;
      if (basis === 'carpet') unit.carpet_sqft = unit.area_sqft;
      if (basis === 'built_up') unit.built_up_sqft = unit.area_sqft;
      if (basis === 'saleable') unit.saleable_sqft = unit.area_sqft;
      setActiveUnit(session, unit);
    } else if (slot === 'price_or_rent') {
      const amount = parseIndianMoney(text);
      if (!amount || amount <= 0) {
        await deps.messaging.sendWhatsAppReply(senderPhone10, 'Please enter a valid price or rent (e.g., 55k, 1.2 Lac, 1.51 Cr).');
        return { handled: true, reason: 'invalid_price' };
      }
      if (unit.transaction_type === 'sale') unit.asking_price = amount;
      else unit.rent_monthly = amount;
      const fin = computeDeterministicUnitFinancials({
        transactionType: unit.transaction_type,
        areaSqft: unit.area_sqft,
        rentMonthly: unit.rent_monthly,
        askingPrice: unit.asking_price,
        deposit: unit.deposit,
        depositMonths: unit.deposit_months ?? null,
      });
      unit.deposit = fin.deposit;
      unit.gross_yield_pct = fin.grossYieldPct;
      setActiveUnit(session, unit);
    } else if (slot === 'contact_phone_choice') {
      if (replyId === 'phone_use_mine' || /use my/i.test(text)) {
        session.contact_phone = senderPhone10;
        session.contact_name = session.push_name || 'TLC Team';
      } else {
        session.current_slot = 'contact_phone';
        await deps.sessionStore.upsert(session);
        await promptForSlot(session, 'contact_phone');
        return { handled: true, reason: 'prompt_manual_phone' };
      }
    } else if (slot === 'contact_phone') {
      const phone10 = normalizeIndianPhone10(text);
      if (!phone10) {
        await deps.messaging.sendWhatsAppReply(senderPhone10, 'Please enter a valid 10-digit Indian mobile number.');
        return { handled: true, reason: 'invalid_phone' };
      }
      session.contact_phone = phone10;
    } else if (slot === 'source_role') {
      if (replyId === 'role_owner' || /owner/i.test(text)) session.source_role = 'Direct Owner';
      else if (replyId === 'role_broker' || /broker|cp/i.test(text)) session.source_role = 'Broker Partner';
      else if (replyId === 'role_developer' || /dev|builder/i.test(text)) session.source_role = 'Developer';
    }

    await advanceSession(session);
    return { handled: true, reason: 'slot_updated' };
  }

  return {
    tryHandleMessage,
    flushSenderBuffer,
    clearPendingTimers() {
      for (const timer of debounceTimers.values()) {
        clearTimeout(timer);
      }
      debounceTimers.clear();
    },
  };
}
