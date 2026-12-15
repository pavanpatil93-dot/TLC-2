import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertUniqueJsonMembers,CrmStrictJsonError} from '../server/crmStrictJson';
const code=(value:string)=>(e:unknown)=>e instanceof CrmStrictJsonError&&e.code===value;
test('strict JSON allows valid escaped strings, numbers and separate object member scopes',()=>{
  for(const input of ['{"a":1,"b":[{"a":2},{"a":3}]}',' {"a":"a\\\"b","b":-12.5e+2,"c":null,"d":true} ','[]','{}','"text"']){
    assert.doesNotThrow(()=>assertUniqueJsonMembers(input));
  }
});
test('strict JSON rejects duplicate names at every depth including decoded Unicode escapes',()=>{
  for(const input of ['{"a":1,"a":2}','{"a":1,"\\u0061":2}','{"x":[{"z":1,"z":2}]}','{"__proto__":1,"__proto__":2}'])
    assert.throws(()=>assertUniqueJsonMembers(input),code('DUPLICATE_JSON_KEY'));
});
test('strict JSON rejects invalid syntax and excessive nesting',()=>{
  for(const input of ['','{"a":01}','{"a":1,}','[1,]','{} trailing','{"a":"\\q"}','['.repeat(34)+'0'+']'.repeat(34)])
    assert.throws(()=>assertUniqueJsonMembers(input),code('INVALID_JSON'));
});
