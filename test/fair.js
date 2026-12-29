/* How people sharing a budget split what they buy together: evenly, by income, or their own percentages.
   The choice is saved in the budget (cfg.share). Each shared expense keeps the split it was logged with (e.pcts), so changing
   the choice later never rewrites the past unless they ask for it. */
const evenPct=ids=>roundPct(ids.map(()=>1));
/* whole percentages that always add up to 100 */
function roundPct(w){
  const t=w.reduce((a,b)=>a+b,0);if(!(t>0))return null;
  const raw=w.map(x=>x*100/t),out=raw.map(Math.floor);let left=100-out.reduce((a,b)=>a+b,0);
  raw.map((x,i)=>[x-out[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]).slice(0,left).forEach(([,i])=>{out[i]++});return out;
}
const shareMode=()=>{const m=(state.cfg.share||{}).mode;return solo()?'even':m==='income'||m==='custom'?m:'even'};
/* the split new shared expenses get: {person id: percent}, or null for even */
function shareNow(){
  const P=people(),m=shareMode();let w=null;
  if(m==='income')w=P.map(p=>Math.max(0,p.income||0));
  if(m==='custom'){const c=(state.cfg.share||{}).pct||{};if(P.every(p=>typeof c[p.id]==='number'))w=P.map(p=>Math.max(0,c[p.id]))}
  const r=w&&roundPct(w);return r?cleanPct(Object.fromEntries(P.map((p,i)=>[p.id,r[i]]))):null;
}
/* an even split is stored as nothing at all, the way it always was */
const cleanPct=o=>{const k=Object.keys(o||{});if(!k.length)return null;const e=evenPct(k);return k.every((x,i)=>o[x]===e[i])||(k.length===2&&o[k[0]]===50)?null:o};
const pctText=o=>people().map(p=>p.name+' '+(o?(o[p.id]||0):evenPct(people())[people().indexOf(p)])+'%').join(' \u00b7 ');
const togName=()=>{const s=shareNow();return s?'Together ('+people().map(p=>p.name+' '+(s[p.id]||0)+'%').join(', ')+')':'Together (split evenly)'};
/* puts the split on an expense; own = a split chosen just for this one */
function stampSplit(e,own){
  if(e.who!=='shared'){delete e.split;delete e.pcts;return e}
  e.split=people().map(p=>p.id);const s=own===undefined?shareNow():cleanPct(own);
  if(s)e.pcts=s;else delete e.pcts;return e;
}
/* this person's cents of a shared expense; the parts always add up to the whole */
function sharePart(e,ids,sc){
  const w=ids.map(x=>Math.max(0,+e.pcts[x]||0)),t=w.reduce((a,b)=>a+b,0);if(!(t>0))return null;
  let c=0,prev=0;for(let i=0;i<ids.length;i++){c+=w[i];const to=Math.round(e.cents*c/t);if(ids[i]===sc)return to-prev;prev=to}return 0;
}

/* ---------- the control: a slider for two people, boxes for more ---------- */
function splitControl(get,changed,cents){
  const P=people(),box=h('div',{class:'fairctl'});let v={...(get()||Object.fromEntries(P.map((p,i)=>[p.id,evenPct(P)[i]])))};
  const money=()=>{const c=cents?cents():0;return c>0?c:0};
  if(P.length===2){
    const [a,b]=P,s=h('input',{type:'range',min:'0',max:'100',step:'5',value:String(v[a.id]||0),'aria-label':a.name+'\u2019s share, percent'}),l=h('div',{class:'fairnames'});
    const draw=()=>{const x=+s.value,c=money(),y=Math.round(c*x/100);v={[a.id]:x,[b.id]:100-x};s.setAttribute('aria-valuetext',a.name+' '+x+' percent, '+b.name+' '+(100-x)+' percent');
      l.replaceChildren(...[[a,x,y],[b,100-x,c-y]].map(([p,q,m])=>h('div',{},h('b',{},p.name+' '+q+'%'),c?h('span',{},fmt(m)):null)))};
    s.addEventListener('input',()=>{draw();changed(v,false)});s.addEventListener('change',()=>changed(v,true));draw();box.append(l,s);box.redraw=draw;
  }else{
    const tot=h('div',{class:'ptot'}),I=P.map(p=>h('input',{inputmode:'numeric',value:String(v[p.id]||0),'aria-label':p.name+'\u2019s share, percent'}));
    const draw=()=>{const n=I.map(i=>parseFloat(i.value)),t=n.reduce((x,y)=>x+(isFinite(y)&&y>=0?y:NaN),0),ok=Math.abs(t-100)<1e-6&&n.every(Number.isInteger);tot.className='ptot '+(ok?'ok':'over');tot.textContent=ok?'Total 100% \u2713':'Must add up to 100%';if(ok)v=Object.fromEntries(P.map((p,i)=>[p.id,n[i]]));return ok};
    I.forEach(i=>{i.addEventListener('input',()=>{changed(draw()?v:null,false)});i.addEventListener('change',()=>{if(draw())changed(v,true)})});draw();
    box.append(...P.map((p,i)=>h('div',{class:'prow'},h('span',{},p.name),I[i])),tot);box.redraw=()=>{};
  }
  return box;
}
/* a line under any "spent by" choice: how this one is split, with a way to change just this one */
function splitLine(sel,cents,start){
  const box=h('div',{class:'fairline full'});let own=start,open=false,bad=false,ctl=null;
  const draw=()=>{
    const on=sel.value==='shared'&&!solo();box.hidden=!on;if(!on){box.replaceChildren();open=false;return}
    const now=own===undefined?shareNow():own,txt=h('span',{},pctText(now));
    if(!open){box.replaceChildren(txt,h('button',{type:'button',class:'link',onclick:()=>{open=true;draw()}},'Change split'));return}
    ctl=splitControl(()=>now,x=>{bad=!x;if(x)own=x},cents);
    box.replaceChildren(h('div',{class:'lbl'},'Split for this one'),ctl);
  };
  sel.addEventListener('change',draw);draw();
  return{el:box,draw,redraw:()=>{if(open&&ctl)ctl.redraw()},own:()=>own,bad:()=>!box.hidden&&bad,reset:()=>{own=undefined;open=false;bad=false;draw()}};
}

/* ---------- settings ---------- */
let fairSig='';
function monthShared(){const k=ym(new Date()),s=JSON.stringify(shareNow());return Object.values(state.expenses).filter(e=>e.who==='shared'&&e.date&&e.date.startsWith(k)&&JSON.stringify(e.pcts||null)!==s)}
function setShare(o){fairSig='';setCfg({share:o})}
function renderFair(){
  const box=$('faircard');if(!box)return;
  if(solo()){box.replaceChildren();fairSig='';return}
  const P=people(),m=shareMode(),s=shareNow(),late=monthShared(),sig=JSON.stringify([P.map(p=>[p.id,p.name,p.income]),state.cfg.share||0,late.length]);
  if(sig===fairSig||box.contains(document.activeElement)&&document.activeElement.type!=='button')return;fairSig=sig;
  const opt=(k,n,d)=>h('button',{type:'button',class:'fairopt'+(m===k?' on':''),'aria-pressed':String(m===k),onclick:()=>{
    if(k===m)return;const pct=(state.cfg.share||{}).pct||shareNow()||Object.fromEntries(P.map((p,i)=>[p.id,evenPct(P)[i]]));setShare({mode:k,pct})}},h('b',{},n),h('span',{},d));
  const noInc=!P.some(p=>p.income>0),inc=roundPct(P.map(p=>p.income||0));
  box.replaceChildren(...[h('div',{class:'lbl'},'Splitting shared expenses'),h('div',{class:'hint',style:'margin:6px 0 10px'},'When you log something as Together, this decides how much of it counts toward each person.'),
    opt('even','Evenly','Everyone pays the same'),
    opt('income','By income',noInc?'Add your incomes in People first':P.map((p,i)=>p.name+' '+inc[i]+'%').join(' \u00b7 ')+', and it follows your incomes'),
    opt('custom','Your own split',m==='custom'?(state.cfg.people.length>2?'Type each share':'Drag to set it'):'Like 70/30 or 60/40'),
    m==='custom'?splitControl(()=>s,(v,done)=>{if(v&&done)setShare({mode:'custom',pct:v})}):null,
    h('div',{class:'fairex'},'A $100 dinner: '+P.map(p=>p.name+' '+fmt(((s?s[p.id]:evenPct(P)[P.indexOf(p)])||0)*100)).join(' \u00b7 ')),
    h('div',{class:'hint'},'This is for new expenses. You can also change the split on any single expense.'),
    late.length?h('button',{type:'button',class:'txtb gwide',style:'margin-top:10px',onclick:()=>askConfirm('Use this split for this month too?','This changes '+late.length+(late.length===1?' shared expense':' shared expenses')+' you already logged this month. Earlier months stay as they are.',()=>{
      monthShared().forEach(e=>{const n=stampSplit({...e});state.expenses[e.id]=n;persistExp(n)});fairSig='';render();toast('This month now uses your split')})},'Apply to this month\u2019s '+late.length+' shared'):null].filter(Boolean));
}
