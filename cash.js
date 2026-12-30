/* Cash log: tips, commission and cash jobs in, spending and deposits out, with a running balance.
   Every entry is its own record in the person's private budget, so people they share a budget with can't see it
   and two phones adding cash at the same time can never overwrite each other. */
const CASH={list:{},ready:false,key:'',unsub:null,more:0};
const CASHLS='cc-cash';
const CIN=[['tips','\ud83d\udcb5','Tips'],['commission','\ud83e\udd1d','Commission'],['job','\ud83d\udee0\ufe0f','Cash job'],['other','\u2795','Other']];
const COUT=[['spent','\ud83d\uded2','Spent'],['bank','\ud83c\udfe6','Bank deposit'],['tipout','\ud83d\udc65','Tip out'],['other','\u2796','Other']];
const CEARN=['tips','commission','job'];
const cashKind=e=>e.t==='adj'?['adj','\ud83e\uddee','Cash count']:(e.t==='in'?CIN:COUT).find(k=>k[0]===e.k)||['other','\ud83d\udcb5','Cash'];
const cashSign=e=>e.t==='out'?-e.cents:e.cents;                       // "adj" is a signed correction
const okCash=e=>!!e&&!!e.id&&['in','out','adj'].includes(e.t)&&Number.isFinite(e.cents)&&/^\d{4}-\d\d-\d\d$/.test(e.d||'');
const cashAll=()=>Object.values(CASH.list).filter(okCash);
const cashBalance=()=>cashAll().reduce((t,e)=>t+cashSign(e),0);
/* what was really earned: money in from work, less what was tipped out */
const cashEarn=(from,to)=>cashAll().filter(e=>e.d>=from&&e.d<=to).reduce((t,e)=>t+(e.t==='in'&&CEARN.includes(e.k)?e.cents:e.t==='out'&&e.k==='tipout'?-e.cents:0),0);
const cashDay=n=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()-n);return ymd(d)};
const cashMoney=s=>{const c=parseMoney(s);return c>=0?c:NaN};
const signed=c=>(c<0?'\u2212':'+')+fmt(Math.abs(c));

/* ---------- saving ---------- */
let cashBad=false;
function cashLocal(){try{const v=JSON.parse(localStorage.getItem(CASHLS)||'{}');return v&&typeof v==='object'?v:{}}catch(e){cashBad=true;return{}}}
function cashLocalSave(){
  if(DEMO)return true;
  try{if(cashBad){localStorage.setItem(CASHLS+'-old',localStorage.getItem(CASHLS));cashBad=false}localStorage.setItem(CASHLS,JSON.stringify(CASH.list));return true}
  catch(e){toast('This phone is out of space, so that could not be saved.');return false}
}
const cashFail=()=>toast('That cash entry could not be saved. Your earlier entries are safe.');
function putCash(e){
  if(CASH.key!=='device')Promise.resolve(backend.db(CASH.key).doc('cash/'+e.id).set(e)).catch(cashFail);
  else{CASH.list={...CASH.list,[e.id]:e};cashLocalSave()}
  renderCash();
}
function dropCash(e){
  if(CASH.key!=='device')Promise.resolve(backend.db(CASH.key).doc('cash/'+e.id).delete()).catch(cashFail);
  else{const l={...CASH.list};delete l[e.id];CASH.list=l;cashLocalSave()}
  renderCash();toast('Cash entry deleted',()=>putCash(e));
}
function loadCash(){
  const k=creditHome();                                               // the same private place credit scores use
  if(k!==CASH.key){if(CASH.unsub)CASH.unsub();Object.assign(CASH,{list:{},ready:false,key:k,unsub:null,more:0})}
  if(!k)return;
  if(k==='device'){if(!CASH.ready){CASH.list=DEMO&&window.CC_DEMO_CASH?window.CC_DEMO_CASH():cashLocal();CASH.ready=true}return}
  const want=page==='cash'||k===activeHid||!!cashCal;
  if(want&&!CASH.unsub)CASH.unsub=backend.db(k).collection('cash').onSnapshot(s=>{
    if(CASH.key!==k)return;
    const m={};s.docs.forEach(d=>{const v=d.data();if(v&&v.id)m[v.id]=v});CASH.list=m;CASH.ready=true;renderCash();
  });
  else if(!want&&CASH.unsub){CASH.unsub();CASH.unsub=null}
}

/* ---------- page ---------- */
/* one entry: tap to edit, x to delete */
function cashRow(e){
  const k=cashKind(e),s=cashSign(e);
  return h('div',{class:'cashrow'},h('button',{type:'button',class:'cashmain','aria-label':'Edit '+k[2]+' '+fmt(e.cents),onclick:()=>e.t==='adj'?toast('A cash count can\u2019t be edited. Delete it or count again.'):openCash(e.t,e)},h('span',{class:'cashic'},k[1]),h('span',{},h('b',{},k[2]),e.n?h('small',{},e.n):null),h('b',{class:'cashamt'+(s<0?'':' up')},signed(s))),
      h('button',{type:'button',class:'ib','aria-label':'Delete '+k[2]+' '+fmt(Math.abs(e.cents)),onclick:()=>dropCash(e)},'\u2715'));
}
function renderCash(){
  loadCash();drawCashCal();
  const box=$('p-cash');if(!box||page!=='cash')return;
  if(!CASH.ready){box.replaceChildren(h('div',{class:'card'},h('div',{class:'hint'},'Loading your cash log\u2026')));return}
  const L=cashAll().sort((a,b)=>a.d===b.d?(b.ts||0)-(a.ts||0):a.d<b.d?1:-1),bal=cashBalance(),today=cashDay(0);
  const wk=cashDay(new Date().getDay()),mo=today.slice(0,8)+'01';
  const days=new Set(L.filter(e=>e.t==='in'&&CEARN.includes(e.k)&&e.d>=cashDay(29)&&e.d<=today).map(e=>e.d));
  const top=h('div',{class:'card cashtop'},h('div',{class:'lbl'},'Cash on hand'),h('div',{class:'cashbal'+(bal<0?' down':''),id:'cash-bal'},(bal<0?'\u2212':'')+fmt(Math.abs(bal))),
    bal<0?h('div',{class:'hint',style:'margin:0 0 10px'},'More cash went out than was logged coming in. Count your cash to fix it.'):null,
    h('div',{class:'cashbtns'},h('button',{type:'button',class:'cashin',onclick:()=>openCash('in')},'+ Cash in'),h('button',{type:'button',class:'cashout',onclick:()=>openCash('out')},'\u2212 Cash out')),
    h('button',{type:'button',class:'link',onclick:countCash},'Count my cash'));
  const dev=CASH.key!=='device'?Object.values(cashLocal()).filter(okCash):[];
  const move=dev.length?h('div',{class:'notice'},dev.length+(dev.length===1?' cash entry is':' cash entries are')+' saved on this phone only. ',h('button',{type:'button',class:'link',onclick:()=>moveCash(dev)},'Add to my account')):null;
  if(!L.length){box.replaceChildren(...[move,top,h('div',{class:'card'},h('div',{class:'phero'},'Keep track of the cash you bring home'),h('div',{class:'gmute'},'Log tips, commission or cash jobs after each shift. Take it out when you spend it or put it in the bank.'),
    h('div',{class:'gmute',style:'margin-top:8px'},'Already have cash? Tap \u201cCount my cash\u201d to set your starting balance.')),h('div',{class:'hint',style:'text-align:center'},cashWho())].filter(Boolean));return}
  const stat=(n,v)=>h('div',{class:'stat'},h('span',{class:'lbl'},n),h('b',{class:v<0?'down':''},(v<0?'\u2212':'')+fmt(Math.abs(v))));
  const seven=[6,5,4,3,2,1,0].map(n=>{const d=cashDay(n);return{d,v:cashEarn(d,d)}}),mx=Math.max(1,...seven.map(x=>x.v));
  const m30=cashEarn(cashDay(29),today);
  const earn=h('div',{class:'card'},h('div',{class:'lh',style:'margin:0 0 8px'},h('span',{class:'lbl'},'Cash earned'),h('button',{type:'button',class:'link cc-open',onclick:()=>openCashCal()},'\ud83d\udcc5 View calendar')),
    h('div',{class:'stats'},stat('Today',cashEarn(today,today)),stat('This week',cashEarn(wk,today)),stat('This month',cashEarn(mo,today))),
    h('div',{class:'cashbars',role:'img','aria-label':'Last 7 days: '+seven.map(x=>dayLabel(x.d)+' '+fmt(x.v)).join(', ')},seven.map(x=>h('div',{},h('small',{},x.v>0?'$'+Math.round(x.v/100):''),h('i',{style:'height:'+(x.v>0?Math.max(4,Math.round(x.v/mx*70)):2)+'px',class:x.v>0?'':'zero'}),h('span',{},new Date(x.d+'T12:00').toLocaleDateString('en-US',{weekday:'narrow'}))))),
    h('div',{class:'hint'},(days.size?'You average '+fmt(Math.round(m30/days.size))+' per day worked over the last 30 days. ':'')+'Tip outs are subtracted.'));
  const show=L.slice(0,25+CASH.more);let last='';
  const rows=show.flatMap(e=>{const hd=e.d!==last?h('div',{class:'lbl cashday'},e.d===today?'Today':dayLabel(e.d)):null;last=e.d;return[hd,cashRow(e)]}).filter(Boolean);
  const log=h('div',{class:'card'},h('div',{class:'lbl'},'Cash log'),rows,
    L.length>show.length?h('button',{type:'button',class:'txtb',style:'width:100%;margin-top:10px;height:44px',onclick:()=>{CASH.more+=50;renderCash()}},'Show older ('+(L.length-show.length)+' more)'):null,
    h('button',{type:'button',class:'link',style:'margin-top:12px',onclick:exportCash},'Download cash log (CSV)'));
  box.replaceChildren(...[move,top,earn,log,h('div',{class:'hint',style:'text-align:center'},cashWho())].filter(Boolean));
}
const cashWho=()=>CASH.key==='device'?'Your cash log is saved on this device only.':'Only you can see your cash log, even if you share a budget.';
function moveCash(dev){
  // each entry keeps its id, so doing this twice can't add anything twice; the phone's copy is kept under another name
  dev.forEach(e=>{if(!CASH.list[e.id])Promise.resolve(backend.db(CASH.key).doc('cash/'+e.id).set(e)).catch(cashFail)});
  try{localStorage.setItem(CASHLS+'-moved',localStorage.getItem(CASHLS));localStorage.removeItem(CASHLS)}catch(e){}
  renderCash();toast('Added to your account');
}
function exportCash(){
  const rows=[['Date','Type','Category','Amount','Note']];
  cashAll().sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:(a.ts||0)-(b.ts||0)).forEach(e=>rows.push([e.d,e.t==='in'?'Cash in':e.t==='out'?'Cash out':'Cash count',cashKind(e)[2],(cashSign(e)/100).toFixed(2),e.n||'']));
  download('sown-cash.csv',rows.map(r=>r.map(csvCell).join(',')).join('\n'),'text/csv');
}

/* ---------- add, edit, count ---------- */
function cashSheet(title,kids,onsave,btn){
  blurNow();
  const close=()=>{ov.remove();removeEventListener('keydown',key)};
  const key=e=>{if(e.key==='Escape')close()};
  let done=false;
  const ov=h('div',{class:'ov',style:'z-index:40',role:'dialog','aria-label':title,onclick:e=>{if(e.target===ov)close()}},
    h('form',{class:'sheet asform cashform',autocomplete:'off',onsubmit:e=>{e.preventDefault();if(done)return;if(onsave()){done=true;close()}}},
      h('div',{class:'sh'},h('h2',{},title),h('button',{type:'button',class:'ib','aria-label':'Close',onclick:close},'\u2715')),...kids,h('button',{class:'addbtn',type:'submit',style:'width:100%'},btn)));
  addEventListener('keydown',key);document.body.append(ov);
  const f=ov.querySelector('input');setTimeout(()=>f&&f.focus(),50);
}
function openCash(t,old,on){
  const kinds=t==='in'?CIN:COUT,today=cashDay(0);let k=old?cashKind(old)[0]:kinds[0][0];
  const amt=h('input',{id:'cash-amt',class:'cashbig',inputmode:'decimal',placeholder:'$0.00','aria-label':'Amount',value:old?(old.cents/100).toFixed(2):''});
  const d=h('input',{id:'cash-date',type:'date',value:old?old.d:on||today,max:today}),n=h('input',{id:'cash-note',maxlength:'60',placeholder:t==='in'?'Friday night shift':'What was it for?',value:old&&old.n||''});
  const err=h('div',{class:'err',role:'alert'});
  const canBudget=t==='out'&&!old&&!stillLoading();
  const also=h('input',{type:'checkbox',id:'cash-also'}),grp=h('select',{id:'cash-grp','aria-label':'Budget category'},GROUPS.map(g=>h('option',{value:g.k},g.n)));grp.value='spend';
  const bud=canBudget?h('div',{},h('label',{class:'pswitch'},also,h('span',{},h('b',{},'Also add to my budget'),h('small',{},'Counts it as an expense this month.'))),grp):null;
  const chips=h('div',{class:'cashchips',role:'radiogroup','aria-label':'Category'});
  const draw=()=>{chips.replaceChildren(...kinds.map(x=>h('button',{type:'button',role:'radio','aria-checked':String(x[0]===k),class:x[0]===k?'on':'',onclick:()=>{k=x[0];draw()}},h('span',{},x[1]),x[2])));if(bud){bud.hidden=k!=='spent';grp.hidden=!also.checked}};
  also.onchange=draw;draw();
  cashSheet((old?'Edit cash ':'Cash ')+t,[amt,chips,h('label',{for:'cash-date'},'Date'),d,h('label',{for:'cash-note'},'Note (optional)'),n,bud,old&&old.exp?h('div',{class:'hint'},'The matching expense in your budget won\u2019t change.'):null,err].filter(Boolean),()=>{
    const c=cashMoney(amt.value);
    if(!(c>0)||c>1e8){err.textContent='Enter an amount like 85 or 85.50.';amt.focus();return false}
    if(!d.value||d.value>today){err.textContent='Choose today or an earlier date.';return false}
    const note=n.value.trim(),e={...(old||{}),id:old?old.id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),t,k,cents:c,d:d.value,ts:old?old.ts:Date.now()};
    if(note)e.n=note;else delete e.n;
    if(bud&&k==='spent'&&also.checked){const x={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:note||'Cash spending',cents:c,group:grp.value,who:myPerson().id,date:d.value,created:Date.now(),tag:'Cash'};e.exp=x.id;setGroup(x,x.group);addExpense(x)}
    putCash(e);toast(old?'Cash entry updated':(t==='in'?'Added ':'Took out ')+fmt(c)+(e.exp&&!old?' and logged the expense':''));return true;
  },old?'Save changes':t==='in'?'Add cash':'Take out cash');
}
function countCash(){
  const amt=h('input',{id:'cash-count',class:'cashbig',inputmode:'decimal',placeholder:'$0.00','aria-label':'Cash you have right now'}),err=h('div',{class:'err',role:'alert'});
  cashSheet('Count my cash',[h('div',{class:'gmute',style:'margin-bottom:8px'},'How much cash do you have right now? Your balance will match it, and your log stays as it is.'),amt,err],()=>{
    const c=cashMoney(amt.value);if(isNaN(c)||c>1e8){err.textContent='Enter an amount like 240 or 240.50.';amt.focus();return false}
    const diff=c-cashBalance();if(!diff){toast('Your balance already matches');return true}
    const first=!cashAll().length;
    putCash({id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),t:'adj',k:'adj',cents:diff,d:cashDay(0),ts:Date.now(),n:first?'Starting balance':'Counted '+fmt(c)});
    toast('Balance set to '+fmt(c));return true;
  },'Set balance');
}
/* ---------- calendar: what was earned each day ----------
   Reads only CASH, the person's own private log, so in a shared budget nobody sees anyone else's.
   Counts the same things as "Cash earned": tips, commission and cash jobs, less tip outs. */
let cashCal=null;                                                      // {ov,box,y,m,day,key} while it is open
const CCOL={tips:'var(--ok)',commission:'var(--fixed)',job:'var(--save)'};
const cashNeg=c=>(c<0?'\u2212':'')+fmt(Math.abs(c));
const cashTiny=c=>{const a=Math.abs(c)/100;return(c<0?'\u2212':'')+'$'+(a>=9999.5?(a/1000).toFixed(a>=99950?0:1)+'k':Math.round(a).toLocaleString('en-US'))};
const cashWorks=e=>e.t==='in'&&CEARN.includes(e.k),cashCounts=e=>cashWorks(e)||(e.t==='out'&&e.k==='tipout');
function openCashCal(){
  if(cashCal)return;blurNow();
  const now=new Date(),box=h('div',{});
  const key=e=>{if(e.key==='Escape'&&cashCal&&![...document.querySelectorAll('.ov:not([hidden])')].some(o=>o!==ov&&ov.compareDocumentPosition(o)&4))closeCashCal()};
  const x=h('button',{type:'button',class:'ib','aria-label':'Close',onclick:closeCashCal},'\u2715');
  const ov=h('div',{class:'ov',style:'z-index:40',role:'dialog','aria-modal':'true','aria-label':'Tips and commission calendar',onclick:e=>{if(e.target===ov)closeCashCal()}},
    h('div',{class:'sheet cashcal'},h('div',{class:'sh'},h('h2',{},'Tips and commission'),x),box));
  cashCal={ov,box,key,y:now.getFullYear(),m:now.getMonth(),day:'',home:null};
  addEventListener('keydown',key);document.body.append(ov);x.focus({preventScroll:true});
  loadCash();drawCashCal();
}
function closeCashCal(){if(!cashCal)return;removeEventListener('keydown',cashCal.key);cashCal.ov.remove();cashCal=null;loadCash()}
function drawCashCal(){
  const C=cashCal;if(!C)return;
  if(C.home===null&&CASH.key)C.home=CASH.key;
  if(C.home!==null&&C.home!==CASH.key){closeCashCal();return}          // signed out or switched accounts
  if(!CASH.ready){C.box.replaceChildren(h('div',{class:'hint'},'Loading your cash log\u2026'));return}
  const today=cashDay(0),nowM=today.slice(0,7),key=C.y+'-'+pad(C.m+1),all=cashAll(),L=all.filter(e=>e.d.startsWith(key)&&cashCounts(e));
  const by={},kinds={tips:0,commission:0,job:0};let outs=0;
  L.forEach(e=>{const d=by[e.d]=by[e.d]||{v:0,k:new Set()};d.v+=cashSign(e);if(cashWorks(e)){d.k.add(e.k);kinds[e.k]+=e.cents}else outs+=e.cents});
  const total=L.reduce((t,e)=>t+cashSign(e),0),worked=Object.keys(by).filter(d=>by[d].k.size),best=worked.reduce((b,d)=>!b||by[d].v>by[b].v?d:b,'');
  const focus=C.box.contains(document.activeElement)?document.activeElement.dataset.f:'';
  const to=(y,m)=>{const d=new Date(y,m,1);if(ym(d)>nowM)return;C.y=d.getFullYear();C.m=d.getMonth();C.day='';drawCashCal()};
  const arrow=(f,label,txt,step,off)=>h('button',{type:'button',class:'ib','data-f':f,'aria-label':label,...(off?{disabled:''}:{}),onclick:()=>to(C.y,C.m+step)},txt);
  const stat=(n,v,neg)=>h('div',{class:'stat'},h('span',{class:'lbl'},n),h('b',{class:neg?'down':''},v));
  const cells=[];
  for(let i=new Date(C.y,C.m,1).getDay();i>0;i--)cells.push(h('div',{class:'day blank'}));
  for(let n=1,end=new Date(C.y,C.m+1,0).getDate();n<=end;n++){
    const ds=key+'-'+pad(n),d=by[ds],off=ds>today;
    cells.push(h('button',{type:'button','data-f':ds,class:'day'+(d&&d.v>0?' made':'')+(ds===today?' today':'')+(ds===C.day?' sel':''),'aria-pressed':String(ds===C.day),
      'aria-label':dayLabel(ds)+(d?', '+cashNeg(d.v):''),...(off?{disabled:''}:{}),onclick:()=>{C.day=C.day===ds?'':ds;drawCashCal();const p=C.box.querySelector('.ccday');if(C.day&&p)p.scrollIntoView({block:'nearest'})}},
      h('span',{},n),h('span',{class:'amt'+(d&&d.v<0?' neg':'')},d?cashTiny(d.v):'\u00a0'),
      h('span',{class:'dots'},d?CEARN.filter(k=>d.k.has(k)).map(k=>h('i',{style:'background:'+CCOL[k]})):null)));
  }
  let day=h('div',{class:'hint',style:'text-align:center'},L.length?'Tap a day to see what you logged.':'Nothing logged this month. Tap a day to add what you earned.');
  if(C.day){
    const D=all.filter(e=>e.d===C.day&&cashCounts(e)).sort((a,b)=>(b.ts||0)-(a.ts||0));
    day=h('div',{class:'ccday'},h('div',{class:'dh',style:'margin:0 0 2px'},h('span',{},C.day===today?'Today':dayLabel(C.day)),h('b',{},cashNeg(by[C.day]?by[C.day].v:0))),
      D.length?D.map(cashRow):h('div',{class:'hint'},'Nothing logged on this day.'),
      h('button',{type:'button',class:'txtb','data-f':'add',style:'width:100%;height:44px;margin-top:10px',onclick:()=>openCash('in',null,C.day)},'+ Add for this day'));
  }
  const year={};all.forEach(e=>{if(e.d.startsWith(C.y+'-')&&cashCounts(e))year[e.d.slice(0,7)]=(year[e.d.slice(0,7)]||0)+cashSign(e)});
  const parts=CIN.filter(k=>kinds[k[0]]).map(k=>h('span',{},h('i',{style:'background:'+CCOL[k[0]]}),k[2]+' ',h('b',{},fmt(kinds[k[0]]))));
  if(outs)parts.push(h('span',{},'Tip outs ',h('b',{},'\u2212'+fmt(outs))));
  C.box.replaceChildren(
    h('div',{class:'ccnav'},arrow('prev','Previous month','\u2039',-1),h('b',{'aria-live':'polite'},MONTHS[C.m]+' '+C.y),arrow('next','Next month','\u203a',1,key>=nowM)),
    h('div',{class:'stats'},stat('Earned',cashNeg(total),total<0),stat('Daily avg',worked.length?cashNeg(Math.round(total/worked.length)):'\u2013',worked.length&&total<0),stat('Worked',worked.length+(worked.length===1?' day':' days'))),
    ...(parts.length?[h('div',{class:'ccparts'},parts)]:[]),
    h('div',{class:'dow'},['S','M','T','W','T','F','S'].map(d=>h('div',{},d))),h('div',{class:'days'},cells),day,
    ...(best&&!C.day?[h('div',{class:'hint',style:'text-align:center'},'Best day: '+dayLabel(best)+', '+fmt(by[best].v))]:[]),
    h('div',{class:'lbl',style:'margin:18px 0 8px'},C.y+': '+cashNeg(Object.values(year).reduce((a,b)=>a+b,0))),
    h('div',{class:'year',style:'margin-top:0'},MONTHS.map((n,i)=>{const k=C.y+'-'+pad(i+1);return h('button',{type:'button','data-f':'m'+i,class:'ym'+(i===C.m?' cur':''),'aria-label':n+(year[k]?', '+cashNeg(year[k]):''),...(k>nowM?{disabled:''}:{}),onclick:()=>to(C.y,i)},h('span',{},n.slice(0,3)),h('small',{},year[k]?cashTiny(year[k]):'\u2013'))})),
    h('div',{class:'hint',style:'text-align:center;margin-top:12px'},'Tips, commission and cash jobs, less tip outs. The average is per day worked. ',cashWho()));
  if(focus){const f=C.box.querySelector('[data-f="'+focus+'"]');if(f)f.focus({preventScroll:true})}
}
$('t-cash').onclick=()=>go('cash');
showPage(location.hash.slice(1));renderCash();
