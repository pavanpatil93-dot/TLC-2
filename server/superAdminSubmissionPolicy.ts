import { randomUUID } from 'node:crypto';
import {
  AvailabilityStatus, FurnishingType, InventoryTab, StandardTransactionType,
  type PropertyItem, type PropertyMediaItem, type MediaCategory, type UserRole,
} from '../src/types/tlc.js';
import { MAX_PROPERTY_PHOTOS } from '../src/utils/calculations.js';

export function validatePhotoCountLimit(mediaItems: unknown): boolean {
  return !Array.isArray(mediaItems) || mediaItems.length <= MAX_PROPERTY_PHOTOS;
}

type Input = Record<string, unknown>;
type Context = {
  mode: 'create' | 'patch';
  // Identity and actor come from server-generated ID or ownership-checked stored record, never req.body.
  propertyId: string; propertyCode: string; actorName: string; actorRole: UserRole; today: string;
  existing?: PropertyItem;
};
type Result = { ok: true; patch: Partial<PropertyItem>; requestedProjectId?: string; requestedPropertyCode?: string;
  draftRequested: boolean; ignoredFields: string[] } | { ok: false; field: string };

const textFields = [
  'projectName','unlistedProjectName','location','towerName','unitNumber','floor','propertyType','subType','depositText',
  'possession','ownerName','ownerPhone','brokerName','brokerPhone','remarks','parking','tenantName',
  'escalationText','maintenanceText','brochureName','developerName','fsiPotential','zoningType',
  'pantryStatus','powerBackupStatus','waterSupplyStatus','fireNocStatus','occupancyCertificateStatus','societyNocStatus',
] as const satisfies readonly (keyof PropertyItem)[];
const numberFields = [
  'carpetAreaSqFt','builtUpAreaSqFt','saleableAreaSqFt','priceOrRent','priceSale','rent','deposit',
  'maintenanceAmount','carParkingCount','twoWheelerParkingCount','roiPercent','workstations','cabins','conferenceRooms','lockInMonths','frontageFt','roadWidthFt',
  'powerLoadKw','ceilingHeightFt','leaseTenureMonths','noticePeriodMonths','rentFreeDays',
  'agreementValue','stampDutyPercent','bathrooms','balconies','landAreaGuntha','landAreaAcres',
] as const satisfies readonly (keyof PropertyItem)[];
const commercialTabs = new Set<unknown>([InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,
  InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED]);
const categories = new Set<unknown>([
  'Building Elevation','Building Exterior','Elevation','Common Entrance','Entrance Lobby','Reception Lobby',
  'Lifts','Common Areas','Common Campus Areas','Common Amenities','Parking','Tower Exterior','Tower Entrance',
  'Tower Lobby','Common Floor Lobby','Tower-Specific Amenities','Actual Office Interiors','Office Floor',
  'Workstations','Cabin',"Director's Cabin",'Conference Room','Pantry','Washroom','Private Washroom',
  'Frontage','Actual Unit Floor Plan','Balcony','Private Balcony or View','Cover','Interior','Exterior',
  'Building','Amenities','Floor Plan',
]);
const own = (v:Input,key:string) => Object.prototype.hasOwnProperty.call(v,key);
function record(v:unknown): v is Input {
  return typeof v==='object' && v!==null && !Array.isArray(v) &&
    (Object.getPrototypeOf(v)===Object.prototype || Object.getPrototypeOf(v)===null);
}
function cleanText(v:unknown,max=500): v is string {
  return typeof v==='string' && v.length<=max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
}
function webUrl(v:unknown): v is string {
  if (!cleanText(v,4096)) return false;
  try {
    const u=new URL(v);return u.protocol==='https:' && !u.username && !u.password;
  } catch { return false; }
}
function mediaUrl(v:unknown): v is string {
  return webUrl(v) || (typeof v==='string' && v.length<=8_000_000 &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(v));
}

/**
 * Non-approval-role payload candidate only. Auth/ownership, canonical project lookup,
 * duplicate property-code check, review transition and persistence remain API duties.
 * Known protected and unknown fields are omitted, not merged from client payloads.
 */
export function sanitizeNonAdminPropertyPayload(raw:unknown,ctx:Context):Result {
  if (!record(raw)) return {ok:false,field:'body'};
  if (ctx.mode==='patch' && (!ctx.existing || ctx.existing.id!==ctx.propertyId ||
      ctx.existing.propertyCode!==ctx.propertyCode || ctx.existing.portfolio!=='Commercial'))
    return {ok:false,field:'property'};
  const out:Input={};
  const used=new Set<string>();
  const accept=(key:string,value:unknown)=>{out[key]=value;used.add(key);};
  for(const key of textFields) if(own(raw,key)) {
    const v=raw[key];
    if((key==='maintenanceText'||key==='parking') && (v===null || v===undefined)){accept(key,undefined);continue;}
    if(!cleanText(v,key==='remarks'?4000:500)) return {ok:false,field:key};
    if (['fireNocStatus','occupancyCertificateStatus','societyNocStatus'].includes(key) && v.trim()==='Verified by TLC') return {ok:false,field:key};
    const trimmed=v.trim();
    accept(key,(key==='maintenanceText'||key==='parking') && !trimmed ? undefined : trimmed);
  }
  for(const key of numberFields) if(own(raw,key)) {
    const v=raw[key];
    if(v===null && key!=='carpetAreaSqFt' && key!=='priceOrRent') accept(key,null);
    else if(typeof v==='number' && Number.isFinite(v) && v>=0) accept(key,v);
    else return {ok:false,field:key};
  }
  if(own(raw,'portfolio')) {
    if(raw.portfolio!=='Commercial') return {ok:false,field:'portfolio'};
    if(ctx.mode==='create') accept('portfolio','Commercial');else used.add('portfolio');
  }
  if(own(raw,'tab')) {
    if(!commercialTabs.has(raw.tab)) return {ok:false,field:'tab'};
    if(ctx.mode==='create') accept('tab',raw.tab);else if(raw.tab!==ctx.existing?.tab) return {ok:false,field:'tab'};else used.add('tab');
  }
  if(own(raw,'transactionType')) {
    if(!Object.values(StandardTransactionType).some(v=>v===raw.transactionType)) return {ok:false,field:'transactionType'};
    if(ctx.mode==='create') accept('transactionType',raw.transactionType);
    else if(raw.transactionType!==ctx.existing?.transactionType) return {ok:false,field:'transactionType'};else used.add('transactionType');
  }
  if(own(raw,'furnishing')) {
    if(!Object.values(FurnishingType).some(v=>v===raw.furnishing)) return {ok:false,field:'furnishing'};
    accept('furnishing',raw.furnishing);
  }
  if(own(raw,'availabilityStatus')) {
    if(!Object.values(AvailabilityStatus).some(v=>v===raw.availabilityStatus)) return {ok:false,field:'availabilityStatus'};
    accept('availabilityStatus',raw.availabilityStatus);
  }
  if(own(raw,'buildingGrade')) {
    if(!['Grade A+','Grade A','Grade B','Boutique'].some(v=>v===raw.buildingGrade)) return {ok:false,field:'buildingGrade'};
    accept('buildingGrade',raw.buildingGrade);
  }
  if(own(raw,'isStandaloneProperty')) {
    if(typeof raw.isStandaloneProperty==='boolean') accept('isStandaloneProperty',raw.isStandaloneProperty);
    else if(raw.isStandaloneProperty===null) accept('isStandaloneProperty',undefined);
    else return {ok:false,field:'isStandaloneProperty'};
  }
  if(own(raw,'gstApplicable')) {
    if(raw.gstApplicable===null) accept('gstApplicable',undefined);
    else if(typeof raw.gstApplicable==='boolean') accept('gstApplicable',raw.gstApplicable);
    else return {ok:false,field:'gstApplicable'};
  }
  const effectiveGstApplicable = own(raw,'gstApplicable')
    ? (typeof raw.gstApplicable==='boolean' ? raw.gstApplicable : undefined)
    : ctx.existing?.gstApplicable;
  if(own(raw,'gstIncluded')) {
    if(raw.gstIncluded===null || raw.gstIncluded===undefined) {
      accept('gstIncluded',undefined);
    } else if(typeof raw.gstIncluded==='boolean') {
      if(effectiveGstApplicable===false) return {ok:false,field:'gstIncluded'};
      accept('gstIncluded',raw.gstIncluded);
      if(effectiveGstApplicable===undefined) accept('gstApplicable',true);
    } else {
      return {ok:false,field:'gstIncluded'};
    }
  } else if(own(raw,'gstApplicable') && effectiveGstApplicable!==true) {
    accept('gstIncluded',undefined);
  }
  for (const [key,options] of [['maintenanceBasis',['Included','Excluded','Per sq.ft.','Fixed monthly amount']],['parkingCharges',['Included','Chargeable','Not available']]] as const) if(own(raw,key)) {
    if(raw[key]!==null && !(options as readonly unknown[]).includes(raw[key])) return {ok:false,field:key};
    accept(key,raw[key]);
  }
  for(const key of ['googleMapsUrl','videoUrl']) if(own(raw,key)) {
    if(raw[key]!=='' && !webUrl(raw[key])) return {ok:false,field:key};
    accept(key,raw[key]);
  }
  // Project and code proposals are separate, never copied into a canonical PATCH.
  let requestedProjectId:string|undefined, requestedPropertyCode:string|undefined;
  if(own(raw,'projectId')) {
    if(!cleanText(raw.projectId,160)) return {ok:false,field:'projectId'};
    requestedProjectId=raw.projectId.trim()||undefined;used.add('projectId');
  }
  if(own(raw,'propertyCode')) {
    if(!cleanText(raw.propertyCode,160)) return {ok:false,field:'propertyCode'};
    requestedPropertyCode=ctx.mode==='create'?raw.propertyCode.trim()||undefined:undefined;used.add('propertyCode');
  }
  if(own(raw,'mediaItems')) {
    if(!Array.isArray(raw.mediaItems) || raw.mediaItems.length>MAX_PROPERTY_PHOTOS) return {ok:false,field:'mediaItems'};
    const media:PropertyMediaItem[]=[];const seen=new Set<string>();
    const trusted=new Map((ctx.existing?.mediaItems??[]).map(m=>[m.id,m]));
    for(const [index,item] of raw.mediaItems.entries()) {
      if(!record(item)) return {ok:false,field:'mediaItems'};
      const previous=typeof item.id==='string'?trusted.get(item.id):undefined;
      if(previous && seen.has(previous.id)) return {ok:false,field:'mediaItems'};
      // Existing canonical media can be retained only without content/category changes.
      // Never accept a new source URL or approval metadata under an existing identity.
      if(previous && item.url===previous.url && item.category===previous.category &&
          (item.caption??'')===(previous.caption??'')) {
        seen.add(previous.id);media.push({...previous,displayOrder:index,isCover:index===0});continue;
      }
      if(previous && previous.scope && previous.scope!=='UNIT') return {ok:false,field:'mediaItems'};
      if(!mediaUrl(item.url) || !categories.has(item.category) ||
          (own(item,'caption') && !cleanText(item.caption,1000))) return {ok:false,field:'mediaItems'};
      if(previous) seen.add(previous.id);
      media.push({
        id:'media-'+randomUUID(),url:item.url,category:item.category as MediaCategory,
        caption:typeof item.caption==='string'?item.caption.trim():undefined,
        scope:'UNIT',propertyId:ctx.propertyId,propertyCode:ctx.propertyCode,
        displayOrder:index,isCover:index===0,approvedForPublic:false,approvalStatus:'Pending Review',
        watermarked:false,uploadedBy:ctx.actorName,uploadedByRole:ctx.actorRole,addedAt:ctx.today,
      });
    }
    accept('mediaItems',media);
  }
  const draftRequested=raw.approvalStatus==='Draft';
  if(own(raw,'approvalStatus')) used.add('approvalStatus');
  return {ok:true,patch:out as Partial<PropertyItem>,requestedProjectId,requestedPropertyCode,
    draftRequested,ignoredFields:Object.keys(raw).filter(k=>!used.has(k))};
}
