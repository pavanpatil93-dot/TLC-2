import { parseShortUrl } from './tlcShortsIdentity.mjs';

// TLC-SHORTS-001 P1 reference repository. In-memory, synchronous, no live adapter.
// No public projection or HTTP authentication is implemented here.
export function createShortsRepository({ resolvePrincipal, resolveEntity, resolveRights, beforeCommit = () => {} }) {
  // Reference adapter only. All resolvers must be trusted synchronous server-side adapters,
  // never request payloads. actorId is supplied by verified session middleware.
  const roles = new Set(['Property Owner','Broker','Developer','Admin','Super Administrator']);
  const admins = new Set(['Admin','Super Administrator']);
  const types = new Set(['property','project','broker','developer']);
  const validId = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x);
  const validVersion = x => Number.isSafeInteger(x) && x > 0;
  const fail = code => { const e = new Error(code); e.code = code; throw e; };
  const copy = x => JSON.parse(JSON.stringify(x));
  const fields = (x, allowed) => {
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some(k => !allowed.includes(k))) fail('invalid-payload');
  };
  const principal = (id, admin = false) => {
    if (!validId(id)) fail('forbidden');
    const p = resolvePrincipal(id);
    if (!p || p.id !== id || p.tokenVerified !== true || p.status !== 'Active' || !roles.has(p.role)) fail('forbidden');
    if (admins.has(p.role)) {
      if (!['Commercial','All Businesses'].includes(p.division)) fail('forbidden');
    } else if (p.division !== 'External Portal' && p.division !== 'Commercial') fail('forbidden');
    if (admin && !admins.has(p.role)) fail('forbidden');
    return p;
  };
  let state = { records: new Map(), identities: new Map(), audit: [], nextId: 1 };
  let busy = false;
  const transaction = (actor, action, mutate) => {
    if (busy) fail('transaction-busy');
    busy = true;
    try {
      const draft = { records: new Map([...state.records].map(([k,v])=>[k,copy(v)])), identities: new Map(state.identities), audit: state.audit.map(copy), nextId: state.nextId };
      const record = mutate(draft);
      draft.audit.push({ videoId: record.id, actorId: actor.id, action, version: record.version });
      beforeCommit(action);
      state = draft;
      return copy(record);
    } finally { busy = false; }
  };
  const associations = (items, submitter, requireEligible = false) => {
    if (!Array.isArray(items) || items.length < 1 || items.length > 25) fail('invalid-associations');
    const seen = new Set();
    return items.map(item => {
      fields(item,['type','id']);
      if (!types.has(item.type) || !validId(item.id)) fail('invalid-association');
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) fail('duplicate-association');
      seen.add(key);
      const evidence = resolveEntity(item.type,item.id,submitter.id);
      if (!evidence || evidence.type !== item.type || evidence.id !== item.id || evidence.portfolio !== 'Commercial' ||
        evidence.canonical !== true || evidence.actorId !== submitter.id || evidence.canAssociate !== true ||
        !validVersion(evidence.version)) fail('association-forbidden');
      if (requireEligible && evidence.publicEligible !== true) fail('association-ineligible');
      return { type:item.type, id:item.id, evidenceVersion:evidence.version };
    });
  };
  const load = (draft,id,version) => {
    if (!validId(id) || !validVersion(version)) fail('invalid-version');
    const record = draft.records.get(id);
    if (!record) fail('not-found');
    return record;
  };
  const checkVersion = (record,version) => { if (record.version !== version) fail('stale-version'); };
  const rights = record => {
    const e = resolveRights(record.identityKey);
    if (!e || e.identityKey !== record.identityKey || !validVersion(e.version) || !validId(e.evidenceId) ||
      e.permissionVerified !== true || e.sourceAvailable !== true || e.shortFormatVerified !== true ||
      !['TLC Field Team Verified','Owner Authorized','Developer Official Asset','Broker Submitted (Restricted)'].includes(e.basis)) fail('rights-unverified');
    return { evidenceId:e.evidenceId, version:e.version, basis:e.basis };
  };
  const recheck = record => {
    const submitter = principal(record.submitterId);
    const fresh = associations(record.associations.map(({type,id})=>({type,id})),submitter,true);
    if (fresh.some((x,i)=>x.evidenceVersion !== record.associations[i].evidenceVersion)) fail('stale-association');
    return rights(record);
  };
  const submit = (actorId,input) => {
    const actor = principal(actorId);
    fields(input,['url','associations']);
    const identity = parseShortUrl(input.url);
    if (identity.status !== 'recognized') fail('identity-unresolved-or-invalid');
    return transaction(actor,'submit',draft=>{
      if (draft.identities.has(identity.identityKey)) fail('duplicate-video');
      const links = associations(input.associations,actor);
      const record = { id:`short-${draft.nextId++}`, version:1, identityKey:identity.identityKey,
        provider:identity.provider, contentId:identity.contentId, canonicalUrl:identity.canonicalUrl,
        submitterId:actor.id, associations:links, reviewStatus:'Pending Review', publicationStatus:'Unpublished',
        rightsEvidence:null, reviewerId:null };
      draft.records.set(record.id,record); draft.identities.set(record.identityKey,record.id);
      return record;
    });
  };
  const replaceAssociations = (actorId,id,version,items) => {
    const actor = principal(actorId);
    return transaction(actor,'replace-associations',draft=>{
      const r = load(draft,id,version);
      if (r.submitterId !== actor.id) fail('not-found');
      checkVersion(r,version);
      if (r.publicationStatus !== 'Unpublished' || !['Pending Review','Rejected'].includes(r.reviewStatus)) fail('invalid-transition');
      r.associations=associations(items,actor);r.reviewStatus='Pending Review';r.rightsEvidence=null;r.reviewerId=null;r.version++;
      return r;
    });
  };
  const moderate = (actorId,id,version,action) => {
    const actor = principal(actorId,true);
    if (!['approve','reject','publish','withdraw'].includes(action)) fail('invalid-action');
    return transaction(actor,action,draft=>{
      const r=load(draft,id,version);checkVersion(r,version);
      if (['approve','publish','reject'].includes(action) && r.submitterId===actor.id) fail('self-review-forbidden');
      if (action==='approve') {
        if (r.reviewStatus!=='Pending Review'||r.publicationStatus!=='Unpublished') fail('invalid-transition');
        r.rightsEvidence=recheck(r);r.reviewerId=actor.id;r.reviewStatus='Approved';
      } else if (action==='reject') {
        if (r.reviewStatus!=='Pending Review'||r.publicationStatus!=='Unpublished') fail('invalid-transition');
        r.reviewStatus='Rejected';r.reviewerId=actor.id;r.rightsEvidence=null;
      } else if (action==='publish') {
        if (r.reviewStatus!=='Approved'||r.publicationStatus!=='Unpublished'||!r.rightsEvidence) fail('invalid-transition');
        const current=recheck(r);
        if (current.evidenceId!==r.rightsEvidence.evidenceId || current.version!==r.rightsEvidence.version || current.basis!==r.rightsEvidence.basis) fail('stale-rights');
        r.publicationStatus='Published';
      } else {
        if (r.publicationStatus!=='Published') fail('invalid-transition');
        r.publicationStatus='Withdrawn';
      }
      r.version++;return r;
    });
  };
  const get = (actorId,id) => {
    const actor=principal(actorId);const r=state.records.get(id);
    if (!r || (!admins.has(actor.role)&&r.submitterId!==actor.id)) fail('not-found');
    return copy(r);
  };
  const audit = actorId => {principal(actorId,true);return state.audit.map(copy);};
  return Object.freeze({submit,replaceAssociations,moderate,get,audit});
}
