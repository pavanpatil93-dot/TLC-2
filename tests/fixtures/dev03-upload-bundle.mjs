import {build} from 'esbuild';
import path from 'node:path';
await build({entryPoints:['tests/fixtures/dev03-upload-browser.tsx'],bundle:true,platform:'browser',
  format:'iife',jsx:'automatic',outfile:process.argv[2],define:{'process.env.NODE_ENV':'"development"'},
  plugins:[{name:'disposable-store',setup(b){
    b.onResolve({filter:/^\.\.\/store\/useTlcStore$/},()=>({path:path.resolve('tests/fixtures/dev03-upload-store.ts')}));
  }}]});
