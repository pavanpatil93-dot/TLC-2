const sqft = /^(?:sq\.?\s*(?:ft|feet)\.?|square feet|sft|ft²|चौ\.?\s*(?:फूट|फीट|फुट)|वर्ग\s*(?:फुट|फूट|फीट))$/iu;
const months = /^(?:months?|mos?|महीने|महिने|महिना|महीना)$/iu;
const rules: [string,RegExp,RegExp,number][] = [
  ['carpet',/^(?:carpet|कार्पेट)(?: area| एरिया| क्षेत्रफळ)?$/iu,sqft,9999999],
  ['built',/^(?:built[ -]?up|बिल्ट[ -]?अप)(?: area| एरिया| क्षेत्रफळ)?$/iu,sqft,9999999],
  ['saleable',/^(?:sale?able|सेलेबल)(?: area| एरिया)?$/iu,sqft,9999999],
  ['seats',/^(?:work[ -]?stations?|seats?|वर्कस्टेशन|सीट्स|सीट)$/iu,/^(?:$|seats?|work[ -]?stations?|pax|सीट्स|सीट)$/iu,9999],
  ['cabins',/^(?:cabins?|केबिन|कैबिन|केबिन्स)$/iu,/^(?:$|cabins?|केबिन|कैबिन|केबिन्स)$/iu,999],
  ['washrooms',/^(?:washrooms?|toilets?|वॉशरूम|शौचालय)$/iu,/^(?:$|washrooms?|toilets?|वॉशरूम|शौचालय)$/iu,999],
  ['tenure',/^(?:lease tenure|tenure|करार कालावधी|अवधि)$/iu,months,600],
  ['lock',/^(?:lock[ -]?in|लॉक[ -]?इन)$/iu,months,600],
  ['free',/^(?:rent[ -]?free|भाडेमुक्त|किराया मुक्त)$/iu,/^(?:days?|दिवस|दिन)$/iu,365],
  ['power',/^(?:power(?: load)?|पॉवर लोड)$/iu,/^(?:kw|kva|किलोवॅट|किलोवाट)$/iu,99999],
  ['height',/^(?:ceiling height|उंची|ऊंचाई)$/iu,/^(?:ft|feet|फुट|फूट|फीट)$/iu,999],
];

export function extractUnitSpecs(text:string):Record<string,string>{
  const values=new Map<string,string>();
  const conflicts=new Set<string>();
  if(text.length>6000)return {};
  for(const part of text.replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406)).split(/[\n;|•]+|,(?!\d{3}(?:\D|$))/u)){
    const line=part.trim().replace(/\s+/g,' ');
    const m=/^([^\d]*?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?([^\d]*)$/u.exec(line);
    if(!m||/^[^\d]*[-–—]\s*\d/.test(line)||line.length>150)continue;
    const before=m[1].trim().replace(/[:=]$/,'').trim();
    const after=m[4].trim();
    const number=Number(m[2].replace(/,/g,'')+'.'+(m[3]||'0'));
    for(const [key,label,unit,max] of rules){
      if(number<=0||number>max||(!Number.isInteger(number)&&unit!==sqft&&!['power','height'].includes(key)))continue;
      const reversed=!m[1]&&after.split(' ').some((_,i,words)=>
        unit.test(words.slice(0,i).join(' '))&&label.test(words.slice(i).join(' ')));
      if(!(label.test(before)&&unit.test(after))&&!reversed)continue;
      if(values.has(key)&&values.get(key)!==String(number))conflicts.add(key);
      values.set(key,String(number));
    }
  }
  for(const key of conflicts)values.delete(key);
  return Object.fromEntries(values) as Record<string,string>;
}

// Only explicit totals. Never infer price from area, unit rates or unlabelled numbers.
export function extractOfferTerms(text:string):Record<string,string>{
  if(text.length>6000||/confidential|private|on\s*request|do not share|गोपनीय|मागणीनुसार|अनुरोध पर|\bpor\b/i.test(text))return {};
  const suggestions=new Map<string,string>();
  const blocked=new Set<string>();
  const labels:[string,RegExp][]=[
    ['rent',/^(?:monthly rent|rent|मासिक किराया|किराया|मासिक भाडे|भाडे|भाडं)$/iu],
    ['currentRent',/^(?:current (?:monthly )?rent|passing rent|वर्तमान किराया|सध्याचे भाडे)$/iu],
    ['sale',/^(?:sale price|asking price|selling price|price|विक्री किंमत|बिक्री मूल्य|कीमत|किंमत)$/iu],
    ['depositMonths',/^(?:security deposit|deposit|डिपॉझिट|डिपॉजिट|जमा)$/iu],
  ];
  for(const raw of text.replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406)).split(/[\n;|•]+/u)){
    const line=raw.trim().replace(/\s+/g,' ');
    const pair=/^([^₹\d:=]+?)(?:\s*[:=]\s*|\s+|(?=₹))(?=(?:₹|rs\.?|inr|\d))(.+)$/iu.exec(line);
    if(!pair)continue;
    const key=labels.find(([,pattern])=>pattern.test(pair[1]))?.[0];
    if(!key)continue;
    let value='';
    if(key==='depositMonths'){
      const m=/^([1-9]|1\d|2[0-4])\s*(?:months?|महिने|महीने|महिना|महीना)(?: rent)?$/iu.exec(pair[2]);
      if(m)value=m[1]+' months';
    }else{
      const total=key==='sale'?pair[2]:pair[2].replace(/\s*(?:\/\s*(?:month|mo|माह|महिना)|per month|monthly|p\.?m\.?)$/iu,'');
      const m=/^(?:₹|rs\.?|inr)?\s*((?:[1-9]\d?)(?:,\d{2})+,\d{3}|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*|0)(?:\.(\d{1,2}))?\s*(k|thousand|हजार|l|lacs?|lakhs?|लाख|लक्ष|cr|crores?|करोड़|करोड)?$/iu.exec(total);
      if(m){
        const unit=m[3]||'';
        const factor=!unit?1:/^(k|thousand|हजार)$/iu.test(unit)?1000:/^(cr|crores?|करोड़|करोड)$/iu.test(unit)?10000000:100000;
        const rupees=(Number(m[1].replace(/,/g,''))*100+Number((m[2]||'').padEnd(2,'0')))*factor/100;
        if(Number.isSafeInteger(rupees)&&rupees>0&&rupees<=999999999999&&
          (unit||rupees>=1000)&&!(factor===1&&/^[6-9]\d{9}$/.test(String(rupees))))value=String(rupees);
      }
    }
    if(!value||(suggestions.has(key)&&suggestions.get(key)!==value))blocked.add(key);
    else suggestions.set(key,value);
  }
  for(const key of blocked)suggestions.delete(key);
  return Object.fromEntries(suggestions);
}
