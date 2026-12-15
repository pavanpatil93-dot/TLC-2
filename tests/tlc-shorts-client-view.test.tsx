import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {ShortsFeedView} from '../src/features/shorts/ShortsFeedView';
test('SSR renders accessible filters without provider or loader calls',()=>{
 let calls=0;const html=renderToStaticMarkup(<ShortsFeedView loadPage={async()=>{calls++;return {items:[],nextCursor:null}}}/>);
 assert.equal(calls,0);assert.match(html,/TLC Shorts/);assert.match(html,/aria-label="Filter Shorts by category"/);assert.match(html,/aria-pressed="true"/);assert.match(html,/role="status"/);assert.match(html,/aria-live="polite"/);assert.doesNotMatch(html,/<iframe|<video|https:\/\/(www\.)?(youtube|instagram|facebook)/);
});
test('responsive layout, focus and reduced-motion override declared',()=>{
 const css=readFileSync(new URL('../src/features/shorts/shortsFeed.css',import.meta.url),'utf8');
 assert.match(css,/aspect-ratio:9\/16/);assert.match(css,/max-width:640px/);assert.match(css,/:focus-visible/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/scroll-snap-type:none/);
});
