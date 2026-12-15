import type { CrmFoundationRepository, CrmFoundationTransaction, CrmClientRecord,
  CrmRequirementRecord, CrmFoundationActivity, CrmOperationRecord, CrmSourceEvidence } from '../../server/crmFoundationRepository';

type State = {
  clients: Map<string,CrmClientRecord>; requirements: Map<string,CrmRequirementRecord>;
  activities: CrmFoundationActivity[]; operations: Map<string,CrmOperationRecord>;
};
/** Synthetic test fixture only. No database or production durability. */
export class CrmFoundationMemory implements CrmFoundationRepository {
  private state: State = {clients:new Map(),requirements:new Map(),activities:[],operations:new Map()};
  private tail: Promise<void> = Promise.resolve();
  readonly sources = new Map<string,CrmSourceEvidence>();
  readonly assignees = new Set<string>();
  readonly actors = new Map<string,{role:string;division:string;active:boolean}>([['admin-1',{role:'Admin',division:'Commercial',active:true}],['admin-2',{role:'Admin',division:'Commercial',active:true}]]);
  calls = 0;
  failAt: 'activity' | 'receipt' | null = null;
  snapshot(): State { return structuredClone(this.state); }
  async transaction<T>(work: (tx: CrmFoundationTransaction)=>Promise<T>): Promise<T> {
    this.calls++;
    const previous = this.tail;
    let release!: ()=>void;
    this.tail = new Promise<void>(resolve=>{release=resolve;});
    await previous;
    try {
      const s = structuredClone(this.state);
      const evidence = structuredClone(this.sources), assignees = new Set(this.assignees), actors=structuredClone(this.actors);
      const opKey = (actor:string,operation:string)=>JSON.stringify([actor,operation]);
      const tx: CrmFoundationTransaction = {
        async revalidateActor(p) {const a=actors.get(p.id);return !!a&&a.active&&a.role===p.role&&a.division===p.division;},
        async getClient(id) {return s.clients.get(id)??null;},
        async resolveSource(key) { return evidence.get(key) ?? null; },
        async isEligibleAssignee(key) { return assignees.has(key); },
        async getOperation(actor,key) { return s.operations.get(opKey(actor,key)) ?? null; },
        async insertOperation(actor,key,operation) {
          if (s.operations.has(opKey(actor,key))) throw new Error('operation uniqueness');
          s.operations.set(opKey(actor,key),structuredClone(operation));
        },
        async findClientByVerifiedAccount(account) {
          return [...s.clients.values()].find(c=>c.verifiedAccountId===account) ?? null;
        },
        async insertClient(client) {
          if(s.clients.has(client.id) || (client.verifiedAccountId!==null &&
            [...s.clients.values()].some(c=>c.verifiedAccountId===client.verifiedAccountId))) throw new Error('client uniqueness');
          s.clients.set(client.id,structuredClone(client));
        },
        async findRequirementBySource(sourceId) { return [...s.requirements.values()].find(r=>r.sourceId===sourceId) ?? null; },
        async getRequirement(id) { return s.requirements.get(id) ?? null; },
        async insertRequirement(r) {
          if(s.requirements.has(r.id) || [...s.requirements.values()].some(x=>x.sourceId===r.sourceId)) throw new Error('source uniqueness');
          if(!s.clients.has(r.clientId)) throw new Error('client foreign key');
          s.requirements.set(r.id,structuredClone(r));
        },
        async compareAndSetRequirement(expected,r) {
          const current=s.requirements.get(r.id);
          if(!current || current.version!==expected) return false;
          if(r.clientId!==current.clientId || r.sourceId!==current.sourceId || r.version!==expected+1) throw new Error('immutable identity');
          s.requirements.set(r.id,structuredClone(r));return true;
        },
        appendActivity: async a=>{
          if(this.failAt==='activity') throw new Error('synthetic activity failure');
          if(s.activities.some(x=>x.id===a.id || (x.requirementId===a.requirementId&&x.version===a.version))) throw new Error('activity uniqueness');
          if(!s.requirements.has(a.requirementId)) throw new Error('requirement foreign key');
          s.activities.push(structuredClone(a));
        },
        async listActivities(id) { return s.activities.filter(a=>a.requirementId===id).sort((a,b)=>a.version-b.version); },
      };
      const insert = tx.insertOperation;
      tx.insertOperation = async (...args)=>{
        if(this.failAt==='receipt') throw new Error('synthetic receipt failure');
        await insert(...args);
      };
      const result = await work(tx);
      this.state = s;
      return structuredClone(result);
    } finally { release(); }
  }
}
