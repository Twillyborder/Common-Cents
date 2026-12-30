/* What goes in each bucket: a small info button on every bucket card, plus one screen on how the plan fits together. */
const GD_TXT={
  fixed:{r:'50 to 60%',t:'What it costs to run your life each month.',
    yes:['Rent or mortgage','Groceries','Electricity, water, phone and internet','Gas, bus fare and car payments','Insurance and medicine','Subscriptions','Child care','Debt payments'],
    tip:'Some of these change a little month to month. They still count, because you pay them every month.'},
  spend:{r:'20 to 35%',t:'Yours to enjoy. If it fits the plan, there\u2019s nothing to feel bad about.',
    yes:['Eating out and coffee','Hobbies and fun','Clothes and gadgets','Gifts','Weekends away'],
    tip:'The streak only looks at this bucket. It\u2019s there for fun, so spend when it\u2019s worth it to you.'},
  save:{r:'5 to 10%',t:'Money for things you know are coming, and things you don\u2019t.',
    yes:['An emergency fund. Three to six months of bills is a common goal','A vacation','A car or a down payment'],
    tip:'Moving money to savings counts. Log it on the day you move it.'},
  invest:{r:'about 10%',t:'Money you\u2019re growing for the long run.',
    yes:['Retirement accounts, like an IRA','Index funds, stocks and other investments','College savings'],
    tip:'If your 401(k) comes out before you\u2019re paid, don\u2019t log it here. Tap Investing, then add it under 401(k) from your paycheck. Your income in Sown is take-home pay.'}
};
let gdOv=null;
function closeGuide2(){if(gdOv){gdOv.remove();gdOv=null}removeEventListener('keydown',gdKey)}
function gdKey(e){if(e.key==='Escape')closeGuide2()}
const gdShare=g=>pct(g)+'%'+(income(scope)>0?' \u00b7 '+fmt(budgetOf(g,scope))+' a month':'');
const gdList=l=>h('ul',{class:'gd-l'},l.map(x=>h('li',{},x)));
function gdBucket(k){
  const g=GROUPS.find(x=>x.k===k),T=GD_TXT[k];
  return[g.n,h('p',{class:'gd-t'},T.t),h('div',{class:'gd-s',style:'border-left-color:'+g.c},h('span',{},'Your plan'),h('b',{},gdShare(g))),
    ...[h('div',{class:'lbl'},'What goes here'),gdList(T.yes)],
    h('p',{class:'hint'},T.tip),h('button',{type:'button',class:'link st-all',onclick:()=>openBucketGuide('plan')},'How the plan works')];
}
function gdPlan(){
  return['How the plan works',h('p',{class:'gd-t'},'Give every paycheck four jobs. Cover your fixed costs, save and invest, then enjoy the rest.'),
    h('div',{class:'lbl'},'Your plan'),
    ...GROUPS.map(g=>h('button',{type:'button',class:'gd-b',onclick:()=>openBucketGuide(g.k)},h('span',{class:'dot',style:'background:'+g.c}),h('span',{},g.n,h('small',{},'Common range: '+GD_TXT[g.k].r)),h('b',{},pct(g)+'%'),h('span',{'aria-hidden':'true'},'\u203a'))),
    h('p',{class:'hint'},'Percentages are of take-home pay. The ranges are a guide, not a test. If rent is high where you live, fixed costs may take more. You can change your percentages in Settings, under Budget split.')];
}
function openBucketGuide(k){
  closeGuide2();blurNow();
  const [t,...kids]=k==='plan'?gdPlan():gdBucket(k);
  gdOv=h('div',{class:'ov',style:'z-index:41',role:'dialog','aria-label':t,onclick:e=>{if(e.target===gdOv)closeGuide2()}},
    h('div',{class:'sheet gd'},h('div',{class:'sh'},h('h2',{},t),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeGuide2},'\u2715')),...kids));
  document.body.append(gdOv);addEventListener('keydown',gdKey);
}
/* sits on a card that opens on tap, so it keeps its own taps and keys to itself */
const infoBtn=g=>h('button',{type:'button',class:'info','aria-label':'What goes in '+g.n,onclick:e=>{e.stopPropagation();openBucketGuide(g.k)},onkeydown:e=>e.stopPropagation()},h('span',{},'i'));
