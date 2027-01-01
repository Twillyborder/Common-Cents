/* Serves the app the way Cloudflare does, including the security rules in _headers.
   Every Neon address is changed to one that does not exist, so a check can never reach the live database. */
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.mp4':'video/mp4'};
const fake=s=>s.replaceAll('.neon.tech','.neon.invalid');
const headers={};
for(const l of (await readFile(path.join(ROOT,'_headers'),'utf8')).split('\n')){const m=/^\s+([\w-]+):\s*(.+)$/.exec(l);if(m&&m[1]!=='Strict-Transport-Security')headers[m[1]]=fake(m[2])}

http.createServer(async(req,res)=>{
  let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(p.endsWith('/'))p+='index.html';
  if(p==='/cdn-cgi/trace'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('fl=1\nloc=US\ntls=TLSv1.3\n')}   // Cloudflare answers this one itself
  const file=path.join(ROOT,p),type=TYPES[path.extname(file)];
  try{
    if(!file.startsWith(ROOT+path.sep)||!type)throw 0;
    const body=await readFile(file);
    res.writeHead(200,{...headers,'Content-Type':type,'Cache-Control':'no-store'});
    res.end(/\.(html|js)$/.test(file)?fake(body.toString()):body);
  }catch(e){res.writeHead(404);res.end('Not found')}
}).listen(8097,'localhost');
