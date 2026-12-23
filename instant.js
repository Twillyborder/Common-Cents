/* Instant alerts: the phone tells Common Cents about a purchase as it happens, and a notification comes back.
   Uses the same review list and pop-up as bank transactions in premium.js. */
const IA={key:'',set:null,push:'',busy:false,msg:'',open:''};
const iUrl=()=>(PCFG.instantUrl||'').replace(/\/+$/,'');
const isIOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const onHome=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const b64u=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const pushCan=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const pushWanted=v=>{try{if(v!==undefined)v?localStorage.setItem('cc-push','1'):localStorage.removeItem('cc-push');return localStorage.getItem('cc-push')==='1'}catch(e){return false}};

/* save this phone's address for notifications; safe to repeat */
async function pushSave(){
  const reg=await navigator.serviceWorker.ready,r=await fetch(iUrl()+'/');
  if(!r.ok)throw new Error('Could not reach the alert service. Try again in a minute.');
  const key=(await r.json()).key;let s=await reg.pushManager.getSubscription();
  if(s&&s.options&&s.options.applicationServerKey&&b64u(s.options.applicationServerKey)!==key){await s.unsubscribe();s=null}
  if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:unb64u(key)});
  const j=s.toJSON();
  await backend.rest('/push_subs?on_conflict=user_id,endpoint',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({user_id:authUser.uid,endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth})});
  pushWanted(true);IA.push='on';
}
async function pushOn(){
  const p=await Notification.requestPermission();      // must be the first thing after the tap
  if(p!=='granted')throw new Error(p==='denied'?'Notifications are blocked. Turn them on for Common Cents in your phone\u2019s settings.':'Notifications were not turned on.');
  await pushSave();
}
async function pushOff(){
  const reg=await navigator.serviceWorker.ready,s=await reg.pushManager.getSubscription();
  if(s){await backend.rest('/push_subs?endpoint=eq.'+encodeURIComponent(s.endpoint),{method:'DELETE'});await s.unsubscribe()}
  pushWanted(false);IA.push='';
}
async function instantAuth(u){
  Object.assign(IA,{key:'',set:null,push:'',msg:'',busy:false});
  if(!instantOn()||DEMO){
    // signed out on this phone: stop showing that person's purchases here
    if(!u&&pushWanted()&&navigator.onLine&&pushCan())try{const s=await(await navigator.serviceWorker.ready).pushManager.getSubscription();if(s)await s.unsubscribe()}catch(e){}
    return;
  }
  try{IA.set=(await backend.rest('/spend_keys?select=created_at,last_used_at'))[0]||null}catch(e){console.error('instant',e.message)}
  if(pushCan()&&Notification.permission==='granted'&&pushWanted())try{await pushSave()}catch(e){console.error('push',e.message)}
  renderInstant();
}
async function makeKey(){
  const key='cc_'+b64u(crypto.getRandomValues(new Uint8Array(32)));
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const row={user_id:authUser.uid,key_hash:hash,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',last_used_at:null};
  await backend.rest('/spend_keys?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(row)});
  IA.key=key;IA.set={last_used_at:null};
}
async function iaDo(fn){
  if(IA.busy)return;IA.busy=true;IA.msg='';const p=fn();renderInstant();
  try{await p}catch(e){IA.msg=(e&&e.message)||'Something went wrong. Try again.'}
  IA.busy=false;renderInstant();
}
function copyRow(label,text){
  const b=gBtn('Copy',async()=>{try{await navigator.clipboard.writeText(text);b.textContent='Copied'}catch(e){getSelection().selectAllChildren(c);b.textContent='Press and hold to copy'}setTimeout(()=>b.textContent='Copy',2000)},'txtb');
  const c=h('code',{},text);return h('div',{class:'iacopy'},h('span',{},h('small',{},label),c),b);
}
const steps=(...l)=>h('ol',{class:'iasteps'},l.map(x=>h('li',{},x)));
function renderInstant(){
  const box=$('instcard');if(!box||!instantOn())return;
  const btn=(t,fn,c)=>{const b=gBtn(t,fn,c);b.disabled=IA.busy;return b},put=(...k)=>box.replaceChildren(...k.flat().filter(Boolean));
  const open=(k,t,...x)=>{const d=h('details',{},h('summary',{},t),...x);d.open=IA.open===k;d.addEventListener('toggle',()=>{if(d.open)IA.open=k;else if(IA.open===k)IA.open=''});return d};
  const err=IA.msg?h('div',{class:'err',role:'alert',style:'margin:10px 0'},IA.msg):null;
  const top=[h('div',{class:'phero'},'Know the moment you spend'),h('div',{class:'gmute'},'Your phone tells Common Cents about a purchase, and you get a notification to label it.')];
  if(DEMO){put(top,btn('Pretend I just bought gas',()=>iaDo(async()=>{await PM.api.later();await premLoad();closeSettings();flowSec.budget='overview';go('budget')})),h('div',{class:'hint'},'Setup steps show in the real app.'));return}
  const pushStep=!pushCan()&&isIOS&&!onHome()?h('p',{class:'gmute'},'On iPhone, first add Common Cents to your Home Screen: open it in Safari, tap Share, then Add to Home Screen. Open it from there and come back to this page.')
    :!pushCan()?h('p',{class:'gmute'},'This browser can\u2019t show notifications. Purchases will still be waiting when you open the app.')
    :IA.push==='on'?h('div',{class:'prow3'},h('span',{},h('b',{},'On for this phone')),btn('Turn off',()=>iaDo(pushOff),'txtb')):btn('Turn on notifications',()=>iaDo(pushOn));
  const last=IA.set&&IA.set.last_used_at;
  put(top,err,h('h3',{},'1. Notifications'),pushStep,
    h('h3',{},'2. Your private key'),
    IA.key?[h('p',{class:'gmute'},'Copy both of these now. The key is only shown once. Anyone who has it can add purchases for you to review, so keep it to yourself.'),copyRow('Address',iUrl()+'/spend'),copyRow('Key',IA.key),
      btn('Send a test',()=>iaDo(async()=>{const r=await fetch(iUrl()+'/spend',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({key:IA.key,test:true})}),j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'The test did not go through. Try again.');toast(j.sent?'Test sent. Watch for the notification.':'The key works. Turn on notifications in step 1 to be alerted.')}),'txtb gwide')]
    :[h('p',{class:'gmute'},IA.set?(last?'Last used '+new Date(last).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'.':'You have a key, but no purchase has come in yet.')+' If you lost it, make a new one. The old key stops working.':'Your phone uses this to send purchases to your account only.'),
      btn(IA.set?'Make a new key':'Create my key',()=>IA.set?askConfirm('Replace your key?','Automations that use the old key will stop working until you paste in the new one.',()=>iaDo(makeKey)):iaDo(makeKey),IA.set?'txtb gwide':'addbtn')],
    h('h3',{},'3. Set up your phone'),
    open('wallet','iPhone: Apple Pay taps in stores',steps('Open the Shortcuts app and tap Automation, then +.','Choose Wallet. On older iPhones it is called Transaction.','Pick your cards, choose Run Immediately, and tap Next.','Choose New Blank Automation and add the action Get Contents of URL. Paste your address as the URL.','Tap the arrow on that action. Set Method to POST and Request Body to JSON.','Add three Text fields. Name them exactly: key, merchant, amount.','For key, paste your key. For merchant, choose Shortcut Input, then tap it and pick Merchant. For amount, do the same and pick Amount.','Tap Done. Your next tap to pay should reach Common Cents.')),
    open('bank','iPhone with iOS 27: online and physical card purchases',steps('In your bank or card app, turn on push alerts for every purchase, with no minimum amount.','In Shortcuts, add an automation that starts when your bank app sends a notification, and choose Run Immediately.','Add Get Contents of URL with the same address, POST and JSON.','Add two Text fields named exactly: key and text. For text, choose the notification\u2019s content.'),h('p',{class:'gmute'},'This is new, and menu names may differ. Refunds, deposits and declined purchases are ignored. If you use both automations, the same purchase is only counted once.')),
    open('android','Android',h('p',{class:'gmute'},'Use an automation app that can react to notifications, such as MacroDroid or Tasker. When your bank or wallet app shows a purchase, have it send a POST request to your address with JSON containing key and text, where text is the notification.')),
    h('div',{class:'hint'},'Some places, like gas stations and restaurants, first send a temporary amount. Check the amount before you add it.'));
}
if('serviceWorker'in navigator)navigator.serviceWorker.addEventListener('message',e=>{
  if(!e.data||e.data.cc!=='spend'||!PM.api||DEMO)return;
  if(e.data.tap){$('settings').hidden=true;later.clear();flowSec.budget='overview';go('budget')}
  premStart();
});
