import type {DirectoryProject} from '../src/types/tlc.js';
import {createHash} from 'node:crypto';
type ReviewRecord = Pick<DirectoryProject,'id'> & Partial<DirectoryProject> & {
 publicationState?:string; publicationHistory?:import('./projectPublication.js').PublicationEvent[];
};
export function validSource(value:unknown){
 if(typeof value!=='string'||!/^https:\/\/[^\s]+$/i.test(value))return false;
 try{const url=new URL(value);return url.hostname.includes('.')&&!url.username&&!url.password&&!url.search&&!url.hash;}catch{return false;}
}
export function approvedRecord(p:ReviewRecord,published=false){
 const h=p.publicationHistory;
 if(!Array.isArray(h)||!p.developerName?.trim()||p.division!=='Commercial')return false;
 const approval=h[h.length-(published?2:1)],release=h[h.length-1];
 return p.publicationState===(published?'Published':'Approved') &&
   approval?.from==='Under Review'&&approval.to==='Approved'&&!!approval.actorId&&validSource(approval.reason)&&
   (!published||(release?.from==='Approved'&&release.to==='Published'&&!!release.actorId));
}
export const isPrivateProjectDraft=(p:ReviewRecord)=>p.id.startsWith('TLC-PRJ-DRAFT-')&&!approvedRecord(p,true);
const key=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const STRING_FIELDS = [
 'officialName','alternateName','developerName','developerId','locality','sublocality','zone',
 'category','subcategory','reraNumber','constructionStatus','areaRange','priceRange',
 'expectedPossession','configurationsSummary','officialUrl','floorPlateDetails',
 'parkingRatioDetails','visitorParkingDetails','powerBackupDetails','waterStpDetails',
 'liftDetails','hvacDetails','developerStockStatus',
 'overviewDescription','city','completeAddress','pincode','launchDate',
 'landAreaSqFt','totalDevelopmentSqFt','loadingPercent','floorToFloorHeight',
 'fireSafetyDetails','buildingGrade','greenCertification',
 'mahareraApplicable','mahareraValidityDate','ocStatus','ccStatus','fireNocStatus',
 'indicativeLeaseRate','indicativeSaleRate','maintenanceCharges','camCharges',
 'pricingSource','lastPricingVerifiedAt'
] as const;
const ARRAY_FIELDS = ['towers', 'amenities'] as const;
const NUMBER_FIELDS = ['totalFloors', 'totalUnits', 'numberOfBuildings', 'latitude', 'longitude'] as const;
const ALLOWED_FIELDS = new Set<string>([...STRING_FIELDS, ...ARRAY_FIELDS, ...NUMBER_FIELDS]);

export function parseProjectDraft(raw:unknown):DirectoryProject|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const b=raw as Record<string,unknown>;
 if(Object.keys(b).some(x=>!ALLOWED_FIELDS.has(x)))return null;
 const v=Object.fromEntries(STRING_FIELDS.map(k=>[k,b[k]===undefined?'':b[k]]));
 if(Object.values(v).some(x=>typeof x!=='string'||x.trim().length>(v.overviewDescription===x||v.configurationsSummary===x?1200:240)))return null;
 const f=Object.fromEntries(STRING_FIELDS.map(k=>[k,String(v[k]).trim()])) as Record<typeof STRING_FIELDS[number],string>;
 if(!['','Unknown','Available','Sold Out'].includes(f.developerStockStatus))return null;
 if(!['','Yes','No','Exempt'].includes(f.mahareraApplicable))return null;
 if(!key(f.officialName)||!key(f.locality)||!['Ready to Move','Completed','Under Construction','New Launch'].includes(f.constructionStatus))return null;

 const cleanArray = (val: unknown, maxItems: number): string[] | null => {
  if (val === undefined) return [];
  if (!Array.isArray(val) || val.length > maxItems) return null;
  const out: string[] = [];
  for (const item of val) {
   if (typeof item !== 'string') return null;
   const t = item.trim();
   if (t.length > 80) return null;
   if (t && !out.includes(t)) out.push(t);
  }
  return out;
 };
 const towers = cleanArray(b.towers, 40);
 const amenities = cleanArray(b.amenities, 60);
 if (!towers || !amenities) return null;

 const cleanCount = (val: unknown): number | undefined | null => {
  if (val === undefined || val === null || val === '') return undefined;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isSafeInteger(n) || n < 0 || n > 100000) return null;
  return n;
 };
 const cleanCoord = (val: unknown, min: number, max: number): number | undefined | null => {
  if (val === undefined || val === null || val === '') return undefined;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Number(n.toFixed(6));
 };
 const totalFloors = cleanCount(b.totalFloors);
 const totalUnits = cleanCount(b.totalUnits);
 const numberOfBuildings = cleanCount(b.numberOfBuildings);
 const latitude = cleanCoord(b.latitude, -90, 90);
 const longitude = cleanCoord(b.longitude, -180, 180);
 if (totalFloors === null || totalUnits === null || numberOfBuildings === null || latitude === null || longitude === null) return null;

 const id='TLC-PRJ-DRAFT-'+createHash('sha256').update(JSON.stringify([key(f.officialName),key(f.locality)])).digest('hex').slice(0,24);
 return {
  id,
  officialName:f.officialName,
  ...(f.alternateName ? { alternateName: f.alternateName } : {}),
  developerName:f.developerName,
  developerId:f.developerId || '',
  division:'Commercial',
  category:f.category || 'Commercial',
  subcategory:f.subcategory || '',
  zone:f.zone || 'Pune',
  locality:f.locality,
  ...(f.sublocality ? { sublocality: f.sublocality } : {}),
  reraNumber:f.reraNumber,
  verificationStatus:'Needs Review',
  constructionStatus:f.constructionStatus as DirectoryProject['constructionStatus'],
  expectedPossession:f.expectedPossession,
  ...(totalFloors !== undefined ? { totalFloors } : {}),
  ...(totalUnits !== undefined ? { totalUnits } : {}),
  ...(numberOfBuildings !== undefined ? { numberOfBuildings } : {}),
  ...(latitude !== undefined ? { latitude } : {}),
  ...(longitude !== undefined ? { longitude } : {}),
  areaRange:f.areaRange,
  priceRange:f.priceRange,
  configurationsSummary:f.configurationsSummary,
  ...(f.officialUrl ? { officialUrl: f.officialUrl } : {}),
  floorPlateDetails:f.floorPlateDetails,
  parkingRatioDetails:f.parkingRatioDetails,
  visitorParkingDetails:f.visitorParkingDetails,
  powerBackupDetails:f.powerBackupDetails,
  waterStpDetails:f.waterStpDetails,
  liftDetails:f.liftDetails,
  hvacDetails:f.hvacDetails,
  developerStockStatus:f.developerStockStatus,
  ...(f.overviewDescription ? { overviewDescription: f.overviewDescription } : {}),
  ...(f.city ? { city: f.city } : {}),
  ...(f.completeAddress ? { completeAddress: f.completeAddress } : {}),
  ...(f.pincode ? { pincode: f.pincode } : {}),
  ...(f.launchDate ? { launchDate: f.launchDate } : {}),
  ...(f.landAreaSqFt ? { landAreaSqFt: f.landAreaSqFt } : {}),
  ...(f.totalDevelopmentSqFt ? { totalDevelopmentSqFt: f.totalDevelopmentSqFt } : {}),
  ...(f.loadingPercent ? { loadingPercent: f.loadingPercent } : {}),
  ...(f.floorToFloorHeight ? { floorToFloorHeight: f.floorToFloorHeight } : {}),
  ...(f.fireSafetyDetails ? { fireSafetyDetails: f.fireSafetyDetails } : {}),
  ...(f.buildingGrade ? { buildingGrade: f.buildingGrade } : {}),
  ...(f.greenCertification ? { greenCertification: f.greenCertification } : {}),
  ...(f.mahareraApplicable ? { mahareraApplicable: f.mahareraApplicable as DirectoryProject['mahareraApplicable'] } : {}),
  ...(f.mahareraValidityDate ? { mahareraValidityDate: f.mahareraValidityDate } : {}),
  ...(f.ocStatus ? { ocStatus: f.ocStatus } : {}),
  ...(f.ccStatus ? { ccStatus: f.ccStatus } : {}),
  ...(f.fireNocStatus ? { fireNocStatus: f.fireNocStatus } : {}),
  ...(f.indicativeLeaseRate ? { indicativeLeaseRate: f.indicativeLeaseRate } : {}),
  ...(f.indicativeSaleRate ? { indicativeSaleRate: f.indicativeSaleRate } : {}),
  ...(f.maintenanceCharges ? { maintenanceCharges: f.maintenanceCharges } : {}),
  ...(f.camCharges ? { camCharges: f.camCharges } : {}),
  ...(f.pricingSource ? { pricingSource: f.pricingSource } : {}),
  ...(f.lastPricingVerifiedAt ? { lastPricingVerifiedAt: f.lastPricingVerifiedAt } : {}),
  ...(towers.length ? { towers } : {}),
  ...(amenities.length ? { amenities } : {}),
 };
}
export function projectDraftDuplicate(c:DirectoryProject,projects:readonly DirectoryProject[]){
 return projects.some(p=>p.division==='Commercial'&&(key(p.officialName)===key(c.officialName)&&key(p.locality)===key(c.locality)||Boolean(c.reraNumber&&/^P\d{5,}$/i.test(c.reraNumber)&&key(p.reraNumber||'')===key(c.reraNumber))));
}
