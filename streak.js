/* Fixed costs or Spending, and the no-extra-spending streak.
   Anything stored as spend that reads as a fixed cost (groceries, gas, medicine) counts in Fixed costs, unless someone has said otherwise (e.need). grp() is the one place that decides, so read it instead of e.group.
   The streak counts days in a row without an extra: Spending that isn't a repeating bill or a payoff payment. */
const NEED_WORDS=/\b(grocer(y|ies)|supermarket|gas|gasoline|fuel|petrol|pharmacy|prescriptions?|medicines?|medication|medical|doctor|dentist|hospital|clinic|co-?pay|vet|rent|mortgage|insurance|utilit(y|ies)|electric(ity)?|(water|phone|power|internet) bill|child ?care|day ?care|diapers|baby formula|tuition|bus|train|transit|parking|tolls?|tax(es)?|subscriptions?)\b/i;
const isNeed=e=>typeof e.need==='boolean'?e.need:NEED_WORDS.test((e.name||'')+' | '+(e.tag||''));
const grp=e=>e.group==='spend'&&isNeed(e)?'fixed':e.group;
const setGroup=(e,k)=>{e.group=k;if(k==='spend')e.need=false;else delete e.need;return e};   // a choice someone made always beats the guess
const isExtra=e=>grp(e)==='spend'&&!isBill(e)&&!e.pay;
/* the full form suggests Fixed costs or Spending from the name and tag, until someone picks */
let fGrpSet=null;
function renderGroupGuess(){
  if(fGrpSet!==null)return;fGrpSet=false;const g=$('f-group');
  const go=()=>{if(!fGrpSet)g.value=isNeed({name:$('f-name').value,tag:$('f-tag').value})?'fixed':'spend'};
  g.addEventListener('change',()=>{fGrpSet=true});$('f-name').addEventListener('input',go);$('f-tag').addEventListener('input',go);
}
function streakData(sc,today){
  const list=Object.values(state.expenses).filter(e=>/^\d{4}-\d\d-\d\d$/.test(e.date||'')&&e.date<=today&&inScope(e,sc));
  if(!list.length)return null;
  const now=dayNum(today),first=Math.min(...list.map(e=>dayNum(e.date))),extras=list.filter(isExtra);
  const days=[...new Set(extras.map(e=>dayNum(e.date)))].sort((a,b)=>a-b);
  let best=0,prev=first-1;
  days.forEach(d=>{best=Math.max(best,d-prev-1);prev=d});
  const cur=now-prev;   // today counts until something extra is logged
  const last=extras.sort((a,b)=>b.date.localeCompare(a.date)||(b.created||0)-(a.created||0))[0]||null;
  return{cur,best:Math.max(best,cur),last};
}
/* move between Fixed costs and Spending, with undo. A repeating one moves for future months too. */
function moveTo(e,k){
  const b=billOn(e)?repeatOf(e):null,put=x=>{state.expenses[e.id]=x;persistExp(x)},putB=x=>setCfg({bills:bills().map(y=>y.id===x.id?x:y)});
  put(setGroup({...e},k));if(b)putB(setGroup({...b},k));render();
  toast(e.name+' moved to '+GROUPS.find(g=>g.k===k).n,()=>{put(e);if(b)putB(b);render()});
}
/* pop-up lists for the month on screen: one bucket (fixed, spend, save, invest), or only the extras from the streak card.
   Tapping an item opens the same edit form the Calendar uses. */
let bkOv=null,bkMode=null;
/* delete right away and offer Undo, which puts the same entry back (and lets a recurring bill's month count again) */
function deleteUndo(e){
  deleteExpense(e.id);
  toast('Deleted '+e.name+' '+fmt(part(e))+(billOn(e)?'. It still repeats next '+(repeatOf(e).wk?'time':'month'):''),()=>{
    if((state.cfg.billSkip||[]).includes(e.id))setCfg({billSkip:state.cfg.billSkip.filter(x=>x!==e.id)});
    if(!state.expenses[e.id])addExpense(e)});
}
function closeBucket(){if(bkOv){bkOv.remove();bkOv=null;if(editingExp){editingExp=null;render()}}removeEventListener('keydown',bkKey)}
function bkKey(e){if(e.key==='Escape'&&!document.querySelector('[role=alertdialog]'))closeBucket()}
function bkRow(e,g){
  if(editingExp===e.id){const f=editRow(e);
    f.append(h('button',{type:'button',class:'link full bk-del',onclick:()=>{blurNow();editingExp=null;deleteUndo(e)}},'Delete this '+(g.k==='save'||g.k==='invest'?'entry':'expense')));return f}
  const edit=()=>{blurNow();editingExp=e.id;render()},to=g.k==='spend'?'fixed':g.k==='fixed'?'spend':'';
  return h('div',{class:'ex'},h('div',{class:'bar4',style:'background:'+g.c}),
    h('button',{type:'button',class:'bk-open','aria-label':'Edit '+e.name,onclick:edit},h('span',{class:'n'},e.name),
      h('span',{class:'d'},dayLabel(e.date)+(solo()?'':' \u00b7 '+nm(e.who||'a'))+(part(e)!==e.cents?' \u00b7 your share of '+fmt(e.cents):'')+(e.tag?' \u00b7 #'+e.tag:'')+(e.goal&&state.goals[e.goal]?' \u00b7 '+state.goals[e.goal].name:'')+(billOn(e)?' \u00b7 repeats':''))),
    h('div',{class:'r'},h('div',{class:'a'},fmt(amt(e,scope))),
      to?h('button',{type:'button',class:'x','aria-label':'Move '+e.name+' to '+(to==='fixed'?'Fixed costs':'Spending'),onclick:()=>moveTo(e,to)},'Move to '+(to==='fixed'?'Fixed costs':'Spending')):null));
}
function drawBucket(){
  if(!bkOv||(editingExp&&typingIn(bkOv)))return;
  const key=ym(view),W=bkMode==='week'?weekSpan(new Date()):null,only=bkMode==='extras'||bkMode==='week',g=GROUPS.find(x=>x.k===(only?'spend':bkMode)),sum=l=>l.reduce((s,e)=>s+amt(e,scope),0);
  const list=(W?weekExtras(scope,W.start,W.end):monthData(key,scope).list).filter(e=>grp(e)===g.k&&(!only||isExtra(e))).sort((a,b)=>b.date.localeCompare(a.date)||(b.created||0)-(a.created||0));
  const count=list.length+(only?(list.length===1?' purchase':' purchases'):(list.length===1?' item':' items'))+(W?', '+dayLabel(W.start)+' to '+dayLabel(W.end):' in '+repName(key)),bud=budgetOf(g,scope),body=bkOv.querySelector('.ex-body');
  const more=bkMode==='fixed'?billSection():bkMode==='save'?goalSection():bkMode==='invest'?kpSection():[];
  if(!list.length){body.replaceChildren(h('div',{class:'empty'},W?'No extra spending that week':(only?'No extra spending in ':'Nothing in '+g.n+' for ')+repName(key)+'.'),...more);return}
  const part=(t,l)=>l.length?[h('div',{class:'dh'},h('span',{},t),h('b',{},fmt(sum(l)))),...l.map(e=>bkRow(e,g))]:[];
  body.replaceChildren(h('div',{class:'ex-tot'},h('b',{},fmt(sum(list))),h('span',{class:'rp-sub'},(!only&&bud>0?'of '+fmt(bud)+' \u00b7 ':'')+count)),
    ...(bkMode==='spend'&&list.some(e=>!isExtra(e))?[...part('Extras',list.filter(isExtra)),...part('Repeating, or paying off debt',list.filter(e=>!isExtra(e)))]:list.map(e=>bkRow(e,g))),
    h('div',{class:'hint'},'Tap an item to edit or delete it.'+(g.k==='spend'?' Only extras break your streak.':'')),...more);
}
function openBucket(mode){
  closeBucket();blurNow();editingExp=null;bkMode=mode;
  const t=mode==='extras'?'Extra spending':mode==='week'?'Extras for the week':GROUPS.find(g=>g.k===mode).n;
  bkOv=h('div',{class:'ov',style:'z-index:30',role:'dialog','aria-label':t,onclick:e=>{if(e.target===bkOv)closeBucket()}},
    h('div',{class:'sheet'},h('div',{class:'sh'},h('h2',{},t),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeBucket},'\u2715')),h('div',{class:'ex-body'})));
  document.body.append(bkOv);addEventListener('keydown',bkKey);drawBucket();
}
function renderStreak(){
  drawBucket();
  let box=$('streak');
  if(!box){const a=q1('#p-budget .tot');if(!a)return;box=h('div',{id:'streak',class:'card streak',onclick:e=>{if(!e.target.closest('button'))openBucket('extras')}});a.before(box)}
  const S=streakData(scope,ymd(new Date()));box.hidden=!S;if(!S)return;
  const n=x=>x+(x===1?' day':' days'),L=S.last;
  box.replaceChildren(h('span',{class:'st-ic','aria-hidden':'true'},'\ud83c\udf31'),
    h('div',{class:'st-t'},h('b',{},S.cur?n(S.cur)+' with no extra spending':'Fresh start tomorrow'),
      h('div',{class:'hint'},S.cur&&S.cur===S.best?'This is your best streak yet.':'Best streak: '+n(S.best)+'.',' Fixed costs don\u2019t break it.'),
      L?h('div',{class:'hint'},'Last extra: '+L.name+', '+dayLabel(L.date)+'. ',
        h('button',{type:'button',class:'link',onclick:()=>moveTo(L,'fixed')},'It was a fixed cost')):null,
      h('button',{type:'button',class:'link st-all',onclick:()=>openBucket('extras')},'See all extra spending')));
}
