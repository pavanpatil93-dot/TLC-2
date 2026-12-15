import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ShortsDetailView} from '../src/features/shorts/ShortsDetailView';
import type {ShortsItem} from '../src/features/shorts/shortsFeedController.mjs';
const item:ShortsItem={shortId:'s1',provider:'facebook',sourceUrl:'https://www.facebook.com/reel/123/',category:'property-tour',associations:[{type:'property',publicRef:'listing-public'}],playback:{mode:'external-link',url:'https://www.facebook.com/reel/123/'}};
test('detail SSR has consent and share controls but no prepared external link or submission',()=>{let calls=0;const html=renderToStaticMarkup(<ShortsDetailView item={item} prepareShare={async()=>{calls++;return null}} onVisitIntent={()=>{calls++}} createRequestKey={()=>'req1'}/>);assert.equal(calls,0);assert.match(html,/Prepare WhatsApp share/);assert.match(html,/I agree TLC may contact me/);assert.match(html,/disabled=""[^>]*>Continue to site visit form/);assert.doesNotMatch(html,/https:\/\/wa.me|<iframe/);});
