export type ListingProject={id:string;division:string;officialName:string;locality:string;developerName:string;publicationState?:string};
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();
export function eligibleForIntake(p:ListingProject){
  return p.division==='Commercial'&&(!p.publicationState||['Published','Active'].includes(p.publicationState))&&(!p.id.startsWith('TLC-PRJ-DRAFT-')||p.publicationState==='Published');
}
export function matchPlace(text:string,projects:readonly ListingProject[],locations:readonly string[],existing:string){
  if(!text.trim()||text.length>6000)return null;
  const words=' '+norm(text)+' ';
  const contains=(s:string)=>!!s&&words.includes(' '+s+' ');
  const names=new Set(locations.map(norm));
  // Remove longer locality phrases before testing their shorter neighbours.
  let remaining=words;
  const areas=locations.slice().sort((a,b)=>b.length-a.length).filter(x=>{
    const phrase=' '+norm(x)+' ';
    if(!remaining.includes(phrase))return false;
    remaining=remaining.split(phrase).join(' ');
    return true;
  });
  if(areas.length>1||(areas.length&&existing&&norm(existing)!==norm(areas[0])))return null;
  const area=areas[0]||existing;
  const candidates=projects.filter(p=>{
    if(!eligibleForIntake(p))return false;
    const name=norm(p.officialName);
    return name.length>=5&&/\p{L}/u.test(name)&&!names.has(name)&&contains(name);
  });
  if(candidates.length){
    const matches=candidates.filter(p=>!area||norm(area)===norm(p.locality));
    if(matches.length!==1||candidates.some(p=>norm(p.officialName)!==norm(matches[0].officialName)))return null;
    const project=matches[0];
    const location=locations.find(x=>norm(x)===norm(project.locality));
    return location?{project,location}:null;
  }
  return !existing&&areas.length===1?{project:null,location:areas[0]}:null;
}
export function listingCopy(kind:string,transaction:string,location:string,building:string,carpet:number,built:number){
  if(!['Office','Shop','Showroom'].includes(kind)||!location||!Number.isFinite(carpet)||carpet<=0)return '';
  const offer=transaction==='Lease'?'for lease':transaction==='Pre-Leased'?'for sale with a tenant in place':'for sale';
  const place=building&&!/@|https?:|\d{7}/i.test(building)?' at '+building:'';
  const area=(n:number)=>n.toLocaleString('en-IN',{maximumFractionDigits:2})+' sq ft';
  return kind+' '+offer+place+' in '+location+', Pune.\n'+area(carpet)+' carpet area'+
    (Number.isFinite(built)&&built>=carpet?' · '+area(built)+' built-up area':'')+
    '.\nContact The Leasing Company for availability and a site visit.';
}
