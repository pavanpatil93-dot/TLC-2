/** Bounded JSON syntax walk before normal JSON.parse. Decoded object member names
 * are compared per object (including Unicode escapes). No data is retained.
 * HTTP body limit is separately enforced by the router. */
export class CrmStrictJsonError extends Error {
  constructor(readonly code:'DUPLICATE_JSON_KEY'|'INVALID_JSON'){super(code);}
}
export function assertUniqueJsonMembers(input:string):void{
  let i=0;
  const invalid=():never=>{throw new CrmStrictJsonError('INVALID_JSON');};
  const whitespace=()=>{while(i<input.length&&/[\x20\t\r\n]/.test(input[i]))i++;};
  function string():string{
    const start=i;
    if(input[i++]!=='"')return invalid();
    while(i<input.length){
      const ch=input[i++];
      if(ch==='"'){
        try{return JSON.parse(input.slice(start,i)) as string;}catch{return invalid();}
      }
      if(ch==='\\'){if(i>=input.length)return invalid();i++;}
    }
    return invalid();
  }
  function value(depth:number):void{
    if(depth>32)return invalid();
    whitespace();
    if(input[i]==='{'){
      i++;whitespace();const names=new Set<string>();
      if(input[i]==='}'){i++;return;}
      for(;;){
        whitespace();const name=string();
        if(names.has(name))throw new CrmStrictJsonError('DUPLICATE_JSON_KEY');
        names.add(name);whitespace();if(input[i++]!==':')return invalid();
        value(depth+1);whitespace();
        if(input[i]==='}'){i++;return;}if(input[i++]!==',')return invalid();
      }
    }
    if(input[i]==='['){
      i++;whitespace();if(input[i]===']'){i++;return;}
      for(;;){value(depth+1);whitespace();if(input[i]===']'){i++;return;}if(input[i++]!==',')return invalid();}
    }
    if(input[i]==='"'){string();return;}
    const match=/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(input.slice(i));
    if(!match)return invalid();i+=match[0].length;
  }
  value(0);whitespace();if(i!==input.length)return invalid();
}
