/* While it shows, it stands in for the streak card and carries the streak as one line, so there is one card about extras at a time.
   Weekly check-in: a short card on Overview each Sunday, kept through Monday, comparing extra spending with the week before.
   Weeks run Monday to Sunday. Worked out from logged expenses; only "dismissed" is remembered, on this device. */
const wkSeenKey=()=>'cc-weekseen:'+(typeof activeHid!=='undefined'&&activeHid?activeHid:'local');
const dayBack=(d,n)=>ymd(new Date(d.getFullYear(),d.getMonth(),d.getDate()-n));
/* the week to talk about, or null on days without a check-in */
function weekSpan(now){
  const wd=now.getDay();if(wd>1)return null;   // 0 Sunday, 1 Monday
  return{end:dayBack(now,wd),start:dayBack(now,wd+6),pEnd:dayBack(now,wd+7),pStart:dayBack(now,wd+13)};
}
const inWeek=(sc,a,b)=>Object.values(state.expenses).filter(e=>e.date>=a&&e.date<=b&&inScope(e,sc));
const weekExtras=(sc,a,b)=>inWeek(sc,a,b).filter(isExtra).sort((x,y)=>y.date.localeCompare(x.date)||(y.created||0)-(x.created||0));
function weekData(sc,W){
  const hand=l=>l.filter(e=>!e.bill).length>0,sum=l=>l.reduce((s,e)=>s+amt(e,sc),0);   // bills post themselves, so they don't show that someone logged
  const x=weekExtras(sc,W.start,W.end);
  return{logged:hand(inWeek(sc,W.start,W.end)),had:hand(inWeek(sc,W.pStart,W.pEnd)),now:sum(x),was:sum(weekExtras(sc,W.pStart,W.pEnd)),n:x.length};
}
/* plain facts, good news first, never a telling-off */
function weekWords(D,wd){
  const wk=wd===0?'this week':'last week',ago=wd===0?'last week':'the week before',d=D.now-D.was;
  if(!D.logged)return['Nothing logged '+wk,'If you bought anything, add it now so your numbers stay right.'];
  const top=D.now?'You spent '+fmt(D.now)+' on extras '+wk:'No extra spending '+wk+' \ud83c\udf89';
  if(!D.had)return[top,'Your next check-in will compare it with this one.'];
  if(!D.now&&!D.was)return[top,'That\u2019s two weeks in a row.'];
  if(Math.abs(d)<100)return[top,'About the same as '+ago+'.'];
  return[top,d<0?'That\u2019s '+fmt(-d)+' less than '+ago+'. Nice work.':'That\u2019s '+fmt(d)+' more than '+ago+'. A new week is a fresh start.'];
}
function renderWeek(){
  let box=$('weekcard');
  if(!box){const a=$('streak')||q1('#p-budget .tot');if(!a)return;box=h('div',{id:'weekcard',class:'card streak week',role:'status'});a.before(box)}
  const now=new Date(),W=weekSpan(now);let seen=null;try{seen=localStorage.getItem(wkSeenKey())}catch(e){}
  const any=Object.values(state.expenses).some(e=>e.date&&W&&e.date<=W.end&&inScope(e,scope));
  box.hidden=!W||!any||seen===W.end;if(box.hidden){box.replaceChildren();return}
  const S=streakData(scope,ymd(now)),dn=x=>x+(x===1?' day':' days');if($('streak'))$('streak').hidden=true;
  const D=weekData(scope,W),[t,s]=weekWords(D,now.getDay());
  box.replaceChildren(h('span',{class:'st-ic','aria-hidden':'true'},'\ud83d\udcc5'),
    h('div',{class:'st-t'},h('div',{class:'lbl'},'Weekly check-in'),h('b',{},t),h('div',{class:'hint'},s),
      S&&D.logged?h('div',{class:'wk-st'},'\ud83c\udf31 '+(S.cur?dn(S.cur)+' with no extra spending':'Fresh start tomorrow')+' \u00b7 best '+dn(S.best)):null,
      D.logged?(D.n?h('button',{type:'button',class:'link st-all',onclick:()=>openBucket('week')},'See what they were'):null)
        :h('button',{type:'button',class:'link st-all',onclick:()=>flowOpen('budget','add')},'Add an expense')),
    h('button',{type:'button',class:'ib','aria-label':'Dismiss this check-in',onclick:()=>{try{localStorage.setItem(wkSeenKey(),W.end)}catch(e){}render()}},'\u2715'));
}
