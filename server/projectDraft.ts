import type {DirectoryProject} from '../src/types/tlc.js';
import {createHash} from 'node:crypto';
export const isPrivateProjectDraft=(p:Pick<DirectoryProject,'id'>)=>p.id.startsWith('TLC-PRJ-DRAFT-');
const key=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function parseProjectDraft(raw:unknown):DirectoryProject|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const b=raw as Record<string,unknown>;
 const fields=['officialName','developerName','locality','reraNumber','constructionStatus','areaRange','priceRange','expectedPossession','configurationsSummary','floorPlateDetails','parkingRatioDetails','visitorParkingDetails','powerBackupDetails','waterStpDetails','liftDetails','hvacDetails','developerStockStatus'] as const;
 if(Object.keys(b).some(x=>!fields.includes(x as typeof fields[number])))return null;
 const v=Object.fromEntries(fields.map(k=>[k,b[k]===undefined?'':b[k]]));
 if(Object.values(v).some(x=>typeof x!=='string'||x.trim().length>240))return null;
 const f=Object.fromEntries(fields.map(k=>[k,String(v[k]).trim()])) as Record<typeof fields[number],string>;
 if(!['','Unknown','Available','Sold Out'].includes(f.developerStockStatus))return null;
 if(!key(f.officialName)||!key(f.locality)||!['Ready to Move','Completed','Under Construction','New Launch'].includes(f.constructionStatus))return null;
 const id='TLC-PRJ-DRAFT-'+createHash('sha256').update(JSON.stringify([key(f.officialName),key(f.locality)])).digest('hex').slice(0,24);
 return {id,officialName:f.officialName,developerName:f.developerName,developerId:'',division:'Commercial',category:'Commercial',subcategory:'',zone:'Pune',locality:f.locality,reraNumber:f.reraNumber,verificationStatus:'Needs Review',constructionStatus:f.constructionStatus as DirectoryProject['constructionStatus'],expectedPossession:f.expectedPossession,areaRange:f.areaRange,priceRange:f.priceRange,configurationsSummary:f.configurationsSummary,floorPlateDetails:f.floorPlateDetails,parkingRatioDetails:f.parkingRatioDetails,visitorParkingDetails:f.visitorParkingDetails,powerBackupDetails:f.powerBackupDetails,waterStpDetails:f.waterStpDetails,liftDetails:f.liftDetails,hvacDetails:f.hvacDetails,developerStockStatus:f.developerStockStatus};
}
export function projectDraftDuplicate(c:DirectoryProject,projects:readonly DirectoryProject[]){
 return projects.some(p=>p.division==='Commercial'&&(key(p.officialName)===key(c.officialName)&&key(p.locality)===key(c.locality)||Boolean(c.reraNumber&&/^P\d{5,}$/i.test(c.reraNumber)&&key(p.reraNumber||'')===key(c.reraNumber))));
}
