import React from 'react';
import {createRoot} from 'react-dom/client';
import {TlcProvider,useTlcStore} from './src/store/useTlcStore';
import {TlcWorkspaceRouter} from './src/App';
import './src/index.css';
function Harness(){const {setRoute}=useTlcStore();return <><button type="button" onClick={()=>setRoute('matcher')}>Fixture open legacy matcher</button><TlcWorkspaceRouter/></>;}
createRoot(document.getElementById('root')!).render(<TlcProvider><Harness/></TlcProvider>);
