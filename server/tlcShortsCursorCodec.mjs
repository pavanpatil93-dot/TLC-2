import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

// Server-only, 32-byte key supplied by authorized configuration, no default.
// AES-GCM hides skipped internal candidate IDs and authenticates filter state.
export function createShortsCursorCodec(key){
  if(!Buffer.isBuffer(key)||key.length!==32)throw Error('invalid-cursor-key');
  const secret=Buffer.from(key),aad=Buffer.from('TLC-SHORTS-feed-cursor-v1');
  return Object.freeze({
    seal(payload){
      const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,nonce);
      cipher.setAAD(aad);
      const encrypted=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final()]);
      return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64url');
    },
    open(token){
      if(typeof token!=='string'||token.length>2048||!/^[A-Za-z0-9_-]+$/.test(token))throw Error('invalid-cursor');
      const bytes=Buffer.from(token,'base64url');
      if(bytes.length<29||bytes.toString('base64url')!==token)throw Error('invalid-cursor');
      try{
        const d=createDecipheriv('aes-256-gcm',secret,bytes.subarray(0,12));
        d.setAAD(aad);d.setAuthTag(bytes.subarray(12,28));
        return JSON.parse(Buffer.concat([d.update(bytes.subarray(28)),d.final()]).toString('utf8'));
      }catch{throw Error('invalid-cursor')}
    }
  });
}
