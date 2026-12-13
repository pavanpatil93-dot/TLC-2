// Local, deterministic intake for common Pune broker WhatsApp messages.
// Do not assume area basis, location or transaction when not stated.
export function parseBrokerMessage(input:string):Record<string,string>{
 const text=input.replace(/[०-९]/g,c=>String('०१२३४५६७८९'.indexOf(c))).replace(/[*_~]/g,'').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\r/g,'');
 const a:Record<string,string>={};
 const val=(k:string,re:RegExp,group=1)=>{const m=text.match(re);if(m?.[group]?.trim())a[k]=m[group].trim().slice(0,200);};
 if(/\b(?:pre[\s-]?leased|preleased)\b/i.test(text))a.transaction='Pre-Leased Sale';
 else if(/\b(?:for sale|sale price|asking price|outright|resale)\b|विक्री|बिक्री/i.test(text)&&!/\b(?:for rent|for lease)\b/i.test(text))a.transaction='Sale';
 else if(/\b(?:for rent|for lease|monthly rent|rental|to let)\b|भाड्याने|किराये/i.test(text)&&!/\b(?:for sale|sale price)\b/i.test(text))a.transaction='Lease';
 if(/\b(?:shop|showroom|retail)\b|दुकान/i.test(text))a.type='Shop / Showroom';
 else if(/\b(?:warehouse|godown|industrial)\b|गोदाम/i.test(text))a.type='Warehouse / Industrial';
 else if(/\b(?:independent|commercial|standalone)\s+building\b/i.test(text))a.type='Commercial Building';
 else if(/\b(?:office|workstations?|plug\s*(?:&|and|n)\s*play)\b|ऑफिस|कार्यालय/i.test(text))a.type='Office';
 const localities=['Upper Koregaon Park','Koregaon Park','Kalyani Nagar','Viman Nagar','Vadgaon Sheri','Wagholi','Kharadi','Mundhwa','Keshav Nagar','Keshavnagar','Magarpatta','Hadapsar','Yerwada','Baner','Balewadi','Aundh','Hinjawadi','Hinjewadi','Shivajinagar','Wakad','Tathawade','Ravet','Pimpri','Chinchwad','NIBM','Undri','Camp','Bibwewadi','Manjri'];
 const loc=localities.find(l=>new RegExp('\\b'+l+'\\b','i').test(text));if(loc)a.location=loc;
 val('project',/(?:^|\n)\s*(?:project|building|property name)\s*[:=-]\s*([^\n,]+)/i);
 if(!a.project){const m=text.match(/\b(?:office|shop|showroom|space)\s+(?:(?:for\s+(?:rent|lease|sale)|available)\s+)?(?:in|at)\s+([^\n,;]{3,70})/i);if(m){let p=m[1].trim();if(loc)p=p.replace(new RegExp('\\s+'+loc+'\\s*$','i'),'').trim();if(p&&!/^\d/.test(p)&&p.toLowerCase()!==loc?.toLowerCase())a.project=p;}}
 val('unit',/\b(?:unit|office|shop|showroom)\s*(?:no\.?|number|#)\s*[:=-]?\s*([A-Z]*\d+[A-Z0-9-]*)\b/i);
 val('floor',/\b(\d{1,3}(?:st|nd|rd|th)?|ground|lower ground|upper ground|mezzanine|top)\s+floor\b/i);
 const area=(key:string,label:string)=>{let m=text.match(new RegExp('(?:'+label+')\\s*(?:area)?\\s*[:=\\-]?\\s*([\\d,.]+)\\s*(?:sq\\.?\\s*ft\\.?|sqft|sft)?','i'));if(!m)m=text.match(new RegExp('([\\d,.]+)\\s*(?:sq\\.?\\s*ft\\.?|sqft|sft)\\s*(?:'+label+')\\b','i'));if(m&&Number(m[1].replace(/,/g,''))>0)a[key]=m[1];};
 area('carpet','carpet|कार्पेट');area('built','built[ -]?up|bua');
 const amount='(?:₹|rs\\.?|inr)?\\s*([\\d,.]+\\s*(?:crores?|cr|lakhs?|lacs?|lac|k|l|लाख|करोड|कोटी)?)(?![\\d.])';
 const getAmount=(label:string)=>{const m=text.match(new RegExp('(?:'+label+')\\s*[:=\\-]?\\s*'+amount,'i'));if(!m)return '';const tail=text.slice((m.index||0)+m[0].length,(m.index||0)+m[0].length+35);if(/^\s*(?:\/|per|psf|sq\.?\s*ft|sqft)/i.test(tail)&&! /^\s*(?:\/\s*month|per\s*month)/i.test(tail))return '';return m[1].trim().replace(/लाख/g,' lakh').replace(/करोड|कोटी/g,' cr');};
 const rent=getAmount('monthly rent|current rent|rental income|rent|भाडे|किराया');
 const price=getAmount('asking price|sale price|price|किंमत|कीमत');
 if(a.transaction==='Pre-Leased Sale'){if(price)a.amount=price;if(rent)a.rent=rent;}
 else if(a.transaction==='Sale'&&price)a.amount=price;
 else if(a.transaction==='Lease'&&rent)a.amount=rent;
 else if(rent&&!price){a.transaction='Lease';a.amount=rent;}else if(price&&!rent){a.transaction='Sale';a.amount=price;}
 if(/\b(?:unfurnished|un-furnished)\b/i.test(text))a.furnishing='Unfurnished';
 else if(/\bsemi[\s-]?furnished\b/i.test(text))a.furnishing='Semi-Furnished';
 else if(/\bplug\s*(?:&|and|n)\s*play\b/i.test(text))a.furnishing='Plug & Play';
 else if(/\b(?:fully\s*furnished|furnished)\b/i.test(text))a.furnishing='Furnished';
 else if(/\bbare\s*shell\b/i.test(text))a.furnishing='Bare Shell';
 else if(/\bwarm\s*shell\b/i.test(text))a.furnishing='Warm Shell';
 val('deposit',/(?:security deposit|deposit)\s*[:=-]?\s*([^\n;]+)/i);
 val('maintenance',/(?:maintenance|CAM)\s*[:=-]\s*([^\n;]+)/i);
 val('parking',/\b(\d+\s*(?:covered\s*)?(?:car\s*)?park(?:ing|s)?(?:\s*spaces?)?)\b/i);
 val('seats',/\b(\d+)\s*(?:workstations?|seats?|seating|ws)\b/i);
 val('cabins',/\b(\d+)\s*(?:cabins?)\b/i);
 val('conference',/\b(\d+)\s*(?:conference rooms?|meeting rooms?)\b/i);
 val('possession',/\b(?:possession|available from|rent start)\s*[:=-]\s*([^\n;]+)/i);
 if(/\b(?:immediate possession|ready to move)\b/i.test(text))a.possession='Immediate';
 const duration=(key:string,label:string)=>{const m=text.match(new RegExp('(?:'+label+')\\s*[:=\\-]?\\s*(\\d+)\\s*(years?|yrs?|months?|mths?)','i'));if(m)a[key]=String(Number(m[1])*(/^(?:y)/i.test(m[2])?12:1));};
 duration('lockin','lock[ -]?in');duration('leaseTenure','lease tenure|agreement period|lease term');
 val('escalation',/\bescalation\s*[:=-]?\s*(\d+(?:\.\d+)?\s*%[^\n;]*)/i);
 val('tenant',/(?:^|\n)\s*tenant(?: name)?\s*[:=-]\s*([^\n;]+)/i);
 return a;
}
