import { useSyncExternalStore } from 'react';
import { UserRole } from '../../src/types/tlc';
let generation = 0;
const listeners = new Set<() => void>();
const calls: { payload: unknown; kind: string; retryKey?: string; resolve: (value: {ok:boolean; enquiryId?:string})=>void }[] = [];
const leads: unknown[] = [];
const pendingLogins: ((result: {ok:boolean; message:string})=>void)[] = [];
const authEvents: { mode: string; openDialogs: number }[] = [];
const account = (id: string, role: UserRole) => ({id, role, status:'Active', name:id === 'guest' ? '' : 'Synthetic '+id, phone:id === 'guest' ? '' : '9999999999', email:id === 'guest' ? '' : id+'@example.invalid', company:''});
let state = {
  projects:[], centralMediaLibrary:[], editingUploadProperty:null,
  route:'dashboard', filter:{tab:'All'}, theme:'light',
  activeAccount:account('guest',UserRole.GUEST), isAuthenticated:false, isStaffSession:false,
  portalView:'public', properties:[], enquiries:[], shortlistIds:[], brokerProfiles:[], toasts:[],
  activeReferral:null as {name:string;company:string;refToken:string}|null,
  authMode:'', authModalOpen:false, authModalTab:'signin', accounts:[], passwordRecoverySession:false,
  giaIds: [] as string[], giaEnabled:false, mapUrl:'#maps' as string | null, mapLabel:undefined as string | undefined
};
function update(patch: Partial<typeof state>) { state={...state,...patch}; listeners.forEach(fn=>fn()); }
export function snapshot(){return state;}
export function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
export function getSessionGeneration(){return generation;}
function submit(kind:string,payload:unknown,retryKey?:string){return new Promise<{ok:boolean;enquiryId?:string}>(resolve=>calls.push({kind,payload,retryKey,resolve}));}
export const tlcApi = {getEnquiryRecipient: async (_propertyId:string)=>({ok:true,data:{offer:null}})};
const actions = {
  clearEditingUploadProperty:()=>{},
  setRoute:(route:string)=>update({route}), setFilter:()=>{}, resetFilter:()=>{}, toggleTheme:()=>{},
  setPortalView:(portalView:string)=>update({portalView}), startUploadProperty:()=>{},
  openAuthModal:(mode:string)=>{authEvents.push({mode,openDialogs:document.querySelectorAll('dialog[open]').length});update({authMode:mode,authModalOpen:true,authModalTab:mode});},
  closeAuthModal:()=>fixture.closeAuth(), clearPasswordRecoverySession:()=>{},
  signInWithEmail:()=>new Promise<{ok:boolean;message:string}>(resolve=>pendingLogins.push(resolve)),
  sendMobileOtp:async()=>({ok:false,message:'Synthetic OTP disabled'}),
  verifyMobileOtp:async()=>({ok:false,message:'Synthetic OTP disabled'}),
  registerAccount:async()=>({ok:false,message:'Synthetic registration disabled'}),
  resetPassword:async()=>({ok:false,message:'Synthetic reset disabled'}),
  confirmPasswordReset:async()=>({ok:false,message:'Synthetic reset disabled'}),
  signOut:()=>fixture.account('guest',UserRole.GUEST), dismissToast:()=>{}, notify:()=>{},
  upsertLead:(lead:unknown)=>leads.push(lead), addEnquiry:(payload:unknown,retryKey?:string)=>submit('auth',payload,retryKey),
  submitPublicEnquiry:(payload:unknown,retryKey?:string)=>submit('public',payload,retryKey)
};
export function useTlcStore(){return {...useSyncExternalStore(subscribe,snapshot),...actions};}
export const fixture = {
  account:(id:string,role:UserRole)=>{generation++;update({activeAccount:account(id,role),isAuthenticated:role!==UserRole.GUEST,isStaffSession:role===UserRole.SUPER_ADMIN,portalView:role===UserRole.SUPER_ADMIN?'admin':'public',authMode:'',authModalOpen:false});},
  route:(route:string)=>update({route}), closeAuth:()=>update({authMode:'',authModalOpen:false}),
  gia:(ids:string[],enabled=true)=>update({giaIds:ids,giaEnabled:enabled}),
  map:(mapUrl:string|null,mapLabel?:string)=>update({mapUrl,mapLabel}),
  complete:(index:number,ok=true)=>calls[index].resolve({ok,enquiryId:ok?'SYNTH-'+index:undefined}),
  referral:(enabled:boolean)=>update({activeReferral:enabled?{name:'Fixture Partner',company:'Fixture Company',refToken:'synthetic-only'}:null}),
  calls:()=>calls.map(({kind,payload,retryKey})=>({kind,payload,retryKey})), leads:()=>leads, authEvents:()=>authEvents,
  loginCount:()=>pendingLogins.length,
  completeLogin:(index:number)=>pendingLogins[index]({ok:false,message:'Synthetic previous sign-in failed'})
};
