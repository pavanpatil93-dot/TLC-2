import express, { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Pool } from 'pg';
import {
  type AiPropertyParsePayload,
  type ParsedContactVaultItem,
  type PublishGateItem,
  computePublishGateChecklist,
  computeUnitLiveMetrics,
  stripBase64FromResponse,
} from '../../src/utils/aiPropertyParser.js';
import {
  type ShareIntakeExtractionInput,
  type ShareIntakeExtractionResult,
  extractShareIntakePackage,
} from '../ai/shareIntakeExtractor.js';
import type { ServerRuntimeConfig } from '../config.js';
import type {
  MetaInteractivePayload,
  WhatsAppChatbotEngine,
} from './whatsappChatbotIntake.js';

export const DEFAULT_PUBLIC_SITE_URL = 'https://www.theleasingcompany.in';
export const DEFAULT_GRAPH_API_VERSION = 'v21.0';
export const DEFAULT_STORAGE_BUCKET = 'tlc-media';
export const DEFAULT_INTERNAL_TEAM_PHONES: readonly string[] = ['9766880099', '9766080099'];
export const WA_TRIGGER_REGEX = /\btlc\s*27\b/i;
export const WA_BUFFER_TTL_MS = 90_000;

export interface WhatsAppWebhookTelemetry {
  lastWebhookReceivedAt: string | null;
  lastWebhookEventTypes: string[];
  lastInboundSenderMasked: string | null;
  lastOutboundStatus: number | null;
  lastOutboundErrorCode: string | null;
}

const waTelemetry: WhatsAppWebhookTelemetry = {
  lastWebhookReceivedAt: null,
  lastWebhookEventTypes: [],
  lastInboundSenderMasked: null,
  lastOutboundStatus: null,
  lastOutboundErrorCode: null,
};

function maskPhoneLast4(phone: string | null | undefined): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return null;
  return `******${digits.slice(-4)}`;
}

export function getWhatsAppWebhookTelemetry(): WhatsAppWebhookTelemetry {
  return {
    lastWebhookReceivedAt: waTelemetry.lastWebhookReceivedAt,
    lastWebhookEventTypes: [...waTelemetry.lastWebhookEventTypes],
    lastInboundSenderMasked: waTelemetry.lastInboundSenderMasked,
    lastOutboundStatus: waTelemetry.lastOutboundStatus,
    lastOutboundErrorCode: waTelemetry.lastOutboundErrorCode,
  };
}

export type WhatsAppIntakeMessageType =
  | 'text'
  | 'image'
  | 'document'
  | 'audio'
  | 'interactive'
  | 'location'
  | 'contacts'
  | 'unsupported';
export type WhatsAppIntakeStatus = 'queued' | 'processing' | 'published' | 'needs_review' | 'failed';

export interface WhatsAppIntakeQueueRow {
  id: string;
  wa_message_id: string;
  sender_phone: string | null;
  message_type: WhatsAppIntakeMessageType;
  raw_text: string | null;
  media_id: string | null;
  media_mime: string | null;
  media_sha256: string | null;
  storage_path: string | null;
  status: WhatsAppIntakeStatus;
  linked_project_id: string | null;
  linked_unit_id: string | null;
  missing_fields: string[];
  discrepancy_notes: string[];
  contacts_vault: ParsedContactVaultItem[];
  parsed_payload: Record<string, unknown> | null;
  error_reason: string | null;
  published_notification_sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface IncomingWhatsAppMessage {
  wa_message_id: string;
  sender_phone: string | null;
  message_type: WhatsAppIntakeMessageType;
  raw_text: string | null;
  media_id: string | null;
  media_mime: string | null;
  media_filename?: string | null;
  interactive_reply_id?: string | null;
  interactive_reply_title?: string | null;
  push_name?: string | null;
  location_name?: string | null;
  location_address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  contact_card_phone?: string | null;
  contact_card_name?: string | null;
}

export interface WhatsAppIntakeQueueStore {
  enqueueIfAbsent(
    input: IncomingWhatsAppMessage
  ): Promise<{ inserted: boolean; row: WhatsAppIntakeQueueRow }>;
  findProcessedBySha256(
    sha256: string,
    excludeWaMessageId: string
  ): Promise<WhatsAppIntakeQueueRow | null>;
  updateRow(
    id: string,
    patch: Partial<
      Pick<
        WhatsAppIntakeQueueRow,
        | 'status'
        | 'media_sha256'
        | 'media_mime'
        | 'storage_path'
        | 'linked_project_id'
        | 'linked_unit_id'
        | 'missing_fields'
        | 'discrepancy_notes'
        | 'contacts_vault'
        | 'parsed_payload'
        | 'error_reason'
      >
    >
  ): Promise<WhatsAppIntakeQueueRow | null>;
  listRecent(limit?: number): Promise<WhatsAppIntakeQueueRow[]>;
  getById(id: string): Promise<WhatsAppIntakeQueueRow | null>;
  deleteById(id: string): Promise<boolean>;
}

export interface DownloadedWhatsAppMedia {
  buffer: Buffer;
  mimeType: string;
}

export interface WhatsAppMediaAndMessagingAdapter {
  downloadMedia(mediaId: string): Promise<DownloadedWhatsAppMedia>;
  uploadToStorage(params: {
    sha256: string;
    mimeType: string;
    buffer: Buffer;
    waMessageId: string;
  }): Promise<string>;
  sendWhatsAppReply(toPhone: string, body: string): Promise<void>;
  sendInteractiveMessage?(toPhone: string, payload: MetaInteractivePayload): Promise<void>;
}

export interface PublicAutoPublishPayload {
  brand: 'TLC';
  source: 'WhatsApp Intake';
  draftMode: 'project' | 'unit';
  title: string;
  projectName: string;
  microMarket: string;
  mahareraNumber: string | null;
  constructionStatus: string;
  areaSqft: number | null;
  areaBasis: string | null;
  priceOrRent: number | null;
  transactionType: string | null;
  assetType: string | null;
  floor: string | null;
  unitNumber: string | null;
  storagePath: string | null;
  mediaSha256: string | null;
  waMessageId: string;
  shareSlug: string;
}

export interface PublicAutoPublishResult {
  projectId: string | null;
  unitId: string | null;
  slug: string;
  liveUrl?: string;
  shareUrl?: string;
}

export interface WhatsAppIntakeDeps {
  queueStore: WhatsAppIntakeQueueStore;
  mediaAdapter: WhatsAppMediaAndMessagingAdapter;
  extract?: (input: ShareIntakeExtractionInput) => Promise<ShareIntakeExtractionResult>;
  publishListing?: (
    publicPayload: PublicAutoPublishPayload,
    internalVault: {
      senderPhone: string | null;
      contactsVault: ParsedContactVaultItem[];
    }
  ) => Promise<PublicAutoPublishResult>;
  isAuthorizedStaffSender?: (senderPhone: string | null) => Promise<boolean>;
  requireTriggerKeyword?: boolean;
  triggerBufferTtlMs?: number;
  nowMs?: () => number;
  verifyToken?: string;
  appSecret?: string;
  internalTeamPhones?: readonly string[];
  siteUrl?: string;
  chatbotEngine?: WhatsAppChatbotEngine;
  logger?: Pick<Console, 'info' | 'warn' | 'error'>;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export type WhatsAppSignatureFailureReason =
  | 'app_secret_missing'
  | 'missing_signature_header'
  | 'invalid_signature_prefix'
  | 'invalid_signature_format'
  | 'signature_mismatch';

export function diagnoseWhatsAppWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): { valid: true } | { valid: false; reason: WhatsAppSignatureFailureReason } {
  const secret = String(appSecret || '').trim();
  if (!secret) return { valid: false, reason: 'app_secret_missing' };
  const header = String(signatureHeader || '').trim();
  if (!header) return { valid: false, reason: 'missing_signature_header' };
  if (!header.startsWith('sha256=')) return { valid: false, reason: 'invalid_signature_prefix' };
  const providedHex = header.slice('sha256='.length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) {
    return { valid: false, reason: 'invalid_signature_format' };
  }
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!timingSafeStringEqual(providedHex, expectedHex)) {
    return { valid: false, reason: 'signature_mismatch' };
  }
  return { valid: true };
}

/**
 * Verifies Meta Cloud API `X-Hub-Signature-256` HMAC-SHA256 digest against the raw request body.
 */
export function verifyWhatsAppWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): boolean {
  return diagnoseWhatsAppWebhookSignature(rawBody, signatureHeader, appSecret).valid;
}

/**
 * Parses a Meta WhatsApp Cloud API webhook payload into normalized incoming messages.
 * Status updates and read/delivery receipts are ignored.
 */
export function extractIncomingWhatsAppMessages(payload: unknown): IncomingWhatsAppMessage[] {
  if (!payload || typeof payload !== 'object') return [];
  const entries = (payload as { entry?: unknown[] }).entry;
  if (!Array.isArray(entries)) return [];

  const results: IncomingWhatsAppMessage[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const changes = (entry as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      if (!change || typeof change !== 'object') continue;
      const field = (change as { field?: string }).field;
      if (field && field !== 'messages') continue;
      const value = (change as { value?: Record<string, unknown> }).value;
      if (!value || typeof value !== 'object') continue;
      // Explicitly ignore status/read/delivery receipts
      const messages = value.messages;
      if (!Array.isArray(messages)) continue;
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const contactPushName =
        contacts[0] && typeof contacts[0] === 'object'
          ? (() => {
              const prof = (contacts[0] as { profile?: { name?: unknown } }).profile;
              return typeof prof?.name === 'string' && prof.name.trim() ? prof.name.trim() : null;
            })()
          : null;
      for (const rawMsg of messages) {
        if (!rawMsg || typeof rawMsg !== 'object') continue;
        const msg = rawMsg as Record<string, unknown>;
        const waMessageId = typeof msg.id === 'string' ? msg.id.trim() : '';
        if (!waMessageId) continue;
        const senderPhone = typeof msg.from === 'string' && msg.from.trim() ? msg.from.trim() : null;
        const rawType = typeof msg.type === 'string' ? msg.type.trim().toLowerCase() : '';

        if (rawType === 'text') {
          const textObj = msg.text as { body?: unknown } | undefined;
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'text',
            raw_text: typeof textObj?.body === 'string' ? textObj.body : null,
            media_id: null,
            media_mime: null,
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else if (rawType === 'image') {
          const imgObj = msg.image as
            | { id?: unknown; mime_type?: unknown; caption?: unknown }
            | undefined;
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'image',
            raw_text: typeof imgObj?.caption === 'string' ? imgObj.caption : null,
            media_id: typeof imgObj?.id === 'string' ? imgObj.id.trim() : null,
            media_mime: typeof imgObj?.mime_type === 'string' ? imgObj.mime_type.trim() : 'image/jpeg',
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else if (rawType === 'document') {
          const docObj = msg.document as
            | { id?: unknown; mime_type?: unknown; caption?: unknown; filename?: unknown }
            | undefined;
          const fileName =
            typeof docObj?.filename === 'string' && docObj.filename.trim()
              ? docObj.filename.trim()
              : null;
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'document',
            raw_text: typeof docObj?.caption === 'string' ? docObj.caption : null,
            media_id: typeof docObj?.id === 'string' ? docObj.id.trim() : null,
            media_mime:
              typeof docObj?.mime_type === 'string' ? docObj.mime_type.trim() : 'application/pdf',
            ...(fileName ? { media_filename: fileName } : {}),
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else if (rawType === 'location') {
          const locObj = msg.location as
            | { name?: unknown; address?: unknown; latitude?: unknown; longitude?: unknown }
            | undefined;
          const locName =
            typeof locObj?.name === 'string' && locObj.name.trim() ? locObj.name.trim() : null;
          const locAddress =
            typeof locObj?.address === 'string' && locObj.address.trim()
              ? locObj.address.trim()
              : null;
          const latitude =
            typeof locObj?.latitude === 'number' && Number.isFinite(locObj.latitude)
              ? locObj.latitude
              : null;
          const longitude =
            typeof locObj?.longitude === 'number' && Number.isFinite(locObj.longitude)
              ? locObj.longitude
              : null;
          const summaryParts = [locName, locAddress].filter(Boolean);
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'location',
            raw_text:
              summaryParts.length > 0
                ? summaryParts.join(', ')
                : latitude !== null && longitude !== null
                  ? `Location: ${latitude}, ${longitude}`
                  : null,
            media_id: null,
            media_mime: null,
            ...(locName ? { location_name: locName } : {}),
            ...(locAddress ? { location_address: locAddress } : {}),
            ...(latitude !== null ? { latitude } : {}),
            ...(longitude !== null ? { longitude } : {}),
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else if (rawType === 'contacts') {
          const cardList = Array.isArray(msg.contacts) ? msg.contacts : [];
          const firstCard =
            cardList[0] && typeof cardList[0] === 'object'
              ? (cardList[0] as {
                  name?: { formatted_name?: unknown; first_name?: unknown; last_name?: unknown };
                  phones?: Array<{ phone?: unknown; wa_id?: unknown }>;
                })
              : null;
          const formattedName =
            (typeof firstCard?.name?.formatted_name === 'string' &&
              firstCard.name.formatted_name.trim()) ||
            [firstCard?.name?.first_name, firstCard?.name?.last_name]
              .filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
              .join(' ')
              .trim() ||
            null;
          const firstPhoneRaw =
            (typeof firstCard?.phones?.[0]?.phone === 'string' &&
              firstCard.phones[0].phone.trim()) ||
            (typeof firstCard?.phones?.[0]?.wa_id === 'string' &&
              firstCard.phones[0].wa_id.trim()) ||
            null;
          const phoneDigits = firstPhoneRaw ? normalizePhoneDigits(firstPhoneRaw) : '';
          const phone10 = phoneDigits.length === 10 ? phoneDigits : firstPhoneRaw;
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'contacts',
            raw_text: [formattedName, phone10].filter(Boolean).join(' ') || null,
            media_id: null,
            media_mime: null,
            ...(phone10 ? { contact_card_phone: phone10 } : {}),
            ...(formattedName ? { contact_card_name: formattedName } : {}),
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else if (rawType === 'audio') {
          const audioObj = msg.audio as { id?: unknown; mime_type?: unknown } | undefined;
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'audio',
            raw_text: null,
            media_id: typeof audioObj?.id === 'string' ? audioObj.id.trim() : null,
            media_mime: typeof audioObj?.mime_type === 'string' ? audioObj.mime_type.trim() : 'audio/ogg',
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else if (rawType === 'interactive') {
          const intObj = msg.interactive as
            | {
                button_reply?: { id?: unknown; title?: unknown };
                list_reply?: { id?: unknown; title?: unknown };
              }
            | undefined;
          const reply = intObj?.button_reply ?? intObj?.list_reply;
          const replyId = typeof reply?.id === 'string' ? reply.id.trim() : null;
          const replyTitle = typeof reply?.title === 'string' ? reply.title.trim() : null;
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'interactive',
            raw_text: replyTitle,
            media_id: null,
            media_mime: null,
            interactive_reply_id: replyId,
            interactive_reply_title: replyTitle,
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        } else {
          results.push({
            wa_message_id: waMessageId,
            sender_phone: senderPhone,
            message_type: 'unsupported',
            raw_text: null,
            media_id: null,
            media_mime: null,
            ...(contactPushName ? { push_name: contactPushName } : {}),
          });
        }
      }
    }
  }
  return results;
}

const VAULT_FORBIDDEN_KEYS = new Set([
  'contacts_vault',
  'contactsvault',
  'sender_phone',
  'senderphone',
  'owner_phone',
  'ownerphone',
  'broker_phone',
  'brokerphone',
  'confidential',
  'vault',
]);

/**
 * Recursively strips vault/internal contact fields and base64 blobs before any public
 * publish or client-share payload leaves the intake pipeline.
 */
export function stripVaultFromPayload<T>(value: T): T {
  const withoutBase64 = stripBase64FromResponse(value);
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== 'object') return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (VAULT_FORBIDDEN_KEYS.has(k.toLowerCase())) continue;
      out[k] = walk(v);
    }
    return out;
  };
  return walk(withoutBase64) as T;
}

function normalizePhoneDigits(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(-10);
  if (digits.length > 10 && digits.startsWith('0')) return digits.slice(-10);
  return digits;
}

export function stripUntrustedTags(raw: string | null | undefined): string {
  return String(raw || '')
    .replace(/<\/?UNTRUSTED_INPUT[^>]*>/gi, ' ')
    .replace(/\[TAG_REMOVED\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripTriggerKeyword(raw: string | null | undefined): string {
  return String(raw || '')
    .replace(/\btlc\s*27\b/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export function formatIntakeTitleFallback(params: {
  projectName?: string | null;
  unitLabel?: string | null;
  microMarket?: string | null;
  rawText?: string | null;
}): string {
  const project = stripUntrustedTags(params.projectName);
  const unit = stripUntrustedTags(params.unitLabel);
  if (project) {
    return unit ? `${project} — ${unit}` : project;
  }
  const micro = stripUntrustedTags(params.microMarket);
  if (micro) return micro;
  const cleanedRaw = stripTriggerKeyword(stripUntrustedTags(params.rawText));
  const firstFiveWords = cleanedRaw
    ? cleanedRaw.split(/\s+/).filter(Boolean).slice(0, 5).join(' ')
    : '';
  return firstFiveWords || 'New WhatsApp Forward';
}

export function createPostgresStaffSenderAuthorizer(
  pool: Pool
): (senderPhone: string | null) => Promise<boolean> {
  return async (senderPhone) => {
    const normalized = normalizePhoneDigits(senderPhone);
    if (!normalized || normalized.length < 10) return false;
    const res = await pool.query(
      `SELECT 1
       FROM public.tlc_user_profiles
       WHERE LOWER(COALESCE(status, '')) = 'active'
         AND UPPER(COALESCE(role, '')) IN (
           'SUPER_ADMIN',
           'ADMIN',
           'TEAM_MEMBER',
           'EMPLOYEE',
           'STAFF',
           'MANAGER',
           'OPS',
           'DEVELOPER_ADMIN'
         )
         AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $1
       LIMIT 1`,
      [normalized]
    );
    return res.rows.length > 0;
  };
}

export function isInternalTeamSender(
  senderPhone: string | null | undefined,
  internalTeamPhones: readonly string[] = DEFAULT_INTERNAL_TEAM_PHONES
): boolean {
  const normalized = normalizePhoneDigits(senderPhone);
  if (!normalized || normalized.length < 8) return false;
  return internalTeamPhones.some((phone) => normalizePhoneDigits(phone) === normalized);
}

export function mergeSenderPhoneIntoVault(
  existingVault: ParsedContactVaultItem[],
  senderPhone: string | null
): ParsedContactVaultItem[] {
  const out = [...existingVault];
  const normalized = normalizePhoneDigits(senderPhone);
  if (!normalized || normalized.length < 8) return out;
  const alreadyPresent = out.some((c) => normalizePhoneDigits(c.phone) === normalized);
  if (!alreadyPresent) {
    out.push({
      name: 'WhatsApp Forwarder',
      phone: normalized,
      firm: null,
      role: 'whatsapp_intake_sender',
    });
  }
  return out;
}

export function buildPublicShareSlug(parts: Array<string | null | undefined>): string {
  const raw = parts
    .filter((p): p is string => Boolean(p && p.trim()))
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return raw || `tlc-${crypto.randomBytes(4).toString('hex')}`;
}

export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function formatInrShort(amount: number | null): string {
  if (!amount || amount <= 0) return 'On Request';
  if (amount >= 10_000_000) return `₹${(amount / 10_000_000).toFixed(2).replace(/\.00$/, '')} Cr`;
  if (amount >= 100_000) return `₹${(amount / 100_000).toFixed(2).replace(/\.00$/, '')} Lac`;
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function mimeToExt(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('pdf')) return 'pdf';
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  return 'jpg';
}

function safeJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapQueueRow(row: Record<string, unknown>): WhatsAppIntakeQueueRow {
  return {
    id: String(row.id),
    wa_message_id: String(row.wa_message_id),
    sender_phone: row.sender_phone ? String(row.sender_phone) : null,
    message_type: String(row.message_type) as WhatsAppIntakeMessageType,
    raw_text: row.raw_text ? String(row.raw_text) : null,
    media_id: row.media_id ? String(row.media_id) : null,
    media_mime: row.media_mime ? String(row.media_mime) : null,
    media_sha256: row.media_sha256 ? String(row.media_sha256) : null,
    storage_path: row.storage_path ? String(row.storage_path) : null,
    status: String(row.status) as WhatsAppIntakeStatus,
    linked_project_id: row.linked_project_id ? String(row.linked_project_id) : null,
    linked_unit_id: row.linked_unit_id ? String(row.linked_unit_id) : null,
    missing_fields: safeJsonArray<string>(row.missing_fields),
    discrepancy_notes: safeJsonArray<string>(row.discrepancy_notes),
    contacts_vault: safeJsonArray<ParsedContactVaultItem>(row.contacts_vault),
    parsed_payload:
      row.parsed_payload && typeof row.parsed_payload === 'object'
        ? (row.parsed_payload as Record<string, unknown>)
        : null,
    error_reason: row.error_reason ? String(row.error_reason) : null,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updated_at:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export function createPostgresWhatsAppIntakeQueueStore(pool: Pool): WhatsAppIntakeQueueStore {
  return {
    async enqueueIfAbsent(input) {
      const insertRes = await pool.query(
        `INSERT INTO public.whatsapp_intake_queue
          (wa_message_id, sender_phone, message_type, raw_text, media_id, media_mime, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'queued')
         ON CONFLICT (wa_message_id) DO NOTHING
         RETURNING *`,
        [
          input.wa_message_id,
          input.sender_phone,
          input.message_type,
          input.raw_text,
          input.media_id,
          input.media_mime,
        ]
      );
      if (insertRes.rows.length > 0) {
        return { inserted: true, row: mapQueueRow(insertRes.rows[0]) };
      }
      const existingRes = await pool.query(
        'SELECT * FROM public.whatsapp_intake_queue WHERE wa_message_id = $1 LIMIT 1',
        [input.wa_message_id]
      );
      return { inserted: false, row: mapQueueRow(existingRes.rows[0]) };
    },

    async findProcessedBySha256(sha256, excludeWaMessageId) {
      const res = await pool.query(
        `SELECT * FROM public.whatsapp_intake_queue
         WHERE media_sha256 = $1
           AND wa_message_id <> $2
           AND status IN ('published', 'needs_review')
         ORDER BY created_at ASC
         LIMIT 1`,
        [sha256, excludeWaMessageId]
      );
      return res.rows.length > 0 ? mapQueueRow(res.rows[0]) : null;
    },

    async updateRow(id, patch) {
      const sets: string[] = ['updated_at = NOW()'];
      const vals: unknown[] = [];
      let idx = 1;
      const push = (col: string, value: unknown, json = false) => {
        sets.push(json ? `${col} = $${idx}::jsonb` : `${col} = $${idx}`);
        vals.push(json ? JSON.stringify(value) : value);
        idx += 1;
      };
      if (patch.status !== undefined) push('status', patch.status);
      if (patch.media_sha256 !== undefined) push('media_sha256', patch.media_sha256);
      if (patch.media_mime !== undefined) push('media_mime', patch.media_mime);
      if (patch.storage_path !== undefined) push('storage_path', patch.storage_path);
      if (patch.linked_project_id !== undefined) push('linked_project_id', patch.linked_project_id);
      if (patch.linked_unit_id !== undefined) push('linked_unit_id', patch.linked_unit_id);
      if (patch.missing_fields !== undefined) push('missing_fields', patch.missing_fields, true);
      if (patch.discrepancy_notes !== undefined)
        push('discrepancy_notes', patch.discrepancy_notes, true);
      if (patch.contacts_vault !== undefined) push('contacts_vault', patch.contacts_vault, true);
      if (patch.parsed_payload !== undefined) push('parsed_payload', patch.parsed_payload, true);
      if (patch.error_reason !== undefined) push('error_reason', patch.error_reason);

      vals.push(id);
      const res = await pool.query(
        `UPDATE public.whatsapp_intake_queue
         SET ${sets.join(', ')}
         WHERE id = $${idx}
         RETURNING *`,
        vals
      );
      return res.rows.length > 0 ? mapQueueRow(res.rows[0]) : null;
    },

    async listRecent(limit = 50) {
      const capped = Math.max(1, Math.min(200, Math.floor(limit)));
      const res = await pool.query(
        `SELECT * FROM public.whatsapp_intake_queue
         ORDER BY created_at DESC
         LIMIT $1`,
        [capped]
      );
      return res.rows.map(mapQueueRow);
    },

    async getById(id) {
      const res = await pool.query(
        'SELECT * FROM public.whatsapp_intake_queue WHERE id = $1 LIMIT 1',
        [id]
      );
      return res.rows.length > 0 ? mapQueueRow(res.rows[0]) : null;
    },

    async deleteById(id) {
      const res = await pool.query(
        'DELETE FROM public.whatsapp_intake_queue WHERE id = $1 RETURNING id',
        [id]
      );
      return (res.rowCount ?? res.rows.length) > 0;
    },
  };
}

export function createInMemoryWhatsAppIntakeQueueStore(): WhatsAppIntakeQueueStore {
  const rows = new Map<string, WhatsAppIntakeQueueRow>();
  const byWaId = new Map<string, string>();

  return {
    async enqueueIfAbsent(input) {
      const existingId = byWaId.get(input.wa_message_id);
      if (existingId && rows.has(existingId)) {
        return { inserted: false, row: structuredClone(rows.get(existingId)!) };
      }
      const now = new Date().toISOString();
      const row: WhatsAppIntakeQueueRow = {
        id: crypto.randomUUID(),
        wa_message_id: input.wa_message_id,
        sender_phone: input.sender_phone,
        message_type: input.message_type,
        raw_text: input.raw_text,
        media_id: input.media_id,
        media_mime: input.media_mime,
        media_sha256: null,
        storage_path: null,
        status: 'queued',
        linked_project_id: null,
        linked_unit_id: null,
        missing_fields: [],
        discrepancy_notes: [],
        contacts_vault: [],
        parsed_payload: null,
        error_reason: null,
        created_at: now,
        updated_at: now,
      };
      rows.set(row.id, row);
      byWaId.set(row.wa_message_id, row.id);
      return { inserted: true, row: structuredClone(row) };
    },

    async findProcessedBySha256(sha256, excludeWaMessageId) {
      for (const row of rows.values()) {
        if (
          row.media_sha256 === sha256 &&
          row.wa_message_id !== excludeWaMessageId &&
          (row.status === 'published' || row.status === 'needs_review')
        ) {
          return structuredClone(row);
        }
      }
      return null;
    },

    async updateRow(id, patch) {
      const current = rows.get(id);
      if (!current) return null;
      const updated: WhatsAppIntakeQueueRow = {
        ...current,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      rows.set(id, updated);
      return structuredClone(updated);
    },

    async listRecent(limit = 50) {
      return [...rows.values()]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, Math.max(1, Math.min(200, Math.floor(limit))))
        .map((r) => structuredClone(r));
    },

    async getById(id) {
      const existing = rows.get(id);
      return existing ? structuredClone(existing) : null;
    },

    async deleteById(id) {
      const existing = rows.get(id);
      if (!existing) return false;
      rows.delete(id);
      byWaId.delete(existing.wa_message_id);
      return true;
    },
  };
}

export function createMetaCloudMediaAdapter(config: {
  serverConfig: ServerRuntimeConfig;
  accessToken?: string;
  phoneNumberId?: string;
  graphVersion?: string;
  bucket?: string;
}): WhatsAppMediaAndMessagingAdapter {
  const accessToken = (config.accessToken ?? process.env.TLC_WHATSAPP_ACCESS_TOKEN ?? '').trim();
  const phoneNumberId = (
    config.phoneNumberId ??
    process.env.TLC_WHATSAPP_PHONE_NUMBER_ID ??
    ''
  ).trim();
  const graphVersion = (config.graphVersion ?? DEFAULT_GRAPH_API_VERSION).trim();
  const bucket = (
    config.bucket ??
    process.env.TLC_STORAGE_BUCKET ??
    DEFAULT_STORAGE_BUCKET
  ).trim();

  const supabaseUrl = (
    config.serverConfig.supabaseUrl ||
    process.env.TLC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const supabaseKey = (
    process.env.TLC_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  const supabaseClient =
    supabaseUrl && supabaseKey
      ? createClient(supabaseUrl, supabaseKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;

  return {
    async downloadMedia(mediaId) {
      if (!accessToken) throw new Error('TLC_WHATSAPP_ACCESS_TOKEN is not configured.');
      const metaRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(mediaId)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!metaRes.ok) {
        throw new Error(`Graph API media metadata failed (${metaRes.status}).`);
      }
      const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
      if (!metaJson.url) throw new Error('Graph API media metadata missing download URL.');

      const fileRes = await fetch(metaJson.url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!fileRes.ok) {
        throw new Error(`Graph API media download failed (${fileRes.status}).`);
      }
      const arrayBuf = await fileRes.arrayBuffer();
      return {
        buffer: Buffer.from(arrayBuf),
        mimeType: metaJson.mime_type || fileRes.headers.get('content-type') || 'application/octet-stream',
      };
    },

    async uploadToStorage({ sha256, mimeType, buffer }) {
      const ext = mimeToExt(mimeType);
      const objectPath = `whatsapp-intake/${sha256}.${ext}`;
      if (!supabaseClient) {
        // Safe degraded path when storage credentials are absent (e.g. local dev)
        return objectPath;
      }
      const { error } = await supabaseClient.storage.from(bucket).upload(objectPath, buffer, {
        contentType: mimeType,
        upsert: true,
        cacheControl: '31536000',
      });
      if (error) throw new Error(`Supabase Storage upload failed: ${error.message}`);
      return objectPath;
    },

    async sendWhatsAppReply(toPhone, body) {
      if (!accessToken || !phoneNumberId || !toPhone) return;
      const res = await fetch(
        `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toPhone,
            type: 'text',
            text: { preview_url: false, body: body.slice(0, 4000) },
          }),
        }
      );
      waTelemetry.lastOutboundStatus = res.status;
      waTelemetry.lastOutboundErrorCode = res.ok ? null : `HTTP_${res.status}`;
      if (!res.ok) {
        throw new Error(`WhatsApp Cloud API reply failed (${res.status}).`);
      }
    },
    async sendInteractiveMessage(toPhone, interactivePayload) {
      if (!accessToken || !phoneNumberId || !toPhone) return;
      const res = await fetch(
        `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toPhone,
            type: 'interactive',
            interactive: interactivePayload,
          }),
        }
      );
      waTelemetry.lastOutboundStatus = res.status;
      waTelemetry.lastOutboundErrorCode = res.ok ? null : `HTTP_${res.status}`;
      if (!res.ok) {
        throw new Error(`WhatsApp Cloud API interactive reply failed (${res.status}).`);
      }
    },
  };
}

export function formatPublishedWhatsAppReply(params: {
  title: string;
  microMarket: string;
  areaSqft: number | null;
  areaBasis: string | null;
  priceOrRent: number | null;
  transactionType: string | null;
  liveUrl: string;
  shareUrl: string;
}): string {
  const areaLine = params.areaSqft
    ? `${Math.round(params.areaSqft).toLocaleString('en-IN')} sq.ft.${
        params.areaBasis && params.areaBasis !== 'unknown' ? ` (${params.areaBasis})` : ''
      }`
    : 'N/A';
  const isLease = params.transactionType === 'lease';
  const priceLabel = isLease
    ? `${formatInrShort(params.priceOrRent)}/mo`
    : formatInrShort(params.priceOrRent);
  return [
    `✅ Published on TLC`,
    `Title: ${params.title}`,
    `Micro-Market: ${params.microMarket}`,
    `Area: ${areaLine}`,
    `${isLease ? 'Rent' : 'Price'}: ${priceLabel}`,
    `Live Link: ${params.liveUrl}`,
    `Client Share (Vault-Stripped): ${params.shareUrl}`,
  ].join('\n');
}

export function formatNeedsReviewWhatsAppReply(params: {
  draftTitle: string;
  missingFields: string[];
  discrepancyNotes: string[];
  reviewUrl: string;
}): string {
  const lines = [`📝 Saved to TLC Review Queue`, `Draft: ${params.draftTitle}`];
  if (params.missingFields.length > 0) {
    lines.push(`Missing: ${params.missingFields.join(', ')}`);
  }
  if (params.discrepancyNotes.length > 0) {
    lines.push(`Flagged: ${params.discrepancyNotes.join(' | ')}`);
  }
  lines.push(`Review Link: ${params.reviewUrl}`);
  return lines.join('\n');
}

export function formatInternalTeamConfirmationReply(params?: {
  queueId?: string;
}): string {
  const ref = params?.queueId ? ` Ref: ${params.queueId.slice(0, 8)}` : '';
  return `Logged to TLC Intake Queue (needs review).${ref}`;
}

export function formatLivePublishedWhatsAppNotification(params: {
  title: string;
  liveUrl: string;
}): string {
  const cleanTitle = stripUntrustedTags(params.title) || 'Your Commercial Property';
  const cleanUrl = String(params.liveUrl || '').trim();
  return [
    '✅ Your property is now LIVE on The Leasing Company!',
    `Title: ${cleanTitle}`,
    `Link: ${cleanUrl}`,
  ].join('\n');
}

export async function markQueueRowPublishedAndNotify(params: {
  id: string;
  title?: string | null;
  liveUrl: string;
  linkedProjectId?: string | null;
  linkedUnitId?: string | null;
  queueStore: WhatsAppIntakeQueueStore;
  mediaAdapter: Pick<WhatsAppMediaAndMessagingAdapter, 'sendWhatsAppReply'>;
  logger?: Pick<Console, 'info' | 'warn' | 'error'>;
}): Promise<{
  ok: boolean;
  notFound?: boolean;
  row?: WhatsAppIntakeQueueRow | null;
  notificationSent: boolean;
  alreadyNotified: boolean;
}> {
  const logger = params.logger ?? console;
  const existing = await params.queueStore.getById(params.id);
  if (!existing) {
    return { ok: false, notFound: true, notificationSent: false, alreadyNotified: false };
  }

  const existingPayload =
    existing.parsed_payload && typeof existing.parsed_payload === 'object'
      ? { ...existing.parsed_payload }
      : {};
  const priorSentAt =
    existing.published_notification_sent_at ||
    (typeof existingPayload.published_notification_sent_at === 'string'
      ? existingPayload.published_notification_sent_at
      : null);
  const alreadyNotified = Boolean(priorSentAt);

  const patch: Parameters<WhatsAppIntakeQueueStore['updateRow']>[1] = {
    status: 'published',
    error_reason: null,
    ...(params.linkedProjectId !== undefined ? { linked_project_id: params.linkedProjectId } : {}),
    ...(params.linkedUnitId !== undefined ? { linked_unit_id: params.linkedUnitId } : {}),
  };

  let notificationSent = false;
  let notifiedAt = priorSentAt;

  if (!alreadyNotified && existing.sender_phone) {
    const fallbackTitle = formatIntakeTitleFallback({
      projectName:
        params.title ||
        ((existingPayload.project as { name?: string | null } | undefined)?.name ?? null),
      microMarket:
        (existingPayload.project as { micro_market?: string | null } | undefined)?.micro_market ??
        null,
      rawText: existing.raw_text,
    });
    const messageBody = formatLivePublishedWhatsAppNotification({
      title: fallbackTitle,
      liveUrl: params.liveUrl,
    });

    try {
      await params.mediaAdapter.sendWhatsAppReply(existing.sender_phone, messageBody);
      notificationSent = true;
      notifiedAt = new Date().toISOString();
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown WhatsApp error';
      logger.warn(`[wa-intake] publish notify skipped/failed: ${reason.slice(0, 200)}`);
    }
  }

  if (notifiedAt) {
    patch.parsed_payload = {
      ...existingPayload,
      published_notification_sent_at: notifiedAt,
    };
  }

  const updated = await params.queueStore.updateRow(existing.id, patch);
  return {
    ok: true,
    row: updated,
    notificationSent,
    alreadyNotified,
  };
}

export function evaluateAutoPublishGate(params: {
  parsed: AiPropertyParsePayload;
  extracted: ShareIntakeExtractionResult['extracted'];
  warnings: string[];
}): {
  draftMode: 'project' | 'unit';
  checklist: PublishGateItem[];
  missingLabels: string[];
  discrepancyNotes: string[];
  canAutoPublish: boolean;
  priceOrRent: number | null;
  areaSqft: number | null;
  areaBasis: 'carpet' | 'built_up' | 'saleable' | 'unknown';
  constructionStatus: string | null;
} {
  const primaryUnit = params.parsed.units[0] ?? null;
  const draftMode: 'project' | 'unit' = primaryUnit ? 'unit' : 'project';
  const areaSqft = primaryUnit?.area_sqft ?? params.extracted.carpetAreaSqft ?? null;
  const areaBasis = primaryUnit?.area_basis ?? (params.extracted.carpetAreaSqft ? 'carpet' : 'unknown');
  const priceOrRent =
    primaryUnit?.rent_monthly ??
    primaryUnit?.asking_price ??
    params.extracted.askingRent ??
    null;
  const constructionStatus = params.extracted.possessionStatus ?? null;

  // MahaRERA is intentionally NOT required by computePublishGateChecklist.
  const checklist = computePublishGateChecklist({
    draftMode,
    projectName: params.parsed.project.name ?? params.extracted.projectName,
    microMarket: params.parsed.project.micro_market ?? params.extracted.microMarket,
    constructionStatus,
    areaSqft,
    areaBasis,
    priceOrRent,
    hasSource: true,
  });

  const discrepancyNotes: string[] = [];
  for (const u of params.parsed.units) {
    const metrics = computeUnitLiveMetrics(u);
    for (const w of metrics.discrepancyWarnings) {
      if (!discrepancyNotes.includes(w)) discrepancyNotes.push(w);
    }
  }
  for (const w of params.warnings) {
    if (/mismatch|differs from|partial\/summary|discrepancy|double/i.test(w)) {
      if (!discrepancyNotes.includes(w)) discrepancyNotes.push(w);
    }
  }

  const missingLabels = checklist.filter((i) => !i.ok).map((i) => i.label);
  const canAutoPublish =
    params.parsed.kind !== 'demand' &&
    missingLabels.length === 0 &&
    discrepancyNotes.length === 0;

  return {
    draftMode,
    checklist,
    missingLabels,
    discrepancyNotes,
    canAutoPublish,
    priceOrRent,
    areaSqft,
    areaBasis,
    constructionStatus,
  };
}

/**
 * Background worker processing a single queued WhatsApp message:
 * Download -> SHA-256 -> Storage -> Dedupe -> Parse -> Publish or Needs Review -> WA Reply.
 */
export async function processQueuedWhatsAppMessage(
  row: WhatsAppIntakeQueueRow,
  deps: WhatsAppIntakeDeps
): Promise<WhatsAppIntakeQueueRow | null> {
  const siteUrl = (deps.siteUrl || process.env.TLC_PUBLIC_SITE_URL || DEFAULT_PUBLIC_SITE_URL).replace(
    /\/+$/,
    ''
  );
  const logger = deps.logger ?? console;
  const extractFn = deps.extract ?? extractShareIntakePackage;

  if (isInternalTeamSender(row.sender_phone, deps.internalTeamPhones)) {
    let mediaSha256: string | null = row.media_sha256;
    let mediaMime: string | null = row.media_mime;
    let storagePath: string | null = row.storage_path;
    const warningNotes: string[] = [];

    if ((row.message_type === 'image' || row.message_type === 'document') && row.media_id) {
      try {
        const downloaded = await deps.mediaAdapter.downloadMedia(row.media_id);
        mediaMime = downloaded.mimeType || mediaMime;
        mediaSha256 = computeSha256Hex(downloaded.buffer);
        storagePath = await deps.mediaAdapter.uploadToStorage({
          sha256: mediaSha256,
          mimeType: mediaMime || 'application/octet-stream',
          buffer: downloaded.buffer,
          waMessageId: row.wa_message_id,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Media archival failed';
        logger.warn('[wa-intake] internal sender media archival skipped:', msg);
        warningNotes.push('Attachment could not be archived automatically.');
      }
    }

    const contactsVault = mergeSenderPhoneIntoVault([], row.sender_phone);
    const updated = await deps.queueStore.updateRow(row.id, {
      status: 'needs_review',
      media_sha256: mediaSha256,
      media_mime: mediaMime,
      storage_path: storagePath,
      missing_fields: [],
      discrepancy_notes: warningNotes,
      contacts_vault: contactsVault,
      parsed_payload: stripVaultFromPayload({
        brand: 'TLC',
        internalTeamSender: true,
        messageType: row.message_type,
      }) as Record<string, unknown>,
      error_reason: null,
    });

    if (row.sender_phone) {
      await deps.mediaAdapter
        .sendWhatsAppReply(
          row.sender_phone,
          formatInternalTeamConfirmationReply({ queueId: row.id })
        )
        .catch((e) => logger.warn('[wa-intake] internal confirmation reply failed:', e));
    }

    logger.info(
      `[wa-intake] worker internal_team status=needs_review type=${row.message_type} mediaStored=${Boolean(storagePath)}`
    );
    return updated;
  }

  await deps.queueStore.updateRow(row.id, { status: 'processing', error_reason: null });

  try {
    if (row.message_type === 'unsupported') {
      const reviewUrl = `${siteUrl}/share-intake?reviewId=${encodeURIComponent(row.id)}`;
      const updated = await deps.queueStore.updateRow(row.id, {
        status: 'needs_review',
        missing_fields: ['Supported text, image, or PDF document'],
        error_reason: 'Unsupported WhatsApp message type',
      });
      if (row.sender_phone) {
        await deps.mediaAdapter
          .sendWhatsAppReply(
            row.sender_phone,
            formatNeedsReviewWhatsAppReply({
              draftTitle: 'Unsupported WhatsApp Attachment',
              missingFields: ['Text, image flyer, or PDF brochure'],
              discrepancyNotes: [],
              reviewUrl,
            })
          )
          .catch((e) => logger.warn('[wa-intake] reply failed:', e));
      }
      return updated;
    }

    let mediaSha256: string | null = row.media_sha256;
    let mediaMime: string | null = row.media_mime;
    let storagePath: string | null = row.storage_path;
    let imagePayload: ShareIntakeExtractionInput['images'];
    let pdfPayload: ShareIntakeExtractionInput['pdf'];

    if ((row.message_type === 'image' || row.message_type === 'document') && row.media_id) {
      const downloaded = await deps.mediaAdapter.downloadMedia(row.media_id);
      mediaMime = downloaded.mimeType || mediaMime;
      mediaSha256 = computeSha256Hex(downloaded.buffer);
      storagePath = await deps.mediaAdapter.uploadToStorage({
        sha256: mediaSha256,
        mimeType: mediaMime || 'application/octet-stream',
        buffer: downloaded.buffer,
        waMessageId: row.wa_message_id,
      });

      // SHA-256 deduplication: skip re-parsing if the exact file was already processed.
      const existing = await deps.queueStore.findProcessedBySha256(mediaSha256, row.wa_message_id);
      if (existing) {
        const vault = mergeSenderPhoneIntoVault([], row.sender_phone);
        const updated = await deps.queueStore.updateRow(row.id, {
          status: existing.status,
          media_sha256: mediaSha256,
          media_mime: mediaMime,
          storage_path: storagePath,
          linked_project_id: existing.linked_project_id,
          linked_unit_id: existing.linked_unit_id,
          missing_fields: existing.missing_fields,
          discrepancy_notes: existing.discrepancy_notes,
          contacts_vault: vault,
          parsed_payload: {
            dedupedFromMessageId: existing.wa_message_id,
            dedupedFromQueueId: existing.id,
          },
        });
        if (row.sender_phone) {
          const link =
            existing.status === 'published' && existing.linked_unit_id
              ? `${siteUrl}/properties/${encodeURIComponent(existing.linked_unit_id)}`
              : `${siteUrl}/share-intake?reviewId=${encodeURIComponent(existing.id)}`;
          await deps.mediaAdapter
            .sendWhatsAppReply(
              row.sender_phone,
              `ℹ️ Duplicate file already processed (${existing.status}).\nLinked Record: ${link}`
            )
            .catch((e) => logger.warn('[wa-intake] dedupe reply failed:', e));
        }
        return updated;
      }

      const b64 = downloaded.buffer.toString('base64');
      if (row.message_type === 'document' && (mediaMime || '').toLowerCase().includes('pdf')) {
        pdfPayload = { data: b64, mimeType: 'application/pdf', fileName: `${mediaSha256}.pdf` };
      } else {
        imagePayload = [
          {
            data: b64,
            mimeType: mediaMime || 'image/jpeg',
            fileName: `${mediaSha256}.${mimeToExt(mediaMime || 'image/jpeg')}`,
          },
        ];
      }
    }

    const extraction = await extractFn({
      text: row.raw_text ?? undefined,
      pdf: pdfPayload,
      images: imagePayload,
    });

    // Enforce single TLC brand and keep sender + extracted phones strictly inside contacts_vault.
    const contactsVault = mergeSenderPhoneIntoVault(
      extraction.parsed.contacts_vault ?? [],
      row.sender_phone
    );
    const normalizedParsed: AiPropertyParsePayload = {
      ...extraction.parsed,
      brand: 'TLC',
      contacts_vault: contactsVault,
    };

    const gate = evaluateAutoPublishGate({
      parsed: normalizedParsed,
      extracted: extraction.extracted,
      warnings: extraction.warnings,
    });

    const primaryUnit = normalizedParsed.units[0] ?? null;
    const projectName = stripUntrustedTags(
      normalizedParsed.project.name || extraction.extracted.projectName
    );
    const microMarket = stripUntrustedTags(
      normalizedParsed.project.micro_market || extraction.extracted.microMarket
    );
    const title = formatIntakeTitleFallback({
      projectName,
      unitLabel: primaryUnit?.label || primaryUnit?.unit_number,
      microMarket,
      rawText: row.raw_text,
    });

    // Strip base64 and vault from evidence before persisting parsed snapshot (vault stored in its own column).
    const safeEvidence = stripVaultFromPayload({
      brand: 'TLC',
      kind: normalizedParsed.kind,
      project: normalizedParsed.project,
      units: normalizedParsed.units,
      extracted: extraction.extracted,
      warnings: extraction.warnings,
      usedAi: extraction.usedAi,
    }) as Record<string, unknown>;

    if (gate.canAutoPublish && deps.publishListing && !deps.requireTriggerKeyword) {
      const shareSlug = buildPublicShareSlug([projectName, primaryUnit?.unit_number || microMarket]);
      const publicPayload = stripVaultFromPayload<PublicAutoPublishPayload>({
        brand: 'TLC',
        source: 'WhatsApp Intake',
        draftMode: gate.draftMode,
        title,
        projectName,
        microMarket,
        mahareraNumber: normalizedParsed.project.maharera || extraction.extracted.mahareraNumber || null,
        constructionStatus: gate.constructionStatus || '',
        areaSqft: gate.areaSqft,
        areaBasis: gate.areaBasis,
        priceOrRent: gate.priceOrRent,
        transactionType: primaryUnit?.transaction_type ?? null,
        assetType: primaryUnit?.asset_type ?? null,
        floor: primaryUnit?.floor ?? null,
        unitNumber: primaryUnit?.unit_number ?? null,
        storagePath,
        mediaSha256,
        waMessageId: row.wa_message_id,
        shareSlug,
      });

      const published = await deps.publishListing(publicPayload, {
        senderPhone: row.sender_phone,
        contactsVault,
      });

      const liveUrl =
        published.liveUrl ||
        (published.unitId
          ? `${siteUrl}/properties/${encodeURIComponent(published.unitId)}`
          : `${siteUrl}/projects/${encodeURIComponent(published.slug || shareSlug)}`);
      const shareUrl =
        published.shareUrl || `${siteUrl}/share/${encodeURIComponent(published.slug || shareSlug)}`;

      const updated = await deps.queueStore.updateRow(row.id, {
        status: 'published',
        media_sha256: mediaSha256,
        media_mime: mediaMime,
        storage_path: storagePath,
        linked_project_id: published.projectId,
        linked_unit_id: published.unitId,
        missing_fields: [],
        discrepancy_notes: [],
        contacts_vault: contactsVault,
        parsed_payload: safeEvidence,
        error_reason: null,
      });

      if (row.sender_phone) {
        await deps.mediaAdapter
          .sendWhatsAppReply(
            row.sender_phone,
            formatPublishedWhatsAppReply({
              title,
              microMarket,
              areaSqft: gate.areaSqft,
              areaBasis: gate.areaBasis,
              priceOrRent: gate.priceOrRent,
              transactionType: primaryUnit?.transaction_type ?? null,
              liveUrl,
              shareUrl,
            })
          )
          .catch((e) => logger.warn('[wa-intake] publish reply failed:', e));
      }
      return updated;
    }

    // Save straight to Review Queue as `needs_review`.
    const missingFields =
      gate.missingLabels.length > 0
        ? gate.missingLabels
        : normalizedParsed.kind === 'demand'
          ? ['Demand/Mandate routing confirmation']
          : normalizedParsed.missing_fields;
    const reviewUrl = `${siteUrl}/share-intake?reviewId=${encodeURIComponent(row.id)}`;

    const updated = await deps.queueStore.updateRow(row.id, {
      status: 'needs_review',
      media_sha256: mediaSha256,
      media_mime: mediaMime,
      storage_path: storagePath,
      missing_fields: missingFields,
      discrepancy_notes: gate.discrepancyNotes,
      contacts_vault: contactsVault,
      parsed_payload: safeEvidence,
      error_reason: null,
    });

    if (row.sender_phone) {
      let isStaffSender = false;
      if (deps.requireTriggerKeyword) {
        if (deps.isAuthorizedStaffSender) {
          isStaffSender = await deps.isAuthorizedStaffSender(row.sender_phone).catch(() => false);
        } else {
          isStaffSender = isInternalTeamSender(row.sender_phone, deps.internalTeamPhones);
        }
      } else {
        isStaffSender = true;
      }

      const replyBody = isStaffSender
        ? formatNeedsReviewWhatsAppReply({
            draftTitle: title,
            missingFields,
            discrepancyNotes: gate.discrepancyNotes,
            reviewUrl,
          })
        : '✅ Received! Your property details have been sent to The Leasing Company team for review.';

      await deps.mediaAdapter
        .sendWhatsAppReply(row.sender_phone, replyBody)
        .catch((e) => logger.warn('[wa-intake] review reply failed:', e));
    }
    return updated;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected intake error';
    logger.error('[wa-intake] background worker failed:', message);
    return deps.queueStore.updateRow(row.id, {
      status: 'failed',
      error_reason: message.slice(0, 500),
    });
  }
}

/**
 * Fast, non-blocking Express router for Meta WhatsApp Cloud API webhooks.
 * Mount BEFORE global `express.json()` so `X-Hub-Signature-256` verifies exact raw bytes.
 */
export function createWhatsAppIntakeRouter(deps: WhatsAppIntakeDeps): Router {
  const router = Router();
  const logger = deps.logger ?? console;
  const senderBuffers = new Map<
    string,
    Array<{ msg: IncomingWhatsAppMessage; receivedAt: number }>
  >();

  // 1. Meta webhook verification handshake
  router.get('/api/webhooks/whatsapp-intake', (req: Request, res: Response) => {
    const verifyToken = (deps.verifyToken ?? process.env.TLC_WHATSAPP_VERIFY_TOKEN ?? '').trim();
    const mode = String(req.query['hub.mode'] ?? '');
    const token = String(req.query['hub.verify_token'] ?? '');
    const challenge = String(req.query['hub.challenge'] ?? '');

    if (!verifyToken) {
      logger.warn('[wa-intake] GET webhook status=503 reason=verify_token_unconfigured');
      res.status(503).json({ error: 'TLC_WHATSAPP_VERIFY_TOKEN is not configured.' });
      return;
    }
    if (mode === 'subscribe' && timingSafeStringEqual(token, verifyToken)) {
      logger.info('[wa-intake] GET webhook status=200 result=verified');
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    logger.warn(
      `[wa-intake] GET webhook status=403 reason=${mode === 'subscribe' ? 'verify_token_mismatch' : 'invalid_mode'}`
    );
    res.status(403).send('Forbidden');
  });

  // 2. Fast webhook receiver — verifies signature, enqueues idempotently, returns 200 immediately
  router.post(
    '/api/webhooks/whatsapp-intake',
    express.raw({ type: 'application/json', limit: '5mb' }),
    async (req: Request, res: Response) => {
      const appSecret = (deps.appSecret ?? process.env.TLC_WHATSAPP_APP_SECRET ?? '').trim();
      if (!appSecret) {
        logger.warn('[wa-intake] POST webhook status=503 reason=app_secret_unconfigured');
        res.status(503).json({ error: 'TLC_WHATSAPP_APP_SECRET is not configured.' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

      const signature = req.header('X-Hub-Signature-256') || req.header('x-hub-signature-256');
      const sigCheck = diagnoseWhatsAppWebhookSignature(rawBody, signature, appSecret);
      if (!sigCheck.valid) {
        logger.warn(
          `[wa-intake] POST webhook status=401 reason=${sigCheck.reason} bodyBytes=${rawBody.length}`
        );
        res.status(401).json({ error: 'Invalid X-Hub-Signature-256 signature.' });
        return;
      }

      let payload: unknown;
      try {
        payload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        logger.warn(
          `[wa-intake] POST webhook status=400 reason=malformed_json bodyBytes=${rawBody.length}`
        );
        res.status(400).json({ error: 'Malformed JSON webhook body.' });
        return;
      }

      const incoming = extractIncomingWhatsAppMessages(payload);
      waTelemetry.lastWebhookReceivedAt = new Date().toISOString();
      waTelemetry.lastWebhookEventTypes = Array.from(
        new Set(incoming.map((m) => m.message_type))
      );
      if (incoming[0]?.sender_phone) {
        waTelemetry.lastInboundSenderMasked = maskPhoneLast4(incoming[0].sender_phone);
      }
      let queued = 0;
      let ignored = 0;
      let buffered = 0;
      const toProcess: WhatsAppIntakeQueueRow[] = [];
      const requireTrigger = Boolean(deps.requireTriggerKeyword);
      const bufferTtlMs = deps.triggerBufferTtlMs ?? WA_BUFFER_TTL_MS;
      const nowFn = deps.nowMs ?? (() => Date.now());
      const now = nowFn();

      try {
        for (const msg of incoming) {
          if (deps.chatbotEngine) {
            const botRes = await deps.chatbotEngine.tryHandleMessage(msg);
            if (botRes.handled) {
              if (botRes.reason === 'duplicate_message_id') {
                ignored += 1;
              } else {
                queued += 1;
              }
              continue;
            }
          }

          if (!requireTrigger) {
            const result = await deps.queueStore.enqueueIfAbsent(msg);
            if (result.inserted) {
              queued += 1;
              toProcess.push(result.row);
            } else {
              ignored += 1;
            }
            continue;
          }

          const senderKey = normalizePhoneDigits(msg.sender_phone) || msg.wa_message_id;
          const existingBuffer = (senderBuffers.get(senderKey) ?? []).filter(
            (item) => now - item.receivedAt <= bufferTtlMs
          );
          const hasTrigger = WA_TRIGGER_REGEX.test(msg.raw_text ?? '');

          if (!hasTrigger) {
            existingBuffer.push({ msg, receivedAt: now });
            senderBuffers.set(senderKey, existingBuffer);
            buffered += 1;
            continue;
          }

          // Trigger received: bundle all buffered items + triggering message into one queue draft.
          const bundleItems = [...existingBuffer.map((b) => b.msg), msg];
          senderBuffers.delete(senderKey);

          const combinedText = bundleItems
            .map((item) => stripTriggerKeyword(item.raw_text))
            .filter(Boolean)
            .join('\n')
            .trim();
          const primaryMedia = bundleItems.find(
            (item) => (item.message_type === 'document' || item.message_type === 'image') && item.media_id
          );

          if (!combinedText && !primaryMedia) {
            ignored += 1;
            if (msg.sender_phone) {
              setImmediate(() => {
                void deps.mediaAdapter
                  .sendWhatsAppReply(
                    msg.sender_phone!,
                    'No property details found in the last 90 seconds. Please forward the listing text/photos first, then send tlc27.'
                  )
                  .catch((err) => logger.warn('[wa-intake] empty trigger reply failed:', err));
              });
            }
            continue;
          }

          const bundledMsg: IncomingWhatsAppMessage = {
            wa_message_id: msg.wa_message_id,
            sender_phone: msg.sender_phone,
            message_type: primaryMedia ? primaryMedia.message_type : 'text',
            raw_text: combinedText || null,
            media_id: primaryMedia?.media_id ?? null,
            media_mime: primaryMedia?.media_mime ?? null,
          };

          const result = await deps.queueStore.enqueueIfAbsent(bundledMsg);
          if (result.inserted) {
            queued += 1;
            toProcess.push(result.row);
          } else {
            ignored += 1;
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Queue insert failed';
        logger.error(
          `[wa-intake] POST webhook status=500 reason=enqueue_error messageCount=${incoming.length} error=${message.slice(0, 200)}`
        );
        res.status(500).json({ error: 'Failed to enqueue webhook message.' });
        return;
      }

      logger.info(
        `[wa-intake] POST webhook status=200 messageCount=${incoming.length} queued=${queued} buffered=${buffered} ignored=${ignored} bodyBytes=${rawBody.length}`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(200).json({ ok: true, queued, buffered, ignored });

      // Non-blocking background processing after HTTP 200 is sent.
      for (const row of toProcess) {
        setImmediate(() => {
          void processQueuedWhatsAppMessage(row, deps).catch((err) => {
            logger.error('[wa-intake] uncaught background error:', err);
          });
        });
      }
    }
  );

  return router;
}
