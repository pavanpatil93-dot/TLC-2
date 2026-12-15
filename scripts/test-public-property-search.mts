import { strict as assert } from 'node:assert';
import { matchesPublicSearch } from '../src/utils/publicPropertySearch.ts';
const cases: [string, string[], boolean][] = [
  [
    "office kharadi",
    [
      "Gera Imperium Alpha",
      "Kharadi",
      "Office"
    ],
    true
  ],
  [
    "imperium-ALPHA",
    [
      "Gera Imperium Alpha"
    ],
    true
  ],
  [
    "Kharadi warehouse",
    [
      "Kharadi",
      "Office"
    ],
    false
  ],
  [
    "WA-123",
    [
      "WA-123"
    ],
    true
  ],
  [
    "ऑफिस खराडी",
    [
      "खराडी",
      "ऑफिस"
    ],
    true
  ],
  [
    "   ",
    [
      "Office"
    ],
    true
  ],
  [
    "---",
    [
      "Office"
    ],
    false
  ],
  [
    "secret owner",
    [
      "Gera Imperium Alpha",
      "Kharadi",
      "Office"
    ],
    false
  ]
];
for (const [query, fields, expected] of cases) assert.equal(matchesPublicSearch(query, fields), expected, query);
console.log(`${cases.length} public search regression cases passed`);
