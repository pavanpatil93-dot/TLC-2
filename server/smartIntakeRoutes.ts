import type {Express,RequestHandler} from 'express';
import {canUseIntake,parseIntake,reviewIntake,sealDraft,openDraft} from './smartIntakeRuntime.mjs';
export function mountSmartIntake(app:Express,guard:RequestHandler){
 const enabled:RequestHandler=(_req,res,next)=>{
  if(process.env.TLC_SMART_INTAKE_ENABLED!=='true'){res.status(503).json({ok:false,message:'Smart Intake is not enabled in this environment.'});return;}
  if(!/^[a-fA-F0-9]{64}$/.test(process.env.TLC_INTAKE_DRAFT_KEY||'')){res.status(503).json({ok:false,message:'Secure draft recovery is not configured.'});return;}
  next();
 };
 app.post('/api/intake/parse',guard,enabled,(req,res)=>{
  try{const principal=req.principal!;const draft=parseIntake(req.body,principal);
   res.json({ok:true,draft,token:sealDraft(draft,principal.id,process.env.TLC_INTAKE_DRAFT_KEY!)});
  }catch{res.status(422).json({ok:false,message:'Check the commercial record type, text and attachment format. Maximum eight files, 2 MB combined.'});}
 });
 app.post('/api/intake/recover',guard,enabled,(req,res)=>{
  try{const p=req.principal!;const draft=openDraft(req.body?.token,p.id,process.env.TLC_INTAKE_DRAFT_KEY!);
   if(!draft.records.every((r:{kind:string})=>canUseIntake(p,r.kind)))throw Error();
   res.json({ok:true,draft,token:req.body.token});
  }catch{res.status(422).json({ok:false,message:'Draft is expired or does not belong to this account.'});}
 });
 app.post('/api/intake/review',guard,enabled,(req,res)=>{
  try{const p=req.principal!;const draft=openDraft(req.body?.token,p.id,process.env.TLC_INTAKE_DRAFT_KEY!);
   const updated=reviewIntake(draft,req.body?.edits,p);
   res.json({ok:true,draft:updated,token:sealDraft(updated,p.id,process.env.TLC_INTAKE_DRAFT_KEY!)});
  }catch{res.status(422).json({ok:false,message:'Check the edited fields and draft validity.'});}
 });
}
