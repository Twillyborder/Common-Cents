/* The lock: a budget only its owner can open. The phone scrambles it before saving (backend-neon.js), and the database only
   accepts scrambled records for it (server/lock.sql). Only for a budget with one person in it, for now.
   A forgotten password is still reset by email. The recovery code is a separate thing, and nobody at Sown has a copy. */
const lockHome=()=>{const x=houseList.find(x=>x.id===homeOf());return x&&backend&&backend.setLock?x:null};
const lockMark=()=>{const x=lockHome();return !x?'':backend.lockCode(x.id)?'|on':'|off'+x.count};
const lockFmt=c=>(c.match(/.{1,4}/g)||[]).join('-');
const lockLast=c=>c.slice(-4);
function lockBox(){
  const x=lockHome();if(!x)return null;
  const btn=(t,f)=>h('button',{type:'button',class:'txtb gwide',style:'margin-bottom:8px',onclick:f},t),hint=t=>h('div',{class:'hint',style:'margin-bottom:10px'},t);
  const head=h('div',{class:'lbl',style:'margin:18px 0 8px'},'Lock my budget');
  if(backend.lockCode(x.id))return h('div',{id:'lockbox'},head,hint('Locked. Your own budget is scrambled on your phone, so the person who runs Sown can\u2019t read what\u2019s in it from our database. A new phone needs your recovery code.'),btn('Show my recovery code',lockShow),btn('Turn off the lock',askUnlock));
  if(x.count>1)return h('div',{id:'lockbox'},head,hint('The lock works for a budget with only you in it. Yours has other people in it.'));
  return h('div',{id:'lockbox'},head,hint('Scramble your own budget so the person who runs Sown can\u2019t read what\u2019s in it from our database.'),btn('Lock my budget',askLock));
}
function lockCodeBox(c){
  const b=h('button',{type:'button',class:'txtb gwide',onclick:async()=>{try{await navigator.clipboard.writeText(lockFmt(c));b.textContent='Copied'}catch(e){getSelection().selectAllChildren(code);b.textContent='Press and hold the code to copy'}}},'Copy');
  const code=h('code',{class:'lockcode'},lockFmt(c));return h('div',{},code,b);
}
function lockShow(){
  const x=lockHome(),c=x&&backend.lockCode(x.id);if(!c)return;
  const ov=askSheet('Your recovery code',['Anyone who has this and your password can open your budget. Keep it somewhere safe that isn\u2019t only on this phone.'],'Done',async()=>{},lockCodeBox(c));
  if(ov)ov.querySelector('.btns .txtb').remove();
}
function askLock(){
  const x=lockHome();if(!x)return;
  askSheet('Lock your budget?',['Your own budget will be scrambled on this phone before it\u2019s saved. The person who runs Sown won\u2019t be able to read what\u2019s in it from our database.','You\u2019ll get a recovery code. You need it on a new phone, or after signing out. We can still help you reset your password, but we can\u2019t replace this code. If you lose it and no phone is still signed in, your budget is gone for good.',
    'Not covered: your name and email, budgets you share, purchases sent by Instant alerts, and when things were saved. Copies made before today can stay in backups for up to 30 days.','You can\u2019t share this budget while it\u2019s locked. Close Sown on your other devices first.'],'Get my recovery code',async()=>{setTimeout(()=>lockConfirm(x.id,backend.makeLockCode()),0)});
}
function lockConfirm(hid,c){
  const f=h('input',{type:'text',autocomplete:'off',autocapitalize:'characters',spellcheck:'false',maxlength:'4',placeholder:'Last 4 characters','aria-label':'Last 4 characters of the code',class:'lockin'});
  askSheet('Save your recovery code',['Write it down or keep it in a password manager. Then type its last 4 characters to show it\u2019s saved.'],'Lock my budget',async()=>{
    if(f.value.trim().toUpperCase()!==lockLast(c))throw new Error('Those aren\u2019t the last 4 characters of the code.');
    await backend.setLock(hid,true,c);renderSafe();toast('Your budget is locked');
  },h('div',{},lockCodeBox(c),f));
}
function askUnlock(){
  const x=lockHome();if(!x)return;
  askSheet('Turn off the lock?',['Your budget will be saved the regular way again. The person who runs Sown could then reach it in the database.','Your recovery code will stop being needed.'],'Turn it off',async()=>{await backend.setLock(x.id,false);renderSafe();toast('The lock is off')});
}
/* signing out takes the code off this phone, so make sure it is saved somewhere */
function signOutAsk(){
  const out=()=>{$('settings').hidden=true;return backend.signOut()};
  if(!backend.anyLock||!backend.anyLock())return out();
  const x=lockHome(),c=x&&backend.lockCode(x.id);
  const ov=askSheet('Do you have your recovery code?',['Your budget is locked. After you sign out, this phone needs the code to open it again. Without it, your budget can\u2019t be recovered.'],'Sign out',out,c?lockCodeBox(c):null);
  if(ov)ov.style.zIndex=70;   // also above the lock screen
}
/* a locked budget this phone has no code for, or one whose lock was turned off somewhere else */
function gateLocked(hid,why){
  if(!$('gate').hidden&&$('gatebox').querySelector('[data-lock="'+hid+why+'"]'))return;   // already asking: keep what is typed
  const here=hid===activeHid||!activeHid,later=here?null:gLink('Not now',hideGate),err=h('div',{class:'err',role:'alert',style:'min-height:20px;margin:6px 0'});
  if(why==='off'){
    showGate(h('h2',{'data-lock':hid+why},'The lock was turned off'),h('p',{class:'gmute'},'Your budget is no longer locked. If you turned the lock off on another device, continue. If that wasn\u2019t you, don\u2019t continue. Change your password and write to '+SUPPORT+'.'),err,
      gBtn('I turned it off, continue',async()=>{try{await backend.acceptUnlocked(hid);hideGate();renderSafe()}catch(e){err.textContent=authMsg(e)}}),later,gLink('Sign out',signOutAsk));
    return;
  }
  const code=h('input',{type:'text',autocomplete:'off',autocapitalize:'characters',spellcheck:'false',placeholder:'Recovery code','aria-label':'Recovery code',class:'lockin'}),go_=h('button',{type:'submit',class:'addbtn',style:'width:100%'},'Open my budget');
  showGate(h('h2',{'data-lock':hid+why},'Your budget is locked'),h('p',{class:'gmute'},'Enter your recovery code to open it on this phone.'),
    h('form',{class:'gform',onsubmit:async ev=>{
      ev.preventDefault();err.textContent='';go_.disabled=true;go_.textContent='Opening\u2026';
      try{await backend.enterLockCode(hid,code.value);hideGate();renderSafe()}catch(e){err.textContent=authMsg(e)}
      go_.disabled=false;go_.textContent='Open my budget';
    }},code,err,go_),
    h('p',{class:'gmute',style:'font-size:13px;margin-top:14px'},'Can\u2019t find it? On a phone where your budget still opens, go to Settings, Privacy & security, Show my recovery code. We don\u2019t get a copy.'),
    later,gLink('I lost my code',()=>lockLost(hid)),gLink('Sign out',signOutAsk));
}
function lockLost(hid){
  const f=h('input',{type:'text',autocomplete:'off',autocapitalize:'characters',maxlength:'6',placeholder:'Type DELETE','aria-label':'Type DELETE',class:'lockin'});
  const ov=askSheet('Start over with an empty budget?',['Without the code, we can\u2019t open your locked budget for you.','Starting over deletes it for good, with its expenses, goals, cash log, net worth and journey. If you might still find the code, cancel and come back later. The budget will wait.'],'Delete and start over',async()=>{
    if(f.value.trim().toUpperCase()!=='DELETE')throw new Error('Type DELETE to go on.');
    await backend.deleteHousehold(hid);hideGate();if(activeHid===hid)teardownHouse();switchTo(await createPersonal());
  },f);
  if(ov)ov.style.zIndex=70;
}
