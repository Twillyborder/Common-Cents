/* No-extra-spending streak: days in a row without an extra purchase.
   Bills, savings, investing, payoff payments and essentials never break it. Only everyday Spending that isn't essential does.
   Worked out from logged expenses. The one thing stored is e.need, when someone corrects the guess on an expense. */
const NEED_WORDS=/\b(grocer(y|ies)|supermarket|gas|gasoline|fuel|petrol|pharmacy|prescriptions?|medicines?|medication|medical|doctor|dentist|hospital|clinic|co-?pay|vet|rent|mortgage|insurance|utilit(y|ies)|electric(ity)?|(water|phone|power|internet) bill|child ?care|day ?care|diapers|baby formula|tuition|bus|train|transit|parking|tolls?|tax(es)?)\b/i;
const isNeed=e=>typeof e.need==='boolean'?e.need:NEED_WORDS.test((e.name||'')+' | '+(e.tag||''));
const isExtra=e=>e.group==='spend'&&!e.bill&&!e.pay&&!isNeed(e);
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
function setNeed(id,v){const e=state.expenses[id];if(!e)return;const n={...e,need:v};state.expenses[id]=n;persistExp(n);render()}
const markNeed=e=>{setNeed(e.id,true);toast(e.name+' marked essential',()=>setNeed(e.id,false))};
/* every extra purchase in the month on screen */
let exOv=null;
function closeExtras(){if(exOv){exOv.remove();exOv=null}removeEventListener('keydown',exKey)}
function exKey(e){if(e.key==='Escape')closeExtras()}
function drawExtras(){
  if(!exOv)return;
  const key=ym(view),today=ymd(new Date()),list=monthData(key,scope).list.filter(e=>isExtra(e)&&e.date<=today).sort((a,b)=>b.date.localeCompare(a.date)||(b.created||0)-(a.created||0));
  exOv.querySelector('.ex-body').replaceChildren(...(list.length?[
    h('div',{class:'ex-tot'},h('b',{},fmt(list.reduce((s,e)=>s+amt(e,scope),0))),h('span',{class:'rp-sub'},list.length+(list.length===1?' purchase':' purchases')+' in '+repName(key))),
    ...list.map(e=>h('div',{class:'ex'},h('div',{class:'bar4',style:'background:var(--spend)'}),
      h('div',{},h('div',{class:'n'},e.name),h('div',{class:'d'},dayLabel(e.date)+(solo()?'':' \u00b7 '+nm(e.who||'a'))+(e.tag?' \u00b7 #'+e.tag:''))),
      h('div',{class:'r'},h('div',{class:'a'},fmt(amt(e,scope))),h('button',{type:'button',class:'x','aria-label':'Mark '+e.name+' essential',onclick:()=>markNeed(e)},'Mark essential')))),
    h('div',{class:'hint'},'Marking something essential takes it off this list and out of your streak.')]
    :[h('div',{class:'empty'},'No extra spending in '+repName(key)+'.')]));
}
function openExtras(){
  closeExtras();blurNow();
  exOv=h('div',{class:'ov',style:'z-index:40',role:'dialog','aria-label':'Extra spending',onclick:e=>{if(e.target===exOv)closeExtras()}},
    h('div',{class:'sheet'},h('div',{class:'sh'},h('h2',{},'Extra spending'),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeExtras},'\u2715')),h('div',{class:'ex-body'})));
  document.body.append(exOv);addEventListener('keydown',exKey);drawExtras();
}
function renderStreak(){
  drawExtras();
  let box=$('streak');
  if(!box){const a=q1('#p-budget .tot');if(!a)return;box=h('div',{id:'streak',class:'card streak',onclick:e=>{if(!e.target.closest('button'))openExtras()}});a.before(box)}
  const S=streakData(scope,ymd(new Date()));box.hidden=!S;if(!S)return;
  const n=x=>x+(x===1?' day':' days'),L=S.last;
  box.replaceChildren(h('span',{class:'st-ic','aria-hidden':'true'},'\ud83c\udf31'),
    h('div',{class:'st-t'},h('b',{},S.cur?n(S.cur)+' with no extra spending':'Fresh start tomorrow'),
      h('div',{class:'hint'},S.cur&&S.cur===S.best?'This is your best streak yet.':'Best streak: '+n(S.best)+'.',' Bills and essentials don\u2019t break it.'),
      L?h('div',{class:'hint'},'Last extra: '+L.name+', '+dayLabel(L.date)+'. ',
        h('button',{type:'button',class:'link',onclick:()=>markNeed(L)},'It was essential')):null,
      h('button',{type:'button',class:'link st-all',onclick:openExtras},'See all extra spending')));
}
