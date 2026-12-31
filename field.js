/* Your field: the money steps from a first $1,000 to retirement, drawn as land that turns green as you finish them.
   What is stored: nwPerson().field = {start, done:{step: day}, no:{step: day}, debtFirst, put, pay} (put and pay are for limits.js and paycheck.js, and can be there before the field is started). It sits beside net worth, so in a shared budget it stays in your own
   private one. Progress is never stored: debts come from Payoffs, emergency savings from the goal with "emergency" or "rainy day" in its name.
   With more than one person, each tab has its own field. Yours is private until you share it: sharing puts person.fs = {o, done, cur, pc} in the
   shared budget, which is only steps and percentages, never an amount. Together is the whole household: debts and savings already in the shared budget,
   steps marked in cfg.jointField, and one mark each for the accounts that belong to one person (FEACH). */
const FSTEPS={
  first:{n:'First $1,000 saved',s:'A starter emergency fund',t:'A small cushion, so a flat tire doesn\u2019t end up on a credit card.'},
  match:{n:'Get the full 401(k) company match',s:'All of what your employer adds',t:'If your job adds money to your 401(k) when you do, put in enough to get all of it.'},
  debt:{n:'Clear your debt',s:'Everything but the house',t:'Cards, car loans, student loans and anything else you owe, apart from a mortgage. Each one on Payoffs gets its own row.'},
  full:{n:'Full emergency fund',s:'3 to 6 months of bills',t:'Enough to cover the bills for 3 to 6 months if your income stopped.'},
  roth:{n:'Max your Roth IRA',s:'Fill it for the year',t:'Put in as much as the IRS allows for the year. If you earn a lot you may not be able to put in the full amount, or any. The income rules are on irs.gov.'},
  k401:{n:'Max your 401(k)',s:'Go past the match',t:'Raise what you put in until you reach the yearly limit.'},
  beyond:{n:'Invest beyond that',s:'Other accounts',t:'A regular investing account, or any other place you\u2019re growing money for later.'},
  harvest:{n:'Harvest',s:'Retire on your terms',t:'The end of the path. Mark it done the day you retire.'}
};
const FFUND=100000;   // the starter fund, in cents
const fOrder=F=>F&&F.debtFirst?['first','debt','match','full','roth','k401','beyond','harvest']:['first','match','debt','full','roth','k401','beyond','harvest'];
const fReady=()=>!stillLoading()&&(!nwPrivate()||MINE.ready);
const isHouseLoan=p=>/mortgage|home loan|house/i.test(p.name||'');
const fDebts=P=>Object.values(state.payoffs).filter(p=>p.total>0&&!isHouseLoan(p)&&(solo()||p.who===P.id||p.who==='shared')).sort((a,b)=>(a.created||0)-(b.created||0));
const fFundGoal=P=>Object.values(state.goals).filter(g=>/emergency|rainy/i.test(g.name||'')&&(solo()||g.who===P.id||g.who==='shared')).sort((a,b)=>gSaved(b)-gSaved(a))[0]||null;
/* What the full fund should reach: 3 to 6 months of the fixed costs that were logged last month, or so far this month when there are none before it.
   m is one month, to(n) is n months rounded up to $10. Nothing when too little is logged to go by. */
function fRange(sc){
  const n=new Date();
  for(const back of[1,0]){const d=new Date(n.getFullYear(),n.getMonth()-back,1),M=monthData(ym(d),sc),m=M.tot.fixed;
    if(m*3>FFUND)return{m,sc,list:M.list.filter(e=>grp(e)==='fixed'),when:d.toLocaleDateString('en-US',{month:'long'})+(back?'':' so far'),to:x=>Math.ceil(m*x/1000)*1000}}
  return null;
}
/* the goal's own target when it is a real one, else 3 months from the range, else 3 months of the fixed costs budget.
   guess: none of those, so the $3,000 is only a place to start and never finishes the step. The app used to start goals at that same $3,000,
   so a goal of exactly that doesn't count as picked once 3 months is known to be more. */
function fFull(aim,sc){
  const rg=fRange(sc),bud=budgetOf(GROUPS[0],sc),low=FFUND*3,set=aim>FFUND&&!(aim===low&&rg&&rg.to(3)>low);
  return{rg,set,bud,guess:!set&&!rg&&bud*3<=low,full:set?aim:rg?rg.to(3):Math.max(bud*3,low)};
}
/* the full fund is done only while what is saved reaches the goal. With a range and no amount picked yet, that is the whole 6 months */
const fFullDone=(d,saved)=>!d.guess&&saved>=(d.rg&&!d.set?Math.max(d.rg.to(6),FFUND*3):d.full);
/* ---------- whose field is on screen, and what each person has chosen to show ---------- */
const FEACH=['match','roth','k401'];
const FJOINT={debt:{n:'Clear our debt'},full:{n:'Our emergency fund'},match:{n:'Get the full 401(k) company match'},roth:{n:'Max your Roth IRAs'},k401:{n:'Max your 401(k)s'},harvest:{s:'Retire together'},beyond:{s:'Together or apart'}};
const fView=()=>solo()?'me':scope==='all'?'joint':scope===myPerson().id?'me':'other';
const fHasAccount=p=>p.id===myPerson().id||Object.values(state.cfg.links||{}).includes(p.id);
const fOthers=()=>people().filter(p=>p.id!==myPerson().id&&fHasAccount(p));
/* the Roth IRA and 401(k) steps are done only when the numbers say so (limits.js, paycheck.js), never by a tap. F.no marks one that doesn't apply or was skipped: it isn't green, and the path goes on past it. */
const FCALC=['match','roth','k401'];
/* these and both savings steps ignore any done that was stored: going below the number takes the green away again */
const FNUM=[...FCALC,'first','full'];
const fNo=(F,k)=>!!(F&&F.no&&F.no[k])&&FCALC.includes(k);
/* the match: done when the percentage going in is enough to get all of it. Both numbers come from the paycheck 401(k) when it has them
   (paycheck.js), and otherwise from the two boxes on the step, kept as F.mq = {pc, up}: what goes in, and where the match stops. */
function matchOf(F){
  const p=kpOf(F),by=!!p&&kpPc(p),mt=by?kpParts(p):[],q=(F&&F.mq)||{},ok=v=>Number.isFinite(v)&&v>0&&v<=100?v:0,full=kpFull(mt);
  return{p,mt,pc:by?p.pc:ok(q.pc),up:full||ok(q.up),askPc:!by,askUp:!full};
}
function matchStep(s,F){
  const m=matchOf(F),{pc,up}=m;
  s.done=up>0&&pc>=up;s.pc=s.done?100:up?Math.min(99,fCap(pc/up*100)):0;
  s.ask=!up?'add your match':!pc?'add your percentage':'';   // said on the map while it is the current step
  if(F)s.s=pc&&up?'You put in '+pc+'% of the '+up+'% it takes':pc?'Add how much your company matches':up?'Add the percentage you put in':'Add your percentage and match';
}
/* the boxes for whichever of the two numbers the paycheck 401(k) doesn't have */
function matchForm(d){
  const m=matchOf(d.F),out=[],pct=(id,v)=>{const e=h('input',{class:'money',inputmode:'decimal',placeholder:'0%',id,autocomplete:'off'});if(v)e.value=v+'%';return e};
  if(!m.askPc&&!m.askUp){
    if(m.pc<m.up&&m.mt.length>1)out.push(h('div',{class:'hint mq-why'},'The match you entered goes up to '+m.up+'% of your pay: '+m.mt.map(([a,b],i)=>a+'% of the '+(i?'next ':'first ')+b+'%').join(', then ')+'. If that isn\u2019t right, tap Change.'));
    return out;
  }
  const pc=pct('mq-pc',m.pc),up=pct('mq-up',m.up),er=h('div',{class:'err',role:'alert'});
  const save=e=>{
    e.preventDefault();const n=m.askPc?kpNum(pc.value):m.pc,u=m.askUp?kpNum(up.value):m.up;
    if(!(n>0&&n<=100)){er.textContent='Enter the percentage of your pay you put in, like 6.';pc.focus();return}
    if(!(u>0&&u<=100)){er.textContent='Enter where the match stops, like 6.';up.focus();return}
    if(!fReady()){er.textContent='Still loading your budget. Try again in a moment.';return}
    const F=nwPerson().field||{};saveField({mq:{...(m.askPc?{pc:n}:{}),...(m.askUp?{up:u}:{})},...(F.no&&F.no.match?{no:{...F.no,match:null}}:{})});closeStep();
    toast(n>=u?'You get the whole match':'Saved. Put in '+u+'% to get the whole match.');
  };
  out.push(h('form',{class:'kp-f mq-f',onsubmit:save,oninput:()=>{er.textContent=''}},
    ...(m.askPc?[h('label',{for:'mq-pc'},'How much of your pay you put in'),pc]:[]),
    ...(m.askUp?[h('label',{for:'mq-up'},'Your company matches up to'),up,h('div',{class:'hint'},'If they match 100% of the first 3% of your pay, then 50% of the next 3%, enter 6%.')]:[]),
    er,h('button',{type:'submit',class:'addbtn'},'Save')));
  return out;
}
const fSnap=d=>({o:d.F.debtFirst?1:0,done:d.L.filter(s=>s.done).map(s=>s.k),no:d.L.filter(s=>s.skip).map(s=>s.k),cur:d.cur?d.cur.k:'',pc:!d.cur?100:LMK.includes(d.cur.k)||d.cur.k==='match'?0:Math.floor(d.cur.pc)});   // a percentage of a public limit would give the amount away, and one of the match what they put in
/* read what someone shared, trusting nothing about its shape */
function fRead(x){
  if(!x||typeof x!=='object'||!Array.isArray(x.done))return null;
  return{o:!!x.o,done:x.done.filter(k=>Object.hasOwn(FSTEPS,k)),no:Array.isArray(x.no)?x.no.filter(k=>FCALC.includes(k)&&!x.done.includes(k)):[],cur:Object.hasOwn(FSTEPS,x.cur)?x.cur:'',pc:fCap(Math.floor(+x.pc||0))};
}
const putShare=v=>setCfg({people:people().map(p=>p.id===myPerson().id?{...p,fs:v}:p)});
const sharingField=()=>!!(myPerson()||{}).fs;
function syncShare(){
  if(solo()||!sharingField()||!fReady())return;const d=fieldData();if(!d.F)return;
  const now=fSnap(d);if(JSON.stringify(fRead(now))!==JSON.stringify(fRead(myPerson().fs)))putShare(now);
}
const fFinish=(d,L)=>{const cur=L.find(s=>!s.done&&!s.skip)||null;return{...d,L,cur,i:cur?L.indexOf(cur):L.length,n:L.filter(s=>s.done).length}};
function otherData(){
  const p=person(scope),f=p&&fHasAccount(p)?fRead(p.fs):null;if(!f)return{view:'other',p,shut:true};
  const S={};Object.keys(FSTEPS).forEach(k=>{const done=f.done.includes(k);S[k]={k,...FSTEPS[k],done,skip:f.no.includes(k),pc:done?100:k===f.cur?f.pc:0}});
  return fFinish({view:'other',p,F:{debtFirst:f.o},S,D:[],owed:0,tot:0,g:null,saved:0,full:0},fOrder({debtFirst:f.o}).map(k=>S[k]));
}
function jointData(){
  const J=state.cfg.jointField||{},jd=J.done||{},mine=fReady()&&nwPerson()?fieldData():null,meId=myPerson().id,S={};
  const seen=people().map(p=>({p,me:p.id===meId,f:p.id===meId?(mine&&mine.F?fSnap(mine):null):fHasAccount(p)?fRead(p.fs):null}));
  const all=Object.values(state.goals).filter(g=>/emergency|rainy/i.test(g.name||'')),saved=all.reduce((t,g)=>t+gSaved(g),0),aim=all.reduce((t,g)=>t+(g.target||0),0);
  const ft=fFull(aim,'all'),full=ft.full;
  const D=Object.values(state.payoffs).filter(p=>p.total>0&&!isHouseLoan(p)).sort((a,b)=>(a.created||0)-(b.created||0)).map(p=>{const left=leftOf(p);return{name:p.name,left,total:p.total,who:p.who==='shared'?'Shared':nm(p.who),pc:left<=0?100:Math.min(99,fCap((p.total-left)/p.total*100))}});
  const owed=D.reduce((s,d)=>s+d.left,0),tot=D.reduce((s,d)=>s+d.total,0);
  Object.keys(FSTEPS).forEach(k=>{
    const s=S[k]={k,...FSTEPS[k],...(FJOINT[k]||{}),done:!!jd[k]&&!FNUM.includes(k),pc:0};
    if(FEACH.includes(k)){
      s.parts=seen.map(({p,me,f})=>({p,me,st:f?(f.done.includes(k)?'done':f.no&&f.no.includes(k)?'none':'todo'):me?'new':'private',pc:f?(f.done.includes(k)?100:f.cur===k?f.pc:0):0}));
      s.done=s.parts.some(x=>x.st==='done')&&s.parts.every(x=>x.st==='done'||x.st==='none');s.skip=!s.done&&s.parts.every(x=>x.st!=='todo');   // nobody we can see is still working on it
      s.pc=s.parts.filter(x=>x.st==='done').length/s.parts.length*100;
    }
  });
  S.first.done=saved>=FFUND;S.first.pc=fCap(saved/FFUND*100);
  S.full.done=all.length>0&&fFullDone(ft,saved);S.full.pc=S.full.done?100:S.first.done?Math.min(99,fCap(saved/full*100)):0;
  if(D.length){S.debt.done=owed<=0;S.debt.pc=owed<=0?100:Math.min(99,fCap((tot-owed)/tot*100))}
  return fFinish({view:'joint',F:J,S,D,owed,tot,g:all.length===1?all[0]:all.length?{name:'Emergency savings'}:null,goalReal:all[0]||null,canPick:!all.length||(all.length===1&&all[0].who==='shared'),saved,...ft,mine},fOrder(J).map(k=>S[k]));
}
const viewData=()=>{const v=fView();return v==='joint'?jointData():v==='other'?otherData():{...fieldData(),view:'me'}};
const fPart=x=>x.st==='done'?'Done':x.st==='none'?'Skipped':x.st==='private'?'Private':x.st==='new'?'Not set up':'Not yet';
function markJoint(k,on){
  const was=(state.cfg.jointField||{}).done||{},put=v=>setCfg({jointField:{...(state.cfg.jointField||{}),done:{...was,[k]:v}}});
  put(on?ymd(new Date()):null);closeStep();toast(on?(k==='harvest'?'Happy harvest. You made it.':fName(k)+' is fully grown'):fName(k)+' is back to growing',()=>put(was[k]||null));
}
const fName=k=>(FJOINT[k]&&fView()==='joint'&&FJOINT[k].n)||FSTEPS[k].n;
const fCap=v=>Math.max(0,Math.min(100,v));
function fieldData(){
  const P=nwPerson(),F=P&&P.field&&P.field.start?P.field:null,done=(F&&F.done)||{},debts=P?fDebts(P):[],g=P?fFundGoal(P):null,saved=g?gSaved(g):0;
  const D=debts.map(p=>{const left=leftOf(p);return{name:p.name,left,total:p.total,pc:left<=0?100:Math.min(99,fCap((p.total-left)/p.total*100)),id:p.id}});
  const owed=D.reduce((s,d)=>s+d.left,0),tot=D.reduce((s,d)=>s+d.total,0),ft=fFull(g?g.target||0:0,solo()?'all':myPerson().id),full=ft.full;
  const S={};Object.keys(FSTEPS).forEach(k=>{const y=!!done[k]&&!FNUM.includes(k);S[k]={k,...FSTEPS[k],done:y,pc:y?100:0}});
  if(g){S.first.pc=fCap(saved/FFUND*100);S.first.done=saved>=FFUND}
  if(g&&S.first.done){S.full.done=fFullDone(ft,saved);S.full.pc=S.full.done?100:Math.min(99,fCap(saved/full*100))}
  if(D.length){S.debt.done=owed<=0;S.debt.pc=owed<=0?100:Math.min(99,fCap((tot-owed)/tot*100))}   // Payoffs always has the last word
  LMK.forEach(k=>lmStep(S[k],P||{},F));matchStep(S.match,F);FCALC.forEach(k=>{if(!S[k].done&&fNo(F,k)){S[k].skip=true;S[k].s=k==='match'?'No company match':k==='k401'?'No 401(k)':'Skipped'+(S[k].put?', '+fmtD(S[k].put/100)+' in':'')}});
  const L=fOrder(F).map(k=>S[k]),cur=L.find(s=>!s.done&&!s.skip)||null;
  return{P,F,S,L,cur,i:cur?L.indexOf(cur):L.length,D,owed,tot,g,goalReal:g,canPick:!g||solo()||g.who!=='shared',saved,...ft,n:L.filter(s=>s.done).length};
}
const fRangeSay=rg=>fmtD(rg.to(3)/100)+' to '+fmtD(rg.to(6)/100);
function fStatus(d,s){
  if(s.done)return s.parts?(s.parts.length===2?'Both done':'Everyone\u2019s done'):'Done';
  if(d.view==='other')return Math.floor(s.pc)+'% grown';
  if(s.parts)return s.parts.map(x=>x.p.name+': '+fPart(x).toLowerCase()).join(', ');
  if(s.k==='debt'&&d.D.length)return fmtD(d.owed/100)+' left of '+fmtD(d.tot/100);
  if(s.k==='first'&&d.g)return fmtD(d.saved/100)+' of $1,000';
  if(s.k==='full'&&d.rg&&!d.set)return(d.view==='joint'?'Our':'Your')+' range: '+fRangeSay(d.rg);
  if(s.k==='full'&&d.g&&d.S.first.done)return fmtD(d.saved/100)+(d.guess?' saved so far':' of '+fmtD(d.full/100));
  return s.s;
}
/* the amount a step shows on the full map: what is saved and what it should reach. Nothing on someone else's map, which never has amounts. */
function fMoney(d,s){
  if(d.view==='other')return'';
  if(s.k==='first')return!s.done?fmtD(d.saved/100)+' of $1,000':'$1,000 saved';
  if(s.k!=='full')return'';
  if(s.done)return'Fully funded, '+fmtD(d.saved/100);
  if(d.rg&&!d.set)return(d.saved>0&&d.S.first.done?fmtD(d.saved/100)+' of ':'')+fRangeSay(d.rg);
  if(d.g&&d.S.first.done)return fmtD(d.saved/100)+(d.guess?' saved so far':' of '+fmtD(d.full/100));
  return d.set?'Goal: '+fmtD(d.full/100):d.full>FFUND*3?'About '+fmtD(d.full/100):'';
}
function saveField(f){const P=nwPerson();saveNW({...P,field:{...(P.field||{start:ymd(new Date()),done:{}}),...f}});clearTimeout(saveField.t);saveField.t=setTimeout(syncShare,300)}
function skipStep(k,on){
  const was=(nwPerson().field||{}).no||{},put=v=>saveField({no:{...was,[k]:v}});
  put(on?ymd(new Date()):null);closeStep();toast(on?'Skipped. Your path goes on to the next step.':FSTEPS[k].n+' is back on your path',()=>put(was[k]||null));
}
function markStep(k,on){
  const was=(nwPerson().field||{}).done||{},done={...was};if(on)done[k]=ymd(new Date());else done[k]=null;
  saveField({done});closeStep();
  toast(on?(k==='harvest'?'Happy harvest. You made it.':FSTEPS[k].n+' is fully grown'):FSTEPS[k].n+' is back to growing',()=>saveField({done:{...done,[k]:was[k]||null}}));
}
/* once a step finishes by itself it is written down, so taking money out later never undoes it. Not the ones in FNUM, which always follow their numbers */
function fieldSettle(){
  if(!fReady()||(state.cfg.personal&&state.cfg.sharedTo&&houseList.some(x=>x.id===state.cfg.sharedTo.id)))return;   // the shared budget has the current numbers
  const d=fieldData();if(!d.F)return;
  const add=d.L.filter(s=>s.done&&!FNUM.includes(s.k)&&!(d.F.done||{})[s.k]);
  if(add.length)saveField({done:{...d.F.done,...Object.fromEntries(add.map(s=>[s.k,ymd(new Date())]))}});
  syncShare();
}

/* ---------- drawing. Only numbers go into these strings; anything a person typed is added as text. ---------- */
const fSeason=m=>m<2||m===11?'winter':m<5?'spring':m<8?'summer':'fall';
const FC={
  spring:{sky:'#cfe7ee',hill:'#8fcf9b',soil:['#b5865f','#a37550'],plot:['#a37a52','#93694a'],crop:['#3a9e62','#2f8a54','#8fd6a0'],sun:'#f6c566'},
  summer:{sky:'#a9dcf2',hill:'#5fae78',soil:['#c39670','#b1845e'],plot:['#a37a52','#93694a'],crop:['#1f7a55','#176646','#4faa73'],sun:'#ffd34d'},
  fall:{sky:'#f3dcc0',hill:'#c98a45',soil:['#a87650','#966642'],plot:['#94683f','#835a36'],crop:['#6f8a3c','#5f7831','#d9a441'],sun:'#f0a04b'},
  winter:{sky:'#c9d6e6',hill:'#e8eff5',soil:['#dfe7ee','#cbd6e0'],plot:['#b79c84','#a68a71'],crop:['#3f7d68','#346a58','#dcebe8'],sun:'#f7ecd0'}
};
const fLeaf='<path d="M10 13C10 7 6 4 2 4C2 9 5 12 10 13ZM10 13C10 7 14 4 18 4C18 9 15 12 10 13Z" fill="';
const fDefs=(id,c)=>'<defs><pattern id="'+id+'s" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(66)"><rect width="16" height="16" fill="'+c.soil[0]+'"/><rect width="16" height="6" fill="'+c.soil[1]+'"/></pattern>'
  +'<pattern id="'+id+'c" width="20" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><rect width="20" height="18" fill="'+c.crop[0]+'"/><rect y="13" width="20" height="5" fill="'+c.crop[1]+'"/>'+fLeaf+c.crop[2]+'"/></pattern>'
  +'<pattern id="'+id+'w" width="12" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(8)"><rect width="12" height="20" fill="#efbf57"/><path d="M6 20V5" stroke="#cf9731" stroke-width="2"/><ellipse cx="6" cy="6" rx="2.6" ry="5" fill="#fbdc8e"/></pattern></defs>';
const fBarn=(x,y,k,season)=>'<g transform="translate('+x+' '+y+') scale('+k+')"><path d="M-37 0V-38L0-66L37-38V0Z" fill="#b8402f"/><path d="M-45-34L0-70L45-34" fill="none" stroke="#fff" stroke-width="'+(season==='winter'?11:7)+'" stroke-linecap="round" stroke-linejoin="round"/><rect x="-10" y="-28" width="20" height="28" fill="'+(season==='winter'?'#ffd34d':'#fff')+'"/></g>';
/* 0 seed, 1 sprout, 2 grown */
function fPlant(season,x,y,stage){
  const g='<g transform="translate('+x+' '+y+')">';
  if(!stage)return g+'<ellipse rx="12" ry="5" cy="4" fill="#7a5438"/><ellipse rx="4" ry="6" cy="-1" fill="#f6c566"/></g>';
  if(stage===1)return g+'<path d="M0 4V-10" stroke="#2f8f5b" stroke-width="4" stroke-linecap="round"/><path d="M0-8C0-17-6-21-14-21C-14-12-9-8 0-8ZM0-8C0-17 6-21 14-21C14-12 9-8 0-8Z" fill="#7ed08a"/></g>';
  if(season==='winter')return g+'<path d="M0 6V-4" stroke="#6b4a30" stroke-width="5"/><path d="M-16-3L0-24L16-3ZM-13-16L0-36L13-16Z" fill="#1f6b4c"/><path d="M-7-26L0-37L7-26L2-28L-2-25ZM-13-7L-8-14L-3-8ZM5-9L9-13L13-7Z" fill="#fff"/></g>';
  const leaf={spring:'#6cc27c',summer:'#1f7a55',fall:'#d9782d'}[season],dot=season==='spring'?'#ffd3e0':'#f6c566';
  return g+'<path d="M0 6V-10" stroke="#6b4a30" stroke-width="5" stroke-linecap="round"/><circle cy="-21" r="16" fill="'+leaf+'"/><circle cx="-6" cy="-25" r="3.6" fill="'+dot+'"/><circle cx="6" cy="-19" r="3.6" fill="'+dot+'"/><circle cx="2" cy="-30" r="3.6" fill="'+dot+'"/></g>';
}
const fStage=(pc,i)=>pc>=(i+1)*20?2:pc>i*20?1:0;
function fWeather(season){
  if(season==='spring')return'<g fill="#fff"><ellipse cx="96" cy="50" rx="46" ry="17"/><circle cx="82" cy="38" r="18"/><circle cx="110" cy="36" r="22"/></g><g stroke="#5b9fc0" stroke-width="3" stroke-linecap="round">'+[0,1,2,3,4].map(i=>'<path d="M'+(62+i*17)+' '+(78+i%2*12)+'l-4 12"/>').join('')+'</g>';
  if(season==='fall')return[[30,40],[92,22],[140,66],[178,30],[250,24],[60,96],[118,120],[296,108],[352,140],[20,180],[330,190]].map(([x,y],i)=>'<path transform="translate('+x+' '+y+') rotate('+(i*47%180)+')" d="M-7 0C-3-6 4-6 8 0C4 6-3 6-7 0Z" fill="'+['#d9782d','#c2542b','#b8791f'][i%3]+'"/>').join('');
  if(season==='winter'){let o='';for(let i=0;i<46;i++)o+='<circle cx="'+(i*83%380+5)+'" cy="'+(i*131%230+8)+'" r="'+(2.5+i%3*.6)+'"/>';return'<g fill="#fff">'+o+'</g>'}
  return'';
}
const fSvg=(vh,inner)=>{const t=document.createElement('template');t.innerHTML='<svg class="fd-svg" viewBox="0 0 390 '+vh+'" aria-hidden="true">'+inner+'</svg>';return t.content.firstChild};
const fPos=(x,y,w,vh)=>'left:'+(x/3.9).toFixed(2)+'%;top:'+(y/vh*100).toFixed(2)+'%;width:'+(w/3.9).toFixed(2)+'%';

/* the close-up: the step you're on, one row for each debt or fund */
const fRows=d=>!d.cur?[]:d.view==='other'?[{n:'Progress',s:Math.floor(d.cur.pc)+'% grown',pc:d.cur.pc}]
  :d.cur.parts?d.cur.parts.slice(0,4).map(x=>({n:x.p.name,s:fPart(x),pc:x.pc})):d.cur.k==='debt'&&d.D.length?(d.D.length<=4?d.D:[...d.D].sort((a,b)=>(a.left<=0)-(b.left<=0)).slice(0,4)).map(x=>({n:x.name,s:x.left<=0?'Paid off':x.who?x.who+', '+fmtD(x.left/100):fmtD(x.left/100)+' left',pc:x.pc}))
  :[{n:d.cur.k==='first'||d.cur.k==='full'?(d.g?d.g.name:'Emergency fund'):d.cur.k==='match'?'Company match':d.cur.n,s:Math.floor(d.cur.pc)+'% grown',pc:d.cur.pc}];
function fieldScene(d,season){
  const c=FC[season],H=560,rows=fRows(d),next=d.L[d.i+1],prev=d.i>0,gap=rows.length>3?56:70,y0=rows.length>3?318:rows.length===3?322:rows.length===2?346:384;
  const ys=rows.map((_,i)=>y0+i*gap),harvest=!d.cur||d.cur.k==='harvest';
  const svg=fSvg(H,fDefs('fc',c)+'<rect width="390" height="220" fill="'+c.sky+'"/><circle cx="326" cy="54" r="29" fill="'+c.sun+'"/><path d="M0 132C70 92 140 98 210 126C280 100 340 98 390 120V230H0Z" fill="'+c.hill+'"/>'+fBarn(230,150,1,season)
    +'<path d="M0 160C100 140 260 146 390 156V300H0Z" fill="url(#fc'+(harvest||(next&&next.k==='harvest')?'w':next&&next.done?'c':'s')+')"/><path d="M0 270C120 248 270 284 390 262V540H0Z" fill="'+(harvest?'url(#fcw)':c.plot[0])+'"/>'
    +(harvest?'':'<g stroke="'+c.plot[1]+'" stroke-width="15" stroke-linecap="round">'+ys.map(y=>'<path d="M176 '+(y+12)+'H374"/>').join('')+'</g>')
    +'<path d="M0 514C120 532 270 498 390 516V'+H+'H0Z" fill="'+(prev?'url(#fcc)':c.hill)+'"/>'
    +'<path d="M34 600V400C34 300 34 290 90 236C140 196 214 196 230 152" fill="none" stroke="#e6d3b3" stroke-width="16" stroke-linecap="round" stroke-dasharray="1 24"/><path d="M34 600V470" fill="none" stroke="#fff6df" stroke-width="22" stroke-linecap="round"/>'
    +(harvest?'':rows.map((r,j)=>[0,1,2,3,4].map(i=>fPlant(season,190+i*42,ys[j]+6,fStage(r.pc,i))).join('')).join(''))+fWeather(season)
    +'<circle cx="34" cy="470" r="15" fill="#f6c566" stroke="#fff" stroke-width="4"/>');
  return h('div',{class:'fd-scene',style:'aspect-ratio:390/'+H},svg,
    next?h('div',{class:'fd-tag',style:'left:30%;top:'+(192/H*100)+'%'},'Next: '+next.n.charAt(0).toLowerCase()+next.n.slice(1)):null,
    harvest?h('button',{type:'button',class:'fd-lab',style:fPos(70,370,250,H),onclick:()=>openStep('harvest')},h('b',{},d.cur?'Harvest':'You made it'),h('small',{},d.cur?'Retire on your terms':'Every field is grown')):null,
    ...(harvest?[]:rows.map((r,i)=>h('button',{type:'button',class:'fd-lab row',style:fPos(62,ys[i]-26,108,H),onclick:()=>openStep(d.cur.k)},h('b',{},r.n),h('small',{class:r.pc>=100?'fd-ok':''},r.s)))));
}
/* the whole path on one screen, bottom to top */
function fieldMap(d,season){
  const c=FC[season],H=764,ys=[704,620,536,452,368,284,200,100],xs=[52,338,52,338,52,338,52,195];
  let g=fDefs('fm',c)+'<rect width="390" height="120" fill="'+c.sky+'"/><circle cx="318" cy="38" r="24" fill="'+c.sun+'"/><path d="M0 76C80 44 150 52 210 72C280 48 340 50 390 66V150H0Z" fill="'+c.hill+'"/><path d="M0 92C110 74 260 80 390 90V170H0Z" fill="url(#fmw)"/>';
  for(let n=6;n>=0;n--){const y=ys[n]-42,b=n%2?-8:8,s=d.L[n];
    g+='<path d="M0 '+(y-b)+'C120 '+(y+b)+' 270 '+(y-b-4)+' 390 '+(y+b)+'V'+(n?y+100:H)+'H0Z" fill="'+(s.done?'url(#fmc)':s===d.cur?c.plot[0]:'url(#fms)')+'"/>'}
  const pt=n=>n===7?'195 92':xs[n]+' '+ys[n],seg=n=>n===7?'M52 200C52 150 195 158 195 92':'M'+pt(n-1)+'C'+xs[n-1]+' '+(ys[n-1]-42)+' '+xs[n]+' '+(ys[n]+42)+' '+pt(n);
  for(let n=7;n>=1;n--)if(n>d.i)g+='<path d="'+seg(n)+'" fill="none" stroke="#e6d3b3" stroke-width="13" stroke-linecap="round"/>';
  g+='<path d="M52 790V704" stroke="#fff6df" stroke-width="16"/>';
  for(let n=1;n<=Math.min(7,d.i);n++)g+='<path d="'+seg(n)+'" fill="none" stroke="#fff6df" stroke-width="16" stroke-linecap="round"/>';
  g+=fBarn(195,92,.72,season);
  d.L.slice(0,7).forEach((s,n)=>{const x=xs[n],y=ys[n];
    if(s.parts&&s.parts.length<4){const N=s.parts.length,w=N===2?28:24;s.parts.forEach((p,j)=>{const a=x+(j-(N-1)/2)*w;
      g+=p.st==='done'?'<circle cx="'+a+'" cy="'+y+'" r="15" fill="#0f5f4a" stroke="#fff" stroke-width="3"/><path d="M'+(a-6)+' '+y+'L'+(a-1.5)+' '+(y+4.5)+'L'+(a+7)+' '+(y-4.5)+'" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'
        :'<circle cx="'+a+'" cy="'+y+'" r="15" fill="'+(p.st==='private'?'#7d8793':'#8a5f40')+'" stroke="'+(s===d.cur?'#f6c566':'#fff')+'" stroke-width="3"/>'+(p.st==='private'?'<path d="M'+(a-5)+' '+y+'H'+(a+5)+'" stroke="#fff" stroke-width="3" stroke-linecap="round"/>':'<ellipse cx="'+a+'" cy="'+y+'" rx="4.2" ry="6.3" fill="#f6c566"/>')})}
    else if(s.skip)g+='<circle cx="'+x+'" cy="'+y+'" r="18" fill="#7d8793" stroke="#fff" stroke-width="3.5"/><path d="M'+(x-6)+' '+y+'H'+(x+6)+'" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>';
    else if(s.done)g+='<circle cx="'+x+'" cy="'+y+'" r="20" fill="#0f5f4a" stroke="#fff" stroke-width="3.5"/><path d="M'+(x-8)+' '+y+'L'+(x-2)+' '+(y+6)+'L'+(x+9)+' '+(y-6)+'" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
    else if(s===d.cur)g+='<circle cx="'+x+'" cy="'+y+'" r="30" fill="#f6c566" opacity=".5"/><circle cx="'+x+'" cy="'+y+'" r="23" fill="#fff" stroke="#f6c566" stroke-width="4"/><path transform="translate('+x+' '+(y+3)+')" d="M0 11V-3M0-3C0-11-5-15-13-15C-13-7-8-3 0-3ZM0-3C0-11 5-15 13-15C13-7 8-3 0-3Z" fill="#0f5f4a" stroke="#0f5f4a" stroke-width="2.5" stroke-linejoin="round"/>';
    else g+='<circle cx="'+x+'" cy="'+y+'" r="18" fill="#8a5f40" stroke="#fff" stroke-width="3.5"/><ellipse cx="'+x+'" cy="'+y+'" rx="5" ry="7.5" fill="#f6c566"/>'});
  return h('div',{class:'fd-scene map',style:'aspect-ratio:390/'+H},fSvg(H,g),
    ...d.L.map((s,n)=>{const cur=s===d.cur,two=s.parts&&s.parts.length<4,w=n===7?146:two?200:216,x=n===7?238:xs[n]===52?(two?104:90):84;
      const money=fMoney(d,s);
      return h('button',{type:'button',class:'fd-lab'+(cur?' cur':''),style:fPos(x,ys[n]-(n===7?14:25),w,H),onclick:()=>openStep(s.k)},h('b',{},s.n),h('small',{class:s.done?'fd-ok':''},s.done?(s.parts?fStatus(d,s):money||'Done'):cur?(d.view==='other'?d.p.name+' is here':'You are here'+(s.ask&&d.view==='me'?', '+s.ask:''))+(s.pc>0&&!s.parts&&!(s.k==='full'&&d.rg&&!d.set&&d.saved>=d.full)?', '+Math.floor(s.pc)+'%':''):s.parts?(s.parts.some(p=>p.st==='private')&&s.parts.some(p=>p.st==='done')?'One each, one private':'One each'):money||s.s),cur&&money?h('small',{},money):null)}));
}

/* what the full fund is worked out from: the month, its total and every fixed cost in it, the same name added together */
function fundBase(d){
  const rg=d.rg,ours=d.view==='joint',by={};
  if(!rg)return d.set?null:h('div',{class:'hint'},d.bud*3>FFUND*3?'There aren\u2019t enough fixed costs logged to go by yet, so this is 3 months of '+(ours?'our':'your')+' fixed costs budget, '+fmtD(d.bud/100)+' a month.':'There aren\u2019t enough fixed costs logged to go by yet, so this is a starting point. Log them and it becomes 3 to 6 months of what they come to.');
  rg.list.forEach(e=>{const n=(e.name||'').trim()||'No name',x=by['n:'+n.toLowerCase()]||(by['n:'+n.toLowerCase()]={n,c:0,t:0});x.c+=amt(e,rg.sc);x.t++});
  const L=Object.values(by).filter(x=>x.c).sort((a,b)=>b.c-a.c);
  return h('div',{class:'ef-r'},h('small',{},ours?'Our range':'Your range'),h('b',{},fRangeSay(rg)),h('small',{},'From the '+fmtD(rg.m/100)+' in fixed costs '+(ours?'we':'you')+' logged in '+rg.when+'.'),
    h('details',{class:'ef-l'},h('summary',{},'See what\u2019s in the '+fmtD(rg.m/100)),
      ...L.map(x=>h('div',{class:'rp-item'},h('span',{},x.n+(x.t>1?' \u00b7 '+x.t+' times':'')),h('span',{},fmt(x.c)))),
      h('div',{class:'rp-item ef-t'},h('span',{},'One month'),h('span',{},fmt(rg.m))),
      h('div',{class:'hint'},'Basics like groceries and gas count as fixed costs. To change something here, edit it in '+rg.when.replace(' so far','')+' on the Calendar tab.')));
}
const fundHint=(k,d)=>h('div',{class:'hint'},'This turns green when what\u2019s saved reaches '+(k==='first'?'$1,000.':d.guess?'a goal you pick. Set one on the Goals tab, or log your fixed costs to see 3 to 6 months.':d.rg&&!d.set?'the goal you pick. Until you pick one, that\u2019s 6 months.':'the goal.')+' If it drops below, it goes back to not done.');
/* the full fund, opened: the range from what was logged, and 3, 4, 5 or 6 months to choose from. A tap is the whole choice: it is saved right away,
   so what is lit up is always the goal the step goes by */
function fundPick(d){
  const rg=d.rg,out=[fundBase(d)];
  if(!d.canPick)return out;
  const now=d.set?d.full:0;
  return[...out,h('div',{class:'ef-h'},now?(d.view==='joint'?'Our goal':'Your goal'):'Pick '+(d.view==='joint'?'our':'your')+' goal'),h('div',{class:'ef-row',role:'group','aria-label':'How many months to save'},[3,4,5,6].map(x=>{const on=rg.to(x)===now;
    return h('button',{type:'button',class:on?'on':'','aria-pressed':String(on),'data-m':x,onclick:()=>{if(!on)fundGoalTo(d,rg.to(x),x)}},h('b',{},fmtD(rg.to(x)/100)),h('small',{},x+' months'))}))];
}
const fundNew=(d,target,saved)=>({id:'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:'Emergency fund',target,saved,date:'',who:d.view==='joint'?'shared':myPerson().id,created:Date.now()});
const fundPut=x=>{state.goals[x.id]=x;persistGoal(x)};
/* the window stays open with the new goal in it, and an amount that was typed but not saved yet stays in its box */
function fundGoalTo(d,target,n){
  if(!fReady()){toast('Still loading your budget. Try again in a moment.');return}
  const old=d.goalReal&&state.goals[d.goalReal.id],g=old?{...old,target}:fundNew(d,target,0),am=$('fund-amt'),typed=am&&am.value!==am.defaultValue?am.value:null,top=fdOv?fdOv.firstChild.scrollTop:0;
  fundPut(g);render();openStep('full');
  if(typed!==null&&$('fund-amt'))$('fund-amt').value=typed;
  fdOv.firstChild.scrollTop=top;const b=fdOv.querySelector('[data-m="'+n+'"]');if(b)b.focus({preventScroll:true});
  toast(g.name+' goal is now '+fmtD(target/100),()=>{
    const open=!!fdOv&&!!$('fund-amt'),x=state.goals[g.id];
    if(!old){delete state.goals[g.id];removeGoal(g.id)}else if(x)fundPut({...x,target:old.target});
    render();if(open)openStep('full');
  });
}
/* the first $1,000 and the full fund, opened: how close it is, and a box to update it. The amount is the emergency goal's own total, so the Goals tab always agrees.
   what the money is heading for: $1,000, the goal's amount, or with only a range 3 months and then 6 */
const fundAim=(k,d,saved)=>k==='first'?FFUND:d.rg&&!d.set&&saved>=d.rg.to(3)?Math.max(d.rg.to(6),FFUND*3):d.full;
function fundTrack(k,d,s){
  if(k==='first'&&s.done)return[h('div',{class:'lm-c'},h('div',{class:'fd-chk'},h('span',{'aria-hidden':'true'},'\u2713'),'Checked off'),h('small',{},d.view==='joint'?'We\u2019ve saved':'You\u2019ve saved'),h('b',{},'$1,000'),
    h('div',{class:'bar'},h('i',{style:'width:100%;background:var(--ok)'}))),h('div',{class:'hint'},'The rest of '+(d.view==='joint'?'our':'your')+' emergency savings is on the Full emergency fund step.')];   // the whole amount belongs to that step
  const ours=d.view==='joint',sv=d.saved,aim=fundAim(k,d,sv),left=aim-sv,rg=k==='full'&&d.rg,mo=rg?Math.floor(sv/rg.m*10)/10:0;
  const at=rg&&[3,4,5,6].find(x=>rg.to(x)===aim),goal='The goal is '+fmtD(aim/100)+(at?' for '+at+' months':'')+'.',
    togo=rg&&!d.set?' to go to '+(aim===rg.to(3)?3:6)+' months, '+fmtD(aim/100)+'.'+(d.canPick?' Pick your goal below.':''):' to go. '+goal;   // no goal picked yet, so don't say there is one
  const out=[h('div',{class:'lm-c'},s.done?h('div',{class:'fd-chk'},h('span',{'aria-hidden':'true'},'\u2713'),'Checked off'):null,h('small',{},ours?'We\u2019ve saved':'You\u2019ve saved'),h('b',{},fmt(sv)),
    h('div',{class:'bar'},h('i',{style:'width:'+fCap(sv/aim*100)+'%;background:var(--ok)'})),
    h('small',{},k==='full'&&d.guess&&left<=0?'A good start. Pick your goal next.':left<=0?(k==='full'?'Fully funded. '+goal:'You reached $1,000'):fmt(left)+togo),
    mo>=.1?h('small',{style:'display:block'},'Covers about '+mo+(mo===1?' month':' months')+' at '+fmtD(rg.m/100)+' a month'):null)];
  if(!d.canPick){out.push(h('div',{class:'hint'},ours?'This comes from the emergency goals on the Goals tab.':'This is a shared goal, so change it on the Together tab.'));return out}
  const am=h('input',{class:'money',inputmode:'decimal',placeholder:'$0.00',id:'fund-amt',autocomplete:'off'}),er=h('div',{class:'err',role:'alert'}),say=h('div',{class:'hint'});
  /* a new goal is for the most months the amount already covers */
  const target=c=>k==='first'||d.guess?FFUND:rg?rg.to([6,5,4].find(x=>c>=rg.to(x))||3):d.full;
  const tell=()=>{const c=parseMoney(am.value);say.textContent=d.goalReal?'This updates '+d.goalReal.name+' on the Goals tab too.':'This starts an Emergency fund goal of '+fmtD(target(c>0?c:0)/100)+' on the Goals tab.'+(solo()?'':' Everyone in this budget can see goals.')};
  if(sv)am.value=(sv/100).toFixed(2);am.oninput=()=>{er.textContent='';tell()};tell();
  const save=e=>{
    e.preventDefault();const c=parseMoney(am.value);
    if(isNaN(c)||c<0){er.textContent=am.value.trim()?UNCLEAR:'Enter how much is saved so far.';am.focus();return}
    if(!fReady()){er.textContent='Still loading your budget. Try again in a moment.';return}
    fundSave(k,d,c,target(c));
  };
  out.push(h('form',{class:'lm-f',onsubmit:save},h('label',{for:'fund-amt'},'Saved so far'),h('div',{},am,h('button',{type:'submit',class:'addbtn'},'Save')),er),say);
  return out;
}
function fundSave(k,d,c,target){
  const old=d.goalReal&&state.goals[d.goalReal.id];
  const g=old?{...old,saved:c-goalLinked(old)}:fundNew(d,target,c),left=(old?fundAim(k,d,c):target)-c;
  fundPut(g);closeStep();render();
  toast(k==='full'&&d.guess?'Saved':left>0?'Saved. '+fmt(left)+' to go.':k==='first'?'You reached $1,000':'Your emergency fund is fully funded',()=>{
    if(!old){delete state.goals[g.id];removeGoal(g.id)}else if(state.goals[g.id])fundPut({...state.goals[g.id],saved:old.saved||0});
    render();
  });
}
function startFund(cents){go('goals');openAdd('goals');$('g-name').value='Emergency fund';$('g-target').value=(cents/100).toFixed(2)}

/* ---------- a step, opened ---------- */
let fdOv=null,fMap=false,fPick=null;
function closeStep(){if(fdOv){fdOv.remove();fdOv=null}removeEventListener('keydown',fdKey)}
function fdKey(e){if(e.key==='Escape')closeStep()}
function openStep(k){
  closeStep();blurNow();const d=viewData();if(d.shut)return;if(d.view!=='me'){openOther(d,k);return}
  const s=d.S[k],kids=[],wide='width:100%;margin-top:12px',go2=p=>()=>{closeStep();go(p)};
  const lim=LMK.includes(k);if(lim)kids.push(...lmSheet(k,d));
  const track=k==='full'||k==='first'?fundTrack(k,d,s):null;if(track)kids.push(...track);
  if(k==='match'){
    if(s.done)kids.push(h('div',{class:'fd-chk',style:'margin-top:14px'},h('span',{'aria-hidden':'true'},'\u2713'),'You get the whole match'));
    if(kpOf(d.F))kids.push(kpRow(()=>openStep('match'),true));
    if(!s.skip)kids.push(...matchForm(d));
    if(!kpOf(d.F)&&!s.skip)kids.push(h('button',{type:'button',class:'txtb gwide',style:wide,onclick:()=>openKp(()=>openStep('match'),true)},'Add up my 401(k) from each paycheck'));
  }
  if(!lim&&!track&&!s.done&&s.pc>0)kids.push(h('div',{class:'bar',style:'margin:12px 0 6px'},h('i',{style:'width:'+s.pc+'%;background:var(--ok)'})));
  if((s.done&&!track&&k!=='match')||(!s.done&&!lim&&!track&&s.pc>0&&!(k==='full'&&d.rg&&!d.set))||(k==='debt'&&d.D.length))kids.push(h('div',{class:'sub'},s.done?'Done':fStatus(d,s)));
  if(k==='debt'&&d.D.length)kids.push(h('div',{class:'card',style:'margin:12px 0 0'},d.D.map(x=>h('div',{class:'rp-item'},h('span',{},x.name),h('b',{class:x.left<=0?'ok':''},x.left<=0?'Paid off':fmt(x.left)+' left')))));
  if(k==='debt')kids.push(h('button',{type:'button',class:'addbtn',style:wide,onclick:go2('payoffs')},d.D.length?'Log a payment':'Add what I owe'));
  const pick=k==='full'&&d.rg;if(pick)kids.push(...fundPick(d));else if(k==='full'){const base=fundBase(d);if(base)kids.push(base)}
  if((k==='first'||k==='full')&&!s.done&&!(track&&!d.g)&&!(pick&&d.canPick&&!d.set))kids.push(h('button',{type:'button',class:track&&d.canPick?'txtb gwide':'addbtn',style:wide,onclick:()=>{closeStep();if(d.g)go('goals');else startFund(k==='first'?FFUND:d.full)}},d.g?'Add to '+d.g.name:'Start an emergency fund goal'));
  const calc=FCALC.includes(k),auto=FNUM.includes(k)||(k==='debt'&&d.D.length>0);   // the numbers decide these
  if((k==='first'||k==='full')&&!s.done)kids.push(fundHint(k,d));
  if(calc&&!s.done){
    kids.push(h('div',{class:'hint'},s.skip?'This is skipped, so your path goes past it.':k==='match'?'This turns green when the percentage you put in is enough to get all of your company\u2019s match. Your HR team or 401(k) plan can tell you how the match works.':'This turns green when what you\u2019ve put in reaches the limit for the year. It starts over each January.'+(k==='roth'?' If you earn too much to put in the full amount, or don\u2019t want one, skip it. What you\u2019ve entered stays.':'')));
    kids.push(h('button',{type:'button',class:'txtb gwide',style:wide,onclick:()=>skipStep(k,!s.skip)},k==='match'?(s.skip?'My job does offer a match':'My job doesn\u2019t offer a match'):k==='roth'?(s.skip?'Put it back on my path':'Skip this step'):s.skip?'I do have a 401(k)':'I don\u2019t have a 401(k)'));
  }
  if(!s.done&&!auto)kids.push(h('button',{type:'button',class:k==='debt'||k==='first'||k==='full'||lim?'txtb gwide':'addbtn',style:wide,onclick:()=>markStep(k,true)},k==='debt'?'I don\u2019t owe anything':k==='harvest'?'I\u2019ve retired':'I\u2019ve done this'));
  if(s.done&&!auto)kids.push(h('button',{type:'button',class:'txtb gwide',style:wide,onclick:()=>markStep(k,false)},'Mark as not done'));
  if((k==='match'||k==='debt')&&!(d.S.match.done&&d.S.debt.done)){const f=!!d.F.debtFirst;kids.push(h('button',{type:'button',class:'link st-all',style:'min-height:44px',onclick:()=>{saveField({debtFirst:!f});closeStep();toast(f?'The company match now comes before debt':'Debt now comes before the company match')}},f?'Put the company match before debt':'Put debt before the company match'))}
  stepSheet(s,kids);
}
function stepSheet(s,kids){
  fdOv=h('div',{class:'ov',style:'z-index:30',role:'dialog','aria-label':s.n,onclick:e=>{if(e.target===fdOv)closeStep()}},
    h('div',{class:'sheet'},h('div',{class:'sh'},h('h2',{},s.n),h('button',{type:'button',class:'ib','aria-label':'Close',onclick:closeStep},'\u2715')),h('p',{class:'gd-t'},s.t),...kids));
  document.body.append(fdOv);addEventListener('keydown',fdKey);
}
/* a step on the Together tab, or on someone else's, which can only be looked at */
function openOther(d,k){
  const s=d.S[k],wide='width:100%;margin-top:12px',kids=[],go2=p=>()=>{closeStep();go(p)};
  const track=d.view==='joint'&&(k==='full'||k==='first')?fundTrack(k,d,s):null;if(track)kids.push(...track);
  if(!s.done&&!track&&!s.parts&&s.pc>0)kids.push(h('div',{class:'bar',style:'margin:12px 0 6px'},h('i',{style:'width:'+s.pc+'%;background:var(--ok)'})));
  if(d.view==='other'){kids.push(h('div',{class:'sub'},s.done?'Done':s===d.cur?fStatus(d,s):'Not yet'),h('div',{class:'hint'},'Only '+d.p.name+' can change this.'));stepSheet(s,kids);return}
  if(s.parts){
    kids.push(h('div',{class:'card',style:'margin:12px 0 0'},s.parts.map(x=>h('div',{class:'rp-item'},h('span',{},x.p.name),h('b',{class:x.st==='done'?'ok':''},fPart(x))))),h('div',{class:'hint'},'This account belongs to one person, so each of you grows your own.'+(LMK.includes(k)?' The '+lmFor(lmYear()).y+' limit is '+fmtD(lmOf(k,lmYear(),0).cents/100)+' each, and more from age 50.':'')));
    const m=s.parts.find(x=>x.me);
    if(m&&FCALC.includes(k)&&m.st!=='new')kids.push(h('button',{type:'button',class:'addbtn',style:wide,onclick:()=>{closeStep();scope=m.p.id;scopeTouched=true;render();openStep(k)}},'Open mine'));
    else if(m&&m.st==='todo')kids.push(h('button',{type:'button',class:'addbtn',style:wide,onclick:()=>markStep(k,true)},'I\u2019ve done mine'));
    if(m&&m.st==='new')kids.push(h('button',{type:'button',class:'addbtn',style:wide,onclick:()=>{closeStep();scope=m.p.id;scopeTouched=true;render()}},'Set up my field'));
    stepSheet(s,kids);return;
  }
  if((s.done&&!track)||(!track&&s.pc>0&&!(k==='full'&&d.rg&&!d.set))||(k==='debt'&&d.D.length))kids.push(h('div',{class:'sub'},fStatus(d,s)));
  if(k==='debt'){
    if(d.D.length)kids.push(h('div',{class:'card',style:'margin:12px 0 0'},d.D.map(x=>h('div',{class:'rp-item'},h('span',{},x.name+' \u00b7 '+x.who),h('b',{class:x.left<=0?'ok':''},x.left<=0?'Paid off':fmt(x.left)+' left')))));
    kids.push(h('button',{type:'button',class:'addbtn',style:wide,onclick:go2('payoffs')},d.D.length?'Log a payment':'Add what we owe'));
  }
  const fund=k==='first'||k==='full',auto=fund||(k==='debt'&&d.D.length>0);
  const pick=k==='full'&&d.rg;if(pick)kids.push(...fundPick(d));else if(k==='full'){const base=fundBase(d);if(base)kids.push(base)}
  if(fund&&!s.done&&!(track&&!d.g)&&!(pick&&d.canPick&&!d.set))kids.push(h('button',{type:'button',class:track&&d.canPick?'txtb gwide':'addbtn',style:wide,onclick:()=>{closeStep();if(d.goalReal)go('goals');else startFund(k==='first'?FFUND:d.full)}},d.goalReal?'Add to our savings':'Start an emergency fund goal'));
  if((k==='first'||k==='full')&&!s.done)kids.push(fundHint(k,d));
  if(!s.done&&!auto)kids.push(h('button',{type:'button',class:fund||k==='debt'?'txtb gwide':'addbtn',style:wide,onclick:()=>markJoint(k,true)},k==='debt'?'We don\u2019t owe anything':k==='harvest'?'We\u2019ve retired':'We\u2019ve done this'));
  if(s.done&&!auto)kids.push(h('button',{type:'button',class:'txtb gwide',style:wide,onclick:()=>markJoint(k,false)},'Mark as not done'));
  if(k==='debt'&&!s.done){const f=!!d.F.debtFirst;kids.push(h('button',{type:'button',class:'link st-all',style:'min-height:44px',onclick:()=>{closeStep();setCfg({jointField:{...(state.cfg.jointField||{}),debtFirst:!f}})}},f?'Put the company match before debt':'Put debt before the company match'))}
  stepSheet(s,kids);
}

/* ---------- day one: what have you already done? ---------- */
function fieldStart(box,d){
  if(!fPick)fPick=Object.fromEntries(Object.keys(FSTEPS).map(k=>[k,d.S[k].done]));
  const all=d.L.slice(0,7),L=all.filter(s=>!FNUM.includes(s.k)),owes=d.owed>0;if(owes)fPick.debt=false;
  const next=all.find(s=>FNUM.includes(s.k)?!s.done&&!s.skip:!fPick[s.k]);
  box.replaceChildren(h('h2',{class:'fd-h'},'What have you already grown?'),h('p',{class:'fd-p'},'Tap everything you\u2019ve done. You\u2019ll start from there, not from zero.'),
    ...L.map(s=>{const on=!!fPick[s.k],lock=s.k==='debt'&&owes;
      const b=h('button',{type:'button',class:'fd-pick'+(on?' on':''),'aria-pressed':String(on),'data-k':s.k,onclick:()=>{fPick[s.k]=!on;fieldStart(box,d);const n=box.querySelector('[data-k='+s.k+']');if(n)n.focus({preventScroll:true})}},
        h('span',{class:'fd-dot','aria-hidden':'true'},on?'\u2713':''),h('span',{},h('b',{},s.n),h('small',{},lock?fmtD(d.owed/100)+' left on Payoffs':s.s)));
      b.disabled=lock;return b}),
    h('div',{class:'hint'},'The savings, Roth IRA and 401(k) steps go by your real numbers, so you\u2019ll enter those on the map.'),
    h('button',{type:'button',class:'addbtn',style:'width:100%;margin-top:6px',onclick:()=>{const t=ymd(new Date()),done={};L.forEach(s=>{if(fPick[s.k])done[s.k]=t});fPick=null;fMap=false;saveField({start:t,done});toTop()}},next?'Start at: '+next.n:'See my field'));
}

/* ---------- the page, and the card on Plan ---------- */
function renderField(){
  const box=$('fieldbox'),card=$('fieldcard');if(!box||!card)return;
  const ready=fReady()&&!!nwPerson(),v=ready?fView():'',d=ready?viewData():null,season=fSeason(new Date().getMonth());
  document.body.classList.toggle('fieldpg',page==='field');
  card.replaceChildren(h('span',{class:'fd-ci','aria-hidden':'true'},fSvg(110,'<rect width="390" height="110" fill="'+FC[season].sky+'"/><g transform="translate(0 -62)">'+fDefs('fk',FC[season])+'<path d="M0 132C70 92 140 98 210 126C280 100 340 98 390 120V230H0Z" fill="'+FC[season].hill+'"/>'+fBarn(300,140,.9,season)+'<path d="M0 142C100 130 260 146 390 136V230H0Z" fill="url(#fkc)"/>'+[60,110,160,210].map((x,i)=>fPlant(season,x,152,i<3?2:1)).join('')+'</g>')),
    h('span',{class:'fd-ct'},h('b',{},v==='joint'?'Our field':v==='other'&&d.p?d.p.name+'\u2019s field':'Your field'),h('small',{},!d?'Loading\u2026':d.shut?'Private':!d.F?'Set up your path to retirement':d.cur?'Now growing: '+d.cur.n.charAt(0).toLowerCase()+d.cur.n.slice(1):'Every step is grown')));
  if(page!=='field')return;
  if(!d){box.replaceChildren(h('div',{class:'empty'},'Loading your field\u2026'));return}
  if(d.shut){fieldShut(box,d,season);return}
  if(!d.F){fieldStart(box,d);return}
  const c=d.cur,mine=v==='me';
  box.replaceChildren(...[h('div',{class:'fd-top'},h('div',{},h('h2',{class:'fd-h'},fMap?(v==='joint'?'Our full map':mine?'Full map':d.p.name+'\u2019s map'):v==='other'?d.p.name+'\u2019s field':c?c.n:'All grown'),h('div',{class:'fd-p'},fMap?d.n+' of 8 steps grown':!c?'Every step is finished':v==='other'?'Working on: '+(c.k==='debt'?'clearing debt':c.n.charAt(0).toLowerCase()+c.n.slice(1)):fStatus(d,c))),
      h('button',{type:'button',class:'txtb fd-sw',onclick:()=>{fMap=!fMap;renderField();const at=fMap&&box.querySelector('.fd-lab.cur');if(at)at.scrollIntoView({block:'center'});else toTop()}},fMap?(v==='joint'?'Back to our field':mine?'Back to my field':'Back'):'Full map')),
    fMap?fieldMap(d,season):fieldScene(d,season),
    !fMap&&c&&v!=='other'?h('button',{type:'button',class:'addbtn',style:'width:100%;margin-top:12px',onclick:()=>openStep(c.k)},'Work on this step'):null,
    ...(v==='joint'&&!fMap?[eachCard(d)]:[]),...(mine&&!solo()&&!fMap?shareRow():[]),
    v==='other'?h('div',{class:'card',style:'margin-top:12px'},h('b',{},d.p.name+' shared this with you'),h('div',{class:'hint',style:'margin-bottom:0'},'You see steps, not dollar amounts. Only '+d.p.name+' can change them.')):null,
    h('div',{class:'hint',style:'margin-top:12px'},'A common order for money steps, not personal advice.'+(v==='joint'?' Everyone in this budget sees this field.':mine&&!solo()&&!nwPrivate()&&!sharingField()?' The app doesn\u2019t show your field to anyone else, but it is saved with this shared budget.':''))].filter(Boolean));
}

/* Together: the steps that need one mark from each person */
function eachCard(d){
  return h('div',{class:'card fd-each'},FEACH.map(k=>{const s=d.S[k];return h('button',{type:'button',onclick:()=>openStep(k)},h('b',{},s.n),
    h('span',{},s.parts.map(x=>h('span',{class:'fd-w'},h('span',{class:'who p'+pIdx(x.p.id)%4,'aria-hidden':'true'},ini(x.p.id)),h('span',{class:x.st==='done'?'ok':'','aria-label':x.p.name+': '+fPart(x)},fPart(x))))))}),
    h('div',{class:'hint',style:'margin:8px 0 0'},'These accounts belong to one person, so each of you grows your own.'));
}
/* your tab: share it, or keep it to yourself */
function shareRow(){
  const o=fOthers();if(!o.length)return[h('div',{class:'hint'},'When someone joins this budget with their own account, you can choose to share your field with them.')];
  const on=sharingField(),who=listOf(o.map(p=>p.name)),i=h('input',{type:'checkbox',role:'switch',class:'sw',id:'fd-share',onchange:e=>{const v=e.target.checked;putShare(v?fSnap(fieldData()):null);toast(v?who+' can now see your steps':'Your field is private again')}});i.checked=on;
  return[h('div',{class:'card',style:'margin-top:12px'},h('label',{class:'swrow'},h('span',{},h('b',{},'Share my field with '+who),h('small',{},on?'They see your steps, not your dollar amounts.':'They can\u2019t see your field right now.')),i))];
}
/* someone else's tab when they haven't shared */
function fieldShut(box,d,season){
  const c=FC[season],n=d.p?d.p.name:'Their',joined=d.p&&fHasAccount(d.p);let f='';
  for(let x=28;x<350;x+=27)f+='<path d="M'+x+' 214V176L'+(x+9)+' 166L'+(x+18)+' 176V214Z" fill="#fff" stroke="#b9c6d3" stroke-width="2"/>';
  box.replaceChildren(h('h2',{class:'fd-h',style:'margin-bottom:12px'},n+'\u2019s field'),
    h('div',{class:'fd-scene',style:'aspect-ratio:390/250'},fSvg(250,fDefs('fl',c)+'<rect width="390" height="250" fill="'+c.sky+'"/><path d="M0 120C80 82 150 88 215 110C280 90 340 88 390 104V250H0Z" fill="'+c.hill+'"/>'+fBarn(195,150,1.1,season)+'<path d="M0 148C110 134 270 138 390 146V250H0Z" fill="url(#fls)"/><path d="M20 184H372M20 202H372" stroke="#b9c6d3" stroke-width="3"/>'+f)),
    h('div',{class:'fd-shut'},h('b',{},joined?n+'\u2019s field is private':n+' hasn\u2019t joined yet'),h('p',{},joined?n+' can share it from their own phone, under Plan and then Your field.':'After joining this budget with an account, '+n+' can grow a field too.')),
    h('button',{type:'button',class:'addbtn',style:'width:100%',onclick:()=>{scope='all';scopeTouched=true;fMap=false;render()}},'See our field together'));
}
