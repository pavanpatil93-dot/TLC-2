// Public reads only. Stored records, including disputed ones, remain available to staff.
export const columns = [
  ["Commercial Lease Inventory","A","AI","AF"],
  ["Commercial Resale Inventory","A","AH","AI"],
] as const;

export const ranges = columns.flatMap(([tab,...keys]) => keys.map(k => "'"+tab+"'!"+k+":"+k));
export const codeKey = (code: string) => String(code ?? '').trim().toUpperCase();

export function confirmedCodes(data: {values?: string[][]}[]): ReadonlySet<string> {
  if (!Array.isArray(data) || data.length !== ranges.length) throw Error('Incomplete inventory');
  const seen = new Set<string>(), confirmed = new Set<string>();
  for (let offset=0;offset<data.length;offset+=3) {
    const [ids,verification,availability] = data.slice(offset,offset+3).map((column,i)=>{
      const values = column.values;
      if (!Array.isArray(values) || values[0]?.[0] !== ['Unit ID','Verification Status','Inventory Status'][i])
        throw Error('Inventory columns changed');
      return values;
    });
    for (let i=1;i<ids.length;i++) {
      const code=codeKey(ids[i]?.[0]);
      if (!code) continue;
      if (seen.has(code)) { confirmed.delete(code); continue; }
      seen.add(code);
      if (verification[i]?.[0]?.trim()==='Confirmed / Verified' && availability[i]?.[0]?.trim()==='Available')
        confirmed.add(code);
    }
  }
  return confirmed;
}

export function cachedConfirmation(read:()=>Promise<ReadonlySet<string>>, now=Date.now) {
  let cached: ReadonlySet<string> | undefined;
  let until=0;
  let pending: Promise<ReadonlySet<string>> | undefined;
  return async () => {
    if (cached && now()<until) return cached;
    if (!pending) pending=read().then(result=>{
      cached=result;
      until=now()+120000;
      return result;
    }).finally(()=>{pending=undefined;});
    return pending;
  };
}
