// Bounded JPEG review thumbnails. Full-resolution files and public media are separate.
export const PHOTO_LIMIT=6;
export const PHOTO_DATA_LIMIT=160000;
export const PHOTO_TOTAL_LIMIT=900000;
export const PHOTO_KINDS=["interior","exterior","floorplan","entrance","amenity","other"] as const;
export type PhotoKind=typeof PHOTO_KINDS[number];
export type ReviewPhoto={id:string;kind:PhotoKind;cover:boolean;data:string};
export type PhotoDraft={photos:ReviewPhoto[];authorityConfirmed:true};
export function validatePhotoDraft(value:unknown):PhotoDraft|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const x=value as Record<string,unknown>;
 if(Object.keys(x).length!==2||x.authorityConfirmed!==true||!Array.isArray(x.photos)||x.photos.length<1||x.photos.length>PHOTO_LIMIT)return null;
 const ids=new Set<string>(),images=new Set<string>();let total=0,covers=0;
 const photos:ReviewPhoto[]=[];
 for(const raw of x.photos){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const p=raw as Record<string,unknown>;
  if(Object.keys(p).length!==4||typeof p.id!=="string"||!/^photo-[a-f0-9-]{36}$/.test(p.id)||ids.has(p.id)||typeof p.kind!=="string"||!PHOTO_KINDS.includes(p.kind as PhotoKind)||typeof p.cover!=="boolean"||typeof p.data!=="string"||p.data.length>PHOTO_DATA_LIMIT)return null;
  const m=/^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+/]*={0,2})$/.exec(p.data);
  if(!m||m[1].length%4!==0||images.has(p.data))return null;
  // Validate JPEG framing and a bounded supported SOF dimension. Not a malware scan.
  let bytes:string;try{bytes=atob(m[1]);}catch{return null;}
  if(bytes.length<100||bytes.charCodeAt(0)!==255||bytes.charCodeAt(1)!==216||bytes.charCodeAt(bytes.length-2)!==255||bytes.charCodeAt(bytes.length-1)!==217)return null;
  let i=2,dimensions=false;
  while(i+4<bytes.length){
   if(bytes.charCodeAt(i++)!==255)break;
   let marker=bytes.charCodeAt(i++);while(marker===255&&i<bytes.length)marker=bytes.charCodeAt(i++);
   if(marker===218||marker===217)break;
   const n=bytes.charCodeAt(i)*256+bytes.charCodeAt(i+1);
   if(n<2||i+n>bytes.length)break;
   if([192,193,194].includes(marker)&&n>=8){
    const h=bytes.charCodeAt(i+3)*256+bytes.charCodeAt(i+4),w=bytes.charCodeAt(i+5)*256+bytes.charCodeAt(i+6);
    dimensions=w>=1&&h>=1&&w<=1600&&h<=1600;break;
   }
   i+=n;
  }
  if(!dimensions)return null;
  total+=p.data.length;if(total>PHOTO_TOTAL_LIMIT)return null;
  ids.add(p.id);images.add(p.data);if(p.cover)covers++;
  photos.push({id:p.id,kind:p.kind as PhotoKind,cover:p.cover,data:p.data});
 }
 return covers===1?{photos,authorityConfirmed:true}:null;
}
