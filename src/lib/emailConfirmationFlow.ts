import { parseEmailHashCallback, VERIFY_CALLBACK_PATH } from './authCallback';
export type ConfirmationState='ready'|'submitting'|'confirmed'|'unconfirmed'|'cancelled'|'invalid';
type BrowserLocation={pathname:string;search:string;hash:string};
type BrowserOptions={location:BrowserLocation;replaceUrl:(path:string)=>void;fetcher?:typeof fetch};
// One controller per callback visit. Credential held in closure only, never state/storage.
export function prepareEmailConfirmation(options:BrowserOptions) {
  let command=parseEmailHashCallback(options.location.pathname,options.location.search,options.location.hash);
  let state:ConfirmationState=command?'ready':'invalid';
  let disposed=false;
  let pending:Promise<ConfirmationState>|null=null;
  const scrub=()=>options.replaceUrl(VERIFY_CALLBACK_PATH);
  try{scrub();}catch{command=null;state='invalid';}
  const clear=()=>{command=null;};
  return {
    state:()=>state,
    confirm(explicitConsent:boolean):Promise<ConfirmationState>{
      if(disposed||!explicitConsent)return Promise.resolve(state);
      if(pending)return pending;
      if(state!=='ready'||!command)return Promise.resolve(state);
      const payload=command;clear();state='submitting';
      pending=(async()=>{
        try{
          const response=await (options.fetcher??fetch)('/api/auth/verify-email/confirm',{
            method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
            headers:{'Content-Type':'application/json','X-Requested-With':'TLC-Email-Confirmation'},
            body:JSON.stringify(payload),
          });
          const result=await response.json().catch(()=>null);
          if(!disposed)state=response.status===200&&result?.ok===true&&result?.code==='EMAIL_CONFIRMED'?'confirmed':'unconfirmed';
        }catch{if(!disposed)state='unconfirmed';}
        return state;
      })();
      return pending;
    },
    cancel(){disposed=true;clear();state='cancelled';},
    signIn(){disposed=true;clear();options.replaceUrl('/');},
  };
}
