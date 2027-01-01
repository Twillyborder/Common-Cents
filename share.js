/* One budget, many people. Every budget has its own code. Whoever joins with it sees and edits the same live budget.
   - Joining asks who you are, so nobody is added twice, and can bring in what you already had.
   - Leaving saves a copy to your own budget first. A budget others are using can't be deleted.
   - Cash and credit scores live in your own budget, which only you can open that part of.
   - Tab order and the look of the app are per person. */
const NWF=['age','assets','assetList','nwHist','credit','field','nws'],KINDS=['expense','goal','payoff'];
const homeOf=()=>{const x=authUser&&houseList.find(x=>x.personal&&x.owner===authUser.uid);return x?x.id:''};
/* true when the open budget belongs to someone else, or was made separately */
const isShared=()=>!!authUser&&!!activeHid&&!!homeOf()&&homeOf()!==activeHid;
/* the code people join with. It can change; the budget's id never does. */
const codeFor=id=>(houseList.find(x=>x.id===id)||{}).code||'';
const houseNamed=id=>(houseList.find(x=>x.id===id)||{}).name||'the shared budget';
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
const listOf=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' and '+l[l.length-1];
const store=(k,v)=>{try{if(v===undefined){const s=localStorage.getItem(k);return s?JSON.parse(s):null}if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v))}catch(e){}return null};
const noNW=p=>{const o={...p};NWF.forEach(f=>delete o[f]);return o};

/* ---------- net worth: private unless you share it ---------- */
/* Age, assets, net worth history and your field live in one record of your own budget ("cash-nw"). The database gives cash- records to the
   budget's owner only, so the people you budget with never receive them, not even in a backup. Sharing puts person.nws, a summary, in the open budget. */
const PNW=['age','assets','assetList','nwHist','field'];
const MINE={hid:'',data:null,has:false,ready:false,sure:false,unsub:null,cfg:null,cfgHid:'',cfgUnsub:null,busy:false};
/* true with an account: false for sample data and budgets kept on this device */
const nwPrivate=()=>!!authUser&&!!backend&&!DEMO&&!localOnly()&&!!homeOf();
const pickNW=p=>{const o={};PNW.forEach(k=>{if(p&&p[k]!==undefined&&p[k]!==null)o[k]=p[k]});return o};
const hasNW=p=>!!p&&PNW.some(k=>p[k]!==undefined&&p[k]!==null);
/* what an older version of the app left in a budget's settings. Empty values never replace real ones. */
const oldNW=p=>{const o=pickNW(p);Object.keys(o).forEach(k=>{if(!o[k]||(Array.isArray(o[k])&&!o[k].length))delete o[k]});return o};
const minePerson=c=>{const l=c&&(c.links||{})[authUser.uid];return l&&Array.isArray(c.people)?c.people.find(p=>p.id===l)||null:null};
function watchMine(){
  const k=nwPrivate()?homeOf():'',ck=k&&activeHid&&activeHid!==k?k:'';
  if(k!==MINE.hid){
    if(MINE.unsub)MINE.unsub();
    Object.assign(MINE,{hid:k,data:null,has:false,ready:false,sure:false,unsub:null});
    if(k)MINE.unsub=backend.db(k).doc('cash/nw').onSnapshot(s=>{
      if(MINE.hid!==k||(!s.exists&&s.fromCache))return;
      MINE.data=s.exists?s.data():{};MINE.has=s.exists;MINE.ready=true;MINE.sure=!s.fromCache;render();
    });
  }
  if(ck!==MINE.cfgHid){                       // your own budget's settings, while another budget is open
    if(MINE.cfgUnsub)MINE.cfgUnsub();
    Object.assign(MINE,{cfgHid:ck,cfg:null,cfgUnsub:null});
    if(ck)MINE.cfgUnsub=backend.db(ck).doc('budgetcfg/main').onSnapshot(s=>{if(MINE.cfgHid!==ck||!s.exists||s.fromCache)return;MINE.cfg=s.data();moveNW()});
  }
  moveNW();
}
function nwPerson(){
  const P=myPerson();if(!P||!nwPrivate())return P;
  const o={...P};PNW.forEach(k=>delete o[k]);
  return{...o,...oldNW(MINE.cfg&&minePerson(MINE.cfg)),...oldNW(P),...pickNW(MINE.data)};
}
function saveNW(n){
  if(!nwPrivate()){setCfg({people:people().map(p=>p.id===n.id?n:p)});return}
  if(!MINE.ready){loadingNote();return}
  const d=pickNW(n),doc=backend.db(MINE.hid).doc('cash/nw'),had=MINE.has;
  MINE.data=d;MINE.has=true;
  Promise.resolve(had?doc.update(d):doc.set(d)).catch(fail);
  render();syncNW();
}
/* Move what older versions kept in the settings into the private record, then clear it there. Nothing is cleared until the private copy is on the server. */
async function moveNW(){
  if(MINE.busy||!nwPrivate()||!MINE.sure||!activeHid||!cfgReady||dbm.stale()||backend.db(MINE.hid).stale())return;
  const hid=activeHid,home=MINE.hid,here=minePerson(state.cfg),there=hid===home?null:minePerson(MINE.cfg);
  if(!hasNW(here)&&!hasNW(there))return;
  if(hid!==home&&!MINE.cfg)return;            // both places must be known first
  MINE.busy=true;
  try{
    const old={...oldNW(there),...oldNW(here)},now=pickNW(MINE.data),all={...old,...now};
    if(Object.keys(all).length>Object.keys(now).length){MINE.data=all;const doc=backend.db(home).doc('cash/nw');await(MINE.has?doc.update(all):doc.set(all));MINE.has=true}
    if(backend.pending()||activeHid!==hid||MINE.hid!==home)return;   // not on the server yet: try again later
    const saved=(await backend.readAll(home))['cfg/cash-nw'];
    if(!saved&&Object.keys(all).length)return;
    if(activeHid!==hid||MINE.hid!==home)return;
    const wipe=(P,id)=>P.map(p=>{if(p.id!==id)return p;const n={...p};PNW.forEach(k=>{if(k in n)n[k]=null});return n});   // null, because the server keeps anything left out
    const h2=minePerson(state.cfg);
    if(hasNW(h2))setCfg({people:wipe(people(),h2.id)});
    if(hasNW(there))await backend.db(home).doc('budgetcfg/main').update({people:wipe(MINE.cfg.people,there.id)});
  }catch(e){console.error('net worth',e.message)}finally{setTimeout(()=>{MINE.busy=false},3000)}
}
/* ---------- sharing it, one budget at a time ---------- */
const sharingNW=()=>nwPrivate()&&!!(myPerson()||{}).nws;
/* totals only: no account names, holdings or history */
const nwSum=P=>{const by={};assetList(P).forEach(a=>{const k=typeOf(a).k;by[k]=cents2((by[k]||0)+(+a.amt||0))});return{age:+P.age||0,a:cents2(assetsOf(P)),d:cents2(debtsOf(P)),by}};
const readSum=x=>x&&typeof x==='object'&&Number.isFinite(x.a)&&Number.isFinite(x.d)?{age:Number.isFinite(x.age)?x.age:0,a:x.a,d:x.d,by:x.by&&typeof x.by==='object'?x.by:{}}:null;
const putSum=v=>setCfg({people:people().map(p=>p.id===myPerson().id?{...p,nws:v}:p)});
function syncNW(){
  if(nwPrivate()&&solo()&&myPerson().nws&&!stillLoading()&&!dbm.stale()){putSum(null);return}   // nobody to show it to: whoever joins next starts without it
  if(solo()||!sharingNW()||!MINE.sure||stillLoading()||dbm.stale())return;
  const now=nwSum(nwPerson()),was=readSum(myPerson().nws);
  if(!was||['age','a','d'].some(k=>now[k]!==was[k])||ATYPES.some(t=>(now.by[t.k]||0)!==(+was.by[t.k]||0)))putSum(now);
}
function renderShareNW(){
  let box=$('rk-share');if(!box){box=h('div',{id:'rk-share'});$('rk-nw').after(box)}
  if(!nwPrivate()||!MINE.ready||solo()){box.replaceChildren(...(nwPrivate()?[h('div',{class:'hint',style:'margin-top:12px'},'People you share a budget with can\u2019t see your age, assets and net worth unless you choose to show them.')]:[]));return}
  if(typingIn(box))return;
  const on=sharingNW(),who=othersIn(),i=h('input',{type:'checkbox',role:'switch',class:'sw',id:'nw-share',onchange:e=>{const v=e.target.checked;putSum(v?nwSum(nwPerson()):null);toast(v?who+' can now see your net worth':'Your net worth is private again')}});i.checked=on;
  box.replaceChildren(h('label',{class:'swrow',style:'margin-top:14px;padding-top:12px;border-top:1px solid var(--line)'},h('span',{},h('b',{},'Show my net worth to '+who),
    h('small',{},on?'Everyone in this budget can see your age, what you own by type, what you owe and your net worth. Account names stay private.':'Off: people in this budget can\u2019t see your age, assets and net worth.')),i));
}
/* stop showing your own numbers before you leave a budget or delete your account */
async function unshareIn(hid){
  const doc=backend.db(hid).doc('budgetcfg/main'),s=await doc.get();if(!s.exists)return;
  const c=s.data(),p=minePerson(c);if(!p||!(p.nws||p.fs||p.credit||hasNW(p)))return;
  await doc.update({people:c.people.map(x=>{if(x.id!==p.id)return x;const n={...x};[...PNW,'nws','fs','credit'].forEach(k=>{if(k in n)n[k]=null});return n})});
}

/* ---------- the Rank page belongs to one person at a time ---------- */
/* whose tab is open, when it isn't yours */
const rankOther=()=>page==='rank'&&authUser&&!solo()&&scope!=='all'&&scope!==myPerson().id?person(scope):null;
const othersIn=()=>listOf(people().filter(p=>p.id!==myPerson().id).map(p=>p.name));
function renderOther(){
  const o=rankOther();document.body.classList.toggle('rkother',!!o);
  let box=$('rk-other');if(!box){box=h('div',{id:'rk-other',class:'card'});$('p-rank').append(box)}
  if(!o){box.replaceChildren();return}
  const joined=Object.values(state.cfg.links||{}).includes(o.id),mine=h('button',{type:'button',class:'txtb gwide',style:'margin-top:14px',onclick:()=>{scope=myPerson().id;scopeTouched=true;render()}},'See my numbers');
  const c=o.credit,cr=flowSec.rank==='credit';
  if(cr&&c&&c.s>=300&&c.s<=850){const bd=bandOf(c.s);
    box.replaceChildren(h('div',{class:'lbl'},o.name+'\u2019s credit score'),h('div',{class:'crtop'},h('b',{},String(c.s)),h('span',{},h('b',{},bd[1]),h('small',{},bd[0]+' to '+bd[2]+' on the FICO scale'))),
      h('div',{class:'crbar',role:'img','aria-label':c.s+' on a scale from 300 to 850'},h('i',{style:'left:'+Math.min(98,Math.max(2,(c.s-300)/5.5))+'%'})),h('div',{class:'rkscale'},h('span',{},'300'),h('span',{},'850')),
      h('div',{class:'hint'},c.b+' \u00b7 '+creditDay(c.d)),h('div',{class:'hint'},o.name+' chose to show this here. Only '+o.name+' can change it.'),mine);return}
  const w=!cr&&readSum(o.nws);
  if(w){
    const nw=w.a-w.d,rank=w.age>=18&&(w.a||w.d)?topLabel(pctOf(nw,NW[ageKey(w.age)])):'';
    box.replaceChildren(h('div',{class:'lbl'},o.name+'\u2019s net worth'),h('div',{class:'astotal'},money0(nw)),h('div',{class:'rknw'},
      ...ATYPES.filter(t=>+w.by[t.k]>0).map(t=>h('div',{class:'nwline sub'},h('span',{},t.n),h('span',{},money0(+w.by[t.k])))),
      h('div',{class:'nwline'},h('span',{},'Assets'),h('b',{},money0(w.a))),h('div',{class:'nwline'},h('span',{},'Owed'),h('b',{},'\u2212'+money0(w.d))),
      w.age?h('div',{class:'nwline'},h('span',{},'Age'),h('b',{},String(w.age))):null,rank?h('div',{class:'nwline'},h('span',{},'Among US families that age'),h('b',{},rank)):null),
      h('div',{class:'hint'},o.name+' chose to show this here. Only '+o.name+' can change it.'),mine);return}
  const what=cr?'credit score':'net worth';
  box.replaceChildren(h('div',{class:'phero'},o.name+'\u2019s '+(flowSec.rank?what:'numbers')+(flowSec.rank?' is':' are')+' private'),
    h('div',{class:'gmute'},!joined?o.name+' hasn\u2019t joined with an account yet. After joining with your code, '+o.name+' can keep their own numbers.'
      :cr?o.name+' sees it on their own phone. To show it here, '+o.name+' can open Credit there and turn on \u201cShow my score to '+myPerson().name+'.\u201d'
      :o.name+' sees '+(flowSec.rank?'it':'them')+' on their own phone. To show it here, '+o.name+' can open Net worth there and turn on \u201cShow my net worth.\u201d'),mine);
}

/* ---------- copying between budgets ---------- */
const split=rows=>KINDS.flatMap(k=>Object.keys(rows).filter(x=>x.startsWith(k+'/')).map(x=>({kind:k,id:x.slice(k.length+1),data:rows[x]})));
function countOf(rows){
  const c=rows['cfg/main']||{},n=k=>split(rows).filter(d=>d.kind===k).length,inc=(c.people||[]).some(p=>p.income>0),b=(c.bills||[]).length,o=[];
  if(inc)o.push('income');if(n('expense'))o.push(plural(n('expense'),'expense'));if(b)o.push(plural(b,'bill'));if(n('goal'))o.push(plural(n('goal'),'goal'));if(n('payoff'))o.push(plural(n('payoff'),'payoff'));
  return o;
}
const mineIn=c=>{const l=(c.links||{})[authUser.uid];return(c.people||[]).some(p=>p.id===l)?l:((c.people||[])[0]||{}).id};
/* Work out what to add to a budget that already has things in it. People are matched, never duplicated. */
function planCopy(S,D,opt){
  const sc=S['cfg/main'],dc=D['cfg/main'],myS=mineIn(sc),myD=mineIn(dc),map={[myS]:myD},used=new Set([myD]),add=[];
  const known=new Set(sc.people.map(p=>p.id)),docs=split(S),inUse=new Set();
  docs.forEach(({data:d})=>{inUse.add(d.who);(d.split||[]).forEach(x=>inUse.add(x))});(sc.bills||[]).forEach(b=>{inUse.add(b.who);(b.split||[]).forEach(x=>inUse.add(x))});
  sc.people.forEach(p=>{
    if(p.id===myS)return;
    const m=dc.people.find(x=>!used.has(x.id)&&x.name.trim().toLowerCase()===String(p.name).trim().toLowerCase());
    if(m){map[p.id]=m.id;used.add(m.id);return}
    if(!inUse.has(p.id)&&!(p.income>0))return;
    const id=dc.people.some(x=>x.id===p.id)?'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6):p.id;
    map[p.id]=id;used.add(id);add.push({...noNW(p),id});
  });
  const who=w=>w==='shared'?w:known.has(w||'a')?map[w||'a']||myD:myD;
  const fix=d=>{const o={...d,who:who(d.who)};if(Array.isArray(d.split))o.split=[...new Set(d.split.map(who))];if(d.pcts){o.pcts={};Object.entries(d.pcts).forEach(([k,v])=>{k=who(k);o.pcts[k]=(o.pcts[k]||0)+v})}return o};
  const out=docs.map(x=>({...x,data:fix(x.data)})).filter(x=>{
    const now=D[x.kind+'/'+x.id];
    if(now)return !!opt.newer&&JSON.stringify(now)!==JSON.stringify(x.data);
    return !opt.after||(x.data.created||0)>opt.after;      // brought in before: only what is new since then, so deletions stay deleted
  });
  const have=new Set((dc.bills||[]).map(b=>b.id)),bills=opt.after?[]:(sc.bills||[]).filter(b=>!have.has(b.id)).map(fix);
  const inc=(sc.people.find(p=>p.id===myS)||{}).income||0,mine=dc.people.find(p=>p.id===myD)||{};
  const patch={people:[...dc.people.map(p=>p.id===myD&&inc>0&&(opt.newer||!(p.income>0))?{...p,income:inc}:p),...add]};
  if(bills.length)patch.bills=[...(dc.bills||[]),...bills];
  const skip=[...new Set([...(dc.billSkip||[]),...(sc.billSkip||[])])];if(skip.length>(dc.billSkip||[]).length)patch.billSkip=skip;
  if(JSON.stringify(patch.people)===JSON.stringify(dc.people))delete patch.people;
  return{docs:out,patch,bills:bills.length,income:!!(inc>0&&patch.people&&inc!==mine.income)};
}
async function runCopy(from,to,opt){
  const at=Date.now(),S=await backend.readAll(from),D=await backend.readAll(to),plan=planCopy(S,D,opt);
  if(plan.docs.length)await backend.addAll(to,plan.docs);
  if(Object.keys(plan.patch).length)await backend.db(to).doc('budgetcfg/main').update(plan.patch);
  return{at,plan};
}
const linkHome=(to,at)=>Promise.resolve(backend.db(homeOf()).doc('budgetcfg/main').update({sharedTo:{id:to,at}})).catch(()=>{});
/* join with a code: the budget opens as soon as the server says yes */
async function joinWith(code,err,btn){
  err.textContent='';const c=cleanCode(code);
  if(c.length<6){err.textContent='Enter the code you were given.';return}
  if(c===codeFor(homeOf())){err.textContent='That is your own code. Give it to the person you want to budget with.';return}
  btn.disabled=true;
  try{const was=houseList.some(x=>x.code===c),id=await backend.joinHousehold(authUser.uid,c);if(!was){store('cc-ask',id);if(homeOf())linkHome(id,0)}switchTo(id)}
  catch(e){store('cc-ask',null);err.textContent=(e&&e.message)||'Could not join. Try again.';btn.disabled=false}
}
const codeInput=()=>h('input',{placeholder:'Code',id:'join-code','aria-label':'Code',autocapitalize:'characters',autocomplete:'off',style:'text-transform:uppercase;letter-spacing:.12em'});
/* the first thing a new account sees */
let askCode=false;
function gateNew(){
  const code=codeInput(),err=h('div',{class:'err',style:'min-height:18px'}),b=gBtn('Join their budget',()=>joinWith(code.value,err,b));
  const own=gBtn('Start my own budget',()=>{hideGate();render()});own.style.width='100%';
  showGate(h('h2',{},'Hi, '+authUser.name),h('p',{class:'gmute'},'Are you budgeting with someone who already uses Sown?'),
    h('div',{class:'gcard'},h('div',{class:'lbl'},'I have a code'),code,err,b),
    h('div',{class:'gcard'},h('div',{class:'lbl'},'I\u2019m starting fresh'),h('p',{class:'gmute',style:'margin:0 0 10px'},'Your budget is private. Only people you give your code to can join it.'),own));
}
const sendInvite=(code,btn)=>sendText('Join my budget','Join my budget on Sown. Tap this link:\n'+location.origin+location.pathname+'?join='+code+'\n\nOr sign in and enter my code: '+fmtCode(code),fmtCode(code),btn);
/* the app itself, for anyone: never contains a budget code */
const appLink=()=>location.origin+location.pathname+'?new=1';
const sendApp=btn=>sendText('Sown','I use Sown to budget. Create your own free account here:\n'+appLink()+'\n\nTip: on iPhone, open it in Safari, then tap Share and Add to Home Screen.',appLink(),btn);
function shareAppBox(){
  const b=gBtn('Send the app',()=>sendApp(b),'txtb gwide'),v=gBtn('Share the how-to video',()=>shareHow(v),'txtb gwide');v.style.marginTop='8px';
  return[h('div',{class:'appbox'},h('div',{class:'lbl'},'Share the app'),h('div',{class:'hint'},'Send Sown to anyone. They make their own account and their own private budget. This link never gives access to yours.'),b,v)];
}
async function sendText(title,msg,plain,btn){
  const was=btn.textContent;
  try{if(navigator.share){await navigator.share({title,text:msg});return}}catch(e){if(e&&e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(msg);btn.textContent='Copied'}catch(e){btn.textContent=plain}
  setTimeout(()=>{btn.textContent=was},2500);
}
/* ---------- joining ---------- */
/* asked once after joining, only when there is something to bring */
async function askBring(){
  const hid=activeHid,a=store('cc-ask');
  if(!a||a!==hid||!isShared())return;
  try{
    const S=await backend.readAll(homeOf()),n=countOf(S);
    if(activeHid!==hid||!$('gate').hidden)return;
    store('cc-ask',null);if(n.length)gateBring(n);
  }catch(e){}
}
function gateBring(n){
  const hid=activeHid,err=h('div',{class:'err',style:'min-height:18px'});
  const b=gBtn('Bring them in',async()=>{
    b.disabled=true;err.textContent='';
    try{await bringMine();hideGate();toast('Your budget was added')}catch(e){err.textContent=authMsg(e)+' Nothing was lost. Try again.';b.disabled=false}
  });
  showGate(h('h2',{},'Bring your own budget too?'),h('p',{class:'gmute'},'You have '+listOf(n)+' in your own budget. You can add them to \u201c'+houseNamed(hid)+'\u201d, where everyone in it can see them.'),
    h('p',{class:'gmute'},'Your own budget stays as it is. Your net worth, cash log, journey and credit scores stay private.'),err,b,gLink('Keep them separate',hideGate));
}
async function bringMine(){
  const hid=activeHid,S=(await backend.readAll(homeOf()))['cfg/main'],last=S.sharedTo&&S.sharedTo.id===hid?S.sharedTo.at:0;
  const r=await runCopy(homeOf(),hid,{after:last});
  linkHome(hid,r.at);return r.plan.docs.length+r.plan.bills+(r.plan.income?1:0);
}

/* ---------- leaving ---------- */
/* Someone else is still in it: you can only leave, so nobody can erase another person's records. */
async function leaveSheet(x0){
  let x;try{x={...x0,count:await backend.memberCount(x0.id)}}catch(e){toast('Could not check who is in this budget. Try again.');return}
  if(document.querySelector('.leavebox'))return;
  if(x.id===homeOf()&&x.count>1){toast('Someone else is using this budget too, so it can\u2019t be deleted.');return}
  const own=x.id===homeOf(),del=x.count<=1,copy=!own&&!!homeOf(),keep=h('input',{type:'checkbox'});keep.checked=true;blurNow();
  const err=h('div',{class:'err',role:'alert'}),close=()=>{ov.remove();removeEventListener('keydown',key)},key=e=>{if(e.key==='Escape'&&!go_.disabled)close()};
  const go_=h('button',{type:'button',class:'addbtn',style:'flex:1;background:var(--danger);color:#fff;padding:0;height:44px',onclick:async()=>{
    go_.disabled=true;err.textContent='';go_.textContent=copy&&keep.checked?'Saving a copy\u2026':'One moment\u2026';
    try{
      if(del&&await backend.memberCount(x.id)>1){close();leaveSheet(x0);toast('Someone just joined this budget');return}
      if(copy&&keep.checked)await runCopy(x.id,homeOf(),{newer:true});
      leaving=true;setTimeout(()=>{leaving=false},20000);
      if(!del)await unshareIn(x.id);
      if(del)await backend.deleteHousehold(x.id);else await backend.leaveHousehold(authUser.uid,x.id);
      if(x.id===activeHid){$('settings').hidden=true;if(homeOf()&&homeOf()!==x.id){try{localStorage.setItem('cc-hid',homeOf())}catch(e){}switchTo(homeOf())}else{try{localStorage.removeItem('cc-hid')}catch(e){}}}
      close();toast((del?'Deleted ':'You left ')+x.name+(copy&&keep.checked?'. A copy is in your own budget.':''));
    }catch(e){err.textContent=authMsg(e)+' Nothing was removed.';go_.disabled=false;go_.textContent=del?'Delete':'Leave'}
  }},del?'Delete':'Leave');
  const text=own?'This permanently deletes your own budget: its expenses, bills, goals and payoffs, and also your net worth, cash log, journey and credit scores. A new empty budget will be created for you. This can\u2019t be undone.'
    :del?'You are the only one in it, so this deletes it for good.':'The other '+(x.count===2?'person keeps':'people keep')+' the budget. You can rejoin with the invite code.';
  const ov=h('div',{class:'ov',style:'z-index:40;align-items:center;padding:20px',role:'alertdialog','aria-label':(del?'Delete ':'Leave ')+x.name},
    h('div',{class:'leavebox'},h('div',{style:'font-size:18px;font-weight:700;margin-bottom:6px'},(del?'Delete':'Leave')+' \u201c'+x.name+'\u201d?'),h('div',{class:'gmute',style:'margin-bottom:12px'},text),
      copy?h('label',{class:'pswitch'},keep,h('span',{},h('b',{},'Save a copy in my own budget first'),h('small',{},'Keeps every expense, bill, goal and payoff.'))):null,err,
      h('div',{class:'btns',style:'margin-top:14px'},h('button',{type:'button',class:'txtb',style:'flex:1;height:44px',onclick:()=>{if(!go_.disabled)close()}},'Cancel'),go_)));
  addEventListener('keydown',key);document.body.append(ov);
}

/* ---------- who is in this budget, a new code, removing someone ---------- */
const isOwner=hid=>!!authUser&&(houseList.find(x=>x.id===hid)||{}).owner===authUser.uid;
const nameOfUser=uid=>{const id=(state.cfg.links||{})[uid],p=id&&people().find(p=>p.id===id);return p?p.name:'Someone who just joined'};
/* one question, one red button */
function askSheet(title,text,label,run,extra){
  if(document.querySelector('.leavebox'))return;blurNow();
  const err=h('div',{class:'err',role:'alert'}),close=()=>{ov.remove();removeEventListener('keydown',key)},key=e=>{if(e.key==='Escape'&&!b.disabled)close()};
  const b=h('button',{type:'button',class:'addbtn',style:'flex:1;background:var(--danger);color:#fff;padding:0;height:44px',onclick:async()=>{
    b.disabled=true;err.textContent='';b.textContent='One moment\u2026';
    try{await run();close()}catch(e){err.textContent=authMsg(e);b.disabled=false;b.textContent=label}
  }},label);
  const ov=h('div',{class:'ov',style:'z-index:40;align-items:center;padding:20px',role:'alertdialog','aria-label':title},h('div',{class:'leavebox'},
    h('div',{style:'font-size:18px;font-weight:700;margin-bottom:6px'},title),...[].concat(text).map(t=>h('div',{class:'gmute',style:'margin-bottom:10px'},t)),extra||null,err,
    h('div',{class:'btns',style:'margin-top:14px'},h('button',{type:'button',class:'txtb',style:'flex:1;height:44px',onclick:()=>{if(!b.disabled)close()}},'Cancel'),b)));
  addEventListener('keydown',key);document.body.append(ov);return ov;
}
function askNewCode(hid){
  askSheet('Get a new code?',['Your old code and any invite links you sent will stop working right away.','Everyone already in the budget stays in it, and nothing in it changes.'],'Get a new code',async()=>{await backend.newCode(hid);toast('Your code was changed')});
}
function askRemove(hid,uid){
  const pid=(state.cfg.links||{})[uid];if(hid===activeHid&&pid&&person(pid)&&people().length>1){removePerson(pid);return}
  const n=nameOfUser(uid);
  askSheet('Remove '+n+'?',[n+' will lose access to \u201c'+houseNamed(hid)+'\u201d right away. Your code will change too, so the old one can\u2019t be used to get back in.','Everything already in the budget stays, including what '+n+' added. '+n+' keeps their own account and private budget.'],'Remove',async()=>{
    await backend.removeMember(hid,uid);WHO.key='';
    const l={...(state.cfg.links||{})};if(l[uid]&&activeHid===hid){delete l[uid];setCfg({links:l})}
    toast(n+' was removed and your code was changed');
  });
}
/* the list of people, only for the owner, refreshed when someone joins or leaves */
const WHO={key:'',ids:[]};
function whoBox(hid){
  const x=houseList.find(x=>x.id===hid);if(!x||!isOwner(hid)||x.count<2)return null;
  const box=h('div',{class:'whobox'}),draw=()=>box.replaceChildren(h('div',{class:'lbl'},'People in this budget'),...WHO.ids.map(u=>h('div',{class:'whorow'},h('b',{},u===authUser.uid?nameOfUser(u)+' (you)':nameOfUser(u)),u===authUser.uid?null:h('button',{type:'button',class:'txtb',onclick:()=>askRemove(hid,u)},'Remove'))));
  const key=hid+'|'+x.count;
  if(WHO.key===key)draw();
  else backend.members(hid).then(l=>{WHO.key=key;WHO.ids=l;draw()}).catch(()=>{});
  return box;
}

/* ---------- help, and deleting your account ---------- */
const SUPPORT='support@sownbudget.com';
function renderHelp(){
  let box=$('helpcard');
  if(!box){box=h('div',{class:'card',id:'helpcard'});$('datacard').after(box)}
  if(box.firstChild&&box.dataset.u===(authUser?authUser.uid:''))return;
  box.dataset.u=authUser?authUser.uid:'';
  const link=(t,href)=>h('a',{class:'txtb gwide helplink',href},t);
  box.replaceChildren(...[h('div',{class:'lbl'},'Need help?'),h('div',{class:'hint',style:'margin:6px 0 10px'},'Questions, problems or ideas: write to '+SUPPORT+'. Never send your password.'),
    h('button',{type:'button',class:'txtb gwide',style:'margin-bottom:8px',onclick:watchHow},'\u25b6 Watch how it works'),h('button',{type:'button',class:'txtb gwide',style:'margin-bottom:8px',onclick:()=>setSec('faq')},'Read common questions'),link('Email support','mailto:'+SUPPORT+'?subject='+encodeURIComponent('Help with Sown')),h('div',{style:'height:8px'}),link('Privacy Policy','privacy.html'),
    authUser&&backend&&!localOnly()?h('div',{class:'appbox'},h('div',{class:'lbl'},'Delete my account'),h('div',{class:'hint'},'Permanently erases your account and your own budget. You can download a copy first in Export.'),h('button',{type:'button',class:'link',style:'color:var(--bad)',onclick:askDelete},'Delete my account')):null].filter(Boolean));
}
function askDelete(){
  const pw=h('input',{type:'password',placeholder:'Your password',autocomplete:'current-password','aria-label':'Your password'}),sure=h('input',{type:'checkbox'});
  const shared=houseList.some(x=>x.count>1);
  askSheet('Delete your account?',['This erases your sign-in, your own budget, net worth, cash log, journey, credit scores and purchase alerts. It can\u2019t be undone.'].concat(shared?['Budgets you share stay for the other people in them, including the expenses you added, your name and the income you entered there. Any net worth, credit score or field progress you showed there is erased.']:[]),'Delete forever',async()=>{
    if(!sure.checked)throw new Error('Tick the box first.');
    if(!pw.value)throw new Error('Enter your password.');
    await backend.deleteAccount(pw.value,async()=>{for(const x of houseList)if(x.count>1)await unshareIn(x.id)});$('settings').hidden=true;toast('Your account was deleted');
  },h('div',{},h('label',{class:'pswitch'},sure,h('span',{},h('b',{},'I understand this is permanent'))),pw));
}

/* Sends the video itself, so it plays right in the message. Where a file can't be shared, sends a link to it.
   It is only downloaded when asked for. If that took so long that the phone wants a new tap, the button says so. */
const HOWTO='how-it-works.mp4';
let howFile=null;
async function shareHow(btn){
  const was=btn.dataset.was||(btn.dataset.was=btn.textContent),say=(t,off)=>{btn.textContent=t;btn.disabled=!!off};
  const url=new URL(HOWTO,location.origin+location.pathname).href;
  const link=()=>{say(was);return sendText('How Sown works','See how Sown works:\n'+url+'\n\nCreate your own free account here:\n'+appLink(),url,btn)};
  const asFile=b=>new File(b,'How Sown works.mp4',{type:'video/mp4'});
  if(!navigator.share||!navigator.canShare||!navigator.canShare({files:[asFile(['x'])]}))return link();
  if(!howFile){
    say('Getting the video\u2026',true);
    try{const r=await fetch(HOWTO);if(!r.ok)throw new Error(r.status);howFile=asFile([await r.blob()])}catch(e){return btn.isConnected?link():say(was)}
    if(!btn.isConnected)return say(was);
  }
  say(was,true);
  try{await navigator.share({files:[howFile]});say(was)}
  catch(e){
    if(e&&e.name==='AbortError')return say(was);
    if(e&&e.name==='NotAllowedError')return say('Ready. Tap to share');
    return link();
  }
}
function watchHow(){
  const v=h('video',{src:HOWTO,controls:'',playsinline:'',preload:'metadata','aria-label':'How Sown works'}),close=()=>{v.pause();ov.remove();removeEventListener('keydown',key)},key=e=>{if(e.key==='Escape')close()};
  const share=h('button',{type:'button',class:'txtb',onclick:()=>{v.pause();shareHow(share)}},'Share video');
  const ov=h('div',{class:'ov vidbox',style:'z-index:45',role:'dialog','aria-label':'How Sown works',onclick:e=>{if(e.target===ov)close()}},h('div',{},h('div',{class:'vidtop'},share,h('button',{type:'button',class:'txtb',onclick:close},'Close')),v));
  addEventListener('keydown',key);document.body.append(ov);v.play().catch(()=>{});
}

/* ---------- a budget kept only on this phone, from before there was an account ---------- */
/* Offered once per account, then always in Settings > Share. The phone's copy is only put away after the account has everything. */
const phoneData=()=>{
  let s=store(LS);if(!s||typeof s!=='object'||!s.expenses)s={cfg:{},expenses:{}};
  const cfg=normCfg(s.cfg),rows={'cfg/main':cfg};
  [['expense',s.expenses],['goal',s.goals],['payoff',s.payoffs]].forEach(([k,m])=>Object.entries(m||{}).forEach(([id,d])=>{rows[k+'/'+id]=d}));
  dropGhost(cfg,split(rows).map(x=>x.data));
  const cash=Object.values(cashLocal()).filter(okMine),cr=store(CLS),scores=sortCredit((cr&&cr.list)||[]);
  const n=countOf(rows);if(cfg.people.some(p=>(p.assetList||[]).length||p.assets>0))n.push('net worth');
  const jr=cash.filter(okJr).length,log=cash.length-jr;if(log)n.push(log+(log===1?' cash entry':' cash entries'));if(jr)n.push(plural(jr,'milestone'));if(scores.length)n.push(plural(scores.length,'credit score'));
  return{rows,cash,cr,scores,n};
};
const phoneReady=()=>!DEMO&&!!backend&&!localOnly()&&!!authUser&&!!activeHid&&!!homeOf();
async function bringPhone(){
  const S=phoneData(),to=homeOf(),D=await backend.readAll(to),sc=S.rows['cfg/main'],dc=D['cfg/main'],plan=planCopy(S.rows,D,{}),patch=plan.patch;
  const me_=mineIn(dc),src=sc.people.find(p=>p.id===mineIn(sc))||{},all=patch.people||dc.people;
  patch.people=all.map(p=>{if(p.id!==me_)return p;return p});
  // just you in it: nothing is "together" any more
  if(all.length===1){plan.docs.forEach(x=>alone(x.data,me_));(patch.bills||[]).forEach(b=>alone(b,me_))}
  if(!split(D).length&&!dc.people.some(p=>p.income>0))GROUPS.forEach(g=>{patch[g.f]=sc[g.f]});   // a brand new budget also takes the split
  patch.onboarded=true;
  const had=D['cfg/cash-nw']||{},nw={...oldNW(src),...oldNW(dc.people.find(p=>p.id===me_)),...oldNW(had)};   // your net worth goes to your private record
  const docs=[...plan.docs,...(Object.keys(nw).length?[{kind:'cfg',id:'cash-nw',data:nw}]:[]),...S.cash.filter(e=>!(okHrs(e)&&D['cfg/cash-'+e.id])).map(e=>({kind:'cfg',id:'cash-'+e.id,data:e}))],scores=S.scores.length&&!((D['cfg/credit']||{}).list||[]).length;
  if(scores)docs.push({kind:'cfg',id:'credit',data:S.cr});
  if(docs.length)await backend.addAll(to,docs);
  await backend.db(to).doc('budgetcfg/main').update(patch);
  const away=k=>{try{const v=localStorage.getItem(k);if(v!==null){localStorage.setItem(k+'-moved',v);localStorage.removeItem(k)}}catch(e){}};
  away(LS);if(S.cash.length)away(CASHLS);if(scores){away(CLS);CS.ready=false}
}
const phoneSkip=()=>'cc-phone-skip:'+authUser.uid;
/* true while the question is on screen */
function offerPhone(){
  if(!phoneReady()||!$('gate').hidden||wizOv||store(phoneSkip()))return false;
  const n=phoneData().n;if(!n.length)return false;
  gatePhone(n);return true;
}
function gatePhone(n){
  const hid=activeHid,own=hid===homeOf(),err=h('div',{class:'err',role:'alert',style:'min-height:18px'});
  const b=gBtn('Bring it into my account',async()=>{
    b.disabled=true;err.textContent='';
    try{await bringPhone();hideGate();render();renderAccount();toast('Your budget is now in your account');if(!own){store('cc-ask',hid);askBring()}}
    catch(e){err.textContent=(/fetch|network|load failed/i.test(e.message)?'No connection.':authMsg(e))+' Nothing was lost. Try again.';b.disabled=false}
  });
  showGate(h('h2',{},'Bring your budget with you?'),h('p',{class:'gmute'},'This phone has a budget from before you signed in: '+listOf(n)+'.'),
    h('p',{class:'gmute'},own?'Add it to your account so it is saved and works on all your devices.':'Add it to your own budget, not the shared one you have open.'),err,b,
    gLink('Not now',()=>{store(phoneSkip(),1);hideGate();render()}));
}
function phoneNote(){
  if(!phoneReady())return null;const n=phoneData().n;if(!n.length)return null;
  return h('div',{class:'notice',style:'margin-bottom:12px'},'Saved on this phone only: '+listOf(n)+'. ',h('button',{type:'button',class:'link',onclick:()=>{$('settings').hidden=true;gatePhone(n)}},'Add to my account'));
}

/* ---------- taking someone off a budget ---------- */
/* you: the person linked to this account, or the first one when there is no account */
const selfId=()=>{const l=authUser&&!localOnly()&&(state.cfg.links||{})[authUser.uid];return l&&person(l)?l:authUser&&!localOnly()&&person(me)?me:people()[0].id};
const PCOLS=[['expense','expenses'],['goal','goals'],['payoff','payoffs']];
/* Anyone but you can be removed at any time. What they logged stays under your name unless you choose to delete it.
   Shared expenses always stay. Someone using the budget on their own phone loses access too, which only the owner can do. */
async function removePerson(id){
  if(stillLoading()){loadingNote();return}
  const p=person(id),you=selfId(),hid=activeHid;if(!p||people().length<2||id===you)return;
  let uid='';
  if(dbm){
    const l=Object.entries(state.cfg.links||{}).filter(([,v])=>v===id).map(([u])=>u);
    if(l.length)try{const m=await backend.members(hid);uid=l.find(u=>m.includes(u))||''}catch(e){toast('Could not check who is in this budget. Try again.');return}
    if(activeHid!==hid||!person(id))return;
    if(uid&&!isOwner(hid)){toast(p.name+' uses this budget on their own phone, so only the budget\u2019s owner can remove them.');return}
  }
  const own=PCOLS.map(([k,c])=>[k,Object.values(state[c]).filter(d=>(d.who||'a')===id).length]),nb=bills().filter(b=>b.who===id).length;
  const has=[...own.filter(x=>x[1]).map(([k,n])=>plural(n,k)),...(nb?[plural(nb,'repeating expense')]:[])],to=nm(you)==='Me'?'your name':nm(you);
  let del=false;const pick=(v,t,s)=>{const r=h('input',{type:'radio',name:'rm-what',onchange:()=>{del=v}});r.checked=v===del;return h('label',{class:'pswitch'},r,h('span',{},h('b',{},t),h('small',{},s)))};
  const extra=has.length?h('div',{role:'radiogroup','aria-label':'What to do with what '+p.name+' logged'},pick(false,'Keep them, under '+to,'Your totals stay the same.'),pick(true,'Delete them','Takes them out of past months too.'+(uid?' '+p.name+' still has a copy.':''))):null;
  askSheet('Remove '+p.name+'?',[...(uid?[p.name+' will lose access to \u201c'+houseNamed(hid)+'\u201d right away, and your code will change.',p.name+' gets a private copy of everything they logged and everything you shared. Nothing that only you logged is in it.']:[]),
    ...(has.length?[p.name+' has '+listOf(has)+' here. What should happen to them?']:[]),
    ...(p.income>0?['Their income of '+fmt(p.income)+' a month comes off this budget.']:[]),'Anything you logged together stays.'],'Remove',async()=>{
    if(uid)await backend.removeMember(hid,uid);
    const last=people().length===2,put=[],gone=[],was=[],cfg0=JSON.parse(JSON.stringify(state.cfg)),copy=d=>JSON.parse(JSON.stringify(d));
    PCOLS.forEach(([kind,col])=>Object.values(state[col]).forEach(d=>{
      const mine=(d.who||'a')===id;
      if(mine&&del){was.push({kind,id:d.id,data:copy(d)});gone.push({kind,col,id:d.id});return}
      if(!mine&&!(last&&d.who==='shared'))return;
      was.push({kind,id:d.id,data:copy(d)});const n=copy(d);if(mine)n.who=you;else alone(n,you);put.push({kind,id:n.id,data:n});
    }));
    const nextBills=bills().filter(b=>!(del&&b.who===id)).map(b=>{const n=copy(b);if(n.who===id)n.who=you;if(last)alone(n,you);if(n.pcts&&id in n.pcts)delete n.pcts;return n});
    const links={...(state.cfg.links||{})};Object.keys(links).forEach(u=>{if(links[u]===id)delete links[u]});
    await putMany(put);
    gone.forEach(x=>{delete state[x.col][x.id];if(dbm)Promise.resolve(dbm.doc(x.col+'/'+x.id).delete()).catch(fail)});
    if(scope===id){scope='all';scopeTouched=false}
    WHO.key='';setCfg({people:people().filter(x=>x.id!==id),links,...(bills().length?{bills:nextBills}:{})});syncFields();renderAccount();
    toast(p.name+' was removed'+(uid?' and your code was changed':''),uid?null:async()=>{
      if(activeHid!==hid)return;
      try{await putMany(was);setCfg({people:[...people(),p],links:{...(state.cfg.links||{}),...Object.fromEntries(Object.entries(cfg0.links||{}).filter(([,v])=>v===id))},...(cfg0.bills?{bills:cfg0.bills}:{})});syncFields();renderAccount()}catch(e){fail()}
    });
  },extra);
}
/* save many records together: all of them, or an error and nothing changed on screen */
async function putMany(l){
  if(!l.length)return;
  if(dbm)await backend.addAll(activeHid,l);
  l.forEach(x=>{state[PCOLS.find(c=>c[0]===x.kind)[1]][x.id]=x.data});
  if(!dbm)localSave();
}

/* the first thing someone sees in the copy they got when they were taken off a shared budget */
function offerCopy(){
  const x=state.cfg.handed;if(!x||!backend||localOnly()||!authUser||!$('gate').hidden)return false;
  const L=Object.values(state.expenses),n=[...(people()[0].income>0?['your income']:[]),...[[L.length,'expense'],[Object.keys(state.goals).length,'goal'],[Object.keys(state.payoffs).length,'payoff'],[bills().length,'repeating expense']].filter(q=>q[0]).map(q=>plural(...q))];
  showGate(h('h2',{},'You have your own copy'),h('p',{class:'gmute'},'You\u2019re no longer in \u201c'+x.name+'\u201d.'+(n.length?' This new budget has '+listOf(n)+' from it.':' This is a new budget of your own.')+' The people in that budget can\u2019t see it.'),
    L.some(e=>e.mine!==undefined)?h('p',{class:'gmute'},'For things you shared, only your part counts in your totals.'):null,
    bills().some(b=>b.off)?h('p',{class:'gmute'},'Repeating expenses you shared are switched off. You can turn on any you still pay under Fixed costs.'):null,
    gBtn('Open my budget',()=>{hideGate();setCfg({handed:null})}));
  return true;}

/* on the sign-in screen: someone who used Sown before accounts were needed must know their budget is safe, and can always take it with them */
function phoneWaiting(){
  let n=[];try{n=phoneData().n}catch(e){}if(!n.length)return null;
  return h('div',{class:'notice',id:'waiting',style:'margin:10px 0'},h('b',{},'Your budget is safe on this phone. '),'Sown now needs a free account, so your budget is backed up. Create one or sign in, and you can bring in your '+listOf(n)+'. ',
    h('button',{type:'button',class:'link',onclick:()=>download('sown-backup.json',JSON.stringify({exported:new Date().toISOString(),budget:store(LS),cash:store(CASHLS),credit:store(CLS)},null,2),'application/json')},'Download a copy'));
}

/* ---------- an invite that no longer works ---------- */
let badInvite=false;
function offerInvite(){
  if(!badInvite||!authUser||!activeHid||wizOv||!$('gate').hidden)return false;
  badInvite=false;
  const code=codeInput(),err=h('div',{class:'err',role:'alert',style:'min-height:18px'}),b=gBtn('Join budget',()=>joinWith(code.value,err,b));
  showGate(h('h2',{},'That invite didn\u2019t work'),h('p',{class:'gmute'},'The link is old, or its code was changed. Ask the person who sent it for a new link or code.'),
    h('div',{class:'gcard'},h('div',{class:'lbl'},'I have a new code'),code,err,b),
    gLink('Use my own budget for now',()=>{hideGate();render()}));
  return true;
}
/* ---------- someone who joined a shared budget is asked for their income, once ---------- */
function offerIncome(){
  if(!isShared()||wizOv)return false;
  const hid=activeHid,id=(state.cfg.links||{})[authUser.uid],p=id&&person(id),key='cc-income:'+authUser.uid+':'+hid;
  if(!p||p.income>0||people().length<2||store(key))return false;
  if(!state.cfg.onboarded&&!Object.keys(state.expenses).length&&!people().some(x=>x.income>0))return false;   // first-time setup asks
  if(!$('gate').hidden||document.querySelector('.ov:not([hidden])')||store('cc-ask')===hid){clearTimeout(offerIncome.t);offerIncome.t=setTimeout(afterSettle,1500);return false}   // after whatever is open now
  const i=h('input',{inputmode:'decimal',placeholder:'e.g. 4200','aria-label':'Your monthly take-home pay',autocomplete:'off'}),err=h('div',{class:'err',role:'alert',style:'min-height:18px'});
  const done=()=>{store(key,1);hideGate();render()};
  showGate(h('h2',{},'What do you bring home a month?'),h('p',{class:'gmute'},'\u201c'+houseNamed(hid)+'\u201d works out its budgets from everyone\u2019s income, and yours isn\u2019t in it yet. Use your pay after taxes. Everyone in this budget can see it.'),
    h('form',{class:'gform',onsubmit:e=>{e.preventDefault();const c=parseMoney(i.value);
      if(!(c>0)){err.textContent=unclear(i.value)?'Type just your total for the month, like 3200.':'Enter an amount greater than 0.';return}
      if(activeHid!==hid||!person(id)){hideGate();return}
      setPerson(id,'income',c);syncFields();done();toast('Income added')}},i,err,h('button',{type:'submit',class:'addbtn',style:'width:100%'},'Save')),
    gLink('Not now',done));
  return true;
}
