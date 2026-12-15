/**
 * Segment 12 isolated v1 update-contract prototype. NOT a runtime endpoint,
 * authorizer, durable repository or offline queue. Never import into browser code.
 * DEV1 must provide verified principal, entity/field authorization, and a
 * transactional receipt/version lookup before integrating this decision helper.
 */
import { createHash } from 'node:crypto';

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_BYTES = 16_384;
type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
export type Operation = Readonly<{
  protocolVersion: 1;
  operationId: string;
  entityKind: 'property' | 'requirement';
  action: 'update';
  entityId: string;
  expectedVersion: number;
  payload: Readonly<Record<string, Json>>;
}>;
export type Prepared = Readonly<{ operation: Operation; fingerprint: string; canonical: string }>;
export type Scope = Readonly<{ accountId: string; active: boolean; writable: boolean }>;
export type Receipt = Readonly<{
  protocolVersion: 1; accountId: string; operationId: string; entityKind: Operation['entityKind'];
  entityId: string; fingerprint: string; resultingVersion: number; status: 'committed';
}>;
export type Decision =
  | { kind: 'proceed'; key: string; fingerprint: string }
  | { kind: 'replay'; receipt: Receipt }
  | { kind: 'denied' | 'invalid' | 'operation-conflict' | 'version-conflict' | 'receipt-invalid' };

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function exact(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(value, k));
}
function canonicalJson(value: unknown, depth = 0): string {
  if (depth > 12) throw Error('invalid depth');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  // Deliberately narrow portable fixture profile: numbers must be safe integers.
  // Decimal representation and per-entity fields require cross-platform approval.
  if (typeof value === 'number' && Number.isSafeInteger(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(item => canonicalJson(item, depth + 1)).join(',') + ']';
  if (!object(value)) throw Error('invalid JSON');
  return '{' + Object.keys(value).sort().map(key => {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('unsafe key');
    return JSON.stringify(key) + ':' + canonicalJson(value[key], depth + 1);
  }).join(',') + '}';
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function validVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value < Number.MAX_SAFE_INTEGER;
}
function validId(value: unknown): value is string { return typeof value === 'string' && ID.test(value); }


// Strict wire profile: bounded UTF-8 JSON, unique decoded member names,
// Unicode scalar strings, integer literals only (no -0, decimals or exponents).
// Scan BEFORE JSON.parse so duplicate keys and rounded numbers cannot disappear.
export function parseStrictSyncJson(raw: string): unknown {
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > MAX_BYTES) throw Error('invalid size');
  let i = 0;
  const ws = () => { while (i < raw.length && /[ \t\r\n]/.test(raw[i])) i++; };
  const fail = (): never => { throw Error('invalid sync JSON'); };
  function string(): string {
    if (raw[i++] !== '"') fail();
    const start = i - 1;
    while (i < raw.length) {
      const ch = raw[i++];
      if (ch === '\\') { if (i >= raw.length) fail(); i++; continue; }
      if (ch === '"') {
        const decoded: string = JSON.parse(raw.slice(start, i));
        for (const scalar of decoded) {
          const cp = scalar.codePointAt(0)!;
          if (cp >= 0xd800 && cp <= 0xdfff) fail();
        }
        return decoded;
      }
    }
    return fail();
  }
  function value(depth: number): void {
    if (depth > 12) fail();
    ws();
    if (raw[i] === '"') { string(); return; }
    if (raw[i] === '{') {
      i++; ws();
      const seen = new Set<string>();
      if (raw[i] === '}') { i++; return; }
      while (true) {
        ws(); const key = string();
        if (seen.has(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) fail();
        seen.add(key);
        ws(); if (raw[i++] !== ':') fail();
        value(depth + 1); ws();
        const sep = raw[i++];
        if (sep === '}') return;
        if (sep !== ',') fail();
      }
    }
    if (raw[i] === '[') {
      i++; ws(); if (raw[i] === ']') { i++; return; }
      while (true) {
        value(depth + 1); ws();
        const sep = raw[i++];
        if (sep === ']') return;
        if (sep !== ',') fail();
      }
    }
    for (const literal of ['true', 'false', 'null']) {
      if (raw.startsWith(literal, i)) { i += literal.length; return; }
    }
    const number = /^-?(?:0|[1-9][0-9]*)/.exec(raw.slice(i))?.[0];
    if (!number || number === '-0' || !Number.isSafeInteger(Number(number))) return fail();
    i += number.length;
  }
  value(0); ws();
  if (i !== raw.length) fail();
  return JSON.parse(raw);
}

export function prepareOperation(rawJson: string): Prepared | null {
  try {
    if (typeof rawJson !== 'string' || Buffer.byteLength(rawJson, 'utf8') > MAX_BYTES) return null;
    const value: unknown = parseStrictSyncJson(rawJson);
    if (!object(value) || !exact(value, ['protocolVersion','operationId','entityKind','action','entityId','expectedVersion','payload'])) return null;
    if (value.protocolVersion !== 1 || typeof value.operationId !== 'string' || !UUID.test(value.operationId) ||
        (value.entityKind !== 'property' && value.entityKind !== 'requirement') || value.action !== 'update' ||
        !validId(value.entityId) || !validVersion(value.expectedVersion) ||
        !object(value.payload) || Object.keys(value.payload).length === 0) return null;
    const canonical = canonicalJson(value);
    const operation = freeze(JSON.parse(canonical) as Operation);
    return freeze({ operation, canonical, fingerprint: createHash('sha256').update(canonical, 'utf8').digest('hex') });
  } catch { return null; }
}
function validScope(scope: Scope): boolean {
  return !!scope && validId(scope.accountId) && scope.active === true && scope.writable === true;
}
// Tuple encoding avoids delimiter collisions. Caller must supply server-authenticated scope.
export function operationKey(scope: Scope, operationId: string): string | null {
  return validScope(scope) && UUID.test(operationId) ? JSON.stringify([scope.accountId, operationId]) : null;
}

// Receipt must be from trusted committed storage or the authenticated API;
// matching fields alone are not cryptographic proof that a write occurred.
export function validateAcknowledgement(scope: Scope, prepared: Prepared, raw: unknown): raw is Receipt {
  const op = prepared.operation;
  return validScope(scope) && object(raw) &&
    exact(raw, ['protocolVersion','accountId','operationId','entityKind','entityId','fingerprint','resultingVersion','status']) &&
    raw.protocolVersion === 1 && raw.accountId === scope.accountId && raw.operationId === op.operationId &&
    raw.entityKind === op.entityKind && raw.entityId === op.entityId && raw.fingerprint === prepared.fingerprint &&
    raw.resultingVersion === op.expectedVersion + 1 && raw.status === 'committed';
}

/**
 * Pure preflight only. The caller supplies current authorization (including
 * field/ownership/commercial eligibility) and the receipt for the scoped key,
 * not client-supplied data. A proceed result is NOT a committed acknowledgement.
 * Run the eventual decision and mutation inside a real transaction with a unique
 * scoped receipt key and CAS, otherwise two concurrent callers can both proceed.
 */
export function evaluateOperation(
  scope: Scope,
  rawJson: string,
  authorize: (scope: Scope, op: Operation) => boolean,
  currentVersion: number | null,
  storedReceipt: unknown
): Decision {
  if (!validScope(scope)) return { kind: 'denied' };
  const prepared = prepareOperation(rawJson);
  if (!prepared) return { kind: 'invalid' };
  const op = prepared.operation;
  try { if (authorize(scope, op) !== true) return { kind: 'denied' }; }
  catch { return { kind: 'denied' }; }
  const key = operationKey(scope, op.operationId)!;
  if (storedReceipt !== null && storedReceipt !== undefined) {
    // Do not disclose any receipt from a different account/operation.
    if (!object(storedReceipt) || storedReceipt.accountId !== scope.accountId ||
        storedReceipt.operationId !== op.operationId) return { kind: 'receipt-invalid' };
    if (storedReceipt.fingerprint !== prepared.fingerprint) return { kind: 'operation-conflict' };
    if (!validateAcknowledgement(scope, prepared, storedReceipt)) return { kind: 'receipt-invalid' };
    return { kind: 'replay', receipt: freeze({ ...storedReceipt }) };
  }
  if (!validVersion(currentVersion) || currentVersion !== op.expectedVersion) return { kind: 'version-conflict' };
  return { kind: 'proceed', key, fingerprint: prepared.fingerprint };
}


export type WireOutcome = 'acknowledged' | 'retry-same-operation' | 'reauthenticate' | 'denied' | 'invalid' | 'review';
// A caller must have verified HTTPS origin and current account/session before
// using this helper. No automatic requests or queue mutations are performed.
export function classifySyncResponse(
  scope: Scope, prepared: Prepared, response: { status: number; contentType: string; body: string; redirected?: boolean } | null
): WireOutcome {
  if (!validScope(scope)) return 'denied';
  if (response === null) return 'retry-same-operation'; // ambiguous transport loss
  if (response.redirected || !Number.isInteger(response.status)) return 'review';
  const status = response.status;
  if (status === 401) return 'reauthenticate';
  if (status === 403) return 'denied';
  if (status === 400 || status === 422) return 'invalid';
  if (status === 408 || status === 429 || (status >= 500 && status <= 599)) return 'retry-same-operation';
  if (status !== 200 || !/^application\/json(?:\s*;|$)/i.test(response.contentType)) return 'review';
  try {
    return validateAcknowledgement(scope, prepared, parseStrictSyncJson(response.body)) ? 'acknowledged' : 'review';
  } catch { return 'review'; }
}

// Byte-level boundary for a future transport adapter. Reject replacement decoding,
// BOM, and oversize bytes before the existing string validator. No HTTP wiring.
export function decodeSyncUtf8(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_BYTES) throw Error('invalid size');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) throw Error('BOM not allowed');
  return text;
}
export function prepareWireOperation(bytes: Uint8Array): Prepared | null {
  try { return prepareOperation(decodeSyncUtf8(bytes)); }
  catch { return null; }
}
export function classifySyncWireResponse(
  scope: Scope, prepared: Prepared,
  response: { status: number; contentType: string; body: Uint8Array; redirected?: boolean } | null
): WireOutcome {
  if (!response) return classifySyncResponse(scope, prepared, null);
  // Error statuses classify without inspecting body. Only a successful receipt
  // requires strict UTF-8 and JSON; no text replacement can acknowledge a write.
  if (response.status !== 200 || response.redirected) return classifySyncResponse(scope, prepared, { ...response, body: '' });
  try { return classifySyncResponse(scope, prepared, { ...response, body: decodeSyncUtf8(response.body) }); }
  catch { return validScope(scope) ? 'review' : 'denied'; }
}
