import { build } from 'esbuild';
import path from 'node:path';
const fixture = path.resolve('tests/fixtures/segment01-mounted-store.ts');
await build({
  entryPoints:['tests/fixtures/segment01-mounted-consumers.tsx'],
  bundle:true, platform:'browser', format:'iife', jsx:'automatic',
  define:{'process.env.NODE_ENV':'"development"'},
  outfile:process.argv[2],
  plugins:[{name:'synthetic-store-boundary',setup(b){
    b.onResolve({filter:/^\.\.\/store\/useTlcStore$/},()=>({path:fixture}));
    b.onResolve({filter:/^\.\.\/lib\/apiClient$/},args=>args.importer.endsWith('StickyEnquiryBookingRail.tsx')?{path:fixture}:undefined);
    b.onResolve({filter:/^\.\.\/screens\/RoleDashboardScreen$/},()=>({path:'listing-selector',namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const getListingsForAccount = () => [];',loader:'js'}));
  }}]
});
