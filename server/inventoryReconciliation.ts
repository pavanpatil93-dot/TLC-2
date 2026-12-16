/** Read-only inventory identity proposal. Never writes or authorizes a merge.
 * Caller must supply complete, current snapshots of the authorized commercial tabs
 * and staging inventory. Row position alone is not a durable identity.
 */
export interface InventoryIdentity {
  code: string;
  sourceRef?: string;
  id?: string;
  projectId?: string;
  projectName?: string;
  location?: string;
  tower?: string;
  unit?: string;
  tab?: string;
}
export type ReconciliationDecision = 'exact-match' | 'unmatched-review' | 'unit-review' | 'source-duplicate' | 'identity-conflict' | 'invalid-source';
const AUTHORIZED_SHEET = '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const norm = (s?: string) => (s ?? '').trim().toLowerCase();
const words = (s?: string) => norm(s).replace(/[^a-z0-9]+/g,' ').trim();
const sourcePattern = /^Commercial (Lease|Resale) Inventory!R(?:[2-9]|[1-9][0-9]+)$/;
function unitKey(r: InventoryIdentity): string {
  const project = words(r.projectName), location = words(r.location), unit = words(r.unit), tab = norm(r.tab);
  return project && location && unit && tab ? [project,location,unit,tab].join('|') : '';
}
function conflicts(a:InventoryIdentity,b:InventoryIdentity): boolean {
  return Boolean((norm(a.projectId) && norm(b.projectId) && norm(a.projectId)!==norm(b.projectId))
    || (words(a.tower) && words(b.tower) && words(a.tower)!==words(b.tower))
    || (words(a.projectName) && words(b.projectName) && words(a.projectName)!==words(b.projectName))
    || (words(a.location) && words(b.location) && words(a.location)!==words(b.location))
    || (words(a.unit) && words(b.unit) && words(a.unit)!==words(b.unit))
    || (norm(a.tab) && norm(b.tab) && norm(a.tab)!==norm(b.tab)));
}
export function proposeInventoryReconciliation(sheetId:string, source:readonly InventoryIdentity[], staging:readonly InventoryIdentity[]) {
  if (sheetId !== AUTHORIZED_SHEET) throw new Error('Unauthorized source sheet');
  return source.map(row => {
    const code = norm(row.code), ref = row.sourceRef?.trim() ?? '', unit = unitKey(row);
    const result = (decision:ReconciliationDecision) => ({sourceRef:ref,decision});
    if (!code || !sourcePattern.test(ref)) return result('invalid-source');
    if (source.filter(s=>norm(s.code)===code).length!==1 ||
        source.filter(s=>s.sourceRef?.trim()===ref).length!==1)
      return result('source-duplicate');
    const byCode=staging.filter(s=>norm(s.code)===code);
    const byRef=staging.filter(s=>s.sourceRef?.trim()===ref);
    const byUnit=unit?staging.filter(s=>unitKey(s)===unit):[];
    // An exact code alone does not permit changing provenance; a reused row
    // reference, multiple candidates, or conflicting attributes blocks matching.
    if (byCode.length || byRef.length) {
      if (byCode.length!==1 || byRef.length!==1 || !byCode[0].id ||
          byCode[0]!==byRef[0] || conflicts(row,byCode[0]) ||
          byUnit.some(s=>s!==byCode[0]) ||
          (unit && source.some(s=>s!==row && unitKey(s)===unit)))
        return result('identity-conflict');
      return result('exact-match');
    }
    if (unit && (byUnit.length || source.some(s=>s!==row && unitKey(s)===unit)))
      return result('unit-review');
    return result('unmatched-review');
  });
}
