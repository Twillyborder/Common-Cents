/* Credit score tracker. People type in a score from any free app; nothing is pulled from a credit bureau.
   Scores live in the person's own private budget (settings record "credit"), so people they share a budget with can't see them. */
const CS={list:[],remind:true,ready:false,key:'',saving:false};
const CSRC=['Credit Karma, TransUnion','Credit Karma, Equifax','Experian','myFICO','Bank or card app','Other'];
const CBAND=[[800,'Exceptional',850],[740,'Very good',799],[670,'Good',739],[580,'Fair',669],[300,'Poor',579]];
const bandOf=s=>CBAND.find(b=>s>=b[0]);
const CLS='cc-credit';
const creditHome=()=>{if(DEMO)return'device';if(!backend||localOnly())return started?'device':'';if(!authUser)return'';const p=houseList.find(x=>x.personal&&x.owner===authUser.uid);return p?p.id:''};
const creditDoc=()=>backend.db(CS.key).doc('budgetcfg/credit');
const okEntry=e=>e&&typeof e.d==='string'&&/^\d{4}-\d\d-\d\d$/.test(e.d)&&e.s>=300&&e.s<=850;
const sortCredit=l=>l.filter(okEntry).sort((a,b)=>a.d.localeCompare(b.d)||(a.t||0)-(b.t||0));
function takeCredit(v){CS.list=sortCredit((v&&v.list)||[]);CS.remind=!v||v.remind!==false}
async function readCredit(){
  if(CS.key!=='device'){const s=await creditDoc().get();return s.exists?s.data():null}
  if(DEMO)return CS.demo||(CS.demo=window.CC_DEMO_CREDIT());
  try{return JSON.parse(localStorage.getItem(CLS))}catch(e){return null}
}
async function writeCredit(v){
  if(CS.key!=='device')await creditDoc().set(v);
  else if(DEMO)CS.demo=v;
  else localStorage.setItem(CLS,JSON.stringify(v));
}
/* load once the private budget is known; start over when the account changes */
let creditLoading='';
async function loadCredit(){
  const k=creditHome();
  if(k!==CS.key){Object.assign(CS,{list:[],remind:true,ready:false,key:k})}
  if(!k||CS.ready||creditLoading===k)return;
  creditLoading=k;
  try{const v=await readCredit();if(CS.key===k){takeCredit(v);CS.ready=true}}catch(e){console.error('credit',e.message)}
  creditLoading='';if(CS.ready)renderCredit();
}
/* re-read before saving, so a score added on another phone isn't lost */
async function changeCredit(fn){
  if(CS.saving||!CS.ready)return false;CS.saving=true;let ok=false;const k=CS.key;
  try{const v=await readCredit()||{},n=fn({list:sortCredit(v.list||[]),remind:v.remind!==false});if(k===CS.key){await writeCredit(n);takeCredit(n);ok=true;if(sharingScore())shareScore(true)}}
  catch(e){toast('Could not save that. Check your connection and try again.')}
  CS.saving=false;renderCredit();return ok;
}
/* off unless you turn it on: puts only your latest score where the people in this budget can see it */
const sharingScore=()=>!!authUser&&!!(myPerson()||{}).credit;
function shareScore(on){
  const l=CS.list[CS.list.length-1],c=on&&l?{s:l.s,d:l.d,b:l.b}:null,id=myPerson().id;
  setCfg({people:people().map(p=>p.id===id?{...p,credit:c}:p)});
}
const creditDue=()=>{const l=CS.list[CS.list.length-1];return !!l&&CS.remind&&daysOld(l.d)>=30};

function renderCredit(){
  queueMicrotask(showSample);
  loadCredit();
  renderCreditNudge();
  let box=$('creditcard');
  if(!box){box=h('div',{id:'creditcard'});$('p-rank').append(box)}
  if(typingIn(box))return;
  if(!CS.ready){box.replaceChildren(h('div',{class:'card'},h('div',{class:'hint'},'Loading\u2026')));return}
  const L=CS.list,last=L[L.length-1],same=last?L.filter(e=>e.b===last.b):[],prev=same[same.length-2];
  const today=ymd(new Date());
  const s=h('input',{id:'cr-score',inputmode:'numeric',maxlength:'3',placeholder:'300 to 850',autocomplete:'off'}),d=h('input',{id:'cr-date',type:'date',value:today,max:today});
  const b=h('select',{id:'cr-src'},CSRC.map(x=>h('option',{value:x},x)));b.value=last&&CSRC.includes(last.b)?last.b:CSRC[0];
  const err=h('div',{class:'err',role:'alert'});
  const add=async e=>{e.preventDefault();
    const n=/^\d{3}$/.test(s.value.trim())?+s.value:0;
    if(n<300||n>850){err.textContent='Enter a score from 300 to 850.';return}
    if(!d.value||d.value>today){err.textContent='Choose today or an earlier date.';return}
    blurNow();const x={id:'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),d:d.value,s:n,b:b.value,t:Date.now()};
    // one score per day and source: a new one replaces it
    if(await changeCredit(v=>({...v,list:[...v.list.filter(o=>!(o.d===x.d&&o.b===x.b)),x]})))toast('Score saved');
  };
  const top=last?(()=>{const bd=bandOf(last.s),ch=prev?last.s-prev.s:null;
    return h('div',{class:'card'},h('div',{class:'lbl'},solo()?'Your latest score':myPerson().name+'\u2019s latest score'),
      h('div',{class:'crtop'},h('b',{},String(last.s)),h('span',{},h('b',{},bd[1]),h('small',{},bd[0]+' to '+bd[2]+' on the FICO scale'))),
      h('div',{class:'crbar',role:'img','aria-label':last.s+' on a scale from 300 to 850'},h('i',{style:'left:'+Math.min(98,Math.max(2,(last.s-300)/5.5))+'%'})),
      h('div',{class:'rkscale'},h('span',{},'300'),h('span',{},'850')),
      ch===null?null:h('div',{style:'font-size:15px;margin-top:8px'},ch===0?'No change':h('b',{class:ch>0?'up':'down'},(ch>0?'\u25b2 ':'\u25bc ')+Math.abs(ch)+(Math.abs(ch)===1?' point':' points')),' since '+creditDay(prev.d)),
      h('div',{class:'hint'},last.b+' \u00b7 '+creditDay(last.d)),creditChart(same));
  })():h('div',{class:'card'},h('div',{class:'lbl'},'Credit score'),h('div',{class:'phero'},'See your score move over time'),h('div',{class:'gmute'},'Look up your score in any free app, then add it here once a month.'));
  const form=h('form',{class:'card crform',onsubmit:add},h('div',{class:'lbl'},last?'Add a new score':'Add your first score'),
    h('div',{class:'poprow'},h('div',{},h('label',{for:'cr-score'},'Score'),s),h('div',{},h('label',{for:'cr-date'},'Date'),d)),
    h('label',{for:'cr-src'},'Where it came from'),b,err,h('button',{class:'addbtn'},'Save score'),
    h('div',{class:'hint'},'Apps use different formulas, so scores can differ. Changes only compare scores from the same place.'));
  const rem=h('input',{type:'checkbox',id:'cr-remind',onchange:e=>{const v=e.target.checked;changeCredit(o=>({...o,remind:v}))}});rem.checked=CS.remind;
  const shr=h('input',{type:'checkbox',id:'cr-share',onchange:e=>{shareScore(e.target.checked);toast(e.target.checked?'Your latest score now shows to '+othersIn():'Your score is private again');renderCredit()}});shr.checked=sharingScore();
  const hist=L.length?h('div',{class:'card'},h('label',{class:'pswitch',style:'border:0;padding-top:0'},rem,h('span',{},h('b',{},'Remind me each month'),h('small',{},'Shows a note on your Budget screen 30 days after your last score.'))),
    authUser&&!solo()?h('label',{class:'pswitch'},shr,h('span',{},h('b',{},'Show my score to '+othersIn()),h('small',{},'Off: people in this budget can\u2019t see it. On: your latest score shows on your tab for everyone in this budget.'))):null,
    L.slice().reverse().map(e=>h('div',{class:'prow3'},h('span',{},h('b',{},String(e.s)),h('small',{},creditDay(e.d)+' \u00b7 '+e.b)),
      h('button',{type:'button',class:'ib','aria-label':'Delete score '+e.s+' from '+creditDay(e.d),onclick:async()=>{if(await changeCredit(v=>({...v,list:v.list.filter(o=>o.id!==e.id)})))toast('Score deleted',()=>changeCredit(v=>({...v,list:[...v.list,e]})))}},'\u2715')))):null;
  const rep=h('div',{class:'card'},h('b',{},'Check your reports too'),h('p',{class:'gmute',style:'margin:4px 0 8px'},'Look for accounts you don\u2019t recognize. You can get free reports from Equifax, Experian and TransUnion every week.'),
    h('a',{href:'https://www.annualcreditreport.com',target:'_blank',rel:'noopener noreferrer',class:'crlink'},'Open AnnualCreditReport.com'),
    h('div',{class:'hint'},(sharingScore()&&!solo()?'People in this budget can see your latest score.':'People you share a budget with can\u2019t see your scores unless you choose to show your latest one.')+' Sown does not check your credit.'));
  box.replaceChildren(...[top,form,hist,rep].filter(Boolean));
}
const creditDay=x=>{const [y,m,d]=x.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})};
function creditChart(pts){
  if(pts.length<2)return null;
  pts=pts.slice(-60);
  const W=320,H=130,pl=30,pr=10,pt=12,pb=20,t=pts.map(e=>new Date(e.d+'T12:00').getTime()),v=pts.map(e=>e.s);
  const lo=Math.max(300,Math.floor((Math.min(...v)-10)/20)*20),hi=Math.min(850,Math.ceil((Math.max(...v)+10)/20)*20),span=t[t.length-1]-t[0]||1;
  const X=i=>pl+(t[i]-t[0])/span*(W-pl-pr),Y=n=>pt+(hi-n)/(hi-lo)*(H-pt-pb);
  const mk=(n,a,tx)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',n);Object.entries(a).forEach(([k,x])=>e.setAttribute(k,x));if(tx!=null)e.textContent=tx;return e};
  const svg=mk('svg',{viewBox:'0 0 '+W+' '+H,class:'trendsvg',role:'img','aria-label':'Credit score from '+creditDay(pts[0].d)+' ('+v[0]+') to '+creditDay(pts[pts.length-1].d)+' ('+v[v.length-1]+')'});
  [lo,hi].forEach(n=>svg.append(mk('line',{x1:pl,x2:W-pr,y1:Y(n),y2:Y(n),stroke:'var(--line)'}),mk('text',{x:pl-5,y:Y(n)+4,'font-size':11,'text-anchor':'end',fill:'var(--mute)'},n)));
  svg.append(mk('polyline',{points:pts.map((e,i)=>X(i).toFixed(1)+','+Y(e.s).toFixed(1)).join(' '),fill:'none',stroke:'var(--inv)','stroke-width':3,'stroke-linejoin':'round','stroke-linecap':'round'}));
  pts.forEach((e,i)=>svg.append(mk('circle',{cx:X(i),cy:Y(e.s),r:i===pts.length-1?5:3,fill:'var(--inv)'})));
  const mon=x=>{const [y,m]=x.split('-').map(Number);return monLbl(y+'-'+pad(m))};
  svg.append(mk('text',{x:pl,y:H-4,'font-size':11,fill:'var(--mute)'},mon(pts[0].d)),mk('text',{x:W-pr,y:H-4,'font-size':11,'text-anchor':'end',fill:'var(--mute)'},mon(pts[pts.length-1].d)));
  return svg;
}
function renderCreditNudge(){
  let b=$('credit-nudge');
  if(!b){b=h('div',{id:'credit-nudge',class:'nudge',hidden:''});$('p-budget').querySelector('.tot').before(b)}
  let off='';try{off=localStorage.getItem('cc-credit-off')||''}catch(e){}
  const show=CS.ready&&creditDue()&&off!==ym(new Date());b.hidden=!show;
  if(!show){b.replaceChildren();return}
  b.replaceChildren(h('span',{},'Time to update your credit score.'),h('button',{type:'button',class:'link',onclick:()=>{flowSec.rank='credit';go('rank');render()}},'Update'),
    h('button',{type:'button',class:'ib','aria-label':'Dismiss until next month',onclick:()=>{try{localStorage.setItem('cc-credit-off',ym(new Date()))}catch(e){}CS.list.length&&(b.hidden=true)}},'\u2715'));
}
/* without an account the first screen is drawn before this file loads, so draw once here */
renderCredit();flowApply(page);
