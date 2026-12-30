/* The month as a short story: one idea per screen, tap or swipe through, ending on a recap with no dollar amounts so it is safe to share.
   Worked out from the same numbers as the report. The full report is one tap away. */
function storyStreak(key,sc){   // longest run of days in the month without an extra
  const n=new Date(+key.slice(0,4),+key.slice(5,7),0).getDate(),hit=new Set(monthData(key,sc).list.filter(isExtra).map(e=>+e.date.slice(8,10)));
  let best=0,run=0;for(let d=1;d<=n;d++){run=hit.has(d)?0:run+1;best=Math.max(best,run)}return best;
}
function storyData(key,sc){
  const R=buildReport(key,sc),{list,tot}=monthData(key,sc),pk=prevKey(key),P=monthData(pk,sc),inc=income(sc),tags={};
  list.filter(e=>grp(e)==='spend'&&e.tag).forEach(e=>{const t=tags[tagKey(e.tag)]||(tags[tagKey(e.tag)]={t:cleanTag(e.tag),n:0,c:0});t.n++;t.c+=amt(e,sc)});
  const put=tot.save+tot.invest;
  return{key,sc,R,n:list.length,mon:MONTHS[+key.slice(5,7)-1],prev:P.list.length?MONTHS[+pk.slice(5,7)-1]:'',put,putWas:P.tot.save+P.tot.invest,share:inc>0?Math.round(put/inc*100):0,
    fun:tot.spend,funWas:P.tot.spend,top:Object.values(tags).sort((a,b)=>b.c-a.c)[0]||null,streak:storyStreak(key,sc)};
}
const whole=c=>fmtD(Math.round(c/100));
function storySlides(D){
  const {R}=D,met=R.status==='met',S=[],times=n=>n===1?'once':n===2?'twice':n+' times';
  S.push({bg:'a',ic:'\ud83c\udf31',k:'Your month in Sown',b:'Your '+D.mon,s:'You logged '+D.n+(D.n===1?' thing':' things')+'. Here\u2019s what grew.'});
  S.push(met?{bg:'b',ic:'\ud83c\udf89',k:'Your budget',b:'You did it',s:'You stayed within your plan, with '+whole(R.totA)+' of '+whole(R.totB)+' used.'}
    :{bg:'b',ic:'\ud83e\udded',k:'Your budget',b:'A little over',s:R.why.map(w=>w.r.g.n+' went over by '+whole(w.over)).join(', ')+'. A new month is a fresh start.'});
  if(D.put>0)S.push({bg:'c',ic:D.share>=20?'\ud83c\udf33':D.share>=10?'\ud83c\udf3f':'\ud83c\udf31',k:'What you planted',n:whole(D.put),b:'saved and invested',
    s:(D.share?'That\u2019s '+D.share+'% of your pay. ':'')+(D.prev&&D.put>D.putWas+99?'And '+whole(D.put-D.putWas)+' more than '+D.prev+'.':'')});
  if(D.top)S.push({bg:'d',ic:'\ud83c\udff7\ufe0f',k:'Your top tag',n:'#'+D.top.t,b:times(D.top.n)+', '+whole(D.top.c),
    s:!D.prev||Math.abs(D.fun-D.funWas)<100?'Hope it was worth it.':'You spent '+whole(Math.abs(D.fun-D.funWas))+(D.fun<D.funWas?' less':' more')+' on fun than in '+D.prev+'.'});
  if(D.streak>1)S.push({bg:'e',ic:'\ud83d\udd25',k:'Your best run',n:D.streak+' days',b:'with no extra spending',s:D.streak>=14?'That\u2019s two weeks or more. Wow.':D.streak>=7?'That\u2019s a whole week, at least.':'Can you beat it next month?'});
  S.push({bg:'a',last:true});return S;
}
let stOv=null;
function closeStory(){if(stOv){stOv.remove();stOv=null}removeEventListener('keydown',stKey);document.body.classList.remove('storying')}
let stMove=()=>{};
function stKey(e){if(e.key==='Escape')closeStory();else if(e.key==='ArrowRight')stMove(1);else if(e.key==='ArrowLeft')stMove(-1)}
/* The player: one slide at a time, then whatever recap(again) returns. The month and the year (year.js) both use it. */
function playStory(o){
  closeStory();blurNow();
  const S=o.S,bars=h('div',{class:'st-bars','aria-hidden':'true'},S.map(()=>h('i',{}))),body=h('div',{class:'st-body','aria-live':'polite'});let at=0,x0=null;
  const draw=()=>{
    const s=S[at];stOv.dataset.bg=s.bg;[...bars.children].forEach((b,i)=>b.className=i<=at?'on':'');
    back.disabled=at===0;next.hidden=!!s.last;
    body.replaceChildren(s.last?o.recap(()=>{at=0;draw()}):h('div',{class:'st-s'},h('div',{class:'st-i','aria-hidden':'true'},s.ic),h('div',{class:'st-k'},s.k),s.n?h('div',{class:'st-n'},s.n):null,h('h2',{class:s.n?'sm':''},s.b),h('p',{},s.s)));
  };
  stMove=d=>{const n=at+d;if(n<0||n>=S.length)return;at=n;draw()};
  const back=h('button',{type:'button',class:'st-nav',onclick:e=>{e.stopPropagation();stMove(-1)}},'Back'),next=h('button',{type:'button',class:'st-nav go',onclick:e=>{e.stopPropagation();stMove(1)}},'Next');
  stOv=h('div',{class:'story',role:'dialog','aria-label':o.name,
      onclick:e=>{if(!e.target.closest('button'))stMove(e.clientX<innerWidth*.3?-1:1)},
      ontouchstart:e=>{x0=e.changedTouches[0].clientX},ontouchend:e=>{const d=x0===null?0:e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(d)>45){e.preventDefault();stMove(d<0?1:-1)}}},
    h('div',{class:'st-in'},bars,h('div',{class:'st-top'},h('span',{},o.top),h('button',{type:'button',class:'st-x','aria-label':'Close',onclick:closeStory},'\u2715')),body,h('div',{class:'st-foot'},back,next)));
  document.body.append(stOv);document.body.classList.add('storying');addEventListener('keydown',stKey);draw();next.focus({preventScroll:true});
}
const stRow=(i,a,b)=>h('div',{class:'st-r'},h('span',{'aria-hidden':'true'},i),h('span',{},a),h('b',{},b));
/* the card at the end. Nothing in it may be a dollar amount. */
const stCard=(title,small,rows)=>h('div',{class:'st-card'},h('div',{class:'st-ct'},h('img',{src:'icons/icon.svg',width:'34',height:'34',alt:''}),h('div',{},h('b',{},title),h('small',{},small))),rows);
const stTap=(cls,t,f)=>h('button',{type:'button',class:cls,onclick:e=>{e.stopPropagation();f()}},t);
function openStory(key,sc0){
  closeReport();
  const sc=solo()?people()[0].id:(sc0==='all'||person(sc0)?sc0:'all'),D=storyData(key,sc);if(D.R.status==='none'){openReport(key,sc);return}
  playStory({S:storySlides(D),name:D.mon+' story',top:repName(key)+(solo()?'':' \u00b7 '+(sc==='all'?togName():nm(sc))),recap:again=>h('div',{class:'st-s'},
    stCard('My '+D.mon,key.slice(0,4)+' in Sown',[D.R.status==='met'?stRow('\ud83c\udf89','Budget','Met'):null,
      D.share?stRow('\ud83c\udf31','Saved and invested',D.share+'% of pay'):null,D.streak>1?stRow('\ud83d\udd25','Best run',D.streak+' days'):null,D.top?stRow('\ud83c\udff7\ufe0f','Top tag','#'+D.top.t):null]),
    h('p',{class:'st-safe'},'No dollar amounts here, so it\u2019s safe to screenshot and share.'),
    stTap('st-btn','See the full report',()=>{closeStory();openReport(key,sc)}),stTap('st-lnk','Play it again',again))});
}
