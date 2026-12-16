import {useLayoutEffect,useState} from 'react';
import {pageForScope,paginate,type PageCursor} from './publicPagination.js';
/** Scope changes reset synchronously before rendering; shrink clamps persist. */
export function useBoundedPage<T>(items:readonly T[],scope:string,size:number){
  const [cursor,setCursor]=useState<PageCursor>({scope,page:1});
  const page=paginate(items,pageForScope(cursor,scope),size);
  useLayoutEffect(()=>{
    if(cursor.scope!==scope||cursor.page!==page.page)setCursor({scope,page:page.page});
  },[scope,page.page,cursor.scope,cursor.page]);
  return {...page,setPage:(n:number)=>setCursor({scope,page:paginate(items,n,size).page})};
}
