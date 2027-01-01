/* Sown service worker: caches the app shell so it works offline.
   Bump CACHE whenever you change any file below, then run `node tests/stamp.js`, so installed copies update.
   A new version takes a little while to reach every Cloudflare server. SUMS says what each file should be, so a phone that asks
   in the middle of that waits for the rest instead of keeping some old files and some new ones. */
const CACHE='sown-v108';
const SHELL=[
  './','styles.css','app.js','premium.js','instant.js','assets.js','assets.css','credit.js','credit.css','share.js','fair.js','secure.js','lock.js','faq.js','progress.js','streak.js','week.js','quick.js','bills.js','tags.js','guide.js','story.js','goals.js','paycheck.js','limits.js','field.js','field.css','year.js','journey.js','journey.css','boot.js','share.css','cash.js','cash.css','sample.js','sample.css','coach-brain.js','coach.js','coach.css','premium.css','demo.js','config.js','move.js','backend-loader.js','backend-neon.js','manifest.json',
  'icons/icon.svg','icons/icon-192.png','icons/icon-512.png',
  'icons/icon-maskable-512.png','icons/apple-touch-icon.png'
];

/* written by tests/stamp.js */
const SUMS={
  './':'9f2eb9badde56c3d',
  'styles.css':'f626675225e87385',
  'app.js':'413034b77d3c8a3a',
  'premium.js':'67653451b6b8684b',
  'instant.js':'b0b6de2548733df4',
  'assets.js':'dfd52da1fc648cc6',
  'assets.css':'7803bd8ee93ac831',
  'credit.js':'42250d16eae4a84b',
  'credit.css':'b01a10d93370dbc0',
  'share.js':'04b9c1f553d2164d',
  'fair.js':'2b5a58506e2bb7f1',
  'secure.js':'c3bab5f57bb267c5',
  'lock.js':'0d1663d4df952246',
  'faq.js':'a4f6a77367b45049',
  'progress.js':'28d27452dd4bda6e',
  'streak.js':'72c3026166fc00eb',
  'week.js':'1d61ca8852fadd8f',
  'quick.js':'922ee80b316d8586',
  'bills.js':'aef98157c51a491f',
  'tags.js':'5f68ecefdb837bda',
  'guide.js':'6f1b622c83bc4916',
  'story.js':'0c2b5cb083b52bb8',
  'goals.js':'50a0f01b3abccbf5',
  'paycheck.js':'cda57b82b0d01ec7',
  'limits.js':'cec45257e3a21e50',
  'field.js':'6eed435842a4dba6',
  'field.css':'7da1233865409532',
  'year.js':'55a0467aaf4c0d66',
  'journey.js':'26c80afaa6fefb3a',
  'journey.css':'cc4562b7439bb7e7',
  'boot.js':'1f6ebe805df06c38',
  'share.css':'5d4cd940aaf5dd18',
  'cash.js':'5bece8c45512779f',
  'cash.css':'c6921a0934bf0cfc',
  'sample.js':'500b195fc8ba7e0d',
  'sample.css':'3ceb251c9b498622',
  'coach-brain.js':'167a49cb88169099',
  'coach.js':'01e192db9c2e7e4a',
  'coach.css':'341da77e67949fce',
  'premium.css':'4523c91b5ea58be9',
  'demo.js':'e61d41d3e2e0aa88',
  'config.js':'f7d0e1f2ba4f39d6',
  'move.js':'62856edddc139e19',
  'backend-loader.js':'c673f9d80e1c144c',
  'backend-neon.js':'a515208740d97830',
  'manifest.json':'229aba0521e64a8d',
  'icons/icon.svg':'99c5ead4d080f376',
  'icons/icon-192.png':'a592535398cfeb21',
  'icons/icon-512.png':'7f6d1f575928f41f',
  'icons/icon-maskable-512.png':'d5e7dcdd99bd5dad',
  'icons/apple-touch-icon.png':'51f656151bcbab35'
};

const WHOLE='./whole-version';   // in the cache once every file is known to be from this version
const sumOf=async r=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer()))].slice(0,8).map(x=>x.toString(16).padStart(2,'0')).join('');
async function install(){
  const got=new Map();let left=SHELL;
  for(const wait of[0,3,5,10,15,20,30]){
    if(wait)await new Promise(r=>setTimeout(r,wait*1000));
    left=(await Promise.all(left.map(async u=>{
      const r=await fetch(new Request(u,{cache:'reload'}));if(!r.ok)throw new Error(u+' '+r.status);
      got.set(u,r);return await sumOf(r.clone())===SUMS[u]?null:u}))).filter(Boolean);
    if(!left.length)break;
  }
  const c=await caches.open(CACHE);
  await Promise.all([...got].map(([u,r])=>c.put(u,r)));
  if(left.length)await c.delete(WHOLE);else await c.put(WHOLE,new Response('1'));   // still different after a minute and a half: use it, and refresh each file as it is used
  await self.skipWaiting();
}
self.addEventListener('install',e=>{e.waitUntil(install())});

self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim()));
});

/* files of a whole version come from the cache and only change with the next version. Anything else is shown from the cache and refreshed behind it. Offline falls back to the cached page */
const inShell=new Set(SHELL.map(u=>new URL(u,self.location).pathname));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  const sameOrigin=url.origin===self.location.origin;
  // Also cache the Firebase SDK files so the app still starts offline after the first visit.
  const sdk=url.hostname==='www.gstatic.com'&&url.pathname.startsWith('/firebasejs/');
  if(!sameOrigin&&!sdk)return;
  if(url.pathname.endsWith('.mp4'))return;   // videos play straight from the web
  if(url.pathname.startsWith('/cdn-cgi/'))return;   // Cloudflare's own answers, like the country: always fresh
  if(url.pathname.startsWith('/__/'))return;   // Firebase Hosting auth helper paths: never cache
  e.respondWith(
    caches.open(CACHE).then(async c=>{
      const hit=await c.match(req,{ignoreSearch:true});
      if(hit&&sameOrigin&&inShell.has(url.pathname)&&await c.match(WHOLE))return hit;
      const net=fetch(req).then(res=>{
        if(res&&res.ok)c.put(req,res.clone());
        return res;
      }).catch(()=>hit||(req.mode==='navigate'?c.match('./'):undefined));
      return hit||net;
    }));
});

/* instant alerts: show the purchase, and open the label pop-up when tapped */
self.addEventListener('push',e=>{
  let m={};try{m=e.data.json()}catch(x){}
  const tell=self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l.forEach(c=>c.postMessage({cc:'spend'})));
  e.waitUntil(Promise.all([self.registration.showNotification(m.title||'New purchase',{body:m.body||'Tap to label it.',tag:m.tag,icon:'icons/icon-192.png',badge:'icons/icon-192.png'}),tell]));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async l=>{
    const c=l.find(x=>x.url.startsWith(self.registration.scope));
    if(!c)return self.clients.openWindow('./#budget');
    c.postMessage({cc:'spend',tap:true});return c.focus();
  }));
});
