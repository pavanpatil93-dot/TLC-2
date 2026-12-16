import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PropertyUploadScreen} from '../../src/screens/PropertyUploadScreen';
import {refresh} from './dev03-upload-store';
function Fixture(){
  const [notice,setNotice]=useState('');
  useEffect(()=>{const listener=(event:Event)=>setNotice((event as CustomEvent<string>).detail);
    window.addEventListener('fixture-notice',listener);void refresh();
    return ()=>window.removeEventListener('fixture-notice',listener);
  },[]);
  return <><div role="status" data-testid="fixture-notice">{notice}</div><PropertyUploadScreen onOpenProperty={()=>{}}/></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
