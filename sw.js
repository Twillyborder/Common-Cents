/* Sown service worker: caches the app shell so it works offline.
   Bump CACHE whenever you change any file below so installed copies update. */
const CACHE='sown-v87';
const SHELL=[
  './','styles.css','app.js','premium.js','instant.js','assets.js','assets.css','credit.js','credit.css','share.js','fair.js','secure.js','progress.js','streak.js','week.js','quick.js','bills.js','tags.js','guide.js','story.js','goals.js','paycheck.js','limits.js','field.js','field.css','year.js','journey.js','journey.css','boot.js','share.css','cash.js','cash.css','premium.css','demo.js','config.js','move.js','backend-loader.js','backend-neon.js','manifest.json',
  'icons/icon.svg','icons/icon-192.png','icons/icon-512.png',
  'icons/icon-maskable-512.png','icons/apple-touch-icon.png'
];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim()));
});

/* stale-while-revalidate for same-origin GETs; offline falls back to the cached page */
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  const sameOrigin=url.origin===self.location.origin;
  // Also cache the Firebase SDK files so the app still starts offline after the first visit.
  const sdk=url.hostname==='www.gstatic.com'&&url.pathname.startsWith('/firebasejs/');
  if(!sameOrigin&&!sdk)return;
  if(url.pathname.endsWith('.mp4'))return;   // videos play straight from the web
  if(url.pathname.startsWith('/__/'))return;   // Firebase Hosting auth helper paths: never cache
  e.respondWith(
    caches.match(req,{ignoreSearch:true}).then(hit=>{
      const net=fetch(req).then(res=>{
        if(res&&res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}
        return res;
      }).catch(()=>hit||(req.mode==='navigate'?caches.match('./'):undefined));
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
