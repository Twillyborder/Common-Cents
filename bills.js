/* Repeating expenses: the "Repeats every month" switch on the full form and the edit form, and the list inside the Fixed costs bucket.
   A repeat is an entry in cfg.bills; runBills (app.js) posts it each month. off:true pauses one without losing it. */
const repeatOf=e=>e.bill?bills().find(b=>b.id===e.bill):undefined;
const billOn=e=>{const b=repeatOf(e);return!!b&&!b.off};
const posted=e=>String(e.id).startsWith('r-');            // added by the app, not typed in
const isBill=e=>!!e.bill&&(posted(e)||billOn(e));
const nextKey=k=>shiftKey(k,1);
const dayOrd=d=>d+ordSuf(d);
/* on again: carry on from the next time it is due, without filling in the months it was off */
function resumeKey(b){const now=ym(new Date()),k=billDate(b,now)>ymd(new Date())?now:nextKey(now);return b.start&&b.start>k?b.start:k}
function setBillOn(id,on){setCfg({bills:bills().map(b=>{if(b.id!==id)return b;const n={...b};if(on){delete n.off;n.start=resumeKey(b)}else n.off=true;return n})})}
/* what a changed switch means for expense n. Links n to its repeat, and returns the settings change to make once n is saved. */
function repeatChange(n,on,own){
  if(on===billOn(n))return null;
  const had=repeatOf(n);
  if(!on)return()=>{setBillOn(had.id,false);toast(n.name+' won\u2019t repeat any more',()=>setBillOn(had.id,true))};
  if(stillLoading()){loadingNote();return null}
  const note=()=>toast(n.name+' repeats on the '+dayOrd(+n.date.slice(8,10))+' of every month');
  if(had)return()=>{setBillOn(had.id,true);note()};
  const nx=nextKey(n.date.slice(0,7)),now=ym(new Date());
  const b={id:'b'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),name:n.name,cents:n.cents,day:+n.date.slice(8,10),group:n.group,who:n.who,start:nx>now?nx:now};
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
const repeatRow=(on,dateOf,was)=>switchRow('Repeats every month',on,v=>v?(was?'Changes here are for this month only.':'Adds itself on the '+dayOrd(+(dateOf()||ymd(new Date())).slice(8,10))+' of every month.'):was?'It stops after you save. Past months stay.':'');
let fRep=null;
function renderRepeat(){
  if(fRep)return;fRep=repeatRow(false,()=>$('f-date').value);
  $('f-pay').before(fRep.el);$('f-date').addEventListener('input',()=>fRep.draw());
}
/* the next date a repeat is due */
function billNext(b){
  const today=ymd(new Date()),skip=state.cfg.billSkip||[];let k=ym(new Date());if(b.start&&b.start>k)k=b.start;
  for(let i=0;i<24;i++,k=nextKey(k)){const d=billDate(b,k),id='r-'+b.id+'-'+k;if(d>today&&!state.expenses[id]&&!skip.includes(id))return d}
  return'';
}
function billSection(){
  const list=bills().filter(b=>onTab(b.who)).sort((a,b)=>!!a.off-!!b.off||(a.day||1)-(b.day||1));
  return[h('div',{class:'dh'},h('span',{},'Repeats every month')),
    ...(list.length?list.map(b=>{
      const g=GROUPS.find(x=>x.k===grp(b))||GROUPS[0],nx=b.off?'':billNext(b);
      const sw=switchRow('Repeat '+b.name,!b.off,null,v=>setBillOn(b.id,v));sw.el.className='';sw.el.replaceChildren(sw.el.querySelector('input'));
      return h('div',{class:'ex'+(b.off?' off':'')},h('div',{class:'bar4',style:'background:'+g.c}),
        h('div',{},h('div',{class:'n'},b.name),
          h('div',{class:'d'},(b.off?'Off':nx?'Next '+dayLabel(nx):'Day '+(b.day||1))+(g.k==='fixed'?'':' \u00b7 '+g.n)+(solo()?'':' \u00b7 '+(b.who==='shared'?togName():nm(b.who))),
            b.off?h('button',{type:'button',class:'x',onclick:()=>askConfirm('Remove '+b.name+'?','It is taken off this list. Past months stay.',()=>setCfg({bills:bills().filter(x=>x.id!==b.id)}))},'Remove'):null)),
        h('div',{class:'r bill-r'},h('div',{class:'a'},fmt(b.cents)),sw.el));
    }):[h('div',{class:'hint'},'Nothing repeats yet. Rent, subscriptions and loan payments are good ones to add.')]),
    h('button',{type:'button',class:'link st-all',onclick:()=>{closeBucket();openFull('','','');$('f-group').value='fixed';fGrpSet=true;fGoal.draw('');fRep.set(true)}},'Add a repeating expense')];
}
