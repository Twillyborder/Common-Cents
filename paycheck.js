/* A 401(k) that comes out of each paycheck before the person sees it. They enter the amount, how often they're paid and one payday,
   and the app adds it up by itself. It counts toward the 401(k) limit and nothing else: never income, spending or the Investing bucket,
   because the income people type in is already after it.
   Kept beside the limits in nwPerson().field, so it is as private as net worth:
     pay = {c, f, d}         cents from each paycheck, how often (a key of KPF), and any one payday
           m                 cents the company adds each paycheck. Shown on its own: the IRS limit is only for what the employee puts in
           g, pc, mp         when it was entered as percentages: pay before anything comes out, the person's part and the company's.
                             c and m are worked out from these when saved, and are what everything else reads
     put[year].at            the day the typed total (put[year].k401) was right. Paydays after it are added to it.
   Nothing is posted: the total is worked out from the dates each time, so it can't be added twice. */
const KPF={w:['Every week','every week'],b:['Every 2 weeks','every 2 weeks'],s:['Twice a month','twice a month'],m:['Once a month','once a month']};
const kpRaw=()=>{const P=nwPerson();return P&&P.field||null};
/* read the plan, trusting nothing about its shape */
function kpOf(F){const p=F&&F.pay;return p&&Number.isFinite(p.c)&&p.c>0&&Object.hasOwn(KPF,p.f)&&/^\d{4}-\d\d-\d\d$/.test(p.d)?p:null}
/* every payday after one day, up to and including another */
function kpDays(p,after,upto){
  const out=[];
  if(p.f==='w'||p.f==='b'){
    const n=p.f==='w'?7:14,num=s=>Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/864e5,gap=(((num(p.d)-num(after))%n)+n)%n||n;
    for(let d=addDays(after,gap);d<=upto;d=addDays(d,n))out.push(d);
  }else{
    const D=+p.d.slice(8,10),two=D>15?[D-15,D]:[D,D+15],on=p.f==='m'?[D]:two;
    let y=+after.slice(0,4),m=+after.slice(5,7);
    for(;y+'-'+pad(m)+'-01'<=upto;m===12?(y++,m=1):m++)on.forEach(x=>{const d=y+'-'+pad(m)+'-'+pad(Math.min(x,new Date(y,m,0).getDate()));if(d>after&&d<=upto)out.push(d)});   // the 31st is the last day in a shorter month
  }
  return out;
}
/* what went into the 401(k) in a year, up to a day. Payroll stops at the limit, so the paychecks never go past it. */
function kpTotal(F,y,lim,today){
  const base=lmPut(F,'k401',y),p=kpOf(F);if(!p)return base;
  const at=((F.put||{})[y]||{}).at,from=[at&&/^\d{4}-\d\d-\d\d$/.test(at)?at:'',(y-1)+'-12-31'].sort().pop(),to=[today,y+'-12-31'].sort()[0];
  return Math.max(base,Math.min(lim,base+p.c*kpDays(p,from,to).length));
}
const kpNow=()=>{const P=nwPerson(),y=lmYear(),l=lmOf('k401',y,+(P&&P.age)||0).cents,F=P&&P.field||null;return{F,y,l,p:kpOf(F),sum:kpTotal(F,y,l,ymd(new Date())),end:kpTotal(F,y,l,y+'-12-31')}};
const kpPc=p=>Number.isFinite(p.g)&&p.g>0&&Number.isFinite(p.pc)&&p.pc>0;
const kpSay=p=>(kpPc(p)?p.pc+'% of pay, ':'')+fmt(p.c)+' '+KPF[p.f][1];
const kpMatch=p=>Number.isFinite(p.m)&&p.m>0?p.m:0;
const KPN={w:52,b:26,s:24,m:12},KPQ=[3,5,6,10,15];
/* a percentage as typed: 6, 6% or 4.5 */
const kpNum=s=>{const t=String(s).replace(/[%\s]/g,'');return/^(\d{1,3}(\.\d{0,2})?|\.\d{1,2})$/.test(t)?+t:NaN};
const kpNext=p=>{const t=ymd(new Date());return kpDays(p,t,addDays(t,62))[0]};
/* saves without starting the field for someone who hasn't set it up */
function kpSave(o){const P=nwPerson();saveNW({...P,field:{...(P.field||{}),...o}})}
/* the line that shows the plan, or the way to add one */
function kpRow(back){
  const k=kpNow();
  if(!k.p)return h('button',{type:'button',class:'addbtn kp-add',onclick:()=>openKp(back)},'Set my percentage and match');
  return h('div',{class:'kp-r'},h('div',{},h('b',{},kpSay(k.p)),h('small',{},'Next: '+dayLabel(kpNext(k.p))),kpMatch(k.p)?h('small',{class:'kp-m'},'Your company adds '+fmt(k.p.m)+(kpPc(k.p)&&k.p.mp?' ('+k.p.mp+'%)':'')+' each time, about '+fmtD(k.p.m*KPN[k.p.f]/100)+' a year. It doesn\u2019t use up your limit.'):null),h('button',{type:'button',class:'txtb','aria-label':'Change my paycheck 401(k)',onclick:()=>openKp(back)},'Change'));
}
/* inside the Investing list. Yours alone, so never on someone else's tab */
function kpSection(){
  if(!fReady()||!(scope==='all'||scope===myPerson().id))return[];
  const k=kpNow(),back=()=>openBucket('invest');
  return[h('div',{class:'dh'},h('span',{},solo()?'401(k) from your paycheck':'Your own 401(k), only you see this'),k.sum?h('b',{},fmt(k.sum)+' in '+k.y):null),kpRow(()=>{closeBucket();back()}),
    h('div',{class:'hint'},'This comes out before you\u2019re paid, so it isn\u2019t part of your income or the total above.')];
}
function openKp(back){
  if(!fReady()||!nwPerson()){loadingNote();return}
  closeStep();blurNow();
  const k=kpNow(),p=k.p,today=ymd(new Date()),y=k.y;
  let byPc=!p||kpPc(p);
  const box=(id,ph)=>h('input',{class:'money',inputmode:'decimal',placeholder:ph,id,autocomplete:'off'});
  const gr=box('kp-gross','$0.00'),pc=box('kp-pc','0%'),mp=box('kp-mp','0%'),am=box('kp-amt','$0.00'),ma=box('kp-match','$0.00'),
    of=h('select',{id:'kp-often'},Object.entries(KPF).map(([v,n])=>h('option',{value:v},n[0]))),
    da=h('input',{type:'date',id:'kp-date'}),
    tot=h('input',{class:'money',inputmode:'decimal',placeholder:'$0.00',id:'kp-tot',autocomplete:'off'}),er=h('div',{class:'err',role:'alert'}),say=h('div',{class:'hint'});
  if(p){am.value=(p.c/100).toFixed(2);if(kpMatch(p))ma.value=(p.m/100).toFixed(2);if(byPc){gr.value=(p.g/100).toFixed(2);pc.value=p.pc;if(p.mp)mp.value=p.mp}of.value=p.f;da.value=kpDays(p,addDays(today,-62),today).pop()||p.d}else of.value='b';
  if(k.sum)tot.value=(k.sum/100).toFixed(2);
  /* what comes out and what the company adds, or what is wrong and where */
  const part=()=>{
    if(!byPc){
      const c=parseMoney(am.value),m=ma.value.trim()?parseMoney(ma.value):0;
      if(!(c>0))return{bad:unclear(am.value)?UNCLEAR:'Enter the amount from each paycheck.',at:am};
      return m>=0?{c,...(m?{m}:{})}:{bad:UNCLEAR,at:ma};
    }
    const g=parseMoney(gr.value),n=kpNum(pc.value),u=mp.value.trim()?kpNum(mp.value):0;
    if(!(g>0))return{bad:unclear(gr.value)?UNCLEAR:'Enter your pay before anything comes out.',at:gr};
    if(!(n>0&&n<=100))return{bad:'Pick a percentage, like 6.',at:pc};
    if(!(u>=0&&u<=100))return{bad:'Enter the match as a percentage, like 3.',at:mp};
    const c=Math.round(g*n/100),m=Math.round(g*u/100);return c>0?{c,g,pc:n,...(m?{m,mp:u}:{})}:{bad:'That comes to less than a cent. Check your pay.',at:gr};
  };
  const read=()=>{const w=part(),d=da.value;return!w.bad&&/^\d{4}-\d\d-\d\d$/.test(d)&&Math.abs(+d.slice(0,4)-y)<=1?{...w,f:of.value,d}:null};
  const all=h('button',{type:'button',class:'link st-all',onclick:()=>{const n=read();if(!n){er.textContent='Fill in the boxes above first.';return}tot.value=(Math.min(k.l,n.c*kpDays(n,(y-1)+'-12-31',today).length)/100).toFixed(2);er.textContent='';tell()}},'It\u2019s been the same since January');
  const plan=()=>{
    const n=read();if(!n)return null;const t=tot.value.trim(),c=t?parseMoney(t):0;if(isNaN(c)||c<0)return null;
    const at=!t&&n.d<=today?addDays(n.d,-1):today;   // no total typed: start with the payday they gave
    return{pay:n,put:{...((k.F&&k.F.put)||{}),[y]:{...(((k.F&&k.F.put)||{})[y]||{}),k401:c,at}}};
  };
  const tell=()=>{
    const w=part();sum.hidden=!!w.bad;if(!w.bad)sum.textContent='You: '+fmt(w.c)+' each paycheck.'+(w.m?' Your company: '+fmt(w.m)+'.':'');
    quick.querySelectorAll('button').forEach(b=>{const on=kpNum(pc.value)===+b.dataset.v;b.className=on?'on':'';b.setAttribute('aria-pressed',String(on))});
    const n=plan();if(!n){say.textContent='Your pay stub shows your pay, what comes out and your total for the year.';return}
    const end=kpTotal(n,y,k.l,y+'-12-31');say.textContent=end>=k.l?'At this pace you\u2019ll reach the '+fmtD(k.l/100)+' limit in '+y+'.':'At this pace you\u2019ll have '+fmt(end)+' in by the end of '+y+'. The limit is '+fmtD(k.l/100)+'.'+need(n,end)};
  const need=(n,end)=>{   // the whole percentage that would fill the rest of the year
    const left=kpDays(n.pay,today,y+'-12-31').length;if(!byPc||!left)return'';
    const x=Math.ceil((k.l-kpTotal(n,y,k.l,today))/left/n.pay.g*100);return x>n.pay.pc&&x<=100?' To fill it you\u2019d need about '+x+'%.':'';
  };
  const save=e=>{
    e.preventDefault();const w=part();if(w.bad){er.textContent=w.bad;w.at.focus();return}
    if(!read()){er.textContent='Pick a recent payday.';da.focus();return}
    const n=plan();if(!n){er.textContent=UNCLEAR;tot.focus();return}
    kpSave(n);closeStep();if(back)back();toast('Saved. Sown adds '+fmt(w.c)+' each payday.');
  };
  const stop=()=>{const was={pay:p,put:(k.F&&k.F.put)||{}};kpSave({pay:null,put:{...was.put,[y]:{...(was.put[y]||{}),k401:k.sum,at:today}}});closeStep();if(back)back();toast('Stopped. What\u2019s already in stays.',()=>kpSave(was))};
  const f=(id,t,...el)=>[h('label',{for:id},t),...el];
  const quick=h('div',{class:'kp-q',role:'group','aria-label':'Common percentages'},KPQ.map(v=>h('button',{type:'button','data-v':v,onclick:()=>{pc.value=v;er.textContent='';tell()}},v+'%')));
  const sum=h('div',{class:'kp-sum',role:'status'}),how=h('div',{class:'lm-y',role:'group','aria-label':'How to enter it'}),top=h('div',{class:'kp-top'});
  const draw=()=>{
    how.replaceChildren(...[[true,'Percent of pay'],[false,'Dollar amount']].map(([v,t])=>h('button',{type:'button',class:v===byPc?'on':'','aria-pressed':String(v===byPc),onclick:()=>{byPc=v;er.textContent='';draw();tell()}},t)));
    top.replaceChildren(...(byPc?[...f('kp-gross','Each paycheck, before anything comes out',gr),...f('kp-pc','Goes into your 401(k)',quick,pc),...f('kp-mp','Your company adds (optional)',mp),h('div',{class:'hint'},'As a percentage of your pay. If they match half of the first 6%, that\u2019s 3%.')]
      :[...f('kp-amt','Taken out of each paycheck',am),...f('kp-match','Your company adds each time (optional)',ma)]));
  };
  draw();
  stepSheet({n:'401(k) from my paycheck',t:'For money that goes into your 401(k) before you\u2019re paid. Sown adds it up on each payday.'},
    [h('form',{class:'kp-f',onsubmit:save,oninput:()=>{er.textContent='';tell()}},how,top,sum,...f('kp-often','How often you\u2019re paid',of),...f('kp-date','Your last payday',da),...f('kp-tot','In so far for '+y+' (optional)',tot),all,say,er,h('button',{type:'submit',class:'addbtn'},'Save')),
      p?h('button',{type:'button',class:'txtb gwide',style:'width:100%;margin-top:12px',onclick:stop},'Stop adding it'):null,
      h('div',{class:'hint'},'Your part counts toward your 401(k) limit. What your company adds doesn\u2019t. Neither changes your income, spending or budget, and only you can see it.')].filter(Boolean));
  tell();
}
