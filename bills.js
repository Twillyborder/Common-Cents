/* Repeating expenses: the "Repeats" switch on the full form and the edit form, and the list inside the Fixed costs bucket.
   A repeat is an entry in cfg.bills; runBills (app.js) posts it each time it is due: once a month, or every wk weeks. off:true pauses one without losing it.
   Amounts change (water, electric), so each posted entry carries ask:true and a pop-up checks the amount. It counts at the last amount until then.
   auto:true on a repeat means its amount never changes: it posts without asking. */
const repeatOf=e=>e.bill?bills().find(b=>b.id===e.bill):undefined;
const billOn=e=>{const b=repeatOf(e);return!!b&&!b.off};
const posted=e=>String(e.id).startsWith('r-');            // added by the app, not typed in
const isBill=e=>!!e.bill&&(posted(e)||billOn(e));
const nextKey=k=>shiftKey(k,1);
const dayOrd=d=>d+ordSuf(d);
const addDays=(ds,n)=>{const [y,m,d]=ds.split('-').map(Number);return ymd(new Date(y,m-1,d+n))};
/* how often. wk is a number of weeks; 0 is once a month */
const OFTEN=[[1,'Every week'],[2,'Every 2 weeks'],[0,'Every month']];
const oftenName=b=>b.wk?(OFTEN.find(o=>o[0]===b.wk)||[0,'Every '+b.wk+' weeks'])[1]:'Every month';
const oftenSay=(wk,ds)=>wk?oftenName({wk}).toLowerCase()+' on '+new Date(ds+'T12:00').toLocaleDateString('en-US',{weekday:'long'}):'on the '+dayOrd(+ds.slice(8,10))+' of every month';
/* every time a repeat is due, first to last, without end: stop once past the date you need.
   Monthly: from month b.start, id ends in the month. By weeks: every b.wk weeks from the date b.from, id ends in the date. */
function* billTimes(b){
  if(b.wk)for(let d=b.from;;d=addDays(d,7*b.wk))yield{id:'r-'+b.id+'-'+d,date:d};
  for(let k=b.start||ym(new Date());;k=nextKey(k))yield{id:'r-'+b.id+'-'+k,date:billDate(b,k)};
}
/* the entry a payment made on date ds is for: that month's, or by weeks the nearest one */
function billIdFor(b,ds){
  if(!b.wk)return'r-'+b.id+'-'+ds.slice(0,7);
  const t=x=>new Date(x+'T12:00').getTime();
  return'r-'+b.id+'-'+addDays(b.from,Math.round((t(ds)-t(b.from))/(7*b.wk*864e5))*7*b.wk);
}
const weekAfter=(from,wk,after)=>{while(from<=after)from=addDays(from,7*wk);return from};
/* the fields for repeating every wk weeks from a date. The far-off start keeps a phone still on an older version, which only knows months, from adding it monthly too. */
const byWeeks=(wk,from)=>({wk,from,start:'9999-12'});
/* on again: carry on from the next time it is due, without filling in the time it was off */
function resumeKey(b){const now=ym(new Date()),k=billDate(b,now)>ymd(new Date())?now:nextKey(now);return b.start&&b.start>k?b.start:k}
function setBillOn(id,on){setCfg({bills:bills().map(b=>{if(b.id!==id)return b;const n={...b};if(on){delete n.off;if(b.wk)n.from=weekAfter(b.from,b.wk,ymd(new Date()));else n.start=resumeKey(b)}else n.off=true;return n})})}
/* change how often repeat b happens, counting from expense n. Starts after what is already logged for it, and fills in nothing from before today. */
function setOften(b,n,wk){
  const today=ymd(new Date()),last=Object.values(state.expenses).reduce((m,e)=>e.bill===b.id&&e.date>m?e.date:m,n.date),x={...b,day:+n.date.slice(8,10)};
  delete x.off;delete x.wk;delete x.from;
  if(wk){const yest=addDays(today,-1);Object.assign(x,byWeeks(wk,weekAfter(n.date,wk,last>yest?last:yest)))}
  else{const now=ym(new Date()),nx=nextKey(last.slice(0,7)),k=billDate(x,now)>=today?now:nextKey(now);x.start=nx>k?nx:k}
  setCfg({bills:bills().map(y=>y.id===b.id?x:y)});
}
/* what a changed switch or how-often means for expense n. Links n to its repeat, and returns the settings change to make once n is saved. */
function repeatChange(n,on,own,wk){
  const had=repeatOf(n),moved=!!had&&on&&wk!==(had.wk||0);
  if(on===billOn(n)&&!moved)return null;
  if(!on)return()=>{setBillOn(had.id,false);toast(n.name+' won\u2019t repeat any more',()=>setBillOn(had.id,true))};
  if(stillLoading()){loadingNote();return null}
  const note=()=>toast(n.name+' repeats '+oftenSay(wk,n.date));
  if(had)return()=>{if(moved)setOften(had,n,wk);else setBillOn(had.id,true);note()};
  const nx=nextKey(n.date.slice(0,7)),now=ym(new Date());
  const b={id:'b'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),name:n.name,cents:n.cents,day:+n.date.slice(8,10),group:n.group,who:n.who,
    ...(wk?byWeeks(wk,weekAfter(addDays(n.date,7*wk),wk,addDays(now+'-01',-1))):{start:nx>now?nx:now})};   // either way, fills in this month but no earlier one
  if(typeof n.need==='boolean')b.need=n.need;if(n.goal)b.goal=n.goal;if(n.tag)b.tag=n.tag;if(n.who==='shared'&&own)b.pcts={...own};
  n.bill=b.id;return()=>{setCfg({bills:[...bills(),b]});note()};
}
/* a labelled on/off switch. note(on) gives the small line under it */
function switchRow(label,on,note,change){
  const i=h('input',{type:'checkbox',role:'switch',class:'sw','aria-label':label}),s=h('small',{});i.checked=on;
  const draw=()=>{const t=note?note(i.checked):'';s.textContent=t;s.hidden=!t};
  i.addEventListener('change',()=>{draw();if(change)change(i.checked)});draw();
  return{el:h('label',{class:'full swrow'},h('span',{},label,s),i),on:()=>i.checked,set:v=>{i.checked=v;draw()},draw};
}
/* the Repeats switch, and how often under it once it is on. b is the repeat the expense already has, if any */
function repeatRow(dateOf,b){
  const was=!!b&&!b.off,wk0=b&&b.wk||0,wk=()=>+often.value;
  const often=h('select',{'aria-label':'How often it repeats',onchange:()=>sw.draw()},OFTEN.map(([v,t])=>h('option',{value:v},t)));
  if(!OFTEN.some(o=>o[0]===wk0))often.append(h('option',{value:wk0},oftenName(b)));
  often.value=wk0;
  const sw=switchRow('Repeats',was,on=>{
    often.hidden=!on;
    if(!on)return was?'It stops after you save. Past ones stay.':'';
    const say=oftenSay(wk(),dateOf()||ymd(new Date()));
    return!was?'Adds itself '+say+'. You can change the amount when it does.':wk()===wk0?'Other changes here are for this one only.':'From now on it adds itself '+say+'.';
  });
  sw.el.className='swrow';
  return{el:h('div',{class:'full reprow'},sw.el,often),on:sw.on,wk,draw:sw.draw,set:v=>{often.value=0;sw.set(v)}};
}
let fRep=null;
function renderRepeat(){
  if(fRep)return;fRep=repeatRow(()=>$('f-date').value);
  $('f-pay').before(fRep.el);$('f-date').addEventListener('input',()=>fRep.draw());
}
/* the next date a repeat is due */
function billNext(b){
  const today=ymd(new Date()),skip=state.cfg.billSkip||[];
  for(const{id,date}of billTimes(b))if(date>today&&!state.expenses[id]&&!skip.includes(id))return date;
}
function billSection(){
  const list=bills().filter(b=>onTab(b.who)).map(b=>({b,nx:b.off?'':billNext(b)})).sort((x,y)=>!!x.b.off-!!y.b.off||x.nx.localeCompare(y.nx)||x.b.name.localeCompare(y.b.name));
  return[h('div',{class:'dh'},h('span',{},'Repeating')),
    ...(list.length?list.map(({b,nx})=>{
      const g=GROUPS.find(x=>x.k===grp(b))||GROUPS[0];
      const sw=switchRow('Repeat '+b.name,!b.off,null,v=>setBillOn(b.id,v));sw.el.className='';sw.el.replaceChildren(sw.el.querySelector('input'));
      return h('div',{class:'ex'+(b.off?' off':'')},h('div',{class:'bar4',style:'background:'+g.c}),
        h('div',{},h('div',{class:'n'},b.name),
          h('div',{class:'d'},(b.off?'Off':oftenName(b)+' \u00b7 Next '+dayLabel(nx))+(g.k==='fixed'?'':' \u00b7 '+g.n)+(solo()?'':' \u00b7 '+(b.who==='shared'?togName():nm(b.who))),
            b.off?h('button',{type:'button',class:'x',onclick:()=>askConfirm('Remove '+b.name+'?','It is taken off this list. Past ones stay.',()=>setCfg({bills:bills().filter(x=>x.id!==b.id)}))},'Remove'):null),
          b.off?null:h('div',{class:'d'},b.auto?'Same every time':'Asks the amount',
            h('button',{type:'button',class:'x','aria-label':(b.auto?'Ask me the amount of ':'Don\u2019t ask me the amount of ')+b.name,onclick:()=>setBill(b.id,{auto:!b.auto})},b.auto?'Ask me':'Don\u2019t ask'))),
        h('div',{class:'r bill-r'},h('div',{class:'a'},fmt(b.cents)),sw.el));
    }):[h('div',{class:'hint'},'Nothing repeats yet. Rent, subscriptions and loan payments are good ones to add.')]),
    h('button',{type:'button',class:'link st-all',onclick:()=>{closeBucket();openFull('','','');$('f-group').value='fixed';fGrpSet=true;fGoal.draw('');fRep.set(true)}},'Add a repeating expense')];
}

/* ---- when a repeat comes due: a pop-up with its amount, to confirm or change ---- */
const setBill=(id,o)=>setCfg({bills:bills().map(b=>b.id===id?{...b,...o}:b)});
const billLater=new Set();   // put off: stays on the Overview button, won't pop up again until the app is reopened
let billOv=null,billOvId='',billFit=null;
/* someone else's own bill is theirs to check, if they have their own account */
function billMine(w){
  const L=state.cfg.links||{},my=authUser&&L[authUser.uid]||myPerson().id;
  return w==='shared'||w===my||!Object.values(L).includes(w);
}
const billsDue=()=>Object.values(state.expenses).filter(e=>e.ask&&billMine(e.who||'a')).sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name));
const billBefore=e=>Object.values(state.expenses).filter(x=>x.bill===e.bill&&!x.ask&&x.date<e.date).sort((a,b)=>b.date.localeCompare(a.date))[0];
/* save the amount for e. The newest one is what the next one starts from. */
function billSettle(e,cents,auto){
  const n={...e};delete n.ask;if(cents!==part(e)){n.cents=cents;delete n.mine}
  state.expenses[n.id]=n;persistExp(n);
  const b=repeatOf(n),newest=!Object.values(state.expenses).some(x=>x.bill===n.bill&&x.date>n.date);
  if(b&&(auto||newest&&n.cents!==b.cents))setBill(b.id,{...(newest?{cents:n.cents}:{}),...(auto?{auto:true}:{})});else render();
  return()=>{state.expenses[e.id]=e;billLater.add(e.id);persistExp(e);if(b)setBill(b.id,{cents:b.cents,auto:!!b.auto});else render()};
}
function closeBill(){
  if(!billOv)return;blurNow();billOv.remove();billOv=null;billOvId='';removeEventListener('keydown',billKey);
  if(window.visualViewport){visualViewport.removeEventListener('resize',billFit);visualViewport.removeEventListener('scroll',billFit)}
}
const billPutOff=()=>{billsDue().forEach(e=>billLater.add(e.id));closeBill()};
function billKey(e){if(e.key==='Escape')billPutOff()}
function billPop(){
  if(billOv||document.hidden||stillLoading()||page!=='budget'||flowSec.budget!=='overview'||!$('gate').hidden||document.querySelector('.ov:not([hidden]),.story,.rp-cele'))return;
  const a=document.activeElement;if(a&&/INPUT|SELECT|TEXTAREA/.test(a.tagName))return;
  const l=billsDue().filter(e=>!billLater.has(e.id));if(l.length)openBill(l[0],l.length);
}
setInterval(billPop,1000);
function openBill(e,count){
  closeBill();billOvId=e.id;
  const g=GROUPS.find(x=>x.k===grp(e))||GROUPS[0],old=billBefore(e),now=()=>state.expenses[e.id]||e;
  const am=h('input',{class:'billamt',inputmode:'decimal','aria-label':'Amount',autocomplete:'off',value:(part(e)/100).toFixed(2)});
  const er=h('div',{class:'err',role:'alert'}),ok=h('button',{class:'addbtn'});
  const draw=()=>{const c=parseMoney(am.value);er.textContent='';ok.textContent=c>0?'Confirm '+fmt(c):'Confirm'};
  am.addEventListener('input',draw);am.addEventListener('focus',()=>am.select());draw();
  const rb=repeatOf(e),byWk=!!rb&&!!rb.wk;
  const same=rb?switchRow(byWk?'Same amount every time':'Same amount every month',false,v=>v?'It will add itself from now on, without asking.':'You\u2019ll be asked again next '+(byWk?'time.':'month.')):null;
  const save=()=>{
    const c=parseMoney(am.value);
    if(!(c>0)){er.textContent=unclear(am.value)?UNCLEAR:'Enter an amount greater than 0.';am.focus();return}
    closeBill();const undo=billSettle(now(),c,!!same&&same.on());toast(e.name+' saved at '+fmt(c),undo);
  };
  const all=()=>{const l=billsDue();closeBill();const u=l.map(x=>billSettle(x,part(x)));toast(l.length+' bills confirmed',()=>u.reverse().forEach(f=>f()))};
  billOv=h('div',{class:'ov popov',onclick:x=>{if(x.target===billOv)billPutOff()}},h('form',{class:'pop billpop',role:'dialog','aria-label':e.name+' is due',onsubmit:x=>{x.preventDefault();save()}},
    h('div',{class:'poptop'},h('span',{},'Repeating '+(g.k==='save'||g.k==='invest'?'entry':'expense')),count>1?h('span',{},count+' to check'):null),
    h('div',{class:'billname'},e.name),
    h('div',{class:'rmeta'},h('span',{class:'dot',style:'background:'+g.c}),' '+g.n+' \u00b7 '+dayLabel(e.date)+(solo()?'':' \u00b7 '+nm(e.who||'a'))),
    h('label',{class:'billbox'},h('span',{},'$'),am,h('small',{},'Tap to change')),
    h('div',{class:'hint billlast'},old?'Last time: '+fmt(part(old))+' on '+dayLabel(old.date):byWk?'Is this what it was this time?':'Is this what it was this month?'),er,
    ok,same?same.el:null,
    h('div',{class:'popact'},h('button',{type:'button',class:'link',onclick:()=>{const x=now();closeBill();deleteUndo(x)}},byWk?'Skip this one':'Skip this month'),
      count>1?h('button',{type:'button',class:'link',onclick:all},'Confirm all '+count):null,
      h('button',{type:'button',class:'link',onclick:billPutOff},'Later'))));
  /* keep Confirm above the phone's keypad */
  billFit=()=>{const v=window.visualViewport;if(billOv&&v){billOv.style.bottom='auto';billOv.style.top=v.offsetTop+'px';billOv.style.height=v.height+'px';billOv.firstChild.style.maxHeight=(v.height-8)+'px'}};
  document.body.append(billOv);addEventListener('keydown',billKey);
  if(window.visualViewport){visualViewport.addEventListener('resize',billFit);visualViewport.addEventListener('scroll',billFit)}
  billFit();ok.focus({preventScroll:true});
}
/* the button on Overview for any that were put off */
function renderBillAsk(){
  if(billOv&&!(state.expenses[billOvId]||{}).ask)closeBill();   // checked on another phone, or the budget was switched
  let b=$('billcheck');const l=billsDue();
  if(!b){const a=q1('#p-budget .tot');if(!a)return;b=h('button',{type:'button',id:'billcheck',class:'pban',onclick:()=>{const d=billsDue();d.forEach(e=>billLater.delete(e.id));if(d.length)openBill(d[0],d.length)}});a.before(b)}
  b.hidden=!l.length;if(!l.length)return;
  b.replaceChildren(h('span',{},h('b',{},l.length+(l.length===1?' amount to check':' amounts to check')),h('small',{},[...new Set(l.map(e=>e.name))].slice(0,3).join(', '))),h('em',{},'Check'));
}
