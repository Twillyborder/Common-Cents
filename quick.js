/* Quick add: the round + on Budget and Calendar, the one way to log something. Type an amount, tap where it goes, done.
   More details opens the full form (another date, person, split, tag or payoff). On the Calendar it uses the day that is picked. */
const QK=[
  {n:'Fixed cost',s:'Bills, groceries, gas',g:'fixed',c:'var(--fixed)'},
  {n:'Spending',s:'Eating out, fun',g:'spend',c:'var(--spend)'},
  {n:'Savings',s:'Put away',g:'save',c:'var(--save)'},
  {n:'Investing',s:'Put away',g:'invest',c:'var(--inv)'}
];
const qkPlain=n=>QK.some(q=>q.n===n)||['Extra','Essential'].includes(n);   // an entry saved without a name
let qkOv=null,qkFit=null;
function closeQuick(){
  if(!qkOv)return;blurNow();qkOv.remove();qkOv=null;removeEventListener('keydown',qkKey);
  if(window.visualViewport){visualViewport.removeEventListener('resize',qkFit);visualViewport.removeEventListener('scroll',qkFit)}
}
function qkKey(e){if(e.key==='Escape')closeQuick()}
function openQuick(){
  closeQuick();
  const am=h('input',{class:'money',inputmode:'decimal',placeholder:'$0.00','aria-label':'Amount',autocomplete:'off'});
  const nI=h('input',{placeholder:'What was it? (optional)',maxlength:'80','aria-label':'What was it?',autocomplete:'off'});
  const tI=h('input',{type:'hidden'}),tp=tagPick(tI);tp.el.classList.remove('full');
  const er=h('div',{class:'err',role:'alert'}),date=page==='calendar'&&selDay?selDay:ymd(new Date()),who=fixWho($('f-who').value||me),rep=quickList();
  am.oninput=()=>{er.textContent=''};
  const grid=h('div',{class:'qk-g'}),lab=h('div',{class:'lbl',style:'margin:4px 0 8px'},'Tap to save as');
  const save=(q,goal)=>{
    const c=parseMoney(am.value);
    if(isNaN(c)||c<=0){er.textContent=unclear(am.value)?UNCLEAR:'Enter an amount first.';am.focus();return}
    const goals=q.g==='save'&&goal===undefined?openGoals():[];if(goals.length){askGoal(q,goals);return}
    const now=new Date(),e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:(nI.value.trim()||q.n).slice(0,80),cents:c,group:q.g,who,date,created:Date.now()};
    setGroup(e,q.g);if(goal)e.goal=goal;if(tI.value)e.tag=tI.value;
    stampSplit(e);setPay(e,guessPay(e.name));
    closeQuick();view=new Date(+date.slice(0,4),+date.slice(5,7)-1,1);addExpense(e);
    toast('Added '+e.name+' '+fmt(c)+payNote(e)+goalNote(e),()=>deleteExpense(e.id));
  };
  const buckets=()=>{lab.textContent='Tap to save as';grid.replaceChildren(...QK.map(q=>h('button',{type:'button',class:'qk-b',style:'border-left-color:'+q.c,onclick:()=>save(q)},h('b',{},q.n),h('small',{},q.s))))};
  /* one more tap, only for Savings and only if there is a goal */
  const askGoal=(q,l)=>{lab.textContent='Which goal is it for?';grid.replaceChildren(...l.map(g=>h('button',{type:'button',class:'qk-b',style:'border-left-color:'+q.c,onclick:()=>save(q,g.id)},h('b',{},plantOf(goalPc(g))+' '+g.name),h('small',{},Math.floor(goalPc(g))+'% there'))),
    h('button',{type:'button',class:'qk-b',onclick:()=>save(q,'')},h('b',{},'Just savings'),h('small',{},'No goal')));const f=grid.firstChild;if(f)f.focus({preventScroll:true})};
  buckets();
  qkOv=h('div',{class:'ov',style:'z-index:30',role:'dialog','aria-label':'Quick add',onclick:e=>{if(e.target===qkOv)closeQuick()}},
    h('div',{class:'sheet qk'},h('div',{class:'sh'},h('h2',{},'Quick add'),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeQuick},'\u2715')),
      rep.length&&date===ymd(new Date())?h('div',{class:'chips'},rep.map(o=>h('button',{type:'button',class:'chipbtn',onclick:()=>{closeQuick();quickAdd(o)}},o.name,h('small',{},fmt(o.cents))))):null,
      am,nI,tp.el,er,
      lab,grid,
      h('div',{class:'qk-f'},h('span',{class:'hint'},'Saves for '+(date===ymd(new Date())?'today':dayLabel(date))+(solo()?'':', '+(who==='shared'?togName():nm(who)))),
        h('button',{type:'button',class:'link st-all',onclick:()=>{const a=am.value,n=nI.value,t=tI.value;closeQuick();openFull(a,n,date);$('f-tag').value=t;$('f-tag').dispatchEvent(new Event('input'))}},'More details'))));
  /* keep the buttons above the phone's keypad */
  qkFit=()=>{const v=window.visualViewport;if(qkOv&&v){qkOv.style.bottom='auto';qkOv.style.top=v.offsetTop+'px';qkOv.style.height=v.height+'px';qkOv.firstChild.style.maxHeight=(v.height-8)+'px'}};
  document.body.append(qkOv);addEventListener('keydown',qkKey);
  if(window.visualViewport){visualViewport.addEventListener('resize',qkFit);visualViewport.addEventListener('scroll',qkFit)}
  qkFit();am.focus();
}
/* the full form, with whatever was already typed */
function openFull(a,n,date){
  if(page!=='budget'){go('budget');showPage('budget')}
  flowOpen('budget','add');$('f-amt').value=a||'';$('f-name').value=n||'';$('f-date').value=date||ymd(new Date());
}
function fabShow(){const f=$('fab');if(f)f.hidden=!(page==='budget'&&flowSec.budget!=='add'||page==='calendar'||page==='goals'||page==='payoffs'||page==='journey');
  if(f){const t=page==='goals'?'Add a goal':page==='payoffs'?'Add a payoff':page==='journey'?'Add to your journey':'Add an expense';f.setAttribute('aria-label',t);f.title=t}}
function renderFab(){if($('fab'))return;$('addback').onclick=()=>flowOpen('budget','overview');document.body.append(h('button',{type:'button',id:'fab',class:'fab','aria-label':'Add an expense',title:'Add an expense',onclick:()=>page==='journey'?openJr():page==='goals'||page==='payoffs'?openAdd(page):openQuick()},'+'));swipePages($('fab'));fabShow()}
