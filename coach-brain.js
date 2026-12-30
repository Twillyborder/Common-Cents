/* Money coach, test version: works out answers on the phone from what is in Sown. There is no AI here yet and nothing is sent anywhere.
   coachReply(text, ctx) returns {a: short answer, p: reasons, used: numbers, btns, ctx} and never guesses a number it wasn't given: it asks.
   In a shared budget it only uses the part that belongs to the person asking. */
const CB_RATE={pct:7.21,on:'December 24, 2026'};   // Freddie Mac's 30-year average (freddiemac.com/pmms). Update both together.
const CB_HOME={tax:1.1,ins:.5,fix:1,grow:3,rentUp:3,buy:3,sell:6,inv:5,pmi:.6,years:7};   // yearly percentages of the price, unless said otherwise
const cbMe=()=>solo()?'all':myPerson().id;
const cbD=c=>fmtD(Math.round(c/100));
const cbCap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const cbEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const cbMonths=n=>n<1?'less than a month':n===1?'1 month':n<24?n+' months':(y=>y+' years'+(n%12?' and '+(n%12)+' month'+(n%12===1?'':'s'):''))(Math.floor(n/12));
const cbWhen=n=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth()+n,1).toLocaleDateString('en-US',{month:'long',year:'numeric'})};

/* ---------- reading what was said ---------- */
const CB_W={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
/* "twenty five thousand dollars" to "25 thousand dollars". Only in front of a unit, so "this one" stays as it is. */
function cbWords(t){
  const w=Object.keys(CB_W).join('|');
  return t.replace(new RegExp('\\b((?:'+w+')(?:[ -](?:'+w+'|hundred))*)(?=\\s+(?:thousand|grand|million|dollars?|bucks|cents?|percent|years?|months?)\\b)','gi'),m=>{
    let n=0;for(const x of m.toLowerCase().split(/[ -]+/))n=x==='hundred'?(n||1)*100:n+CB_W[x];return String(n)});
}
/* every number in the text: {v, kind: money|pct|years|months|plain, i, end}. Money is in cents. */
function cbNums(t){
  const out=[],re=/(\$\s?)?(\d[\d,]*(?:\.\d+)?)(?:\s*(k|grand|thousand|million|mil)\b)?(?:\s*(dollars?|bucks|%|percent|years?|yrs?|months?|cents?)(?![a-z]))?(?:\s*(?:and\s+)?(\d{1,2})\s*cents?\b)?/gi;let m;
  while((m=re.exec(t))){
    const u=(m[4]||'').toLowerCase(),n=parseFloat(m[2].replace(/,/g,''))*(/^(k|grand|thousand)$/i.test(m[3]||'')?1e3:m[3]?1e6:1);
    if(!isFinite(n)||/[a-z]/i.test(t[m.index-1]||'')||(!u&&!m[1]&&/^[a-z]/i.test(t.slice(re.lastIndex))))continue;
    const kind=u[0]==='%'||u==='percent'?'pct':/^y/.test(u)?'years':/^mo/.test(u)?'months':/^cent/.test(u)||m[1]||m[3]||u?'money':'plain';
    out.push({v:kind==='money'||kind==='plain'?Math.round((/^cent/.test(u)?n/100:n)*100)+(m[5]?+m[5]:0):n,kind,i:m.index,end:re.lastIndex,sure:kind==='money'});
  }
  return out;
}
/* what each amount is for, from the words right next to it */
function cbSort(t,want){
  const o={},left=[];
  for(const n of cbNums(t)){
    const pre=t.slice(Math.max(0,n.i-34),n.i).toLowerCase().split(/[,.;?!]\s|\band\b|\bwith\b/).pop(),post=t.slice(n.end,n.end+26).toLowerCase().split(/[,;?!]|\.\s|\band\b|\bwith\b/)[0];
    if(n.kind==='pct'){if(/^\s*down/.test(post)||/down/.test(pre)||want==='down')o.downPct=n.v;else o.rate=n.v;continue}
    if(n.kind==='years'){o.years=n.v;o.term=n.v*12;continue}
    if(n.kind==='months'){o.term=n.v;continue}
    if(n.kind==='plain'&&/\b(19|20)\d\d\b/.test(t.slice(n.i,n.end))&&/^\s+[a-z]/.test(post))continue;   // a 2024 Civic
    if(want==='rate'&&n.kind==='plain'&&n.v<2500){o.rate=n.v/100;continue}
    if(/^\s*(down|for (the|a|my) down)/.test(post)||/down payment|put(ting)? down|down of/.test(pre))o.down=n.v;
    else if(/\brent(ing|s)?\b/.test(pre)||/^\s*(a |per |every )?(month )?(in |for |of )?(my )?rent\b/.test(post))o.rent=n.v;
    else if(/^\s*(saved|already|in savings|in the bank|put away|so far|set aside)/.test(post)||/\b(already have|have saved|i.?ve (got|saved)|saved( up)?|i have)\s*(about |around )?$/.test(pre))o.saved=n.v;
    else if(/^\s*(a|per|each|every)\s*(month|mo)\b|^\s*monthly/.test(post))o.monthly=n.v;
    else left.push(n);
  }
  const pick=left.filter(n=>n.sure),l=pick.length?pick:left;
  if(l.length)o.amount=want?l[0].v:Math.max(...l.map(n=>n.v));
  return o;
}
const cbBucket=t=>/\bfix(ed)?( cost| expense)?s?\b/i.test(t)?'fixed':/\bspending\b/i.test(t)?'spend':/\binvest(ing|ments?|ed)?\b/i.test(t)?'invest':/\bsav(ings?|ed)\b/i.test(t)?'save':'';
const cbGoal=t=>{const l=t.toLowerCase();return openGoals().find(g=>{const w=g.name.toLowerCase().split(/[^a-z0-9]+/).filter(x=>x.length>2&&!/^(the|new|for|fund|goal|our|and|savings?)$/.test(x));return w.length&&w.some(x=>new RegExp('\\b'+cbEsc(x)+'\\b').test(l))})};

/* ---------- logging ---------- */
const CB_STOP='(?=\\s+(?:and|into|in|to|toward|towards|under|with|as|on|from|for|at|using|hash|hashtag|tag|tagged|please|yesterday|today|tonight|this|last|i|it|so|that|my|was|costs?|\\$?\\d)\\b|\\s+[#$]|[.,;!?#]|\\s*$)';
function cbDate(t){
  const d=new Date(),l=t.toLowerCase();
  if(/\bday before yesterday\b/.test(l))d.setDate(d.getDate()-2);
  else if(/\b(yesterday|last night)\b/.test(l))d.setDate(d.getDate()-1);
  else{const m=/\b(?:on|last|this past) (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(l);
    if(m){const k=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(m[1]);d.setDate(d.getDate()-((d.getDay()-k+7)%7||(/last|past/.test(m[0])?7:0)))}}
  return ymd(d);
}
function cbTag(t){
  const l=[...t.matchAll(new RegExp('(?:#\\s*|\\b(?:hash\\s?tag|tag(?:ged)?|hash|label(?:ed)?)\\b\\s*(?:it\\s+)?(?:as |with |of |is |called |under )?(?:the )?#?\\s*)([a-z][a-z\'’&-]*(?: [a-z][a-z\'’&-]*){0,2}?)'+CB_STOP,'gi'))].map(m=>m[1].trim()).filter(x=>!/^(or|with|the|it|hash|tag|hashtag)$/i.test(x));
  return l.length?cleanTag(cbCap(l[l.length-1])):'';
}
function cbName(t){
  const bad=/^(my|the|a|an|it|that|this|me|hash|tag|hashtag|today|yesterday|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|log|fixed.*|spending.*|savings?.*|invest.*|budget.*|sown|app)$/i;
  for(const lead of['(?:bought|got|grabbed)','for','went to|at','on','from']){
    for(const m of t.matchAll(new RegExp('\\b(?:'+lead+')\\s+(?:(?:the|a|an|my|some|our)\\s+)?([a-z][a-z\'’&-]*(?: [a-z][a-z\'’&-]*){0,3}?)'+CB_STOP,'gi')))if(!bad.test(m[1]))return cbCap(m[1]).slice(0,80);
  }
  const after=new RegExp('\\$?\\d[\\d,.]*(?:\\s*(?:dollars?|bucks))?\\s+([a-z][a-z\'’&-]*(?: [a-z][a-z\'’&-]*){0,2}?)'+CB_STOP,'i').exec(t);   // a $15 movie ticket
  return after&&!bad.test(after[1])&&!/^(dollars?|bucks|cents?|in|into|to|for|on|at|and|under|with)\b/i.test(after[1])?cbCap(after[1]).slice(0,80):'';
}
const CB_ASKING=/^\W*(?:(?:hey|um+|uh+|so|ok(?:ay)?|well|and|yeah|coach)[\s,]+)*(how|can i|could i|should|do i|does|did i|what|when|is it|is this|am i|if|would|will|where|which|why)\b/i;
function cbIsLog(t){
  if(!cbNums(t).some(n=>n.kind==='money'||n.kind==='plain'))return /\b(log|record)\b/i.test(t)&&!CB_ASKING.test(t);
  if(CB_ASKING.test(t)||/\b(want|need|trying|like|going|plan(ning)?|hope|hoping) to (buy|save|spend|get|pay)\b|\ba month\b|\bper month\b/i.test(t))return false;
  return /\b(log|add|record|enter|put|track)\b/i.test(t)||/\bi(?:'ve|’ve| have)?(?: just| also| only)? (spent|paid|bought|saved|invested|got|grabbed)\b/i.test(t)||/^\W*(just )?(spent|paid|bought)\b/i.test(t);
}
/* where it goes when no bucket was said: the same place as last time, or a word like groceries. Otherwise ask. */
function cbGuess(name,tag){
  const k=tagKey(tag),n=nameKey(name),l=Object.values(state.expenses).sort((a,b)=>(b.created||0)-(a.created||0));
  const e=(n&&l.find(e=>nameKey(e.name)===n))||(k&&l.find(e=>tagKey(e.tag)===k));
  return e?grp(e):guessPay(name)||NEED_WORDS.test(name+' | '+tag)?'fixed':'';
}
function cbLog(t,had){
  const d={...(had||{})};
  if(!had){
    const all=cbNums(t).filter(n=>n.kind==='money'||n.kind==='plain'),sure=all.filter(n=>n.sure),l=sure.length?sure:all;
    if(l.length>1)return{a:'One at a time, please.',p:['I heard more than one amount, so I didn’t log anything. Tell me the first one on its own.']};
    d.cents=l.length?l[0].v:0;d.tag=cbTag(t);d.name=cbName(t);d.date=cbDate(t);d.g=cbBucket(t.replace(/\b(?:hash\s?tag|tag|#).*$/i,''))||cbBucket(t);
    const goal=(d.g==='save'||/\b(toward|goal)\b/i.test(t))&&cbGoal(t);if(goal){d.goal=goal.id;d.g='save';if(!d.name||nameKey(goal.name).includes(nameKey(d.name)))d.name=goal.name}
    d.shared=!solo()&&/\b(shared|together|split|both of us|our)\b/i.test(t);
  }else if(!d.cents)d.cents=cbSort(t,'price').amount||0;
  else d.g=cbBucket(t)||(/\bneed|bill|essential/i.test(t)?'fixed':/\bfun|want|spend/i.test(t)?'spend':'');
  if(!d.g)d.g=cbGuess(d.name,d.tag);
  if(!(d.cents>0))return{a:'How much was it?',p:[],ctx:{k:'log',d}};
  if(d.cents>1e10)return{a:'That amount is too big to log.',p:['Say it again, or type it.']};
  if(!d.g)return{a:'Is '+fmt(d.cents)+(d.name?' for '+d.name:'')+' a fixed cost or spending?',p:['Fixed costs are things you need, like bills and groceries. Spending is everything extra.'],ctx:{k:'log',d},btns:[['Fixed cost','Fixed cost'],['Spending','Spending']]};
  if(stillLoading())return{a:'Your budget is still loading.',p:['I didn’t log anything. Try again in a moment.']};
  const B=GROUPS.find(g=>g.k===d.g),e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:(d.name||d.tag||B.n).slice(0,80),cents:d.cents,group:d.g,who:fixWho(d.shared?'shared':myPerson().id),date:d.date,created:Date.now()};
  setGroup(e,d.g);if(d.tag)e.tag=d.tag;if(d.goal)e.goal=d.goal;stampSplit(e);setPay(e,guessPay(e.name));addExpense(e);
  const sc=cbMe(),left=budgetOf(B,sc)-monthData(e.date.slice(0,7),sc).tot[d.g],day=e.date===ymd(new Date())?'':' for '+dayLabel(e.date);
  return{a:'Logged '+fmt(e.cents)+' in '+B.n+(e.tag?', tagged '+e.tag:'')+'.',p:['Saved as '+e.name+day+(e.who==='shared'?', shared':'')+'.'+(goalNote(e)?goalNote(e).replace(/^\./,'').replace(/%$/,'%.'):''),...(d.g==='fixed'||d.g==='spend'?budgetOf(B,sc)>0?[left>=0?'You have '+fmt(left)+' left in '+B.n+(e.date.slice(0,7)===ym(new Date())?' this month.':' that month.'):B.n+' is now '+fmt(-left)+' over budget.']:[]:[])],undo:e.id};
}

/* ---------- questions ---------- */
/* repeating expenses still to come this month */
function cbComing(sc){
  const t=ymd(new Date()),end=t.slice(0,8)+'31',skip=state.cfg.billSkip||[];let c=0;const names=[];
  for(const b of bills()){if(b.off||(b.group!=='fixed'&&b.group!=='spend'))continue;
    for(const{id,date}of billTimes(b)){if(date>end)break;if(date<=t||state.expenses[id]||skip.includes(id))continue;
      const x=amt(stampSplit({who:fixWho(b.who),cents:b.cents},b.pcts),sc);if(x>0){c+=x;if(!names.includes(b.name))names.push(b.name)}}}
  return{c,names};
}
function cbLeft(t){
  const sc=cbMe(),inc=income(sc),key=ym(new Date()),{tot}=monthData(key,sc),n=new Date(),days=new Date(n.getFullYear(),n.getMonth()+1,0).getDate()-n.getDate()+1;
  if(!(inc>0))return{a:'I need your monthly income first.',p:['Add it in Settings, under People, and I can tell you what’s left.']};
  const row=GROUPS.map(g=>({g,b:budgetOf(g,sc),x:tot[g.k],l:budgetOf(g,sc)-tot[g.k]})),one=cbBucket(t),say=r=>r.l>=0?fmt(r.l)+' left of '+fmt(r.b):r.g.k==='save'||r.g.k==='invest'?fmt(-r.l)+' more than planned, which is a win':fmt(-r.l)+' over your '+fmt(r.b)+' budget';
  const out=cbComing(sc),used='Monthly income '+fmt(inc)+'. Logged this month: '+row.map(r=>r.g.n+' '+fmt(r.x)).join(', ')+'.'+(solo()?'':' Only your part of shared expenses is counted.'),sp=row.find(r=>r.g.k==='spend');
  const per=sp.l>0?'That’s about '+cbD(sp.l/days)+' a day of Spending for the '+days+' day'+(days===1?'':'s')+' left, counting today.':'';
  const due=out.c>0?'Still to come this month: '+fmt(out.c)+' for '+out.names.slice(0,3).join(', ')+(out.names.length>3?' and more':'')+'.':'';
  if(one){const r=row.find(r=>r.g.k===one);return{a:r.g.n+': '+say(r)+'.',p:[one==='spend'?per:'',one==='fixed'||one==='spend'?due:''].filter(Boolean),used}}
  const all=row.reduce((s,r)=>s+r.l,0);
  return{a:all>=0?'You have '+fmt(all)+' left of this month’s '+fmt(inc)+'.':'You’re '+fmt(-all)+' past this month’s '+fmt(inc)+'.',p:[...row.map(r=>r.g.n+': '+say(r)+'.'),due,per].filter(Boolean),brief:'That includes '+(sp.l>=0?fmt(sp.l)+' for Spending':'Spending, which is '+fmt(-sp.l)+' over')+'.'+(due?' '+due:''),used};
}
function cbSpent(t){
  const sc=cbMe(),now=new Date(),last=/\blast month\b/i.test(t),key=ym(new Date(now.getFullYear(),now.getMonth()-(last?1:0),1)),when=last?'last month':'this month',{list,tot}=monthData(key,sc);
  const m=/\b(?:on|for|at)\s+(?:the |my )?([a-z][a-z'’& -]*?)(?=\s+(?:this|last|in|so far|month)\b|[?.,!]|\s*$)/i.exec(t),b=m&&cbBucket(m[1]);
  if(m&&!b){const k=tagKey(m[1]),n=nameKey(m[1]),hit=list.filter(e=>tagKey(e.tag)===k||(n&&nameKey(e.name).includes(n))),s=hit.reduce((x,e)=>x+amt(e,sc),0);
    return hit.length?{a:'You’ve spent '+fmt(s)+' on '+m[1].trim()+' '+when+'.',p:['That’s '+hit.length+(hit.length===1?' purchase.':' purchases.')],used:hit.slice(0,8).map(e=>e.name+' '+fmt(amt(e,sc))).join(', ')+(hit.length>8?' and '+(hit.length-8)+' more':'')+'.'}
      :{a:'I don’t see anything for '+m[1].trim()+' '+when+'.',p:['I look for that word in the name and the tag.']}}
  if(b)return{a:'You’ve put '+fmt(tot[b])+' in '+GROUPS.find(g=>g.k===b).n+' '+when+'.',p:[]};
  return{a:'You’ve spent '+fmt(tot.fixed+tot.spend)+' '+when+'.',p:['Fixed costs '+fmt(tot.fixed)+' and Spending '+fmt(tot.spend)+'.']};
}
/* the emergency fund comes first */
function cbCushion(){
  if(!fReady())return'';const d=fieldData();
  return d.S.first.done?'':d.g?'Your emergency fund is at '+cbD(d.saved)+'. I’d get that to $1,000 first, so a surprise doesn’t end up on a card.':'I don’t see an emergency fund yet. I’d put away the first $1,000 for that before this.';
}
const CB_THING=/\b(?:sav(?:e|ing)(?: up)?(?: money)? for|buy(?:ing)?|get(?:ting)?|afford|pay(?:ing)? for)\s+(?:(?:a|an|the|my|this|that|some|our)\s+)?(?:(?:new|used|brand new)\s+)?((?:\d{4} )?[a-z][a-z' -]*?)(?=\s+(?:for|that|which|in|if|at|by|with|when|it|on|and|costs?|worth|is|down)\b|[?.,!$]|\s+\$?\d|\s*$)/i;
function cbSave(t,had){
  const s=cbSort(t,had&&had.ask),c={...(had||{})};delete c.ask;
  if(!had||!c.what){const m=CB_THING.exec(t);c.what=m?m[1].trim().replace(/^new /i,''):/\b(car|truck|suv|vehicle)\b/i.test(t)?'car':'it';const g=cbGoal(c.what);if(g)c.goal=g.id}
  const G=c.goal&&state.goals[c.goal];
  if(s.saved!==undefined)c.saved=s.saved;if(s.monthly!==undefined)c.monthly=s.monthly;if(s.term)c.term=s.term;
  if(s.down!==undefined){c.price=s.down;c.isDown=true}else if(s.amount!==undefined){if(had&&had.ask==='monthly')c.monthly=s.amount;else{c.price=s.amount;c.isDown=false}}
  const price=c.price||(G&&G.target)||0,the=c.what==='it'?'it':'the '+c.what;
  if(!(price>0))return{a:'How much does '+the+' cost?',p:['If you’d get a loan, tell me the down payment instead.'],ctx:{k:'save',c:{...c,ask:'price'}}};
  const sc=cbMe(),B=GROUPS.find(g=>g.k==='save'),bud=budgetOf(B,sc),n=new Date(),done=[1,2,3].map(b=>monthData(ym(new Date(n.getFullYear(),n.getMonth()-b,1)),sc)).filter(m=>m.list.length),avg=done.length?Math.round(done.reduce((x,m)=>x+m.tot.save,0)/done.length):0;
  const saved=c.saved!==undefined?c.saved:G?gSaved(G):0,need=Math.max(0,price-saved),mo=c.monthly||bud,ctx={k:'save',c},label=cbD(price)+(c.isDown?' down payment':'');
  const used='Target '+cbD(price)+'. Already saved '+cbD(saved)+(c.saved===undefined&&G?' in your '+G.name+' goal':c.saved===undefined?' (tell me if you have some)':'')+'. Savings budget '+cbD(bud)+' a month.'+(done.length?' You put away '+cbD(avg)+' a month on average over the last '+(done.length===1?'full month':done.length+' full months')+'.':'');
  if(!need)return{a:'You already have enough for '+the+'.',p:['That’s '+cbD(saved)+' toward '+label+'.'],used,ctx};
  const btn=!G&&c.what!=='it'?{act:{t:'Start a '+cbD(price)+' '+c.what+' goal',f:()=>cbStart(c.what+(c.isDown?' down payment':''),price,saved)}}:{};
  const cush=cbCushion(),more=done.length&&!c.monthly&&avg<bud*.8?avg>0?'Lately you’ve put away about '+cbD(avg)+' a month, not '+cbD(bud)+'. At that pace it’s '+cbMonths(Math.ceil(need/avg))+'.':'You haven’t logged any savings lately, so this counts on starting now.':'';
  if(c.term){const per=Math.ceil(need/c.term);return{a:'You’d need to save '+cbD(per)+' a month to have '+label+' in '+cbMonths(Math.round(c.term))+'.',p:[bud>0?per<=bud?'That fits in your '+cbD(bud)+' Savings budget, with '+cbD(bud-per)+' left for other goals.':'That’s '+cbD(per-bud)+' a month more than your '+cbD(bud)+' Savings budget. At '+cbD(bud)+' a month it takes '+cbMonths(Math.ceil(need/bud))+'.':'',cush].filter(Boolean),used,ctx,...btn}}
  if(!(mo>0))return{a:'How much could you put away each month?',p:['I don’t see a Savings budget to go by yet.'],ctx:{k:'save',c:{...c,ask:'monthly'}}};
  const N=Math.ceil(need/mo),half=Math.max(1,Math.ceil(N/2));
  return{a:'About '+cbMonths(N)+', so around '+cbWhen(N)+'.',p:['That’s '+cbD(need)+' to go'+(saved?' after the '+cbD(saved)+' you have':'')+', at '+cbD(mo)+' a month'+(c.monthly?'.':', your whole Savings budget.'),more,N>3?'To get there in '+cbMonths(half)+', you’d save '+cbD(Math.ceil(need/half))+' a month.':'',cush].filter(Boolean),used,ctx,...btn};
}
function cbStart(name,target,saved){
  if(stillLoading())return null;
  const g={id:'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:cbCap(name).slice(0,80),target,saved:saved||0,date:'',who:myPerson().id,created:Date.now()};
  state.goals[g.id]=g;persistGoal(g);render();
  return{ok:g.name+' goal started',undo:()=>{delete state.goals[g.id];removeGoal(g.id);render()}};
}
/* the last rent that was logged */
function cbRent(){const sc=cbMe(),e=Object.values(state.expenses).filter(e=>/\brent\b/i.test(e.name||'')&&!/car|rental/i.test(e.name)&&inScope(e,sc)).sort((a,b)=>b.date.localeCompare(a.date))[0];return e?amt(e,sc):0}
/* both paths month by month. Whoever pays less that month invests the difference, so the two are compared fairly. */
function cbHome(H,years){
  const Y=CB_HOME,loan=Math.max(0,H.price-H.down),r=H.rate/1200,pay=loan?r?loan*r/(1-Math.pow(1+r,-360)):loan/360:0,i=Math.pow(1+Y.inv/100,1/12)-1;
  let bal=loan,own=0,rent=H.down+H.price*Y.buy/100,first=0,even=0;const at={};
  for(let m=1;m<=360;m++){
    const y=Math.floor((m-1)/12),v=H.price*Math.pow(1+Y.grow/100,y),pmi=bal>H.price*.8?loan*Y.pmi/1200:0,cost=pay+v*(Y.tax+Y.ins+Y.fix)/1200+pmi,rt=H.rent*Math.pow(1+Y.rentUp/100,y);
    if(m===1)first=cost;own*=1+i;rent*=1+i;if(cost>rt)rent+=cost-rt;else own+=rt-cost;bal=Math.max(0,bal*(1+r)-pay);
    if(m%12===0){const n=m/12,worth=H.price*Math.pow(1+Y.grow/100,n)*(1-Y.sell/100)-bal+own;at[n]=worth-rent;if(!even&&worth>=rent)even=n}
  }
  return{pay,first,even,diff:at[Math.min(30,Math.max(1,Math.round(years)))]};
}
function cbHouse(t,had){
  const c={...(had||{})},s=cbSort(t,c.ask),ask=c.ask;delete c.ask;
  if(s.rent!==undefined)c.rent=s.rent;if(s.down!==undefined){c.down=s.down;delete c.downPct}if(s.downPct!==undefined){c.downPct=s.downPct;delete c.down}
  if(s.rate!==undefined&&s.rate>0&&s.rate<25)c.rate=s.rate;if(s.years)c.years=s.years;if(s.saved!==undefined&&ask==='down')c.down=s.saved;
  if(ask==='rent'&&s.monthly!==undefined)c.rent=s.monthly;else if(s.monthly!==undefined&&c.rent===undefined)c.rent=s.monthly;
  if(s.amount!==undefined){if(ask==='rent'&&s.rent===undefined&&s.monthly===undefined)c.rent=s.amount;else if(ask==='down')c.down=s.amount;else if(ask==='price'||s.amount>=2000000||!c.price)c.price=s.amount}
  if(ask==='down'&&/\b(nothing|none|zero|no)\b/i.test(t)&&s.amount===undefined)c.down=0;
  if(!(c.price>0))return{a:'What’s the price of the house?',p:['Then I’ll compare it with your rent.'],ctx:{k:'house',c:{...c,ask:'price'}}};
  const seen=cbRent();if(c.rent===undefined&&seen)c.rent=seen,c.seen=true;
  if(!(c.rent>0))return{a:'How much is your rent each month?',p:['I didn’t find rent in what you’ve logged.'],ctx:{k:'house',c:{...c,ask:'rent'}}};
  if(c.down===undefined&&c.downPct===undefined)return{a:'How much could you put down?',p:['An amount like $40,000, or a percentage like 10 percent.'],ctx:{k:'house',c:{...c,ask:'down'}}};
  const down=Math.min(c.price,c.down!==undefined?c.down:Math.round(c.price*c.downPct/100)),rate=c.rate||CB_RATE.pct,years=Math.min(30,Math.max(1,c.years||CB_HOME.years)),R=cbHome({price:c.price,down,rent:c.rent,rate},years),inc=income(cbMe()),buy=R.diff>=0,share=inc>0?Math.round(R.first/inc*100):0,upfront=down+c.price*CB_HOME.buy/100,cush=cbCushion();
  const steep=share>=40,close=Math.abs(R.diff)<c.price*.02;
  return{a:close?'It’s close to a tie if you stay '+cbMonths(years*12)+'.':(buy?'Buying':'Renting')+' comes out ahead if you stay '+cbMonths(years*12)+', by about '+cbD(Math.round(Math.abs(R.diff)/100000)*100000)+'.',
    p:[R.even?R.even===1?'On these numbers buying is ahead from the first year.':'Buying starts to win if you stay about '+R.even+' years or longer.':'On these numbers, renting stays ahead for 30 years.',
      'Owning would cost about '+cbD(R.first)+' a month at first, with taxes, insurance and upkeep. Your rent is '+cbD(c.rent)+(c.seen?', from what you logged':'')+'.',
      share?steep?'That’s '+share+'% of the '+cbD(inc)+' monthly income in Sown. That’s a stretch'+(buy?', even if buying wins on paper.':'.'):'That’s '+share+'% of the '+cbD(inc)+' monthly income in Sown.':'',
      'You’d need about '+cbD(upfront)+' up front, including closing costs.',cush].filter(Boolean),brief:(steep?'But owning would take '+share+'% of your monthly income, which is a stretch.':R.even>1?'Buying starts to win if you stay about '+R.even+' years or longer.':''),
    used:'Price '+cbD(c.price)+', '+cbD(down)+' down, 30-year loan at '+rate+'%'+(c.rate?'':' (the US average on '+CB_RATE.on+')')+'. Loan payment '+cbD(R.pay)+'. My guesses each year: property tax '+CB_HOME.tax+'%, insurance '+CB_HOME.ins+'%, upkeep '+CB_HOME.fix+'%, home value up '+CB_HOME.grow+'%, rent up '+CB_HOME.rentUp+'%, savings growing '+CB_HOME.inv+'%. Closing costs '+CB_HOME.buy+'% to buy and '+CB_HOME.sell+'% to sell. Under 20% down adds mortgage insurance. Tax breaks aren’t counted. Your area can be very different, so get real quotes.',
    ctx:{k:'house',c},btns:[['What if I stay '+(years===10?5:10)+' years?','What if I stay '+(years===10?5:10)+' years?'],...(c.rate?[]:[['What if the rate is 6%?','What if the rate is 6%?']])]};
}
function cbNext(){
  if(!fReady())return{a:'Your budget is still loading.',p:['Try again in a moment.']};
  const d=fieldData(),s=d.cur;if(!s)return{a:'You’ve finished every step in Your field.',p:[]};
  if(s.k==='harvest')return{a:'You’re at the last step in Your field.',p:[s.s+'.']};
  const n=d.L.indexOf(s)+1;
  return{a:'Next up: '+s.n+'.',p:['That’s step '+n+' of '+d.L.length+' in Your field, so extra money goes there first.',s.t,s.k==='debt'&&d.owed?'You owe '+fmt(d.owed)+' in all.':s.k==='first'?'You have '+fmt(d.saved)+' so far.':s.k==='full'&&d.full?'You have '+fmt(d.saved)+' of about '+cbD(d.full)+'.':''].filter(Boolean),used:'The order of steps in Your field on the Plan tab.'};
}
function cbAfford(t,had){
  const s=cbSort(t),c=had&&had.price&&!s.amount?had.price:s.amount,m=CB_THING.exec(t),what=(had&&had.what)||(m?m[1].trim():'it');
  if(!(c>0))return{a:'How much does it cost?',p:[],ctx:{k:'afford',c:{what}}};
  const sc=cbMe(),B=GROUPS.find(g=>g.k==='spend'),b=budgetOf(B,sc),l=b-monthData(ym(new Date()),sc).tot.spend,used='Spending budget '+fmt(b)+', '+fmt(b-l)+' used this month.';
  if(!(b>0))return{a:'I need your monthly income first.',p:['Add it in Settings, under People.']};
  return c<=l?{a:'Yes, it fits this month.',p:[fmt(c)+' would leave '+fmt(l-c)+' in Spending until the 1st.'],used}:{a:'Not from this month’s Spending.',p:['It’s '+fmt(c)+' and you have '+(l>0?fmt(l)+' left':'nothing left')+' in Spending. You could save up for it instead.'],used,btns:[['How long would it take to save?','How long would it take to save '+cbD(c)+' for '+(what==='it'?'it':'the '+what)+'?']]};
}
/* what is still owed, for one payoff or all of them */
function cbOwe(t){
  const l=Object.values(state.payoffs).filter(p=>p.total>0&&(solo()||p.who===myPerson().id||p.who==='shared')&&leftOf(p)>0),w=t.toLowerCase(),one=l.filter(p=>nameKey(p.name).split(' ').some(x=>x.length>2&&!/^(loan|card|the|my)$/.test(x)&&new RegExp('\\b'+cbEsc(x)+'\\b').test(w))),L=one.length?one:l;
  if(!l.length)return{a:'I don’t see any debt in Payoffs.',p:['Add what you owe on the Plan tab and I can count it.']};
  return{a:'You owe '+fmt(L.reduce((x,p)=>x+leftOf(p),0))+(L.length===1?' on '+L[0].name:' in all')+'.',p:L.length>1?L.map(p=>p.name+': '+fmt(leftOf(p))+'.'):[],used:'Payoffs on the Plan tab.'};
}
const cbHelp=()=>({a:'I can’t answer that one yet.',p:['This test version knows a few things: what’s left in your budget, what you’ve spent, how long to save for something, renting or buying, where extra money goes, and logging a purchase. You can also ask for advice on debt, an emergency fund, spending less, cars, raises or investing.'],btns:[['How am I doing?','How am I doing?']]});
function coachReply(text,ctx){
  const t=cbWords(String(text||'').replace(/[’‘]/g,"'").replace(/\b40[13]\s?\(?k\)?/gi,'retirement account').trim()).slice(0,500),k=ctx&&ctx.k,ask=ctx&&ctx.c&&ctx.c.ask;
  if(!t)return cbHelp();
  if(/^\W*(never ?mind|cancel|forget it|stop)\b/i.test(t))return{a:'Okay.',p:[]};
  if(/^\W*(?:no,? |wait,? |please )*(undo|take (that|it) back|delete (that|it)|remove (that|it))\b/i.test(t))return{undoLast:true};
  if(/\bgot paid\b|\bpay ?check\b/i.test(t)&&!CB_ASKING.test(t))return{a:'I can only log money going out so far.',p:['Nothing was logged. You can change your income in Settings, under People.']};
  if(cbIsLog(t)&&!(ask&&!/\b(log|record|spent|paid)\b/i.test(t)))return cbLog(t);
  const q=CB_ASKING.test(t),hs=/\b(house|home|condo|townhouse|mortgage)\b/i.test(t)&&/\b(buy|buying|rent|renting|own|mortgage|afford)\b/i.test(t);
  if(k==='log'&&!q)return cbLog(t,ctx.d);
  if(!ask||q){const v=coachAdvice(t);if(v)return v}
  if(/\bsav(e|ing)\b/i.test(t)&&/\b(how (long|much)|when|save for|save up)\b/i.test(t)&&!/\b(left|remaining)\b/i.test(t)&&!(hs&&/\brent/i.test(t)))return cbSave(t,/\bfor\b/i.test(t)||!k||k!=='save'?undefined:ctx.c);
  if(hs||/\brent(ing)?\b.*\bbuy|\bbuy.*\brent(ing)?\b/i.test(t))return cbHouse(t,k==='house'?ctx.c:undefined);
  if(/\b(stocks?|crypto|bitcoin|ethereum|shares|etfs?|index funds?|coins?|options)\b/i.test(t)&&/\b(buy|which|pick|best|should|invest|good)\b/i.test(t))return{a:'I can’t pick investments for you.',p:['That’s a question for a licensed adviser. I can tell you which money step comes next for you.'],btns:[['What’s my next step?','Where should my extra money go?']]};
  if(/\b(left|remaining|still have|have.*budget|budget.*have)\b/i.test(t)&&/\b(budget|month|spend(ing)?|sav(e|ings)|invest(ing)?|fixed|money|left)\b/i.test(t)&&!/\b(debt|loan|owe)\b/i.test(t))return cbLeft(t);
  if(/\b(how much|what)\b.*\b(spent|spend|(did|have) i put)\b/i.test(t)&&!/\bcan i\b/i.test(t))return cbSpent(t);
  if(/\b(owe|debts?)\b|\b(left|remaining)\b.*\b(loan|card|payoff)\b/i.test(t)&&/\b(how much|what|total)\b/i.test(t))return cbOwe(t);
  if(/\bhow much can i (still )?spend\b/i.test(t)&&!cbNums(t).length)return cbLeft('spending');
  if(/\bretir/i.test(t))return cbHelp();
  if(/\b(want|like|hoping|trying|plan(ning)?|going) to (buy|get|save)\b|\bsaving( up)? for\b/i.test(t))return cbSave(t);
  if(/\b(extra|leftover|left over|bonus|next step|pay (off|down)|first|priorit)/i.test(t)&&q)return cbNext();
  if(/\bhow long|when (can|could|will) i\b/i.test(t)&&!(k==='house'))return cbSave(t,k==='save'?ctx.c:undefined);
  if(/\bafford|\b(should|can|could) i (buy|get|spend)\b/i.test(t))return/\b(car|truck|suv)\b/i.test(t)&&!cbNums(t).some(n=>n.v<100000&&n.kind==='money')?cbSave(t):cbAfford(t);
  if(k&&(cbNums(t).length||/\b(nothing|none|zero)\b/i.test(t)))return k==='house'?cbHouse(t,ctx.c):k==='save'?cbSave(t,ctx.c):k==='afford'?cbAfford(t,ctx.c):cbHelp();
  return{...cbHelp(),ctx};
}
