import Link from "next/link";
import {publicPropertyPath} from "../lib/pune-landing-pages";
import type {PublicListing} from "../lib/public-inventory";
import {amountLabel,propertyPath,propertyCategory,projectPath,valueLabel} from "../lib/property-display";
export type DisplayProperty=PublicListing&{sample?:boolean;tag?:string;};
export const sampleProperties:DisplayProperty[]=[
 {id:"sample-office",projectName:"Example Business Centre",title:"Example Business Centre · Office 101",location:"Kharadi, Pune",type:"lease",assetType:"Office",floor:"10th floor",areaSqFt:1250,builtUpSqFt:1813,priceInr:125000,transaction:"lease",furnishing:"Furnished",description:"Furnished office · 20 workstations",sample:true,tag:"Office for lease"},
 {id:"sample-investment",projectName:"Example Commercial Plaza",title:"Example Commercial Plaza · Retail 02",location:"Viman Nagar, Pune",type:"resale",assetType:"Showroom",floor:"Ground floor",areaSqFt:2150,builtUpSqFt:3118,priceInr:45000000,transaction:"sale",description:"Showroom · Outright sale",sample:true,tag:"Outright sale"},
 {id:"sample-investment-2",projectName:"Example Investment Tower",title:"Example Investment Tower · Office A",location:"Kalyani Nagar, Pune",type:"resale",assetType:"Office",floor:"8th floor",areaSqFt:1800,builtUpSqFt:2610,priceInr:50000000,currentRentInr:250000,isPreLeased:true,yieldPct:6,transaction:"sale",description:"Pre-leased commercial office · Illustrative terms",sample:true,tag:"Pre-Leased Investment"},
 {id:"sample-underconstruction",projectName:"Example Future Business Park",title:"Example Future Business Park · Office B",location:"Kharadi, Pune",type:"resale",assetType:"Office",areaSqFt:950,builtUpSqFt:1425,priceInr:15500000,transaction:"sale",description:"Under-construction commercial office · Example only",isUnderConstruction:true,constructionStatus:"Under Construction",targetPossessionDate:"Not confirmed",sample:true,tag:"Under Construction"}
];
export default function PropertyCard({property}:{property:DisplayProperty;index?:number}){
 const project=property.projectName||property.title.split(" · ")[0];
 const category=propertyCategory(property);
 const price=amountLabel(property.priceInr,property.transaction);
 const area=valueLabel(property.areaSqFt);
 const message=(property.sample?"Design sample (not an actual listing): ":"")+"Property: "+project+" | "+property.location+" | "+category+" | "+price+" | Carpet: "+area+(property.carpetEstimated?" (estimated)":"");
 const link=property.sample?"":"https://theleasingcompany.in"+(publicPropertyPath(property)||propertyPath(property.id));
 const shareUrl="https://wa.me/?text="+encodeURIComponent(message+(link?"\n\nView property details: "+link+"\n\nThe Leasing Company | +91 9766880099":""));
 return <article className="property-card refined-card">
  <div className="property-media image-surface" style={{background:"#e8edf0",display:"grid",placeItems:"center",minHeight:96}}>
   <span className="media-pill">{property.sample?"DESIGN SAMPLE":category.toUpperCase()}</span>
   <span style={{color:"#475569",fontSize:13}}>Property photo unavailable</span>
  </div>
  <div className="property-content">
   <div className="property-top"><span className="status">{property.sample?"Example · Not available":"Confirm availability with TLC"}</span></div>
   <h3><Link href={propertyPath(property.id)}>{project}</Link></h3>
   <div className="location">{property.location}</div>
   <div className="property-specs">
    <div><small>{property.transaction==="lease"?"MONTHLY RENT":"ASKING PRICE"}</small><strong>{price}</strong></div>
    <div><small>{property.carpetEstimated?"EST. CARPET AREA":"CARPET AREA"}</small><strong>{area}</strong></div>
   </div>
   <div className="property-meta">
    <span>{property.assetType||category}</span>
    {property.furnishing&&!property.furnishingIsStandard?<span>{property.furnishing}</span>:null}
    {property.builtUpSqFt?<span>{valueLabel(property.builtUpSqFt)} {property.builtUpEstimated?"est. ":""}built-up</span>:null}
    {property.isUnderConstruction?<span>Under Construction{property.targetPossessionDate&&property.targetPossessionDate!=="Not confirmed"?" · Possession: "+property.targetPossessionDate:""}</span>:null}
    {property.isPreLeased&&property.yieldPct?<span>{property.yieldPct.toFixed(2)}% gross yield</span>:null}
   </div>
   <div className="property-project-link"><Link href={projectPath(project,property.location)}>View project →</Link></div>
   <div className="property-actions"><Link href={propertyPath(property.id)}>View details</Link><a href={shareUrl} target="_blank" rel="noopener noreferrer" className="primary" aria-label={"Share "+project+" on WhatsApp"} title="Share on WhatsApp"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32"><path fill="#25D366" d="M16 2a14 14 0 0 0-12 21L2 30l7-2A14 14 0 1 0 16 2Z"/><path fill="white" d="M10 8c-2 0-3 3-2 5 2 6 7 10 13 11 3 0 4-3 3-4l-5-2-2 2c-3-1-5-3-6-6l2-2-2-4Z"/></svg></a></div>
  </div>
 </article>
}
