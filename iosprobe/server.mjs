// the real app against the tests' pretend Neon, all on this machine. /v/<version>/<server delay ms>/
import http from 'node:http';import {readFileSync,existsSync,appendFileSync} from 'node:fs';import path from 'node:path';
import {Neon,sampleDocs} from '../tests/neon.js';
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const neon=new Neon();neon.signedIn=neon.addUser('u1','Maya','maya@example.com','x');
const mo=new Date().toISOString().slice(0,7),last=new Date(Date.now()-35*864e5).toISOString().slice(0,7);
neon.addHouse('h1','u1',JSON.parse(JSON.stringify(sampleDocs()).replaceAll('2027-04',mo).replaceAll('2027-03',last)));
const PROBE=`<script>localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1',(d=>{d.setDate(0);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')})(new Date()));</script>`;
const END=`<script>(()=>{const t0=performance.now(),L=[],at=()=>Math.round(performance.now()-t0),P=()=>document.getElementById('pages')||document.scrollingElement,note=(...a)=>L.push(at()+' '+a.join(' '));
const f=document.createElement('div');f.style.cssText='height:9000px;background:repeating-linear-gradient(#cfe 0 100px,#fce 100px 200px)';const z=document.createElement('div');z.id='hz';z.style.cssText='overflow-x:auto;height:120px;position:absolute;top:360px;left:0;width:100%;background:#ff0';z.innerHTML='<div style="width:3000px;height:100px">sideways</div>';if(location.hash==='#hz'){P().append(z);P().append(f)}note('size',innerWidth,innerHeight,'screen',screen.width,screen.height,'pages',Math.round(P().getBoundingClientRect().right),'nav',Math.round(document.querySelector('nav.nav').getBoundingClientRect().top));
let n=0,last=null;
addEventListener('touchstart',e=>{const t=e.touches[0];note('T'+(++n),'x'+Math.round(t.clientX),'y'+Math.round(t.clientY),e.target.closest('nav')?'NAV':e.target.id==='fab'?'FAB':e.target.closest('main,.top,.brand,.seg,#pages')?'page':e.target.id||e.target.tagName,'top',P().scrollTop|0)},{capture:true,passive:true});
addEventListener('touchcancel',e=>note('cancel'),{capture:true,passive:true});
setInterval(()=>{const g=document.getElementById('gate'),s=[Math.round(P().scrollTop/20)*20,Math.round(scrollY),g.hidden?'':'GATE',document.getElementById('hz')?'hz'+document.getElementById('hz').scrollLeft:'',document.querySelectorAll('.ov:not([hidden]),.rp-cele,.story').length?'POPUP':''].join('/');if(s!==last){last=s;note('S',s)}},50);
setInterval(()=>{if(L.length)fetch('/log',{method:'POST',body:L.splice(0).join('\\n')})},500)})()</script>`;
http.createServer((q,r)=>{const u=new URL(q.url,'http://x');let b='';q.on('data',d=>b+=d);q.on('end',()=>{
  if(u.pathname==='/log'){appendFileSync('/tmp/probe.log',b.split('\n').map(x=>'PROBE   '+x).join('\n')+'\n');return r.end()}
  let m=/^\/mark\/(.*)/.exec(u.pathname);if(m){appendFileSync('/tmp/probe.log','PROBE == '+decodeURIComponent(m[1])+'\n');return r.end('ok')}
  m=/^\/api\/(\d+)(\/.*)/.exec(u.pathname);
  if(m){setTimeout(()=>{try{const a=neon.answer(q.method,new URL('http://x'+m[2]+u.search),b?JSON.parse(b):null);r.writeHead(a.status||200,{'Content-Type':'application/json',...(a.headers||{})});r.end(a.body===null&&a.status===204?undefined:JSON.stringify(a.body??null))}catch(e){r.writeHead(500);r.end('{}')}},+m[1]);return}
  m=/^\/v\/(\w+)\/(\d+)\/(.*)/.exec(u.pathname);if(!m){r.writeHead(404);return r.end()}
  const f=path.join('/tmp/www',m[1],path.normalize('/'+(m[3]||'index.html')));if(!existsSync(f)){r.writeHead(404);return r.end()}
  let d=readFileSync(f);const x=path.extname(f);
  if(x==='.js'||x==='.html')d=d.toString();
  if(x==='.js')d=d.replace(/https:\/\/[\w.-]+\.neon\.tech/g,'http://localhost:8123/api/'+m[2]);
  if(x==='.html')d=d.replace('<head>','<head>'+PROBE).replace('</body>',END+'</body>');
  r.writeHead(200,{'Content-Type':T[x]||'application/octet-stream','Cache-Control':'no-store'});r.end(d)})}).listen(8123);
