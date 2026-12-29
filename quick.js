/* Quick add: the round + on Overview. Type an amount, tap where it goes, done. The full form stays on the Add expense tab.
   Spending is offered as Extra or Essential, so the streak never has to guess. */
const QK=[
  {n:'Extra',s:'Spending',g:'spend',need:false,c:'var(--spend)'},
  {n:'Essential',s:'Spending',g:'spend',need:true,c:'var(--spend)'},
  {n:'Fixed cost',s:'Bills and rent',g:'fixed',c:'var(--fixed)'},
  {n:'Savings',s:'Put away',g:'save',c:'var(--save)'},
  {n:'Investing',s:'Put away',g:'invest',c:'var(--inv)'}
];
const qkPlain=n=>QK.some(q=>q.n===n);   // an entry saved without a name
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
  const er=h('div',{class:'err',role:'alert'}),who=fixWho($('f-who').value||me),rep=quickList();
  am.oninput=()=>{er.textContent=''};
  const save=q=>{
    const c=parseMoney(am.value);
    if(isNaN(c)||c<=0){er.textContent='Enter an amount first.';am.focus();return}
    const now=new Date(),e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:(nI.value.trim()||q.n).slice(0,80),cents:c,group:q.g,who,date:ymd(now),created:Date.now()};
    if(q.g==='spend')e.need=q.need;
    stampSplit(e);setPay(e,guessPay(e.name));
    closeQuick();view=new Date(now.getFullYear(),now.getMonth(),1);addExpense(e);
    toast('Added '+e.name+' '+fmt(c)+payNote(e),()=>deleteExpense(e.id));
  };
  qkOv=h('div',{class:'ov',style:'z-index:30',role:'dialog','aria-label':'Quick add',onclick:e=>{if(e.target===qkOv)closeQuick()}},
    h('div',{class:'sheet qk'},h('div',{class:'sh'},h('h2',{},'Quick add'),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeQuick},'\u2715')),
      rep.length?h('div',{class:'chips'},rep.map(o=>h('button',{type:'button',class:'chipbtn',onclick:()=>{closeQuick();quickAdd(o)}},o.name,h('small',{},fmt(o.cents))))):null,
      am,nI,er,
      h('div',{class:'lbl',style:'margin:4px 0 8px'},'Tap to save as'),
      h('div',{class:'qk-g'},QK.map(q=>h('button',{type:'button',class:'qk-b',style:'border-left-color:'+q.c,onclick:()=>save(q)},h('b',{},q.n),h('small',{},q.s)))),
      h('div',{class:'hint'},'Saved for today'+(solo()?'':', under '+(who==='shared'?togName():nm(who)))+'. For another date'+(solo()?'':' or person')+' or a tag, use ',
        h('button',{type:'button',class:'link',onclick:()=>{const a=am.value,n=nI.value;closeQuick();flowOpen('budget','add');$('f-amt').value=a;$('f-name').value=n}},'the full form'),'.')));
  /* keep the buttons above the phone's keypad */
  qkFit=()=>{const v=window.visualViewport;if(qkOv&&v){qkOv.style.bottom='auto';qkOv.style.top=v.offsetTop+'px';qkOv.style.height=v.height+'px';qkOv.firstChild.style.maxHeight=(v.height-8)+'px'}};
  document.body.append(qkOv);addEventListener('keydown',qkKey);
  if(window.visualViewport){visualViewport.addEventListener('resize',qkFit);visualViewport.addEventListener('scroll',qkFit)}
  qkFit();am.focus();
}
function renderFab(){if($('fab'))return;const m=$('p-budget');if(m)m.append(h('button',{type:'button',id:'fab',class:'fab','aria-label':'Quick add',title:'Quick add',onclick:openQuick},'+'))}
