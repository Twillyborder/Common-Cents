/* The year as a story, played from Your journey: what you planted and what you reaped. It is always about you alone, even in a shared budget,
   because it draws on the journey and the cash log. It lists what happened side by side and never says one thing caused another. */
const yearName=()=>{const n=new Date();return String(n.getFullYear()-(n.getMonth()===11?0:1))};   // from December this year's, before that last year's
function yearData(y){
  const sc=myPerson().id,pre=String(+y-1),now=jrNow(),M=MONTHS.map((_,i)=>y+'-'+pad(i+1)).filter(k=>k<=now);
  const D={y,open:y===now.slice(0,4),done:jrSorted().filter(e=>!jrGrowing(e)&&e.d.slice(0,4)===y).reverse(),next:jrSorted().filter(jrGrowing)[0]||null,put:0,putWas:0,putM:0,seenM:0,owed:0,plan:0,planOf:0};
  for(const e of Object.values(state.expenses)){
    if(!e.date||!inScope(e,sc))continue;const yr=e.date.slice(0,4),c=amt(e,sc);
    if(e.group==='save'||e.group==='invest'){if(yr===y)D.put+=c;else if(yr===pre)D.putWas+=c}
    if(e.pay&&yr===y)D.owed+=c;
  }
  M.forEach(k=>{const {list,tot}=monthData(k,sc);if(!list.length)return;D.seenM++;if(tot.save+tot.invest>0)D.putM++;
    const s=k<now?monthStatus(k,sc):'none';if(s!=='none'){D.planOf++;if(s==='met')D.plan++}});   // a month that isn't over can't be called yet
  D.earned=cashEarn(y+'-01-01',y+'-12-31');
  const P=cashPay(d=>d.startsWith(y)),W=cashPay(d=>d.startsWith(pre));
  D.rate=P.n>=5&&P.rate>0?P.rate:null;D.rateWas=D.rate&&W.n>=5&&W.rate>0?W.rate:null;
  /* a job started this year next to the one before it, when both can be put the same way */
  const jobs=jrSorted().filter(e=>e.k==='job'&&!jrGrowing(e)),job=jobs.find(e=>e.d.slice(0,4)===y&&jrHasPay(e));let was=job&&jobs.slice(jobs.indexOf(job)+1).find(jrHasPay);
  if(was)was=jrPaidBy(was,job.d);
  const f=was&&[jrHourly,jrYearly].find(g=>g(job)&&g(was));
  D.job=f&&f(job)>f(was)?{n:job.n,from:was.n,a:f(was),b:f(job),hour:f===jrHourly}:null;
  /* raises that year, one line per job: the pay before the first of them, and after the last */
  D.raises=jobs.map(e=>{const st=jrSteps(e),i=st.findIndex(x=>x.from&&x.from.slice(0,4)===y);if(i<1)return null;
    const a=st[i-1],b=st.filter(x=>x.from&&x.from.slice(0,4)===y).pop(),u=jrUp(a,b);return u&&u[0]>0?{n:e.n,a,b}:null}).filter(Boolean);
  return D;
}
function yearSlides(D){
  const S=[],big=D.done.filter(e=>e.k==='big'),names=l=>{const n=l.slice(0,3).map(e=>e.n);return l.length>3?n.join(', ')+' and '+(l.length-3)+' more':n.length>1?n.slice(0,-1).join(', ')+' and '+n[n.length-1]:n[0]},per=j=>j.hour?' an hour':' a year';
  if(big.length)S.push({bg:'e',ic:JKIND.big[0],k:big.length===1?'A big life moment':'Big life moments',b:names(big),s:big.length===1?'A year to remember.':'What a year.'});
  if(D.done.length>big.length)S.push({bg:'b',ic:'\ud83c\udf3f',k:'Your journey grew',n:String(D.done.length),b:D.done.length===1?'new milestone':'new milestones',s:names(D.done)+'.'});
  if(D.job)S.push({bg:'d',ic:'\ud83d\udcbc',k:'Your new job',n:jrMoney(D.job.b,D.job.hour)+per(D.job),b:D.job.n,s:'Your last job, '+D.job.from+', paid '+jrMoney(D.job.a,D.job.hour)+per(D.job)+'.'});
  D.raises.slice(0,2).forEach(r=>S.push({bg:'e',ic:'\ud83d\udcc8',k:'You got a raise',n:jrMoney(r.b.p,r.b.u==='h')+JPER[r.b.u],b:r.n,s:'Up from '+jrMoney(r.a.p,r.a.u==='h')+JPER[r.a.u]+'.'}));
  if(D.earned>0)S.push({bg:'a',ic:'\ud83d\udcb5',k:'What you reaped',n:whole(D.earned),b:'in tips, commission and cash jobs',
    s:D.rate?'That\u2019s '+fmt(D.rate)+' an hour on days with hours logged'+(D.rateWas?', '+(D.rate===D.rateWas?'the same as':(D.rate>D.rateWas?'up from ':'down from ')+fmt(D.rateWas)+' in')+' '+(+D.y-1):'')+'.':'Every shift counts.'});
  if(D.put>0)S.push({bg:'c',ic:'\ud83c\udf31',k:'What you planted',n:whole(D.put),b:'saved and invested',s:D.putWas>0&&D.put>D.putWas+99?'That\u2019s '+whole(D.put-D.putWas)+' more than in '+(+D.y-1)+'.':'You put something away in '+D.putM+(D.putM===1?' month.':' different months.')});
  if(D.owed>0)S.push({bg:'d',ic:'\u2702\ufe0f',k:'What you cleared',n:whole(D.owed),b:'paid toward what you owe',s:'Less weight to carry into next year.'});
  if(D.plan>0)S.push({bg:'b',ic:'\ud83c\udf89',k:'Your budget',n:D.plan+' of '+D.planOf,b:D.planOf===1?'month within your plan':'months within your plan',s:D.plan===D.planOf?'Every single one.':'Each one is a win.'});
  if(!S.length)return[];
  if(D.next)S.push({bg:'c',ic:'\ud83c\udf3c',k:'Still growing',b:D.next.n,s:'Planned for '+jrText(D.next.d)+'. That\u2019s what you\u2019re growing next.'});
  return[{bg:'a',ic:'\ud83c\udf33',k:'You reap what you sow',b:'Your '+D.y,s:D.open?'Here\u2019s what grew this year so far.':'Here\u2019s what grew.'},...S,{bg:'a',last:true}];
}
/* the year to offer, or '' when there is nothing in it yet */
function yearReady(y=yearName()){return typeof CASH!=='undefined'&&CASH.ready&&!stillLoading()&&yearSlides(yearData(y)).length?y:''}
/* said on the Plan card only around the new year, and only until it has been played */
const yearSeen=()=>'cc-yearseen:'+(typeof CASH==='undefined'?'':CASH.key);
function yearNew(){let s='';try{s=localStorage.getItem(yearSeen())}catch(e){}const y=yearName();return[11,0].includes(new Date().getMonth())&&s!==y?yearReady(y):''}
function openYear(y){
  const D=yearData(y),S=yearSlides(D),pre=String(+y-1);if(!S.length)return;
  if(y===yearName())try{localStorage.setItem(yearSeen(),y)}catch(e){}
  playStory({S,name:y+' story',top:'Your '+y,recap:again=>h('div',{class:'st-s'},
    stCard('My '+y,'A year in Sown',[...[...D.done].reverse().sort((a,b)=>(b.k==='big')-(a.k==='big')).slice(0,3).map(e=>stRow(JKIND[e.k][0],JKIND[e.k][2],e.n)),D.done.length>3?stRow('\ud83c\udf3f','Milestones in all',String(D.done.length)):null,
      D.raises.length?stRow('\ud83d\udcc8','Raise',D.raises[0].n):null,D.rateWas&&D.rate>D.rateWas?stRow('\ud83d\udcb5','Pay per hour','Up '+Math.max(1,Math.round((D.rate/D.rateWas-1)*100))+'%'):null,
      D.putM?stRow('\ud83c\udf31','Months I saved',D.putM+' of '+D.seenM):null,D.plan?stRow('\ud83c\udf89','Months within plan',D.plan+' of '+D.planOf):null,D.next?stRow('\ud83c\udf3c','Growing next',D.next.n):null]),
    h('p',{class:'st-safe'},'No dollar amounts here, so it\u2019s safe to screenshot and share.'),
    stTap('st-btn','Done',closeStory),stTap('st-lnk','Play it again',again),yearReady(pre)?stTap('st-lnk','Play '+pre,()=>openYear(pre)):null)});
  renderJourney();
}
