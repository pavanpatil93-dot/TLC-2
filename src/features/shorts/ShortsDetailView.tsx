import React from 'react';
import type {ShortsItem} from './shortsFeedController.mjs';
import {ShortsConversionControls,type ShortsConversionControlsProps} from './ShortsConversionControls';
// Presentational only. Parent must provide freshly validated public DTO from
// detail endpoint; route registration and provider playback remain separate.
export function ShortsDetailView({item,...actions}:ShortsConversionControlsProps&{item:ShortsItem}){
 return <article aria-label="Commercial video detail"><h1>TLC Short</h1><p>Explore this commercial video and associated listings.</p><p>{item.provider==='youtube'?'YouTube':item.provider==='instagram'?'Instagram':'Facebook'}</p><ShortsConversionControls key={item.shortId} item={item} {...actions}/></article>
}
