/* Money coach, general advice: common money sense in Sown's own words, fitted to the person's own numbers.
   Never name, quote or imitate a money author, show or program here, and never suggest that one stands behind Sown. Never pick an investment. */
const caOwed=()=>Object.values(state.payoffs).filter(p=>p.total>0&&!isHouseLoan(p)&&(solo()||p.who===myPerson().id||p.who==='shared')&&leftOf(p)>0);
const caStarter=()=>fieldData().S.first.done;
const caLater=()=>caStarter()?'':'Keep the first $1,000 aside before anything else, so a surprise doesn’t go on a card.';
const CA_NEXT=['What’s my next step?','Where should my extra money go?'];

function caDebt(){
  const l=caOwed();if(!l.length)return{a:'I don’t see any debt to pay off.',p:['If you owe something, add it to Payoffs on the Plan tab and I’ll help you pick an order.']};
  const small=[...l].sort((a,b)=>leftOf(a)-leftOf(b))[0],top=[...l].sort((a,b)=>(b.rate||0)-(a.rate||0))[0],go=top.rate>0?top:small,no=l.filter(p=>!(p.rate>0));
  return{a:(l.length>1?'Start with '+go.name:'Put everything extra on '+go.name)+'.',p:[caLater(),
    l.length>1?go===small?'It’s your smallest debt'+(top.rate>0?' and the highest rate'+(no.length?' I know of':'')+', so it’s the clear first pick.':', so it’s the quickest win.'):'At '+go.rate+'% it costs you the most to keep. If you’d rather have a quick win, '+small.name+' is the smallest at '+fmt(leftOf(small))+'. Both ways work, so pick the one you’ll stick with.':'',
    l.length>1?'Pay the minimum on the rest. When one is gone, roll its payment into the next.':'Pay more than the minimum every month you can, and don’t add to it.',
    no.length&&l.length>1?'I don’t have a rate for '+no.slice(0,3).map(p=>p.name).join(', ')+'. Add it in Payoffs, because it can change the order.':''].filter(Boolean),
    used:l.map(p=>p.name+' '+fmt(leftOf(p))+(p.rate>0?' at '+p.rate+'%':'')).join(', ')+'.'};
}
function caFund(){
  const d=fieldData(),base=d.rg?d.rg.m:d.bud;
  return{a:base>0?'Aim for 3 to 6 months of bills, so about '+cbD(base*3)+' to '+cbD(base*6)+'.':'Aim for 3 to 6 months of bills.',p:[d.S.first.done?'You’ve saved '+cbD(d.saved)+' so far.':'Get to $1,000 first. That covers most small surprises.',
    'Go nearer 6 months if your income moves around or others depend on you.','Keep it in a savings account that’s easy to reach, not in investments, and leave it for real emergencies.'],used:base>0?(d.rg?'Your fixed costs, '+cbD(base)+' a month.':'Your Fixed costs budget, '+cbD(base)+' a month.'):''};
}
/* where the fun money goes, biggest first, over the last 60 days */
function caTop(){
  const sc=cbMe(),from=ymd(new Date(Date.now()-60*864e5)),to=ymd(new Date()),m={};
  Object.values(state.expenses).filter(e=>grp(e)==='spend'&&e.date>=from&&e.date<=to).forEach(e=>{const n=(e.tag||e.name||'').trim(),k=tagKey(n),x=amt(e,sc);if(k&&x>0&&!qkPlain(n)){const o=m[k]||(m[k]={n,c:0});o.c+=x}});
  return Object.values(m).sort((a,b)=>b.c-a.c).slice(0,3);
}
function caCut(){
  const l=caTop();
  return{a:'Keep the extras you really enjoy, and trim the ones you’d barely miss.',p:[l.length?'Your biggest extras lately: '+l.map(o=>o.n+' '+fmt(o.c)).join(', ')+'.':'Log your extras for a few weeks and I can show you where they go.',
    l.length>1?'Pick the one that makes you happiest and keep it, with no guilt. Cut the others in half.':'',
    'Then look at the big bills once: rent, car, insurance, phone. One lower bill saves every month without any willpower.','Move money to Savings the day you’re paid, so what’s left is yours to enjoy.'].filter(Boolean),used:l.length?'Spending logged in the last 60 days.'+(solo()?'':' Only your part of shared expenses is counted.'):''};
}
const caAuto=()=>{const b=budgetOf(GROUPS.find(g=>g.k==='save'),cbMe()),i=budgetOf(GROUPS.find(g=>g.k==='invest'),cbMe());return{a:'Make it automatic, so you never have to decide.',p:['Set your bank to move money the day after payday, before you can spend it.',b+i>0?'Your plan is '+cbD(b)+' to Savings and '+cbD(i)+' to Investing each month.':'','Start small if you need to. Raise it a little every few months, and each time you earn more.'].filter(Boolean)}};
const caCard=()=>({a:'Pay the whole balance every month, or put the card away for now.',p:['Card interest is usually the most expensive debt there is, and no reward points make up for it.','Set the full balance to pay itself automatically.','If you’re carrying a balance, stop using the card until it’s gone, and pay it down before you invest beyond your company match.',caOwed().length?'':'If you owe on one, add it to Payoffs and I’ll count it in.'].filter(Boolean),btns:caOwed().length?[['Which debt first?','Which debt should I pay off first?']]:undefined});
const caCar=()=>({a:'Buy a car you could pay for, or close to it.',p:['A used car that’s a few years old has already lost the most value, so someone else paid for that part.','If you do borrow, put a good amount down, keep the loan short, and look at the whole price instead of the monthly payment.','Count insurance, gas and repairs too. All of it has to fit in Fixed costs.',caLater()].filter(Boolean),btns:[['How long to save for a car?','How long would it take to save for a car?']]});
const caInvest=()=>({a:caStarter()&&!caOwed().length?'Start early, keep it simple, and add to it every month.':'Yes, once the steps before it are done.',p:[caStarter()?'':caLater(),'If your job matches what you put in for retirement, get the full match first. It’s part of your pay.',caOwed().length?'After the match, clear your debt, then invest more.':'','A common simple approach is a low-cost fund that holds a little of nearly everything, bought every month and left alone for years. It can lose value along the way, so don’t invest money you need within about 5 years.','I can’t pick investments for you. A licensed adviser can.'].filter(Boolean),btns:[CA_NEXT]});
const caRaise=()=>{const s=fieldData().cur;return{a:'Send most of it to your next step before you get used to it.',p:[s&&s.k!=='harvest'?'For you that’s: '+s.n+'.':'','Keep a small part to enjoy, so it still feels like a win.','If it’s a raise, change your income in Settings and move the new money automatically every payday.'].filter(Boolean),btns:[CA_NEXT]}};
const caEarn=()=>({a:'Earning more can beat cutting back, because there’s only so much to cut.',p:['Write down what you did for your job this year, check what others are paid for it, and ask for a raise with a number in mind.','Know where the new money goes before it arrives, or it disappears.']});
const caTogether=()=>({a:'Set a short money talk once a month, and keep it calm.',p:['Look at last month together, agree on one goal, and say what each of you wants to keep spending on.','Give each person some money to spend with no questions asked.','Agree on an amount above which you always check with each other first.']});
/* the price where owning costs 28% of the monthly income, with 20% down */
function caHouse(){
  const inc=income(cbMe());if(!(inc>0))return{a:'I need your monthly income first.',p:['Add it in Settings, under People.']};
  const one=cbHome({price:1e7,down:2e6,rent:1,rate:CB_RATE.pct},1).first/1e7,price=Math.round(inc*.28/one/1e6)*1e6;
  return{a:'Around '+cbD(price)+' would keep a home at a comfortable size for you.',p:['That keeps the loan, taxes, insurance and upkeep near 28% of your monthly income, or about '+cbD(inc*.28)+'.','It counts on 20% down, about '+cbD(price*.2)+'. With less down, the comfortable price is lower.','A lender may offer you much more. That doesn’t mean it fits your life.',caLater()].filter(Boolean),
    used:'Monthly income '+cbD(inc)+', '+CB_RATE.pct+'% loan (the US average on '+CB_RATE.on+'), property tax '+CB_HOME.tax+'%, insurance '+CB_HOME.ins+'%, upkeep '+CB_HOME.fix+'% a year. Your area can be very different.',btns:[['Buy or keep renting?','Should I buy a house or keep renting?']]};
}
/* one honest look at this month: the first thing that needs attention */
function caCheck(){
  const sc=cbMe(),inc=income(sc),key=ym(new Date()),{tot}=monthData(key,sc),over=inc>0?GROUPS.filter(g=>isOver(g,tot[g.k],budgetOf(g,sc))):[],d=fieldData(),s=d.cur,fix=inc>0?Math.round(tot.fixed/inc*100):0;
  if(!(inc>0))return{a:'Start by adding your monthly income.',p:['It’s in Settings, under People. Then I can tell you how you’re doing.']};
  return{a:over.length?'The first thing to fix is '+over.map(g=>g.n).join(' and ')+'.':s&&s.k!=='harvest'?'You’re on budget. Your next step is: '+s.n+'.':'You’re on budget, and Your field is in great shape.',
    p:[over.length?over.map(g=>g.n+' is '+fmt(tot[g.k]-budgetOf(g,sc))+' over this month.').join(' '):'',over.length&&s&&s.k!=='harvest'?'After that, your next step is: '+s.n+'.':'',fix>60?'Fixed costs already take '+fix+'% of your income. One lower big bill would help more than skipping small treats.':'',
      'The simple plan: a small cushion, then '+(d.F&&d.F.debtFirst?'debt, then the company match':'the company match, then debt')+', then a full emergency fund, then invest. Enjoy your Spending money without guilt, because it’s in the plan.'].filter(Boolean),btns:[['How do I spend less?','How can I spend less?'],CA_NEXT],used:'This month’s budget and Your field on the Plan tab.'};
}
const CA_TOPICS=[
  [/\bhow much (house|home)\b.*\bafford|\b(house|home) (can|could) i afford\b/,caHouse],
  [/\bemergency (fund|savings?|money)\b|\brainy day\b/,caFund],
  [/\b(credit cards?|card balance)\b(?!.*\b(left|owe)\b)/,()=>/\b(pay|debt|first)\b/.test(caOn)&&caOwed().length?caDebt():caCard()],
  [/\b(pay(ing)?|get(ting)?|clear|tackle|attack|knock)\b.*\b(debts?|loans?)\b|\b(which|what) (debt|loan)\b|\bdebt[- ]free\b|\bout of debt\b/,()=>/\b(get|take|use)\b.*\b(car|auto) loan/.test(caOn)?caCar():caDebt()],
  [/\b(car|auto) (loan|payment)\b|\b(lease|leasing|financ(e|ing))\b.*\b(car|truck|suv)\b|\b(car|truck|suv)\b.*\b(lease|financ(e|ing))\b|\b(new|used) or (a )?(new|used)\b/,caCar],
  [/\b(raise|bonus|tax refund|inherit(ed|ance)|windfall)\b/,()=>/\b(ask|asking|negotiat\w*)\b/.test(caOn)?caEarn():caRaise()],
  [/\b(earn|make) more\b|\bside (job|hustle)\b|\bnegotiat/,caEarn],
  [/\bautomat|\bpay myself first\b|\bstick to\b|\bkeep forgetting to save\b/,caAuto],
  [/\b(spend(ing)?) (less|too much)\b|\bcut(ting)? (back|down|out|costs?|expenses|spending)\b|\bsave more\b|\bhow (can|do|should) i save( money)?\W*$|\bstop (over)?spending\b|\bover ?spend|\bfeel guilty\b|\bguilt/,caCut],
  [/\b(partner|wife|husband|spouse|girlfriend|boyfriend|fianc\w+)\b.*\b(money|budget|spend\w*|talk|fight|argu\w*|agree)\b|\b(talk|fight|argu\w*)\b.*\bmoney\b/,caTogether],
  [/\b(start|begin|should i|how (do|can|should) i|when should i|how to)\b.*\binvest(ing)?\b|\bretirement account\b|\bcompany match\b|\bsav(e|ing) for retirement\b/,caInvest],
  [/\b(how am i doing|am i (doing )?(ok|okay|good|well|on track)|on track|check ?up|(any|some|give me|need|your|money|financial) (more )?(good )?(money |financial )?(advice|tips?)|what should i do( with my money)?|help me with my money)\b/,caCheck]
];
let caOn='';   // the question being answered
/* an answer when the question is about one of these, else null */
function coachAdvice(t){
  if(/\b(left|remaining|owe)\b.*\b(loan|card|debt)|\bhow long\b.*\bsav/i.test(t))return null;   // a number to look up, not advice
  caOn=t.toLowerCase();const who=/\b(what|how|would|does|do|like|says?)\b.*\b(ramsey|ramsay|sethi|orman|dave|ramit|suze)\b/.test(caOn);
  const hit=CA_TOPICS.find(([re])=>re.test(caOn));if(!hit&&!who)return null;
  if(!fReady())return{a:'Your budget is still loading.',p:['Try again in a moment.']};
  const r=hit?hit[1]():caCheck();return who?{...r,p:['I can’t speak for anyone else, so this is Sown’s own take.',...r.p]}:r;
}
