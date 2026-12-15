import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
// Dedicated deployment key, not a referral signing or cursor key. No default.
export function createShortsReferralCodec(key){
 if(!Buffer.isBuffer(key)||key.length!==32)throw Error('invalid-handoff-key');
 const secret=Buffer.from(key),aad=Buffer.from('TLC-SHORTS-referral-handoff-v1');
 return Object.freeze({
  seal(payload){
   const nonce=randomBytes(12),c=createCipheriv('aes-256-gcm',secret,nonce);c.setAAD(aad);
   const data=Buffer.concat([c.update(JSON.stringify(payload),'utf8'),c.final()]);
   return Buffer.concat([nonce,c.getAuthTag(),data]).toString('base64url');
  },
  open(token){
   if(typeof token!=='string'||token.length>2048||!/^[A-Za-z0-9_-]+$/.test(token))throw Error('invalid-handoff');
   const b=Buffer.from(token,'base64url');if(b.length<29||b.toString('base64url')!==token)throw Error('invalid-handoff');
   try{const d=createDecipheriv('aes-256-gcm',secret,b.subarray(0,12));d.setAAD(aad);d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'))}catch{throw Error('invalid-handoff')}
  }
 });
}
