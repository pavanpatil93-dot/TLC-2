// Node loopback/authorized mount adapter. Caller owns server-wide timeouts, rate limits and auth.
export function createShortsConversionNodeHandler(service){
 return async(req,res)=>{
  let size=0,tooLarge=false,malformed=false;const chunks=[],headers=Object.create(null);
  for(let i=0;i<req.rawHeaders.length;i+=2){const k=req.rawHeaders[i].toLowerCase(),v=req.rawHeaders[i+1];if(Object.hasOwn(headers,k))malformed=true;else headers[k]=v}
  try{
   for await(const chunk of req){size+=chunk.length;if(size>4096){tooLarge=true;continue}chunks.push(chunk)}
   let body='';if(!tooLarge){try{body=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))}catch{malformed=true}}
   const r=await service.handle({method:req.method,target:req.url,headers,body,tooLarge,malformed});
   if(!res.destroyed){res.writeHead(r.status,r.headers);res.end(JSON.stringify(r.body))}
  }catch{if(!res.destroyed&&!res.headersSent){res.writeHead(503,{'content-type':'application/json','cache-control':'private, no-store','referrer-policy':'no-referrer'});res.end('{"error":"conversion-unavailable"}')}}
 }
}
