// Generic, public-safe Phase 3A calculator. All actual property records remain server-side.
export type Specifications = { fitout:'fully_furnished'|'warm_shell'|'bare_shell'|'unknown'; maintenance:'tenant'|'owner'|'unknown'; taxPayer:'owner'|'tenant'|'unknown'; negotiable:boolean|null; powerBackup:'full'|'unknown'; washrooms:'separate'|'unknown'; lifts:'high_speed'|'unknown'; facade:'glass'|'unknown'; llpOption:boolean|null };
export type ApprovedMedia = { id:string; kind:'exterior'|'interior'|'floorplan'; approved:true; data:string };
export type Draft = {name:string;locality:string;price:number;rent:number;tax:number|null;carpet:number;saleable:number;leaseStart:string;leaseEnd:string;escalationPct:number;escalationMonths:number;lockInMonths:number;noticeMonths:number;deposit:number;parking:number;twoWheeler:number; specifications?:Specifications; approvedMedia?:ApprovedMedia[]};
const keys=["name","locality","price","rent","tax","carpet","saleable","leaseStart","leaseEnd","escalationPct","escalationMonths","lockInMonths","noticeMonths","deposit","parking","twoWheeler"];
const extraKeys=['specifications','approvedMedia'];
const finite=(n:unknown,min=0,max=1e12):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
const integer=(n:unknown,min=0,max=1200):n is number=>finite(n,min,max)&&Number.isInteger(n);
export const moneyRound=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export function date(s:unknown):Date|null {if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const d=new Date(s+"T00:00:00Z");return Number.isFinite(+d)&&d.getUTCFullYear()>=1900&&d.getUTCFullYear()<=2200&&d.toISOString().slice(0,10)===s?d:null;}
export function addMonths(d:Date,n:number){const t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n,1));const last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();t.setUTCDate(Math.min(d.getUTCDate(),last));return t;}
const day=86400000;
const exact=(p:unknown,fields:string[]):p is Record<string,unknown>=>!!p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===fields.length&&fields.every(k=>Object.prototype.hasOwnProperty.call(p,k));
export function validateSpecifications(input:unknown):Specifications|null{
 const fields=['fitout','maintenance','taxPayer','negotiable','powerBackup','washrooms','lifts','facade','llpOption'];
 if(!exact(input,fields))return null;
 const p=input;const one=(v:unknown,values:string[])=>typeof v==='string'&&values.includes(v);const bool=(v:unknown)=>v===null||typeof v==='boolean';
 if(!one(p.fitout,['fully_furnished','warm_shell','bare_shell','unknown'])||!one(p.maintenance,['tenant','owner','unknown'])||!one(p.taxPayer,['tenant','owner','unknown'])||!bool(p.negotiable)||!bool(p.llpOption)||!one(p.powerBackup,['full','unknown'])||!one(p.washrooms,['separate','unknown'])||!one(p.lifts,['high_speed','unknown'])||!one(p.facade,['glass','unknown']))return null;
 return {fitout:p.fitout,maintenance:p.maintenance,taxPayer:p.taxPayer,negotiable:p.negotiable,powerBackup:p.powerBackup,washrooms:p.washrooms,lifts:p.lifts,facade:p.facade,llpOption:p.llpOption} as Specifications;
}
export function validateApprovedMedia(input:unknown):ApprovedMedia[]|null{
 if(!Array.isArray(input)||input.length>6)return null;const ids=new Set<string>();const out:ApprovedMedia[]=[];let size=0;
 for(const p of input){if(!exact(p,['id','kind','approved','data'])||typeof p.id!=='string'||!/^media-[a-z0-9-]{1,32}$/.test(p.id)||ids.has(p.id)||p.approved!==true||typeof p.kind!=='string'||!['exterior','interior','floorplan'].includes(p.kind)||typeof p.data!=='string')return null;
 const d=p.data;const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(d);if(!m||m[2].length%4!==0||d.length>12000)return null;
 if(!((m[1]==='jpeg'&&m[2].startsWith('/9j/'))||(m[1]==='png'&&m[2].startsWith('iVBORw0KGgo'))||(m[1]==='webp'&&m[2].startsWith('UklGR'))))return null;
 size+=d.length;if(size>40000)return null;ids.add(p.id);out.push({id:p.id,kind:p.kind as ApprovedMedia['kind'],approved:true,data:d});}
 return out;
}
export function leaseMonthCount(p:Draft):number|null{const start=date(p.leaseStart),end=date(p.leaseEnd);if(!start||!end||+end<+start)return null;const exclusive=new Date(+end+day);let n=(exclusive.getUTCFullYear()-start.getUTCFullYear())*12+exclusive.getUTCMonth()-start.getUTCMonth();if(+addMonths(start,n)>+exclusive)n--;return n;}
export function rentAtDate(p:Draft,asOf:string):number|null{
 const start=date(p.leaseStart),end=date(p.leaseEnd),d=date(asOf);if(!start||!end||!d||+d<+start||+d>+end||+end-+start>day*366*30||!finite(p.rent)||!integer(p.escalationMonths,1,1200)||!finite(p.escalationPct,0,100))return null;
 let rent=p.rent;for(let step=1;step<=360&&+d>=+addMonths(start,step*p.escalationMonths);step++){rent=moneyRound(rent*(1+p.escalationPct/100));if(!finite(rent))return null;}return rent;
}
export function validateDraft(input:unknown):Draft|null {
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const p=input as Record<string,unknown>;
 if(keys.some(k=>!Object.prototype.hasOwnProperty.call(p,k))||Object.keys(p).some(k=>!keys.includes(k)&&!extraKeys.includes(k)))return null;
 const specs=p.specifications===undefined?undefined:validateSpecifications(p.specifications);
 const media=p.approvedMedia===undefined?undefined:validateApprovedMedia(p.approvedMedia);
 if(specs===null||media===null)return null;
 for(const k of ["name","locality"]){if(typeof p[k]!=="string"||!(p[k] as string).trim()||(p[k] as string).length>120||/[<>@\r\n]/.test(p[k] as string))return null;}
 if(!finite(p.price,1)||!finite(p.rent)||!(p.tax===null||finite(p.tax))||!finite(p.carpet,1,1e8)||!finite(p.saleable,p.carpet,1e8)||!finite(p.deposit)||!finite(p.escalationPct,0,100)||!integer(p.escalationMonths,1,1200)||!integer(p.lockInMonths)||!integer(p.noticeMonths)||!integer(p.parking)||!integer(p.twoWheeler))return null;
 const start=date(p.leaseStart),end=date(p.leaseEnd);
 if(!start||!end||+end<+start||+end-+start>day*366*30||+addMonths(start,p.lockInMonths)>+end+day||+addMonths(start,p.noticeMonths)>+end+day)return null;
 // Construct explicitly; never return the caller's raw object.
 return {name:p.name as string,locality:p.locality as string,price:p.price,rent:p.rent,tax:p.tax as number|null,carpet:p.carpet,saleable:p.saleable,leaseStart:p.leaseStart as string,leaseEnd:p.leaseEnd as string,escalationPct:p.escalationPct,escalationMonths:p.escalationMonths,lockInMonths:p.lockInMonths,noticeMonths:p.noticeMonths,deposit:p.deposit,parking:p.parking,twoWheeler:p.twoWheeler,...(specs?{specifications:specs}:{}),...(media?{approvedMedia:media}:{})};
}
export function yields(p:Draft,price:number){if(!finite(price,1)||!finite(p.rent)||!finite(p.saleable,1,1e8)||!(p.tax===null||finite(p.tax)))return null;const annual=moneyRound(p.rent*12);return {annual,gross:annual/price*100,afterTax:p.tax===null?null:moneyRound(annual-p.tax)/price*100,afterTaxIncome:p.tax===null?null:moneyRound(annual-p.tax),psf:price/p.saleable};}
export function targetPrice(p:Draft,target:number){return finite(target,0.01,100)&&finite(p.rent)?moneyRound(p.rent*1200/target):null;}
export function cashflow(p:Draft,asOf:string){
 const start=date(p.leaseStart),end=date(p.leaseEnd),acq=date(asOf);if(!start||!end||!acq||+end<+start||+end-+start>day*366*30||!finite(p.rent)||!integer(p.escalationMonths,1,1200)||!finite(p.escalationPct,0,100))return null;
 const stop=+end+day;let cursor=+start,total=0,remaining=0;const years:Record<number,number>={},remainingYears:Record<number,number>={};let rent=p.rent,step=0;
 // Split at calendar-month, escalation and lease-year boundaries; calendar-day proration is illustrative.
 for(let i=0;cursor<stop&&i<2000;i++){
  const d=new Date(cursor);const nextMonth=+new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1));
  const days=(nextMonth-+new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)))/day;
  while(cursor>=+addMonths(start,(step+1)*p.escalationMonths)){step++;rent=moneyRound(rent*(1+p.escalationPct/100));if(!finite(rent))return null;}
  const y=Math.max(0,Math.floor(((d.getUTCFullYear()-start.getUTCFullYear())*12+d.getUTCMonth()-start.getUTCMonth())/12));
  const year=cursor<+addMonths(start,y*12)?Math.max(0,y-1):y;
  const boundary=Math.min(stop,nextMonth,+addMonths(start,(step+1)*p.escalationMonths),+addMonths(start,(year+1)*12));
  if(boundary<=cursor)return null;
  const amt=moneyRound(rent*(boundary-cursor)/day/days);total+=amt;years[year]=(years[year]||0)+amt;
  const rem=moneyRound(rent*Math.max(0,boundary-Math.max(cursor,+acq))/day/days);remaining+=rem;remainingYears[year]=(remainingYears[year]||0)+rem;
  cursor=boundary;
 }
 if(cursor<stop)return null;
 return {total:moneyRound(total),remaining:moneyRound(remaining),elapsed:moneyRound(total-remaining),years:Object.keys(years).map(k=>({year:Number(k)+1,amount:moneyRound(years[Number(k)]),remaining:moneyRound(remainingYears[Number(k)]||0)}))};
}
export function acquisition(price:number,stamp:number|null,registration:number|null,gst:number|null,other:number|null,ltv:number|null,rate:number|null,years:number|null){
 if(!finite(price,1)||!finite(ltv,0,100)||(rate!==null&&!finite(rate,0,100))||(years!==null&&!integer(years,1,50))||(ltv>0&&(rate===null||years===null))||[stamp,gst].some(v=>v!==null&&!finite(v,0,100))||[registration,other].some(v=>v!==null&&!finite(v)))return {valid:false,emi:null,total:null,equity:null};
 const principal=moneyRound(price*ltv/100),n=(years??1)*12,r=(rate??0)/1200;
 const emi=ltv===0?0:moneyRound(r===0?principal/n:principal*r/(-Math.expm1(-n*Math.log1p(r))));
 if(!finite(emi))return {valid:false,emi:null,total:null,equity:null};
 const total=stamp===null||registration===null||gst===null||other===null?null:moneyRound(price*(1+stamp/100+gst/100)+registration+other);
 return {valid:true,emi,total,equity:total===null?null:moneyRound(total-principal)};
}
export const SAMPLE:Draft={name:"Sample commercial office",locality:"Illustrative location",price:100000000,rent:600000,tax:200000,carpet:4000,saleable:5800,leaseStart:"2026-01-01",leaseEnd:"2030-12-31",escalationPct:10,escalationMonths:36,lockInMonths:36,noticeMonths:6,deposit:2400000,parking:5,twoWheeler:10};

export function scenarioMetrics(p:Draft,price:number,asOf:string,total:number|null,equity:number|null,emi:number|null){
 const rent=rentAtDate(p,asOf);if(rent===null||!finite(price,1))return null;
 const annual=moneyRound(rent*12),afterTax=p.tax===null?null:moneyRound(annual-p.tax);
 const validTotal=finite(total,1,5e12),validEquity=finite(equity,1,5e12),validEmi=finite(emi);
 return {rent,annual,gross:annual/price*100,afterTax:afterTax===null?null:afterTax/price*100,allInYield:validTotal?annual/total*100:null,monthlyAfterTaxAndEmi:afterTax===null||!validEmi?null:moneyRound(afterTax/12-emi),cashOnCash:afterTax===null||!validEmi||!validEquity?null:(afterTax-emi*12)/equity*100,priceDelta:moneyRound(price-p.price),priceDeltaPct:(price/p.price-1)*100};
}
