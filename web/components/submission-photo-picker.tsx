"use client";
import {useState,useRef,useEffect} from "react";
import {PHOTO_LIMIT,PHOTO_DATA_LIMIT,PHOTO_TOTAL_LIMIT,PHOTO_KINDS,type ReviewPhoto,type PhotoDraft,type PhotoKind} from "../lib/submission-photos";
const labels:Record<PhotoKind,string>={interior:"Interior",exterior:"Building exterior",floorplan:"Floor plan",entrance:"Entrance",amenity:"Amenities",other:"Other"};
async function thumbnail(file:File):Promise<string>{
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15000000||file.size===0)throw Error("Choose a JPEG, PNG or WebP image up to 15 MB.");
 const bitmap=await createImageBitmap(file);
 try{
  if(bitmap.width*bitmap.height>50000000)throw Error("Image dimensions are too large.");
  const c=document.createElement("canvas");
  const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
  c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=c.getContext("2d");if(!ctx)throw Error("Image processing unavailable.");
  ctx.fillStyle="#ffffff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
  for(const q of [.78,.62,.46,.32]){const data=c.toDataURL("image/jpeg",q);if(data.length<=PHOTO_DATA_LIMIT)return data;}
  throw Error("Image could not be compressed enough. Choose a smaller photo.");
 }finally{bitmap.close();}
}
export default function SubmissionPhotoPicker({draft,onChange,onBusyChange,disabled=false}:{draft:PhotoDraft|null;onChange:(d:PhotoDraft|null)=>void;onBusyChange:(b:boolean)=>void;disabled?:boolean}){
 const [photos,setPhotos]=useState<ReviewPhoto[]>(draft?.photos||[]),[authority,setAuthority]=useState(draft?.authorityConfirmed===true),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 function sync(p:ReviewPhoto[],a:boolean){setPhotos(p);setAuthority(a);onChange(p.length&&a?{photos:p,authorityConfirmed:true}:null);}
 async function add(files:FileList|null){
  if(!files||busy||disabled)return;
  setBusy(true);onBusyChange(true);setMessage("");const result=[...photos];const issues:string[]=[];
  try{for(const file of Array.from(files).slice(0,PHOTO_LIMIT+1)){
   if(!active.current)return;
   if(result.length>=PHOTO_LIMIT){issues.push("Maximum six review photos.");break;}
   try{const data=await thumbnail(file);if(!active.current)return;if(result.some(p=>p.data===data)){issues.push("Duplicate photo skipped.");continue;}
    if(result.reduce((s,p)=>s+p.data.length,0)+data.length>PHOTO_TOTAL_LIMIT){issues.push("Combined review photo size limit reached.");break;}
    result.push({id:"photo-"+crypto.randomUUID(),kind:"interior",cover:result.length===0,data});
   }catch(e){issues.push(e instanceof Error?e.message:"Photo could not be opened.");}
  }if(active.current){sync(result,authority);setMessage(issues.join(" ")||"Photos prepared for private review.");}}
  finally{if(active.current){setBusy(false);onBusyChange(false);}}
 }
 function remove(id:string){const p=photos.filter(x=>x.id!==id);sync(p.map((x,i)=>({...x,cover:p.some(y=>y.cover)?x.cover:i===0})),authority);}
 return <fieldset disabled={disabled||busy} style={{border:"1px solid #dce5e9",padding:16,borderRadius:12,minWidth:0}}><legend>Property photographs · private review</legend><p>Choose up to 6 actual property images. JPEG, PNG or WebP, max 15 MB each. Compressed review thumbnails are saved with this submission, never automatically published.</p><label htmlFor="review-photos">Select photos / take a photo</label><input id="review-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{void add(e.target.files);e.target.value="";}}/><p role="status">{busy?"Preparing photos…":message} {photos.length}/{PHOTO_LIMIT}</p>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(180px,100%),1fr))",gap:12}}>{photos.map((p,i)=><div key={p.id} style={{border:"1px solid #dce5e9",padding:8,borderRadius:8,minWidth:0}}><img src={p.data} alt={"Private review photo "+(i+1)} style={{width:"100%",height:130,objectFit:"contain"}}/><label>Photo type<select value={p.kind} onChange={e=>sync(photos.map(x=>x.id===p.id?{...x,kind:e.target.value as PhotoKind}:x),authority)}>{PHOTO_KINDS.map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label><button type="button" className="btn btn-outline" aria-pressed={p.cover} onClick={()=>sync(photos.map(x=>({...x,cover:x.id===p.id})),authority)}>{p.cover?"Cover selected":"Choose cover"}</button> <button type="button" className="btn btn-outline" onClick={()=>remove(p.id)}>Remove</button></div>)}</div>
 {photos.length>0&&<label className="checkbox-row"><input type="checkbox" required checked={authority} onChange={e=>sync(photos,e.target.checked)}/>I have authority to submit these actual property photos for private TLC review. External sharing requires separate approval.</label>}</fieldset>;
}
