import type { GeographyGroup } from './publicGeography';

/** A local, north-up coordinate plot. No external tiles, geocoding, or fabricated positions. */
export function buildRecordedPlot(groups: readonly GeographyGroup[]) {
  const points = groups.flatMap(group => {
    const c = group.coordinates;
    if (group.locationStatus !== 'recorded' || !c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) ||
      c.latitude < 17.5 || c.latitude > 19.5 || c.longitude < 72.5 || c.longitude > 75.5) return [];
    const x = c.longitude * Math.PI / 180;
    const y = Math.log(Math.tan(Math.PI / 4 + c.latitude * Math.PI / 360));
    return [{group, x, y}];
  });
  if (!points.length) return [];
  const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  const span=Math.max(maxX-minX,maxY-minY,0.002);
  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  const cells=new Map<string,{key:string;x:number;y:number;groups:GeographyGroup[]}>();
  for(const p of points){
    const x=50+(p.x-centerX)/span*80,y=50-(p.y-centerY)/span*80;
    // Group nearby points to keep touch targets selectable even at phone widths.
    const key=Math.round(x/16)+':'+Math.round(y/16);
    const cell=cells.get(key);
    if(cell){
      const n=cell.groups.length;
      cell.x=(cell.x*n+x)/(n+1);cell.y=(cell.y*n+y)/(n+1);cell.groups.push(p.group);
    }else cells.set(key,{key,x,y,groups:[p.group]});
  }
  return [...cells.values()];
}
