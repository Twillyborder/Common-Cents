/* Sample previews: what each tab looks like once it is being used, for people who haven't added anything yet.
   Made-up numbers only. They are drawn here and never put in the budget, so nothing is saved, counted, exported or shared.
   Each one goes away by itself when that part of the app has something real in it, or when Hide is tapped. */
/* kept for each account on its own, so hiding one never hides it for the next person to sign in on the same phone */
const smKey=()=>'cc-nosample:'+(authUser?authUser.uid:'device');
const smOff=(k=smKey())=>{try{const v=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(v)?v:[]}catch(e){return[]}};
function smHide(s){
  const k=smKey(),put=l=>{try{localStorage.setItem(k,JSON.stringify(l))}catch(e){}render()};
  put([...new Set([...smOff(k),s])]);toast('Sample hidden',()=>put(smOff(k).filter(x=>x!==s)));
}
/* never while things are still loading: a sample must not flash up over a real budget */
const smReady=()=>!DEMO&&!stillLoading()&&!(dbm&&dbm.stale&&dbm.stale())&&!(backend&&!localOnly()&&!activeHid);

/* ---------- small drawings, made from the same pieces as the real pages ---------- */
const smC=k=>GROUPS.find(g=>g.k===k);
const smBucket=([k,a,b])=>{const g=smC(k);return h('div',{class:'g'},h('div',{class:'row'},h('span',{class:'nm'},h('span',{class:'dot',style:'background:'+g.c}),g.n),h('span',{class:'pct'},fmt(b-a)+' left')),
  h('div',{class:'nums'},h('span',{class:'ok'},fmt(a)),h('span',{class:'sl'},'/'),h('span',{},fmt(b))),h('div',{class:'bar'},h('i',{style:'width:'+Math.round(a/b*100)+'%;background:var(--ok)'})))};
const smRow=([n,c,k,sub])=>h('div',{class:'ex'},h('div',{class:'bar4',style:'background:'+smC(k).c}),h('div',{},h('div',{class:'n'},n),h('div',{class:'d'},smC(k).n+' \u00b7 '+sub)),h('div',{class:'r'},h('div',{class:'a'},fmt(c))));
const smLine=(a,b,cls)=>h('div',{class:'nwline '+(cls||'')},h('span',{},a),h('b',{},b));
const smStat=(n,v)=>h('div',{class:'stat'},h('span',{class:'lbl'},n),h('b',{},v));
const smRank=(age,nw)=>{const row=NW[ageKey(age)],p=pctOf(nw,row);return[h('div',{class:'gmute'},'Among families aged '+row.lbl.toLowerCase()),h('div',{class:'rkbig'},topLabel(p)),h('div',{class:'rktrack'},h('b',{style:'left:'+p+'%'})),h('div',{class:'rkscale'},h('span',{},'Lowest'),h('span',{},'Median '+money0(row.v[2])),h('span',{},'Highest'))]};
const smTrend=()=>{const v=[21400,23900,25100,28700,31200,34800],X=i=>8+i*60.8,Y=n=>12+(36000-n)/16000*78,l=v.map((n,i)=>X(i)+','+Y(n)).join(' ');
  const s=sv('svg',{viewBox:'0 0 320 112',class:'trendsvg'},sv('polygon',{points:'8,94 '+l+' 312,94',fill:'var(--inv)',opacity:'.15'}),sv('polyline',{points:l,fill:'none',stroke:'var(--inv)','stroke-width':3,'stroke-linejoin':'round'}),...v.map((n,i)=>sv('circle',{cx:X(i),cy:Y(n),r:i===5?5:3,fill:'var(--inv)'})));
  return[h('div',{style:'font-size:15px'},h('b',{class:'ok'},'\u25b2 $3,600'),' since last month'),s]};
/* one made-up month: day, cents, buckets */
const SMDAYS={1:[115000,'fixed'],3:[8240,'fixed'],5:[575,'spend'],8:[4280,'spend'],9:[6310,'fixed'],12:[20000,'save'],14:[2450,'spend'],15:[16000,'invest'],17:[7825,'fixed','spend'],20:[1395,'spend'],22:[5160,'fixed'],24:[3600,'spend'],27:[9120,'fixed']};
const smCal=()=>[h('div',{class:'dow'},[...'SMTWTFS'].map(x=>h('div',{},x))),h('div',{class:'days'},Array.from({length:28},(_,i)=>{const d=SMDAYS[i+1];return h('div',{class:'day'},h('span',{},i+1),h('span',{class:'amt'},d?short(d[0]):'\u00a0'),h('span',{class:'dots'},d?d.slice(1).map(k=>h('i',{style:'background:'+smC(k).c})):null))}))];
function smField(){
  const L=fOrder({}).map((k,n)=>({k,n:FSTEPS[k].n,s:n<2?'Done':FSTEPS[k].s,done:n<2,pc:n===2?45:0})),m=fieldMap({view:'sample',L,cur:L[2],i:2,n:2},fSeason(new Date().getMonth()));
  m.querySelectorAll('.fd-lab small').forEach((x,n)=>{x.textContent=n===2?'You are here, 45%':L[n].s});return h('div',{class:'sm-crop'},m);
}
function smJourney(){
  const c=FC[fSeason(new Date().getMonth())],y=new Date().getFullYear();
  const row=([yr,art,a,b,d,p],i)=>h('div',{class:'jr-row'+(i%2?' r':'')+(i?'':' tip')},h('i',{class:'jr-stem'}),h('span',{class:'jr-art'},jrSvg('0 0 52 52',JART[art])),h('div',{class:'jr-card'},h('small',{},a),h('b',{},b),h('small',{},d),p?h('small',{class:'jr-p'},p):null),h('span',{class:'jr-year'},yr));
  return h('div',{class:'jr-scene',style:'background:'+c.sky},[[y-1,'big','Big moment','Bought my first home','May'],[y-3,'raise','Raise','$26.50 an hour','Server, April','Up $2.50 an hour'],[y-5,'job','Started','Server','Blue Door Cafe','$24.00 an hour']].map(row),h('div',{class:'jr-soil'},jrSvg('0 0 390 210',jrSoil(c,true))));
}

/* ---------- what each one says. t: title, d: one line, el: the drawing, b: the first step and what it opens ---------- */
const smLog=['Add your first expense',()=>openQuick()],smMore=['Add an expense',()=>openQuick()];   // tags and reports can still be empty after the first one
const SAMPLES={
  budget:{t:'See where every dollar goes',d:'Your pay splits into four buckets, and each one shows what\u2019s left.',el:()=>[['fixed',131200,160000],['spend',51800,96000],['save',20000,32000],['invest',16000,32000]].map(smBucket),b:['Set my monthly income',()=>openIncome()]},
  log:{t:'Then log what you spend',d:'An amount and a tap. Each one fills up its bucket.',el:()=>[['Rent',115000,'fixed','repeats monthly'],['Groceries',8240,'fixed','#Groceries'],['Coffee',575,'spend','#Dining'],['Trip fund',20000,'save','Lisbon trip']].map(smRow),b:smLog},
  tags:{t:'See what adds up',d:'Tag what you buy and find out where it really goes.',el:()=>[['Groceries',31260],['Dining',14820],['Gas',9640],['Fun',6200]].map(([n,c])=>h('div',{class:'tgrow'},h('span',{},'#'+n),h('b',{},fmt(c)),h('div',{class:'bar'},h('i',{style:'width:'+c/312.6+'%;background:var(--inv)'})))),b:smMore},
  calendar:{t:'Your month, day by day',d:'See which days cost the most. Tap one to see what was in it.',el:smCal,b:smLog},
  expenses:{t:'Everything in one list',d:'Find, fix or move anything you logged.',el:()=>[h('div',{class:'dh'},h('span',{},'Friday'),h('b',{},'$48.55')),...[['Dinner out',4280,'spend','#Dining'],['Coffee',575,'spend','#Dining']].map(smRow),h('div',{class:'dh'},h('span',{},'Thursday'),h('b',{},'$82.40')),smRow(['Groceries',8240,'fixed','#Groceries'])],b:smLog},
  reports:{t:'A report when the month ends',d:'How each bucket did, all in one place.',el:()=>h('div',{class:'card'},h('div',{class:'rkbig'},'\ud83c\udf89 Budget met'),h('div',{class:'gmute',style:'margin-bottom:10px'},'$2,190.00 of $3,200.00'),[['Fixed costs','$1,312 of $1,600'],['Spending','$518 of $960'],['Savings','$200 of $320'],['Investing','$160 of $320']].map(([a,b])=>smLine(a,b))),b:smMore},
  cash:{t:'Know what a shift really pays',d:'Log your tips and hours to see your best days and your pay per hour.',el:()=>h('div',{class:'card'},h('div',{class:'stats'},smStat('Today','$148'),smStat('7 days','$726'),smStat('Per hour','$27.40')),h('div',{class:'cashbars'},[['M',0],['T',84],['W',97],['T',0],['F',186],['S',211],['S',148]].map(([d,v])=>h('div',{},h('small',{},v?'$'+v:''),h('i',{class:v?'':'zero',style:'height:'+(v?Math.round(v/211*70):2)+'px'}),h('span',{},d))))),b:['Log my last shift',()=>openCash('in')]},
  field:{t:'Watch your field turn green',d:'Each money step you finish grows in, from a first $1,000 to retirement.',el:smField},
  journey:{t:'See how far you\u2019ve come',d:'Jobs, raises and big moments, growing as one plant.',el:smJourney},
  forecast:{t:'See what small amounts become',d:'$320 a month at 7% for 20 years. An estimate, not a promise.',el:()=>{const p=fcRun({start:0,contrib:320,rate:7,n:12,years:20,grow:0}),z=p[p.length-1];return h('div',{class:'card chart'},h('div',{class:'stats two'},smStat('In 20 years',fmtD(z.bal)),smStat('You put in',fmtD(z.con))),drawChart(p,'var(--inv)'))},b:['Set my monthly income',()=>openIncome()]},
  goals:{t:'Give your savings a job',d:'Name it, set an amount and watch it grow each time you save.',el:()=>[['Lisbon trip',117000,180000,'5 more months at $126.00 a month'],['Emergency fund',40000,100000,'$600.00 to go']].map(([n,a,b,s])=>h('div',{class:'g'},h('div',{class:'row'},h('span',{class:'nm'},h('span',{},plantOf(a/b*100)),n),h('span',{class:'pct'},Math.round(a/b*100)+'%')),h('div',{class:'nums'},h('span',{},fmt(a)),h('span',{class:'sl'},'/'),h('span',{},fmt(b))),h('div',{class:'bar'},h('i',{style:'width:'+a/b*100+'%;background:var(--inv)'})),h('div',{class:'ginfo'},s))),b:['Add my first goal',()=>openAdd('goals')]},
  payoffs:{t:'Watch what you owe shrink',d:'Every payment you log fills the bar until it\u2019s gone.',el:()=>[['\ud83d\ude97','Car loan',774000,1200000,'6.9% interest'],['\ud83d\udcb3','Credit card',62000,240000,'22% interest']].map(([i,n,left,tot,r])=>h('div',{class:'g'},h('div',{class:'phead'},h('div',{class:'pico'},i),h('div',{style:'flex:1;min-width:0'},h('b',{},n),h('div',{class:'ginfo',style:'margin:0'},r)),h('div',{style:'text-align:right'},h('b',{},fmt(left)),h('div',{class:'ginfo',style:'margin:0'},'left'))),h('div',{class:'pbar'},h('i',{style:'width:'+(1-left/tot)*100+'%'})),h('div',{class:'sub'},h('b',{class:'ok'},fmt(tot-left)),' paid of '+fmt(tot)))),b:['Add what I owe',()=>openAdd('payoffs')]},
  rank:{t:'See where you stand',d:'Your net worth, and how it compares with families your age.',el:()=>h('div',{class:'card'},smLine('Assets','$42,540'),smLine('Still owed','\u2212$7,740'),smLine('Net worth','$34,800','tot'),h('div',{style:'height:14px'}),smRank(32,34800)),b:['Add what I own',()=>flowOpen('rank','assets')]},
  assets:{t:'Everything you own, added up',d:'Accounts, a car, a home. Rough numbers are fine.',el:()=>h('div',{class:'card'},smLine('\ud83c\udfe6 Savings','$8,200'),smLine('\ud83d\udcc8 Work 401(k)','$19,840'),smLine('\ud83d\ude97 Civic','$14,500'),smLine('Total','$42,540','tot'))},
  networth:{t:'One number for the whole picture',d:'What you own, minus what you still owe.',el:()=>h('div',{class:'card'},smLine('Assets','$42,540'),smLine('Payoffs','\u2212$7,740'),smLine('Your net worth','$34,800','tot')),b:['Add what I own',()=>flowOpen('rank','assets')]},
  trend:{t:'Watch it climb',d:'Update your numbers once a month and the line draws itself.',el:()=>h('div',{class:'card'},smTrend()),b:['Add what I own',()=>flowOpen('rank','assets')]},
  ranking:{t:'How you compare',d:'Next to US families your age, from Federal Reserve data.',el:()=>h('div',{class:'card'},smRank(32,34800)),b:['Add my age',()=>flowOpen('rank','networth')]},
  credit:{t:'Watch your score move',d:'Add it once a month from any free app.',el:()=>h('div',{class:'card'},h('div',{class:'crtop'},h('b',{},'711'),h('span',{},h('b',{},'Good'),h('small',{},'Up 43 points in 6 months'))),h('div',{class:'crbar'},h('i',{style:'left:'+(711-300)/5.5+'%'})),h('div',{class:'rkscale'},h('span',{},'300'),h('span',{},'850')))}
};
function sampleCard(k){
  const s=SAMPLES[k];
  return h('section',{class:'sm','data-k':k,'aria-label':'Sample: '+s.t},
    h('div',{class:'sm-top'},h('span',{class:'sm-pill'},'Sample'),h('button',{type:'button',class:'link','aria-label':'Hide this sample',onclick:()=>smHide(k)},'Hide')),
    h('h2',{},s.t),h('p',{},s.d),
    h('div',{class:'sm-pic',inert:'','aria-hidden':'true'},s.el()),
    s.b?h('button',{type:'button',class:'addbtn',onclick:s.b[1]},s.b[0]):null);
}

/* ---------- where they go ---------- */
/* which one belongs on the page that is open, and what it goes after */
function smWhich(){
  const none=o=>!Object.keys(o).length,noExp=none(state.expenses),q=s=>document.querySelector(s);
  if(page==='budget'){
    if(flowSec.budget==='tags')return Object.values(state.expenses).some(e=>e.tag)?null:['tags',$('tagsum')];
    if(flowSec.budget!=='overview'||!noExp)return null;
    return income('all')>0?['log',$('groups')]:['budget',q('#p-budget .flowbar')];
  }
  if(page==='calendar'){
    const s=flowSec.calendar;
    if(!s)return noExp?['calendar',q('#p-cal .flowbar')]:null;
    if(s==='expenses')return noExp?['expenses',$('list')]:null;
    return s==='reports'&&!q('#replist .rp-btn')?['reports',$('replist')]:null;
  }
  if(page==='cash')return CASH.ready&&!cashAll().length&&!hrsAll().length?['cash',q('#p-cash .cashtop')]:null;
  if(page==='field')return q('#fieldbox .fd-pick')?['field',$('fieldbox')]:null;
  if(page==='journey')return q('#p-journey .jr-kinds')?['journey',q('#p-journey').lastElementChild]:null;
  if(page==='forecast')return income('all')>0||GROUPS.some(g=>{const p=fcParams(g);return p.start>0||p.contrib>0})?null:['forecast',q('#p-fc .plantabs')];
  if(page==='goals')return none(state.goals)?['goals',$('goals')]:null;
  if(page==='payoffs')return none(state.payoffs)?['payoffs',$('payoffs')]:null;
  if(page==='rank'){
    if(!fReady())return null;
    const s=flowSec.rank,st=gameStats(),noA=!assetList(st.P).length;
    if(!s)return noA&&!st.hasNW?['rank',q('#p-rank .flowbar')]:null;
    if(s==='assets')return noA?['assets',$('rk-assetcard')]:null;
    if(s==='networth')return noA&&!st.hasNW?['networth',$('rk-nums')]:null;
    if(s==='trend')return(st.P.nwHist||[]).length<2?['trend',$('rk-trend')]:null;
    if(s==='ranking')return st.hasNW&&st.P.age>=18?null:['ranking',$('rk-rank')];
    if(s==='credit')return CS.ready&&!CS.list.length?['credit',$('creditcard')]:null;
  }
  return null;
}
function renderSample(){
  const w=smReady()?smWhich():null,on=w&&w[1]&&!smOff().includes(w[0])?w:null,old=document.querySelector('.sm');
  document.body.classList.toggle('sm-budget',!!on&&on[0]==='budget');       // rows of $0.00 step aside for the sample until there is an income
  document.body.classList.toggle('sm-list',!!on&&['goals','payoffs','expenses'].includes(on[0]));
  document.body.classList.toggle('sm-add',!!on&&['calendar','expenses','goals','payoffs'].includes(on[0]));   // its button does the same as the round +
  if(!on){if(old)old.remove();return}
  if(old&&old.dataset.k===on[0]){if(old.previousElementSibling!==on[1])on[1].after(old);return}
  if(old)old.remove();on[1].after(sampleCard(on[0]));
}
