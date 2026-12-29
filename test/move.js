/* Moving to sownbudget.com. While config.js has movedTo set, the old github.io address sends people to the new one.
   Nothing is left behind: unsent changes go through first, and a budget kept only on this phone travels in the link itself
   (after the #, which is never sent to any server). A new address can't read what the old one stored, so this is the only way over. */
(function(){
  const to=(window.COMMON_CENTS_CONFIG||{}).movedTo||'',old=/\.github\.io$/.test(location.hostname)||!!window.CC_OLD_HOST;
  const LSK='budget-5030-20-v3',PREF=['b5030-fc2','cc-look','cc-layout','cc-rem','cc-cards'];
  const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}},put=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
  const hasBudget=s=>{try{const j=JSON.parse(s),c=j.cfg||{};return !!(Object.keys(j.expenses||{}).length||Object.keys(j.goals||{}).length||Object.keys(j.payoffs||{}).length||(c.bills||[]).length||(c.people||[]).some(p=>p.income>0))}catch(e){return false}};
  const enc=o=>btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const dec=s=>JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g,'+').replace(/_/g,'/')))));
  const unsent=()=>{try{for(let i=0;i<localStorage.length;i++)if(localStorage.key(i).startsWith('cc-q:'))return true}catch(e){}return false};

  if(!old){                                   // the new address: take in what the old one sent
    const m=/^#from=([\w-]+)$/.exec(location.hash);if(!m)return;
    history.replaceState(null,'',location.pathname+location.search);
    let o;try{o=dec(m[1])}catch(e){return}
    if(!o||typeof o!=='object')return;
    PREF.forEach(k=>{if(typeof o[k]==='string'&&get(k)===null)put(k,o[k])});
    if(typeof o[LSK]==='string'&&hasBudget(o[LSK])&&!hasBudget(get(LSK))&&!get('cc_neon_session'))window.CC_BRING=()=>{put(LSK,o[LSK]);put('cc-local','1')};
    return;
  }
  if(!to||window.CC_DEMO)return;
  const link=()=>{const o={};PREF.forEach(k=>{const v=get(k);if(v)o[k]=v});if(get('cc-local')==='1'&&hasBudget(get(LSK)))o[LSK]=get(LSK);return to+location.search+(Object.keys(o).length?'#from='+enc(o):'')};
  const here=link(),q=new URLSearchParams(location.search),passing=(q.get('join')||q.has('new')||(q.get('reset')&&q.get('token')))&&!unsent();
  // nobody signed in and nothing stored here, or just following a link: go straight there
  if(passing||(!get('cc_neon_session')&&!unsent()&&!hasBudget(get(LSK)))){window.CC_MOVING=true;location.replace(here);return}
  let skip=false;try{skip=sessionStorage.getItem('cc-moved')==='1'}catch(e){}
  if(skip)return;
  const t=setInterval(()=>{
    if(typeof backend==='undefined'||typeof showGate!=='function')return;
    const signedOut=backend&&!localOnly()&&!authUser;
    if(!localOnly()&&!(authUser&&activeHid&&cfgReady)&&!(signedOut&&!get('cc_neon_session')))return;   // still opening
    if(resetFirst||typingIn(document.body))return;
    const wait=!!(authUser&&backend.pending&&backend.pending()>0);
    if(wait)return;
    if(signedOut&&unsent())return;                       // sign in here first so the unsent changes are not lost
    clearInterval(t);
    const local=get('cc-local')==='1'&&hasBudget(get(LSK)),ios=/iPhone|iPad/.test(navigator.userAgent),url=new URL(to).hostname;
    const head=h('h2',{},'We have a new home');resetFirst=head;
    const row=(n,x)=>h('p',{style:'margin:0 0 10px;font-size:15px'},h('b',{},n+'. '),x);
    showGate(head,h('p',{class:'gmute'},'Sown now lives at ',h('b',{},url),'. '+(local?'Your budget comes with you when you tap the button.':'Your budget is saved to your account and is already there.')),
      row(1,local?'Tap the button below, then choose \u201cUse this budget.\u201d':'Tap the button below and sign in with the same email and password.'),
      row(2,ios?'To keep it on your Home Screen, open '+url+' in Safari, tap Share, then Add to Home Screen.':'Add it to your home screen from your browser menu.'),
      row(3,'Delete the old icon.'),
      h('a',{class:'addbtn',style:'display:block;text-align:center;text-decoration:none;margin-top:16px',href:link()},'Go to '+url),
      gLink('Not now',()=>{try{sessionStorage.setItem('cc-moved','1')}catch(e){}resetFirst=false;$('gate').hidden=true;if(signedOut)gateAuth('in')}));
  },400);
})();
if(location.hostname.startsWith('www.'))location.replace(location.href.replace('//www.','//'));
