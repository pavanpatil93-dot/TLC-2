import { useEffect, useLayoutEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SmartFilterCriteria } from '../types/tlc.js';
import { isPublicSearchPath, makePublicSearchSnapshot, mayUpdatePublicSearchHash, publicSearchLink, readPublicSearch, restoredPublicFilter, serializePublicSearch, type PublicSearchTransaction } from './publicSearchUrl.js';

interface Options {
  isStaff:boolean;
  filter:SmartFilterCriteria;
  propertyType:string;
  transaction:PublicSearchTransaction;
  setFilter:Dispatch<SetStateAction<SmartFilterCriteria>>;
  setPropertyType:Dispatch<SetStateAction<string>>;
  setTransaction:Dispatch<SetStateAction<PublicSearchTransaction>>;
}
/** Keep only structured public controls in the current browser entry.
 * A fragment is not sent to the server; existing referral query is untouched.
 * Filter changes replace the current entry, not one history entry per click.
 */
export function usePublicSearchUrl({isStaff,filter,propertyType,transaction,setFilter,setPropertyType,setTransaction}:Options) {
  const snapshot=useMemo(()=>makePublicSearchSnapshot(filter,propertyType,transaction),[filter,propertyType,transaction]);
  const encoded=serializePublicSearch(snapshot);
  const pending=useRef<string|null>(null);
  useLayoutEffect(()=>{
    if(isStaff || typeof window==='undefined')return;
    const restore=(fromPop:boolean)=>{
      if(!isPublicSearchPath(window.location.pathname))return;
      const hash=window.location.hash;
      const parsed=readPublicSearch(hash);
      if(!parsed && (!fromPop || hash))return;
      const next=parsed ?? makePublicSearchSnapshot({},'All','All');
      pending.current=serializePublicSearch(next);
      setFilter(restoredPublicFilter(next));
      setPropertyType(next.propertyType);
      setTransaction(next.transaction);
    };
    restore(false);
    const onPop=()=>restore(true);
    window.addEventListener('popstate',onPop);
    return ()=>{pending.current=null;window.removeEventListener('popstate',onPop);};
  },[isStaff,setFilter,setPropertyType,setTransaction]);
  useEffect(()=>{
    if(isStaff || typeof window==='undefined')return;
    if(pending.current!==null){
      if(pending.current!==encoded)return;
      pending.current=null;
    }
    const {pathname,search,hash}=window.location;
    if(!mayUpdatePublicSearchHash(pathname,hash)||hash===encoded)return;
    try{window.history.replaceState(window.history.state,'',pathname+search+encoded);}catch{/* history may be restricted */}
  },[isStaff,encoded,filter]);
  return isStaff?'':publicSearchLink(snapshot);
}
