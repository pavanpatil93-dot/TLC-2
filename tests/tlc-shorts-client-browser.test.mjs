import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'vite';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
test('mounted React Shorts in headless Chromium: mobile and desktop', {timeout:120000},async()=>{
 const out=await mkdtemp(join(tmpdir(),'tlc-shorts-browser-'));
 let server;
 try{
  await build({configFile:false,esbuild:{jsx:'automatic'},base:'/',logLevel:'error',build:{outDir:out,emptyOutDir:true,rollupOptions:{input:resolve('tests/fixtures/tlc-shorts-browser.html')}}});
  server=createServer(async(req,res)=>{
   try{const path=req.url==='/'?'/tests/fixtures/tlc-shorts-browser.html':req.url;
    if(!path||!/^\/[A-Za-z0-9_./-]+$/.test(path)||path.includes('..')){res.writeHead(404).end();return}
    const data=await readFile(join(out,path));const ext=extname(path);
    res.writeHead(200,{'content-type':ext==='.html'?'text/html':ext==='.js'?'text/javascript':ext==='.css'?'text/css':'application/octet-stream'});res.end(data);
   }catch{res.writeHead(404).end()}
  });
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});
  const chrome=process.env.CHROME_BIN||'google-chrome';
  for(const width of [500,1100]){
   const {stdout}=await exec(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--no-default-browser-check','--window-size='+width+',900','--virtual-time-budget=12000','--dump-dom','--user-data-dir='+join(out,'profile-'+width),'http://127.0.0.1:'+server.address().port+'/'],{timeout:45000,maxBuffer:2*1024*1024});
   assert.match(stdout,/<div id="result">PASS<\/div>/,stdout.slice(-1800));
  }
 }finally{if(server)await new Promise(r=>server.close(r));await rm(out,{recursive:true,force:true})}
});
