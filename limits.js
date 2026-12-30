/* What the IRS lets a person put into an IRA and a 401(k) each year, shown on the Roth IRA and 401(k) steps of the field.
   To add a year: copy the numbers from the IRS notice "Amounts Relating to Retirement Plans and IRAs", usually out in early November.
   The app moves to the next year by itself on January 1. All amounts are in dollars.
     ira, ira50        the IRA limit (Roth and traditional together), and the extra from age 50
     k401, k50, k60    the 401(k) limit on what comes out of your own pay, the extra from age 50, and the extra from 60 to 63 (used instead of k50)
   What someone has put in is typed by them, or added up from their paychecks (paycheck.js), and kept in nwPerson().field.put = {year: {roth, k401}}, in cents, so it is as private as net worth. */
const IRS={
  2026:{ira:7500,ira50:1100,k401:24500,k50:8000,k60:11250},    // Notice 2025-67
  2027:{ira:7500,ira50:1100,k401:25500,k50:8500,k60:11750}     // Notice 2026-66
};
const LMK=['roth','k401'];
/* the numbers for a year, or the latest ones known before it */
function lmFor(y){const k=IRS[y]?y:Math.max(...Object.keys(IRS).map(Number).filter(x=>x<y));return{y:k,late:k!==y,...IRS[k]}}
/* one person's limit for a step, in cents. Someone whose age isn't known gets the basic limit. */
function lmOf(k,y,age){
  const L=lmFor(y),x=k==='roth'?(age>=50?L.ira50:0):age>=60&&age<=63?L.k60:age>=50?L.k50:0;
  return{y:L.y,late:L.late,extra:x*100,cents:((k==='roth'?L.ira:L.k401)+x)*100};
}
const lmPut=(F,k,y)=>{const v=((F&&F.put||{})[y]||{})[k];return Number.isFinite(v)&&v>0?v:0};
/* the same, with what each paycheck added since (paycheck.js) */
const lmIn=(F,k,y,lim)=>k==='k401'?kpTotal(F,y,lim,ymd(new Date())):lmPut(F,k,y);
const lmYear=()=>new Date().getFullYear();
/* fills in the two steps for this year */
function lmStep(s,P,F){
  const y=lmYear(),l=lmOf(s.k,y,+P.age||0),put=lmIn(F,s.k,y,l.cents);
  s.lim=l;s.put=put;s.s=(put?fmtD(put/100)+' of ':'Up to ')+fmtD(l.cents/100)+' for '+l.y;
  if(!s.done){s.done=put>=l.cents;s.pc=s.done?100:fCap(put/l.cents*100)}
}
/* the part of the opened step that is about money: the limit, what is in, and a box to update it */
let lmPick=0;
function lmSheet(k,d){
  const now=new Date(),cy=lmYear(),both=k==='roth'&&(now.getMonth()<3||(now.getMonth()===3&&now.getDate()<=15))&&!!IRS[cy-1];   // last year's IRA stays open until the tax deadline
  const y=both&&lmPick===cy-1?cy-1:cy,age=+d.P.age||0,l=lmOf(k,y,age),put=lmIn(d.F,k,y,l.cents),left=l.cents-put,what=k==='roth'?'IRA':'401(k)',L=lmFor(y),kids=[];
  if(both)kids.push(h('div',{class:'lm-y',role:'group','aria-label':'Which year'},[cy-1,cy].map(v=>h('button',{type:'button',class:v===y?'on':'','aria-pressed':String(v===y),onclick:()=>{lmPick=v;openStep(k)}},String(v)))));
  kids.push(h('div',{class:'lm-c'},h('small',{},'Your '+l.y+' '+what+' limit'),h('b',{},fmtD(l.cents/100)),
    h('div',{class:'bar'},h('i',{style:'width:'+fCap(put/l.cents*100)+'%;background:var(--ok)'})),
    h('small',{},!put?'Nothing added yet':left>0?fmt(put)+' in, '+fmt(left)+' to go':left===0?fmt(put)+' in. You filled it.':fmt(put)+' in')));
  if(left<0)kids.push(h('div',{class:'hint lm-over',role:'status'},'That\u2019s '+fmt(-left)+' over the limit. Check the number. If it\u2019s right, ask '+(k==='roth'?'your IRA company':'your employer\u2019s plan')+' how to take the extra out.'));
  const auto=k==='k401'&&kpOf(d.F);if(k==='k401')kids.push(kpRow(()=>openStep('k401'),true));
  const am=h('input',{class:'money',inputmode:'decimal',placeholder:'$0.00',id:'lm-amt',autocomplete:'off'}),er=h('div',{class:'err',role:'alert'});
  if(put)am.value=(put/100).toFixed(2);am.oninput=()=>{er.textContent=''};
  const save=e=>{
    e.preventDefault();const c=am.value.trim()?parseMoney(am.value):0;if(isNaN(c)||c<0){er.textContent=UNCLEAR;am.focus();return}
    if(!fReady()){er.textContent='Still loading your budget. Try again in a moment.';return}
    const all=d.F.put||{};saveField({put:{...all,[y]:{...(all[y]||{}),[k]:c,...(k==='k401'?{at:ymd(now)}:{})}}});closeStep();
    toast(c>l.cents?'Saved. That\u2019s '+fmt(c-l.cents)+' over the '+l.y+' limit, so check the number.':c===l.cents?'You reached the '+l.y+' '+what+' limit':'Saved. '+fmt(l.cents-c)+' to go for '+l.y+'.');
  };
  kids.push(h('form',{class:'lm-f',onsubmit:save},h('label',{for:'lm-amt'},(auto?'Not right? Fix the total for ':'Put in so far for ')+y),h('div',{},am,h('button',{type:'submit',class:'addbtn'},'Save')),er));
  const say=[k==='roth'?'Roth and traditional IRAs share this one limit.':'Your pay stub shows this. Count only what comes out of your pay, not what your employer adds.'];
  if(l.late)say.push('The '+y+' limit isn\u2019t in Sown yet, so this is the one for '+l.y+'.');
  if(l.extra)say.push('This includes '+fmtD(l.extra/100)+' extra for your age, '+age+', from the Rank tab.');
  else if(!age||age===49)say.push('If you\u2019re 50 or older by the end of '+l.y+', it\u2019s '+fmtD(k==='roth'?L.ira+L.ira50:L.k401+L.k50)+(k==='roth'?'':', or '+fmtD(L.k401+L.k60)+' from 60 to 63')+'.'+(age?'':' Add your age on the Rank tab and this updates.'));
  if(y===cy&&now.getMonth()>=10&&IRS[cy+1]){const n=lmOf(k,cy+1,age),same=n.cents===l.cents;say.push('In '+(cy+1)+' it '+(same?'stays ':n.cents>l.cents?'goes up to ':'changes to ')+fmtD(n.cents/100)+'.')}
  kids.push(h('div',{class:'hint'},say.join(' ')));
  return kids;
}
