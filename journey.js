/* Your journey: jobs, certificates, degrees, big life moments and anything else you're proud of, drawn as one plant that grows from your first job.
   Each milestone is its own record beside the cash log ("jr-..."), so the same owner-only rule in the database covers it: people you
   share a budget with never receive it. Its type is "jr", which okCash turns down, so it never touches the cash balance or earnings.
   {id, t:'jr', k:kind, n:name, w:where, d:'2026-08' or '2026', e:end (jobs you've left), g:1 while you're still working on it, ts}
   A job can also hold what it paid, typed in by hand: p:cents, u:'h', 'w', 'm' or 'y' (per hour, week, month, year), hw:hours a week,
   and r:[{i:id, d:date, p, u}] for raises after that */
const JKIND={job:['\ud83d\udcbc','Job','Job'],cert:['\ud83d\udcdc','Certificate','Certificate'],degree:['\ud83c\udf93','Degree or class','Degree or class'],big:['\ud83c\udfe1','Big life moment','Big life moment'],life:['\ud83c\udf1f','Something else','Milestone']};
/* one tap fills in the name; anything else can be typed */
const JBIG=['Bought my first home','Got married','Welcomed a baby','Started a business','Moved to a new city','Paid off my debt'];
const jrDate=v=>/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(v||'');
const okJr=e=>!!e&&e.t==='jr'&&/^jr-/.test(e.id||'')&&Object.hasOwn(JKIND,e.k)&&typeof e.n==='string'&&!!e.n&&jrDate(e.d);
const jrAll=()=>typeof CASH==='undefined'?[]:Object.values(CASH.list).filter(okJr);
const jrNow=()=>ym(new Date());
/* still growing: marked that way, or a start date that hasn't come yet */
const jrGrowing=e=>!!e.g||(e.d.length===4?e.d>jrNow().slice(0,4):e.d>jrNow());
const jrText=d=>d.length===4?d:MONTHS[+d.slice(5)-1].slice(0,3)+' '+d.slice(0,4);
const jrSpan=e=>jrGrowing(e)?'Planned for '+jrText(e.d):e.k==='job'?jrText(e.d)+' to '+(jrDate(e.e)?jrText(e.e):'now'):jrText(e.d);
/* newest first, what is still growing on top */
const jrSorted=()=>jrAll().sort((a,b)=>jrGrowing(b)-jrGrowing(a)||b.d.localeCompare(a.d)||(b.ts||0)-(a.ts||0));

/* ---------- what a job paid ---------- */
const JPER={h:' an hour',w:' a week',m:' a month',y:' a year'};
const jrHasPay=e=>e.k==='job'&&Number.isFinite(e.p)&&e.p>0&&Object.hasOwn(JPER,e.u);
const jrHw=e=>e.hw>0&&e.hw<=100?e.hw:0;
/* cents a year and cents an hour, for the pay held in e.p. Going between hourly and anything else needs the hours a week: without them it is null, never a guess. */
const jrYearly=e=>!jrHasPay(e)?null:e.u==='y'?e.p:e.u==='m'?e.p*12:e.u==='w'?e.p*52:jrHw(e)?e.p*jrHw(e)*52:null;
const jrHourly=e=>!jrHasPay(e)?null:e.u==='h'?e.p:jrHw(e)?jrYearly(e)/52/jrHw(e):null;
/* raises, oldest first: {i:id, d:date, p, u}. A job's own p and u are what it paid at the start. */
const jrRaises=e=>!jrHasPay(e)||!Array.isArray(e.r)?[]:e.r.filter(x=>x&&x.i&&jrDate(x.d)&&x.p>0&&Object.hasOwn(JPER,x.u)).sort((a,b)=>a.d.localeCompare(b.d));
/* the same job at each pay it had, then with its latest pay, and with the pay it had by a certain date */
const jrSteps=e=>jrHasPay(e)?[e,...jrRaises(e).map(x=>({...e,p:x.p,u:x.u,from:x.d,i:x.i}))]:[];
const jrLatest=e=>jrSteps(e).pop()||e;
const jrPaidBy=(e,d)=>jrSteps(e).filter(x=>!x.from||x.from<=d).pop()||e;
const jrHere=e=>e.k==='job'&&!jrGrowing(e)&&(!jrDate(e.e)||(e.e.length===4?e.e>jrNow().slice(0,4):e.e>jrNow()));   // still working there
/* A date with only a year counts as the middle of that year. */
const jrAt=d=>{const x=d.length===4?d+'-07':d;return+x.slice(0,4)*12+ +x.slice(5)};
/* months at a job */
function jrMonths(e){
  if(e.k!=='job'||jrGrowing(e))return 0;
  const now=jrAt(jrNow()),z=jrDate(e.e)?Math.min(jrAt(e.e),now):now,m=z-jrAt(e.d);
  return m>0?m:m===0&&e.d.length===7?1:0;
}
/* each pay counts for the months it lasted */
function jrTotal(e){
  const m=jrMonths(e),a=jrAt(e.d),S=jrSteps(e);if(!m||!S.length||S.some(x=>!jrYearly(x)))return null;
  const at=S.map(x=>x.from?Math.min(Math.max(jrAt(x.from),a),a+m):a);
  return S.reduce((t,x,i)=>t+jrYearly(x)*((i+1<S.length?at[i+1]:a+m)-at[i])/12,0);
}
/* how much a raise added, said in its own terms when both are paid the same way */
const jrUp=(was,x)=>was.u===x.u?[x.p-was.p,x.u]:jrHourly(was)&&jrHourly(x)?[jrHourly(x)-jrHourly(was),'h',JPER.h]:null;
const jrUpText=u=>!u||Math.round(u[0])===0?'':(u[0]>0?'+':'\u2212')+jrMoney(Math.abs(u[0]),u[1]==='h')+(u[2]||'');
const jrLong=m=>[Math.floor(m/12)?Math.floor(m/12)+(m<24?' year':' years'):'',m%12?m%12+(m%12===1?' month':' months'):''].filter(Boolean).join(' ');
/* cents only where they matter: $18.50 an hour, but $52,000 a year */
const jrMoney=(c,hour)=>hour&&Math.round(c)%100?fmt(Math.round(c)):fmtD(Math.round(c/100));
/* worked out, not typed: rounded so it doesn't look more exact than it is */
const jrAbout=(c,hour)=>'About '+(hour?jrMoney(c,true):fmtD(c>=1e5?Math.round(c/1e4)*100:Math.round(c/100)));

/* ---------- saving ---------- */
const jrFail=()=>toast('That could not be saved. Check your connection and try again.');
function putJr(e){
  if(CASH.key!=='device')Promise.resolve(backend.db(CASH.key).doc('cash/'+e.id).set(e)).catch(jrFail);
  else{CASH.list={...CASH.list,[e.id]:e};cashLocalSave()}
  renderJourney();
}
function dropJr(e){
  if(CASH.key!=='device')Promise.resolve(backend.db(CASH.key).doc('cash/'+e.id).delete()).catch(jrFail);
  else{const l={...CASH.list};delete l[e.id];CASH.list=l;cashLocalSave()}
  renderJourney();toast(e.n+' was removed',()=>putJr(e));
}

/* ---------- drawing. Only fixed shapes go into these strings; anything a person typed is added as text. ---------- */
const jrSvg=(box,inner)=>{const t=document.createElement('template');t.innerHTML='<svg viewBox="'+box+'" preserveAspectRatio="none" aria-hidden="true">'+inner+'</svg>';return t.content.firstChild};
const jrTwig=d=>'<path d="'+d+'" stroke="#1f7a55" stroke-width="4" fill="none" stroke-linecap="round"/>';
const JART={
  job:jrTwig('M50 40C36 40 30 36 26 30')+'<path d="M34 40C34 20 22 12 2 12C2 31 14 40 34 40Z" fill="#1f7a55"/><path d="M30 36C24 27 17 21 9 17" stroke="#4faa73" stroke-width="2" fill="none" stroke-linecap="round"/>',
  cert:jrTwig('M50 42C38 42 30 36 24 28')+'<g fill="#fff"><circle cx="13" cy="24" r="8"/><circle cx="27" cy="24" r="8"/><circle cx="20" cy="17" r="8"/><circle cx="20" cy="31" r="8"/></g><circle cx="20" cy="24" r="6" fill="#f0b43a"/>',
  degree:jrTwig('M50 42C38 42 30 36 24 26')+'<circle cx="18" cy="28" r="13" fill="#d8493a"/><path d="M18 17C18 10 22 6 28 6C28 12 24 16 18 17Z" fill="#4faa73"/><circle cx="13" cy="24" r="3" fill="#f08a7c"/>',
  life:jrTwig('M50 42C40 42 32 38 26 32')+'<path d="M28 38C28 24 19 18 6 18C6 31 15 38 28 38Z" fill="#4faa73"/>',
  big:jrTwig('M50 44C40 44 32 38 26 32')+'<g fill="#f0a92e">'+[0,45,90,135].map(a=>'<ellipse cx="22" cy="24" rx="21" ry="6.5" transform="rotate('+a+' 22 24)"/>').join('')+'</g><circle cx="22" cy="24" r="9" fill="#7a4a22"/><circle cx="22" cy="24" r="5" fill="#5c3517"/>',
  raise:jrTwig('M50 44C38 44 26 42 22 30')+'<path d="M22 32C22 18 14 10 2 10C2 24 10 32 22 32ZM22 32C22 18 30 8 42 6C42 22 34 32 22 32Z" fill="#4faa73"/><circle cx="22" cy="33" r="6" fill="#f6c566"/>',
  bud:'<path d="M50 42C40 42 32 38 24 28" stroke="#4faa73" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="22" rx="8" ry="11" fill="#4faa73"/><path d="M20 11C15 16 15 24 20 32" stroke="#cfeed6" stroke-width="2" fill="none"/>'
};
const jrStrip=c=>'<rect width="390" height="110" fill="'+c.sky+'"/><circle cx="342" cy="28" r="15" fill="'+c.sun+'"/><path d="M0 84C80 62 180 74 250 80S350 72 390 66V110H0Z" fill="'+c.hill+'"/><path d="M0 92C100 84 260 98 390 88V110H0Z" fill="#8a5f40"/>'
  +'<path d="M36 97C100 97 108 70 164 70S238 42 296 40" fill="none" stroke="#1f7a55" stroke-width="5" stroke-linecap="round"/><circle cx="34" cy="98" r="8" fill="#f6c566"/><g fill="#1f7a55"><path d="M100 88C100 74 91 68 78 68C78 81 87 88 100 88Z"/><path d="M206 60C206 46 197 40 184 40C184 53 193 60 206 60Z"/></g>'
  +'<g fill="#fff"><circle cx="146" cy="60" r="7"/><circle cx="158" cy="60" r="7"/><circle cx="152" cy="51" r="7"/><circle cx="152" cy="69" r="7"/></g><circle cx="152" cy="60" r="5" fill="#f0b43a"/><path d="M296 40C296 26 287 20 274 20C274 33 283 40 296 40ZM296 40C296 26 305 20 318 20C318 33 309 40 296 40Z" fill="#4faa73"/>';
const jrSoil=(c,stem)=>'<path d="M0 34C70 6 140 12 210 34C280 14 340 12 390 26V210H0Z" fill="'+c.hill+'"/><path d="M0 62C110 50 270 68 390 56V210H0Z" fill="#8a5f40"/>'+(stem?'<path d="M195 0V100" stroke="#1f7a55" stroke-width="6"/>':'<path d="M195 100V66" stroke="#1f7a55" stroke-width="5" stroke-linecap="round"/><path d="M195 68C195 54 186 48 173 48C173 61 182 68 195 68ZM195 68C195 54 204 48 217 48C217 61 208 68 195 68Z" fill="#1f7a55"/>')
  +'<path d="M195 100C184 112 170 116 158 130M195 100C206 114 220 116 230 132M195 100V136" stroke="#d9b592" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="195" cy="98" r="15" fill="#f6c566"/>';

/* ---------- the page, and the card on Plan ---------- */
const jrWho=()=>CASH.key==='device'?'Saved on this device only.':'People you share a budget with can\u2019t see your journey.';
let jrDrawn='';
function renderJourney(){
  const card=$('journeycard'),box=$('p-journey');if(!card||!box)return;
  document.body.classList.toggle('jrpg',page==='journey');
  const c=FC[fSeason(new Date().getMonth())],ready=typeof CASH!=='undefined'&&CASH.ready,L=ready?jrSorted():[],n=L.filter(e=>!jrGrowing(e)).length;
  card.hidden=!solo()&&scope!=='all'&&scope!==myPerson().id;        // yours alone, so never on someone else's tab
  card.replaceChildren(h('span',{class:'fd-ci','aria-hidden':'true'},fSvg(110,jrStrip(c))),
    h('span',{class:'fd-ct'},h('b',{},'Your journey'),h('small',{},!ready?'Loading\u2026':yearNew()?'Your '+yearNew()+' story is ready to play':n?'How far you\u2019ve come: '+n+(n===1?' milestone':' milestones'):L.length?'Your first milestone is growing':'Jobs, degrees, big life moments and more')));
  if(page!=='journey'){jrDrawn='';return}
  const dev=ready&&CASH.key!=='device'?Object.values(cashLocal()).filter(okMine):[],now=JSON.stringify([ready,ready&&CASH.key,c.sky,jrNow(),dev.length,L,ready&&yearReady()]);
  if(now===jrDrawn)return;jrDrawn=now;
  const top=h('div',{class:'jr-top'},h('button',{type:'button',class:'ib','aria-label':'Back to Plan',onclick:()=>go('plan')},'\u2039'),h('div',{},h('h2',{class:'fd-h'},'Your journey'),n?h('div',{class:'fd-p'},n+(n===1?' milestone so far':' milestones so far')):null));
  if(!ready){box.replaceChildren(top,h('div',{class:'empty'},'Loading your journey\u2026'));return}
  const move=dev.some(okJr)?h('div',{class:'notice'},'Some of your journey is saved on this phone only. ',h('button',{type:'button',class:'link',onclick:()=>moveCash(dev)},'Add to my account')):null;
  if(!L.length){
    box.replaceChildren(...[top,move,h('div',{class:'jr-scene',style:'background:'+c.sky},h('div',{class:'jr-soil first'},jrSvg('0 0 390 210',jrSoil(c)))),
      h('p',{class:'fd-p'},'Every plant starts with a seed. What would you like to plant first?'),
      h('div',{class:'cashchips jr-kinds'},Object.keys(JKIND).map(k=>h('button',{type:'button',onclick:()=>openJr(null,k)},h('span',{'aria-hidden':'true'},JKIND[k][0]),JKIND[k][1]))),
      h('div',{class:'hint'},'Your first job is a good place to start. '+jrWho())].filter(Boolean));
    return;
  }
  /* The job you still have is at the top, as "Now". Where it began stays in its own year, unless that is this year. Raises are branches too. */
  const R=L.flatMap(e=>{const st=jrSteps(e),here=jrHere(e);return[
    ...(here?[{e,now:true,d:'9999',pay:jrLatest(e)}]:[]),
    ...(here&&e.d.slice(0,4)===jrNow().slice(0,4)?[]:[{e,g:jrGrowing(e),d:e.d,start:here,pay:e}]),
    ...st.slice(1).map((x,i)=>({e,d:x.from,pay:x,was:st[i]}))]}).sort((a,b)=>!!b.g-!!a.g||b.d.localeCompare(a.d)||!!b.was-!!a.was);
  let seen='';
  const mon=d=>d.length===7?MONTHS[+d.slice(5)-1].slice(0,3):'';
  const rows=R.map((o,i)=>{
    const e=o.e,g=o.g,y=g?'Next':o.now?'Now':o.d.slice(0,4),show=y===seen?'':y;seen=y;
    if(o.was){const up=jrUpText(jrUp(o.was,o.pay)),less=up.startsWith('\u2212');return h('li',{class:'jr-row'+(i%2?' r':'')+(i?'':' tip')},h('i',{class:'jr-stem','aria-hidden':'true'}),h('span',{class:'jr-art','aria-hidden':'true'},jrSvg('0 0 52 52',JART.raise)),
      h('button',{type:'button',class:'jr-card',onclick:()=>openJrItem(e.id)},h('small',{},less?'Pay change':'Raise'),h('b',{},jrMoney(o.pay.p,o.pay.u==='h')+JPER[o.pay.u]),h('small',{},[e.n,mon(o.d)].filter(Boolean).join(', ')),up?h('small',{class:'jr-p'},up):null),
      show?h('span',{class:'jr-year'},show):null)}
    return h('li',{class:'jr-row'+(i%2?' r':'')+(i?'':' tip')},h('i',{class:'jr-stem','aria-hidden':'true'}),h('span',{class:'jr-art','aria-hidden':'true'},jrSvg('0 0 52 52',JART[g?'bud':e.k])),
      h('button',{type:'button',class:'jr-card'+(g?' grow':e.k==='big'?' big':''),onclick:()=>openJrItem(e.id)},h('small',{},g?'Growing now':o.now?'Your job':o.start?'Started':JKIND[e.k][2]),h('b',{},e.n),h('small',{},o.now?[e.w,'since '+jrText(e.d)].filter(Boolean).join(', '):[e.w,g||e.d.length===7?(g?'Planned for ':'')+(e.d.length===7?MONTHS[+e.d.slice(5)-1].slice(0,3)+(g?' '+e.d.slice(0,4):''):e.d):''].filter(Boolean).join(', ')),jrHasPay(e)?h('small',{class:'jr-p'},jrMoney(o.pay.p,o.pay.u==='h')+JPER[o.pay.u]):null),
      show?h('span',{class:'jr-year','aria-hidden':g?'true':'false'},show):null);
  });
  const play=yearReady(),jobs=L.some(e=>e.k==='job'&&!jrGrowing(e)),acts=play||jobs?h('div',{class:'jr-acts'},play?h('button',{type:'button',class:'addbtn',onclick:()=>openYear(play)},'Play your '+play+' story'):null,jobs?h('button',{type:'button',class:'txtb',onclick:openJrPay},'Compare your pay'):null):null;
  box.replaceChildren(...[top,move,acts,h('div',{class:'jr-scene',style:'background:'+c.sky},h('ol',{class:'jr-list'},rows),
    h('div',{class:'jr-soil'},jrSvg('0 0 390 210',jrSoil(c,true)),h('p',{},'This is where you planted it. '+jrWho())))].filter(Boolean));
}

/* ---------- a milestone, opened ---------- */
let jrOv=null;
function closeJr(){if(jrOv){jrOv.remove();jrOv=null}removeEventListener('keydown',jrKey)}
function jrKey(e){if(e.key==='Escape')closeJr()}
/* Pay per hour in the three whole months before and after. The month it happened is left out, because it holds some of each.
   Both sides need at least three days with hours, or there is nothing fair to compare. It never says one caused the other. */
function jrPay(e){
  if(e.k==='life'||e.k==='big'||jrGrowing(e)||e.d.length!==7)return null;
  const side=(a,b)=>{const from=shiftKey(e.d,a),to=shiftKey(e.d,b);return cashPay(d=>d.slice(0,7)>=from&&d.slice(0,7)<=to)};
  const was=side(-3,-1),now=side(1,3);
  return was.n>=3&&now.n>=3&&was.rate>0&&now.rate>0?{was:was.rate,now:now.rate,full:shiftKey(e.d,3)<jrNow()}:null;
}
function openJrItem(id){
  closeJr();blurNow();const e=CASH.list[id];if(!okJr(e))return;
  const g=jrGrowing(e),P=jrPay(e),wide='width:100%;margin-top:10px',top=P?Math.max(P.was,P.now):1;
  const bar=(n,v,on)=>h('div',{class:'jr-pay'+(on?' on':'')},h('span',{},n),h('i',{'aria-hidden':'true'},h('i',{style:'width:'+Math.round(v/top*100)+'%'})),h('b',{},fmt(v)));
  jrOv=h('div',{class:'ov',style:'z-index:30',role:'dialog','aria-label':e.n,onclick:x=>{if(x.target===jrOv)closeJr()}},h('div',{class:'sheet'},
    h('div',{class:'sh'},h('h2',{style:'overflow-wrap:anywhere'},e.n),h('button',{type:'button',class:'ib','aria-label':'Close',onclick:closeJr},'\u2715')),
    h('p',{class:'gd-t'},[JKIND[e.k][2],e.w,jrSpan(e)].filter(Boolean).join(' \u00b7 ')),
    jrHasPay(e)?jrPaid(e):null,
    P?h('div',{class:'card'},h('div',{class:'lbl'},'Your pay per hour'+(jrHasPay(e)?', from your cash log':'')),bar('3 months before',P.was),bar(P.full?'3 months after':'Since then',P.now,true),h('div',{class:'hint'},'From the tips and hours you logged. Other things may have changed too. The month it happened is left out.')):null,
    g?h('button',{type:'button',class:'addbtn',style:wide,onclick:()=>{closeJr();const x={...e,d:jrNow()};delete x.g;putJr(x);toast(e.n+(e.k==='job'?' has started':' is fully grown'),()=>putJr(e))}},e.k==='job'?'I\u2019ve started':e.k==='big'||e.k==='life'?'It happened':'I finished it'):null,
    e.k==='job'&&!g&&!jrHasPay(e)?h('button',{type:'button',class:'addbtn',style:wide,onclick:()=>{closeJr();openJr(e,'','pay')}},'Add what it paid'):null,
    e.k==='job'&&!g?h('button',{type:'button',class:jrHasPay(e)?'addbtn':'txtb gwide',style:wide,onclick:()=>{closeJr();openRaise(e)}},'Add a raise'):null,
    h('button',{type:'button',class:'txtb gwide',style:wide,onclick:()=>{closeJr();openJr(e)}},'Edit'),
    h('button',{type:'button',class:'link jr-del',onclick:()=>{closeJr();dropJr(e)}},'Remove from my journey')));
  document.body.append(jrOv);addEventListener('keydown',jrKey);
}

/* what one job paid, in every way that can be worked out */
function jrPaid(e){
  const S=jrSteps(e),L=jrLatest(e),y=jrYearly(L),r=jrHourly(L),t=jrTotal(e),line=(a,b)=>h('div',{class:'jr-ln'},h('span',{},a),h('b',{},b));
  return h('div',{class:'card'},h('div',{class:'lbl'},'What it paid'),line(S.length>1?(jrHere(e)?'Your pay now':'Your last pay'):'Your pay',jrMoney(L.p,L.u==='h')+JPER[L.u]),
    L.u!=='h'&&r?line('Per hour',jrAbout(r,true)):null,L.u!=='y'&&y?line('Per year',jrAbout(y)):null,t?line('In all, over '+jrLong(jrMonths(e)),jrAbout(t)):null,
    S.length>1?h('div',{class:'jr-hist'},h('div',{class:'lbl'},'Raises'),line('Started, '+jrText(e.d),jrMoney(e.p,e.u==='h')+JPER[e.u]),S.slice(1).map((x,i)=>h('button',{type:'button',class:'jr-rz','aria-label':'Edit raise from '+jrText(x.from),onclick:()=>{closeJr();openRaise(e,x.i)}},h('span',{},jrText(x.from)),h('b',{},jrMoney(x.p,x.u==='h')+JPER[x.u],h('small',{},jrUpText(jrUp(S[i],x))))))):null,
    !jrHw(e)?h('div',{class:'hint'},L.u==='h'?'Add your hours a week to see this per year and in all.':'Add your hours a week to see this per hour.'):null);
}
/* Pay over time: one stepped line for each job, starting from zero, that climbs at every raise. A job that can't be worked out is left out, and the list
   under the graph says so. Tap or slide along it to read any point. */
function jrGraph(J,g,hour){
  const W=340,H=170,L=8,R=8,T=30,B=24,end=jrAt(jrNow()),lines=J.map(e=>{
    const a=jrAt(e.d),z=a+jrMonths(e),S=jrSteps(e);if(!S.length||S.some(x=>!g(x)))return null;
    return{e,z,p:S.map(x=>({m:x.from?Math.min(Math.max(jrAt(x.from),a),z):a,v:g(x)}))}}).filter(Boolean);
  if(lines.reduce((n,l)=>n+l.p.length,0)<2)return null;
  const m0=Math.min(...lines.map(l=>l.p[0].m)),m1=Math.max(m0+1,...lines.map(l=>l.z)),top=Math.max(...lines.flatMap(l=>l.p.map(x=>x.v)));
  const X=m=>L+(m-m0)/(m1-m0)*(W-L-R),Y=v=>H-B-v/top*(H-T-B),n1=v=>v.toFixed(1),yr=m=>String(Math.floor((m-1)/12)),mt=m=>MONTHS[(m-1)%12].slice(0,3)+' '+yr(m);
  const mk=(t,a,x)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',t);for(const k in a)e.setAttribute(k,a[k]);if(x!=null)e.textContent=x;return e};
  const text=(x,y,s,c,anchor)=>mk('text',{x:n1(x),y:n1(y),class:c,'text-anchor':anchor},s);
  const first=lines.reduce((a,b)=>b.p[0].m<a.p[0].m?b:a),last=lines.reduce((a,b)=>b.z>=a.z?b:a),lv=last.p[last.p.length-1].v;
  const svg=mk('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'Pay '+(hour?'per hour':'per year')+' over time, from '+jrMoney(first.p[0].v,hour)+' in '+yr(m0)+' to '+jrMoney(lv,hour)+(m1>=end?' now':' in '+yr(m1))});
  svg.append(mk('line',{x1:L,x2:W-R,y1:H-B,y2:H-B,class:'ax'}));
  lines.forEach(l=>{
    let d='M'+n1(X(l.p[0].m))+' '+n1(Y(l.p[0].v));l.p.slice(1).forEach(x=>d+='H'+n1(X(x.m))+'V'+n1(Y(x.v)));d+='H'+n1(X(l.z));
    svg.append(mk('path',{d,class:'ln'}),...l.p.map(x=>mk('circle',{cx:n1(X(x.m)),cy:n1(Y(x.v)),r:4.5,class:'dt'})))});
  const cross=mk('line',{y1:T-8,y2:H-B,class:'cr',visibility:'hidden'});
  svg.append(text(X(first.p[0].m),Y(first.p[0].v)-10,jrMoney(first.p[0].v,hour),'vl','start'),text(X(last.z),Y(lv)-10,jrMoney(lv,hour),'vl','end'),
    text(L,H-6,yr(m0),'tk','start'),text(W-R,H-6,m1>=end?'Now':yr(m1),'tk','end'),cross);
  const hint='Tap the graph to see any point.',say=h('div',{class:'jr-say','aria-live':'polite'},hint);
  const at=ev=>{
    const r=svg.getBoundingClientRect(),m=Math.round(Math.min(m1,Math.max(m0,m0+((ev.clientX-r.left)/r.width*W-L)/(W-L-R)*(m1-m0))));
    const on=lines.filter(l=>m>=l.p[0].m&&m<=l.z).map(l=>l.e.n+' '+jrMoney(l.p.filter(x=>x.m<=m).pop().v,hour));
    cross.setAttribute('x1',n1(X(m)));cross.setAttribute('x2',n1(X(m)));cross.setAttribute('visibility','visible');say.textContent=mt(m)+': '+(on.join(', ')||'no job here')};
  svg.addEventListener('pointerdown',at);svg.addEventListener('pointermove',at);
  return h('div',{class:'jr-graph'},svg,say);
}
/* Every job side by side, oldest first. A job that can't be worked out in the chosen way says what is missing instead of guessing. */
const JCMP={hour:['Per hour',e=>jrHourly(jrLatest(e))],year:['Per year',e=>jrYearly(jrLatest(e))],all:['In all',jrTotal]};
function openJrPay(){
  closeJr();blurNow();
  const J=jrSorted().filter(e=>e.k==='job'&&!jrGrowing(e)).reverse(),have=m=>J.filter(e=>JCMP[m][1](e)).length;
  let by=have('year')>have('hour')?'year':'hour';
  const seg=h('div',{class:'seg',role:'group','aria-label':'Compare by'}),out=h('div',{});
  const draw=()=>{
    /* from the first pay of all to the latest one, at a job you still have if there is one */
    const g=by==='hour'?jrHourly:jrYearly,P=J.flatMap(jrSteps).filter(g).sort((x,y)=>(x.from||x.d).localeCompare(y.from||y.d)),now=P.some(jrHere),a=P.length?g(P[0]):0,z=P.length?g((now?P.filter(jrHere):P).slice(-1)[0]):0;
    const f=JCMP[by][1],hour=by==='hour',V=J.map(f),top=Math.max(1,...V),paid=V.filter(Boolean),sum=paid.reduce((t,v)=>t+v,0);
    seg.replaceChildren(...Object.keys(JCMP).map(m=>h('button',{type:'button',class:m===by?'on':'','aria-pressed':String(m===by),onclick:()=>{by=m;draw()}},JCMP[m][0])));
    const big=by==='all'?(paid.length?[jrAbout(sum),paid.length===1?'earned at this job':'earned across '+paid.length+' jobs']:null)
      :P.length>1?(Math.round(z)===Math.round(a)?['The same pay',now?'now as when you started out':'at your last job as when you started out']:[jrMoney(Math.abs(z-a),hour)+(z>a?' more ':' less ')+(hour?'an hour':'a year'),(now?'now':'at your last job')+' than when you started out']):null;
    out.replaceChildren(...[big?h('div',{class:'jr-big'},h('b',{},big[0]),h('span',{},big[1])):null,by!=='all'&&P.length>1?jrGraph(J,g,hour):null,
      ...J.map((e,i)=>h('div',{class:'jr-cmp'},h('div',{},h('b',{},e.n),h('small',{},[e.w,jrSpan(e)].filter(Boolean).join(' \u00b7 ')),V[i]&&by!=='all'&&jrSteps(e).length>1?h('small',{},(jrSteps(e).length-1)+(jrSteps(e).length===2?' raise':' raises')+(g(e)?', started at '+jrMoney(g(e),hour):'')):null),
        V[i]?h('b',{class:'jr-v'},by==='all'?jrAbout(V[i]):jrMoney(V[i],hour)):h('button',{type:'button',class:'link','aria-label':(jrHasPay(e)?'Add hours a week for ':'Add pay for ')+e.n,onclick:()=>{closeJr();openJr(e,'',jrHasPay(e)?'hours':'pay')}},!jrHasPay(e)?'Add pay':by==='all'&&jrYearly(e)?'Check dates':'Add hours'),
        V[i]?h('i',{'aria-hidden':'true'},h('i',{style:'width:'+Math.round(V[i]/top*100)+'%'})):null)),
      h('div',{class:'hint'},'These come from the pay you typed in, before taxes'+(by==='all'?'. Totals are estimates: each pay counts for the months it lasted.':', and aren\u2019t adjusted for rising prices.')+' '+(CASH.key==='device'?'Saved on this device only.':'People you share a budget with can\u2019t see this.'))].filter(Boolean));
  };
  draw();
  jrOv=h('div',{class:'ov',style:'z-index:30',role:'dialog','aria-label':'Compare your pay',onclick:x=>{if(x.target===jrOv)closeJr()}},h('div',{class:'sheet'},
    h('div',{class:'sh'},h('h2',{},'Your pay over the years'),h('button',{type:'button',class:'ib','aria-label':'Close',onclick:closeJr},'\u2715')),seg,out));
  document.body.append(jrOv);addEventListener('keydown',jrKey);
}

/* true when a is surely earlier than b, even if one of them is only a year */
const jrBefore=(a,b)=>a.slice(0,4)<b.slice(0,4)||(a.length===7&&b.length===7&&a<b);
function openRaise(e,id){
  const old=jrRaises(e).find(x=>x.i===id),last=jrLatest(e),need=!jrHasPay(e),units=()=>Object.keys(JPER).map(u=>h('option',{value:u},JPER[u].trim()));
  const field=(i,label,v,u)=>{const p=h('input',{id:i,inputmode:'decimal',placeholder:'$0.00',value:v?(v/100).toFixed(2):''}),s=h('select',{'aria-label':label+' is per'},units());s.value=u;return{p,s,el:h('div',{},h('label',{for:i},label),h('div',{class:'jr-when'},p,s))}};
  const base=need?field('jr-b','Pay before the raise',0,'h'):null,pay=field('jr-r','New pay',old&&old.p,old?old.u:need?'h':last.u),when=jrWhen('jr-rd','When it started',old?old.d:jrDate(e.e)?e.e:jrNow()),err=h('div',{class:'err',role:'alert'});
  if(base)base.s.onchange=()=>{pay.s.value=base.s.value};
  const save=()=>{
    const bad=t=>{err.textContent=t;return false},c=parseMoney(pay.p.value),b=base?parseMoney(base.p.value):0,d=when.get();
    if(!(c>0)||(base&&!(b>0)))return bad(UNCLEAR);
    if(!d)return bad('Enter a year with four numbers, like 2024.');
    if(jrBefore(d,e.d))return bad('That is before you started this job.');
    if(jrBefore(jrNow(),d))return bad('That date hasn\u2019t come yet. Add the raise once it starts.');
    if(jrDate(e.e)&&jrBefore(e.e,d))return bad('That is after you left this job.');
    const r={i:old?old.i:Date.now().toString(36)+Math.random().toString(36).slice(2,6),d,p:c,u:pay.s.value},x={...e,r:[...(Array.isArray(e.r)?e.r:[]).filter(y=>y&&y.i!==r.i),r]};
    if(base){x.p=b;x.u=base.s.value}
    putJr(x);toast(old?'Saved':'Your raise is on your journey',()=>putJr(e));return true;
  };
  const del=old?h('button',{type:'button',class:'link jr-del',onclick:ev=>{ev.target.closest('.ov').querySelector('.sh .ib').click();const x={...e,r:e.r.filter(y=>y&&y.i!==old.i)};if(!x.r.length)delete x.r;putJr(x);toast('Raise removed',()=>putJr(e))}},'Remove this raise'):null;
  cashSheet(old?'Edit raise':'Add a raise',[h('p',{class:'gd-t'},[e.n,!old&&!need?'now '+jrMoney(last.p,last.u==='h')+JPER[last.u]:''].filter(Boolean).join(', ')),base&&base.el,pay.el,when.el,del,err].filter(Boolean),save,old?'Save':'Add it');
}

/* ---------- add and edit ---------- */
/* a month that can be left out, and a year: few people know the day they started a job years ago */
function jrWhen(id,label,v){
  const m=h('select',{id:id+'-m','aria-label':label+', month'},h('option',{value:''},'Month (optional)'),MONTHS.map((x,i)=>h('option',{value:pad(i+1)},x)));m.value=(v||'').slice(5);
  const y=h('input',{id:id+'-y',inputmode:'numeric',maxlength:'4',placeholder:'Year','aria-label':label+', year',value:(v||'').slice(0,4)}),l=h('label',{for:id+'-y'},label);
  return{el:h('div',{},l,h('div',{class:'jr-when'},m,y)),name:t=>{l.textContent=t;m.setAttribute('aria-label',t+', month');y.setAttribute('aria-label',t+', year')},
    get:()=>{const t=y.value.trim(),n=+t;return/^\d{4}$/.test(t)&&n>=1930&&n<=new Date().getFullYear()+15?t+(m.value?'-'+m.value:''):''}};
}
function openJr(old,kind,at){
  if(typeof CASH==='undefined'||!CASH.ready){toast('Still loading. Try again in a moment.');return}
  let k=old?old.k:kind||'job';
  const ex={job:'Server',cert:'Food safety certificate',degree:'Associate degree',big:'Bought my first home',life:'Ran my first marathon'},ph={job:'Where you worked (optional)',cert:'Who it\u2019s from (optional)',degree:'School (optional)',big:'Where (optional)',life:'Where (optional)'};
  const n=h('input',{id:'jr-n',maxlength:'60'}),w=h('input',{id:'jr-w',maxlength:'60'}),wl=h('label',{for:'jr-w'},''),err=h('div',{class:'err',role:'alert'});
  n.value=old?old.n:'';w.value=old&&old.w||'';
  const from=jrWhen('jr-d','When',old?old.d:jrNow()),to=jrWhen('jr-e','When you left',old&&jrDate(old.e)?old.e:'');
  const sw=h('input',{type:'checkbox',role:'switch',class:'sw',id:'jr-on',onchange:()=>draw()}),swt=h('b',{},'');
  sw.checked=old?(old.k==='job'?!jrDate(old.e):jrGrowing(old)):k==='job';
  const pay=h('input',{id:'jr-p',inputmode:'decimal',placeholder:'$0.00',value:old&&jrHasPay(old)?(old.p/100).toFixed(2):''}),per=h('select',{id:'jr-u','aria-label':'Pay is per'},Object.keys(JPER).map(u=>h('option',{value:u},JPER[u].trim())));per.value=old&&jrHasPay(old)?old.u:'h';
  const hw=h('input',{id:'jr-hw',inputmode:'decimal',maxlength:'5',placeholder:'40',value:old&&jrHw(old)||''});
  const paid=h('div',{},h('label',{for:'jr-p'},'Starting pay (optional)'),h('div',{class:'jr-when'},pay,per),h('label',{for:'jr-hw'},'Hours a week (optional)'),hw,
    h('div',{class:'hint'},'Use pay before taxes, and count tips. Raises go in later: tap the job, then \u201cAdd a raise\u201d. Hours let you compare hourly jobs with salaries.'));
  const quick=h('div',{class:'jr-quick',role:'group','aria-label':'Ideas'},JBIG.map(t=>h('button',{type:'button',class:'txtb',onclick:()=>{n.value=t}},t)));
  const chips=h('div',{class:'cashchips jr-kinds',role:'group','aria-label':'What kind of milestone'});
  const draw=()=>{
    chips.replaceChildren(...Object.keys(JKIND).map(x=>h('button',{type:'button',class:x===k?'on':'','aria-pressed':String(x===k),onclick:()=>{const job=k==='job';k=x;if((x==='job')!==job)sw.checked=x==='job';draw()}},h('span',{'aria-hidden':'true'},JKIND[x][0]),JKIND[x][1])));
    n.placeholder=ex[k];wl.textContent=ph[k];
    from.name(k==='job'?'When you started':sw.checked?(k==='big'||k==='life'?'When you hope it happens':'When you hope to finish'):k==='big'||k==='life'?'When it happened':'When you finished');
    swt.textContent=k==='job'?'I still work here':k==='big'?'It hasn\u2019t happened yet':'Still working on it';to.el.hidden=k!=='job'||sw.checked;paid.hidden=k!=='job';quick.hidden=k!=='big';
  };
  draw();
  const save=()=>{
    const bad=t=>{err.textContent=t;return false},name=n.value.trim().slice(0,60),d=from.get(),e=to.get(),c=parseMoney(pay.value),wk=parseNum(hw.value,2);
    if(!name)return bad('Give it a name.');
    if(!d)return bad('Enter a year with four numbers, like 2024.');
    const x={id:old?old.id:'jr-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),t:'jr',k,n:name,d,ts:old&&old.ts||Date.now()},at=w.value.trim().slice(0,60);
    if(at)x.w=at;
    if(k==='job'&&!sw.checked){
      if(!e)return bad('Enter the year you left, like 2024.');
      if(e.slice(0,4)<d.slice(0,4)||(e.length===7&&d.length===7&&e<d))return bad('The date you left is before the date you started.');
      x.e=e;
    }
    if(k==='job'&&pay.value.trim()){
      if(!(c>0))return bad(UNCLEAR);
      x.p=c;x.u=per.value;
    }
    if(k==='job'&&old&&Array.isArray(old.r)&&old.r.length){
      const R=jrRaises(old);
      if(!x.p)return bad('Keep the starting pay, or remove the raises first.');
      if(R.some(r=>jrBefore(r.d,d)))return bad('One of your raises is before the date you started.');
      if(x.e&&R.some(r=>jrBefore(x.e,r.d)))return bad('One of your raises is after the date you left.');
      x.r=old.r;
    }
    if(k==='job'&&hw.value.trim()){
      if(!(wk>0&&wk<=100))return bad('Enter hours a week between 1 and 100.');
      x.hw=wk;
    }
    if(k!=='job'&&(sw.checked||jrGrowing(x)))x.g=1;        // a date still to come means it isn't finished yet
    putJr(x);toast(old?'Saved':name+' is on your journey',old?()=>putJr(old):()=>dropJr(x));return true;
  };
  cashSheet(old?'Edit milestone':'Add to your journey',[chips,h('label',{for:'jr-n'},'What is it?'),n,quick,wl,w,from.el,h('label',{class:'swrow jr-sw'},swt,sw),to.el,paid,err],save,old?'Save':'Add it');
  if(at)setTimeout(()=>(at==='hours'?hw:pay).focus(),60);
}
