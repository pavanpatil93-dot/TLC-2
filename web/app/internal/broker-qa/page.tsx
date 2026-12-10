import type {Metadata} from "next";
import {notFound} from "next/navigation";
import BrokerFinder from "../../broker/broker-finder";
import {brokerCatalog} from "../../../lib/broker-catalog";
import {publicPayloadDigest} from "../../../lib/publication-approval";
import type {PublicListing} from "../../../lib/public-inventory";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Synthetic broker browser QA",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{ref?:string}>}){
 // Local CI only. Never permit synthetic listing data on Vercel.
 if(process.env.VERCEL||process.env.VERCEL_ENV!=="preview"||process.env.TLC_BROKER_LOCAL_QA!=="true")notFound();
 const base:PublicListing={id:"Commercial Lease Inventory:QA-1",title:"Synthetic Alpha Office",projectName:"Synthetic Alpha Office",location:"Example East",type:"lease",transaction:"lease",assetType:"Office",areaSqFt:1000,builtUpSqFt:1450,priceInr:100000,description:"",furnishing:"Warm shell"};
 const rows:PublicListing[]=[base,{...base,id:"Commercial Resale Inventory:QA-2",title:"Synthetic Beta Retail",projectName:"Synthetic Beta Retail",location:"Example West",type:"resale",transaction:"sale",assetType:"Shop",areaSqFt:600,builtUpSqFt:900,priceInr:10000000,furnishing:"Fully furnished",isPreLeased:true,currentRentInr:60000},{...base,id:"Residential Rentals:QA-3",title:"Synthetic Gamma Home",projectName:"Synthetic Gamma Home",location:"Example East",type:"residential",transaction:"lease",assetType:"2 BHK",areaSqFt:850,builtUpSqFt:null,priceInr:35000,furnishing:"Semi furnished"}];
 const now=Date.now();
 const grants=rows.map(r=>({property_key:r.id,payload_sha256:publicPayloadDigest(r),expires_at:new Date(now+86400000).toISOString(),revoked_at:null}));
 const params=await searchParams;
 return <BrokerFinder listings={brokerCatalog(rows,grants,now)} status="ready" initialRef={typeof params.ref==="string"?params.ref:""} synthetic/>;
}
