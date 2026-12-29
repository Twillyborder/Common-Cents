/* What goes in each bucket: a small info button on every bucket card, plus a one-screen summary of the 50/30/20 rule. */
const GD_TXT={
  fixed:{t:'Things you have to pay for to live and work.',
    yes:['Rent or mortgage','Groceries','Electricity, water, phone and internet','Gas, bus fare and car payments','Insurance and medicine','Child care','The minimum payment on any debt'],
    tip:'Not sure? Ask whether you could skip it for a month. If you could, it\u2019s a want.'},
  spend:{t:'Things that make life nicer, but you could go without.',
    yes:['Eating out and coffee','Streaming and subscriptions','Hobbies and fun','Clothes and gadgets you don\u2019t need','Trips'],
    tip:'Wants aren\u2019t bad. The plan leaves room for them. One-off wants are what break your streak.'},
  save:{t:'Money you\u2019re keeping safe for later.',
    yes:['An emergency fund. Three to six months of bills is a common goal','A trip, a car or a down payment','Extra debt payments, above the minimum'],
    tip:'Moving money to savings still counts. Log it on the day you move it.'},
  invest:{t:'Money you\u2019re growing for the long run.',
    yes:['Retirement accounts, like an IRA','Index funds, stocks and other investments','College savings'],
    tip:'If your 401(k) comes out before you\u2019re paid, don\u2019t log it. Your income here is take-home pay.'}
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
    h('p',{class:'hint'},T.tip),h('button',{type:'button',class:'link st-all',onclick:()=>openBucketGuide('rule')},'How the 50/30/20 rule works')];
}
function gdRule(){
  const row=(p,n,t)=>h('div',{class:'gd-r'},h('b',{},p),h('div',{},h('b',{},n),h('small',{},t)));
  return['The 50/30/20 rule',h('p',{class:'gd-t'},'A simple way to split your take-home pay, so you don\u2019t have to plan every dollar.'),
    row('50%','Needs','Bills, groceries, getting to work'),row('30%','Wants','Eating out, hobbies, fun'),row('20%','Savings and investing','An emergency fund, retirement, extra debt payments'),
    h('div',{class:'lbl',style:'margin-top:16px'},'Your plan in Sown'),
    ...GROUPS.map(g=>h('button',{type:'button',class:'gd-b',onclick:()=>openBucketGuide(g.k)},h('span',{class:'dot',style:'background:'+g.c}),h('span',{},g.n),h('b',{},pct(g)+'%'),h('span',{'aria-hidden':'true'},'\u203a'))),
    h('p',{class:'hint'},'It\u2019s a starting point, not a test. If rent is high where you live, needs may take more than half.')];
}
function openBucketGuide(k){
  closeGuide2();blurNow();
  const [t,...kids]=k==='rule'?gdRule():gdBucket(k);
  gdOv=h('div',{class:'ov',style:'z-index:41',role:'dialog','aria-label':t,onclick:e=>{if(e.target===gdOv)closeGuide2()}},
    h('div',{class:'sheet gd'},h('div',{class:'sh'},h('h2',{},t),h('button',{class:'ib',type:'button','aria-label':'Close',onclick:closeGuide2},'\u2715')),...kids));
  document.body.append(gdOv);addEventListener('keydown',gdKey);
}
/* sits on a card that opens on tap, so it keeps its own taps and keys to itself */
const infoBtn=g=>h('button',{type:'button',class:'info','aria-label':'What goes in '+g.n,onclick:e=>{e.stopPropagation();openBucketGuide(g.k)},onkeydown:e=>e.stopPropagation()},h('span',{},'i'));
