/* Premium: subscription, linked banks, and turning bank transactions into expenses.
   Uses app.js globals. Hidden unless config.js has premium.functionUrl, or this is the test version. */
const PCFG=((window.COMMON_CENTS_CONFIG||{}).premium)||{};
const PM={api:null,sub:null,conns:[],inbox:[],set:{household_id:null,auto_log:false,rules:{}},ready:false,busy:'',err:'',uid:null};
const demoBank=DEMO?window.CC_DEMO_BANK():null;
function premOn(){return DEMO||(!!PCFG.functionUrl&&!!backend&&!localOnly()&&!!authUser)}
const isPremium=()=>!!PM.sub&&['active','trialing','past_due'].includes(PM.sub.status)&&new Date(PM.sub.period_end).getTime()+3*864e5>Date.now();
/* purchases can come from a linked bank (Premium) or from instant alerts */
function instantOn(){return DEMO||(!!PCFG.instantUrl&&!!backend&&!localOnly()&&!!authUser)}
const feedOn=()=>isPremium()||instantOn();
const budgetId=()=>DEMO?'demo':activeHid;
const fresh=()=>PM.inbox.filter(x=>!x.skip_reason),skipped=()=>PM.inbox.filter(x=>x.skip_reason);

/* ---- live server, with the same calls as the sample bank in demo.js ---- */
function liveApi(){
  const rest=backend.rest,ids=l=>'('+l.map(x=>'"'+String(x).replace(/["\\]/g,'')+'"').join(',')+')';
  return{
    async load(){
      const [s,c,i,t]=await Promise.all([rest('/subscriptions?select=status,period_end,cancel_at_period_end'),rest('/bank_connections?select=id,institution,status,last_synced_at'),
        rest('/bank_inbox?status=eq.new&select=id,name,cents,grp,tag,tx_date,account_name,skip_reason,status&order=tx_date.desc&limit=1000'),rest('/bank_settings?select=household_id,auto_log,rules')]);
      return{sub:s[0]||null,conns:c,inbox:i,set:t[0]||null};
    },
    async checkout(){location.href=(await backend.fn('/checkout')).url},
    async portal(){location.href=(await backend.fn('/portal')).url},
    async connect(reconnect){
      if(!window.TellerConnect)await new Promise((ok,no)=>{const s=h('script',{src:'https://cdn.teller.io/connect/connect.js'});s.onload=ok;s.onerror=()=>no(new Error('Could not open bank linking. Check your connection.'));document.body.append(s)});
      const n=await backend.fn('/bank/nonce',{reconnect});
      const enrollment=await new Promise((ok,no)=>{
        const o={applicationId:n.applicationId,environment:n.environment,products:['transactions'],selectAccount:'multiple',nonce:n.nonce,onSuccess:ok,onExit:()=>ok(null),onFailure:()=>no(new Error('The bank could not be linked. Try again.'))};
        if(reconnect)o.enrollmentId=reconnect;
        window.TellerConnect.setup(o).open();
      });
      if(enrollment)await backend.fn('/bank/connect',{nonce:n.nonce,enrollment});
    },
    disconnect:id=>backend.fn('/bank/disconnect',{id}),
    sync:()=>backend.fn('/bank/sync'),
    prices:async symbols=>(await backend.fn('/prices',{symbols})).prices,
    homeValue:address=>backend.fn('/home-value',{address}),
    mark:(l,status)=>rest('/bank_inbox?id=in.'+encodeURIComponent(ids(l)),{method:'PATCH',body:JSON.stringify({status})}),
    save:s=>rest('/bank_settings?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({user_id:authUser.uid,...s})})
  };
}
function premiumAuth(u){
  if(u&&PM.api&&PM.uid===u.uid)return;
  PM.uid=u?u.uid:null;
  Object.assign(PM,{api:null,sub:null,conns:[],inbox:[],set:{household_id:null,auto_log:false,rules:{}},ready:false,err:''});
  if(u&&(premOn()||instantOn())){PM.api=liveApi();premStart()}
  if(typeof instantAuth==='function')instantAuth(u);
}
async function premLoad(){
  const who=PM.uid,d=await PM.api.load();
  if(who!==PM.uid)return;               // signed out or switched account while loading
  PM.sub=d.sub;PM.conns=d.conns;PM.inbox=d.inbox;if(d.set)PM.set={...PM.set,...d.set};PM.ready=true;
  if(PM.set.rules['*']){const rules={...PM.set.rules};delete rules['*'];PM.set.rules=rules;PM.api.save({rules}).catch(()=>{})}   // the old "add everything" choice is gone
}
async function premStart(){
  try{
    await premLoad();renderPremium();
    await autoLog();
    if(premOn()&&isPremium()&&PM.conns.length){await PM.api.sync();await premLoad();renderPremium();await autoLog()}
  }catch(e){console.error('premium',e.message)}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&PM.api&&!DEMO&&!PM.busy)premStart()});
setInterval(()=>{if(!document.hidden&&PM.api&&!DEMO&&!PM.busy&&feedOn())premStart()},5*6e4);
/* run one action at a time, showing progress and errors on the Premium card */
async function premDo(label,fn){
  if(PM.busy)return;PM.busy=label;PM.err='';renderPremium();
  try{await fn();await premLoad();PM.busy='';await autoLog()}
  catch(e){PM.err=(e&&e.message)||'Something went wrong. Try again.'}
  PM.busy='';renderPremium();
}

/* ---- transactions to expenses ---- */
/* what you chose last time for this store: n = label, g = group, t = tag, w = who.
   Store numbers are dropped, so "KROGER #12" and "KROGER #40" count as the same place. */
const ruleKey=n=>n.toLowerCase().replace(/[^a-z&]+/g,' ').trim()||n.toLowerCase();
const ruleOf=x=>Object.hasOwn(PM.set.rules,ruleKey(x.name))?PM.set.rules[ruleKey(x.name)]:null;
/* a store with no saved choice yet: the tag from the last expense logged under the same name */
const pastTag=x=>{const l=Object.values(state.expenses).filter(e=>e.tag&&e.name&&ruleKey(e.name)===ruleKey(x.name)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));return l.length?l[0].tag:''};
const prefill=x=>{const r=ruleOf(x),t=r&&r.t!=null?r.t:cleanTag(x.tag||pastTag(x));return{n:(r&&r.n)||x.name,g:grp({group:(r&&r.g)||x.grp,name:(r&&r.n)||x.name,tag:t}),t,r:!!(r&&r.r),w:fixWho((r&&r.w)||myPerson().id)}};
function learn(x,c){
  const s={rules:{...PM.set.rules,[ruleKey(x.name)]:c}};
  if(c.r)Object.assign(s,{auto_log:true,household_id:budgetId()});   // asked for this one to go in by itself
  Object.assign(PM.set,s);PM.api.save(s).catch(()=>{});
}
/* a repeating bill in the budget that this purchase is paying */
const labelKeys=x=>{const r=ruleOf(x);return[ruleKey(x.name),r&&r.n?ruleKey(r.n):'']};
const billOf=x=>(state.cfg.bills||[]).find(b=>labelKeys(x).includes(ruleKey(b.name)));
const billExpId=(b,x)=>billIdFor(b,x.tx_date);
const sameName=(x,e)=>labelKeys(x).includes(ruleKey(e.name));
/* already in the budget: this month's (or week's) copy of the same bill, or the same amount typed in within 3 days */
function twin(x,list){
  const b=billOf(x),paid=b&&list.find(e=>e.id===billExpId(b,x));if(paid)return paid;
  const t=new Date(x.tx_date+'T12:00').getTime();
  return list.find(e=>!e.bank&&e.cents===x.cents&&e.date&&Math.abs(new Date(e.date+'T12:00').getTime()-t)<=3*864e5);
}
function toExpense(x,c){
  const b=billOf(x),pays=b&&!state.expenses[billExpId(b,x)]?b:null;   // paying a bill takes that bill's place for the month or week, so it can't be counted twice
  const e={id:pays?billExpId(b,x):'bk-'+x.id,...(pays?{bill:b.id}:{}),name:c.n,cents:x.cents,group:c.g,who:c.w,date:x.tx_date,created:Date.now(),bank:true};
  if(c.t)e.tag=c.t;setGroup(e,c.g);setPay(e,c.p!==undefined?c.p:guessPay(c.n));stampSplit(e);return e;
}
/* save the expense first, then mark it done: if saving fails it stays in the review list.
   The id comes from the bank, so a repeat can never add it twice. */
async function logItem(x,c){
  const e=toExpense(x,c);
  if(dbm)await dbm.doc('expenses/'+e.id).set(e);
  state.expenses[e.id]=e;
  await PM.api.mark([x.id],'added');
  PM.inbox=PM.inbox.filter(i=>i.id!==x.id);
  return e;
}
let revBusy=false;
async function review(fn){
  if(revBusy)return;revBusy=true;
  try{await fn()}catch(e){toast('Could not save that. Check your connection and try again.')}
  revBusy=false;render();drawReview();
}
const addOne=(x,c)=>review(async()=>{
  learn(x,{n:c.n,g:c.g,t:c.t,w:c.w,...(c.r&&c.g==='fixed'?{r:true}:{})});
  const e=await logItem(x,c);
  toast('Added '+c.n+payNote(e),()=>review(async()=>{await PM.api.mark([x.id],'new');deleteExpense(e.id);PM.inbox=[x,...PM.inbox];later.add(x.id);if(c.r)learn(x,{n:c.n,g:c.g,t:c.t,w:c.w})}));
});
const ignore=x=>review(async()=>{await PM.api.mark([x.id],'dismissed');PM.inbox=PM.inbox.filter(i=>i.id!==x.id);
  toast('Ignored '+x.name,()=>review(async()=>{await PM.api.mark([x.id],'new');PM.inbox=[x,...PM.inbox];later.add(x.id)}))});
const addAll=()=>review(async()=>{
  const list=fresh().filter(x=>!twin(x,Object.values(state.expenses)));
  for(const x of list)await logItem(x,prefill(x));
  toast(list.length+(list.length===1?' expense':' expenses')+' added');
});
/* automatic logging: only fixed expenses that repeat, only into the budget you chose.
   That means a store you marked "this repeats", or one that pays a fixed bill already in the budget.
   Everything else waits for you to pick where it goes. */
const repeats=()=>Object.entries(PM.set.rules).filter(([k,r])=>k!=='*'&&r&&r.r&&r.g==='fixed');
const mayAuto=x=>{const r=ruleOf(x),b=billOf(x);return!!(r&&r.r&&r.g==='fixed')||!!(b&&b.group==='fixed'&&(!r||r.g==='fixed'))};
const autoHere=()=>PM.set.auto_log&&feedOn()&&!!budgetId()&&PM.set.household_id===budgetId();
let autoBusy=false;
async function autoLog(){
  if(autoBusy||!autoHere()||!fresh().some(mayAuto))return;
  autoBusy=true;let n=0;const hid=budgetId();
  try{
    const have=dbm?(await backend.rest('/docs?household_id=eq.'+encodeURIComponent(hid)+'&kind=eq.expense&select=data&limit=5000')).map(r=>r.data):Object.values(state.expenses);
    for(const x of fresh()){
      if(hid!==budgetId())break;        // budget switched mid-way
      if(!mayAuto(x)||later.has(x.id))continue;   // put back with Undo: wait to be asked
      const d=twin(x,have);
      if(d){if(sameName(x,d)&&d.cents===x.cents){await PM.api.mark([x.id],'dismissed');PM.inbox=PM.inbox.filter(i=>i.id!==x.id)}continue}   // already there: nothing to add
      const b=billOf(x),c=prefill(x);if(b&&!ruleOf(x))Object.assign(c,{n:b.name,g:b.group,t:b.tag||'',w:fixWho(b.who)});
      have.push(await logItem(x,c));n++;
    }
  }catch(e){console.error('auto log',e.message)}
  autoBusy=false;
  if(n){render();if(typeof renderInstant==='function')renderInstant();toast(n+(n===1?' repeating expense':' repeating expenses')+' added for you')}
}
/* budgets open after sign-in, so try again once one is ready */
let lastBudget=null;
function watchBudget(){if(budgetId()!==lastBudget){lastBudget=budgetId();if(lastBudget)setTimeout(autoLog,1500)}}

/* ---- pop-up on the Budget screen: one new expense at a time ---- */
const later=new Set();   // put off with "Later": still in the review list, won't pop up again until the app is reopened
let popOv=null;
const popQueue=()=>{const have=Object.values(state.expenses);return fresh().filter(x=>!later.has(x.id)&&!(autoHere()&&mayAuto(x)&&!twin(x,have)))};
function maybePop(){
  if(popOv||revBusy||autoBusy||PM.busy||!PM.ready||!feedOn()||!budgetId()||document.hidden)return;
  if(page!=='budget'||flowSec.budget!=='overview'||!$('gate').hidden||document.querySelector('.ov:not([hidden])'))return;
  const a=document.activeElement;if(a&&/INPUT|SELECT|TEXTAREA/.test(a.tagName))return;
  const list=popQueue();if(list.length)openPop(list[0],list.length);
}
setInterval(maybePop,1000);
function closePop(){if(popOv){popOv.remove();popOv=null;removeEventListener('keydown',popKey)}}
const popLater=()=>{popQueue().forEach(x=>later.add(x.id));closePop()};
function popKey(e){if(e.key==='Escape')popLater()}
function openPop(x,count){
  const c=prefill(x),known=!!ruleOf(x),dup=twin(x,Object.values(state.expenses));
  const name=h('input',{id:'pop-name',maxlength:'80',value:c.n,autocomplete:'off'}),tag=h('input',{id:'pop-tag',maxlength:'30',value:c.t,autocomplete:'off',placeholder:'Optional'}),tags=tagPick(tag).el;
  const who=solo()?null:h('select',{id:'pop-who'},people().map(p=>h('option',{value:p.id},p.name)),h('option',{value:'shared'},togName()));if(who)who.value=c.w;
  /* like the full form: the label and tag suggest Fixed costs or Spending, until someone picks */
  let picked=known||!['fixed','spend'].includes(c.g);
  const setG=k=>{c.g=k;groups.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.g===k)));recBox.hidden=k!=='fixed'};
  const guess=()=>{if(!picked)setG(x.grp==='fixed'||isNeed({name:name.value,tag:tag.value})?'fixed':'spend')};name.addEventListener('input',guess);tag.addEventListener('input',guess);
  const groups=h('div',{class:'popg',role:'group','aria-label':'Move to'},GROUPS.map(g=>h('button',{type:'button','data-g':g.k,'aria-pressed':String(g.k===c.g),onclick:()=>{picked=true;setG(g.k)}},h('span',{class:'dot',style:'background:'+g.c}),g.n)));
  const rec=h('input',{type:'checkbox',id:'pop-rec'});rec.checked=c.r;
  const recBox=h('label',{class:'pswitch poprec'},rec,h('span',{},h('b',{},'This repeats'),h('small',{},'Every week, every month or any other time. From now on, add it to Fixed costs without asking.')));recBox.hidden=c.g!=='fixed';
  const pay=Object.keys(state.payoffs).length?paySelect(guessPay(c.n),{id:'pop-pay'}):null;
  if(pay){let mine=false;pay.addEventListener('change',()=>{mine=true});name.addEventListener('input',()=>{if(!mine)pay.value=guessPay(name.value)})}
  const add=()=>{closePop();addOne(x,{...(pay?{p:pay.value}:{}),n:name.value.trim().slice(0,80)||x.name,g:c.g,t:cleanTag(tag.value),w:who?who.value:c.w,r:c.g==='fixed'&&rec.checked})};
  const skip=()=>{closePop();ignore(x)};
  popOv=h('div',{class:'ov popov',onclick:e=>{if(e.target===popOv)popLater()}},h('form',{class:'pop',role:'dialog','aria-label':'New expense',onsubmit:e=>{e.preventDefault();if(dup)skip();else add()}},
    h('div',{class:'poptop'},h('span',{},known?'Same as last time?':'New expense'),count>1?h('span',{},count+' to go'):null),
    h('div',{class:'popamt'},fmt(x.cents)),
    h('div',{class:'rmeta'},x.name+' \u00b7 '+dayLabel(x.tx_date)+' \u00b7 '+x.account_name),
    dup?h('p',{class:'rdup'},'Looks like \u201c'+dup.name+'\u201d, which you already logged.'):null,
    h('label',{for:'pop-name'},'Label'),name,
    h('label',{},'Move to'),groups,recBox,
    h('div',{class:'poprow'},h('div',{},h('label',{for:'pop-tag'},'Tag'),tag),who?h('div',{},h('label',{for:'pop-who'},'Spent by'),who):null),tags,
    pay?h('label',{for:'pop-pay'},'Payoff'):null,pay,
    h('button',{class:'addbtn'},dup?'Skip, already logged':'Add expense'),
    h('div',{class:'popact'},h('button',{type:'button',class:'link',onclick:dup?add:skip},dup?'Add it anyway':'Not an expense'),
      count>1?h('button',{type:'button',class:'link',onclick:()=>{popLater();openReview()}},'See all'):null,
      h('button',{type:'button',class:'link',onclick:popLater},'Later'))));
  document.body.append(popOv);addEventListener('keydown',popKey);
}

/* ---- screens ---- */
function openPremium(){openSettings();setSec('premium')}
function renderPremium(){
  watchBudget();
  const on=premOn()&&PM.ready,show=on&&!isPremium();
  const ad=(id,after)=>{let b=$(id);if(!b){if(!after)return;b=h('button',{type:'button',id,class:'pban',onclick:openPremium},h('span',{},h('b',{},'Skip the typing'),h('small',{},'Premium brings in your bank spending.')),h('em',{},(PCFG.price||'$7.99')+'/mo'));after.after(b)}b.hidden=!show};
  ad('prem-ad-budget',$('groups'));ad('prem-ad-cal',q1('#p-cal .card.cal'));
  let r=$('prem-review');
  if(!r){r=h('button',{type:'button',id:'prem-review',class:'pban prev',onclick:openReview});$('p-budget').querySelector('.tot').before(r)}
  const n=fresh().length;r.hidden=!(PM.ready&&feedOn()&&n);
  r.replaceChildren(h('span',{},h('b',{},n+(n===1?' new transaction':' new transactions')),h('small',{},'Ready to label and add')),h('em',{},'Review'));
  renderPremCard();if(typeof renderInstant==='function'&&!$('instcard').childElementCount)renderInstant();
}
function renderPremCard(){
  const box=$('premcard');if(!box||!premOn())return;
  const price=PCFG.price||'$7.99',err=PM.err?h('div',{class:'err',role:'alert',style:'margin:8px 0'},PM.err):null,put=(...k)=>box.replaceChildren(...k.flat().filter(Boolean));
  const btn=(t,busy,fn,cls)=>{const b=gBtn(PM.busy===busy?busy:t,fn,cls);if(PM.busy)b.disabled=true;return b};
  if(!PM.ready){put(h('div',{class:'hint'},'Loading\u2026'));return}
  if(!isPremium()){
    const row=(t,a,b)=>h('tr',{},h('td',{},t),h('td',{},a),h('td',{},b)),Y='\u2713',N='\u2013';
    put(h('div',{class:'phero'},'Let your bank do the logging'),h('div',{class:'gmute'},price+' a month. Cancel any time.'),
      h('table',{class:'pcmp'},h('tr',{},h('th',{},''),h('th',{},'Free'),h('th',{},'Premium')),
        row('Budgets, goals, payoffs and reports',Y,Y),row('Shared budgets',Y,Y),row('Link up to 3 banks',N,Y),row('Bank spending added for you to label',N,Y),PCFG.marketPrices?row('Investment prices kept up to date',N,Y):null,row('No banner',N,Y)),
      err,btn('Get Premium','Opening checkout\u2026',()=>premDo('Opening checkout\u2026',()=>PM.api.checkout())),
      h('div',{class:'hint'},DEMO?'This is the test version. No payment is taken.':'Free stays free, for as long as you want.'));
    return;
  }
  const end=new Date(PM.sub.period_end).toLocaleDateString('en-US',{month:'long',day:'numeric'});
  const here=PM.set.household_id===budgetId(),other=!here&&PM.set.household_id&&(houseList.find(x=>x.id===PM.set.household_id)||{}).name;
  const auto=h('input',{type:'checkbox',id:'prem-auto',onchange:e=>{
    const v=e.target.checked;
    premDo('Saving\u2026',async()=>{const s={auto_log:v,household_id:budgetId()};await PM.api.save(s);Object.assign(PM.set,s)});
  }});auto.checked=!!PM.set.auto_log&&here;auto.disabled=!!PM.busy;
  put(h('div',{class:'phero'},'You have Premium'),
    h('div',{class:'gmute',style:'margin-bottom:12px'},PM.sub.status==='past_due'?'Your last payment did not go through. Update your card to keep Premium.':(PM.sub.cancel_at_period_end?'Ends ':'Renews ')+end+'.'),
    PM.conns.map(c=>h('div',{class:'prow3'},h('span',{},h('b',{},c.institution),
        c.status==='reconnect'?h('small',{class:'bad'},'Your bank needs you to sign in again.'):h('small',{},c.status==='delayed'?'The bank is not responding. We will keep trying.':c.last_synced_at?'Updated '+new Date(c.last_synced_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Getting transactions')),
      c.status==='reconnect'?btn('Sign in','Linking\u2026',()=>premDo('Linking\u2026',()=>PM.api.connect(c.id)),'txtb'):null,
      btn('Remove','Removing\u2026',()=>askConfirm('Remove '+c.institution+'?','Expenses already in your budget stay. Transactions waiting for review are deleted.',()=>premDo('Removing\u2026',()=>PM.api.disconnect(c.id))),'txtb'))),
    PM.conns.length?h('label',{class:'pswitch'},auto,h('span',{},h('b',{},'Add repeating fixed expenses for me'),
      h('small',{},auto.checked?'Only fixed expenses you marked \u201cThis repeats\u201d. Everything else pops up for you to sort.':other&&PM.set.auto_log?'Currently logging into \u201c'+other+'\u201d. Turn on to use this budget instead.':'Off: every expense pops up, with repeats already filled in.'))):null,
    err,
    PM.conns.length<3?btn(PM.conns.length?'Link another bank':'Link your bank','Linking\u2026',()=>premDo('Linking\u2026',async()=>{await PM.api.connect();closeSettings();flowSec.budget='overview';go('budget')}),PM.conns.length?'txtb gwide':'addbtn'):null,
    DEMO&&PM.conns.length?btn('Pretend I just bought gas','Checking\u2026',()=>premDo('Checking\u2026',async()=>{await PM.api.later();closeSettings();flowSec.budget='overview';go('budget')}),'txtb gwide'):null,
    fresh().length?gBtn('Review '+fresh().length+' new',()=>{closeSettings();openReview()},'txtb gwide'):null,
    h('div',{class:'hint'},'People you share a budget with can\u2019t see your bank transactions until they are added to that budget. We never see your bank password.'),
    h('div',{style:'margin-top:14px'},btn(DEMO?'Cancel Premium':'Manage or cancel subscription','Opening\u2026',()=>premDo('Opening\u2026',()=>PM.api.portal()),'link')));
}
let revOv=null;
function closeReview(){if(revOv){revOv.remove();revOv=null;removeEventListener('keydown',revKey)}}
function revKey(e){if(e.key==='Escape')closeReview()}
function openReview(){
  if(revOv)return;blurNow();
  revOv=h('div',{class:'ov',onclick:e=>{if(e.target===revOv)closeReview()}},h('div',{class:'sheet',role:'dialog','aria-label':'Review bank transactions'}));
  document.body.append(revOv);addEventListener('keydown',revKey);drawReview();
}
function drawReview(){
  if(!revOv)return;
  const list=fresh(),sk=skipped(),have=Object.values(state.expenses),clean=list.filter(x=>!twin(x,have)).length;
  const meta=x=>dayLabel(x.tx_date)+' \u00b7 '+x.account_name;
  revOv.firstChild.replaceChildren(...[
    h('div',{class:'sh'},h('h2',{},'Review transactions'),h('button',{class:'ib','aria-label':'Close',onclick:closeReview},'\u2715')),
    clean>1?gBtn('Add all '+clean,addAll,'addbtn rall'):null,
    list.length?null:h('div',{class:'empty'},'All caught up. New bank spending will appear here.'),
    ...list.map(x=>{
      const c=prefill(x),dup=twin(x,have),sel=h('select',{'aria-label':'Group for '+x.name},GROUPS.map(g=>h('option',{value:g.k},g.n)));sel.value=c.g;
      return h('div',{class:'ritem'},h('div',{class:'rtop'},h('b',{},c.n),h('b',{},fmt(x.cents))),h('div',{class:'rmeta'},meta(x)+(c.t?' \u00b7 #'+c.t:'')+' ',h('button',{type:'button',class:'link','aria-label':'Edit '+c.n,onclick:()=>{closeReview();openPop(x,1)}},'Edit')),
        dup?h('p',{class:'rdup'},'Looks like \u201c'+dup.name+'\u201d, which you already logged.'):null,
        h('div',{class:'ract'},sel,h('button',{type:'button',class:'txtb',onclick:()=>ignore(x)},'Ignore'),h('button',{type:'button',class:dup?'txtb':'addbtn',onclick:()=>addOne(x,{...c,g:sel.value})},dup?'Add anyway':'Add')));
    }),
    sk.length?h('details',{},h('summary',{},sk.length+' left out so nothing counts twice'),...sk.map(x=>h('div',{class:'prow3'},h('span',{},h('b',{},x.name+' \u00b7 '+fmt(x.cents)),h('small',{},x.skip_reason+' \u00b7 '+dayLabel(x.tx_date))),h('button',{type:'button',class:'txtb',onclick:()=>addOne(x,prefill(x))},'Add')))):null
  ].filter(Boolean));
}
/* back from checkout: Stripe can take a few seconds to confirm */
(async function(){
  let back=false;try{const u=new URL(location.href);if(u.searchParams.has('upgraded')){back=true;u.searchParams.delete('upgraded');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}
  if(!back)return;
  for(let i=0;i<20;i++){
    await new Promise(r=>setTimeout(r,1500));
    if(!PM.api)continue;
    try{await premLoad()}catch(e){}
    if(isPremium()){renderPremium();openPremium();toast('Welcome to Premium');return}
  }
  toast('Thanks. Premium can take a minute to turn on.');
})();
if(DEMO){PM.api=demoBank;premStart()}
