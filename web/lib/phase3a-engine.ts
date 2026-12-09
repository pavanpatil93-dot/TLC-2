// Generic, public-safe Phase 3A calculator. All actual property records remain server-side.
export type Draft = {name:string;locality:string;price:number;rent:number;tax:number|null;carpet:number;saleable:number;leaseStart:string;leaseEnd:string;escalationPct:number;escalationMonths:number;lockInMonths:number;noticeMonths:number;deposit:number;parking:number;twoWheeler:number};
const keys=["name","locality","price","rent","tax","carpet","saleable","leaseStart","leaseEnd","escalationPct","escalationMonths","lockInMonths","noticeMonths","deposit","parking","twoWheeler"];
const finite=(n:unknown,min=0,max=1e12):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
const integer=(n:unknown,min=0,max=1200):n is number=>finite(n,min,max)&&Number.isInteger(n);
export const moneyRound=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export function date(s:unknown):Date|null {if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const d=new Date(s+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?d:null;}
export function addMonths(d:Date,n:number){const t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n,1));const last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();t.setUTCDate(Math.min(d.getUTCDate(),last));return t;}
const day=86400000;
export function validateDraft(input:unknown):Draft|null {
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const p=input as Record<string,unknown>;
 if(Object.keys(p).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(p,k)))return null;
 for(const k of ["name","locality"]){if(typeof p[k]!=="string"||!(p[k] as string).trim()||(p[k] as string).length>120||/[<>@\r\n]/.test(p[k] as string))return null;}
 if(!finite(p.price,1)||!finite(p.rent)||!(p.tax===null||finite(p.tax))||!finite(p.carpet,1,1e8)||!finite(p.saleable,p.carpet,1e8)||!finite(p.deposit)||!finite(p.escalationPct,0,100)||!integer(p.escalationMonths,1,1200)||!integer(p.lockInMonths)||!integer(p.noticeMonths)||!integer(p.parking)||!integer(p.twoWheeler))return null;
 const start=date(p.leaseStart),end=date(p.leaseEnd);
 if(!start||!end||+end<+start||+end-+start>day*366*30)return null;
 // Construct explicitly; never return the caller's raw object.
 return {name:p.name as string,locality:p.locality as string,price:p.price,rent:p.rent,tax:p.tax as number|null,carpet:p.carpet,saleable:p.saleable,leaseStart:p.leaseStart as string,leaseEnd:p.leaseEnd as string,escalationPct:p.escalationPct,escalationMonths:p.escalationMonths,lockInMonths:p.lockInMonths,noticeMonths:p.noticeMonths,deposit:p.deposit,parking:p.parking,twoWheeler:p.twoWheeler};
}
export function yields(p:Draft,price:number){if(!finite(price,1))return null;const annual=moneyRound(p.rent*12);return {annual,gross:annual/price*100,afterTax:p.tax===null?null:moneyRound(annual-p.tax)/price*100,afterTaxIncome:p.tax===null?null:moneyRound(annual-p.tax),psf:price/p.saleable};}
export function targetPrice(p:Draft,target:number){return finite(target,0.01,100)?moneyRound(p.rent*1200/target):null;}
export function cashflow(p:Draft,asOf:string){
 const start=date(p.leaseStart),end=date(p.leaseEnd),acq=date(asOf);if(!start||!end||!acq||+end<+start||!integer(p.escalationMonths,1,1200)||!finite(p.escalationPct,0,100))return null;
 const stop=+end+day;let cursor=+start,total=0,remaining=0;const years:Record<number,number>={};let rent=p.rent,step=0;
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
  remaining+=moneyRound(rent*Math.max(0,boundary-Math.max(cursor,+acq))/day/days);
  cursor=boundary;
 }
 if(cursor<stop)return null;
 return {total:moneyRound(total),remaining:moneyRound(remaining),years:Object.keys(years).map(k=>({year:Number(k)+1,amount:moneyRound(years[Number(k)])}))};
}
export function acquisition(price:number,stamp:number|null,registration:number|null,gst:number|null,other:number|null,ltv:number|null,rate:number|null,years:number|null){
 if(!finite(price,1)||!finite(ltv,0,100)||!finite(rate,0,100)||!integer(years,1,50)||[stamp,gst].some(v=>v!==null&&!finite(v,0,100))||[registration,other].some(v=>v!==null&&!finite(v)))return {valid:false,emi:null,total:null,equity:null};
 const principal=price*ltv/100,n=years*12,r=rate/1200;
 const emi=moneyRound(r===0?principal/n:principal*r/(-Math.expm1(-n*Math.log1p(r))));
 if(!finite(emi))return {valid:false,emi:null,total:null,equity:null};
 const total=stamp===null||registration===null||gst===null||other===null?null:moneyRound(price*(1+stamp/100+gst/100)+registration+other);
 return {valid:true,emi,total,equity:total===null?null:moneyRound(total-principal)};
}
export const SAMPLE:Draft={name:"Sample commercial office",locality:"Illustrative location",price:100000000,rent:600000,tax:200000,carpet:4000,saleable:5800,leaseStart:"2026-01-01",leaseEnd:"2030-12-31",escalationPct:10,escalationMonths:36,lockInMonths:36,noticeMonths:6,deposit:2400000,parking:5,twoWheeler:10};
