import { parseShortUrl } from './tlcShortsIdentity.mjs';

// TLC-SHORTS-001 P1 cycle 02: internal transaction contract, not an HTTP handler or live adapter.
export function createDurableShortsCommitter(adapter, planMutation) {
  // Internal server contract: trusted policy callback only, never an HTTP request plan.
  // Adapter must use a single serializable transaction, with rollback on ANY error
  // and return only after durable commit. No retry of external side effects.
  const fail=code=>{const e=new Error(code);e.code=code;throw e};
  const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x);
  const validVersion=x=>Number.isSafeInteger(x)&&x>0;
  const clone=x=>JSON.parse(JSON.stringify(x));
  const actions=new Set(['submit','replace-associations','approve','reject','publish','withdraw']);
  const types=new Set(['property','project','broker','developer']);
  if(typeof adapter?.transaction!=='function'||typeof planMutation!=='function')fail('invalid-adapter');
  async function commit(actorId,command) {
    if(!validId(actorId)||!command||typeof command!=='object'||!actions.has(command.action))fail('invalid-command');
    const action=command.action, isNew=action==='submit';
    if(isNew?(!validId(command.id)||command.expectedVersion!==null):(!validId(command.id)||!validVersion(command.expectedVersion)))fail('invalid-command');
    // Copy before await to avoid a mutable caller changing the command.
    const input=clone(command);
    return adapter.transaction(async tx=>{
      const prior=await tx.readVideo(input.id);
      if(isNew?prior!==null:(!prior||prior.version!==input.expectedVersion))fail(isNew?'duplicate-id':'stale-version');
      const evidenceReads=new Map();
      // Adapter must lock/validate these evidence revisions through commit.
      // Read API is deliberately narrow; planner has no write methods.
      const readEvidence=async(kind,key)=>{
        if(!['principal','entity','rights'].includes(kind)||typeof key!=='string'||key.length<1||key.length>512)fail('invalid-evidence-key');
        const evidence=await tx.readEvidence(kind,key);
        if(!evidence||!validVersion(evidence.version))fail('missing-evidence');
        const ref=JSON.stringify([kind,key]);
        const previous=evidenceReads.get(ref);
        if(previous&&previous.version!==evidence.version)fail('stale-evidence');
        evidenceReads.set(ref,{kind,key,version:evidence.version});
        return clone(evidence);
      };
      const actor=await readEvidence('principal',actorId);
      if(actor.id!==actorId||actor.tokenVerified!==true||actor.status!=='Active')fail('forbidden');
      const record=await planMutation({actorId,command:clone(input),previous:prior?clone(prior):null,readEvidence});
      if(!record||record.id!==input.id||record.version!==(isNew?1:input.expectedVersion+1)||!validVersion(record.version))fail('invalid-plan');
      const identity=parseShortUrl(record.canonicalUrl);
      if(identity.status!=='recognized'||identity.identityKey!==record.identityKey||identity.provider!==record.provider||identity.contentId!==record.contentId||identity.canonicalUrl!==record.canonicalUrl)fail('invalid-identity');
      if(isNew?(record.submitterId!==actorId||record.reviewStatus!=='Pending Review'||record.publicationStatus!=='Unpublished'||record.rightsEvidence!==null):
        (record.identityKey!==prior.identityKey||record.submitterId!==prior.submitterId||record.canonicalUrl!==prior.canonicalUrl))fail('invalid-plan');
      // The planner is responsible for full business authorization and transitions;
      // the storage boundary additionally refuses unapproved or self-reviewed publication.
      const admin=['Admin','Super Administrator'].includes(actor.role)&&['Commercial','All Businesses'].includes(actor.division);
      if(isNew||action==='replace-associations'){
        if(!admin&&(!['Property Owner','Broker','Developer'].includes(actor.role)||!['Commercial','External Portal'].includes(actor.division)))fail('forbidden');
        if(!isNew&&(prior.submitterId!==actorId||prior.publicationStatus!=='Unpublished'||!['Pending Review','Rejected'].includes(prior.reviewStatus)||record.reviewStatus!=='Pending Review'||record.publicationStatus!=='Unpublished'||record.rightsEvidence!==null))fail('invalid-transition');
      }else{
        if(!admin)fail('forbidden');
        if(action!=='withdraw'&&record.submitterId===actorId)fail('self-review-forbidden');
        const expected={approve:['Pending Review','Unpublished','Approved','Unpublished'],reject:['Pending Review','Unpublished','Rejected','Unpublished'],publish:['Approved','Unpublished','Approved','Published'],withdraw:[prior.reviewStatus,'Published',prior.reviewStatus,'Withdrawn']}[action];
        if(prior.reviewStatus!==expected[0]||prior.publicationStatus!==expected[1]||record.reviewStatus!==expected[2]||record.publicationStatus!==expected[3])fail('invalid-transition');
        if(JSON.stringify(record.associations)!==JSON.stringify(prior.associations))fail('invalid-plan');
      }
      if(!Array.isArray(record.associations)||record.associations.length<1||record.associations.length>25)fail('invalid-associations');
      const seen=new Set();
      // Re-read trusted evidence for every newly submitted or approved association.
      // Withdraw/reject can proceed even when evidence is revoked.
      if(!['withdraw','reject'].includes(action)){
        const submitter=await readEvidence('principal',record.submitterId);
        if(submitter.id!==record.submitterId||submitter.tokenVerified!==true||submitter.status!=='Active')fail('forbidden');
        for(const a of record.associations){
          if(!a||!types.has(a.type)||!validId(a.id)||!validVersion(a.evidenceVersion))fail('invalid-association');
          const key=JSON.stringify([a.type,a.id,record.submitterId]);
          if(seen.has(key))fail('duplicate-association');seen.add(key);
          const e=await readEvidence('entity',key);
          if(e.type!==a.type||e.id!==a.id||e.actorId!==record.submitterId||e.portfolio!=='Commercial'||e.canonical!==true||e.canAssociate!==true||e.version!==a.evidenceVersion)fail('stale-association');
          if(['approve','publish'].includes(action)&&e.publicEligible!==true)fail('association-ineligible');
        }
      }
      if(['approve','publish'].includes(action)){
        const e=await readEvidence('rights',record.identityKey), rr=record.rightsEvidence;
        if(!rr||e.identityKey!==record.identityKey||!validId(e.evidenceId)||rr.evidenceId!==e.evidenceId||rr.version!==e.version||rr.basis!==e.basis||
          !['TLC Field Team Verified','Owner Authorized','Developer Official Asset','Broker Submitted (Restricted)'].includes(e.basis)||e.permissionVerified!==true||e.sourceAvailable!==true||e.shortFormatVerified!==true)fail('stale-rights');
        if(action==='approve'&&record.reviewerId!==actorId)fail('invalid-plan');
        if(action==='publish'&&(JSON.stringify(rr)!==JSON.stringify(prior.rightsEvidence)||record.reviewerId!==prior.reviewerId))fail('stale-rights');
      }
      if(action==='reject'&&(record.rightsEvidence!==null||record.reviewerId!==actorId))fail('invalid-plan');
      if(action==='withdraw'&&(JSON.stringify(record.rightsEvidence)!==JSON.stringify(prior.rightsEvidence)||record.reviewerId!==prior.reviewerId))fail('invalid-plan');
      // Storage adapter must enforce UNIQUE(provider, content_id) independently
      // of any preflight lookup and preserve the reservation after withdrawal.
      if(isNew){if(await tx.insertUnique(clone(record))!==true)fail('duplicate-video')}
      else if(await tx.compareAndSet(input.id,input.expectedVersion,clone(record))!==true)fail('stale-version');
      // Audit insert must be atomic with video+association persistence. No external calls.
      const event={videoId:record.id,version:record.version,actorId,action};
      if(await tx.appendAudit(event)!==true)fail('audit-write-failed');
      if(await tx.assertEvidenceVersions([...evidenceReads.values()])!==true)fail('stale-evidence');
      return clone(record);
    });
  }
  return Object.freeze({commit});
}
