import assert from 'node:assert/strict';
import {extractUnitSpecs as parse} from '../src/utils/extractUnitSpecs.js';
assert.deepEqual(parse('Carpet: 850 sq ft\nBuilt-up: 1,200 sq ft\n20 workstations\nLock-in: 12 months'),{carpet:'850',built:'1200',seats:'20',lock:'12'});
assert.deepEqual(parse('कार्पेट ८५० चौ. फूट | २ केबिन | ३ वॉशरूम | करार कालावधी ३६ महिने'),{carpet:'850',cabins:'2',washrooms:'3',tenure:'36'});
assert.deepEqual(parse('बिल्ट अप १२०० वर्ग फीट; लॉक इन १२ महीने; किराया मुक्त ३० दिन'),{built:'1200',lock:'12',free:'30'});
assert.deepEqual(parse('Saleable: 1200 sqft; Power load 8 kW; Ceiling height: 10.5 ft'),{saleable:'1200',power:'8',height:'10.5'});
assert.deepEqual(parse('Carpet 500 sqft; carpet 700 sqft; 10 seats'),{seats:'10'});
assert.deepEqual(parse('850 sq ft carpet; 2 cabins; 2 cabins'),{carpet:'850',cabins:'2'});
for(const input of ['Carpet 450','Phone: 9876543210','Rent 1,20,000','Carpet 300-400 sqft','Carpet 50 sqm','-5 seats','2.5 cabins','2 years lock-in','Carpet: 0 sq ft','Cabins: 9999999999','x'.repeat(6001)])assert.deepEqual(parse(input),{});
