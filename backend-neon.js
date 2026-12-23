/* Common Cents cloud backend: Neon Auth (accounts) + Neon Data API (data), plain fetch, no libraries.
   Loaded by backend-loader.js only when config.js has the Neon URLs.

   Tables (all protected by row-level security so only members of a budget can see it):
     households(id = invite code, name)      members(household_id, user_id)
     docs(household_id, kind, id, data jsonb)   kind = cfg | expense | goal | payoff
   Live sync = the app re-checks the budget every few seconds (and instantly when you return to it). */

const KIND={budgetcfg:'cfg',expenses:'expense',goals:'goal',payoffs:'payoff'};
const DEFAULT_POLL_MS=4000;

export async function createBackend(cfg){
  const POLL_MS=cfg.pollMs||DEFAULT_POLL_MS;
  const AUTH=cfg.authUrl.replace(/\/+$/,''), API=cfg.apiUrl.replace(/\/+$/,'');
  const KEY='cc_neon_session';
  let bearer=null; try{bearer=localStorage.getItem(KEY)}catch(e){}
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
  const toUser=u=>u?{uid:u.id,email:u.email||'',name:u.name||(u.email||'').split('@')[0]||'You'}:null;
  function parseExp(t){try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp*1000}catch(e){return Date.now()+10*60*1000}}

  async function authFetch(path,opts={}){
    const headers={'Content-Type':'application/json',...(opts.headers||{})};
    if(bearer)headers.Authorization='Bearer '+bearer;
    const r=await fetch(AUTH+path,{credentials:'include',...opts,headers});
    const tok=r.headers.get('set-auth-token');
    if(tok){bearer=tok;try{localStorage.setItem(KEY,tok)}catch(e){}}
    const j=await r.json().catch(()=>null);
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
      if(cache&&bearer&&!(e.status===401||e.status===403)){user=cache.user;return user}
      user=null;
    }
    if(user)cacheFor(user);
    else{jwt=null;bearer=null;dropCache();try{localStorage.removeItem(KEY)}catch(e){}}
    return user;
  }
  let jwtWait=null;   // several requests at once share one token check
  function getJwt(){
    if(jwt&&Date.now()<jwtExp-60000)return Promise.resolve(jwt);
    return jwtWait||(jwtWait=(checking?checking.then(()=>jwt&&Date.now()<jwtExp-60000?jwt:newJwt()):newJwt()).finally(()=>{jwtWait=null}));
  }
  let checking=null;
  async function newJwt(){
    let t=null;
    try{const {j,headers}=await authFetch('/get-session');t=headers.get('set-auth-jwt');if(!t&&j&&j.session&&j.session.access_token)t=j.session.access_token}catch(e){}
    if(!t){try{const {j}=await authFetch('/token');t=j&&j.token}catch(e){}}
    if(!t)throw new Error('Please sign in again.');
    jwt=t;jwtExp=parseExp(t);return t;
  }
  async function api(path,opts={}){
    const t=await getJwt();
    const r=await fetch(API+path,{...opts,headers:{'Content-Type':'application/json',Authorization:'Bearer '+t,...(opts.headers||{})}});
    if(r.status===401){jwt=null}
    const txt=await r.text();let j=null;try{j=txt?JSON.parse(txt):null}catch(e){}
    if(!r.ok){const e=new Error((j&&(j.message||j.hint))||('Request failed ('+r.status+')'));e.status=r.status;throw e}
    return j;
  }
  const q=encodeURIComponent;
  const loaders=new Set();const reloadHouses=()=>loaders.forEach(f=>f());

  /* ----- one shared poller per budget ----- */
  const pollers={};
  function poller(hid){
    if(pollers[hid])return pollers[hid];
    const saved=cache&&cache.rows&&cache.rows[hid];
    const p={rows:saved?{...saved}:null,subs:new Set(),timer:null,busy:false,sig:'',fresh:false,loaded:false};
    p.ready=new Promise(r=>p.gotFresh=r);
    const byKind=k=>Object.entries(p.rows||{}).filter(([key])=>key.startsWith(k+'/')).map(([key,d])=>({id:key.slice(k.length+1),d}));
    p.notify=()=>p.subs.forEach(s=>{try{s(byKind)}catch(e){console.error(e)}});
    p.refresh=async()=>{
      if(p.busy)return;p.busy=true;
      try{
        const rows=await api('/docs?household_id=eq.'+q(hid)+'&select=kind,id,data&limit=5000');
        p.loaded=true;const map={};rows.forEach(r=>{map[r.kind+'/'+r.id]=r.data});
        const sig=JSON.stringify(rows.map(r=>[r.kind,r.id,r.data]).sort());
        const first=!p.fresh;p.fresh=true;
        if(first||sig!==p.sig){p.rows=map;p.sig=sig;if(cache){cache.rows={[hid]:map};saveCache()}p.gotFresh();p.notify()}
      }catch(e){p.errs.forEach(f=>f(e))}
      finally{p.busy=false}
    };
    p.errs=new Set();
    p.load=async()=>{ // saved data must be here before we change any of it
      for(let i=0;i<20&&!p.loaded;i++){await p.refresh();if(!p.loaded)await new Promise(r=>setTimeout(r,500))}
      if(!p.loaded)throw new Error('Could not load this budget. Check your connection.');
    };
    p.start=()=>{if(!p.timer)p.timer=setInterval(()=>{if(!document.hidden)p.refresh()},POLL_MS)};
    p.local=(kind,id,data)=>{ // instant local echo of our own writes
      if(!p.rows)p.rows={};
      const key=kind+'/'+id;
      if(data===null)delete p.rows[key];else p.rows[key]=data;
      p.sig='';p.notify();
    };
    pollers[hid]=p;return p;
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)Object.values(pollers).forEach(p=>p.subs.size&&p.refresh())});
  window.addEventListener('online',()=>Object.values(pollers).forEach(p=>p.subs.size&&p.refresh()));
  function subscribe(hid,fn,err){
    const p=poller(hid);p.subs.add(fn);if(err)p.errs.add(err);p.start();
    if(!p.fresh)p.refresh();
    if(p.rows)setTimeout(()=>p.subs.has(fn)&&fn(k=>Object.entries(p.rows).filter(([key])=>key.startsWith(k+'/')).map(([key,d])=>({id:key.slice(k.length+1),d}))),0);
    return()=>{p.subs.delete(fn);if(err)p.errs.delete(err);if(!p.subs.size){clearInterval(p.timer);p.timer=null}};
  }
  const parsePath=path=>{const [c,id]=path.split('/');return{kind:KIND[c],id}};

  if(cache){
    user=cache.user;     // open with the saved budget and confirm the sign-in behind it
    checking=loadSession().then(()=>{checking=null;if(!user||user.uid!==(shown&&shown.uid)){shown=user;emit()}});
  }else await loadSession();
  let shown=user;

  return{
    name:'neon',
    google:false,

    onAuth(cb){authCbs.add(cb);setTimeout(()=>cb(user),0);return()=>authCbs.delete(cb)},
    async signIn(email,pw){await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email,password:pw})});await loadSession();emit()},
    async signUp(name,email,pw){
      await authFetch('/sign-up/email',{method:'POST',body:JSON.stringify({name,email,password:pw})});
      await loadSession();
      if(!user){await authFetch('/sign-in/email',{method:'POST',body:JSON.stringify({email,password:pw})});await loadSession()}
      emit();
    },
    async signInGoogle(){throw new Error('Google sign-in is not turned on.')},
    async resetPassword(email){
      const redirectTo=location.origin+location.pathname+'?reset=1';
      const body=JSON.stringify({email,redirectTo});
      try{await authFetch('/request-password-reset',{method:'POST',body})}
      catch(e){if(e.status===404)await authFetch('/forget-password',{method:'POST',body});else throw e}
    },
    async completeReset(token,newPassword){await authFetch('/reset-password',{method:'POST',body:JSON.stringify({token,newPassword})})},
    async signOut(){try{await authFetch('/sign-out',{method:'POST',body:'{}'})}catch(e){}user=null;jwt=null;bearer=null;dropCache();try{localStorage.removeItem(KEY)}catch(e){}Object.values(pollers).forEach(p=>clearInterval(p.timer));Object.keys(pollers).forEach(k=>delete pollers[k]);emit()},

    myHouseholds(uid,cb,onError){
      let stop=false;
      if(cache&&cache.houses&&cache.houses.length)setTimeout(()=>{if(!stop&&!got)cb(cache?cache.houses:[],true)},0);
      let got=false;
      const load=async()=>{
        try{
          const [hh,mm]=await Promise.all([api('/households?select=id,name,owner,personal'),api('/members?select=household_id')]);
          const n={};mm.forEach(m=>n[m.household_id]=(n[m.household_id]||0)+1);
          const list=hh.map(h=>({id:h.id,name:h.name||'Our budget',owner:h.owner||null,personal:!!h.personal,count:n[h.id]||1}));
          if(!stop){got=true;if(cache){cache.houses=list;saveCache()}cb(list)}
        }catch(e){if(!stop)(onError||console.error)(e)}
      };
      load();loaders.add(load);const t=setInterval(()=>{if(!document.hidden)load()},15000);
      return()=>{stop=true;loaders.delete(load);clearInterval(t)};
    },
    rest:api,   // signed-in database calls, used by premium.js
    async fn(path,body){   // calls the Premium server
      const r=await fetch(cfg.functionUrl.replace(/\/+$/,'')+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await getJwt()},body:JSON.stringify(body||{})});
      const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Something went wrong. Try again.');return j;
    },
    async createHousehold(uid,name){const c=await api('/rpc/create_household',{method:'POST',body:JSON.stringify({hname:name})});reloadHouses();return c},
    async ensurePersonal(name){
      const r=await api('/rpc/ensure_personal_household',{method:'POST',body:JSON.stringify({hname:name})});
      const row=Array.isArray(r)?r[0]:r;reloadHouses();return{id:row.pid,isNew:!!row.is_new};
    },
    async joinHousehold(uid,code){
      try{const c=await api('/rpc/join_household',{method:'POST',body:JSON.stringify({code})});reloadHouses();return c}
      catch(e){throw new Error(/no such budget/i.test(e.message)?'No budget found with that invite code.':e.message)}
    },
    async renameHousehold(code,name){await api('/households?id=eq.'+q(code),{method:'PATCH',body:JSON.stringify({name})});reloadHouses()},
    async deleteHousehold(code){await api('/rpc/delete_household',{method:'POST',body:JSON.stringify({code})});reloadHouses()},
    async leaveHousehold(uid,code){await api('/rpc/leave_household',{method:'POST',body:JSON.stringify({code})});reloadHouses()},

    db(hid){
      const upsert=async(kind,id,data)=>{
        const p=poller(hid);if(!p.loaded)await p.load();const prev=p.rows&&p.rows[kind+'/'+id];
        p.local(kind,id,data);
        try{
          await api('/docs?on_conflict=household_id,kind,id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
            body:JSON.stringify({household_id:hid,kind,id,data,updated_at:new Date().toISOString()})});
        }catch(e){if(prev===undefined)p.local(kind,id,null);else p.local(kind,id,prev);throw e}
      };
      return{
        stale:()=>!poller(hid).fresh,
        doc(path){
          const {kind,id}=parsePath(path);
          return{
            set:d=>upsert(kind,id,JSON.parse(JSON.stringify(d))),
            update:async d=>{const p=poller(hid);
              if(!p.fresh){
                // never build on a saved copy: wait for the real one, and don't overwrite a newer change from another phone
                const was=(p.rows&&p.rows[kind+'/'+id])||{};await Promise.race([p.ready,new Promise((_,no)=>setTimeout(()=>no(new Error('offline')),15000))]);const is=p.rows[kind+'/'+id]||{};
                if(Object.keys(d).some(k=>JSON.stringify(was[k])!==JSON.stringify(is[k])&&JSON.stringify(is[k])!==JSON.stringify(d[k]))){p.notify();throw new Error('changed elsewhere')}
              }
              const cur=(p.rows&&p.rows[kind+'/'+id])||{};await upsert(kind,id,JSON.parse(JSON.stringify({...cur,...d})))},
            async delete(){
              const p=poller(hid);p.local(kind,id,null);
              await api('/docs?household_id=eq.'+q(hid)+'&kind=eq.'+kind+'&id=eq.'+q(id),{method:'DELETE'});
            },
            async get(){const r=await api('/docs?household_id=eq.'+q(hid)+'&kind=eq.'+kind+'&id=eq.'+q(id)+'&select=data');return{exists:!!r.length,data:()=>r[0]&&r[0].data}},
            onSnapshot(cb,err){
              return subscribe(hid,by=>{const r=by(kind).find(x=>x.id===id);cb({exists:!!r,data:()=>r&&r.d,fromCache:!poller(hid).fresh})},err);
            }
          };
        },
        collection(path){
          const kind=KIND[path];
          return{onSnapshot(cb,err){
            return subscribe(hid,by=>cb({docs:by(kind).map(x=>({id:x.id,data:()=>x.d})),fromCache:false}),err);
          }};
        }
      };
    }
  };
}
