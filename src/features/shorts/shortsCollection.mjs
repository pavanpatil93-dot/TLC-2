export function createScopedShortsLoader(loader,scope){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 if(typeof loader!=='function'||!scope||!['property','project','broker','developer'].includes(scope.type)||!id(scope.publicRef))throw Error('invalid-collection-scope');
 const {type,publicRef}=scope;
 return async(query,signal)=>{
  // Feed already applies filter-bound encrypted pagination; don't locally
  // invent membership or reuse cursors from another collection.
  const page=await loader({...query,associationType:type,publicRef},signal);
  if(!page||!Array.isArray(page.items)||!page.items.every(x=>Array.isArray(x?.associations)&&x.associations.some(a=>a?.type===type&&a.publicRef===publicRef)))throw Error('shorts-collection-unavailable');
  return page;
 };
}
