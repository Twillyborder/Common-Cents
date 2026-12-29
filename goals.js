/* Savings goals that grow: the goal you're closest to sits inside the Savings bucket as a plant, and savings can be logged toward a goal.
   A goal's total is what was typed on the Goals tab (g.saved) plus every Savings entry linked to it (e.goal), so editing, deleting or undoing an entry keeps it right. */
const goalLinked=g=>Object.values(state.expenses).reduce((t,e)=>t+(e.goal===g.id&&e.group==='save'?e.cents:0),0);
const gSaved=g=>Math.max(0,(g.saved||0)+goalLinked(g));
const goalPc=g=>g.target>0?Math.min(100,gSaved(g)/g.target*100):0;
const goalDone=g=>g.target>0&&gSaved(g)>=g.target;
const plantOf=p=>p>=100?'\ud83c\udf33':p>=60?'\ud83e\udeb4':p>=25?'\ud83c\udf3f':'\ud83c\udf31';
/* the soonest dated goal first, then the ones nearest to done; finished ones last */
const goalList=()=>Object.values(state.goals).filter(g=>goalVisible(g)&&g.target>0).sort((a,b)=>goalDone(a)-goalDone(b)||(a.date||'9999').localeCompare(b.date||'9999')||goalPc(b)-goalPc(a));
const openGoals=()=>goalList().filter(g=>!goalDone(g));
function goalRow(g,cls){
  const p=goalPc(g),done=goalDone(g);
  return h('div',{class:'gl '+(cls||'')},h('span',{class:'gl-p s'+(p>=60?3:p>=25?2:1),'aria-hidden':'true'},plantOf(p)),
    h('div',{class:'gl-t'},h('div',{class:'gl-h'},h('b',{},g.name),h('span',{},done?'Reached \ud83c\udf89':Math.floor(p)+'%')),
      h('div',{class:'bar'},h('i',{style:'width:'+p+'%;background:'+(done?'var(--ok)':'var(--save)')})),
      h('small',{},done?fmt(gSaved(g))+' saved':fmt(gSaved(g))+' of '+fmt(g.target))));
}
/* Add on the Goals tab logs a real Savings entry, so the goal and the month always agree */
function addToGoal(g,c){
  const e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:g.name,cents:c,group:'save',goal:g.id,who:fixWho(g.who),date:ymd(new Date()),created:Date.now()};
  stampSplit(e);addExpense(e);toast('Added '+fmt(c)+' to Savings'+goalNote(e),()=>deleteExpense(e.id));
}
/* one line on the Savings card. Nothing at all if there are no goals. */
function goalLine(){const l=goalList();return l.length?goalRow(l[0],'on-card'):null}
/* inside the Savings list */
function goalSection(){
  const l=goalList(),go_=()=>{closeBucket();go('goals')};
  return[h('div',{class:'dh'},h('span',{},'Your goals')),...(l.length?l.map(g=>goalRow(g,'ex')):[h('div',{class:'hint'},'Saving for something? Add a goal and watch it grow.')]),
    h('button',{type:'button',class:'link st-all',onclick:go_},l.length?'Add or change goals':'Add a goal')];
}
/* "Toward" picker on the forms, shown only for Savings when there is a goal to pick */
function goalPick(gs,cur){
  const s=h('select',{class:'full','aria-label':'Saving toward'});
  const draw=v=>{const l=goalList().filter(g=>!goalDone(g)||g.id===v);s.replaceChildren(h('option',{value:''},'Not for a goal'),...l.map(g=>h('option',{value:g.id},'Toward '+g.name)));s.value=v&&l.some(g=>g.id===v)?v:'';s.hidden=gs.value!=='save'||!l.length};
  gs.addEventListener('change',()=>draw(s.value));draw(cur||'');return{el:s,draw,put:e=>{if(e.group==='save'&&s.value)e.goal=s.value;else delete e.goal;return e}};
}
let fGoal=null;
function renderGoalPick(){if(!fGoal){fGoal=goalPick($('f-group'),'');$('f-group').after(fGoal.el)}else fGoal.draw(fGoal.el.value)}
const goalNote=e=>{const g=e.goal&&state.goals[e.goal];return g?(goalDone(g)?'. '+g.name+' is fully grown! \ud83c\udf33':'. '+g.name+' is at '+Math.floor(goalPc(g))+'%'):''};
