const GROUPS=[
  {k:'fixed',n:'Fixed costs',f:'pFixed',c:'var(--fixed)'},
  {k:'spend',n:'Spending',f:'pSpend',c:'var(--spend)'},
  {k:'save',n:'Savings',f:'pSave',c:'var(--save)'},
  {k:'invest',n:'Investing',f:'pInvest',c:'var(--inv)'}
];
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const fmt=c=>(c/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const short=c=>'$'+(c/100).toFixed(c%100?2:0);
function h(tag,props,...kids){
  const e=document.createElement(tag);
  for(const k in props||{}){const v=props[k];
    if(k==='class')e.className=v;
    else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);
    else if(k==='style')e.style.cssText=v;
    else e.setAttribute(k,v);}
  kids.flat().forEach(c=>{if(c!=null)e.append(c&&c.nodeType?c:document.createTextNode(String(c)))});
  return e;
}
/* Read a typed number, or NaN when it can't be read with certainty. Never guess: a wrong amount is worse than asking again.
   12.50, 1,234.56, 12,50, 1.234,56, $20, 20 dollars and 3,200 a month are clear. 45+12, 3.200 and 1600 twice a month are not. */
function parseNum(v,dec){
  let t=String(v??'').trim().toLowerCase().replace(/\u2212/g,'-').replace(/\s+/g,' ');
  t=t.replace(/ ?(\/ ?|per |a |each |every )(mo|month)\.?$| monthly$/,'').replace(/ ?(\$|usd|dollars?|bucks?)$/,'');
  const neg=/^(\$ ?)?-/.test(t);t=t.replace(/^-? ?(us)?\$? ?-? ?/,'');
  if(/^[1-9]\d{0,2}( \d{3})+([.,]\d{1,2})?$/.test(t))t=t.replace(/ /g,'');
  if(/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t))t=t.replace(/,/g,'');
  else if(/^\d+,\d{1,2}$/.test(t))t=t.replace(',','.');
  else if(/^[1-9]\d{0,2}(\.\d{3})+,\d{1,2}$/.test(t))t=t.replace(/\./g,'').replace(',','.');
  if(!/^(\d+\.?\d*|\.\d+)$/.test(t)||(t.split('.')[1]||'').length>dec)return NaN;
  return neg?-parseFloat(t):parseFloat(t);
}
function parseMoney(s){return Math.round(parseNum(s,2)*100)}
/* something was typed, but it isn't a clear amount */
const unclear=s=>String(s??'').trim()!==''&&isNaN(parseMoney(s));
const UNCLEAR='Type just the amount, like 12.50 or 1,200.';

const DEF={pFixed:50,pSpend:30,pSave:10,pInvest:10,links:{}};
function normCfg(d){
  const c={...DEF,...(d||{})};
  if(d&&d.pInvest===undefined&&d.pSave!==undefined){c.pSave=Math.round(d.pSave/2);c.pInvest=d.pSave-c.pSave}
  if(!Array.isArray(c.people)||!c.people.length){
    c.people=[{id:'a',name:(d&&d.nameA)||'Me',income:(d&&d.incomeA)||0}];   // just you, until you add someone
    if(d&&(d.nameB||d.incomeB))c.people.push({id:'b',name:d.nameB||'Partner',income:d.incomeB||0});
  }
  return c;
}
/* one person left: nothing is "together" any more */
const alone=(d,id)=>{if(d.who==='shared'){d.who=id;delete d.split;delete d.pcts}return d};
/* older versions started everyone with a "Partner". If nobody named it, gave it income or logged anything for it, it was never a person. */
function dropGhost(cfg,docs){
  const P=cfg.people,g=P.find(p=>p.id==='b'&&p.name==='Partner'&&!(p.income>0)),all=[...docs,...(cfg.bills||[])];
  if(!g||P.length!==2||Object.values(cfg.links||{}).includes('b')||all.some(d=>d.who==='b'))return;
  cfg.people=P.filter(p=>p!==g);all.forEach(d=>alone(d,cfg.people[0].id));
}
let state={cfg:normCfg({}),expenses:{},goals:{},payoffs:{}};
let editingExp=null,editingGoal=null,editingPay=null;
const typingIn=el=>{const a=document.activeElement;return !!a&&el.contains(a)&&/INPUT|SELECT|TEXTAREA/.test(a.tagName)};
/* phones scroll #pages, computers scroll the window (see styles.css) */
const toTop=()=>{window.scrollTo(0,0);const p=$('pages');if(p)p.scrollTop=0};
/* On phones only #pages scrolls, so a swipe that starts outside it has nothing of its own to move: on the menu bar, on +, or beside
   the page, where an iPhone Duo keeps its clock and camera (and other iPhones leave a margin when turned sideways).
   This passes the swipe on, with the same glide after letting go. A tap still works as a tap. */
const swipeBox=()=>{   // what is on top right now: the sign-in screen, a pop-up, or the page
  const top=[...document.querySelectorAll('.gate:not([hidden]),.ov:not([hidden]),.story,.rp-cele,.co')];
  const o=top.find(x=>x.classList.contains('gate'))||top.pop();return !o?$('pages'):o.classList.contains('co')?o.querySelector('.co-body'):o.classList.contains('ov')?o.firstElementChild:o};
let swipeHalt=()=>{};
function swipePages(el,mine){
  let p=null,y=null,at=0,on=false,pos=0,v=0,raf=0;
  const halt=()=>{cancelAnimationFrame(raf);raf=0},put=n=>{pos=Math.max(0,Math.min(p.scrollHeight-p.clientHeight,n));p.scrollTop=pos;return pos===n};
  const glide=was=>{raf=requestAnimationFrame(now=>{const d=Math.min(40,Math.max(0,now-was));v*=Math.pow(.998,d);if(put(pos+v*d)&&Math.abs(v)>.03)glide(now);else raf=0})};
  el.addEventListener('touchstart',e=>{
    swipeHalt();y=null;on=false;if(mine&&!mine(e)||e.touches.length!==1)return;
    p=swipeBox();if(!p)return;swipeHalt=halt;v=0;y=e.touches[0].clientY;at=e.timeStamp;pos=p.scrollTop},{passive:true});
  el.addEventListener('touchmove',e=>{
    if(y===null)return;const ny=e.touches[0].clientY,d=y-ny;
    if(!on){if(Math.abs(d)<8)return;on=true;y=ny;at=e.timeStamp;return}
    const dt=Math.max(1,e.timeStamp-at);v=v*.3+d/dt*.7;y=ny;at=e.timeStamp;put(pos+d);
  },{passive:true});
  el.addEventListener('touchend',e=>{if(on&&e.timeStamp-at<80&&Math.abs(v)>.1)glide(performance.now());y=null;on=false});
  el.addEventListener('touchcancel',()=>{y=null;on=false});
}
/* one listener for all of them. Any other touch only stops a glide */
swipePages(document,e=>{const t=e.target;return t===document.documentElement||t===document.body||!!t.closest&&!!t.closest('.nav,.fab')});
const blurNow=()=>{try{document.activeElement&&document.activeElement.blur()}catch(e){}};
function askConfirm(title,detail,onContinue){
  blurNow();
  const close=()=>{ov.remove();removeEventListener('keydown',key)};
  const key=e=>{if(e.key==='Escape')close()};
  const ov=h('div',{class:'ov',style:'z-index:40;align-items:center;padding:20px',role:'alertdialog','aria-label':title,onclick:e=>{if(e.target===ov)close()}},
    h('div',{style:'background:var(--pop);border:1px solid var(--line);border-radius:18px;padding:18px;max-width:360px;width:100%'},
      h('div',{style:'font-size:18px;font-weight:700;margin-bottom:6px'},title),
      h('div',{style:'color:var(--mute);font-size:14px;margin-bottom:16px;overflow-wrap:anywhere'},detail),
      h('div',{class:'btns'},
        h('button',{type:'button',class:'txtb',style:'flex:1;height:44px',onclick:close},'Cancel'),
        h('button',{type:'button',class:'addbtn',style:'flex:1;background:var(--danger);color:#fff;padding:0;height:44px',onclick:()=>{close();onContinue()}},'Continue'))));
  addEventListener('keydown',key);
  document.body.append(ov);
}
let view=new Date();view.setDate(1);
let realKey=null;
let wasSolo=false,scopeTouched=false,selDay=null,scope='all',page='budget',kind='all';
let me='a';
try{me=localStorage.getItem('b5030-me')||'a'}catch(e){}
let dbm=null;
const LS='budget-5030-20-v3',DEMO=!!window.CC_DEMO; // DEMO = sample data only, nothing saved
const people=()=>state.cfg.people;
const solo=()=>people().length===1;
const person=id=>people().find(p=>p.id===id);
const pIdx=id=>Math.max(0,people().findIndex(p=>p.id===id));
const nm=w=>w==='shared'?'Together':(person(w)&&person(w).name)||'Removed';
const ini=w=>nm(w).trim().charAt(0).toUpperCase()||'?';
const pct=g=>state.cfg[g.f];

/* ---------- storage ---------- */
function localLoad(){if(DEMO){state=window.CC_DEMO_STATE(normCfg);return}try{const s=JSON.parse(localStorage.getItem(LS));if(s&&s.expenses)state={cfg:normCfg(s.cfg),expenses:s.expenses,goals:s.goals||{},payoffs:s.payoffs||{}}}catch(e){}}
function ghostless(){dropGhost(state.cfg,[state.expenses,state.goals,state.payoffs].flatMap(m=>Object.values(m)))}
function localSave(){if(DEMO)return;try{localStorage.setItem(LS,JSON.stringify(state))}catch(e){}}
function fail(){if(typeof toast==='function')toast('That change could not be saved. Your earlier data is safe.');$('status').textContent='That change could not be saved. Your earlier data is safe.'}
function persistCfg(fields){
  if(!dbm){localSave();return}
  const d=dbm.doc('budgetcfg/main'),patch={};
  fields.forEach(f=>patch[f]=state.cfg[f]);
  Promise.resolve().then(()=>d.update(patch)).catch(fail);
}
function persistExp(e){if(dbm)Promise.resolve(dbm.doc('expenses/'+e.id).set(e)).catch(fail);else localSave()}
function removeExp(id){if(dbm)Promise.resolve(dbm.doc('expenses/'+id).delete()).catch(fail);else localSave()}
function persistGoal(g){if(dbm)Promise.resolve(dbm.doc('goals/'+g.id).set(g)).catch(fail);else localSave()}
function persistPay(p){if(dbm)Promise.resolve(dbm.doc('payoffs/'+p.id).set(p)).catch(fail);else localSave()}
function removePay(id){if(dbm)Promise.resolve(dbm.doc('payoffs/'+id).delete()).catch(fail);else localSave()}
function removeGoal(id){if(dbm)Promise.resolve(dbm.doc('goals/'+id).delete()).catch(fail);else localSave()}

/* ---------- actions ---------- */
/* A signed-in budget must finish loading before anything may change its settings,
   or the blank starting settings would overwrite the saved ones. */
let cfgReady=false;
const stillLoading=()=>!!dbm&&!cfgReady;
const loadingNote=()=>{$('status').textContent='Still loading your budget. Try again in a moment.'};
function setCfg(obj){if(stillLoading()){loadingNote();return}Object.assign(state.cfg,obj);persistCfg(Object.keys(obj));render()}
function addExpense(e){state.expenses[e.id]=e;persistExp(e);render()}
function moveExpense(id,group){blurNow();const e=state.expenses[id];if(!e)return;const n=setGroup({...e},group);state.expenses[id]=n;persistExp(n);render()}
function deleteExpense(id){delete state.expenses[id];removeExp(id);if(String(id).startsWith('r-'))state.cfg.billSkip=[...(state.cfg.billSkip||[]),id],persistCfg(['billSkip']);render()}

/* ---------- calculations ---------- */
const ym=d=>d.getFullYear()+'-'+pad(d.getMonth()+1);
function income(sc){const P=people();return sc==='all'?P.reduce((t,p)=>t+(p.income||0),0):((person(sc)||{}).income||0)}
function budgetOf(g,sc){return Math.round(income(sc)*pct(g)/100)}
const splitIds=e=>Array.isArray(e.split)&&e.split.length?e.split:people().map(p=>p.id);
/* cents of this expense that count toward scope sc (shared expenses use the split they were logged with) */
/* what counts: your part of something once shared with a person who is no longer here, or the whole price */
const part=e=>Number.isFinite(e.mine)?e.mine:e.cents;
function amt(e,sc){
  if(sc==='all'||(solo()&&person(sc)))return part(e);   // a budget with one person always shows everything in it
  if(e.who!=='shared')return(e.who||'a')===sc?part(e):0;
  let ids=splitIds(e).filter(person);if(!ids.length)ids=people().map(p=>p.id);
  const i=ids.indexOf(sc);
  if(i<0)return 0;
  if(e.pcts){const x=sharePart(e,ids,sc);if(x!==null)return x}
  const n=ids.length,base=Math.floor(e.cents/n),rem=e.cents-base*n;
  return base+(i<rem?1:0);
}
function inScope(e,sc){return amt(e,sc)>0}
const inKind=e=>true;
function splitTot(key,sc){
  const pers={fixed:0,spend:0,save:0,invest:0},sh={fixed:0,spend:0,save:0,invest:0};
  Object.values(state.expenses).forEach(e=>{
    if(!e.date||!e.date.startsWith(key)||!inScope(e,sc)||pers[grp(e)]==null)return;
    (e.who==='shared'?sh:pers)[grp(e)]+=amt(e,sc);
  });
  return{pers,sh};
}
function monthData(key,sc){
  const list=Object.values(state.expenses).filter(e=>e.date&&e.date.startsWith(key)&&inScope(e,sc));
  const tot={fixed:0,spend:0,save:0,invest:0};
  list.forEach(e=>{const k=grp(e);if(tot[k]!=null)tot[k]+=amt(e,sc)});
  return{list,tot};
}
/* only fixed costs and spending can go over budget. Saving or investing more than planned is a win. */
const isOver=(g,a,b)=>a>b&&g.k!=='save'&&g.k!=='invest';
const extraText=(g,c)=>fmt(c)+(g.k==='save'?' extra saved \u{1F389}':' extra invested \u{1F389}');
function monthStatus(key,sc){
  const {list,tot}=monthData(key,sc);
  if(income(sc)<=0||!list.length)return'none';
  return GROUPS.some(g=>isOver(g,tot[g.k],budgetOf(g,sc)))?'over':'met';
}
/* first day each group went over its budget, in date order */
function crossings(key,sc){
  const days={},flag={};
  if(income(sc)<=0)return{days,flag};
  const list=monthData(key,sc).list.slice().sort((a,b)=>a.date.localeCompare(b.date)||(a.created||0)-(b.created||0));
  const run={fixed:0,spend:0,save:0,invest:0};
  for(const e of list){
    const g=GROUPS.find(x=>x.k===grp(e));if(!g)continue;
    run[g.k]+=amt(e,sc);
    if(isOver(g,run[g.k],budgetOf(g,sc))&&!flag[g.k]){flag[g.k]=e.date;(days[e.date]=days[e.date]||[]).push(g.n)}
  }
  return{days,flag};
}
const dollar=()=>h('span',{class:'dollar',title:'Budget met'},'$');
const minus=()=>h('span',{class:'minus',title:'Over budget'},'-$');
const badge=st=>st==='met'?dollar():st==='over'?minus():null;
const chip=w=>w==='shared'?h('span',{class:'tag'},'Together'):h('span',{class:'who p'+(pIdx(w)%4),title:nm(w)},ini(w));
const dayLabel=ds=>{const [y,m,d]=ds.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})};

/* ---------- render ---------- */
function renderMain(){
  if(solo())scope=people()[0].id;
  else{
    if(wasSolo||(scope!=='all'&&!person(scope)))scopeTouched=false;
    if(!scopeTouched||(scope!=='all'&&!person(scope)))scope=tabOrder()[0];
  }
  wasSolo=solo();
  const key=ym(view);
  const {list,tot}=monthData(key,scope);
  const st=monthStatus(key,scope);

  $('mlabel').textContent=MONTHS[view.getMonth()]+' '+view.getFullYear();
  $('mbadge').replaceChildren(badge(st)||'');
  renderWhoSelects();renderSeg();buildPeopleUI();
  renderCalPeople();

  renderScopeNote(key);renderAlert(key);
  renderGroups(key,tot);
  renderCalendar(key);
  renderYear();
  if(!(editingExp&&typingIn($('list'))))renderList(list);
  renderGoals();
  renderPayoffs();fillPay();
  renderPreview();
  renderForecast();
}

/* never let hidden look like lost: say what a person's tab leaves out, and where last month went */
function renderScopeNote(key){
  let box=$('scopenote');if(!box){box=h('div',{id:'scopenote',class:'notice',role:'status'});$('seg').after(box)}
  box.hidden=true;if(page!=='budget'&&page!=='calendar')return;
  const all=monthData(key,'all').list,mine=monthData(key,scope).list,n=all.length-mine.length;
  const show=(...k)=>{box.replaceChildren(...k);box.hidden=false};
  const to=activeHid&&activeHid===homeOf()&&state.cfg.sharedTo;
  if(to&&houseList.some(x=>x.id===to.id)){show('This is your own private budget. Changes made in \u201c'+houseNamed(to.id)+'\u201d don\u2019t show here. ',h('button',{type:'button',class:'link',onclick:()=>switchTo(to.id)},'Open '+houseNamed(to.id)));return}
  const own=[...new Set(all.filter(e=>!mine.includes(e)).map(e=>e.who==='shared'?'Together':(person(e.who)||{}).name||''))],under=own.length===1&&own[0]?own[0]:'other tabs';
  if(n>0)show('Showing '+nm(scope)+' only. '+n+(n===1?' other expense is':' other expenses are')+' saved under '+under+'. ',
    h('button',{type:'button',class:'link',onclick:()=>{scope='all';scopeTouched=true;selDay=null;render()}},'Show everyone'));
  else if(!all.length&&key===ym(new Date())){
    const d=new Date(view.getFullYear(),view.getMonth()-1,1),pn=monthData(ym(d),'all').list.length;
    if(pn)show('New month, fresh budget. Your '+pn+' '+MONTHS[d.getMonth()]+(pn===1?' expense is':' expenses are')+' saved. ',h('button',{type:'button',class:'link',onclick:()=>{view=d;selDay=null;render()}},'View '+MONTHS[d.getMonth()]));
  }
}

function renderAlert(key){
  const box=$('alert');
  if(income(scope)<=0){
    box.className='notice';box.hidden=false;
    box.replaceChildren('Set your monthly income to see budgets. ',h('button',{type:'button',class:'link',onclick:openIncome},'Set income'));return;
  }
  const {tot}=monthData(key,scope),{flag}=crossings(key,scope);
  const overs=GROUPS.filter(g=>isOver(g,tot[g.k],budgetOf(g,scope)));
  if(!overs.length){box.hidden=true;box.replaceChildren();return}
  box.className='alert';box.hidden=false;
  box.replaceChildren(...overs.map(g=>h('div',{},minus(),
    h('span',{},h('b',{},g.n),' is '+fmt(tot[g.k]-budgetOf(g,scope))+' over budget'+(flag[g.k]?' (went over on '+dayLabel(flag[g.k])+')':'')))));
}

function renderGroups(key,tot){
  const totA=GROUPS.reduce((s,g)=>s+tot[g.k],0);
  const totB=GROUPS.reduce((s,g)=>s+budgetOf(g,scope),0);
  $('totline').replaceChildren(
    h('b',{class:totA>totB&&GROUPS.some(g=>isOver(g,tot[g.k],budgetOf(g,scope)))?'over':'ok'},fmt(totA)),
    h('span',{style:'color:var(--mute)'},' / '),h('b',{},fmt(totB)));
  const each=scope==='all'?people().map(p=>({p,tot:monthData(key,p.id).tot})):null;
  const sp=splitTot(key,scope);
  $('groups').replaceChildren(...GROUPS.map(g=>{
    const b=budgetOf(g,scope),a=tot[g.k],isOk=!isOver(g,a,b);
    const used=b>0?Math.min(100,a/b*100):(a>0?100:0);
    const open=()=>openBucket(g.k);
    return h('div',{class:'g tap',role:'button',tabindex:'0','aria-label':g.n+', '+fmt(a)+' of '+fmt(b)+'. See what\u2019s in it',onclick:open,onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}}},
      h('div',{class:'row'},
        h('span',{class:'nm'},h('span',{class:'dot',style:'background:'+g.c}),g.n,infoBtn(g)),
        h('span',{class:'pct'},pct(g)+'% \u203a')),
      h('div',{class:'nums'},
        h('span',{class:isOk?'ok':'over'},fmt(a)),
        h('span',{class:'sl'},'/'),h('span',{},fmt(b))),
      h('div',{class:'bar'},h('i',{style:`width:${used}%;background:${isOk?'var(--ok)':'var(--bad)'}`})),
      h('div',{class:'sub'},isOk?(a>b?extraText(g,a-b):fmt(b-a)+' left'):fmt(a-b)+' over budget'),
      g.k==='save'?goalLine():null,
      (people().length>1&&sp.pers[g.k]+sp.sh[g.k]>0)?h('div',{class:'split'},h('span',{},'Personal '+fmt(sp.pers[g.k])),h('span',{},chip('shared'),fmt(sp.sh[g.k])+(scope==='all'?'':' your share'))):null,
      each?h('div',{class:'split'},each.map(x=>h('span',{},chip(x.p.id),fmt(x.tot[g.k])+' / '+fmt(budgetOf(g,x.p.id))))):null);
  }));
}

function renderCalendar(key){
  const y=view.getFullYear(),m=view.getMonth();
  const first=new Date(y,m,1).getDay(),n=new Date(y,m+1,0).getDate();
  const byDay={};
  Object.values(state.expenses).forEach(e=>{
    if(!e.date||!e.date.startsWith(key)||!inScope(e,scope)||!inKind(e))return;
    const d=(byDay[e.date]=byDay[e.date]||{t:0,g:new Set()});
    d.t+=amt(e,scope);d.g.add(grp(e));
  });
  const {days:cross}=crossings(key,scope);
  const todayStr=ymd(new Date());
  const cells=[];
  for(let i=0;i<first;i++)cells.push(h('div',{class:'day blank'}));
  for(let d=1;d<=n;d++){
    const ds=key+'-'+pad(d),info=byDay[ds];
    cells.push(h('button',{type:'button',class:'day'+(ds===todayStr?' today':'')+(ds===selDay?' sel':''),
      title:cross[ds]?'Went over: '+cross[ds].join(', '):'',
      onclick:()=>{selDay=(selDay===ds?null:ds);if(selDay)$('f-date').value=selDay;render()}},
      h('span',{},d),
      h('span',{class:'amt'},info?short(info.t):'\u00a0'),
      h('span',{class:'dots'},info?GROUPS.filter(g=>info.g.has(g.k)).map(g=>h('i',{style:'background:'+g.c})):null),
      cross[ds]?minus():null));
  }
  $('days').replaceChildren(...cells);
}

function renderYear(){
  const y=view.getFullYear();
  $('year').replaceChildren(...MONTHS.map((n,i)=>h('button',{type:'button',class:'ym'+(i===view.getMonth()?' cur':''),
    onclick:()=>{view=new Date(y,i,1);selDay=null;render()}},n.slice(0,3),badge(monthStatus(y+'-'+pad(i+1),scope)))));
}

function renderList(list){
  const shown=(selDay?list.filter(e=>e.date===selDay):list).filter(inKind)
    .slice().sort((a,b)=>b.date.localeCompare(a.date)||(b.created||0)-(a.created||0));
  $('clearday').hidden=!selDay;
  $('listlbl').textContent=selDay?'Expenses on '+dayLabel(selDay):'Every expense this month';
  if(!shown.length){$('list').replaceChildren(h('div',{class:'empty'},selDay?'Nothing logged on this day'+(scope==='all'||solo()?'.':' for '+nm(scope)+'.'):scope==='all'||solo()?'No expenses yet this month.':'No expenses for '+nm(scope)+' this month.'));return}
  const out=[];let cur=null;
  shown.forEach(e=>{
    if(e.date!==cur){
      cur=e.date;
      const t=shown.filter(x=>x.date===cur).reduce((s,x)=>s+amt(x,scope),0);
      out.push(h('div',{class:'dh'},h('span',{},dayLabel(cur)),h('b',{},fmt(t))));
    }
    const g=GROUPS.find(x=>x.k===grp(e))||GROUPS[1],w=e.who||'a';
    if(editingExp===e.id){out.push(editRow(e));return}
    const sel=h('select',{'aria-label':'Move to group',onchange:ev=>moveExpense(e.id,ev.target.value)},
      GROUPS.map(o=>{const op=h('option',{value:o.k},o.n);if(o.k===grp(e))op.selected=true;return op}));
    out.push(h('div',{class:'ex'},
      h('div',{class:'bar4',style:'background:'+g.c}),
      h('div',{},h('div',{class:'n'},e.name),h('div',{class:'d'},chip(w),(w==='shared'?'':nm(w)+' · ')+g.n+(w==='shared'&&scope!=='all'?' · your share of '+fmt(e.cents):'')+(part(e)!==e.cents?' · your share of '+fmt(e.cents):'')+(w==='shared'&&scope==='all'&&e.pcts?' · '+pctText(e.pcts):'')+(e.tag?' · #'+e.tag:'')+(billOn(e)?' · repeats':''))),
      h('div',{class:'r'},h('div',{class:'a'},fmt(amt(e,scope))),sel,
        h('button',{type:'button',class:'x',onclick:()=>{blurNow();editingExp=e.id;render()}},'Edit'),
        h('button',{type:'button',class:'x',onclick:()=>askConfirm('Delete this expense?',e.name+' \u00b7 '+fmt(part(e)),()=>deleteExpense(e.id))},'Delete'))));
  });
  $('list').replaceChildren(...out);
}

function renderPreview(){
  const rows=GROUPS.map(g=>h('tr',{},
    h('td',{},h('span',{class:'dot',style:'background:'+g.c}),' '+g.n+' ('+pct(g)+'%)'),
    people().map(p=>h('td',{},fmt(budgetOf(g,p.id)))),h('td',{},fmt(budgetOf(g,'all')))));
  rows.push(h('tr',{},h('td',{},h('b',{},'Income')),people().map(p=>h('td',{},fmt(income(p.id)))),h('td',{},fmt(income('all')))));
  $('preview').replaceChildren(h('table',{class:'tbl'},
    h('tr',{},h('th',{},''),people().map(p=>h('th',{},p.name)),h('th',{},'Together')),rows));
}


/* ---------- forecast ---------- */
const FCK='b5030-fc2';
const GD=(rate)=>({rate,comp:12,start:'',contrib:'',grow:''});
let fc={years:20,tab:'invest',groups:{invest:GD(7),save:GD(4),fixed:GD(0),spend:GD(0)},inc:{invest:true,save:true,fixed:false,spend:false}};
try{
  const o=JSON.parse(localStorage.getItem(FCK)||'null');
  if(o){
    fc.years=o.years??fc.years;fc.tab=o.tab||fc.tab;
    for(const k in fc.groups)Object.assign(fc.groups[k],(o.groups||{})[k]);
    Object.assign(fc.inc,o.inc);
  }else{
    const old=JSON.parse(localStorage.getItem('b5030-fc')||'null');
    if(old){fc.years=old.years||20;Object.assign(fc.groups.invest,{rate:old.rate??7,comp:old.comp||12,start:old.start||'',contrib:old.contrib||'',grow:old.grow||''})}
  }
}catch(e){}
const fcSave=()=>{try{localStorage.setItem(FCK,JSON.stringify(fc))}catch(e){}};
const fmtD=v=>v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const fmtAx=v=>v>=1e6?'$'+(v/1e6).toFixed(v>=1e7?0:1)+'M':v>=1e3?'$'+Math.round(v/1e3)+'K':'$'+Math.round(v);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const fcYears=()=>clamp(Math.round(parseFloat(fc.years))||1,1,100);
function fcParams(g){
  const o=fc.groups[g.k];
  const money=x=>{const c=parseMoney(x);return isNaN(c)?0:c/100};
  const budget=budgetOf(g,scope)/100;
  const flat=g.k==='fixed'||g.k==='spend';
  return{years:fcYears(),rate:flat?0:clamp(parseFloat(o.rate)||0,0,30),n:parseInt(o.comp)||12,start:money(o.start),
    contrib:String(o.contrib).trim()===''?budget:money(o.contrib),grow:flat?0:clamp(parseFloat(o.grow)||0,0,50),budget};
}
function fcRun(p){
  const rm=Math.pow(1+p.rate/100/p.n,p.n/12)-1;
  let bal=p.start,con=p.start,c=p.contrib;
  const pts=[{y:0,bal,con}];
  for(let y=1;y<=p.years;y++){
    for(let m=0;m<12;m++){bal=bal*(1+rm)+c;con+=c}
    c*=1+p.grow/100;
    pts.push({y,bal,con});
  }
  return pts;
}
const sv=(tag,a,...kids)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const k in a||{})e.setAttribute(k,a[k]);kids.forEach(c=>e.append(c));return e};
function drawChart(pts,color){
  const W=340,H=210,L=50,R=10,T=10,B=26,iw=W-L-R,ih=H-T-B;
  const maxY=Math.max(...pts.map(p=>p.bal),1)*1.05,maxX=pts[pts.length-1].y||1;
  const X=y=>L+y/maxX*iw,Y=v=>T+ih-v/maxY*ih;
  const svg=sv('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Forecast chart of balance over time'});
  for(let i=0;i<=4;i++){
    const v=maxY*i/4,y=Y(v);
    svg.append(sv('line',{x1:L,x2:W-R,y1:y,y2:y,style:'stroke:var(--line);stroke-width:1'}));
    const t=sv('text',{x:L-6,y:y+4,'text-anchor':'end',style:'fill:var(--mute);font-size:10px'});t.textContent=fmtAx(v);svg.append(t);
  }
  const seen=new Set();
  for(let i=0;i<=4;i++){
    const yr=Math.round(maxX*i/4);if(seen.has(yr))continue;seen.add(yr);
    const t=sv('text',{x:X(yr),y:H-8,'text-anchor':'middle',style:'fill:var(--mute);font-size:10px'});t.textContent=yr+'y';svg.append(t);
  }
  const line=k=>pts.map((p,i)=>(i?'L':'M')+X(p.y).toFixed(1)+' '+Y(p[k]).toFixed(1)).join(' ');
  svg.append(sv('path',{d:line('bal')+` L${X(maxX)} ${Y(0)} L${X(0)} ${Y(0)} Z`,style:'fill:'+color+';opacity:.15'}));
  svg.append(sv('path',{d:line('con'),style:'fill:none;stroke:var(--mute);stroke-width:2;stroke-dasharray:5 4'}));
  svg.append(sv('path',{d:line('bal'),style:'fill:none;stroke:'+color+';stroke-width:2.8;stroke-linejoin:round'}));
  return svg;
}
function renderForecast(){
  const combined=fc.tab==='combined';
  const who=scope==='all'?'everyone':nm(scope);
  document.querySelectorAll('#fc-tabs button').forEach(b=>b.className=b.dataset.k===fc.tab?'on':'');
  $('fc-grp').hidden=combined;$('fc-inc').hidden=!combined;$('fc-break-card').hidden=!combined;

  let pts,color,parts=[];
  if(combined){
    const sel=GROUPS.filter(g=>fc.inc[g.k]);
    parts=sel.map(g=>({g,pts:fcRun(fcParams(g))}));
    const yrs=fcYears();
    pts=[];
    for(let y=0;y<=yrs;y++)pts.push({y,bal:parts.reduce((s,p)=>s+p.pts[y].bal,0),con:parts.reduce((s,p)=>s+p.pts[y].con,0)});
    color='var(--ink)';
    $('fc-basis').textContent=sel.length?'Adding up '+sel.map(g=>g.n).join(', ')+' for '+who+', each with its own settings.':'Pick at least one group to add together.';
    $('fc-break').replaceChildren(...parts.map(p=>h('div',{class:'brk'},
      h('span',{},h('span',{class:'dot',style:'background:'+p.g.c}),' '+p.g.n),h('b',{},fmtD(p.pts[yrs].bal)))));
  }else{
    const g=GROUPS.find(x=>x.k===fc.tab),p=fcParams(g);
    pts=fcRun(p);color=g.c;
    $('fc-basis').textContent=g.n+' budget for '+who+': '+fmtD(p.budget)+'/month. Using '+fmtD(p.contrib)+'/month.';
  }
  const last=pts[pts.length-1];
  $('s-final').textContent=fmtD(last.bal);$('s-final').style.color=color;
  $('s-con').textContent=fmtD(last.con);
  $('s-gain').textContent=fmtD(last.bal-last.con);
  $('lg-bal').style.background=color;
  $('fc-chart').replaceChildren(drawChart(pts,color));
  const yrs=fcYears(),step=yrs<=10?1:yrs<=30?5:10;
  const rows=pts.filter(x=>x.y>0&&(x.y%step===0||x.y===yrs)).map(x=>h('tr',{},
    h('td',{},'Year '+x.y),h('td',{},fmtD(x.con)),h('td',{},fmtD(x.bal-x.con)),h('td',{},h('b',{},fmtD(x.bal)))));
  $('fc-table').replaceChildren(h('table',{class:'tbl'},
    h('tr',{},h('th',{},''),h('th',{},'Contributed'),h('th',{},'Growth'),h('th',{},'Balance')),rows));
}
function fcSyncInputs(force){
  const set=(id,v)=>{if(force||document.activeElement!==$(id))$(id).value=v};
  set('fc-years',fc.years);set('fc-years-r',clamp(parseFloat(fc.years)||1,1,50));
  if(fc.tab!=='combined'){
    const o=fc.groups[fc.tab];
    set('fc-rate',o.rate);set('fc-rate-r',clamp(parseFloat(o.rate)||0,0,20));
    $('fc-comp').value=String(o.comp);set('fc-start',o.start);set('fc-contrib',o.contrib);set('fc-grow',o.grow);
  }
  {const flat=fc.tab==='fixed'||fc.tab==='spend';['fc-rate','fc-comp','fc-grow'].forEach(id=>{const e=$(id).closest('.full');if(e)e.style.display=flat?'none':''})}
  document.querySelectorAll('#fc-inc input').forEach(c=>c.checked=!!fc.inc[c.dataset.k]);
}
function fcSet(key,val){
  if(key==='years')fc.years=val;else if(fc.tab!=='combined')fc.groups[fc.tab][key]=val;
  fcSave();fcSyncInputs();renderForecast();
}
$('fc-years').addEventListener('input',e=>fcSet('years',e.target.value));
$('fc-years-r').addEventListener('input',e=>fcSet('years',e.target.value));
$('fc-rate').addEventListener('input',e=>fcSet('rate',e.target.value));
$('fc-rate-r').addEventListener('input',e=>fcSet('rate',e.target.value));
$('fc-comp').addEventListener('change',e=>fcSet('comp',e.target.value));
$('fc-start').addEventListener('input',e=>fcSet('start',e.target.value));
$('fc-contrib').addEventListener('input',e=>fcSet('contrib',e.target.value));
$('fc-grow').addEventListener('input',e=>fcSet('grow',e.target.value));
document.querySelectorAll('#fc-tabs button').forEach(b=>b.onclick=()=>{fc.tab=b.dataset.k;fcSave();fcSyncInputs(true);renderForecast()});
document.querySelectorAll('#fc-inc input').forEach(c=>c.addEventListener('change',()=>{fc.inc[c.dataset.k]=c.checked;fcSave();renderForecast()}));


/* ---------- people (add / edit / remove) ---------- */
let whoSig='',peopleSig='';
function renderSeg(){
  const opts=tabOrder().filter(id=>!(solo()&&id==='all')).map(id=>({id,n:id==='all'?'Together':(person(id)||{name:'?'}).name}));
  $('seg').hidden=solo();
  $('seg').replaceChildren(...opts.map(o=>h('button',{type:'button','data-id':o.id,class:o.id===scope?'on':'',onclick:()=>{
    scope=o.id;scopeTouched=true;selDay=null;
    const gw=$('g-who');const want=o.id==='all'?'shared':o.id;if([...gw.options].some(x=>x.value===want))gw.value=want;
    const pw=$('po-who');if([...pw.options].some(x=>x.value===want))pw.value=want;
    render();}},o.n)));
}
function renderWhoSelects(){
  const P=people(),sig=P.map(p=>p.id+':'+p.name).join('|')+togName();
  if(!person(me))me=P[0].id;
  if(sig===whoSig)return;whoSig=sig;setTimeout(()=>fSplit&&fSplit.draw(),0);
  const fw=$('f-who'),cur=fw.value||me;
  fw.replaceChildren(...P.map(p=>h('option',{value:p.id},p.name)),...(solo()?[]:[h('option',{value:'shared'},togName())]));
  fw.value=((cur==='shared'&&!solo())||person(cur))?cur:me;
  const gw=$('g-who'),gc=gw.value||'shared';
  gw.replaceChildren(...(solo()?[]:[h('option',{value:'shared'},'Shared (together)')]),...P.map(p=>h('option',{value:p.id},p.name)));
  gw.value=((gc==='shared'&&!solo())||person(gc))?gc:(solo()?P[0].id:'shared');
  const pw=$('po-who'),pc=pw.value||'shared';
  pw.replaceChildren(...(solo()?[]:[h('option',{value:'shared'},'Shared (together)')]),...P.map(p=>h('option',{value:p.id},p.name)));
  pw.value=((pc==='shared'&&!solo())||person(pc))?pc:(solo()?P[0].id:'shared');
}
function buildPeopleUI(){
  const P=people(),sig=P.map(p=>p.id).join('|')+'>'+selfId();
  if(sig===peopleSig)return;peopleSig=sig;
  $('people-list').replaceChildren(...P.map((p,i)=>h('div',{class:'pc','data-id':p.id},
    h('div',{class:'lbl',style:'margin-bottom:6px;display:flex;align-items:center;gap:6px'},chip(p.id),'Person '+(i+1)),
    h('div',{class:'prow2'},
      h('input',{id:'name-'+p.id,'data-id':p.id,'data-f':'name',placeholder:'Name',maxlength:'20',autocomplete:'off'}),
      h('input',{id:'income-'+p.id,'data-id':p.id,'data-f':'income',inputmode:'decimal',placeholder:'Monthly income $',autocomplete:'off'})),
    P.length<2?null:p.id===selfId()?h('div',{class:'hint'},'This is you.')
      :h('button',{type:'button',class:'link',style:'margin-top:6px;padding:6px 0',onclick:()=>removePerson(p.id)},'Remove from budget'))));
}
function setPerson(id,field,val){
  setCfg({people:people().map(p=>p.id===id?{...p,[field]:val}:p)});
}
function addPerson(){
  const id='p'+Date.now().toString(36);
  setCfg({people:[...people(),{id,name:'Person '+(people().length+1),income:0}]});
  syncFields();
  setTimeout(()=>{const el=$('name-'+id);if(el){el.focus();el.select()}},0);
}
$('add-person').onclick=addPerson;
$('people-list').addEventListener('change',e=>{
  const t=e.target,id=t.dataset.id,f=t.dataset.f;if(!id)return;
  if(f==='income'){
    const c=parseMoney(t.value);
    if(isNaN(c)||c<0){if(unclear(t.value))toast(UNCLEAR);syncFields();return}
    setPerson(id,'income',c);
  }else setPerson(id,'name',t.value.trim()||'Person');
  syncFields();
});

/* ---------- edit an expense ---------- */
function editRow(e){
  const nmI=h('input',{class:'full',value:e.name,maxlength:'80','aria-label':'Expense name'});
  const amI=h('input',{value:(part(e)/100).toFixed(2),inputmode:'decimal','aria-label':'Amount'});
  const dI=h('input',{type:'date',value:e.date,'aria-label':'Date'});
  const wS=h('select',{class:'full','aria-label':'Spent by'},[...people().map(p=>({v:p.id,n:p.name})),...(solo()?[]:[{v:'shared',n:'Together'}])].map(x=>{const o=h('option',{value:x.v},x.n);if(x.v===(e.who||'a'))o.selected=true;return o}));
  const gS=h('select',{class:'full','aria-label':'Group'},GROUPS.map(o=>{const op=h('option',{value:o.k},o.n);if(o.k===grp(e))op.selected=true;return op}));
  const tgI=h('input',{class:'full',value:e.tag||'',placeholder:'Tag (optional)',maxlength:'30','aria-label':'Tag',autocomplete:'off'}),tp=tagPick(tgI);
  const pyI=Object.keys(state.payoffs).length?paySelect(e.pay,{class:'full'}):null;
  const gp=goalPick(gS,e.goal);
  const rp=repeatRow(()=>dI.value,repeatOf(e));dI.addEventListener('input',rp.draw);
  const er=h('div',{class:'err'}),was=e.who==='shared'?(e.pcts||null):undefined,sp=splitLine(wS,()=>parseMoney(amI.value)||0,was);amI.addEventListener('input',()=>sp.redraw());
  const save=()=>{
    const c=parseMoney(amI.value);
    if(isNaN(c)||c<=0){er.textContent=unclear(amI.value)?UNCLEAR:'Enter an amount greater than 0.';return}
    blurNow();
    const n={...e,name:(nmI.value.trim()||'Expense').slice(0,80),cents:c,date:dI.value||e.date,who:wS.value,group:gS.value};delete n.ask;   // saving it here counts as checking it
    if(e.mine!==undefined){if(c===part(e)&&n.who!=='shared')n.cents=e.cents;else delete n.mine}   // untouched: keep the full price it came with
    const tgv=cleanTag(tgI.value);if(tgv)n.tag=tgv;else delete n.tag;setGroup(n,gS.value);gp.put(n);
    if(pyI&&(pyI.value||e.pay!==undefined))n.pay=pyI.value;
    if(sp.bad()){er.textContent='The split must add up to 100%.';return}
    if(n.who!=='shared'||e.who!=='shared'||!Array.isArray(n.split)||sp.own()!==was)stampSplit(n,sp.own());
    const [yy,mm]=n.date.split('-').map(Number);view=new Date(yy,mm-1,1);
    const rep=repeatChange(n,rp.on(),sp.own(),rp.wk());
    state.expenses[e.id]=n;editingExp=null;persistExp(n);render();if(rep)rep();
  };
  return h('div',{class:'form card'},...[nmI,amI,dI,gS,gp.el,wS,sp.el,tgI,tp.el,rp.el,pyI,er].filter(Boolean),
    h('div',{class:'btns full'},
      h('button',{type:'button',class:'txtb',onclick:()=>{blurNow();editingExp=null;render()}},'Cancel'),
      h('button',{type:'button',class:'addbtn',onclick:save},'Save changes')));
}

/* ---------- money goals ---------- */
/* a person's tab shows their own things plus everything shared; nothing may be hidden because its owner is unknown */
const onTab=w=>scope==='all'||w===scope||w==='shared'||!person(w);
const goalVisible=g=>onTab(g.who);
const fullDate=ds=>{const [y,m,d]=ds.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})};
function monthsUntil(ds){
  const [y,m]=ds.split('-').map(Number),t=new Date();
  return (y-t.getFullYear())*12+(m-1-t.getMonth());
}
function renderGoals(){
  const list=Object.values(state.goals).filter(goalVisible).sort((a,b)=>(a.created||0)-(b.created||0));
  const ts=list.reduce((t,g)=>t+gSaved(g),0),tt=list.reduce((t,g)=>t+g.target,0);
  $('g-total').replaceChildren(
    h('b',{class:tt>0&&ts>=tt?'ok':''},fmt(ts)),h('span',{style:'color:var(--mute)'},' / '),h('b',{},fmt(tt)));
  if(typingIn($('goals')))return;
  if(!list.length){
    $('goals').replaceChildren(h('div',{class:'empty'},scope==='all'?'No goals yet. Tap + to add your first one.':'No goals for '+nm(scope)+' yet. Tap + to add one.'));
    return;
  }
  $('goals').replaceChildren(...list.map(goalCard));
}
function goalCard(g){
  if(editingGoal===g.id)return goalEditRow(g);
  const sv=gSaved(g),done=goalDone(g),rem=Math.max(0,g.target-sv);
  const pc=goalPc(g);
  const owner=g.who==='shared'?h('span',{class:'gown'},'Shared'):h('span',{class:'gown'},chip(g.who),nm(g.who));
  const info=[];
  if(g.date&&!done){
    const mo=monthsUntil(g.date);
    info.push(mo<0?'Target date ('+fullDate(g.date)+') has passed':'By '+fullDate(g.date)+': save '+fmt(rem/Math.max(1,mo))+'/month');
  }else if(g.date)info.push('Target date '+fullDate(g.date));
  const sg=GROUPS.find(x=>x.k==='save'),sb=budgetOf(sg,g.who==='shared'?'all':g.who);
  if(!done&&sb>0&&rem>0)info.push('At the Savings budget ('+fmt(sb)+'/month): about '+Math.ceil(rem/sb)+' month'+(Math.ceil(rem/sb)===1?'':'s'));
  const amt=h('input',{inputmode:'decimal',placeholder:'$0.00','aria-label':'Amount'});
  const takeOut=()=>{
    const c=parseMoney(amt.value);if(isNaN(c)||c<=0){if(unclear(amt.value))toast(UNCLEAR);return}
    blurNow();const n={...g,saved:Math.max(-goalLinked(g),(g.saved||0)-c)};state.goals[g.id]=n;persistGoal(n);render();
  };
  return h('div',{class:'g'},
    h('div',{class:'row'},h('span',{class:'nm'},h('span',{'aria-hidden':'true'},plantOf(pc)),g.name),owner),
    h('div',{class:'nums'},h('span',{class:done?'ok':''},fmt(sv)),h('span',{class:'sl'},'/'),h('span',{},fmt(g.target))),
    h('div',{class:'bar'},h('i',{style:`width:${pc}%;background:${done?'var(--ok)':'var(--inv)'}`})),
    h('div',{class:'sub'},done?'Goal reached':fmt(rem)+' to go \u00b7 '+Math.floor(pc)+'%'),
    info.map(t=>h('div',{class:'ginfo'},t)),
    h('div',{class:'gact'},amt,
      h('button',{type:'button',class:'txtb',onclick:()=>{const c=parseMoney(amt.value);if(!(c>0)){if(unclear(amt.value))toast(UNCLEAR);return}blurNow();addToGoal(g,c)}},'Add'),
      h('button',{type:'button',class:'txtb',onclick:takeOut},'Take out'),
      h('button',{type:'button',class:'link',onclick:()=>{blurNow();editingGoal=g.id;render()}},'Edit'),
      h('button',{type:'button',class:'link',onclick:()=>askConfirm('Delete this goal?',g.name+' \u00b7 '+fmt(sv)+' saved',()=>{delete state.goals[g.id];removeGoal(g.id);render()})},'Delete')),
    h('div',{class:'ginfo'},'Add counts in this month\u2019s Savings too. For money you had already saved, use Edit.'));
}
function goalEditRow(g){
  const n=h('input',{class:'full',value:g.name,maxlength:'80','aria-label':'Goal name'});
  const t=h('input',{value:(g.target/100).toFixed(2),inputmode:'decimal','aria-label':'Target'});
  const sv_=h('input',{value:(gSaved(g)/100).toFixed(2),inputmode:'decimal','aria-label':'Saved so far'});
  const d=h('input',{class:'full',type:'date',value:g.date||'','aria-label':'Target date'});
  const w=h('select',{class:'full','aria-label':'Owner'},
    [...(solo()?[]:[h('option',{value:'shared'},'Shared (together)')]),...people().map(p=>h('option',{value:p.id},p.name))].map(o=>{if(o.value===g.who)o.selected=true;return o}));
  const er=h('div',{class:'err'});
  return h('div',{class:'form card'},n,t,sv_,d,w,er,
    h('div',{class:'btns full'},
      h('button',{type:'button',class:'txtb',onclick:()=>{blurNow();editingGoal=null;render()}},'Cancel'),
      h('button',{type:'button',class:'addbtn',onclick:()=>{
        const tc=parseMoney(t.value),sc=parseMoney(sv_.value);
        if(unclear(t.value)||unclear(sv_.value)){er.textContent=UNCLEAR;return}
        if(isNaN(tc)||tc<=0){er.textContent='Enter a target greater than 0.';return}
        blurNow();
        const ng={...g,name:(n.value.trim()||'Goal').slice(0,80),target:tc,saved:(isNaN(sc)||sc<0?0:sc)-goalLinked(g),date:d.value||'',who:w.value};
        state.goals[g.id]=ng;editingGoal=null;persistGoal(ng);render();
      }},'Save changes')));
}
$('gform').addEventListener('submit',ev=>{
  ev.preventDefault();
  const tc=parseMoney($('g-target').value),sc=parseMoney($('g-saved').value);
  if(unclear($('g-target').value)||unclear($('g-saved').value)){$('gerr').textContent=UNCLEAR;return}
  if(isNaN(tc)||tc<=0){$('gerr').textContent='Enter a target amount greater than 0.';return}
  $('gerr').textContent='';
  const g={id:'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
    name:($('g-name').value.trim()||'Goal').slice(0,80),target:tc,saved:isNaN(sc)||sc<0?0:sc,
    date:$('g-date').value||'',who:$('g-who').value||'shared',created:Date.now()};
  state.goals[g.id]=g;persistGoal(g);
  $('g-name').value='';$('g-target').value='';$('g-saved').value='';$('g-date').value='';
  closeAdd();render();toast('Goal added: '+g.name,()=>{delete state.goals[g.id];removeGoal(g.id);render()});
});


/* ---------- payoffs ---------- */
const ICONS=['🏠','🚗','💳','🎓','🏦','🏥','🧾','📱','💻','🛋️','✈️','💍','💼','🏍️','🚤','💰'];
const ICON_WORDS=[
  [/house|home|mortgage|condo|apartment|rent|heloc/i,'🏠'],
  [/motorcycle|bike|scooter/i,'🏍️'],[/boat|yacht|jet ?ski/i,'🚤'],
  [/\bcar\b|auto|truck|vehicle|suv|van|tesla|honda|toyota|ford/i,'🚗'],
  [/credit|card|visa|amex|mastercard|discover|store card/i,'💳'],
  [/student|tuition|college|university|school|education/i,'🎓'],
  [/medical|hospital|doctor|dental|health/i,'🏥'],
  [/tax|irs/i,'🧾'],[/phone|iphone|android/i,'📱'],[/computer|laptop|macbook|pc/i,'💻'],
  [/furniture|couch|sofa|mattress/i,'🛋️'],[/wedding|ring|engagement/i,'💍'],
  [/vacation|trip|travel|flight/i,'✈️'],[/business|sba|startup/i,'💼'],
  [/loan|bank|personal|debt|lender/i,'🏦']
];
const guessIcon=name=>{const hit=ICON_WORDS.find(([re])=>re.test(name));return hit?hit[1]:'💰'};
function iconPicker(cur,onPick){
  const wrap=h('div',{class:'icons'});
  const draw=v=>wrap.replaceChildren(...ICONS.map(i=>h('button',{type:'button',class:'ico'+(i===v?' on':''),'aria-label':'Icon '+i,onclick:()=>{onPick(i);draw(i)}},i)));
  draw(cur);
  return{el:wrap,set:draw};
}
$('po-asof').value=$('po-asof').max=ymd(new Date());
let poIcon='💰',poUser=false;
const poPick=iconPicker(poIcon,i=>{poIcon=i;poUser=true});
$('po-icons').append(poPick.el);
$('po-name').addEventListener('input',()=>{
  if(poUser)return;
  poIcon=guessIcon($('po-name').value);poPick.set(poIcon);
});
/* Payoffs. bal = principal owed on the day asOf, rate = yearly interest in percent, acc = interest already owed that day (cents).
   Payments are expenses with e.pay = this payoff ('' = "no"), plus p.pays added by hand. Interest builds daily on the principal;
   each payment covers the interest first and only the rest lowers the principal. It is worked out fresh each time, so editing or
   deleting an expense puts the balance right on every phone. Payments before asOf are already part of bal; p.seen lists that day's. */
const dayNum=d=>{const [y,m,x]=d.split('-').map(Number);return Math.round(Date.UTC(y,m-1,x)/864e5)};
const payStart=p=>p.asOf||ymd(new Date(p.created||0));
const payBal=p=>p.bal!==undefined?p.bal:Math.max(0,(p.total||0)-(p.paid||0));
const monthInt=p=>leftOf(p)*(p.rate||0)/1200;
function countsFor(p,e){const a=payStart(p);return e.pay===p.id&&(!e.date||e.date>a||(e.date===a&&!(p.seen||[]).includes(e.id)))}
function payLedger(p){
  const start=payStart(p),today=ymd(new Date()),r=(p.rate||0)/36500;
  const ev=[...Object.values(state.expenses).filter(e=>countsFor(p,e)).map(e=>({id:e.id,d:e.date||today,c:e.cents,t:e.created||0})),...(p.pays||[])]
    .filter(x=>x.d<=today).sort((a,b)=>a.d.localeCompare(b.d)||(a.t||0)-(b.t||0));
  let prin=payBal(p),acc=p.acc||0,at=dayNum(start),paidInt=0;const list=[];
  const grow=n=>{if(n>at){acc+=prin*r*(n-at);at=n}};
  ev.forEach(x=>{grow(dayNum(x.d));const i=Math.min(x.c,Math.round(acc)),pr=Math.min(prin,x.c-i);acc=Math.max(0,acc-i);prin-=pr;paidInt+=i;if(prin<=0)acc=0;list.push({...x,i,pr})});
  grow(dayNum(today));
  return{left:prin,acc:prin>0?Math.round(acc):0,paidInt,list};
}
const leftOf=p=>payLedger(p).left;
const paidOf=p=>Math.max(0,(p.total||0)-leftOf(p));
const nameKey=n=>String(n||'').toLowerCase().replace(/[^a-z&]+/g,' ').trim();
const payKey=n=>{const k=nameKey(n);return k.split(' ').filter(w=>!/^(payment|pymt|pmt|pay|payoff|loan|card|bill|monthly|autopay|my|the)$/.test(w)).join(' ')||k};
/* which payoff an expense belongs to: what you chose last time for this name, else a payoff with the same name */
function guessPay(name){
  const all=Object.values(state.payoffs);if(!all.length)return'';
  const k=nameKey(name),pk=payKey(name);if(!k)return'';
  const last=Object.values(state.expenses).filter(e=>e.pay!==undefined&&nameKey(e.name)===k).sort((a,b)=>(b.created||0)-(a.created||0))[0];
  if(last&&(last.pay===''||state.payoffs[last.pay]))return last.pay;
  const hit=all.filter(p=>payKey(p.name)===pk&&leftOf(p)>0);
  return hit.length===1?hit[0].id:'';
}
const setPay=(e,v)=>{if(v||Object.keys(state.payoffs).length)e.pay=v||'';return e};
function paySelect(v,attrs){
  const s=h('select',{'aria-label':'Counts toward a payoff',...attrs},h('option',{value:''},'Not a payoff payment'),Object.values(state.payoffs).sort((a,b)=>(a.created||0)-(b.created||0)).map(p=>h('option',{value:p.id},'Pays down '+p.name+' ('+fmt(leftOf(p))+' left)')));
  s.value=v&&state.payoffs[v]?v:'';return s;
}
const payNote=e=>{
  const p=e.pay&&state.payoffs[e.pay];if(!p)return'';
  const L=payLedger(p),x=L.list.find(y=>y.id===e.id);
  if(!x)return e.date>ymd(new Date())?'. It will count toward '+p.name+' on '+fullDate(e.date):'. Not counted toward '+p.name+', because its balance is from '+fullDate(payStart(p));
  return'. '+p.name+': '+(x.i>0?fmt(x.pr)+' to principal, '+fmt(x.i)+' interest, ':'')+(L.left>0?fmt(L.left)+' left':'paid off');
};
const parseRate=v=>{const s=String(v).replace(/[%\s]/g,'').replace(',','.');if(!s)return 0;const n=Number(s);return n>=0&&n<=100?n:NaN};
/* start again from a balance the person typed in */
const rebase=(p,bal,asOf,rate,acc)=>({...p,bal,asOf,rate,acc:acc||0,paid:Math.max(0,p.total-bal),
  seen:Object.values(state.expenses).filter(e=>e.pay===p.id&&e.date===asOf).map(e=>e.id),pays:(p.pays||[]).filter(x=>x.d>asOf)});
const payVisible=p=>onTab(p.who);
function renderPayoffs(){
  const list=Object.values(state.payoffs).filter(payVisible).sort((a,b)=>(a.created||0)-(b.created||0));
  const tl=list.reduce((t,p)=>t+leftOf(p),0),tt=list.reduce((t,p)=>t+p.total,0);
  $('po-total').replaceChildren(h('b',{class:tt>0&&tl<=0?'ok':''},fmt(tl)),h('span',{style:'color:var(--mute)'},' of '),h('b',{},fmt(tt)));
  $('po-chart-card').hidden=!list.length;
  const mx=Math.max(1,...list.map(p=>p.total));
  $('po-chart').replaceChildren(...list.map(p=>{
    const pc=p.total>0?Math.min(100,paidOf(p)/p.total*100):0,ht=Math.max(8,Math.round(p.total/mx*110));
    return h('div',{class:'vcol',title:p.name+': '+fmt(leftOf(p))+' left of '+fmt(p.total)},
      h('span',{class:'vpct'},Math.floor(pc)+'%'),
      h('div',{class:'vtrack',style:'height:'+ht+'px'},h('div',{class:'vpaid',style:'height:'+pc+'%'})),
      h('span',{class:'vico'},p.icon||'💰'));
  }));
  if(typingIn($('payoffs')))return;
  if(!list.length){
    $('payoffs').replaceChildren(h('div',{class:'empty'},scope==='all'?'No payoffs yet. Tap + to add a loan, card or mortgage.':'No payoffs for '+nm(scope)+' yet. Tap + to add one.'));
    return;
  }
  $('payoffs').replaceChildren(...list.map(payCard));
}
function payCard(p){
  if(editingPay===p.id)return payEditRow(p);
  const L=payLedger(p),left=L.left,paid=Math.max(0,p.total-left),done=p.total>0&&left<=0,last=L.list[L.list.length-1],hand=p.pays||[];
  const pc=p.total>0?Math.min(100,paid/p.total*100):0;
  const owner=p.who==='shared'?h('span',{class:'gown'},'Shared'):h('span',{class:'gown'},chip(p.who),nm(p.who));
  const amt=h('input',{inputmode:'decimal',placeholder:'$0.00','aria-label':'Payment amount'});
  const keep=pays=>{blurNow();const n={...p,pays};state.payoffs[p.id]=n;persistPay(n);render()};
  const addPay=()=>{const c=parseMoney(amt.value);if(isNaN(c)||c<=0){if(unclear(amt.value))toast(UNCLEAR);return}keep([...hand,{id:'m'+Date.now().toString(36),d:ymd(new Date()),c,t:Date.now()}])};
  return h('div',{class:'g'},...[
    h('div',{class:'phead'},
      h('div',{class:'pico'},p.icon||'💰'),
      h('div',{style:'flex:1;min-width:0'},
        h('div',{style:'font-weight:650;overflow-wrap:anywhere'},p.name),owner),
      h('div',{style:'text-align:right'},
        h('div',{class:done?'ok':'',style:'font-weight:750;font-size:18px;font-variant-numeric:tabular-nums'},done?'Paid off':fmt(left)),
        h('div',{class:'ginfo',style:'margin:0'},done?'':'remaining balance'))),
    h('div',{class:'pbar'},h('i',{style:'width:'+pc+'%'})),
    h('div',{class:'sub'},h('b',{class:'ok'},fmt(paid)),' paid of '+fmt(p.total)+' \u00b7 '+Math.floor(pc)+'%'),
    p.rate>0&&!done?h('div',{class:'ginfo'},p.rate+'% interest, about '+fmt(Math.round(monthInt(p)))+' a month'+(L.acc>0?'. '+fmt(L.acc)+' built up since the last payment':'')):null,
    last?h('div',{class:'ginfo'},'Last payment '+fullDate(last.d)+': '+fmt(last.c)+(p.rate>0?' ('+fmt(last.pr)+' principal, '+fmt(last.i)+' interest)':'')):null,
    last&&p.rate>0&&!done&&last.pr<=0?h('div',{class:'ginfo',style:'color:var(--bad)'},'That payment only covered interest, so the balance did not go down.'):null,
    h('div',{class:'gact'},...[amt,
      h('button',{type:'button',class:'txtb',onclick:addPay},'Add payment'),
      hand.length?h('button',{type:'button',class:'txtb',onclick:()=>keep(hand.slice(0,-1))},'Undo'):null,
      h('button',{type:'button',class:'link',onclick:()=>{blurNow();editingPay=p.id;render()}},'Edit'),
      h('button',{type:'button',class:'link',onclick:()=>askConfirm('Delete this payoff?',p.name+' \u00b7 '+fmt(left)+' left of '+fmt(p.total),()=>{delete state.payoffs[p.id];removePay(p.id);render()})},'Delete')].filter(Boolean))].filter(Boolean));
}
function payEditRow(p){
  let icon=p.icon||'💰';
  const n=h('input',{class:'full',value:p.name,maxlength:'80','aria-label':'Payoff name'});
  const t=h('input',{value:(p.total/100).toFixed(2),inputmode:'decimal','aria-label':'Original amount'});
  const pd=h('input',{value:(leftOf(p)/100).toFixed(2),inputmode:'decimal','aria-label':'Remaining balance'});
  const rt=h('input',{value:p.rate||'',inputmode:'decimal',placeholder:'0','aria-label':'Interest rate percent'});
  const today=ymd(new Date()),dt=h('input',{type:'date',value:today,max:today,'aria-label':'Balance as of'});
  const was=pd.value;let dated=false;dt.addEventListener('change',()=>{dated=true});
  const pk=iconPicker(icon,i=>{icon=i});
  const w=h('select',{class:'full','aria-label':'Owner'},
    [...(solo()?[]:[h('option',{value:'shared'},'Shared (together)')]),...people().map(x=>h('option',{value:x.id},x.name))].map(o=>{if(o.value===p.who)o.selected=true;return o}));
  const er=h('div',{class:'err'});
  pk.el.className+=' full';
  const lab=(x,i)=>h('label',{class:'polab'},x,i);
  return h('div',{class:'form card'},n,lab('Remaining balance $',pd),lab('Interest rate %',rt),lab('Balance as of',dt),lab('Original amount $',t),pk.el,w,er,
    h('div',{class:'btns full'},
      h('button',{type:'button',class:'txtb',onclick:()=>{blurNow();editingPay=null;render()}},'Cancel'),
      h('button',{type:'button',class:'addbtn',onclick:()=>{
        const tc=parseMoney(t.value),pc=parseMoney(pd.value);
        if(unclear(t.value)||unclear(pd.value)){er.textContent=UNCLEAR;return}
        if(isNaN(pc)||pc<0){er.textContent='Enter the remaining balance. Use 0 if it is paid off.';return}
        const rate=parseRate(rt.value);if(isNaN(rate)){er.textContent='Enter the interest rate as a percent, like 6.9.';return}
        if(!dt.value||dt.value>today){er.textContent='Choose today or an earlier date for the balance.';return}
        const tot=Math.max(isNaN(tc)?0:tc,pc);
        if(tot<=0){er.textContent='Enter an original amount greater than 0.';return}
        blurNow();
        let np={...p,name:(n.value.trim()||'Payoff').slice(0,80),total:tot,icon,who:w.value};
        // a new balance or date starts over from what was typed; a new rate applies from today on
        if(pd.value!==was||dated)np=rebase(np,pc,dt.value,rate,0);
        else if(rate!==(p.rate||0)){const L=payLedger(p);np=rebase(np,L.left,today,rate,L.acc)}
        state.payoffs[p.id]=np;editingPay=null;persistPay(np);render();
      }},'Save changes')));
}
$('poform').addEventListener('submit',ev=>{
  ev.preventDefault();
  const oc=parseMoney($('po-totalamt').value),rc=parseMoney($('po-left').value);
  if(unclear($('po-totalamt').value)||unclear($('po-left').value)){$('poerr').textContent=UNCLEAR;return}
  if(isNaN(rc)||rc<=0){$('poerr').textContent='Enter the remaining balance.';return}
  const rate=parseRate($('po-rate').value),asOf=$('po-asof').value||ymd(new Date());
  if(isNaN(rate)){$('poerr').textContent='Enter the interest rate as a percent, like 6.9.';return}
  if(asOf>ymd(new Date())){$('poerr').textContent='Choose today or an earlier date for the balance.';return}
  const tc=Math.max(isNaN(oc)?0:oc,rc);   // a card can owe more than it started with
  $('poerr').textContent='';
  const name=($('po-name').value.trim()||'Payoff').slice(0,80);
  const p={id:'o'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name,total:tc,
    paid:tc-rc,bal:rc,asOf,rate,icon:poUser?poIcon:guessIcon(name),who:$('po-who').value||'shared',created:Date.now()};
  state.payoffs[p.id]=p;persistPay(p);
  $('po-name').value='';$('po-totalamt').value='';$('po-left').value='';$('po-rate').value='';$('po-asof').value=ymd(new Date());
  poUser=false;poIcon='💰';poPick.set(poIcon);
  closeAdd();render();toast('Payoff added: '+p.name,()=>{delete state.payoffs[p.id];removePay(p.id);render()});
});

/* ---------- pages & settings ---------- */
function showPage(p){
  page=['calendar','plan','field','journey','forecast','goals','payoffs','rank','cash'].includes(p)?p:'budget';
  const plan=['plan','field','journey','forecast','goals','payoffs'].includes(page);
  $('p-budget').hidden=page!=='budget';$('p-cal').hidden=page!=='calendar';$('p-plan').hidden=page!=='plan';$('p-field').hidden=page!=='field';$('p-journey').hidden=page!=='journey';$('p-fc').hidden=page!=='forecast';$('p-goals').hidden=page!=='goals';$('p-payoffs').hidden=page!=='payoffs';$('p-rank').hidden=page!=='rank';$('p-cash').hidden=page!=='cash';$('t-cash').className=page==='cash'?'on':'';document.body.classList.toggle('cashpg',page==='cash');
  $('t-budget').className=page==='budget'?'on':'';$('t-cal').className=page==='calendar'?'on':'';$('t-plan').className=plan?'on':'';$('t-rank').className=page==='rank'?'on':'';
  document.querySelectorAll('.plantabs:not(.hub) button').forEach(b=>b.className=b.dataset.p===page?'on':'');
  document.body.classList.toggle('fc',plan||page==='rank'||page==='cash');
  if(typeof renderCash==='function')renderCash();
  try{renderField()}catch(e){console.error(e)}
  try{renderJourney()}catch(e){console.error(e)}
  try{renderOther()}catch(e){console.error(e)}
  if(typeof flowApply==='function')flowApply(page);
  if(typeof fabShow==='function')fabShow();
  try{renderScopeNote(ym(view))}catch(e){}
  showSample();
  toTop();
}
const showSample=()=>{if(typeof renderSample==='function')try{renderSample()}catch(e){console.error(e)}};
function go(p){if(location.hash!=='#'+p)location.hash=p;else showPage(p)}
$('t-budget').onclick=()=>{flowSec.budget='overview';go('budget')};
$('t-cal').onclick=()=>{flowSec.calendar=null;go('calendar')};
addEventListener('hashchange',()=>showPage(location.hash.slice(1)));

function openSettings(){syncFields();renderAccount();setSec(null);$('settings').hidden=false}
function closeSettings(){syncFields();$('settings').hidden=true}
$('gear').onclick=openSettings;$('close').onclick=closeSettings;$('done').onclick=closeSettings;

/* ---------- settings sections ---------- */
/* drawn, where no emoji says it: the split in the buckets' own colors, a coin cut in two, two people, an envelope, a file to download */
const drawn=b=>()=>{const t=document.createElement('template');t.innerHTML='<svg class="planico" viewBox="0 0 32 32" aria-hidden="true">'+b+'</svg>';return t.content.firstChild};
const SI={
  split:drawn('<path d="M16 16L16.00 3.50A12.5 12.5 0 0 1 16.00 28.50Z" style="fill:var(--fixed)"/><path d="M16 16L16.00 28.50A12.5 12.5 0 0 1 4.11 12.14Z" style="fill:var(--spend)"/><path d="M16 16L4.11 12.14A12.5 12.5 0 0 1 8.65 5.89Z" style="fill:var(--save)"/><path d="M16 16L8.65 5.89A12.5 12.5 0 0 1 16.00 3.50Z" style="fill:var(--inv)"/><g stroke="#fff" stroke-width="1.5"><path d="M16 16L16.00 3.50"/><path d="M16 16L16.00 28.50"/><path d="M16 16L4.11 12.14"/><path d="M16 16L8.65 5.89"/></g>'),
  fair:drawn('<g transform="translate(-1.7 1.1) rotate(-7 16 16)"><path d="M15.4 4A12 12 0 0 0 15.4 28Z" fill="#f5b82e" stroke="#b97d0b" stroke-width="1.4" stroke-linejoin="round"/><path d="M15.4 11C13.4 11.2 12.4 12.2 12.4 13.5 12.4 15 13.7 15.6 15.4 16M12.2 19.2C12.8 20.4 13.9 21.1 15.4 21.2" fill="none" stroke="#8a5a05" stroke-width="2" stroke-linecap="round"/></g><g transform="translate(1.7 -1.1) rotate(-7 16 16)"><path d="M16.6 4A12 12 0 0 1 16.6 28Z" fill="#ffd05a" stroke="#b97d0b" stroke-width="1.4" stroke-linejoin="round"/><path d="M16.6 11C18.1 11.1 19.2 11.8 19.7 12.9M16.6 16.3C18.5 16.7 19.8 17.3 19.8 18.7 19.8 20.1 18.6 21.1 16.6 21.2" fill="none" stroke="#8a5a05" stroke-width="2" stroke-linecap="round"/></g>'),
  people:drawn('<circle cx="21.8" cy="10.4" r="3.7049999999999996" fill="#e58a3a"/><path d="M15.150000000000002 22.75C15.150000000000002 18.0 18.0 15.719999999999999 21.8 15.719999999999999S28.45 18.0 28.45 22.75Z" fill="#e58a3a"/><g stroke="#fff" stroke-width="1.5" paint-order="stroke"><circle cx="12" cy="9.6" r="4.992" fill="#4a7fe0"/><path d="M3.039999999999999 26.240000000000002C3.039999999999999 19.84 6.88 16.768 12 16.768S20.96 19.84 20.96 26.240000000000002Z" fill="#4a7fe0"/></g>'),
  budgets:drawn('<rect x="7.5" y="3" width="17" height="14" rx="1.8" fill="#4bb56f"/><circle cx="16" cy="9" r="3.1" fill="#dff5e5"/><path d="M2.5 12.6L16 21.6 29.5 12.6V26.6A2.4 2.4 0 0 1 27.1 29H4.9A2.4 2.4 0 0 1 2.5 26.6Z" fill="#f2b84b"/><path d="M3.3 28.3L12.6 19.4M28.7 28.3L19.4 19.4" stroke="#c98a1e" stroke-width="1.5" stroke-linecap="round" fill="none"/><path d="M2.5 12.6L16 21.6 29.5 12.6" stroke="#c98a1e" stroke-width="1.5" stroke-linejoin="round" fill="none"/>'),
  data:drawn('<path d="M7 2.5H18.5L25.5 9.5V26A2.5 2.5 0 0 1 23 28.5H7A2.5 2.5 0 0 1 4.5 26V5A2.5 2.5 0 0 1 7 2.5Z" fill="#fff" stroke="#8b9bb0" stroke-width="1.4"/><path d="M18.5 2.5V7.6A1.9 1.9 0 0 0 20.4 9.5H25.5Z" fill="#c9d4e3" stroke="#8b9bb0" stroke-width="1.4" stroke-linejoin="round"/><path d="M8.5 12.5H17M8.5 16.5H14" stroke="#a9b6c8" stroke-width="1.8" stroke-linecap="round"/><circle cx="22.6" cy="22.6" r="7.2" fill="#22a55a" stroke="#fff" stroke-width="1.5"/><path d="M22.6 18.6V26M19.5 23.2L22.6 26.3 25.7 23.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>')
};
const SECS=[
  {k:'split',g:'Your budget',ic:SI.split,n:'Budget split',el:()=>[$('ptot')&&$('ptot').parentElement,$('preview')&&$('preview').parentElement]},
  {k:'people',g:'Your budget',ic:SI.people,n:'People',el:()=>$('people-list')&&$('people-list').parentElement},
  {k:'account',g:'Your budget',ic:'🤝',n:'Share',el:()=>$('acct')},
  {k:'fair',g:'Your budget',ic:SI.fair,n:'Shared split',el:()=>$('faircard'),ok:()=>!solo()},
  {k:'budgets',g:'Your budget',ic:SI.budgets,n:'Budgets',el:()=>$('budgetscard'),ok:()=>typeof budgetsAvailable!=='function'||budgetsAvailable()},
  {k:'remind',g:'Reminders and look',ic:'⏰',n:'Reminders',el:()=>$('remcard')},
  {k:'instant',g:'Reminders and look',ic:'🔔',n:'Instant alerts',el:()=>$('instcard'),ok:()=>typeof instantOn==='function'&&instantOn()},
  {k:'look',g:'Reminders and look',ic:'🎨',n:'Layout',el:()=>$('layoutcard')},
  {k:'faq',g:'Help and data',ic:'❓',n:'FAQ',el:()=>$('faqcard')},
  {k:'help',g:'Help and data',ic:'🛟',n:'Help',el:()=>$('helpcard')},
  {k:'safe',g:'Help and data',ic:'🔐',n:'Privacy & security',el:()=>$('safecard')},
  {k:'data',g:'Help and data',ic:SI.data,n:'Export',el:()=>$('datacard')},
  {k:'premium',g:'Help and data',ic:'💎',n:'Premium',el:()=>$('premcard'),ok:()=>typeof premOn==='function'&&premOn()}
];
const secEls=s=>[].concat(s.el()||[]).filter(Boolean);
const secOn=s=>secEls(s).length>0&&(!s.ok||s.ok());
(function(){
  const sh=document.querySelector('#settings .sh');
  const hub=h('div',{id:'sethub',class:'seg plantabs big hub'});
  const back=h('button',{type:'button',class:'txtb',id:'setback',onclick:()=>setSec(null)},'\u2039 All settings');
  sh.after(hub);hub.after(back);
})();
function renderSetHub(){
  let g='';$('sethub').replaceChildren(...SECS.filter(secOn).flatMap(s=>[...(s.g===g?[]:[h('div',{class:'lbl set-g'},g=s.g)]),h('button',{type:'button','data-s':s.k,onclick:()=>setSec(s.k)},h('span',{class:'pi'},typeof s.ic==='function'?s.ic():s.ic),h('span',{},s.n))]));
  let who=$('setwho');if(!who){who=h('div',{id:'setwho',style:'background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin:14px 0'});$('sethub').after(who)}
  who.hidden=!budgetsAvailable();
  if(!who.hidden)who.replaceChildren(h('div',{style:'font-size:14px;overflow-wrap:anywhere;margin-bottom:10px'},'Signed in as ',h('b',{},authUser.email||authUser.name)),
    h('button',{type:'button',class:'txtb gwide',onclick:()=>{$('settings').hidden=true;backend.signOut()}},'Sign out or switch accounts'));
}
function setSec(k){
  const st=$('settings'),sec=SECS.find(s=>s.k===k&&secOn(s));
  SECS.forEach(s=>secEls(s).forEach(e=>e.classList.toggle('on',!!sec&&s.k===sec.k)));
  st.classList.toggle('sec-open',!!sec);
  st.querySelector('.sh h2').textContent=sec?sec.n:'Settings';
  if(!sec)renderSetHub();else if($('setwho'))$('setwho').hidden=true;
  const sheet=st.querySelector('.sheet');if(sheet)sheet.scrollTop=0;
}

$('settings').addEventListener('click',e=>{if(e.target===$('settings'))closeSettings()});

/* ---------- wiring ---------- */
$('prev').onclick=()=>{view=new Date(view.getFullYear(),view.getMonth()-1,1);selDay=null;render()};
$('next').onclick=()=>{view=new Date(view.getFullYear(),view.getMonth()+1,1);selDay=null;render()};
$('today').onclick=()=>{const t=new Date();view=new Date(t.getFullYear(),t.getMonth(),1);selDay=null;render()};
$('clearday').onclick=()=>{selDay=null;render()};

const PIDS=[['p-fixed','pFixed'],['p-spend','pSpend'],['p-save','pSave'],['p-invest','pInvest']];
function readPcts(){return PIDS.map(([id])=>parseFloat($(id).value))}
function checkPcts(){
  const v=readPcts(),ok=v.every(x=>isFinite(x)&&x>=0&&x<=100),sum=v.reduce((a,b)=>a+(isFinite(b)?b:0),0);
  const el=$('ptot');
  if(ok&&Math.abs(sum-100)<1e-6){el.className='ptot ok';el.textContent='Total 100% ✓';return v}
  el.className='ptot over';el.textContent='Total '+(Math.round(sum*100)/100)+'%: must add up to 100% to save.';return null;
}
PIDS.forEach(([id])=>{
  $(id).addEventListener('input',checkPcts);
  $(id).addEventListener('change',()=>{
    const v=checkPcts();if(!v)return;
    const o={};PIDS.forEach(([,f],i)=>o[f]=v[i]);setCfg(o);
  });
});
$('f-who').addEventListener('change',()=>{if($('f-who').value==='shared')return;me=$('f-who').value;try{localStorage.setItem('b5030-me',me)}catch(e){}});

$('f-date').value=ymd(new Date());
let fPayTouched=false;
/* the payoff choice only shows when there is a payoff, and follows the name until it is changed by hand */
function fillPay(){
  const s=$('f-pay'),has=Object.keys(state.payoffs).length>0;s.hidden=!has;
  if(document.activeElement===s)return;
  const keep=s.value,n=paySelect(fPayTouched?keep:guessPay($('f-name').value));
  s.replaceChildren(...n.childNodes);s.value=fPayTouched&&state.payoffs[keep]?keep:fPayTouched?'':guessPay($('f-name').value);
}
$('f-pay').addEventListener('change',()=>{fPayTouched=true});
$('f-name').addEventListener('input',fillPay);
const fSplit=splitLine($('f-who'),()=>parseMoney($('f-amt').value)||0);
$('f-who').after(fSplit.el);$('f-amt').addEventListener('input',()=>fSplit.redraw());
$('form').addEventListener('submit',ev=>{
  ev.preventDefault();
  const c=parseMoney($('f-amt').value),date=$('f-date').value||ymd(new Date());
  if(isNaN(c)||c<=0){$('err').textContent=unclear($('f-amt').value)?UNCLEAR:'Enter an amount greater than 0.';return}
  if(fSplit.bad()){$('err').textContent='The split must add up to 100%.';return}
  $('err').textContent='';
  const e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),
    name:($('f-name').value.trim()||'Expense').slice(0,80),cents:c,group:$('f-group').value,
    who:$('f-who').value,date,created:Date.now()};
  const tg=cleanTag($('f-tag').value);if(tg)e.tag=tg;
  stampSplit(e,fSplit.own());
  setPay(e,$('f-pay').value);
  const [yy,mm]=date.split('-').map(Number);
  view=new Date(yy,mm-1,1);
  setGroup(e,$('f-group').value);fGoal.put(e);const rep=repeatChange(e,fRep.on(),fSplit.own(),fRep.wk());
  addExpense(e);toast((e.group==='save'||e.group==='invest'?'Added':'Expense added')+payNote(e)+goalNote(e));if(rep)rep();fRep.set(false);fGrpSet=false;$('f-group').value='spend';fGoal.draw('');
  fPayTouched=false;$('f-name').value='';$('f-amt').value='';$('f-tag').value='';fTag.draw();fSplit.reset();
  if(flowSec.budget==='add')flowOpen('budget','overview');
});

function syncFields(){
  const c=state.cfg,set=(id,v)=>{if(document.activeElement!==$(id))$(id).value=v};
  buildPeopleUI();
  const sset=(id,v)=>{if($(id))set(id,v)};
  people().forEach(p=>{sset('name-'+p.id,p.name);sset('income-'+p.id,p.income?(p.income/100).toFixed(2):'')});
  document.querySelectorAll('#people-list .pc').forEach(pc=>{const w=pc.querySelector('.who');if(w){w.textContent=ini(pc.dataset.id)}});
  PIDS.forEach(([id,f])=>set(id,c[f]));
  checkPcts();
}

/* ---------- drawn icons ---------- */
function svgIcon(cls,...parts){
  const mk=(t,a,tx)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',t);Object.entries(a).forEach(([k,v])=>e.setAttribute(k,v));if(tx!=null)e.textContent=tx;return e};
  const s=mk('svg',{viewBox:'0 0 32 32',class:'dicon '+cls,'aria-hidden':'true'});s.append(...parts.map(p=>mk(...p)));return s;
}
const plusIcon=()=>svgIcon('plusico',['path',{d:'M16 5v22M5 16h22'}]);
/* today's month and day, from the clock and time zone of the person's device */
const calIcon=()=>{const t=new Date();return svgIcon('calico',['rect',{x:2,y:2,width:28,height:28,rx:6,class:'pg'}],['path',{d:'M2 12V8a6 6 0 0 1 6-6h16a6 6 0 0 1 6 6v4z',class:'hd'}],
  ['text',{x:16,y:10,class:'mo'},MONTHS[t.getMonth()].slice(0,3).toUpperCase()],['text',{x:16,y:26.5,class:'dy'},t.getDate()])};
/* a credit score dial, red to green, with the needle in the good end */
const creditIcon=()=>svgIcon('dialico',['path',{d:'M4.50 20.00A11.5 11.5 0 0 1 7.32 12.46',stroke:'#e5484d','stroke-width':5,fill:'none'}],['path',{d:'M8.01 11.73A11.5 11.5 0 0 1 15.40 8.52',stroke:'#f59e0b','stroke-width':5,fill:'none'}],['path',{d:'M16.60 8.52A11.5 11.5 0 0 1 23.99 11.73',stroke:'#facc15','stroke-width':5,fill:'none'}],['path',{d:'M24.68 12.46A11.5 11.5 0 0 1 27.50 20.00',stroke:'#22a55a','stroke-width':5,fill:'none'}],['path',{d:'M16 20L23.09 14.46',stroke:'currentColor','stroke-width':2.6,'stroke-linecap':'round',fill:'none'}],['circle',{cx:16,cy:20,r:2.6,fill:'currentColor'}]);
let iconDay=ymd(new Date());
$('t-cal').prepend(calIcon());
function checkDay(){const d=ymd(new Date());if(d===iconDay)return;iconDay=d;document.querySelectorAll('.calico').forEach(e=>e.replaceWith(calIcon()))}
setInterval(checkDay,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay()});

/* ---------- automatic month rollover ---------- */
realKey=ym(new Date());
function checkRollover(){
  const k=ym(new Date());
  if(k===realKey)return;
  realKey=k;
  const t=new Date();view=new Date(t.getFullYear(),t.getMonth(),1);selDay=null;
  $('f-date').value=ymd(t);
  render();
}
setInterval(checkRollover,60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkRollover()});

/* ---------- accounts & live sync ---------- */
let backend=null,authUser=null,activeHid=null,houseList=[],houseName='',pendingHid=null,pendingInit=null,bootstrapping=false;
let unsubs=[],unsubHouses=null,whoShown=false,linkApplied=false;
/* everyone has an account now. A budget someone started without one is still on their phone: phoneData (share.js) finds it and offerPhone brings it in. */
const localOnly=()=>false;
const fmtCode=c=>(c||'').replace(/(.{5})(?=.)/g,'$1-');
const cleanCode=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
(function(){try{const u=new URL(location.href),j=u.searchParams.get('join');if(j){localStorage.setItem('cc-join',cleanCode(j));u.searchParams.delete('join');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}})();
/* a link to the app itself, with no budget attached: opens on "create account" */
let startNew=false;
(function(){try{const u=new URL(location.href);if(u.searchParams.has('new')){startNew=true;localStorage.removeItem('cc-join');u.searchParams.delete('new');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}})();
let resetToken=null;
(function(){try{const u=new URL(location.href),t=u.searchParams.get('token');if(t&&u.searchParams.get('reset')){resetToken=t;u.searchParams.delete('token');u.searchParams.delete('reset');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}})();
function takeJoin(){let j=null;try{j=localStorage.getItem('cc-join');localStorage.removeItem('cc-join')}catch(e){}return j&&j.length>=6?j:null}
const emptyState=()=>({cfg:normCfg({}),expenses:{},goals:{},payoffs:{}});

function setStatus(){
  const el=$('status');
  if(DEMO)el.textContent='Test version. Sample data only, nothing is saved.';
  else if(!backend||localOnly())el.textContent='Saved on this device only';
  else if(backend.pending&&backend.pending())el.textContent=navigator.onLine?'Saving\u2026 your changes are kept on this phone until they go through.':'Offline. Your changes are kept on this phone and will save when you reconnect.';
  else if(!navigator.onLine)el.textContent='Offline. Changes sync when you reconnect.';
  else if(activeHid)el.textContent='All changes saved'+(houseName?' \u00b7 '+houseName:'');
  else el.textContent='';
}
addEventListener('online',setStatus);addEventListener('offline',setStatus);

function authMsg(e){
  const c=(e&&e.code)||'';
  if(/invalid-credential|wrong-password|user-not-found/.test(c))return 'Incorrect email or password.';
  if(/email-already-in-use/.test(c))return 'That email already has an account. Try signing in.';
  if(/weak-password/.test(c))return 'Use a password with at least 6 characters.';
  if(/invalid-email/.test(c))return 'That email address doesn\u2019t look right.';
  if(/network/.test(c))return 'No connection. Check your internet and try again.';
  if(/EMAIL_NOT_VERIFIED/.test(c))return 'Confirm your email first. You can do that in Settings.';
  if(/OTP_EXPIRED/.test(c))return 'That code has expired. Send a new one.';
  if(/INVALID_OTP/.test(c))return 'That code isn\u2019t right. Check the newest email.';
  if(/TOO_MANY_ATTEMPTS/.test(c))return 'Too many tries. Send a new code.';
  if(/too-many-requests/.test(c))return 'Too many attempts. Wait a minute and try again.';
  if(/popup-closed|cancelled-popup/.test(c))return '';
  return (e&&e.message)||'Something went wrong. Try again.';
}

/* ----- full-screen gate: sign in, create/join a budget, who are you ----- */
let resetFirst=false;   // a password reset link was opened while signed in: no other screen may cover or close it
function showGate(...kids){
  if(resetFirst&&kids[0]!==resetFirst)return;
  $('gatebox').classList.toggle('hero',!!kids[0]&&kids[0].classList.contains('hello'));
  $('gatebox').replaceChildren(
    h('div',{class:'gbrand'},h('img',{src:'icons/icon.svg',width:'44',height:'44',alt:''}),h('b',{},'Sown'),h('span',{},'Small habits grow.')),
    ...kids.filter(Boolean));
  $('gate').hidden=false;
}
function hideGate(){if(resetFirst)return;$('gate').hidden=true}
const gBtn=(label,fn,cls)=>h('button',{type:'button',class:cls||'addbtn',onclick:fn},label);
const gLink=(label,fn)=>h('button',{type:'button',class:'link',style:'display:block;margin:10px auto 0',onclick:fn},label);

function gateAuth(mode,msg){
  const up=mode==='up';let inv=false;try{inv=!!localStorage.getItem('cc-join')}catch(e){}
  const name=h('input',{placeholder:'Your name',autocomplete:'name',maxlength:'30'});
  const email=h('input',{type:'email',placeholder:'Email',autocomplete:'email',autocapitalize:'none'});
  const pw=h('input',{type:'password',placeholder:up?'Password (8+ characters)':'Password',autocomplete:up?'new-password':'current-password'});
  const err=h('div',{class:'err',style:'min-height:20px;margin:6px 0'},msg||'');
  const submit=h('button',{type:'submit',class:'addbtn',style:'width:100%'},up?'Create account':'Sign in');
  const form=h('form',{class:'gform',onsubmit:async ev=>{
    ev.preventDefault();err.textContent='';submit.disabled=true;submit.textContent=up?'Creating your account\u2026':'Signing in\u2026';
    try{
      if(up){justSent=email.value.trim().toLowerCase();await backend.signUp(name.value.trim()||email.value.split('@')[0],email.value.trim(),pw.value)}
      else await backend.signIn(email.value.trim(),pw.value);
    }catch(e){
      if(e.code==='NOT_IN_US'){justSent='';gateNotUS();return}
      if(e.code==='EMAIL_NOT_VERIFIED'){gateConfirm(email.value.trim(),{pw:pw.value});return}
      justSent='';err.textContent=authMsg(e);submit.disabled=false;submit.textContent=up?'Create account':'Sign in'}
  }},up?name:null,email,pw,err,submit);
  const kids=[h('h2',{class:'hello'},inv?'You\u2019re invited to share a budget':up?'Create your account':'Welcome back'),
    h('p',{class:'gmute'},inv?(up?'Create your account and you\u2019ll go straight into it.':'Sign in and you\u2019ll go straight into it. New here? Create an account below.'):up?'One account per person. You can share a budget with others after you sign up.':'Sign in to see your budget on this device.'),
    form];
  if(backend.google)kids.push(h('div',{class:'gor'},'or'),
    gBtn('Continue with Google',async()=>{try{await backend.signInGoogle()}catch(e){err.textContent=authMsg(e)}},'txtb gwide'));
  if(!up)kids.push(gLink('Forgot password?',async()=>{
    if(!email.value.trim()){err.textContent='Enter your email above first.';return}
    try{await backend.resetPassword(email.value.trim());err.textContent='If that account exists, a reset email is on its way.'}catch(e){err.textContent=authMsg(e)}
  }));
  const had=phoneWaiting();if(had)kids.splice(2,0,had);
  if(up)kids.splice(had?4:3,0,h('p',{class:'gmute',style:'font-size:12px;margin:8px 0 0'},'By creating an account you agree to the ',h('a',{href:'privacy.html',target:'_blank',rel:'noopener'},'Privacy Policy'),'.'));
  kids.push(inv?h('div',{style:'margin-top:12px'},gBtn(up?'I already have an account':'Create an account',()=>gateAuth(up?'in':'up'),'txtb gwide')):h('div',{style:'margin-top:12px'},gBtn(up?'Already have an account? Sign in':'New here? Create an account',()=>gateAuth(up?'in':'up'),'txtb gwide')));
  kids.push(h('button',{type:'button',class:'link safelink',onclick:showSafe},'\u{1F512} Encrypted. We don\u2019t sell your data. See how we protect it'));
  kids.push(h('div',{style:'text-align:center;margin-top:10px;font-size:12px'},h('a',{href:'privacy.html',target:'_blank',rel:'noopener',style:'color:var(--mute)'},'Privacy Policy')));
  showGate(...kids);
  if(up&&backend.inUS)backend.inUS().then(ok=>{if(!ok&&form.isConnected)gateNotUS()}).catch(()=>{});   // say so before they fill it in
}
/* the first thing someone new sees: what Sown does, with a made-up month, before it asks for anything */
function gateIntro(){
  const pay=420000,split=[50,30,10,10];
  showGate(h('h2',{class:'hello intro'},'Type in your pay.',h('br'),' See where it could go.'),
    h('p',{class:'gmute'},'Sown splits your month into four simple parts, then you log what you spend as you go. No bank connection needed.'),
    h('div',{class:'gcard gsplit'},h('div',{class:'gs-top'},h('span',{},'Example: monthly take-home pay'),h('b',{},fmt(pay).replace('.00',''))),
      ...GROUPS.map((g,i)=>h('div',{class:'gs-row'},h('span',{},g.n),h('b',{},fmt(pay*split[i]/100).replace('.00','')),h('div',{class:'bar'},h('i',{style:'width:'+split[i]+'%;background:'+g.c}))))),
    gBtn('Create an account',()=>gateAuth('up'),'addbtn gwide'),
    h('div',{style:'margin-top:10px'},gBtn('I already have an account',()=>gateAuth('in'),'txtb gwide')),
    h('button',{type:'button',class:'link safelink',onclick:showSafe},'\u{1F512} Encrypted. We don\u2019t sell your data. See how we protect it'),
    h('div',{style:'text-align:center;margin-top:10px;font-size:12px'},h('a',{href:'privacy.html',target:'_blank',rel:'noopener',style:'color:var(--mute)'},'Privacy Policy')));
}
/* new accounts are only for the US. Signing in works as usual */
function gateNotUS(){
  showGate(h('h2',{},'Sown is only in the US for now'),
    h('p',{class:'gmute'},'It looks like you\u2019re outside the United States, so you can\u2019t create an account here. If you already have one, you can still sign in.'),
    h('p',{class:'gmute'},'In the US? Turn off your VPN if you use one, then try again. Still stuck? Write to '+SUPPORT+'.'),
    gBtn('Sign in',()=>gateAuth('in')),gLink('Try again',()=>gateAuth('up')));
}

/* ---------- confirming your email with a code ---------- */
/* Off until config.js has a date in confirmEmail. Accounts made from that day on confirm before they start; older ones are only asked, in Settings. */
const CONFIRM=(window.COMMON_CENTS_CONFIG||{}).confirmEmail||'';
const unconfirmed=u=>!!CONFIRM&&!!u&&u.ok===false;
const mustConfirm=u=>unconfirmed(u)&&!!u.since&&new Date(u.since)>=new Date(CONFIRM);
let justSent='',held=false;   // justSent: the address a code went to during sign-up. held: signed in, waiting for the code
function gateConfirm(email,opt={}){
  const code=h('input',{inputmode:'numeric',autocomplete:'one-time-code',maxlength:'8',placeholder:'Code from the email','aria-label':'Code from the email',style:'letter-spacing:.12em'});
  const err=h('div',{class:'err',role:'alert',style:'min-height:20px;margin:6px 0'}),note=h('p',{class:'gmute'},'Enter the code we sent to ',h('b',{},email),'. It works for 5 minutes. Check your spam folder too.');
  const go_=h('button',{type:'submit',class:'addbtn',style:'width:100%'},'Confirm');
  let t=null;const wait=()=>{let n=30;again.disabled=true;clearInterval(t);const tick=()=>{again.textContent=n>0?'Send a new code ('+n+')':'Send a new code';if(n--<=0){clearInterval(t);again.disabled=false}};tick();t=setInterval(tick,1000)};
  const send=async()=>{err.textContent='';wait();try{await backend.sendCode(email)}catch(e){clearInterval(t);again.disabled=false;again.textContent='Send a new code';err.textContent=authMsg(e)}};
  const again=gLink('Send a new code',send);
  const form=h('form',{class:'gform',onsubmit:async ev=>{
    ev.preventDefault();err.textContent='';const c=code.value.replace(/\D/g,'');
    if(c.length<4){err.textContent='Enter the code from the email.';return}
    go_.disabled=true;go_.textContent='Checking\u2026';
    try{await backend.confirmEmail(email,c,opt.pw);clearInterval(t);if(opt.later){hideGate();renderAccount()}toast('Your email is confirmed')}
    catch(e){err.textContent=authMsg(e);go_.disabled=false;go_.textContent='Confirm'}
  }},code,err,go_);
  const other=async()=>{clearInterval(t);if(authUser)await backend.undoSignUp();gateAuth('up')};
  showGate(h('h2',{},'Confirm your email'),note,form,again,opt.later?gLink('Not now',()=>{clearInterval(t);hideGate()}):gLink('Use a different email',other),
    opt.later?h('p',{class:'gmute',style:'font-size:12px'},'Not your address? Write to '+SUPPORT+' and we will help.'):authUser?gLink('Sign out',()=>backend.signOut()):gLink('Back to sign in',()=>gateAuth('in')));
  if(justSent===email.toLowerCase())wait();else send();
  justSent='';
}
function gateReset(token,signedIn){
  const on=()=>location.replace(location.pathname);
  const pw=h('input',{type:'password',placeholder:'New password (8+ characters)',autocomplete:'new-password'});
  const err=h('div',{class:'err',style:'min-height:20px;margin:6px 0'});
  const go_=h('button',{type:'submit',class:'addbtn',style:'width:100%'},'Save new password');
  const head=h('h2',{},'Choose a new password');if(signedIn)resetFirst=head;
  showGate(head,h('form',{class:'gform',onsubmit:async ev=>{
    ev.preventDefault();err.textContent='';
    if(pw.value.length<8){err.textContent='Use at least 8 characters.';return}
    go_.disabled=true;
    try{await backend.completeReset(token,pw.value);
      if(!signedIn)return gateAuth('in','Password changed. Sign in with your new password.');
      const d=resetFirst=h('h2',{},'Password changed');showGate(d,h('p',{class:'gmute'},'If you use Sown from your Home Screen, open it there and sign in with the new password.'),gBtn('Continue',on))}
    catch(e){err.textContent=authMsg(e);go_.disabled=false}
  }},pw,err,go_),gLink(signedIn?'Keep my current password':'Back to sign in',()=>signedIn?on():gateAuth('in')));
}
function gateWelcome(){
  const canCancel=!!activeHid,code=codeInput(),jerr=h('div',{class:'err',style:'min-height:18px'});
  const join=gBtn('Join budget',()=>joinWith(code.value,jerr,join));
  const bname=h('input',{placeholder:'Budget name (e.g. Lake house)',maxlength:'30'}),cerr=h('div',{class:'err',style:'min-height:18px'});
  const create=gBtn('Create an empty budget',async()=>{
    cerr.textContent='';create.disabled=true;
    try{pendingInit={personal:false};const id=await backend.createHousehold(authUser.uid,bname.value.trim()||'New budget');switchTo(id)}
    catch(e){cerr.textContent=authMsg(e);create.disabled=false}
  },'txtb');
  showGate(
    h('h2',{},'Join a budget'),
    h('p',{class:'gmute'},'Enter the code from the person you budget with. You\u2019ll both see and edit the same budget.'),
    h('div',{class:'gcard'},h('div',{class:'lbl'},'Their code'),code,jerr,join),
    h('div',{class:'gcard'},h('div',{class:'lbl'},'Or keep something separate'),bname,cerr,create),
    canCancel?gLink('Cancel',hideGate):gLink('Sign out',()=>backend.signOut()));
}

function gateChoose(){
  const canCancel=!!activeHid;
  showGate(
    h('h2',{},'Choose a budget'),
    h('div',{},houseList.map(x=>h('button',{type:'button',class:'gpick',onclick:()=>switchTo(x.id)},
      h('b',{},x.name),h('span',{class:'gmute'},x.count+(x.count===1?' person':' people'))))),
    gBtn('+ Create or join another',gateWelcome,'txtb gwide'),
    canCancel?gLink('Cancel',hideGate):null,
    gLink('Sign out',()=>backend.signOut()));
}

function autoAddMe(){
  // your own private budget has one person: that is you, never someone new
  if(activeHid===homeOf()&&people().length===1&&!Object.values(state.cfg.links||{}).includes(people()[0].id)){
    const id=people()[0].id;setCfg({links:{...(state.cfg.links||{}),[authUser.uid]:id}});
    me=id;try{localStorage.setItem('b5030-me',id)}catch(e){}renderWhoSelects();$('f-who').value=id;return;
  }
  const base=(authUser.name||'Me').slice(0,17);let n=base,i=2;while(people().some(p=>p.name===n))n=base+' '+(i++);
  const pid='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,4);
  setCfg({people:[...people(),{id:pid,name:n,income:0}],links:{...(state.cfg.links||{}),[authUser.uid]:pid}});
  me=pid;try{localStorage.setItem('b5030-me',pid)}catch(e){}
  renderWhoSelects();$('f-who').value=pid;
}
function gateWho(){
  const nmI=h('input',{placeholder:'Your name',maxlength:'20'});
  const link=(pid,extra)=>{
    setCfg({...(extra||{}),links:{...(state.cfg.links||{}),[authUser.uid]:pid}});
    me=pid;try{localStorage.setItem('b5030-me',pid)}catch(e){}
    renderWhoSelects();$('f-who').value=pid;hideGate();setTimeout(askBring,400);
  };
  const taken=new Set(Object.values(state.cfg.links||{})),free=people().filter(p=>!taken.has(p.id));
  showGate(
    h('h2',{},'Which person are you?'),
    h('p',{class:'gmute'},'Pick yourself in this budget so your expenses are tagged to you.'),
    h('div',{},free.map(p=>h('button',{type:'button',class:'gpick',onclick:()=>link(p.id)},h('b',{},'I\u2019m '+p.name)))),
    h('div',{class:'gcard'},h('div',{class:'lbl'},'I\u2019m someone new'),nmI,
      gBtn('Add me',()=>{
        const n=nmI.value.trim();if(!n){nmI.focus();return}
        const pid='p'+Date.now().toString(36);
        link(pid,{people:[...people(),{id:pid,name:n.slice(0,20),income:0}]});
      })));
}


/* ---------- edit budgets (rename / delete) ---------- */
let editingBudget=null;
function budgetsAvailable(){return !!backend&&!localOnly()&&!!authUser&&!!activeHid}
function canDelete(x){return x.count<=1}
function renameBudget(x,name){
  const n=(name||'').trim().slice(0,30);editingBudget=null;
  if(!n||n===x.name){renderBudgets();return}
  backend.renameHousehold(x.id,n).catch(fail);
  x.name=n;if(x.id===activeHid){houseName=n}renderBudgets();renderAccount();
}
function deleteBudget(x){leaveSheet(x)}
function renderBudgets(){
  let box=$('budgetscard');
  if(!box){box=h('div',{class:'card',id:'budgetscard'});$('acct').after(box)}
  if(!budgetsAvailable()){box.replaceChildren();return}
  if(editingBudget&&typingIn(box))return;
  box.replaceChildren(h('div',{class:'lbl',style:'margin-bottom:8px'},'Your budgets'),
    ...houseList.map(x=>{
      if(editingBudget===x.id){
        const inp=h('input',{value:x.name,maxlength:'30','aria-label':'Budget name',onkeydown:e=>{if(e.key==='Enter')renameBudget(x,inp.value);if(e.key==='Escape'){editingBudget=null;renderBudgets()}}});
        setTimeout(()=>{inp.focus();inp.select()},0);
        return h('div',{class:'brow'},h('div',{class:'bedit'},inp,h('button',{type:'button',class:'addbtn',style:'padding:0 14px;height:40px',onclick:()=>renameBudget(x,inp.value)},'Save'),h('button',{type:'button',class:'txtb',style:'height:40px',onclick:()=>{editingBudget=null;renderBudgets()}},'Cancel')));
      }
      return h('div',{class:'brow'},
        h('button',{type:'button',class:'bpick'+(x.id===activeHid?' on':''),onclick:()=>{$('settings').hidden=true;switchTo(x.id)}},
          h('b',{},x.name+(x.id===activeHid?' \u2713':'')),h('span',{class:'gmute'},x.count+(x.count===1?' person':' people')+(x.id===homeOf()?' \u00b7 yours':''))),
        h('button',{type:'button',class:'ib','aria-label':'Rename '+x.name,onclick:()=>{editingBudget=x.id;renderBudgets()}},'\u270f\ufe0f'),
        h('button',{type:'button',class:'ib','aria-label':(canDelete(x)?'Delete ':'Leave ')+x.name,onclick:()=>deleteBudget(x)},canDelete(x)||x.id===homeOf()?'\ud83d\uddd1\ufe0f':'\ud83d\udeaa'));
    }),
    h('div',{class:'gact',style:'margin-top:10px'},gBtn('Join or add a budget',()=>{$('settings').hidden=true;gateWelcome()},'txtb')));
}

/* ----- budgets (households) ----- */
function teardownHouse(){
  if(wizOv){wizOv.remove();wizOv=null}   // first-time setup belongs to the budget it was opened in
  unsubs.forEach(f=>{try{f&&f()}catch(e){}});unsubs=[];
  dbm=null;cfgReady=false;activeHid=null;houseName='';whoShown=false;linkApplied=false;
  state=emptyState();scope='all';scopeTouched=false;
}
function switchTo(hid){
  $('settings').hidden=true;
  try{localStorage.setItem('cc-hid',hid)}catch(e){}
  if(houseList.some(x=>x.id===hid))enterHousehold(hid);else pendingHid=hid;   // wait for the list to include it
}
function resolveHousehold(){
  if(!houseList.length){
    if(activeHid)teardownHouse();
    render();
    if(pendingHid||bootstrapping)return;
    bootstrapPersonal();return;
  }
  if(pendingHid&&houseList.some(x=>x.id===pendingHid)){const p=pendingHid;pendingHid=null;enterHousehold(p);return}
  let hid=houseList.some(x=>x.id===activeHid)?activeHid:null;
  if(!hid){
    let saved=null;try{saved=localStorage.getItem('cc-hid')}catch(e){}
    hid=houseList.some(x=>x.id===saved)?saved:(houseList.length===1?houseList[0].id:null);
  }
  if(!hid){if(activeHid)teardownHouse();render();gateChoose();return}
  if(hid!==activeHid)enterHousehold(hid);
  else{houseName=(houseList.find(x=>x.id===hid)||{}).name||'';setStatus();renderAccount()}
}
let madeNew=false;
async function createPersonal(){
  const r=backend.ensurePersonal?await backend.ensurePersonal('My budget'):{id:await backend.createHousehold(authUser.uid,'My budget'),isNew:true};
  if(r.isNew)await backend.db(r.id).doc('budgetcfg/main').set(normCfg({people:[{id:'a',name:authUser.name,income:0}],links:{[authUser.uid]:'a'},personal:true}));
  madeNew=!!r.isNew;return r.id;
}
function bootstrapPersonal(){
  bootstrapping=true;
  showGate(h('h2',{},'Setting up your budget\u2026'),h('p',{class:'gmute'},'Just a moment.'));
  createPersonal().then(id=>{askCode=madeNew;switchTo(id);bootstrapping=false})
    .catch(e=>{bootstrapping=false;
      showGate(h('h2',{},'Could not set up'),h('p',{class:'err'},authMsg(e)),gBtn('Try again',bootstrapPersonal),gLink('Sign out',()=>backend.signOut()))});
}
function enterHousehold(hid){
  teardownHouse();
  activeHid=hid;try{localStorage.setItem('cc-hid',hid)}catch(e){}
  houseName=(houseList.find(x=>x.id===hid)||{}).name||'';
  dbm=backend.db(hid);if(backend.focus)backend.focus(hid);
  hideGate();if(askCode){askCode=false;if(hid===homeOf())gateNew()}render();syncFields();setStatus();renderAccount();
  unsubs.push(dbm.doc('budgetcfg/main').onSnapshot(s=>{
    if(!cfgReady&&(s.exists||!s.fromCache)){cfgReady=true;setStatus()}   // the budget's real settings are here
    if(!s.exists&&s.fromCache)return;                                    // nothing known yet: keep waiting, change nothing
    state.cfg=normCfg(s.exists?s.data():{});
    if(!s.exists&&authUser){ // a budget that truly has no settings yet: start it with just you
      const init=pendingInit||{personal:!!(houseList.find(x=>x.id===hid)||{}).personal};pendingInit=null;
      me='a';try{localStorage.setItem('b5030-me','a')}catch(e){}
      setCfg({people:[{id:'a',name:authUser.name,income:0}],links:{[authUser.uid]:'a'},personal:!!init.personal});
      renderWhoSelects();syncFields();return;
    }
    const pid=authUser&&state.cfg.links&&state.cfg.links[authUser.uid];
    if(pid&&person(pid)){
      me=pid;
      if(!linkApplied){linkApplied=true;try{localStorage.setItem('b5030-me',pid)}catch(e){}renderWhoSelects();$('f-who').value=pid}
    }
    syncFields();render();renderAccount();
    const unknown=!(pid&&person(pid));
    if(unknown&&!s.fromCache&&!whoShown&&$('gate').hidden){whoShown=true;const taken=new Set(Object.values(state.cfg.links||{}));if(people().length>1&&people().some(p=>!taken.has(p.id))||(isShared()&&people().some(p=>!taken.has(p.id))))gateWho();else{autoAddMe();setTimeout(askBring,400)}}
    else if(!unknown)askBring();
  }));
  for(const col of ['expenses','goals','payoffs']){
    unsubs.push(dbm.collection(col).onSnapshot(s=>{
      const m={};s.docs.forEach(d=>{const v=d.data();if(v&&v.id)m[v.id]=v});
      state[col]=m;render();
    }));
  }
}
let leaving=false;   // true while this person is leaving a budget themselves
function startHouseholds(){
  if(unsubHouses){try{unsubHouses()}catch(e){}unsubHouses=null}
  unsubHouses=backend.myHouseholds(authUser.uid,list=>{
      const lost=activeHid&&list.length&&list.some(x=>x.owner===authUser.uid)&&!list.some(x=>x.id===activeHid)&&houseList.some(x=>x.id===activeHid&&x.owner!==authUser.uid)&&!leaving?houseNamed(activeHid):'';
      const fresh=lost?list.find(x=>x.owner===authUser.uid&&!x.personal&&!houseList.some(y=>y.id===x.id)):null;   // the copy made when they were taken off
      houseList=list;
      if(fresh)pendingHid=fresh.id;
      else if(lost)setTimeout(()=>toast('You no longer have access to \u201c'+lost+'\u201d. This is your own budget.'),900);
      const j=takeJoin();
      if(j){
        const have=list.find(x=>(x.code||x.id)===j);
        if(have){switchTo(have.id);resolveHousehold();return}
        pendingHid=j;                       // the code, until the server answers with the budget it opens
        (list.length?Promise.resolve():createPersonal()).then(()=>backend.joinHousehold(authUser.uid,j))
          .then(id=>{store('cc-ask',id);if(pendingHid===j)pendingHid=id;if(homeOf())linkHome(id,0);if(houseList.some(x=>x.id===id))resolveHousehold()})
          .catch(e=>{if(pendingHid===j)pendingHid=null;if(/no budget found/i.test(e.message))badInvite=true;else try{localStorage.setItem('cc-join',j)}catch(x){}resolveHousehold()});
        return;
      }
      resolveHousehold();
    },
    ()=>{$('status').textContent='Could not load your budgets. Check your connection.'});
}

/* ----- settings: account & sharing card ----- */
function renderAccount(){
  renderBudgets();renderFaq();renderHelp();renderSafe();renderFair();
  const box=$('acct'),L=t=>h('div',{class:'lbl',style:'margin-bottom:8px'},t);
  if(!backend){
    box.replaceChildren(L('Sync'),h('div',{class:'hint'},
      window.CC_BACKEND_ERROR?'Cloud sync could not load. Check your connection and reload.'
      :'Live sync is off. Your budget is saved on this device only. To share one budget between phones, add your Neon addresses in config.js (see README).'));
    return;
  }
  if(!authUser||!activeHid){box.replaceChildren();return}
  const code=codeFor(activeHid),cbtn=gBtn('Share my code',()=>{const c=codeFor(activeHid);if(c)sendInvite(c,cbtn)}),own=activeHid===homeOf(),links=Object.values(state.cfg.links||{}),on=people().filter(p=>links.includes(p.id)).map(p=>p.name);
  cbtn.style.width='100%';
  box.replaceChildren(...[phoneNote(),
    L('Share this budget'),
    h('div',{class:'invite'},h('span',{class:'lbl'},own?'Your code':'Code for this budget'),h('code',{},code?fmtCode(code):'\u2026')),cbtn,
    isOwner(activeHid)?gBtn('Get a new code',()=>askNewCode(activeHid),'link'):null,
    h('div',{class:'hint',style:'margin-top:8px'},'Whoever joins with this code sees and edits this same budget, live. Nobody can get in without it, so share it only with people you trust.'),
    whoBox(activeHid)||(on.length>1?h('div',{style:'font-size:14px;margin-top:8px'},'Using this budget: ',h('b',{},listOf(on))):null),
    h('div',{style:'font-size:14px;margin-top:12px'},'Signed in as ',h('b',{},authUser.email||authUser.name)),
    unconfirmed(authUser)?h('div',{class:'notice',style:'margin-top:10px'},'This email isn\u2019t confirmed yet. Confirm it so you can always get back in. ',h('button',{type:'button',class:'link',onclick:()=>{$('settings').hidden=true;gateConfirm(authUser.email,{later:true})}},'Confirm my email')):null,
    h('div',{class:'gact',style:'margin-top:10px'},
      gBtn('Enter someone\u2019s code',gateWelcome,'txtb'),
      isShared()?gBtn('Bring in my own expenses',async e=>{const b=e.currentTarget;b.disabled=true;try{const n=await bringMine();toast(n?'Added from your own budget':'Everything is already here')}catch(x){fail()}b.disabled=false},'txtb'):null,
      own?null:gBtn('Leave budget',()=>{const x=houseList.find(x=>x.id===activeHid);if(x)leaveSheet(x)},'link'),
      gBtn('Sign out',()=>{$('settings').hidden=true;backend.signOut()},'link')),...shareAppBox()].filter(Boolean));
}

function render(){try{watchMine()}catch(e){console.error(e)}renderMain();try{renderGame()}catch(e){console.error(e)}try{renderAddons()}catch(e){console.error(e)}}

/* ---------- ranking, levels and the net worth guide ---------- */
/* Net worth percentiles of US families by age of the reference person.
   Source: Federal Reserve Survey of Consumer Finances 2025 (2025 dollars). The Fed publishes medians and means;
   the other percentiles are computed from its public data by third parties, so treat ranks as estimates. */
const PCTS=[10,25,50,75,90,95,99];
const NW={
  all:{lbl:'All US families',v:[210,27900,216100,813000,2538520,4937390,16269700],mean:1231997},
  u35:{lbl:'Under 35',v:[-11700,3100,32820,145090,351200,476501,1591230],mean:135718},
  a35:{lbl:'35 to 44',v:[-840,18000,156000,467520,1233620,2382520,8346100],mean:669312},
  a45:{lbl:'45 to 54',v:[2081,54730,254670,941970,2557390,5219000,14050600],mean:1243609},
  a55:{lbl:'55 to 64',v:[1700,71790,411340,1416200,3457640,7545000,20072200],mean:1871019},
  a65:{lbl:'65 to 74',v:[6530,118105,431900,1312100,3656000,7301050,20499000],mean:1870917},
  a75:{lbl:'75 and older',v:[9380,144060,504600,1417000,4188260,6849500,20337060],mean:1949715}
};
const ageKey=a=>a<35?'u35':a<45?'a35':a<55?'a45':a<65?'a55':a<75?'a65':'a75';
/* returns estimated percentile 1..99 (share of families you are ahead of) */
function pctOf(v,row){
  const xs=row.v;
  if(v<=xs[0])return 5;
  if(v>=xs[xs.length-1])return 99.5;
  for(let i=1;i<xs.length;i++){
    if(v<=xs[i]){const f=(v-xs[i-1])/(xs[i]-xs[i-1]);return PCTS[i-1]+f*(PCTS[i]-PCTS[i-1])}
  }
  return 50;
}
const topLabel=p=>p<=10?'Bottom 10%':p>=99?'Top 1%':'Top '+Math.max(1,Math.round(100-p))+'%';
const money0=n=>(n<0?'-':'')+'$'+Math.abs(Math.round(n)).toLocaleString('en-US');
const myPerson=()=>person(me)||people()[0];

function gameStats(){
  const P=nwPerson(),hasNW=!!(P.age&&(assetsOf(P)||debtsOf(P))),nw=assetsOf(P)-debtsOf(P);
  return{hasNW,nw,pAge:hasNW&&P.age>=18?pctOf(nw,NW[ageKey(P.age)]):null,P};
}
function getLayout(){try{return localStorage.getItem('cc-layout')||'game'}catch(e){return'game'}}
function setLayout(v){try{localStorage.setItem('cc-layout',v)}catch(e){}renderGame();renderLayoutCard()}
function renderLayoutCard(){
  const cur=getLayout(),opt=(v,t,d)=>h('button',{type:'button',class:'gpick',style:v===cur?'border-color:var(--ok)':'',onclick:()=>setLayout(v)},
    h('b',{},t+(v===cur?' \u2713':'')),h('span',{class:'gmute'},d));
  $('layoutcard').replaceChildren(h('div',{class:'lbl',style:'margin-bottom:8px'},'Layout'),
    opt('game','Icons','Pictures on the tabs'),opt('classic','Classic','Words only'),
    h('button',{type:'button',class:'txtb',style:'margin-top:10px;width:100%',onclick:openLooks},'\ud83c\udfa8 Choose a look (colors & layout)'));
}
function renderGame(){
  document.body.classList.toggle('game',getLayout()==='game');
  renderRank(gameStats());
}
const lastFocus=()=>document.activeElement&&document.activeElement.id;
function renderRank(st){
  if($('p-rank').hidden&&!st)return;
  const P=st.P;
  const set=(id,v)=>{const el=$(id);if(el&&document.activeElement!==el)el.value=v};
  set('rk-age',P.age||'');
  {const A=assetsOf(P),Po=payoffsOwed(P);
  $('rk-nw').replaceChildren(...(st.hasNW?[
    h('div',{class:'nwline'},h('span',{},'Assets'),h('b',{},money0(A))),...assetBreakdown(P),
    h('div',{class:'nwline'},h('span',{},'Payoffs (automatic)'),h('b',{},'\u2212'+money0(Po))),
    h('div',{class:'nwline tot'},h('span',{},'Your net worth'),h('b',{style:'color:var(--'+(st.nw>=0?'ok':'bad')+')'},money0(st.nw))),
    h('button',{type:'button',class:'txtb gwide',style:'margin-top:12px',onclick:()=>flowOpen('rank','assets')},'Update asset values')]
   :[h('span',{style:'color:var(--mute)'},'Enter your age, then add assets in the Assets section to see your net worth and ranking.')]));}
  renderShareNW();renderAssets();
  const rk=$('rk-rank');
  if(!st.hasNW||!(P.age>=18)){rk.replaceChildren(h('div',{class:'lbl'},'Your ranking'),h('div',{class:'hint'},'Add your age (18 or older), assets and debts above. Your rank compares you with US families in your age group and with all US families.'));}
  else{
    const k=ageKey(P.age),row=NW[k],pA=st.pAge,pAll=pctOf(st.nw,NW.all);
    const med=row.v[2],diff=st.nw-med;
    const mark=p=>h('div',{class:'rktrack'},h('b',{style:'left:'+Math.min(98,Math.max(2,p))+'%'}));
    rk.replaceChildren(
      h('div',{class:'lbl'},'Your ranking'),
      h('div',{class:'rkrow'},h('div',{style:'color:var(--mute);font-size:13px'},'Among families aged '+row.lbl.toLowerCase()),
        h('div',{class:'rkbig'},topLabel(pA)),mark(pA),
        h('div',{class:'rkscale'},h('span',{},'Lowest'),h('span',{},'Median '+money0(med)),h('span',{},'Highest')),
        h('div',{class:'hint'},'You are '+money0(Math.abs(diff))+(diff>=0?' above':' below')+' the typical net worth for your age.')),
      h('div',{class:'rkrow'},h('div',{style:'color:var(--mute);font-size:13px'},'Among all US families'),
        h('div',{class:'rkbig'},topLabel(pAll)),mark(pAll)),
      h('div',{class:'hint'},'Estimates from the Federal Reserve 2025 Survey of Consumer Finances. Tap the Net worth guide for how it works.'));
  }
  renderTrend(st);
}
function openGuide(){
  blurNow();
  const close=()=>{ov.remove();removeEventListener('keydown',key)};
  const key=e=>{if(e.key==='Escape')close()};
  const rows=['u35','a35','a45','a55','a65','a75','all'].map(k=>{const r=NW[k];return h('tr',{},h('td',{},r.lbl),...[4,3,2,1].map(i=>h('td',{},money0(r.v[i]))))});
  const ov=h('div',{class:'ov',style:'z-index:40',role:'dialog','aria-label':'Net worth guide',onclick:e=>{if(e.target===ov)close()}},
    h('div',{class:'sheet guide'},
      h('div',{class:'sh'},h('h2',{},'Net worth guide'),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:close},'\u2715')),
      h('h3',{},'What is net worth?'),
      h('p',{},'Net worth = everything you own (assets) minus everything you owe (debts). It is a snapshot of where you stand, not what you earn.'),
      h('h3',{},'What to count'),
      h('ul',{},h('li',{},'Assets: bank accounts, savings, investments, retirement accounts, home value, car value, other valuables you could sell.'),
        h('li',{},'Debts: mortgage, car loans, student loans, credit cards, any other balances you owe.')),
      h('h3',{},'How your rank works'),
      h('p',{},'We compare your net worth with US families in your age group. \u201cTop 30%\u201d means about 70 out of 100 families your age have less than you. Ranks are estimates between published benchmarks.'),
      h('h3',{},'US benchmarks by age (2025)'),
      h('table',{},h('tr',{},h('th',{},'Age'),h('th',{},'Top 10%'),h('th',{},'Top 25%'),h('th',{},'Top 50%'),h('th',{},'Top 75%')),...rows),
      h('p',{style:'color:var(--mute);font-size:12px'},'Top 10% = you have more than 9 out of 10 families your age. Top 50% = the median, right in the middle. Each column shows the net worth needed to reach that rank.'),
      h('h3',{},'Good to know'),
      h('ul',{},h('li',{},'Net worth usually grows with age, so compare yourself to your age group, not to everyone.'),
        h('li',{},'Medians are far below averages because a small number of very wealthy families pull the average up.'),
        h('li',{},'Owning a home is often the biggest asset for families. Renters usually rank lower even with similar savings.'),
        h('li',{},'Negative net worth is common early in life (student loans, a new mortgage). The trend matters more than one number.')),
      h('h3',{},'Ways to climb'),
      h('ul',{},h('li',{},'Pay down high-interest debt first.'),h('li',{},'Keep Savings and Investing at or under budget every month.'),h('li',{},'Update your numbers every few months and watch the trend.')),
      h('p',{style:'color:var(--mute);font-size:12px'},'Data: Federal Reserve Survey of Consumer Finances 2025, by age of the family reference person. Percentiles other than the median and mean are estimated from the Fed\u2019s public data. This is general information, not financial advice.')));
  document.body.append(ov);addEventListener('keydown',key);
}
$('rk-guide').onclick=openGuide;
['rk-age'].forEach(id=>$(id).addEventListener('change',()=>{
  const f='age';
  const raw=$(id).value.trim();let v=0;
  if(raw!==''){v=f==='age'?parseInt(raw,10):parseFloat(raw.replace(/[$,\s]/g,''));if(isNaN(v)||v<0)v=0;if(f==='age'&&v>120)v=120}
  setNW(f,v);
}));
$('t-rank').onclick=()=>{flowSec.rank=null;go('rank')};
if($('lookbtn'))$('lookbtn').onclick=openLooks;

/* ---------- looks: pick a visual style ---------- */
const LOOKS=[
  {id:'classic',n:'Classic',d:'Clean, follows your phone light/dark',bg:'#f6f7f9',card:'#fff',ink:'#14181f',c:['#3b6fd4','#a65fcf','#d9922b','#19a5b8'],r:8},
  {id:'aurora',n:'Aurora',d:'Dark glass with glowing accents',bg:'linear-gradient(135deg,#1d1450,#0a0c1c 60%,#0b3a46)',card:'rgba(255,255,255,.12)',ink:'#f2f4ff',c:['#7ea6ff','#d09bff','#ffc06a','#4fe0e8'],r:10},
  {id:'soft',n:'Soft',d:'Warm pastels and rounded shapes',bg:'#fdf5ef',card:'#fff',ink:'#3d3040',c:['#7aa7f0','#d596ea','#f4b560','#5fcfc0'],r:14},
  {id:'paper',n:'Paper',d:'Minimal and editorial',bg:'#f3efe6',card:'#fbf9f3',ink:'#23211c',c:['#4d6a8f','#8a5a80','#b07b2a','#3f7f78'],r:2},
  {id:'tiles',n:'Tiles',d:'Dashboard grid of colored tiles',bg:'#eef1f6',card:'#fff',ink:'#14181f',c:['#3b6fd4','#a65fcf','#d9922b','#19a5b8'],r:10,grid:true},
  {id:'bold',n:'Bold',d:'Chunky, bright and playful',bg:'#fff3c4',card:'#fff',ink:'#16131a',c:['#3d6bff','#c04cff','#ff9f1c','#00b8a9'],r:8,bold:true}
];
function getLook(){let v='classic';try{v=localStorage.getItem('cc-look')||'classic'}catch(e){}return LOOKS.some(l=>l.id===v)?v:'classic'}
function applyLook(){const cur=getLook();LOOKS.forEach(l=>document.body.classList.toggle('look-'+l.id,l.id===cur))}
function setLook(id){try{localStorage.setItem('cc-look',id)}catch(e){}applyLook();renderLookSheet()}
let lookOv=null;
function lookPreview(l){
  const bd=l.bold?'2px solid #16131a':'1px solid rgba(0,0,0,.08)';
  const tiles=l.grid?'grid-template-columns:1fr 1fr':'grid-template-columns:1fr';
  const bars=(l.grid?l.c:l.c.slice(0,3)).map(c=>h('i',{style:'background:'+l.card+';border:'+bd+';border-radius:'+l.r+'px;border-top:5px solid '+c+';min-height:'+(l.grid?'18px':'12px')}));
  return h('div',{class:'lkprev',style:'background:'+l.bg},
    h('div',{class:'t',style:'background:'+l.ink+';opacity:.75'}),
    h('div',{class:'r',style:tiles},...bars),
    h('div',{class:'n',style:'background:'+l.card+';border:'+bd+';border-radius:'+(l.r+4)+'px'}));
}
function renderLookSheet(){
  if(!lookOv)return;const cur=getLook();
  lookOv.querySelector('.lookgrid').replaceChildren(...LOOKS.map(l=>h('button',{type:'button',class:'lookopt'+(l.id===cur?' on':''),onclick:()=>setLook(l.id)},
    lookPreview(l),h('b',{},l.n+(l.id===cur?' \u2713':'')),h('small',{},l.d))));
}
function openLooks(){
  blurNow();if(lookOv)return;
  const close=()=>{lookOv.remove();lookOv=null;removeEventListener('keydown',key)};
  const key=e=>{if(e.key==='Escape')close()};
  lookOv=h('div',{class:'ov',style:'z-index:40',role:'dialog','aria-label':'Choose a look',onclick:e=>{if(e.target===lookOv)close()}},
    h('div',{class:'sheet'},h('div',{class:'sh'},h('h2',{},'Choose a look'),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:close},'\u2715')),
      h('p',{style:'color:var(--mute);font-size:14px;margin:0 0 12px'},'Tap one to try it. It applies right away and is remembered on this device.'),
      h('div',{class:'lookgrid'})));
  document.body.append(lookOv);addEventListener('keydown',key);renderLookSheet();
}
applyLook();

/* ---------- add-ons: recurring bills, quick add, tags, export, net worth trend, setup ---------- */
function toast(msg,undo){
  let t=$('toast');if(!t){t=h('div',{id:'toast',class:'toast',role:'status'});document.body.append(t)}
  clearTimeout(t._t);
  t.replaceChildren(h('span',{},msg),...(undo?[h('button',{type:'button',onclick:()=>{t.hidden=true;undo()}},'Undo')]:[]));
  t.hidden=false;t._t=setTimeout(()=>{t.hidden=true},5000);
}
const fixWho=w=>(w==='shared'&&!solo())||person(w)?w:myPerson().id;

/* recurring bills: each bill posts one expense each time it is due (billTimes in bills.js) with a fixed id, so several devices never double-post */
const bills=()=>state.cfg.bills||[];
function billDate(b,key){const [y,m]=key.split('-').map(Number);return key+'-'+pad(Math.min(Math.max(1,b.day||1),new Date(y,m,0).getDate()))}
function runBills(){
  const today=ymd(new Date()),skip=state.cfg.billSkip||[];let changed=false,asks=false;
  bills().forEach(b=>{
    if(b.off)return;
    for(const{id,date}of billTimes(b)){
      if(!(date<=today))break;
      if(state.expenses[id]||skip.includes(id))continue;
      const e={id,name:b.name,cents:b.cents,group:b.group,who:fixWho(b.who),date,created:Date.now(),bill:b.id};
      if(!b.auto){e.ask=true;asks=true}
      if(b.tag)e.tag=b.tag;if(typeof b.need==='boolean')e.need=b.need;if(b.goal)e.goal=b.goal;stampSplit(e,b.pcts&&people().every(p=>p.id in b.pcts)?b.pcts:undefined);
      setPay(e,guessPay(e.name));
      state.expenses[id]=e;persistExp(e);changed=true;
    }
  });
  if(changed){render();if(!asks)toast('Your repeating expenses that were due are added')}   // otherwise billPop (bills.js) asks about them
}
/* quick add: your most repeated expenses become one-tap buttons */
function quickList(){
  const cutoff=ymd(new Date(Date.now()-90*864e5)),map={};
  Object.values(state.expenses).filter(e=>e.date>=cutoff&&!e.bill).forEach(e=>{
    const k=e.name.toLowerCase()+'|'+e.group,o=map[k]||(map[k]={name:e.name,group:e.group,who:e.who,tag:e.tag,n:0,last:-1,cents:0});
    o.n++;if((e.created||0)>=o.last){o.last=e.created||0;o.cents=part(e);o.who=e.who;o.tag=e.tag;o.need=e.need;o.goal=e.goal}
  });
  return Object.values(map).filter(o=>o.n>=2&&!qkPlain(o.name)).sort((a,b)=>b.n-a.n||b.last-a.last).slice(0,6);
}
function quickAdd(o){
  const now=new Date(),e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:o.name,cents:o.cents,group:o.group,who:fixWho(o.who),date:ymd(now),created:Date.now()};
  if(o.tag)e.tag=o.tag;if(typeof o.need==='boolean')e.need=o.need;if(o.goal&&state.goals[o.goal])e.goal=o.goal;stampSplit(e);
  view=new Date(now.getFullYear(),now.getMonth(),1);addExpense(e);
  toast('Added '+o.name+' '+fmt(o.cents)+goalNote(e),()=>deleteExpense(e.id));
}
function renderQuick(){
  const box=$('quickchips');if(!box)return;const q=quickList();box.hidden=!q.length;
  box.replaceChildren(...q.map(o=>h('button',{type:'button',class:'chipbtn',onclick:()=>quickAdd(o)},o.name,h('small',{},fmt(o.cents)))));
}

/* spending by tag for the month on screen */
function renderTags(){
  const box=$('tagsum');if(!box)return;
  const key=ym(view),map={};
  Object.values(state.expenses).forEach(e=>{if(e.tag&&e.date&&e.date.startsWith(key)){const a=amt(e,scope);if(a>0)map[e.tag]=(map[e.tag]||0)+a}});
  const rows=Object.entries(map).sort((a,b)=>b[1]-a[1]).slice(0,8);if(!rows.length){box.replaceChildren(h('div',{class:'lbl'},'Spending by tag this month'),h('div',{class:'hint'},'Add a tag when you log an expense (like Groceries or Gas) to see where your money goes.'));return}
  const mx=rows[0][1];
  box.replaceChildren(h('div',{class:'lbl'},'Spending by tag this month'),
    h('div',{},...rows.flatMap(([t,c])=>[h('div',{class:'tgrow'},h('span',{},'#'+t),h('b',{},fmt(c)),h('div',{class:'bar'},h('i',{style:'width:'+Math.round(c/mx*100)+'%;background:var(--inv)'})))])));
}

/* export */
function download(name,text,type){
  const a=h('a',{href:URL.createObjectURL(new Blob([text],{type})),download:name});document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
const csvCell=v=>{const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
function exportCSV(){
  const rows=[['Date','Name','Amount','Group','Paid by','Tag','Recurring']];
  Object.values(state.expenses).sort((a,b)=>(a.date||'')<(b.date||'')?-1:1).forEach(e=>{
    const g=GROUPS.find(x=>x.k===grp(e));
    rows.push([e.date,e.name,(part(e)/100).toFixed(2),g?g.n:e.group,e.who==='shared'?'Together':((person(e.who)||{}).name||''),e.tag||'',e.bill?'yes':'']);
  });
  download('sown-expenses.csv',rows.map(r=>r.map(csvCell).join(',')).join('\n'),'text/csv');
}
/* a backup never carries what someone else kept to themselves, even if an older version of the app left it in the budget */
const exportState=()=>({...state,cfg:{...state.cfg,people:people().map(p=>{if(p.id===myPerson().id)return p;const o={...p};PNW.forEach(k=>delete o[k]);return o})}});
function exportJSON(){download('sown-backup.json',JSON.stringify({exported:new Date().toISOString(),...exportState(),...(typeof CS!=='undefined'&&CS.list.length?{creditScores:CS.list}:{}),...(typeof CASH!=='undefined'&&cashAll().concat(hrsAll()).length?{cashLog:cashAll().concat(hrsAll())}:{}),...(jrAll().length?{journey:jrAll()}:{}),...(nwPrivate()&&MINE.ready?{privateNetWorth:nwPerson()}:{})},null,2),'application/json')}
function renderData(){
  const box=$('datacard');if(!box||box.firstChild)return;
  box.replaceChildren(h('div',{class:'lbl',style:'margin-bottom:6px'},'Your data'),
    h('div',{class:'hint',style:'margin:0 0 8px'},'Download a copy any time. Your data is yours.'),
    h('div',{style:'display:flex;gap:8px;flex-wrap:wrap'},h('button',{type:'button',class:'txtb',onclick:exportCSV},'Expenses (CSV)'),h('button',{type:'button',class:'txtb',onclick:exportJSON},'Full backup (JSON)')));
}

/* net worth history */
const snapPerson=P=>{const k=ym(new Date());return[...(P.nwHist||[]).filter(x=>x.m!==k),{m:k,a:assetsOf(P),d:debtsOf(P)}].sort((a,b)=>a.m<b.m?-1:1)};
function setNW(field,v){
  const P=nwPerson(),n={...P,[field]:v};n.nwHist=snapPerson(n);saveNW(n);
}
const monLbl=m=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo-1,1).toLocaleDateString('en-US',{month:'short',year:'2-digit'})};
function renderTrend(st){
  const box=$('rk-trend');if(!box)return;
  const hist=(st.P.nwHist||[]).map(x=>({m:x.m,v:x.a-x.d}));
  if(hist.length<2){box.replaceChildren(h('div',{class:'lbl'},'Net worth over time'),h('div',{class:'hint'},hist.length?'Saved this month. Come back next month and update your numbers to see your trend.':'Enter your numbers above. Each month you update them adds a point to your chart.'));return}
  const W=320,H=120,pl=6,pr=6,pt=10,pb=18,vs=hist.map(x=>x.v),lo=Math.min(...vs),hi=Math.max(...vs),rg=hi-lo||1;
  const X=i=>pl+i*(W-pl-pr)/(hist.length-1),Y=v=>pt+(hi-v)/rg*(H-pt-pb);
  const pts=hist.map((x,i)=>X(i).toFixed(1)+','+Y(x.v).toFixed(1)).join(' ');
  const ns='http://www.w3.org/2000/svg',mk=(t,a)=>{const e=document.createElementNS(ns,t);Object.entries(a).forEach(([k,v])=>e.setAttribute(k,v));return e};
  const svg=mk('svg',{viewBox:'0 0 '+W+' '+H,class:'trendsvg',role:'img','aria-label':'Net worth over time'});
  svg.append(mk('polygon',{points:pl+','+(H-pb)+' '+pts+' '+(W-pr)+','+(H-pb),fill:'var(--inv)',opacity:'.15'}),mk('polyline',{points:pts,fill:'none',stroke:'var(--inv)','stroke-width':'3','stroke-linejoin':'round','stroke-linecap':'round'}));
  hist.forEach((x,i)=>svg.append(mk('circle',{cx:X(i),cy:Y(x.v),r:i===hist.length-1?5:3,fill:'var(--inv)'})));
  const t1=mk('text',{x:pl,y:H-3,'font-size':'10',fill:'var(--mute)'});t1.textContent=monLbl(hist[0].m);
  const t2=mk('text',{x:W-pr,y:H-3,'font-size':'10',fill:'var(--mute)','text-anchor':'end'});t2.textContent=monLbl(hist[hist.length-1].m);
  svg.append(t1,t2);
  const d=hist[hist.length-1].v-hist[hist.length-2].v;
  box.replaceChildren(h('div',{class:'lbl'},'Net worth over time'),
    h('div',{style:'margin-top:6px;font-size:15px'},h('b',{style:'color:var(--'+(d>=0?'ok':'bad')+')'},(d>=0?'\u25b2 ':'\u25bc ')+money0(Math.abs(d))),' since '+monLbl(hist[hist.length-2].m)),svg);
}

/* first-run setup */
let wizOv=null;
function openWizard(){
  if(wizOv)return;blurNow();
  const P=myPerson(),chosen={split:[50,30,10,10]};let step=0;
  const finish=()=>{if(wizOv){wizOv.remove();wizOv=null}setCfg({onboarded:true});go('budget')};
  const skip=h('button',{type:'button',class:'txtb',style:'margin-top:8px;width:100%',onclick:finish},'Skip for now');
  const shell=(...kids)=>{wizOv.querySelector('.wiz').replaceChildren(h('div',{class:'dots'},...[0,1,2].map(i=>h('i',{class:i<=step?'on':''}))),...kids)};
  const s0=()=>{step=0;const inc=h('input',{inputmode:'decimal',placeholder:'e.g. 4200','aria-label':'Monthly take-home income'});const er=h('div',{class:'err'});
    shell(h('h2',{},'Welcome to Sown'),h('p',{},'Let\u2019s set up your budget in under a minute. What is your monthly take-home pay (after taxes)?'),inc,er,
      h('button',{type:'button',class:'addbtn',style:'width:100%',onclick:()=>{const c=parseMoney(inc.value);if(isNaN(c)||c<=0){er.textContent=unclear(inc.value)?'Type just your total for the month, like 3200.':'Enter an amount greater than 0.';return}
        setCfg({people:people().map(p=>p.id===P.id?{...p,income:c}:p)});s1()}},'Next'),skip,authUser&&!isShared()?gLink('I have someone\u2019s code',()=>{wizOv.remove();wizOv=null;gateWelcome()}):null);setTimeout(()=>inc.focus(),50)};
  const PRE=[{n:'Balanced',d:'50% fixed costs \u00b7 30% spending \u00b7 10% savings \u00b7 10% investing',v:[50,30,10,10]},{n:'Saver',d:'45% fixed costs \u00b7 25% spending \u00b7 15% savings \u00b7 15% investing',v:[45,25,15,15]},{n:'Frugal',d:'50% fixed costs \u00b7 20% spending \u00b7 15% savings \u00b7 15% investing',v:[50,20,15,15]}];
  const s1=()=>{step=1;const opts=PRE.map(o=>h('button',{type:'button',class:'opt'+(o.v===chosen.split||o.v.join()===chosen.split.join()?' on':''),onclick:()=>{chosen.split=o.v;s1()}},h('b',{},o.n),h('small',{},o.d)));
    shell(h('h2',{},'How should we split it?'),h('p',{},'Pick a starting point. You can change every percentage later in Settings.'),h('div',{class:'opts'},...opts),
      h('button',{type:'button',class:'addbtn',style:'width:100%',onclick:()=>{const [a,b,c,d]=chosen.split;setCfg({pFixed:a,pSpend:b,pSave:c,pInvest:d});s2()}},'Next'),skip)};
  const s2=()=>{step=2;const n=h('input',{placeholder:'What did you buy? (e.g. Coffee)',maxlength:'80','aria-label':'Expense name'}),a=h('input',{inputmode:'decimal',placeholder:'Amount $0.00','aria-label':'Amount'});
    const g=h('select',{'aria-label':'Group'},GROUPS.map(x=>h('option',{value:x.k},x.n)));g.value='spend';const er=h('div',{class:'err'});
    shell(h('h2',{},'Log your first expense'),h('p',{},'This is what you will do day to day. Try one now.'),n,a,g,er,
      h('button',{type:'button',class:'addbtn',style:'width:100%',onclick:()=>{const c=parseMoney(a.value);if(isNaN(c)||c<=0){er.textContent=unclear(a.value)?UNCLEAR:'Enter an amount greater than 0.';return}
        const e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:(n.value.trim()||'Expense').slice(0,80),cents:c,group:g.value,who:P.id,date:ymd(new Date()),created:Date.now()};
        view=new Date();view=new Date(view.getFullYear(),view.getMonth(),1);addExpense(e);s3()}},'Add expense'),skip)};
  const s3=()=>{step=2;shell(h('h2',{},'You\u2019re all set \ud83c\udf89'),h('p',{},'Add expenses as you spend, and switch on \u201cRepeats\u201d for bills and subscriptions. When you\u2019re ready, open Plan and set up your field.'),
    h('button',{type:'button',class:'addbtn',style:'width:100%',onclick:finish},'Start budgeting'))};
  wizOv=h('div',{class:'ov',style:'z-index:45',role:'dialog','aria-label':'Welcome'},h('div',{class:'sheet wiz'}));
  document.body.append(wizOv);s0();
}
function maybeOnboard(){
  if(wizOv||state.cfg.onboarded)return;
  const g=$('gate');if(g&&!g.hidden)return;
  if(Object.keys(state.expenses).length||people().some(p=>p.income>0)){return}
  openWizard();
}

/* run the add-ons once data has settled */
let addTimer=null;
function afterSettle(){if(stillLoading()||(dbm&&dbm.stale&&dbm.stale())||(backend&&!localOnly()&&!activeHid))return;try{fieldSettle()}catch(e){console.error(e)}try{if(offerInvite()||offerCopy()||offerPhone()||offerIncome())return;runBills();maybeOnboard();maybeMonthlyReport();nwResnap();syncNW();if(!wizOv)dragTip()}catch(e){console.error(e)}}
function renderAddons(){
  if(typeof renderPremium==='function')renderPremium();
  if(typeof renderCredit==='function')renderCredit();
  if(typeof renderCash==='function')renderCash();
  try{renderOther()}catch(e){console.error(e)}
  try{renderField()}catch(e){console.error(e)}
  try{renderJourney()}catch(e){console.error(e)}
  renderGoalPick();renderGroupGuess();renderRepeat();renderTagPick();renderQuick();renderTags();renderData();renderIncome();renderFab();renderBillAsk();renderStreak();renderWeek();renderNudge();renderReminders();renderRepList();flowApply(page);showSample();
  clearTimeout(addTimer);addTimer=setTimeout(afterSettle,1800);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){clearTimeout(addTimer);addTimer=setTimeout(afterSettle,800)}});

/* hold and drag a person's tab to reorder */
let lastDrag=0;
function tabOrder(){const ids=['all',...people().map(p=>p.id)],t=((authUser&&(state.cfg.tabs||{})[authUser.uid])||state.cfg.tabOrder||[]).filter(x=>ids.includes(x));return[...t,...ids.filter(x=>!t.includes(x))]}
function enableSegDrag(){
  const seg=$('seg');let st=null;
  const clearDrag=()=>{if(!st)return;clearTimeout(st.t);if(st.on){st.btn.classList.remove('dragging');seg.classList.remove('reordering')}st=null};
  const mine=()=>[...seg.querySelectorAll('button[data-id]')];
  seg.addEventListener('contextmenu',e=>{if(e.target.closest('button[data-id]'))e.preventDefault()});
  seg.addEventListener('click',e=>{if(Date.now()-lastDrag<400){e.stopPropagation();e.preventDefault()}},true);
  seg.addEventListener('pointerdown',e=>{
    const btn=e.target.closest('button[data-id]');if(!btn||e.button>0)return;
    clearDrag();st={btn,x:e.clientX,y:e.clientY,id:e.pointerId,on:false};
    st.t=setTimeout(()=>{if(!st)return;st.on=true;btn.classList.add('dragging');seg.classList.add('reordering');try{btn.setPointerCapture(st.id)}catch(_){}if(navigator.vibrate)navigator.vibrate(15)},350);
  });
  seg.addEventListener('pointermove',e=>{
    if(!st)return;
    if(!st.on){if(Math.hypot(e.clientX-st.x,e.clientY-st.y)>10){clearTimeout(st.t);st=null}return}
    e.preventDefault();
    const bs=mine(),over=bs.find(b=>{if(b===st.btn)return false;const r=b.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom});
    if(over){if(bs.indexOf(over)>bs.indexOf(st.btn))over.after(st.btn);else over.before(st.btn)}
  });
  seg.addEventListener('pointerup',()=>{
    if(!st)return;const was=st.on,order=mine().map(b=>b.dataset.id);clearDrag();
    if(!was)return;lastDrag=Date.now();
    const m=Object.fromEntries(people().map(p=>[p.id,p]));
    if(order.join()!==tabOrder().join()&&order.every(id=>id==='all'||m[id]))setCfg(authUser?{tabs:{...(state.cfg.tabs||{}),[authUser.uid]:order}}:{tabOrder:order});else render();
  });
  seg.addEventListener('pointercancel',()=>{if(st&&st.on){clearDrag();render()}else clearDrag()});
}
enableSegDrag();
function dragTip(){
  if(solo()||people().length<2)return;
  try{if(localStorage.getItem('cc-dragtip'))return;localStorage.setItem('cc-dragtip','1')}catch(e){return}
  toast('Tip: hold a tab and drag to reorder');
}

/* ---------- monthly report ---------- */
let repOv=null,rainStop=null;
const repName=k=>MONTHS[+k.slice(5,7)-1]+' '+k.slice(0,4);
const prevKey=k=>{const y=+k.slice(0,4),m=+k.slice(5,7);return ym(new Date(y,m-2,1))};
function repSnap(){
  const inc={all:income('all')};people().forEach(p=>inc[p.id]=p.income||0);
  return{made:Date.now(),pcts:Object.fromEntries(GROUPS.map(g=>[g.k,pct(g)])),inc};
}
function repBudget(snap,g,sc){
  if(!snap||snap.inc[sc]==null)return budgetOf(g,sc);
  return Math.round(snap.inc[sc]*(snap.pcts[g.k]!=null?snap.pcts[g.k]:pct(g))/100);
}
function buildReport(key,sc){
  const snap=(state.cfg.reports||{})[key]||null;
  const {list,tot}=monthData(key,sc);
  const rows=GROUPS.map(g=>({g,a:tot[g.k],b:repBudget(snap,g,sc)}));
  const totA=rows.reduce((s,r)=>s+r.a,0),totB=rows.reduce((s,r)=>s+r.b,0);
  const overs=rows.filter(r=>isOver(r.g,r.a,r.b)),extra=rows.reduce((s,r)=>s+(r.a>r.b&&!isOver(r.g,r.a,r.b)?r.a-r.b:0),0);
  const status=(totB<=0||!list.length)?'none':overs.length?'over':'met';
  const flag=crossings(key,sc).flag||{};
  const items=g=>list.filter(e=>grp(e)===g.k).map(e=>({e,c:amt(e,sc)})).sort((x,y)=>y.c-x.c);
  const why=overs.map(r=>{
    const it=items(r.g),over=r.a-r.b;
    const byName={};it.forEach(x=>{const n=(x.e.name||'').trim().toLowerCase();(byName[n]=byName[n]||{name:x.e.name,n:0,c:0}).n++;byName[n].c+=x.c});
    const repeat=Object.values(byName).filter(v=>v.n>=3).sort((a,b)=>b.c-a.c)[0]||null;
    const bills=it.filter(x=>x.e.bill).reduce((s,x)=>s+x.c,0);
    const tags={};it.forEach(x=>{if(x.e.tag)tags[x.e.tag]=(tags[x.e.tag]||0)+x.c});
    const tag=Object.entries(tags).sort((a,b)=>b[1]-a[1])[0]||null;
    return{r,over,top:it.slice(0,4),repeat,bills,tag,day:flag[r.g.k]||null,count:it.length};
  });
  const tips=[];
  why.forEach(w=>{
    const g=w.r.g,top=w.top[0];
    if(top){
      if(top.c>=w.over)tips.push('Skipping or halving \u201c'+top.e.name+'\u201d ('+fmt(top.c)+') would have kept '+g.n+' on budget.');
      else tips.push('The biggest '+g.n+' item was \u201c'+top.e.name+'\u201d ('+fmt(top.c)+'). Look for a cheaper option next time.');
    }
    if(w.repeat)tips.push('You bought \u201c'+w.repeat.name+'\u201d '+w.repeat.n+' times ('+fmt(w.repeat.c)+'). Try a weekly limit for it.');
    if(w.bills&&w.bills>=w.r.a*0.5)tips.push('Recurring bills make up '+Math.round(w.bills/w.r.a*100)+'% of '+g.n+'. Review them first for something to trim or cancel.');
    else if(w.r.b>0)tips.push('Aim for about '+fmt(Math.round(w.r.b/4.3))+' a week in '+g.n+' ('+fmt(w.r.b)+' for the month).');
    if(w.day){const d=+w.day.slice(8,10);tips.push(g.n+' went over on the '+d+ordSuf(d)+'. Check your numbers on the 15th so you can slow down in time.')}
  });
  const spare=rows.filter(r=>r.a<r.b).sort((a,b)=>(b.b-b.a)-(a.b-a.a))[0];
  if(why.length&&spare&&spare.b-spare.a>=why[0].over)tips.push(spare.g.n+' had '+fmt(spare.b-spare.a)+' left over. If '+why[0].r.g.n+' is often too tight, you can shift a few percent between them in Settings.');
  const pk=prevKey(key),pd=monthData(pk,sc),pA=Object.values(pd.tot).reduce((s,v)=>s+v,0);
  const prev=pd.list.length?{key:pk,a:pA}:null;
  return{key,sc,snap,rows,totA,totB,extra,status,why,tips:tips.slice(0,6),prev};
}
function ordSuf(n){const t=n%100;if(t>=11&&t<=13)return'th';return['th','st','nd','rd'][n%10<4?n%10:0]}

function reportBody(R,rerender){
  const {rows,totA,totB,extra,status,why,tips}=R;
  const left=totB-totA;
  const out=[];
  if(people().length>1){
    const ids=['all',...people().map(p=>p.id)];
    out.push(h('div',{class:'rp-chips'},ids.map(id=>h('button',{type:'button',class:id===R.sc?'on':'',onclick:()=>rerender(id)},id==='all'?'Together':nm(id)))));
  }
  if(status==='none'){out.push(h('div',{class:'empty'},'No spending or income was recorded for this month.'));return out}
  out.push(h('div',{class:'rp-sum '+(status==='met'?'ok':'bad')},
    h('div',{class:'rp-big'},status==='met'?'\ud83c\udf89 Budget met':'Over budget'),
    h('div',{},'Spent ',h('b',{},fmt(totA)),' of ',h('b',{},fmt(totB))),
    h('div',{class:'rp-sub'},left>=0?fmt(left)+' left unspent':status==='met'?'You put away more than you planned':fmt(-left)+' over in total'),
    extra>0?h('div',{class:'ok',style:'font-weight:700;margin-top:4px'},fmt(extra)+' extra saved and invested'):null));
  out.push(h('div',{class:'lbl',style:'margin:14px 0 6px'},'Budget breakdown'));
  rows.forEach(r=>{
    const ok=!isOver(r.g,r.a,r.b),used=r.b>0?Math.min(100,r.a/r.b*100):(r.a>0?100:0);
    out.push(h('div',{class:'rp-row'},
      h('div',{class:'rp-h'},h('span',{},h('span',{class:'dot',style:'background:'+r.g.c}),' '+r.g.n),h('b',{class:ok?'ok':'over'},fmt(r.a)+' / '+fmt(r.b))),
      h('div',{class:'bar'},h('i',{style:'width:'+used+'%;background:'+(ok?'var(--ok)':'var(--bad)')})),
      h('div',{class:'rp-sub'},ok?(r.a>r.b?extraText(r.g,r.a-r.b):fmt(r.b-r.a)+' left'):fmt(r.a-r.b)+' over')));
  });
  if(why.length){
    out.push(h('div',{class:'lbl',style:'margin:16px 0 6px'},'What caused it'));
    why.forEach(w=>{
      out.push(h('div',{class:'rp-card'},
        h('div',{class:'rp-h'},h('b',{},w.r.g.n),h('b',{class:'over'},fmt(w.over)+' over')),
        h('div',{class:'rp-sub'},'Biggest items:'),
        ...w.top.map(x=>h('div',{class:'rp-item'},h('span',{},x.e.name+' \u00b7 '+dayLabel(x.e.date)+(x.e.tag?' \u00b7 #'+x.e.tag:'')),h('b',{},fmt(x.c)))),
        w.tag?h('div',{class:'rp-sub'},'Most spent on #'+w.tag[0]+' ('+fmt(w.tag[1])+').'):null));
    });
    out.push(h('div',{class:'lbl',style:'margin:16px 0 6px'},'How to prevent it next month'));
    out.push(h('ul',{class:'rp-tips'},tips.map(t=>h('li',{},t))));
  }else{
    out.push(h('div',{class:'lbl',style:'margin:16px 0 6px'},'Keep it going'));
    out.push(h('ul',{class:'rp-tips'},
      left>0?h('li',{},'You came in under by '+fmt(left)+'. Moving it into Savings or Investing makes the win count.'):null,
      h('li',{},'Check your numbers on the 15th each month to stay on track.'),
      h('li',{},extra>0?'You put away more than planned. If you can keep that up, raise your Savings or Investing percentage to match.':'Raise a Savings or Investing goal a little, since this budget has room.')));
  }
  out.push(...progressPart(R));
  return out;
}
function closeReport(){
  if(rainStop){rainStop();rainStop=null}
  if(repOv){repOv.remove();repOv=null}
  removeEventListener('keydown',repKey);
}
function repKey(e){if(e.key==='Escape')closeReport()}
function openReport(key,sc0){
  closeReport();blurNow();
  let sc=sc0&&(sc0==='all'||person(sc0))?sc0:'all';
  if(solo())sc=people()[0].id;
  const body=h('div',{});
  const draw=s=>{sc=s;const R=buildReport(key,sc);body.replaceChildren(...(R.status==='none'||key>=ym(new Date())?[]:[h('button',{type:'button',class:'st-play',onclick:()=>openStory(key,sc)},h('span',{'aria-hidden':'true'},'\u25b6'),'Play '+repName(key).split(' ')[0]+' as a story')]),...reportBody(R,draw))};
  draw(sc);
  repOv=h('div',{class:'ov',style:'z-index:45',role:'dialog','aria-label':repName(key)+' report',onclick:e=>{if(e.target===repOv)closeReport()}},
    h('div',{class:'sheet rp'},
      h('div',{class:'sh'},h('h2',{},repName(key)+' report'),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeReport},'\u2715')),
      body,
      h('button',{type:'button',class:'done',style:'margin-top:16px',onclick:closeReport},'Close')));
  document.body.append(repOv);addEventListener('keydown',repKey);
}

/* full screen celebration: confetti + falling money */
function celebrate(key,sc){
  closeReport();blurNow();
  const R=buildReport(key,sc),left=R.totB-R.totA;
  const cv=h('canvas',{class:'rp-cv','aria-hidden':'true'});
  const ov=h('div',{class:'rp-cele',role:'dialog','aria-label':'Budget met'},cv,
    h('div',{class:'rp-cardc'},
      h('div',{style:'font-size:54px;line-height:1'},'\ud83c\udf89'),
      h('h2',{},'You met your budget!'),
      h('div',{class:'rp-sub',style:'font-size:15px'},repName(key)),
      h('div',{style:'margin:12px 0 4px;font-size:15px'},'Spent ',h('b',{},fmt(R.totA)),' of ',h('b',{},fmt(R.totB))),
      h('div',{class:'ok',style:'font-weight:800;font-size:22px'},left>0?fmt(left)+' left over':R.extra>0?fmt(R.extra)+' extra put away':'Right on budget'),
      h('div',{class:'rp-sub',style:'margin:8px 0 14px'},'Fixed costs and spending stayed within their limits. Great work!'),
      h('button',{type:'button',class:'addbtn',style:'width:100%',onclick:()=>{stop();ov.remove();openStory(key,sc)}},'Play my '+repName(key).split(' ')[0]),
      h('button',{type:'button',class:'txtb',style:'width:100%;margin-top:8px;height:44px',onclick:()=>{stop();ov.remove()}},'Close')));
  document.body.append(ov);
  const ctx=cv.getContext('2d');let raf=0,W=0,H=0,dead=false;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const size=()=>{W=innerWidth;H=innerHeight;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';ctx.setTransform(dpr,0,0,dpr,0,0)};
  size();addEventListener('resize',size);
  const cols=['#f43f5e','#f59e0b','#22c55e','#06b6d4','#6366f1','#ec4899','#eab308'];
  const rnd=(a,b)=>a+Math.random()*(b-a);
  const reduce=matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mk=(top)=>Math.random()<0.55
    ?{t:'c',x:rnd(0,W),y:top?rnd(-H,0):rnd(-40,-8),w:rnd(6,11),h:rnd(10,16),c:cols[(Math.random()*cols.length)|0],vy:rnd(1.6,3.6),vx:rnd(-.8,.8),r:rnd(0,6.3),vr:rnd(-.2,.2)}
    :{t:'$',x:rnd(0,W),y:top?rnd(-H,0):rnd(-60,-20),s:rnd(24,40),e:['\ud83d\udcb5','\ud83d\udcb0','\ud83e\ude99','\ud83d\udcb8'][(Math.random()*4)|0],vy:rnd(2,4.2),vx:rnd(-.5,.5),r:rnd(-.5,.5),vr:rnd(-.04,.04)};
  const P=Array.from({length:reduce?24:Math.round(Math.min(120,W/4))},()=>mk(true));
  const frame=()=>{
    if(dead)return;
    ctx.clearRect(0,0,W,H);
    P.forEach((p,i)=>{
      p.y+=p.vy;p.x+=p.vx+Math.sin(p.y/40)*.6;p.r+=p.vr;
      if(p.y>H+60)P[i]=mk(false);
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.r);
      if(p.t==='c'){ctx.fillStyle=p.c;ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h)}
      else{ctx.font=p.s+'px serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(p.e,0,0)}
      ctx.restore();
    });
    raf=requestAnimationFrame(frame);
  };
  const stop=()=>{dead=true;cancelAnimationFrame(raf);removeEventListener('resize',size);rainStop=null};
  rainStop=()=>{stop();ov.remove()};
  frame();
}

/* each new month: save last month's report to the calendar and show it */
function repSeenKey(){return 'cc-repseen:'+(typeof activeHid!=='undefined'&&activeHid?activeHid:'local')}
function maybeMonthlyReport(){
  if(repOv||wizOv||stOv||billOv||document.querySelector('.rp-cele'))return;
  const gate=$('gate');if(gate&&!gate.hidden)return;
  if(!state||!state.cfg||!Object.keys(state.cfg).length)return;
  if(typeof activeHid!=='undefined'&&typeof backend!=='undefined'&&backend&&!localOnly()&&!activeHid)return;
  const now=new Date(),pk=ym(new Date(now.getFullYear(),now.getMonth()-1,1));
  let seen=null;try{seen=localStorage.getItem(repSeenKey())}catch(e){}
  if(seen===pk)return;
  const all=solo()?people()[0].id:'all';
  const R=buildReport(pk,all);
  if(R.status==='none')return;
  try{localStorage.setItem(repSeenKey(),pk)}catch(e){}
  if(!(state.cfg.reports||{})[pk])setCfg({reports:{...(state.cfg.reports||{}),[pk]:repSnap()}});
  const sc=solo()?people()[0].id:(scope||'all');
  const mine=buildReport(pk,sc);
  if(mine.status==='met')celebrate(pk,sc);else openStory(pk,sc);
}


/* ---------- assets & net worth ---------- */
function assetList(P){return Array.isArray(P.assetList)?P.assetList:(P.assets>0?[{id:'legacy',name:'Assets I entered earlier',amt:P.assets}]:[])}
function assetsOf(P){return assetList(P).reduce((s,a)=>s+(+a.amt||0),0)}
function payoffsOwed(P){
  const n=Math.max(1,people().length);
  return Object.values(state.payoffs).reduce((t,p)=>{
    const left=leftOf(p)/100;
    return t+(p.who===P.id||n===1?left:p.who==='shared'?left/n:0);
  },0);
}
function debtsOf(P){return payoffsOwed(P)}
function saveAssets(list){
  const P=nwPerson(),n={...P,assetList:list,assets:list.reduce((s,a)=>s+(+a.amt||0),0)};
  n.nwHist=snapPerson(n);saveNW(n);
}
/* the asset list, editor and market prices are in assets.js */
function nwResnap(){
  if(nwPrivate()&&!MINE.ready)return;
  if(state.cfg.personal&&state.cfg.sharedTo&&houseList.some(x=>x.id===state.cfg.sharedTo.id))return;   // the shared budget has the current payoffs
  const P=nwPerson();if(!P)return;
  const a=assetsOf(P),d=debtsOf(P),last=(P.nwHist||[]).slice(-1)[0];
  if(!last&&!a&&!d)return;
  if(last&&last.m===ym(new Date())&&Math.abs(last.a-a)<.005&&Math.abs(last.d-d)<.005)return;
  saveNW({...P,nwHist:snapPerson(P)});
}

/* ---------- calendar: people ---------- */
function renderCalPeople(){
  const box=$('calpeople');if(!box)return;
  const P=people();
  if(P.length<2){box.replaceChildren(h('span',{class:'cp one'},P[0]?P[0].name:''));return}
  box.replaceChildren(...P.map(p=>h('button',{type:'button',class:'cp'+(scope===p.id?' on':''),onclick:()=>{scope=scope===p.id?'all':p.id;scopeTouched=true;render()}},p.name)),
    ...(scope==='all'?[h('div',{class:'rp-sub',style:'width:100%'},'Showing everyone combined. Tap a name to see just their calendar.')]:[]));
}
function renderRepList(){
  let box=$('replist');
  if(!box){const m=$('p-cal');if(!m)return;box=h('div',{class:'card',id:'replist'});m.append(box)}
  const sc=solo()?people()[0].id:(scope||'all'),cur=ym(new Date()),now=new Date();
  const rows=[],first=firstKey(sc)||cur;
  for(let i=1;i<=1200;i++){
    const key=ym(new Date(now.getFullYear(),now.getMonth()-i,1));if(key<first)break;
    const R=buildReport(key,sc);
    if(R.status==='none')continue;
    rows.push(h('button',{type:'button',class:'rp-btn',onclick:()=>openReport(key,sc)},
      h('span',{class:'pi'},R.status==='met'?'\ud83c\udf89':'\ud83d\udcc4'),
      h('span',{},h('b',{},repName(key)),h('span',{class:'rp-sub'},(R.status==='met'?'Budget met':'Over budget')+' \u00b7 '+fmt(R.totA)+' of '+fmt(R.totB)+((state.cfg.reports||{})[key]?' \u00b7 saved':'')))));
  }
  box.replaceChildren(h('div',{class:'lbl',style:'margin-bottom:8px'},'Monthly reports'),
    ...(rows.length?rows:[h('div',{class:'empty'},'Reports appear here at the start of each month, once last month has income and expenses.')]));
}

/* ---------- flow: icon hubs for Budget, Calendar and Rank ---------- */
const q1=s=>document.querySelector(s);
const FLOW={
  budget:{main:'p-budget',secs:[
    {k:'overview',ic:'📊',n:'Overview',els:()=>[$('prem-review'),$('credit-nudge'),$('nudge'),$('weekcard'),$('streak'),$('incline'),q1('#p-budget .tot'),$('groups'),$('prem-ad-budget')]},
    {k:'add',off:true,n:'Add expense',els:()=>[$('form').closest('.card')]},
    {k:'tags',ic:'\ud83c\udff7\ufe0f',n:'Tags',els:()=>[$('tagsum')]}]},
  calendar:{main:'p-cal',secs:[
    {k:'calendar',ic:calIcon,n:'Calendar',els:()=>[q1('#p-cal .card.cal'),$('prem-ad-cal')],extra:()=>selDay?[q1('#p-cal .lh'),$('list')]:[]},
    {k:'expenses',ic:'🧾',n:'Expenses',els:()=>[q1('#p-cal .lh'),$('list')]},
    {k:'reports',ic:'📝',n:'Reports',els:()=>[$('replist')]}]},
  rank:{main:'p-rank',secs:[
    {k:'assets',ic:'🏡',n:'Assets',els:()=>[$('rk-assetcard')]},
    {k:'networth',ic:'🏦',n:'Net worth',els:()=>[$('rk-nums')]},
    {k:'trend',ic:'\ud83d\udcc8',n:'Trend',els:()=>[$('rk-trend')]},
    {k:'ranking',ic:'🏅',n:'Ranking',els:()=>[$('rk-rank')]},
    {k:'credit',ic:creditIcon,n:'Credit',els:()=>[$('creditcard')]}]}
};
const flowSec={budget:'overview',calendar:null,rank:null};
const flowEls=f=>[].concat(f()||[]).filter(Boolean);
function flowApply(pg){
  const F=FLOW[pg];if(!F)return;
  const main=$(F.main);if(!main)return;
  const cur=F.secs.find(s=>s.k===flowSec[pg])||null;
  let bar=main.querySelector(':scope>.flowbar');
  if(!bar){bar=h('div',{class:'seg plantabs big flowbar'});main.prepend(bar)}
  bar.classList.toggle('hub',!cur);
  bar.hidden=!!(cur&&cur.off);
  bar.replaceChildren(...F.secs.filter(s=>!s.off).map(s=>h('button',{type:'button',class:cur&&cur.k===s.k?'on':'','data-s':s.k,onclick:()=>flowOpen(pg,s.k)},h('span',{class:'pi'},typeof s.ic==='function'?s.ic():s.ic),h('span',{},s.n))));
  const vis=new Set();
  if(cur){flowEls(cur.els).forEach(e=>vis.add(e));if(cur.extra)flowEls(cur.extra).forEach(e=>vis.add(e))}
  F.secs.forEach(s=>flowEls(s.els).forEach(e=>e.classList.toggle('flow-off',!vis.has(e))));
  fabShow();
}
function flowOpen(pg,k){
  flowSec[pg]=k;
  if(pg==='calendar'&&k==='expenses')selDay=null;
  render();flowApply(pg);toTop();
}


/* ---------- edit income any time ---------- */
function openIncome(){
  if(stillLoading()){loadingNote();return}
  blurNow();
  const P=people();
  const close=()=>{ov.remove();removeEventListener('keydown',key)};
  const key=e=>{if(e.key==='Escape')close()};
  const inputs=P.map(p=>h('input',{inputmode:'decimal',autocomplete:'off',placeholder:'0.00','aria-label':'Monthly income for '+p.name,value:p.income?(p.income/100).toFixed(2):''}));
  const err=h('div',{class:'err'});
  const save=()=>{
    const vals=inputs.map(i=>{const t=i.value.trim();return t===''?0:parseMoney(t)});
    if(vals.some(v=>isNaN(v)||v<0)){err.textContent='Enter amounts like 4200 or 4200.50.';return}
    close();
    setCfg({people:people().map(p=>{const i=P.findIndex(x=>x.id===p.id);return i<0?p:{...p,income:vals[i]}})});
    toast('Income updated');
  };
  const ov=h('div',{class:'ov',style:'z-index:40;align-items:center;padding:20px',role:'dialog','aria-label':'Edit income',onclick:e=>{if(e.target===ov)close()}},
    h('div',{style:'background:var(--pop);border:1px solid var(--line);border-radius:18px;padding:18px;max-width:380px;width:100%'},
      h('div',{style:'font-size:18px;font-weight:700;margin-bottom:4px'},'Monthly income'),
      h('div',{style:'color:var(--mute);font-size:13px;margin-bottom:12px'},'Take-home pay per month. Your budgets update right away. Past months keep the report they were saved with.'),
      ...P.map((p,i)=>h('label',{style:'display:block;margin-bottom:10px;font-size:13px;color:var(--mute)'},p.name,inputs[i])),
      h('button',{type:'button',class:'link st-all',style:'margin-bottom:12px',onclick:()=>{close();openKp()}},'My 401(k) comes out before this'),
      err,
      h('div',{class:'btns'},
        h('button',{type:'button',class:'txtb',style:'flex:1;height:44px',onclick:close},'Cancel'),
        h('button',{type:'button',class:'addbtn',style:'flex:1;padding:0;height:44px;grid-column:auto',onclick:save},'Save'))));
  document.body.append(ov);addEventListener('keydown',key);
  setTimeout(()=>{const i=inputs[Math.max(0,P.findIndex(p=>p.id===scope))]||inputs[0];if(i){i.focus();i.select()}},50);
}
function renderIncome(){
  let box=$('incline');
  if(!box){const t=document.querySelector('#p-budget .tot');if(!t)return;box=h('div',{id:'incline',class:'incline'});t.before(box)}
  const inc=income(scope);
  box.replaceChildren(h('span',{},'Monthly income ',h('b',{},fmt(inc))),h('button',{type:'button',class:'link',onclick:openIncome},'\u270f\ufe0f Edit income'),
    ...(scope==='all'||scope===myPerson().id?[h('button',{type:'button',class:'link cc-open',onclick:()=>openCashCal()},'\ud83d\udcc5 '+(solo()?'Tips':'My tips')+' and commission calendar')]:[]));   // your own private log, so never on someone else's tab
}


/* ---------- daily reminders ---------- */
const REMK='cc-rem',REMD='cc-rem-dismissed';
function remGet(){try{return {nudge:false,time:'20:00',...JSON.parse(localStorage.getItem(REMK)||'{}')}}catch(e){return{nudge:false,time:'20:00'}}}
function remSet(o){try{localStorage.setItem(REMK,JSON.stringify({...remGet(),...o}))}catch(e){}}
function loggedToday(){const t=ymd(new Date());return Object.values(state.expenses).some(e=>e.date===t&&!posted(e))}
function remICS(time){
  const [hh,mm]=time.split(':').map(Number),d=new Date();
  if(d.getHours()*60+d.getMinutes()>=hh*60+mm)d.setDate(d.getDate()+1);
  const p2=n=>String(n).padStart(2,'0'),day=d.getFullYear()+p2(d.getMonth()+1)+p2(d.getDate());
  const now=new Date(),stamp=now.getUTCFullYear()+p2(now.getUTCMonth()+1)+p2(now.getUTCDate())+'T'+p2(now.getUTCHours())+p2(now.getUTCMinutes())+'00Z';
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Sown//Reminders//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    'UID:common-cents-daily-reminder@commoncents','DTSTAMP:'+stamp,'DTSTART:'+day+'T'+p2(hh)+p2(mm)+'00','DURATION:PT15M','RRULE:FREQ=DAILY',
    'SUMMARY:Log today\u2019s expenses (Sown)','DESCRIPTION:Open Sown and add what you spent today.',
    'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:Log today\u2019s expenses','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n')+'\r\n';
}
function remDownload(){
  const blob=new Blob([remICS(remGet().time)],{type:'text/calendar'});
  const a=h('a',{href:URL.createObjectURL(blob),download:'sown-daily-reminder.ics'});
  document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);
}
function renderReminders(){
  let box=$('remcard');
  if(!box){const d=$('datacard');if(!d)return;box=h('div',{class:'card',id:'remcard'});d.after(box)}
  if(typingIn(box))return;
  const r=remGet();
  const tI=h('input',{type:'time',value:r.time,'aria-label':'Reminder time',onchange:e=>{remSet({time:e.target.value||'20:00'});renderNudge()}});
  const cb=h('input',{type:'checkbox','aria-label':'Show a reminder in the app',onchange:e=>{remSet({nudge:e.target.checked});renderNudge()}});cb.checked=!!r.nudge;
  box.replaceChildren(h('div',{class:'lbl',style:'margin-bottom:6px'},'Daily reminder'),
    h('div',{class:'hint',style:'margin:0 0 10px'},'Pick a time that works for you, like after dinner. Reminders are saved on this device.'),
    h('label',{style:'display:flex;align-items:center;gap:10px;margin-bottom:12px;font-size:14px'},'Remind me at',tI),
    h('button',{type:'button',class:'txtb',style:'width:100%;height:44px',onclick:remDownload},'\u23f0 Add a daily alert to my calendar'),
    h('div',{class:'hint',style:'margin:6px 0 12px'},'Opens your phone\u2019s calendar with a repeating event and alert. It works even when this app is closed. Open the downloaded file and tap Add.'),
    h('label',{class:'chk',style:'display:flex;align-items:center;gap:10px;font-size:14px'},cb,'Also remind me inside the app when I haven\u2019t logged anything today'));
}
function renderNudge(){
  let box=$('nudge');
  if(!box){const a=$('incline')||q1('#p-budget .tot');if(!a)return;box=h('div',{id:'nudge',class:'nudge',hidden:''});a.before(box);box.hidden=true}
  const r=remGet(),now=new Date(),[hh,mm]=r.time.split(':').map(Number);
  let dismissed=null;try{dismissed=localStorage.getItem(REMD)}catch(e){}
  const show=r.nudge&&now.getHours()*60+now.getMinutes()>=hh*60+mm&&!loggedToday()&&dismissed!==ymd(now);
  box.hidden=!show;
  if(!show){box.replaceChildren();return}
  box.replaceChildren(h('span',{},'\u23f0 You haven\u2019t logged an expense today.'),
    h('button',{type:'button',class:'link',onclick:openQuick},'Add one'),
    h('button',{type:'button',class:'ib','aria-label':'Dismiss for today',onclick:()=>{try{localStorage.setItem(REMD,ymd(new Date()))}catch(e){}renderNudge()}},'\u2715'));
}
setInterval(()=>{try{renderNudge()}catch(e){}},60000);

/* plan tabs */
document.querySelectorAll('.plantabs button').forEach(b=>b.onclick=()=>go(b.dataset.p));
$('fieldcard').onclick=()=>go('field');   // the site's security rules block onclick written in the page itself
$('journeycard').onclick=()=>go('journey');
$('t-plan').onclick=()=>go('plan');

/* ---------- start ---------- */
let started=false;   // true once we know this device is used without an account
function startLocal(){
  started=true;
  dbm=null;state=emptyState();localLoad();ghostless();syncFields();render();setStatus();renderAccount();
}
async function init(){
  showPage(location.hash.slice(1));
  fcSyncInputs(true);render();syncFields();
  $('gate').hidden=false;
  if(window.CC_MOVING)return;
  if(window.CC_BRING){                         // a budget kept only on this phone, carried over from the old address
    const go=await new Promise(ok=>showGate(h('h2',{},'Use this budget?'),h('p',{class:'gmute'},'This is the budget that was saved on your phone at the old address. Next, create an account or sign in, and it comes with you.'),
      gBtn('Use this budget',()=>ok(true)),gLink('Start fresh instead',()=>ok(false))));
    if(go)window.CC_BRING();
  }
  backend=await (window.CC_BACKEND||Promise.resolve(null));
  if(document.readyState==='loading')await new Promise(ok=>document.addEventListener('DOMContentLoaded',ok,{once:true}));   // the sign-in screen needs every file loaded, to see what is on this phone
  if(!backend){
    if(DEMO||!window.CC_BACKEND_ERROR){hideGate();startLocal();return}   // sample data, or a copy with no server set up
    showGate(h('h2',{},'Can\u2019t connect'),h('p',{class:'gmute'},'Check your internet and try again. Nothing you saved is lost.'),gBtn('Try again',()=>location.reload()));return;
  }
  if(backend.onSync)backend.onSync(setStatus);
  backend.onAuth(u=>{
    const was=authUser;authUser=u;setTimeout(()=>{if(authUser===u&&typeof premiumAuth==='function'&&typeof instantAuth==='function')premiumAuth(u)},u?600:0);   // the budget loads first; instant.js catches up if it wasn't ready
    if(!u){held=false;
      if(unsubHouses){try{unsubHouses()}catch(e){}unsubHouses=null}
      teardownHouse();houseList=[];render();syncFields();setStatus();
      if(resetToken){const t=resetToken;resetToken=null;gateReset(t)}else{let inv=false;try{inv=!!localStorage.getItem('cc-join')}catch(e){}
        if(startNew||phoneWaiting())gateAuth('up');else if(was||inv)gateAuth('in');else gateIntro();startNew=false}   // just signed out, or invited: straight to signing in
    }else{if(resetToken){const t=resetToken;resetToken=null;gateReset(t,true)}
      if(mustConfirm(u)){if(!held){held=true;gateConfirm(u.email)}}
      else if(held||!was||was.uid!==u.uid){held=false;startHouseholds()}}
  });
}
renderLayoutCard();
init();

/* ---------- installable app (PWA) ---------- */
let deferredInstall=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('install').hidden=false});
addEventListener('appinstalled',()=>{$('install').hidden=true;deferredInstall=null});
$('install').onclick=async()=>{
  if(!deferredInstall)return;
  deferredInstall.prompt();
  try{await deferredInstall.userChoice}catch(e){}
  deferredInstall=null;$('install').hidden=true;
};
if(!DEMO&&'serviceWorker' in navigator){
  let swReg=null,newVer=false;const had=!!navigator.serviceWorker.controller;
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{swReg=r}).catch(()=>{}));
  // move to a new version as soon as it is ready, but never while something is being typed
  const swap=()=>{if(newVer&&($('gate').hidden||$('boot'))&&!document.querySelector('.ov:not([hidden])')&&!typingIn(document.body)){newVer=false;location.reload()}};
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had){newVer=true;swap()}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(swReg)swReg.update().catch(()=>{});swap()});
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
}
