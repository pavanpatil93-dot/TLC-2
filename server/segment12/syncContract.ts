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

export function prepareOperation(rawJson: string): Prepared | null {
  try {
    if (typeof rawJson !== 'string' || Buffer.byteLength(rawJson, 'utf8') > MAX_BYTES) return null;
    const value: unknown = JSON.parse(rawJson);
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
