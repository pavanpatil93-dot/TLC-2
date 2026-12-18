import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {uniqueInventoryIdentities,codeKey} from '../server/confirmedInventory.js';
test('PostgreSQL public lookup parity',async()=>{
 const db=new pg.Client({connectionString:process.env.PARITY_DATABASE_URL});
 await db.connect();
 try {
 await db.query('CREATE TEMP TABLE tlc_properties(payload jsonb)');
 const rows=[{id:'a',propertyCode:'A1'},{id:'b',propertyCode:' b2 '},{id:'c',propertyCode:'B2'},{id:'d',propertyCode:'D4'},{id:' d ',propertyCode:'E5'},{id:'f',propertyCode:'F6'},{id:'g',propertyCode:'G7'}];
 const eligible=new Set(['A1','B2','D4','F6']);
 const select=(rs:any[],key:string)=>uniqueInventoryIdentities(rs).filter(r=>(r.id.toLowerCase()===key||r.propertyCode.trim().toLowerCase()===key)&&eligible.has(codeKey(r.propertyCode)));
 for(const extra of [[],[{id:'h',propertyCode:'\tF6\u00a0'}],[{id:'\u00a0a',propertyCode:'H8'}]]){
 await db.query('TRUNCATE tlc_properties');
 const all=[...rows,...extra];
 for(const row of all) await db.query('INSERT INTO tlc_properties VALUES ($1)',[JSON.stringify(row)]);
 for(const key of ['a','a1','b2','d4','f6','g7','missing']){
 const result=await db.query(`WITH candidates AS (
          SELECT payload FROM tlc_properties
          WHERE lower(payload->>'id')=$1 OR lower(btrim(payload->>'propertyCode'))=$1
        )
        SELECT p.payload FROM tlc_properties p WHERE EXISTS (
          SELECT 1 FROM tlc_properties unusual WHERE
            (unusual.payload->>'id') COLLATE "C" ~ '[^ -~]' OR
            (unusual.payload->>'propertyCode') COLLATE "C" ~ '[^ -~]'
        ) OR EXISTS (
          SELECT 1 FROM candidates c WHERE
          btrim(p.payload->>'id')=btrim(c.payload->>'id') OR
          upper(btrim(p.payload->>'propertyCode'))=upper(btrim(c.payload->>'propertyCode'))
        )`,[key]);
 assert.deepEqual(select(result.rows.map(r=>r.payload),key),select(all,key));
 }
 }
 }finally{await db.end();}
});
