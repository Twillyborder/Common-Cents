/* Sown cloud backend: Neon Auth (accounts) + Neon Data API (data), plain fetch, no libraries.
   Loaded by backend-loader.js only when config.js has the Neon URLs.

   Tables (all protected by row-level security so only members of a budget can see it):
     households(id = invite code, name)      members(household_id, user_id)
     docs(household_id, kind, id, data jsonb)   kind = cfg | expense | goal | payoff
   Live sync = the app re-checks the budget every few seconds (and instantly when you return to it). */

const KIND={budgetcfg:'cfg',expenses:'expense',goals:'goal',payoffs:'payoff'};
const CASHID='cash-';   // each cash entry is its own private record beside the settings
const DEFAULT_POLL_MS=4000;

export async function createBackend(cfg){
  const POLL_MS=cfg.pollMs||DEFAULT_POLL_MS;
  const AUTH=cfg.authUrl.replace(/\/+$/,''), API=cfg.apiUrl.replace(/\/+$/,'');
  const KEY='cc_neon_session';
  /* Sign-in goes through our relay (server/signin), which hands back the session as a token. Phones block cookies from
     other sites, so relying on the sign-in service's own cookie would drop people straight back to an empty form.
     bearer = that token, or 'cookie' on a device that signed in the old way and whose browser does allow the cookie. */
  const RELAY=(cfg.signinUrl||'').replace(/\/+$/,'');
  let bearer=null; try{bearer=localStorage.getItem(KEY)}catch(e){}
  if(RELAY&&bearer&&!bearer.includes('session_token='))bearer='cookie';
  const keepBearer=v=>{bearer=v;try{if(v)localStorage.setItem(KEY,v);else localStorage.removeItem(KEY)}catch(e){}};
  let user=null, jwt=null, jwtExp=0;
  const authCbs=new Set();
  const emit=()=>authCbs.forEach(cb=>{try{cb(user)}catch(e){console.error(e)}});

  /* last loaded budget, kept on this device so the app opens straight away; cleared on sign-out */
  const CKEY='cc-cache';
  let cache=null;try{cache=bearer?JSON.parse(localStorage.getItem(CKEY)):null}catch(e){}
  if(!cache||!cache.user||!cache.user.uid)cache=null;
  let cacheT=null;
  const saveCache=()=>{clearTimeout(cacheT);cacheT=setTimeout(()=>{if(cache)try{localStorage.setItem(CKEY,JSON.stringify(cache))}catch(e){try{localStorage.removeItem(CKEY)}catch(x){}}},300)};
  const dropCache=()=>{clearTimeout(cacheT);cache=null;try{localStorage.removeItem(CKEY)}catch(e){}};
  const cacheFor=u=>{if(!cache||cache.user.uid!==u.uid)cache={user:u,houses:null,rows:{}};else cache.user=u;saveCache()};
  const toUser=u=>u?{uid:u.id,email:u.email||'',name:u.name||(u.email||'').split('@')[0]||'You',ok:!!u.emailVerified,since:u.createdAt||''}:null;
  function parseExp(t){try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp*1000}catch(e){return Date.now()+10*60*1000}}

  /* no request may hang forever: after the limit it fails, and the caller tries again */
  async function timed(url,opts,ms){
    const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
    try{const r=await fetch(url,{...opts,signal:c.signal}),txt=await r.text();return{r,txt}}
    catch(e){throw new Error(c.signal.aborted?'The server is taking too long. Try again.':(e&&e.message)||'No connection')}
    finally{clearTimeout(t)}
  }
  async function authFetch(path,opts={},old=bearer==='cookie'){
    const relay=!!RELAY&&!old;
    const headers={'Content-Type':'application/json',...(opts.headers||{})};
    if(bearer&&bearer!=='cookie')headers.Authorization='Bearer '+bearer;
    const {r,txt}=await timed((relay?RELAY:AUTH)+path,{credentials:relay?'omit':'include',...opts,headers},opts.method?50000:20000);
    const tok=r.headers.get('set-auth-token');
    if(tok&&(relay||!RELAY))keepBearer(tok);
    let j=null;try{j=txt?JSON.parse(txt):null}catch(e){}
    if(!r.ok){const e=new Error((j&&(j.message||j.error))||('Sign-in failed ('+r.status+')'));e.code=j&&j.code;e.status=r.status;throw e}
    return {j,headers:r.headers};
  }
  async function loadSession(){
    try{
      const {j,headers}=await authFetch('/get-session');
      const t=headers.get('set-auth-jwt');
      if(t){jwt=t;jwtExp=parseExp(t)}
      user=j&&j.user?toUser(j.user):null;
    }catch(e){
      // no connection or a server hiccup is not a sign-out: keep showing the saved budget
      if(bearer&&!(e.status===401||e.status===403)){
        if(cache){user=cache.user;return user}
        if((loadSession.tries=(loadSession.tries||0)+1)<6){await new Promise(r=>setTimeout(r,1500));return loadSession()}
        user=null;return user;   // still unreachable: ask again, but keep this phone signed in for next time
      }
      user=null;
    }
    loadSession.tries=0;
    if(user)cacheFor(user);
    else{jwt=null;bearer=null;dropCache();try{localStorage.removeItem(KEY)}catch(e){}}
    return user;
  }
  let jwtWait=null;   // several requests at once share one token check
  function getJwt(){
    if(jwt&&Date.now()<jwtExp-60000)return Promise.resolve(jwt);
    return jwtWait||(jwtWait=(checking?checking.then(()=>jwt&&Date.now()<jwtExp-60000?jwt:newJwt()):newJwt()).finally(()=>{jwtWait=null}));
  }
  let checking=null,shown=null;
  async function newJwt(){
    let t=null;
    try{const {j,headers}=await authFetch('/get-session');t=headers.get('set-auth-jwt');if(!t&&j&&j.session&&j.session.access_token)t=j.session.access_token}catch(e){}
    if(!t){try{const {j}=await authFetch('/token');t=j&&j.token}catch(e){}}
    if(!t)throw new Error('Please sign in again.');
    jwt=t;jwtExp=parseExp(t);return t;
  }
  async function api(path,opts={}){
    const t=await getJwt();
    const {r,txt}=await timed(API+path,{...opts,headers:{'Content-Type':'application/json',Authorization:'Bearer '+t,...(opts.headers||{})}},path.startsWith('/rpc/')&&!path.endsWith('/budget_stamp')?60000:30000);
    if(r.status===401){jwt=null}
    let j=null;try{j=txt?JSON.parse(txt):null}catch(e){}
    if(!r.ok){const e=new Error((j&&(j.message||j.hint))||('Request failed ('+r.status+')'));e.status=r.status;throw e}
    return j;
  }
  const q=encodeURIComponent;
  const loaders=new Set();const reloadHouses=()=>loaders.forEach(f=>f());

  /* ----- changes waiting to be saved -----
     Every change is written to this device first and stays there until the server confirms it,
     so closing the app, losing signal or a server hiccup cannot lose it. */
  const QKEY='cc-q:';
  const syncCbs=new Set();const tellSync=e=>syncCbs.forEach(f=>{try{f(e)}catch(x){console.error(x)}});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const isList=v=>Array.isArray(v)&&v.every(x=>isObj(x)&&x.id!==undefined);
  /* combine my change (base -> mine) with what is on the server now, piece by piece */
  function merge3(base,mine,cur){
    if(cur===undefined||same(base,cur))return mine;
    if(same(base,mine))return cur;
    if(isObj(mine)&&isObj(cur)){
      const b=isObj(base)?base:{},o={};
      new Set([...Object.keys(cur),...Object.keys(mine)]).forEach(k=>{
        const v=k in mine?merge3(b[k],mine[k],cur[k]):(k in b?undefined:cur[k]);
        if(v!==undefined)o[k]=v;
      });
      return o;
    }
    if(isList(mine)&&isList(cur)&&(mine.length||cur.length)){
      const by=l=>new Map((isList(l)?l:[]).map(x=>[x.id,x])),B=by(base),M=by(mine),C=by(cur),o=[];
      mine.forEach(x=>{if(C.has(x.id)||!B.has(x.id)||!same(B.get(x.id),x))o.push(merge3(B.get(x.id),x,C.get(x.id)))});
      cur.forEach(x=>{if(!M.has(x.id)&&!B.has(x.id))o.push(x)});
      return o;
    }
    return mine;
  }
  /* each edit is kept with what was on screen before it, and replayed in order, so only what was really changed is ever sent */
  const applyPatch=(cur,it)=>{let o={...(cur||{})};it.steps.forEach(s=>{const n={...o};Object.keys(s.patch).forEach(k=>{n[k]=merge3(s.base[k],s.patch[k],n[k])});o=n});return o};
  const brandNew=new Set();   // budgets created just now on this device: the only ones allowed to start empty

  /* ----- locked budgets (server/lock.sql) -----
     A locked budget is scrambled here, on the phone, before it is sent. The key comes from the recovery code, which is kept
     only on this device and never sent anywhere, so nobody with the database can read the budget. Each record is tied to its own
     place, so one can't be swapped for another. Still readable: which budget, the kind and id of a record, and when it was saved. */
  const LKEY='cc-lock:',lockAt=hid=>LKEY+(user?user.uid:'')+'|'+hid;
  const lockGet=hid=>{try{return JSON.parse(localStorage.getItem(lockAt(hid)))}catch(e){return null}};
  const lockPut=(hid,v)=>{if(v)localStorage.setItem(lockAt(hid),JSON.stringify(v));else localStorage.removeItem(lockAt(hid))};
  const LOCK_TRY=12e4;   // {c:code, t:when} = a change to the lock that the server has not confirmed yet
  const isEnc=d=>!!d&&d.enc===1&&typeof d.ct==='string';
  const lockErr=why=>Object.assign(new Error(why==='off'?'The lock on this budget was turned off.':'This budget is locked. Enter your recovery code.'),{locked:why});
  const cleanCode=c=>String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const b64=u=>{let t='';for(let i=0;i<u.length;i+=8192)t+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(t)},unb64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0)),utf=t=>new TextEncoder().encode(t);
  const lockKeys=new Map();
  function lockKey(hid,code){
    const k=hid+'|'+code;
    if(!lockKeys.has(k))lockKeys.set(k,crypto.subtle.importKey('raw',utf(code),'HKDF',false,['deriveKey']).then(m=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf('sown:'+hid),info:utf('budget')},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])));
    return lockKeys.get(k);
  }
  const place=(hid,kind,id)=>utf(JSON.stringify([hid,kind,id]));
  async function seal(hid,code,kind,id,data){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    return{enc:1,iv:b64(iv),ct:b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:place(hid,kind,id)},await lockKey(hid,code),utf(JSON.stringify(data)))))};
  }
  async function unseal(hid,code,kind,id,d){
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(d.iv),additionalData:place(hid,kind,id)},await lockKey(hid,code),unb64(d.ct))));
  }
  const lockCbs=new Set(),plainNow=new Set();   // plainNow: budgets the server has shown to be unlocked
  /* what one record says. Throws when it is locked and this device has no code for it. */
  async function readDoc(hid,kind,id,d){
    if(!isEnc(d))return d;
    const L=lockGet(hid);if(!L)throw lockErr('need');
    try{return await unseal(hid,L.c,kind,id,d)}catch(e){throw lockErr('need')}
  }
  async function openRows(hid,rows){
    const main=rows.find(r=>r.kind==='cfg'&&r.id==='main'),L=lockGet(hid);
    if(main&&!isEnc(main.data)){
      if(L&&!L.t)throw lockErr('off');   // never go back to sending readable data without asking
      if(L&&Date.now()-L.t>LOCK_TRY)lockPut(hid,null);
      plainNow.add(hid);
    }else if(main){
      plainNow.delete(hid);await readDoc(hid,'cfg','main',main.data);   // wrong or missing code: stop here
      if(L.t)lockPut(hid,{c:L.c});
    }
    const out=await Promise.all(rows.map(async r=>{
      if(!isEnc(r.data))return r;
      try{return{...r,data:await readDoc(hid,r.kind,r.id,r.data)}}
      catch(e){if(!main||!L)throw e;console.error('A record could not be opened',r.kind,r.id);return null}
    }));
    return out.filter(Boolean);
  }
  /* what to send for one record. Asks the server first when this device doesn't know yet if the budget is locked. */
  async function writeDoc(hid,kind,id,data){
    const p=pollers[hid],L=lockGet(hid);
    if(p&&p.lockWait)throw lockErr(p.lockWait);
    if(L)return seal(hid,L.c,kind,id,data);
    if(!plainNow.has(hid)&&!brandNew.has(hid)){
      const r=await api('/docs?household_id=eq.'+q(hid)+'&kind=eq.cfg&id=eq.main&select=data');
      if(r&&r[0]&&isEnc(r[0].data)){if(p&&p.subs.size)p.refresh();throw lockErr('need')}
      if(r&&r[0])plainNow.add(hid);
    }
    return data;
  }
  const lockClash=e=>/budget is (not )?locked/i.test(e.message);

  /* every row of a budget, however many there are */
  const allRows=async hid=>openRows(hid,await rawRows(hid));
  async function rawRows(hid){
    const out=[],N=5000;
    for(;;){const r=await api('/docs?household_id=eq.'+q(hid)+'&select=kind,id,data&order=kind,id&limit='+N+(out.length?'&offset='+out.length:''));
      if(!Array.isArray(r))throw new Error('Could not read this budget. Trying again.');
      out.push(...r);if(r.length<N)return out}
  }
  /* a short mark from the server that is different after any change (server/speed.sql). While it stays the same there is nothing to download.
     Without that part on the server, the whole budget is read every time, as before. */
  let noStamp=0;
  async function stampOf(hid){
    if(Date.now()<noStamp)return null;
    try{return await api('/rpc/budget_stamp',{method:'POST',body:JSON.stringify({hid})})}
    catch(e){if([400,404,405,406].includes(e.status)&&!/not ready/i.test(e.message)){noStamp=Date.now()+6e5;return null}throw e}
  }
  const FULL_MS=5*6e4;   // read everything this often anyway
  let focus=null;   // the budget on screen; others are checked less often

  /* ----- one shared poller per budget ----- */
  const pollers={};
  function poller(hid){
    if(pollers[hid])return pollers[hid];
    const saved=cache&&cache.rows&&cache.rows[hid];
    const p={server:saved?{...saved}:null,rows:null,subs:new Set(),timer:null,busy:false,sig:'',fresh:false,loaded:false,q:new Map(),writes:0,blank:0,sending:null};
    const pre=QKEY+(user?user.uid:'')+'|'+hid+'|';
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(pre)){const it=JSON.parse(localStorage.getItem(k));if(it&&it.op==='patch'&&!it.steps)it.steps=[{base:it.base||{},patch:it.patch||{}}];if(it&&it.op)p.q.set(k.slice(pre.length),it)}}}catch(e){}
    p.keep=key=>{const it=p.q.get(key);try{if(it)localStorage.setItem(pre+key,JSON.stringify(it));else localStorage.removeItem(pre+key)}catch(e){}};
    p.show=()=>{ // what the app sees = the server's copy plus my changes that are still being saved
      if(!p.server&&!p.q.size){p.rows=null;return}
      const m={...(p.server||{})};
      p.q.forEach((it,key)=>{if(it.op==='del')delete m[key];else if(it.op==='set')m[key]=it.data;else if(m[key]||brandNew.has(hid)||p.blank>5)m[key]=applyPatch(m[key],it)});
      p.rows=m;
    };
    p.show();
    p.ready=new Promise(r=>p.gotFresh=r);
    const byKind=k=>Object.entries(p.rows||{}).filter(([key])=>key.startsWith(k+'/')).map(([key,d])=>({id:key.slice(k.length+1),d}));
    p.byKind=byKind;
    p.notify=()=>p.subs.forEach(s=>{try{s(byKind)}catch(e){console.error(e)}});
    p.refresh=async()=>{
      if(p.busy||p.lockWait||p.hold)return;p.busy=true;let again=false;
      try{
        const w=p.writes;
        // the mark is read before the budget, so a change in between is picked up next time, never missed
        const stamp=p.loaded?await stampOf(hid):null;
        if(stamp&&stamp===p.stamp&&w===p.writes&&Date.now()-p.fullAt<FULL_MS)return;
        const rows=await allRows(hid);
        const map={};rows.forEach(r=>{map[r.kind+'/'+r.id]=r.data});
        // An existing budget always has settings. An answer without them is a server hiccup, never an empty budget.
        if(!map['cfg/main']&&!brandNew.has(hid)){
          p.blank++;
          if((p.server&&p.server['cfg/main'])||p.blank<6){again=p.blank<6;throw new Error('Could not read this budget. Trying again.')}
        }else p.blank=0;
        if(w!==p.writes){again=true;return}   // something was saved while this was loading: ask again
        p.loaded=true;p.stamp=stamp;p.fullAt=Date.now();
        const sig=JSON.stringify(rows.map(r=>[r.kind,r.id,r.data]).sort());
        const first=!p.fresh;p.fresh=true;
        if(first||sig!==p.sig){p.server=map;p.sig=sig;p.show();p.stash();p.gotFresh();p.notify()}
      }catch(e){if(e.locked){p.lockWait=e.locked;lockCbs.forEach(f=>f(hid,e.locked))}else{if(!p.loaded)again=true;p.errs.forEach(f=>f(e))}}
      finally{p.busy=false;if(!again)p.tries=0;else if(p.subs.size)setTimeout(p.refresh,Math.min(8000,600*1.5**(p.tries=(p.tries||0)+1)))}
      if(p.q.size)p.flush();
    };
    p.stash=()=>{if(cache){const r={};Object.keys(pollers).forEach(k=>{if(pollers[k].server)r[k]=pollers[k].server});r[hid]=p.server;cache.rows=r;saveCache()}};
    p.errs=new Set();
    p.start=()=>{if(!p.timer)p.timer=setInterval(()=>{if(document.hidden||(focus&&focus!==hid&&p.fresh&&(p.lap=(p.lap||0)+1)%5))return;p.refresh()},POLL_MS)};
    /* one change: shown at once, kept on this device, then sent */
    p.add=(kind,id,it)=>{
      const key=kind+'/'+id,old=p.q.get(key);
      if(it.op==='patch'){
        const now=(p.rows&&p.rows[key])||{},step={base:{},patch:it.patch};Object.keys(it.patch).forEach(k=>{step.base[k]=now[k]===undefined?null:now[k]});
        if(old&&old.op==='set')it={op:'set',data:{...old.data,...it.patch}};
        else if(old&&old.op==='patch'){
          it=old;
          if(!p.sending&&it.steps.length>40){const was=(p.server&&p.server[key])||{},all={base:{},patch:{}};it.steps.forEach(s=>Object.keys(s.patch).forEach(k=>{all.base[k]=was[k]===undefined?null:was[k];all.patch[k]=now[k]}));it.steps=[all]}
          it.steps.push(step);
        }else it={op:'patch',steps:[step]};
      }
      it.n=Date.now()+Math.random();
      p.q.set(key,it);p.keep(key);p.show();p.notify();tellSync();
      return p.flush().then(()=>{if(it.err)throw it.err});
    };
    p.send=async(key,it)=>{
      const at=key.indexOf('/'),kind=key.slice(0,at),id=key.slice(at+1);
      const one='/docs?household_id=eq.'+q(hid)+'&kind=eq.'+kind+'&id=eq.'+q(id);
      if(it.op==='del'){await api(one,{method:'DELETE'});delete p.server?.[key];return}
      let data=it.data;
      if(it.op==='patch'){
        // Build on what the server has right now, and only save if nobody changed it in between.
        // If another phone got there first, read again and combine both changes.
        let was=null;
        for(let i=0;;i++){
          const r=await api(one+'&select=data,updated_at'),now=r&&r[0];
          if(!(now&&now.data)){
            if(!brandNew.has(hid)&&p.blank<6)throw new Error('settings missing');
            data=applyPatch(null,it);break;
          }
          data=applyPatch(await readDoc(hid,kind,id,now.data),it);
          if(was===now.updated_at)break;   // nobody else changed it, so the check itself is not working here: save the plain way
          was=now.updated_at;
          const done=await api(one+'&updated_at=eq.'+q(now.updated_at)+'&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({data:await writeDoc(hid,kind,id,data),updated_at:new Date().toISOString()})}).catch(e=>{if([400,404,405,406].includes(e.status)&&!/blocked:|not ready/i.test(e.message))return[];throw e});
          if(done&&done.length){p.server={...(p.server||{}),[key]:data};return}
          if(i>=6)throw new Error('busy, trying again');
          await new Promise(r=>setTimeout(r,60+Math.random()*200*(i+1)));
        }
      }
      await api('/docs?on_conflict=household_id,kind,id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
        body:JSON.stringify({household_id:hid,kind,id,data:await writeDoc(hid,kind,id,data),updated_at:new Date().toISOString()})});
      p.server={...(p.server||{}),[key]:data};if(key==='cfg/main')brandNew.delete(hid);
    };
    p.flush=()=>p.hold?Promise.resolve():p.sending||(p.sending=(async()=>{
      const failed=new Set();
      for(;;){
        const nx=[...p.q].find(([k])=>!failed.has(k));if(!nx)break;
        const [key,it]=nx,sent=it.op==='patch'?it.steps.length:0;
        try{
          await p.send(key,sent?{op:'patch',steps:it.steps.slice(0,sent)}:it);
          p.writes++;p.sig='';
          const cur=p.q.get(key);
          if(cur===it){if(sent&&it.steps.length>sent)it.steps=it.steps.slice(sent);else p.q.delete(key)}   // edits made while saving stay queued
          const seen=JSON.stringify(p.rows&&p.rows[key]);
          p.keep(key);p.show();p.stash();
          if(JSON.stringify(p.rows[key])!==seen)p.notify();   // another phone's change was combined in: show it before any new edit
        }catch(e){
          // only a clear refusal ends the attempts; anything else stays queued and is tried again
          if(lockClash(e))plainNow.delete(hid);   // locked or unlocked on another phone just now: read it again, then send
          const refused=!lockClash(e)&&/blocked:|cannot be deleted/i.test(e.message)||e.status===413||(e.status===403&&(it.no=(it.no||0)+1)>10);
          if(refused){it.err=e;if(p.q.get(key)===it){p.q.delete(key);p.keep(key)}p.show();p.notify();tellSync(e)}
          else{failed.add(key);if(e.locked||!e.status||e.status>=500||e.status===401||e.status===429)break}
        }
      }
    })().finally(()=>{p.sending=null;tellSync()}));
    pollers[hid]=p;return p;
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)Object.values(pollers).forEach(p=>p.subs.size&&p.refresh())});
  window.addEventListener('online',()=>Object.values(pollers).forEach(p=>p.subs.size&&p.refresh()));
  /* keep trying anything that has not reached the server, including from an earlier visit */
  const retryAll=()=>{if(!user)return;
    try{const pre=QKEY+user.uid+'|';for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(pre))poller(k.slice(pre.length).split('|')[0])}}catch(e){}
    Object.values(pollers).forEach(p=>p.q.size&&p.flush());
  };
  setInterval(retryAll,3000);window.addEventListener('online',retryAll);
  function subscribe(hid,fn,err){
    const p=poller(hid);p.subs.add(fn);if(err)p.errs.add(err);p.start();
    if(p.lockWait)setTimeout(()=>p.lockWait&&lockCbs.forEach(f=>f(hid,p.lockWait)),0);
    else if(!p.fresh)p.refresh();
    if(p.rows)setTimeout(()=>p.subs.has(fn)&&fn(p.byKind),0);
    return()=>{p.subs.delete(fn);if(err)p.errs.delete(err);if(!p.subs.size){clearInterval(p.timer);p.timer=null}};
  }
  const parsePath=path=>{const [c,id]=path.split('/');if(c==='cash')return{kind:'cfg',id:CASHID+id};return{kind:KIND[c],id}};

  if(cache){
    user=cache.user;     // open with the saved budget and confirm the sign-in behind it
    checking=loadSession().then(()=>{checking=null;if(!user||user.uid!==(shown&&shown.uid)||user.ok!==shown.ok){shown=user;emit()}});
  }else if(bearer)await loadSession();
  else{ // nobody has signed in on this phone: show the sign-in screen now, and wake the server while they type
    authFetch('/get-session',{},true).then(({j,headers})=>{
      if(user||(RELAY&&bearer)||!(j&&j.user))return;
      if(RELAY)keepBearer('cookie');
      const t=headers.get('set-auth-jwt');if(t){jwt=t;jwtExp=parseExp(t)}
      user=toUser(j.user);cacheFor(user);shown=user;emit();
    }).catch(()=>{});
  }

  shown=user;

  /* New accounts are only for people in the US and its territories. Cloudflare, which serves the app, answers this address itself
     with the country of the connection. Nothing is saved. Signing in never asks, so an account keeps working on a trip. */
  const US=['US','PR','GU','VI','AS','MP','UM'];
  let here=null;
  const inUS=()=>here||(here=timed('/cdn-cgi/trace',{cache:'no-store'},15000).then(({r,txt})=>{
    const m=/^loc=(\w\w)$/m.exec(txt);if(!r.ok||!m)throw new Error('no country');return US.includes(m[1]);
  }).then(ok=>{if(!ok)here=null;return ok},()=>{here=null;throw new Error('We could not check your location. Check your internet and try again.')}));

  return{
    name:'neon',
    google:false,

    onAuth(cb){authCbs.add(cb);setTimeout(()=>cb(user),0);return()=>authCbs.delete(cb)},
    async signIn(email,pw){
      if(RELAY)bearer=null;   // always start clean, never with a leftover session
      await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email,password:pw})});await loadSession();
      if(!user)throw new Error('Your password is right, but this phone could not stay signed in. Try again.');
      shown=user;emit();
    },
    inUS,
    async signUp(name,email,pw){
      if(!await inUS()){const e=new Error('New accounts can only be made in the United States right now.');e.code='NOT_IN_US';throw e}
      if(RELAY)bearer=null;
      await authFetch('/sign-up/email',{method:'POST',body:JSON.stringify({name,email,password:pw})});
      await loadSession();
      if(!user){await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email,password:pw})});await loadSession()}
      if(!user)throw new Error('Your account was made. Sign in to continue.');
      shown=user;emit();
    },
    /* a short code sent to the email address proves it is really theirs */
    async sendCode(email){await authFetch('/email-otp/send-verification-otp',{method:'POST',body:JSON.stringify({email,type:'email-verification'})})},
    async confirmEmail(email,otp,pw){
      await authFetch('/email-otp/verify-email',{method:'POST',body:JSON.stringify({email,otp})});
      jwt=null;await loadSession();
      if(!user&&pw){await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email,password:pw})});await loadSession()}
      if(!user)throw new Error('Your email is confirmed. Sign in to continue.');
      user.ok=true;cacheFor(user);shown=user;emit();
    },
    /* wrong address at sign-up: take back the account that was just made, never one that has a budget. Nothing saved on this phone is touched. */
    async undoSignUp(){if(user&&user.ok===false)try{if(!(await api('/households?select=id')).length)await api('/rpc/delete_account',{method:'POST',body:'{}'})}catch(e){}await this.signOut()},
    async signInGoogle(){throw new Error('Google sign-in is not turned on.')},
    async resetPassword(email){
      const redirectTo=location.origin+location.pathname+'?reset=1';
      const body=JSON.stringify({email,redirectTo});
      try{await authFetch('/request-password-reset',{method:'POST',body})}
      catch(e){if(e.status===404)await authFetch('/forget-password',{method:'POST',body});else throw e}
    },
    async completeReset(token,newPassword){await authFetch('/reset-password',{method:'POST',body:JSON.stringify({token,newPassword})})},
    async signOut(){const was=user;try{await Promise.race([Promise.all(Object.values(pollers).map(p=>p.q.size?p.flush():0)),new Promise(r=>setTimeout(r,4000))])}catch(e){}try{await authFetch('/sign-out',{method:'POST',body:'{}'})}catch(e){}user=null;jwt=null;bearer=null;dropCache();try{localStorage.removeItem(KEY);if(was)Object.keys(localStorage).filter(k=>k.startsWith(LKEY+was.uid+'|')).forEach(k=>localStorage.removeItem(k))}catch(e){}lockKeys.clear();plainNow.clear();Object.values(pollers).forEach(p=>clearInterval(p.timer));Object.keys(pollers).forEach(k=>delete pollers[k]);emit()},

    myHouseholds(uid,cb,onError){
      let stop=false;
      if(cache&&cache.houses&&cache.houses.length)setTimeout(()=>{if(!stop&&!got)cb(cache?cache.houses:[],true)},0);
      let got=false;
      const load=async()=>{
        try{
          const [hh,mm]=await Promise.all([api('/households?select=id,name,owner,personal,code').catch(e=>{if(e.status!==400&&e.status!==404)throw e;return api('/households?select=id,name,owner,personal')}),api('/members?select=household_id')]);
          const n={};mm.forEach(m=>n[m.household_id]=(n[m.household_id]||0)+1);
          const list=hh.map(h=>({id:h.id,name:h.name||'Our budget',owner:h.owner||null,personal:!!h.personal,code:h.code||h.id,count:n[h.id]||1}));
          if(!stop){
            got=true;
            if(list.length){                                     // no longer in a budget: forget its copy and stop trying to save to it
              const ids=new Set(list.map(x=>x.id));
              Object.keys(pollers).forEach(k=>{if(!ids.has(k)&&!brandNew.has(k)&&!pollers[k].subs.size){clearInterval(pollers[k].timer);pollers[k].q.clear();delete pollers[k]}});
              if(cache&&cache.rows)Object.keys(cache.rows).forEach(k=>{if(!ids.has(k)&&!brandNew.has(k))delete cache.rows[k]});
            }
            if(cache){cache.houses=list;saveCache()}cb(list)}
        }catch(e){if(!stop)(onError||console.error)(e)}
      };
      load();loaders.add(load);const t=setInterval(()=>{if(!document.hidden)load()},15000);
      return()=>{stop=true;loaders.delete(load);clearInterval(t)};
    },
    /* saving status: how many changes are still waiting to reach the server */
    pending:()=>Object.values(pollers).reduce((n,p)=>n+p.q.size,0),
    onSync(cb){syncCbs.add(cb);return()=>syncCbs.delete(cb)},
    rest:api,   // signed-in database calls, used by premium.js
    async fn(path,body){   // calls the Premium server
      const r=await fetch(cfg.functionUrl.replace(/\/+$/,'')+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await getJwt()},body:JSON.stringify(body||{})});
      const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Something went wrong. Try again.');return j;
    },
    focus(hid){focus=hid},
    async memberCount(hid){const r=await api('/members?household_id=eq.'+q(hid)+'&select=user_id');if(!Array.isArray(r)||!r.length)throw new Error('Could not check who is in this budget.');return r.length},
    async members(hid){const r=await api('/members?household_id=eq.'+q(hid)+'&select=user_id&order=joined_at');if(!Array.isArray(r)||!r.length)throw new Error('Could not check who is in this budget.');return r.map(x=>x.user_id)},
    async newCode(hid){const c=await api('/rpc/reset_code',{method:'POST',body:JSON.stringify({hid})});reloadHouses();return c},
    async removeMember(hid,uid){const c=await api('/rpc/remove_member_copy',{method:'POST',body:JSON.stringify({hid,uid})});reloadHouses();return c},
    /* signs in again with the current password first, so an unlocked phone is not enough, then keeps only this device signed in */
    async changePassword(was,now){
      await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email:user.email,password:was})});
      await authFetch('/change-password',{method:'POST',body:JSON.stringify({currentPassword:was,newPassword:now,revokeOtherSessions:true})});
      jwt=null;await newJwt();
    },
    async signOutOthers(){await authFetch('/revoke-other-sessions',{method:'POST',body:'{}'})},
    /* asks for the password again, so nobody holding an unlocked phone can do this */
    async deleteAccount(pw,before){
      const was=user;await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email:was.email,password:pw})});await newJwt();
      if(before)await before();
      await api('/rpc/delete_account',{method:'POST',body:'{}'});
      Object.values(pollers).forEach(p=>{clearInterval(p.timer);p.q.clear()});Object.keys(pollers).forEach(k=>delete pollers[k]);
      user=null;jwt=null;bearer=null;dropCache();
      try{Object.keys(localStorage).filter(k=>/^(cc-|cc_|b5030-|budget-5030)/.test(k)).forEach(k=>localStorage.removeItem(k))}catch(e){}
      emit();
    },
    /* ----- the lock ----- */
    onLock(cb){lockCbs.add(cb);Object.entries(pollers).forEach(([hid,p])=>p.lockWait&&cb(hid,p.lockWait));return()=>lockCbs.delete(cb)},
    lockCode(hid){const L=lockGet(hid);return L?L.c:''},
    anyLock(){try{return !!user&&Object.keys(localStorage).some(k=>k.startsWith(LKEY+user.uid+'|'))}catch(e){return false}},
    makeLockCode(){const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return[...crypto.getRandomValues(new Uint8Array(24))].map(b=>a[b%32]).join('')},   // 120 random bits
    /* opens a locked budget on this device */
    async enterLockCode(hid,typed){
      const c=cleanCode(typed),r=await api('/docs?household_id=eq.'+q(hid)+'&kind=eq.cfg&id=eq.main&select=data'),d=r&&r[0]&&r[0].data;
      if(!d)throw new Error('Could not read this budget. Try again.');
      if(isEnc(d)){try{await unseal(hid,c,'cfg','main',d)}catch(e){throw new Error('That code doesn\u2019t open this budget. Check each letter and number.')}lockPut(hid,{c})}
      const p=poller(hid);p.lockWait='';await p.refresh();
    },
    /* the lock was turned off on another device, and the person says that was them */
    async acceptUnlocked(hid){lockPut(hid,null);const p=poller(hid);p.lockWait='';await p.refresh()},
    /* locks or unlocks a whole budget in one step on the server: all of it changes, or none of it */
    async setLock(hid,on,code){
      const p=poller(hid),one='/docs?household_id=eq.'+q(hid)+'&kind=eq.cfg&id=eq.main&select=data';
      await p.flush();if(p.q.size)throw new Error('Some changes are still being saved. Try again in a moment.');
      p.hold=true;
      try{
        const stamp=await stampOf(hid);if(!stamp)throw new Error('The lock isn\u2019t available right now. Try again later.');
        const raw=await rawRows(hid),rows=await openRows(hid,raw);
        if(rows.length!==raw.length)throw new Error('Part of this budget could not be read, so nothing was changed.');
        const c=on?cleanCode(code):lockGet(hid).c;
        const docs=await Promise.all(rows.map(async r=>({kind:r.kind,id:r.id,data:on?await seal(hid,c,r.kind,r.id,r.data):r.data})));
        lockPut(hid,{c,t:Date.now()});   // kept before sending, so a lost answer can't leave this phone without the code
        if(!lockGet(hid))throw new Error('This browser can\u2019t keep the code. Nothing was changed.');
        try{await api('/rpc/set_lock',{method:'POST',body:JSON.stringify({hid,turn_on:on,stamp,rows:docs})})}
        catch(e){
          const now=await api(one).catch(()=>null);   // did it go through anyway?
          if(!now||!now[0])throw e;
          if(isEnc(now[0].data)!==on){lockPut(hid,on?null:{c});throw e}
        }
        lockPut(hid,on?{c}:null);plainNow.delete(hid);
      }finally{p.hold=false;p.writes++;p.sig='';p.refresh()}
    },
    /* a complete, confirmed copy of a budget, with anything still waiting to be saved on top */
    async readAll(hid,mayBeNew){
      const p=poller(hid),m={};(await allRows(hid)).forEach(r=>{m[r.kind+'/'+r.id]=r.data});
      if(!m['cfg/main']&&!mayBeNew)throw new Error('Could not read your budget.');
      p.q.forEach((it,k)=>{if(it.op==='del')delete m[k];else if(it.op==='set')m[k]=it.data;else if(m[k])m[k]=applyPatch(m[k],it)});
      return JSON.parse(JSON.stringify(m));
    },
    /* add many records at once. Each request saves all of its records or none. */
    async addAll(hid,docs){
      const at=new Date().toISOString(),H={Prefer:'resolution=merge-duplicates,return=minimal'},path='/docs?on_conflict=household_id,kind,id';
      const rows=await Promise.all(docs.map(async d=>({household_id:hid,kind:d.kind,id:d.id,data:await writeDoc(hid,d.kind,d.id,d.data),updated_at:at})));
      for(let i=0;i<rows.length;i+=400){
        const part=rows.slice(i,i+400);
        try{await api(path,{method:'POST',headers:H,body:JSON.stringify(part)})}
        catch(e){if(![400,404,405,406,415,422].includes(e.status)||/blocked:|not ready/i.test(e.message))throw e;
          for(const r of part)await api(path,{method:'POST',headers:H,body:JSON.stringify(r)})}
      }
      if(rows.some(r=>r.kind==='cfg'&&r.id==='main'))brandNew.delete(hid);
      const p=poller(hid);p.writes++;p.sig='';if(p.subs.size)p.refresh();
    },
    async createHousehold(uid,name){const c=await api('/rpc/create_household',{method:'POST',body:JSON.stringify({hname:name})});brandNew.add(c);reloadHouses();return c},
    async ensurePersonal(name){
      const r=await api('/rpc/ensure_personal_household',{method:'POST',body:JSON.stringify({hname:name})});
      const row=Array.isArray(r)?r[0]:r;if(row.is_new)brandNew.add(row.pid);reloadHouses();return{id:row.pid,isNew:!!row.is_new};
    },
    async joinHousehold(uid,code){
      try{const c=await api('/rpc/join_household',{method:'POST',body:JSON.stringify({code})});reloadHouses();return c}
      catch(e){throw new Error(/no such budget/i.test(e.message)?'No budget found with that invite code.':e.message)}
    },
    async renameHousehold(code,name){await api('/households?id=eq.'+q(code),{method:'PATCH',body:JSON.stringify({name})});reloadHouses()},
    async deleteHousehold(code){await api('/rpc/delete_household',{method:'POST',body:JSON.stringify({code})});reloadHouses()},
    async leaveHousehold(uid,code){await api('/rpc/leave_household',{method:'POST',body:JSON.stringify({code})});reloadHouses()},

    db(hid){
      return{
        stale:()=>!poller(hid).fresh,
        doc(path){
          const {kind,id}=parsePath(path);
          return{
            set:d=>poller(hid).add(kind,id,{op:'set',data:JSON.parse(JSON.stringify(d))}),
            update:d=>poller(hid).add(kind,id,{op:'patch',patch:JSON.parse(JSON.stringify(d))}),
            delete:()=>poller(hid).add(kind,id,{op:'del'}),
            async get(){const r=await api('/docs?household_id=eq.'+q(hid)+'&kind=eq.'+kind+'&id=eq.'+q(id)+'&select=data');const p=poller(hid),key=kind+'/'+id;let d=r[0]&&await readDoc(hid,kind,id,r[0].data);if(p.q.has(key)){const it=p.q.get(key);d=it.op==='set'?it.data:it.op==='del'?undefined:applyPatch(d,it)}return{exists:d!==undefined,data:()=>d}},
            onSnapshot(cb,err){
              return subscribe(hid,by=>{const r=by(kind).find(x=>x.id===id);cb({exists:!!r,data:()=>r&&r.d,fromCache:!poller(hid).fresh})},err);
            }
          };
        },
        collection(path){
          const cash=path==='cash',kind=cash?'cfg':KIND[path],mine=l=>cash?l.filter(x=>x.id.startsWith(CASHID)):l;
          return{onSnapshot(cb,err){
            return subscribe(hid,by=>cb({docs:mine(by(kind)).map(x=>({id:x.id,data:()=>x.d})),fromCache:false}),err);
          }};
        }
      };
    }
  };
}
