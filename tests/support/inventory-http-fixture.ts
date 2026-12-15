import express from 'express';
import type { InventoryPostgresFixture } from './inventory-postgres-fixture.js';
import type { InventoryEvidence } from '../../server/inventoryReconciliationContract.js';

// Isolated test HTTP boundary; never registered with the real TLC application.
// Mapping evidence is supplied by the fixture's server-side preflight, not the body.
export function createInventoryHttpFixture(db:InventoryPostgresFixture,preflight:InventoryEvidence){
  const app=express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'16kb'}));
  app.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  const bearer=(value:string|undefined)=>/^Bearer ([A-Za-z0-9_-]+)$/.exec(value??'')?.[1];
  const validVersion=(v:unknown):v is string=>typeof v==='string'&&/^[1-9][0-9]{0,17}$/.test(v);
  const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
  function error(res:express.Response,e:unknown){
    const message=e instanceof Error?e.message:'';
    if(message==='Forbidden actor scope'){res.status(403).json({ok:false,code:'FORBIDDEN'});return;}
    if(message==='Expired receipt'){res.status(410).json({ok:false,code:'RECEIPT_EXPIRED'});return;}
    if(/Conflicting request key|Stale |CAS |identity or version/.test(message)){res.status(409).json({ok:false,code:'CONFLICT'});return;}
    if(/Invalid request key|Invalid JSON request|Price rejected|active commercial|Canonical target/.test(message)){res.status(422).json({ok:false,code:'INVALID_REQUEST'});return;}
    res.status(500).json({ok:false,code:'INTERNAL_ERROR'});
  }
  app.get('/fixture/properties/:id',async(req,res)=>{
    const token=bearer(req.get('Authorization'));
    if(!token){res.status(401).json({ok:false,code:'AUTH_REQUIRED'});return;}
    const expected=req.query.expectedVersion;
    if(expected!==undefined&&!validVersion(expected)){res.status(400).json({ok:false,code:'INVALID_REQUEST'});return;}
    try{res.json({ok:true,item:await db.readScopedFixture(token,req.params.id,expected as string|undefined)});}catch(e){error(res,e);}
  });
  app.patch('/fixture/properties/:id/price',async(req,res)=>{
    const token=bearer(req.get('Authorization'));
    if(!token){res.status(401).json({ok:false,code:'AUTH_REQUIRED'});return;}
    const key=req.get('Idempotency-Key'),body=req.body;
    if(!key||!object(body)||!Object.keys(body).every(k=>['expectedVersion','mode','price'].includes(k))||
      !validVersion(body.expectedVersion)||(body.mode!=='edit'&&body.mode!=='reverify')||!object(body.price)){
      res.status(400).json({ok:false,code:'INVALID_REQUEST'});return;
    }
    try{
      const result=await db.applyFixturePrice(token,req.params.id,body.expectedVersion,body.price,body.mode,undefined,key);
      res.json({ok:true,receipt:result});
    }catch(e){error(res,e);}
  });
  app.post('/fixture/properties/:id/mapping',async(req,res)=>{
    const token=bearer(req.get('Authorization'));
    if(!token){res.status(401).json({ok:false,code:'AUTH_REQUIRED'});return;}
    const key=req.get('Idempotency-Key'),body=req.body;
    if(!key||!object(body)||!Object.keys(body).every(k=>['expectedVersion','projectId'].includes(k))||
      !validVersion(body.expectedVersion)||typeof body.projectId!=='string'||!body.projectId.trim()){
      res.status(400).json({ok:false,code:'INVALID_REQUEST'});return;
    }
    try{
      const version=await db.applyTrustedFixtureMapping(token,preflight,req.params.id,body.expectedVersion,body.projectId,undefined,key);
      res.json({ok:true,receipt:{version,projectId:body.projectId}});
    }catch(e){error(res,e);}
  });
  app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
    res.set('Cache-Control','private, no-store').status(400).json({ok:false,code:'INVALID_REQUEST'});
  });
  return app;
}
