// Local deterministic fallback: no network, no AI provider, no persistence.
export function parsePrivateIntakeText(text,kind) {
  if(typeof text!=="string"||!text.trim()||text.length>12000)throw Error("Invalid intake text");
  if(!["listing","requirement","project","contact"].includes(kind))throw Error("Choose record type");
  if(/(?:\b(?:residential|apartment|villa|flat|bungalow)\b|फ्लॅट|अपार्टमेंट|निवासी)/iu.test(text))throw Error("Commercial intake only");
  const source={id:"text-1",kind:"text",text};
  const fields={}, evidence={};
  const digits=s=>s.replace(/[०-९]/g,d=>String("०१२३४५६७८९".indexOf(d)));
  const put=(key,value,quote)=>{if(value!==null){fields[key]=value;evidence[key]={sourceId:source.id,quote};}};
  const pick=(key,pattern,convert=x=>x.trim())=>{
    const matches=[...text.matchAll(pattern)];
    if(matches.length!==1)return;
    const value=convert(matches[0][1],matches[0][2]);if(value!==null)put(key,value,matches[0][0]);
  };
  const amount=(raw,unit)=>{const n=Number(digits(raw).replace(/,/g,""));const u=(unit||"").toLowerCase();const mult=/^(cr|crore|कोटी|करोड़)$/.test(u)?1e7:/^(l|lac|lakh|लाख)$/.test(u)?1e5:/^(k|thousand|हजार|हज़ार)$/.test(u)?1e3:1;const v=n*mult;return Number.isFinite(v)&&v>0&&v<=1e12?v:null;};
  const num="([0-9०-९][0-9०-९,]*(?:\\.[0-9०-९]+)?)";
  const money="\\s*[:=]?\\s*(?:₹|rs\\.?\\s*)?"+num+"\\s*(cr|crore|कोटी|करोड़|lakh|lac|लाख|thousand|हजार|हज़ार|k|l)?(?=$|[\\s,;\\n])";
  for(const [key,label] of [["rent","monthly rent|rent|भाडे|भाडं|किराया"],["salePrice","sale price|selling price|विक्री किंमत|बिक्री मूल्य"],["deposit","deposit|डिपॉझिट|जमानत"],["maxBudget","budget|बजेट|बजट"]]){
    pick(key,new RegExp("(?:^|[\\s,;])(?:"+label+")"+money,"giu"),amount);
  }
  const area="\\s*[:=]?\\s*"+num+"\\s*(?:sq\\.?\\s*ft\\.?|sqft|चौ\\.?\\s*फु\\.?|वर्ग फुट)?(?=$|[\\s,;\\n])";
  pick("carpetArea",new RegExp("(?:^|[\\s,;])(?:carpet area|carpet|कार्पेट)"+area,"giu"),amount);
  pick("builtUpArea",new RegExp("(?:^|[\\s,;])(?:built[- ]?up area|built[- ]?up|बिल्ट अप)"+area,"giu"),amount);
  pick("contactPhone",/(?:^|[\s,;])(?:mobile|contact phone|phone|मोबाईल|मोबाइल|संपर्क)\s*[:=]?\s*((?:\+91[ -]?)?[0-9०-९]{10})(?![0-9०-९])/giu,x=>digits(x).replace(/[ -]/g,""));
  for(const [key,label] of [["project","project|building|प्रोजेक्ट|बिल्डिंग"],["location","location|area location|ठिकाण|स्थान"],["unitNo","unit no\\.?|office no\\.?|युनिट नं\\.?|ऑफिस नं\\.?"],["contactName","contact name|संपर्क नाव|संपर्क नाम"],["developer","developer|विकासक"]]){
    pick(key,new RegExp("(?:^|[\\n;])[ \\t]*(?:"+label+")\\s*[:=]\\s*([^\\n;]{1,120})","giu"));
  }
  const enumPick=(key,variants)=>{
    const hits=variants.flatMap(([value,regex])=>[...text.matchAll(regex)].map(m=>({value,quote:m[0]})));
    const distinct=new Set(hits.map(h=>h.value));if(distinct.size===1)put(key,hits[0].value,hits[0].quote);
  };
  enumPick("assetType",[["Office",/\boffice(?: space)?\b|ऑफिस|कार्यालय/giu],["Shop",/\bshop\b|दुकान/giu],["Showroom",/\bshowroom\b|शोरूम/giu],["Warehouse",/\bwarehouse\b|गोदाम/giu]]);
  enumPick("transaction",[["Lease",/\b(?:for lease|for rent|on rent)\b|भाड्याने|किराये पर/giu],["Resale",/\b(?:for sale|resale)\b|विक्रीसाठी|बिक्री के लिए/giu],["Pre-Leased",/\bpre[- ]leased\b/giu]]);
  enumPick("furnishing",[["Fully Furnished",/\bfully furnished\b|पूर्ण फर्निश्ड/giu],["Semi-Furnished",/\bsemi[- ]furnished\b/giu],["Warm Shell",/\bwarm shell\b/giu],["Bare Shell",/\bbare shell\b/giu],["Unfurnished",/\bunfurnished\b/giu]]);
  return {raw:{records:[{kind,vertical:"Commercial",fields,evidence,media:[]}]},sources:[source]};
}
