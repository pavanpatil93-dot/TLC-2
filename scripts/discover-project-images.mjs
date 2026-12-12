// Run with Node 22+. Input JSON: {projects:[{id,name,locality}],files:[{id,title}]}.
// Filename and Commons hits are leads only. Never upload a candidate automatically.
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const {projects,files=[]}=JSON.parse(readFileSync(0,'utf8'));
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const out=[];
for(const p of projects.slice(0,5)){
  const name=norm(p.name?.split(',')[0]);
  if(name.length<4)continue;
  const drive=files.filter(f=>/\.(jpe?g|png|webp|pdf)$/i.test(f.title)
    && !/agreement|aadhaar|invoice|index 2|receipt|bill|kyc/i.test(f.title)
    && (' '+norm(f.title)+' ').includes(' '+name+' ')).map(f=>f.id);
  const result={id:p.id,drive,commons:[],state:'review'};
  if(!process.argv.includes('--offline')){
    const url=new URL('https://commons.wikimedia.org/w/api.php');
    url.search=new URLSearchParams({action:'query',format:'json',generator:'search',gsrnamespace:'6',
      gsrsearch:'"'+name+'" Pune',gsrlimit:'5',prop:'imageinfo',iiprop:'url|extmetadata|sha1|mime',
      iiextmetadatafilter:'LicenseShortName|LicenseUrl|Artist'});
    try{
      const res=await fetch(url,{headers:{'User-Agent':'TLCMediaDiscovery/1.0 (https://www.theleasingcompany.in)'},signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error('HTTP '+res.status);
      const body=await res.json();
      if(body.error)throw Error(body.error.code);
      for(const page of Object.values(body.query?.pages||{})){
        const i=page.imageinfo?.[0],license=i?.extmetadata?.LicenseShortName?.value;
        if(!i||!['image/jpeg','image/png','image/webp'].includes(i.mime)||!license)continue;
        if(!/^https:\/\/commons\.wikimedia\.org\//.test(i.descriptionurl))continue;
        result.commons.push({source:i.descriptionurl,license,sha1:i.sha1});
      }
    }catch(e){result.error=e.message;}
    await delay(1200);
  }
  out.push(result);
}
console.log(JSON.stringify(out));
