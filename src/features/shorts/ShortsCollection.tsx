import {useMemo} from 'react';
import {ShortsFeedView} from './ShortsFeedView';
import type {ShortsFeedProps} from './ShortsFeedView';
import type {ShortsAssociation} from './shortsFeedController.mjs';
import {createScopedShortsLoader,type ScopedShortsLoader} from './shortsCollection.mjs';
const headings={property:'Property videos',project:'Project tours',broker:'Broker video portfolio',developer:'Developer video portfolio'} as const;
export type ShortsCollectionProps=Omit<ShortsFeedProps,'loadPage'>&{association:ShortsAssociation;loadCollection:ScopedShortsLoader};
export function ShortsCollection({association,loadCollection,...props}:ShortsCollectionProps){
 const {type,publicRef}=association;
 const loadPage=useMemo(()=>createScopedShortsLoader(loadCollection,{type,publicRef}),[loadCollection,type,publicRef]);
 return <section aria-label={headings[type]}><h2>{headings[type]}</h2><ShortsFeedView key={type+':'+publicRef} loadPage={loadPage} {...props}/></section>;
}
