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
  try{IA.set=(await backend.rest('/spend_keys?select=created_at,last_used_at,last_note,last_note_at'))[0]||null}catch(e){console.error('instant',e.message)}
  if(pushCan()&&Notification.permission==='granted'&&pushWanted())try{await pushSave()}catch(e){console.error('push',e.message)}
  renderInstant();
}
async function makeKey(){
  const key='cc_'+b64u(crypto.getRandomValues(new Uint8Array(32)));
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const row={user_id:authUser.uid,key_hash:hash,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',last_used_at:null,last_note:null,last_note_at:null};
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
  const top=[h('div',{class:'phero'},'Know the moment you spend'),h('div',{class:'gmute'},'Your phone tells Common Cents about a purchase, and you get a notification to choose its category.')];
  if(DEMO){put(top,btn('Pretend I just bought gas',()=>iaDo(async()=>{await PM.api.later();await premLoad();closeSettings();flowSec.budget='overview';go('budget')})),h('div',{class:'hint'},'Setup steps show in the real app.'));return}
  const pushStep=!pushCan()&&isIOS&&!onHome()?h('p',{class:'gmute'},'On iPhone, first add Common Cents to your Home Screen: open it in Safari, tap Share, then Add to Home Screen. Open it from there and come back to this page.')
    :!pushCan()?h('p',{class:'gmute'},'This browser can\u2019t show notifications. Purchases will still be waiting when you open the app.')
    :IA.push==='on'?h('div',{class:'prow3'},h('span',{},h('b',{},'On for this phone')),btn('Turn off',()=>iaDo(pushOff),'txtb')):btn('Turn on notifications',()=>iaDo(pushOn));
  const link=IA.key?iUrl()+'/spend?k='+IA.key+'&p=':'';
  const testBuy=()=>iaDo(async()=>{
    const r=await fetch(link+encodeURIComponent('$1.00 Test purchase')),j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(j.error||'The test did not go through. Try again.');
    await instantCheck();toast(j.status==='duplicate'?'That test was already received a moment ago.':j.sent?'Sent. Watch for the notification.':'It arrived. Turn on notifications in step 1 to be alerted.');premStart();
  });
  const auto=h('input',{type:'checkbox',id:'ia-auto',onchange:e=>{const v=e.target.checked;iaDo(async()=>{
    const n={auto_log:v,household_id:budgetId()};await PM.api.save(n);Object.assign(PM.set,n);autoLog();
  })}});auto.checked=!!(PM.set.auto_log&&PM.set.household_id===budgetId());auto.disabled=IA.busy||!PM.ready;
  const rep=repeats().map(([k,r])=>h('div',{class:'prow3'},h('span',{},h('b',{},r.n||k),h('small',{},'Goes into Fixed costs by itself')),btn('Ask me',()=>iaDo(async()=>{
    const o={...r};delete o.r;const rules={...PM.set.rules,[k]:o};await PM.api.save({rules});PM.set.rules=rules;
  }),'txtb')));
  put(top,err,IA.set?iaStatus(btn):null,
    h('label',{class:'pswitch'},auto,h('span',{},h('b',{},'Add repeating fixed expenses for me'),h('small',{},'Only bills like rent or utilities that you mark \u201cHappens every month\u201d. Every other purchase waits for you to pick its category.'))),auto.checked?rep:null,
    h('h3',{},'1. Notifications'),pushStep,
    h('h3',{},'2. Your private link'),
    IA.key?[h('p',{class:'gmute'},'Copy this now. It is only shown once. Anyone who has it can add purchases for you to review, so keep it to yourself.'),copyRow('Link',link),btn('Send a $1.00 test purchase',testBuy,'txtb gwide')]
    :[h('p',{class:'gmute'},IA.set?'You already have a link. If you lost it or set up an older version, make a new one. The old one stops working.':'Your phone uses this to send purchases to your account only.'),
      btn(IA.set?'Make a new link':'Create my link',()=>IA.set?askConfirm('Replace your link?','Automations that use the old one will stop working until you paste in the new one.',()=>iaDo(makeKey)):iaDo(makeKey),IA.set?'txtb gwide':'addbtn')],
    h('h3',{},'3. Set up your phone'),
    open('wallet','iPhone: Apple Pay taps in stores',steps('Open the Shortcuts app, tap Automation, then +, and choose Wallet. Older iPhones call it Transaction.','Pick every card you pay with. Choose Run Immediately, then tap Next.','Tap Create New Shortcut or New Blank Automation. Search for Get Contents of URL and add it.','Tap the URL box and paste your link.','With the cursor at the very end, tap Shortcut Input above the keyboard. Tap the bubble it adds and pick Amount.','Type one space after it. Add Shortcut Input again, tap the bubble and pick Merchant.','Tap Done. That is the whole automation.'),
      h('p',{class:'gmute'},'It only works when you tap to pay in a store. Pressing play in Shortcuts sends no purchase, so test it with a real one.')),
    open('bank','iPhone with iOS 27: online and physical card purchases',steps('In your bank or card app, turn on alerts for every purchase, with no minimum amount.','In Shortcuts, add an automation that starts when your bank app sends a notification, and choose Run Immediately.','Add Get Contents of URL and paste your address: '+iUrl()+'/spend','Tap the arrow on it. Set Method to POST and Request Body to JSON.','Add two Text fields named exactly key and text. For key, paste the part of your link between k= and &p=. For text, choose the notification\u2019s content.'),h('p',{class:'gmute'},'This is new, and menu names may differ. Refunds, deposits and declined purchases are ignored. If you use both automations, the same purchase is only counted once.')),
    open('android','Android',h('p',{class:'gmute'},'Use an automation app that can react to notifications, such as MacroDroid or Tasker. When your bank or wallet app shows a purchase, have it send a POST request to '+iUrl()+'/spend with JSON containing key and text. The key is the part of your link between k= and &p=.')),
    h('div',{class:'hint'},'Some places, like gas stations and restaurants, first send a temporary amount. Check the amount after you add it.'));
}
/* what the phone last sent, or what to check when nothing has arrived */
function iaStatus(btn){
  const [s,t]=String(IA.set.last_note||'').split('|'),at=IA.set.last_note_at&&new Date(IA.set.last_note_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const say={added:'Received '+t+'.',duplicate:'Received '+t+' twice and counted it once.',ignored:'Your phone sent an alert that wasn\u2019t a purchase, so it was skipped.',noamount:'Your phone sent a purchase'+(t?' at '+t:'')+' without an amount. In the shortcut, check that the first bubble is set to Amount.',empty:'Your phone sent an empty message. This is normal if you pressed play in Shortcuts. If you paid for something, check the Amount and Merchant bubbles.'}[s];
  return h('div',{class:'iastat'},h('b',{},say?'Last signal from your phone, '+at:'Nothing has arrived from your phone yet'),h('p',{},say||'That means the automation isn\u2019t running. Check these:'),
    say?null:h('ul',{},['It is set to Run Immediately, not Run After Confirmation.','It includes the card you paid with.','You tapped to pay in a store. Online and swiped purchases don\u2019t start it.','The link is pasted in full, with no missing end.'].map(x=>h('li',{},x))),
    btn('Check again',()=>iaDo(async()=>{await instantCheck();premStart()}),'txtb gwide'));
}
async function instantCheck(){IA.set=(await backend.rest('/spend_keys?select=created_at,last_used_at,last_note,last_note_at'))[0]||null}
if('serviceWorker'in navigator)navigator.serviceWorker.addEventListener('message',e=>{
  if(!e.data||e.data.cc!=='spend'||!PM.api||DEMO)return;
  if(e.data.tap){$('settings').hidden=true;later.clear();flowSec.budget='overview';go('budget')}
  premStart();
});
/* signed in before this file finished loading */
if(authUser)setTimeout(()=>{if(authUser)premiumAuth(authUser)},600);
