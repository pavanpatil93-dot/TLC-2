import { createHash } from 'node:crypto';
import type { DeliveryDestination } from './brochureRepository.js';
import type { Express, RequestHandler } from 'express';
import { createClient } from '@supabase/supabase-js';
import type { ServerRuntimeConfig } from './config.js';
import type { DirectoryProject } from '../src/types/tlc.js';
import type { BrochureRepository, BrochureAsset } from './brochureRepository.js';
import { eligibleProject, validConsent, validProjectId, validReview } from './brochurePolicy.mjs';

const bucket='tlc-project-brochures';
export function privateBrochureSigner(config:ServerRuntimeConfig) {
  // Explicit isolated feature configuration; never fall back to browser/anon credentials.
  const key=process.env.TLC_BROCHURE_STORAGE_SERVER_KEY;
  if(!config.supabaseProjectMatchesExpected || !key) return null;
  const client=createClient(config.supabaseUrl,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  return async (asset:BrochureAsset):Promise<string>=>{
    const {data:info,error:infoError}=await client.storage.getBucket(bucket);
    if(infoError||!info||info.public!==false) throw Error('Private brochure storage unavailable');
    // Validate actual content, not just the claimed SHA in the path. Storage upload must also disallow upsert.
    const {data:blob,error:readError}=await client.storage.from(bucket).download(asset.object_key,{}, {signal:AbortSignal.timeout(10000),cache:'no-store'});
    if(readError||!blob||blob.size<5||blob.size>20*1024*1024||blob.type.split(';')[0]!=='application/pdf')throw Error('Invalid PDF');
    const bytes=Buffer.from(await blob.arrayBuffer());
    if(bytes.subarray(0,5).toString()!=='%PDF-'||createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw Error('PDF digest mismatch');
    const {data,error}=await client.storage.from(bucket).createSignedUrl(asset.object_key,60,{download:true});
    if(error||!data?.signedUrl)throw Error('Brochure unavailable');
    const signed=new URL(data.signedUrl);
    if(signed.protocol!=='https:'||signed.origin!==new URL(config.supabaseUrl).origin||!signed.pathname.startsWith('/storage/v1/object/sign/'+bucket+'/'))throw Error('Invalid storage response');
    return signed.toString();
  };
}
export function mountBrochureRoutes(app:Express,deps:{
  repo?:BrochureRepository;
  findProject:(id:string)=>Promise<DirectoryProject|null>;
  canDownload:RequestHandler;
  canAdmin:RequestHandler;
  signer:ReturnType<typeof privateBrochureSigner>;
  enabled:boolean;
  deliver?:(projectId:string,destination:DeliveryDestination)=>Promise<{state:string}>;
}){
  const {repo,findProject,signer}=deps;
  const ready=deps.enabled&&!!repo&&!!signer;
  const unavailable=(res:any)=>res.status(503).json({ok:false,message:'Brochures temporarily unavailable.'});
  app.get('/api/projects/:projectId/brochure',async(req,res)=>{
    if(!ready||!validProjectId(req.params.projectId)){res.json({ok:true,available:false});return;}
    try{
      const id=req.params.projectId;
      const [project,asset]=await Promise.all([findProject(id),repo!.get(id)]);
      res.json({ok:true,available:eligibleProject(project,id)&&asset?.enabled===true});
    }catch{res.json({ok:true,available:false});}
  });
  app.post('/api/projects/:projectId/brochure/download',deps.canDownload,async(req,res)=>{
    if(!ready){unavailable(res);return;}
    if(!validProjectId(req.params.projectId)||!validConsent(req.body)){res.status(400).json({ok:false,message:'Project and explicit contact consent required.'});return;}
    try{
      const id=req.params.projectId;
      const [project,asset]=await Promise.all([findProject(id),repo!.get(id)]);
      if(!project||!eligibleProject(project,id)||!asset?.enabled){res.status(404).json({ok:false,message:'Brochure unavailable.'});return;}
      // A signed URL is never returned unless the canonical enquiry and authorization commit.
      const downloadUrl=await signer!(asset);
      const receipt=await repo!.capture(project,asset,req.principal!);
      if(!receipt){res.status(409).json({ok:false,message:'Brochure changed. Please retry.'});return;}
      res.json({ok:true,downloadUrl,repeated:receipt.repeated});
    }catch{unavailable(res);}
  });
  app.post('/api/admin/projects/:projectId/brochure/deliver',deps.canAdmin,async(req,res)=>{
    if(!ready||!deps.deliver){unavailable(res);return;}
    const id=req.params.projectId,destination=req.body?.destination;
    if(!validProjectId(id)||!['commercial_crm_sheet','admin_email','admin_whatsapp'].includes(destination)||Object.keys(req.body??{}).length!==1){res.sendStatus(400);return;}
    try{res.json({ok:true,...await deps.deliver(id,destination)});}catch{unavailable(res);}
  });
  app.get('/api/admin/projects/:projectId/brochure',deps.canAdmin,async(req,res)=>{
    if(!ready){unavailable(res);return;}
    if(!validProjectId(req.params.projectId)){res.sendStatus(400);return;}
    try{
      const a=await repo!.get(req.params.projectId);
      res.json({ok:true,brochure:a?{sha256:a.sha256,enabled:a.enabled}:null,counts:await repo!.counts(req.params.projectId)});
    }catch{unavailable(res);}
  });
  app.put('/api/admin/projects/:projectId/brochure',deps.canAdmin,async(req,res)=>{
    if(!ready){unavailable(res);return;}
    const id=req.params.projectId;
    if(!validProjectId(id)||!validReview(req.body,id)){res.status(400).json({ok:false,message:'Review evidence and valid immutable PDF reference required.'});return;}
    try{
      if(!eligibleProject(await findProject(id),id)){res.sendStatus(404);return;}
      const {objectKey,sha256}=req.body;
      await signer!({project_id:id,object_key:objectKey,sha256,enabled:false});
      await repo!.review(id,objectKey,sha256,req.principal!.id);
      res.json({ok:true,enabled:false});
    }catch{unavailable(res);}
  });
  app.patch('/api/admin/projects/:projectId/brochure',deps.canAdmin,async(req,res)=>{
    if(!ready){unavailable(res);return;}
    const id=req.params.projectId;
    const b=req.body;
    if(!validProjectId(id)||!b||Object.keys(b).sort().join(',')!=='enabled,sha256'||typeof b.enabled!=='boolean'||typeof b.sha256!=='string'||!/^[a-f0-9]{64}$/.test(b.sha256)){res.sendStatus(400);return;}
    try{
      const a=await repo!.get(id);
      if(!a||a.sha256!==b.sha256){res.sendStatus(409);return;}
      if(b.enabled){
        if(!eligibleProject(await findProject(id),id)){res.sendStatus(404);return;}
        await signer!(a);
      }
      if(!await repo!.setEnabled(id,b.sha256,b.enabled)){res.sendStatus(409);return;}
      res.json({ok:true,enabled:b.enabled});
    }catch{unavailable(res);}
  });
}
