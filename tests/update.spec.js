/* Installing a new version while it is still reaching Cloudflare's servers, so some files are new and some are old. */
import {test,expect} from '@playwright/test';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
test.use({serviceWorkers:'allow'});

test('a phone that updates in the middle of a release never keeps old files next to new ones',async({page})=>{
  const asked={};let late=true;
  const srv=http.createServer((q,r)=>{
    const p=new URL(q.url,'http://localhost').pathname.slice(1),type=p.endsWith('.js')?'text/javascript':'text/html';
    asked[p]=(asked[p]||0)+1;
    if(p==='start')return r.writeHead(200,{'Content-Type':'text/html'}).end('<p>start</p>');
    if(late&&p==='limits.js'){late=false;return r.writeHead(200,{'Content-Type':type}).end('/* old */')}
    try{const b=readFileSync(root+(p||'index.html'));r.writeHead(200,{'Content-Type':type}).end(b)}catch(e){r.writeHead(404).end()}
  });
  await new Promise(ok=>srv.listen(0,'localhost',ok));
  try{
    await page.goto('http://localhost:'+srv.address().port+'/start');
    await page.evaluate(async()=>{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}))});
    const text=f=>page.evaluate(async f=>(await fetch(f)).text(),f),before={...asked};
    expect(await text('limits.js')).toBe(readFileSync(root+'limits.js','utf8'));
    expect(await text('field.js')).toBe(readFileSync(root+'field.js','utf8'));
    expect(before['limits.js']).toBe(2);
    expect(asked,'files of a whole version come from the phone').toEqual(before);
  }finally{srv.closeAllConnections();srv.close()}
});
