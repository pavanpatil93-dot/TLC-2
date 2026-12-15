// Convert shared JSON vectors to a lossless tab-separated JVM harness stream.
import {readFileSync} from 'node:fs';
const fixture = JSON.parse(readFileSync(new URL('../fixtures/segment12-sync-wire-v1.json',import.meta.url)));
const b64 = value => Buffer.from(value,'utf8').toString('base64');
for (const v of fixture.vectors) console.log(['vector',b64(v.raw),b64(v.canonical),v.fingerprint,b64(v.accountId),b64(v.acknowledgement)].join('\t'));
for (const v of fixture.invalidJson) console.log(['invalid',b64(v)].join('\t'));
for (const v of fixture.retryCases) console.log(['retry',v.status,v.outcome].join('\t'));
// Invalid UTF-8, overlong forms, surrogate encodings, truncated sequence, BOM, oversize.
for (const bytes of [[0xc0,0xaf],[0xed,0xa0,0x80],[0xf0,0x9f,0x92],[0xff],[0xef,0xbb,0xbf,0x7b,0x7d],Array(16385).fill(0x20)])
  console.log(['invalid',Buffer.from(bytes).toString('base64')].join('\t'));
