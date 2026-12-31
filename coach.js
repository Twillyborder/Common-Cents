/* Money coach, test version: the button, the voice screen and the typing screen. The answers come from coach-brain.js.
   Hidden from everyone: it shows only on a device where it was switched on, by opening the app with ?coach=test or by tapping the Sown logo 7 times. Doing that again (or ?coach=off) hides it.
   Talking uses the browser's own speech recognition, which can send the sound to Apple or Google, so it asks first. Nothing said or typed is stored. */
const CO_KEY='cc-coach',CO_TALK='cc-coach-talk',coGet=k=>{try{return localStorage.getItem(k)==='1'}catch(e){return false}},coSet=(k,v)=>{try{v?localStorage.setItem(k,'1'):localStorage.removeItem(k)}catch(e){}};
const CO_SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const CO_TRY=['How much of my budget is left this month?','How long to save for a new car?','Should I buy a house or keep renting?'];
const CO_LOG='Log $3.71 into fixed costs, tag groceries';
let co=null,coN=0,coWas='';   // co: the open screen
const coOrb=size=>{const t=document.createElement('template'),i=++coN;t.innerHTML='<svg class="co-orb" width="'+size+'" height="'+size+'" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="co-c'+i+'"><circle cx="50" cy="50" r="50"/></clipPath><radialGradient id="co-m'+i+'"><stop offset="0" stop-color="#8fe3c4"/><stop offset="1" stop-color="#8fe3c4" stop-opacity="0"/></radialGradient><radialGradient id="co-g'+i+'"><stop offset="0" stop-color="#f6c566"/><stop offset="1" stop-color="#f6c566" stop-opacity="0"/></radialGradient></defs><g clip-path="url(#co-c'+i+')"><rect width="100" height="100" fill="#0f5f4a"/><g class="co-glow"><circle cx="16" cy="30" r="42" fill="url(#co-m'+i+')"/><circle cx="88" cy="46" r="38" fill="url(#co-g'+i+')"/><circle cx="42" cy="96" r="40" fill="url(#co-m'+i+')"/></g></g><path d="M50 27C52.5 42 58 47.5 73 50C58 52.5 52.5 58 50 73C47.5 58 42 52.5 27 50C42 47.5 47.5 42 50 27Z" fill="#fff"/></svg>';return t.content.firstChild};
const coIcon=d=>{const t=document.createElement('template');t.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';return t.content.firstChild};
const CO_MIC='<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>';

/* ---------- the button ---------- */
function coButton(){
  const on=coGet(CO_KEY),b=$('coachbtn');if(!on){if(b)b.remove();$('lookbtn').style.marginLeft='auto';return}
  if(b)return;$('lookbtn').style.marginLeft='0';
  $('lookbtn').before(h('button',{type:'button',id:'coachbtn',class:'co-pill',onclick:openCoach},coOrb(26),'Ask coach'));
}
(function(){
  const q=/[?&]coach=(test|off)\b/.exec(location.search);if(q)coSet(CO_KEY,q[1]==='test');
  let n=0,at=0;const logo=document.querySelector('.brand img');
  logo.addEventListener('click',()=>{const t=Date.now();n=t-at<900?n+1:1;at=t;if(n<7)return;n=0;const on=!coGet(CO_KEY);coSet(CO_KEY,on);coButton();toast(on?'Money coach test is on for this device':'Money coach test is off')});
  coButton();
})();

/* ---------- the screen ---------- */
function openCoach(){
  if(co)return;const who=(typeof authUser!=='undefined'&&authUser?authUser.uid:'-')+':'+(typeof activeHid!=='undefined'?activeHid:'');
  co={mode:coGet(CO_TALK)&&CO_SR?'voice':'type',st:'idle',muted:false,turns:[],ctx:null,you:'',note:'',who,back:document.activeElement};
  if(!coGet(CO_TALK)&&CO_SR)co.mode='ask';
  co.body=h('div',{class:'co-body'});co.foot=h('div',{class:'co-foot'});
  co.el=h('div',{class:'ov co',role:'dialog','aria-modal':'true','aria-label':'Money coach'},
    h('div',{class:'co-box'},h('div',{class:'co-top'},h('button',{type:'button',class:'ib','aria-label':'Close the coach',onclick:closeCoach},'\u2039'),h('div',{},h('h2',{},'Money coach'),h('small',{},'Test version. People you share a budget with can\u2019t see this chat.'))),co.body,co.foot));
  document.body.append(co.el);addEventListener('keydown',coKey);document.addEventListener('visibilitychange',coAway);
  if(window.visualViewport)visualViewport.addEventListener('resize',coFit);coFit();coDraw();
  if(co.mode==='voice')coListen();
}
function closeCoach(){
  if(!co)return;coQuiet();const b=co.back;co.el.remove();co=null;removeEventListener('keydown',coKey);document.removeEventListener('visibilitychange',coAway);
  if(window.visualViewport)visualViewport.removeEventListener('resize',coFit);if(b&&b.isConnected)b.focus();
}
function coKey(e){
  if(!co)return;if(e.key==='Escape'){closeCoach();return}
  if(e.key!=='Tab')return;const l=[...co.el.querySelectorAll('button,input,summary')].filter(x=>!x.disabled&&x.offsetParent),a=l[0],z=l[l.length-1];
  if(!co.el.contains(document.activeElement)){e.preventDefault();a.focus()}else if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}
}
function coAway(){if(document.hidden&&co){coQuiet();if(co.mode==='voice')coSt('idle')}}
function coFit(){const v=window.visualViewport;if(co&&v){co.el.style.height=v.height+'px';co.el.style.top=v.offsetTop+'px';co.el.style.bottom='auto'}}
function coMode(m){coQuiet();co.mode=m;co.note='';co.st='idle';coDraw();if(m==='voice')coListen();else{const i=co.el.querySelector('input');if(i)i.focus()}}

const coChip=(t,say)=>h('button',{type:'button',class:'co-chip',onclick:()=>coAsk(say||t)},t);
function coUndo(t){const e=t.r.undo;if(e&&state.expenses[e])deleteExpense(e);else if(t.un)t.un();t.gone=true;t.un=null;coDraw()}
const coLast=()=>[...co.turns].reverse().find(t=>!t.gone&&(t.r.undo||t.un));
/* what can be done with an answer: undo what was logged, or start the goal it suggests */
function coActs(t){
  const r=t.r,done=(x,f)=>h('div',{class:'co-ok'},h('b',{},'\u2713 '+x),h('button',{type:'button',onclick:f},'Undo'));
  if(t.gone)return h('div',{class:'co-ok'},h('b',{},'Undone'));
  if(r.undo)return done('Saved in Sown',()=>coUndo(t));
  if(t.un)return done(t.ok,()=>coUndo(t));
  if(r.act)return h('button',{type:'button',class:'addbtn',onclick:()=>{coQuiet();const d=r.act.f();if(!d)return;t.ok=d.ok;t.un=d.undo;if(co.mode==='voice')co.st='idle';coDraw()}},r.act.t);
  return null;
}
function coDraw(){
  const V=co.mode==='voice',last=co.turns[co.turns.length-1];
  if(co.mode==='ask'){
    co.body.className='co-body co-mid';co.body.replaceChildren(coOrb(120),h('h3',{},'Talk or type'),
      h('p',{},'You can talk to your coach, and it answers out loud. To turn your voice into words, your browser may send the sound to its maker, like Apple or Google. Sown never records or keeps it.'),
      h('p',{},'The answers are worked out on this device from your numbers in Sown. This test version has no AI in it yet, so nothing goes to an AI company.'),
      h('p',{},'It gives guidance, not licensed financial advice, and it can make mistakes.'));
    co.foot.replaceChildren(h('button',{type:'button',class:'addbtn',onclick:()=>{coSet(CO_TALK,true);coMode('voice')}},'Turn on voice'),h('button',{type:'button',class:'txtb gwide',onclick:()=>coMode('type')},'I\u2019ll type instead'));
    return;
  }
  const note=h('div',{class:'co-fine'},'Guidance, not licensed financial advice. It can make mistakes.');
  if(V){
    const S={idle:['Tap the circle to talk',''],listening:['I\u2019m listening','Ask about your money, or log a purchase'],hearing:['Hearing you',''],speaking:['Your coach is talking','Tap the circle to stop'],muted:['You\u2019re muted','Tap Mute again to talk']}[co.st]||['',''];
    const live=['listening','hearing','speaking'].includes(co.st);
    co.body.className='co-body co-mid';co.body.replaceChildren(...[
      h('button',{type:'button',class:'co-big'+(live?' live':''),'aria-label':co.st==='speaking'?'Stop talking':live?'Stop listening':'Start talking',onclick:coTap},live?h('span',{class:'co-ring'}):null,coOrb(150)),
      h('div',{class:'co-say',role:'status'},h('h3',{},S[0]),h('small',{},co.note||S[1])),
      co.you?h('div',{class:'co-you'},'You: '+co.you):null,
      last&&co.st!=='hearing'?h('div',{class:'co-ans'},h('b',{},last.r.a),...last.r.p.map(x=>h('p',{},x)),coActs(last),
        last.r.btns?h('div',{class:'co-chips'},...last.r.btns.map(([a,b])=>coChip(a,b))):null,last.r.used?h('details',{},h('summary',{},'Numbers I used'),h('div',{},last.r.used)):null):null,
      last||co.you?null:h('div',{class:'co-chips'},h('small',{},'Try saying'),...[...CO_TRY,CO_LOG].map(x=>coChip(x)))].filter(Boolean));
    const ctl=(id,l,ic,f,cls,p)=>h('button',{type:'button',id,class:'co-ctl '+(cls||''),onclick:f,...(p===undefined?{}:{'aria-pressed':String(p)})},h('span',{},coIcon(ic)),l);
    co.foot.replaceChildren(h('div',{class:'co-ctls'},ctl('co-mute',co.muted?'Muted':'Mute',CO_MIC+'<path d="M4 4l16 16"/>',coMute,co.muted?'on':'',co.muted),
      ctl('co-type','Type instead','<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.500 10h.01M10 10h.01M14 10h.01M17.500 10h.01M8 14h8"/>',()=>coMode('type')),
      ctl('co-end','End','<path d="M6 6l12 12M18 6L6 18"/>',closeCoach,'end')),note);
    return;
  }
  co.body.className='co-body';
  co.body.replaceChildren(...(co.note?[h('div',{class:'co-note',role:'status'},co.note)]:[]),...co.turns.map(t=>h('div',{class:'co-turn'},h('div',{class:'co-q'},t.q),
    h('div',{class:'co-a'},h('b',{},t.r.a),...t.r.p.map(x=>h('p',{},x)),coActs(t),t===last&&t.r.btns?h('div',{class:'co-chips'},...t.r.btns.map(([a,b])=>coChip(a,b))):null,
      t.r.used?h('details',{},h('summary',{},'Numbers I used'),h('div',{},t.r.used)):null))),
    ...(co.turns.length?[]:[h('div',{class:'co-chips'},h('small',{},'Try asking'),...[...CO_TRY,CO_LOG].map(x=>coChip(x)))]));
  if(!co.foot.querySelector('form')){
    const i=h('input',{type:'text',placeholder:'Ask, or log a purchase','aria-label':'Your question',autocomplete:'off',maxlength:'500',enterkeyhint:'send'});
    co.foot.replaceChildren(h('form',{class:'co-form',onsubmit:e=>{e.preventDefault();const v=i.value.trim();if(!v)return;i.value='';coAsk(v)}},CO_SR?h('button',{type:'button',class:'co-mini','aria-label':'Talk instead',onclick:()=>coMode(coGet(CO_TALK)?'voice':'ask')},coOrb(44)):null,i,h('button',{type:'submit',class:'addbtn'},'Ask')),note);
  }
  const l=co.body.lastElementChild;if(co.turns.length&&l)l.scrollIntoView({block:'start'});
}
const coSt=s=>{if(!co)return;co.st=s;coDraw()};

/* ---------- a question and its answer ---------- */
function coAsk(q){
  if(!co)return;coQuiet();co.note='';
  const who=(typeof authUser!=='undefined'&&authUser?authUser.uid:'-')+':'+(typeof activeHid!=='undefined'?activeHid:'');if(who!==co.who){co.turns=[];co.ctx=null;co.who=who}   // never carry one budget's talk into another
  let r;try{r=coachReply(q,co.ctx)}catch(e){console.error(e);r={a:'Something went wrong with that one.',p:['Nothing was changed. Try asking it another way.']}}
  if(r.undoLast){const t=coLast();if(t)coUndo(t);r={a:t?'Done, I took that back.':'There’s nothing to undo here.',p:[]}}
  co.ctx=r.ctx||null;co.you=q;co.turns.push({q,r});
  if(co.mode==='voice')coSpeak(r.a+' '+(r.brief!==undefined?r.brief:r.p.slice(0,2).join(' ')));else coDraw();
}

/* ---------- talking and listening ---------- */
function coQuiet(){
  if(!co)return;clearTimeout(co.t);co.turn=(co.turn||0)+1;
  if(co.rec){const r=co.rec;co.rec=null;try{r.abort()}catch(e){}}
  if(window.speechSynthesis)try{speechSynthesis.cancel()}catch(e){}
}
function coSpeak(text){
  const go=co.turn,next=()=>{if(co&&co.turn===go&&co.st==='speaking'){co.turn++;clearTimeout(co.t);co.muted?coSt('muted'):coListen()}};
  coSt('speaking');if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){coSt('idle');return}
  const u=co.utt=new SpeechSynthesisUtterance(text);u.lang='en-US';u.rate=1.03;u.onend=next;u.onerror=next;
  co.t=setTimeout(next,4000+text.length*95);   // some phones never say they finished
  try{speechSynthesis.speak(u)}catch(e){next()}
}
const CO_KB='Tap the microphone on your keyboard to talk, or type.';
function coNoMic(msg){coQuiet();co.mode='type';co.st='idle';co.note=msg+' '+CO_KB;coDraw()}
function coListen(){
  if(!co||co.mode!=='voice')return;if(co.muted){coSt('muted');return}
  coQuiet();const go=co.turn,mine=()=>co&&co.turn===go;let r,heard='',got=false;
  try{r=new CO_SR()}catch(e){coNoMic('Voice doesn\u2019t work here.');return}
  r.lang='en-US';r.interimResults=true;r.continuous=false;r.maxAlternatives=1;co.rec=r;
  /* some iPhones stop hearing without saying so */
  const quiet=()=>{if(!mine())return;coQuiet();co.deaf=(co.deaf||0)+1;if(co.deaf>1){co.deaf=0;coNoMic('I can\u2019t hear you right now.');return}co.note='I didn\u2019t hear anything.';coSt('idle')};
  r.onresult=e=>{if(!mine())return;got=true;co.deaf=0;heard=[...e.results].map(x=>x[0].transcript).join(' ').trim();co.you=heard;co.note='';clearTimeout(co.t);co.t=setTimeout(()=>{if(mine()&&heard)coAsk(heard)},3500);coSt('hearing')};
  r.onerror=e=>{if(!mine())return;
    if(e.error==='not-allowed'||e.error==='service-not-allowed'||e.error==='audio-capture'||e.error==='language-not-supported')coNoMic(e.error==='not-allowed'?'Sown isn\u2019t allowed to use the microphone.':'Talking to the circle doesn\u2019t work in this browser.');
    else if(e.error==='network')coNoMic('Voice needs a connection.')};
  r.onend=()=>{if(!mine())return;if(got&&heard)coAsk(heard);else quiet()};
  co.t=setTimeout(quiet,15000);coSt('listening');
  try{r.start()}catch(e){coNoMic('Voice didn\u2019t start.')}
}
function coTap(){
  if(co.st==='speaking'||co.st==='listening'){coQuiet();coSt('idle');return}
  if(co.st==='hearing'){if(co.you)coAsk(co.you);return}
  co.muted=false;co.note='';coListen();
}
function coMute(){co.muted=!co.muted;co.note='';if(co.st==='speaking'){coDraw();return}if(co.muted){coQuiet();coSt('muted')}else coListen()}
