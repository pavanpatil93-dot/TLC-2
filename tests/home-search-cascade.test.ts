import test from 'node:test';
import assert from 'node:assert/strict';
import {InventoryTab,type PropertyItem} from '../src/types/tlc.js';
import {deriveCascade,EMPTY_CASCADE,chooseType,chooseTransaction,chooseLocation,fitOutOf} from '../src/utils/homeSearchCascade.js';
const row=(id:string,propertyType:string,tab:InventoryTab,location:string,furnishing:string,subType='')=>({id,propertyCode:'CLI-'+id,propertyType,tab,location,furnishing,subType} as PropertyItem);
const rows=[
 row('1','Office',InventoryTab.OFFICE_LEASE,'Kharadi','Bare Shell'),
 row('2','Office',InventoryTab.OFFICE_LEASE,'Kharadi','Plug & Play'),
 row('3','Office',InventoryTab.OFFICE_OUTRIGHT,'Viman Nagar','Warm Shell'),
 row('4','Office',InventoryTab.OFFICE_LEASE,'Mundhwa','Furnished','Co-working'),
 row('5','Shop',InventoryTab.SHOP_LEASE,'Wagholi','Basic Fit-out'),
 row('6','Shop',InventoryTab.SHOP_LEASE,'Wagholi','Semi-Furnished'),
 row('7','Showroom',InventoryTab.SHOP_OUTRIGHT,'Kalyani Nagar','Ready with Glass Facade'),
 row('8','Showroom',InventoryTab.PRE_LEASED,'Koregaon Park','Customized Interior'),
];
const values=(options:readonly {value:string}[])=>options.map(o=>o.value);
test('initial choices are unselected, all descendants hidden',()=>{
 const flow=deriveCascade(rows,EMPTY_CASCADE);
 assert.deepEqual(flow.selection,EMPTY_CASCADE);
 assert.deepEqual(values(flow.types),['All','Office','Shop','Showroom']);
 assert.deepEqual([flow.transactions,flow.locations,flow.furnishingOptions],[[],[],[]]);
});
test('office lease only shows actual locations and furnishing for chosen location',()=>{
 const flow=deriveCascade(rows,{type:'Office',transaction:'Lease',location:'Kharadi',furnishing:null});
 assert.deepEqual(values(flow.transactions),['All','Lease','Sale']);
 assert.deepEqual(values(flow.locations),['All','Kharadi','Mundhwa']);
 assert.deepEqual(values(flow.furnishingOptions),['All','Bare Shell','Fully Furnished']);
 assert.deepEqual(flow.results.map(p=>p.id),['1','2']);
 assert.deepEqual(deriveCascade(rows,{...flow.selection,furnishing:'Fully Furnished'}).results.map(p=>p.id),['2']);
});
test('shop and showroom use strict separate taxonomies; unknown fit-outs are not guessed',()=>{
 const shop=deriveCascade(rows,{type:'Shop',transaction:'All',location:'All',furnishing:null});
 assert.deepEqual(values(shop.transactions),['All','Lease']);
 assert.deepEqual(values(shop.locations),['All','Wagholi']);
 assert.deepEqual(values(shop.furnishingOptions),['All','Basic Fit-out']);
 assert.equal(fitOutOf(rows[5]),null);
 const show=deriveCascade(rows,{type:'Showroom',transaction:'All',location:'All',furnishing:null});
 assert.deepEqual(values(show.transactions),['All','Sale','Prelease']);
 assert.deepEqual(values(show.furnishingOptions),['All','Ready with Glass Facade','Customized Interior']);
});
test('All is explicit, combines recorded categories and preserves unknown rows when unfiltered',()=>{
 const all=deriveCascade(rows,{type:'All',transaction:'All',location:'All',furnishing:'All'});
 assert.deepEqual(values(all.furnishingOptions),['All','Bare Shell','Warm Shell','Fully Furnished','Co-working','Basic Fit-out','Ready with Glass Facade','Customized Interior']);
 assert.equal(all.results.length,8);
});
test('upstream changes and missing refreshed data reset every descendant',()=>{
 const selected={type:'Office',transaction:'Lease',location:'Kharadi',furnishing:'Bare Shell'} as const;
 assert.deepEqual(chooseType('Shop'),{...EMPTY_CASCADE,type:'Shop'});
 assert.deepEqual(chooseTransaction(selected,'Sale'),{type:'Office',transaction:'Sale',location:null,furnishing:null});
 assert.deepEqual(chooseLocation(selected,'Mundhwa'),{...selected,location:'Mundhwa',furnishing:null});
 assert.deepEqual(deriveCascade(rows.slice(2),selected).selection,{type:'Office',transaction:'Lease',location:null,furnishing:null});
 assert.deepEqual(deriveCascade([],selected).selection,EMPTY_CASCADE);
});
