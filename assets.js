/* Assets at market value. Each asset keeps amt (its value today, in dollars), so net worth and rank work as before.
   Extra fields: type, at (day the value was set), hold = [{s:symbol,q:shares,p:price,c:previous close,at}], cash, addr. */
const ATYPES=[
  {k:'cash',ic:'\ud83c\udfe6',n:'Cash',eg:'Checking, savings'},
  {k:'retire',ic:'\ud83c\udf05',n:'Retirement',eg:'401(k), IRA',hold:true},
  {k:'invest',ic:'\ud83d\udcc8',n:'Stocks and funds',eg:'Brokerage account',hold:true},
  {k:'crypto',ic:'\ud83e\ude99',n:'Crypto',eg:'Bitcoin, Ether',hold:true},
  {k:'home',ic:'\ud83c\udfe0',n:'Home',eg:'House, land',old:90},
  {k:'car',ic:'\ud83d\ude97',n:'Vehicle',eg:'Car, boat',old:90},
  {k:'other',ic:'\ud83d\udce6',n:'Other',eg:'Anything of value'}
];
const typeOf=a=>ATYPES.find(t=>t.k===a.type)||(/retire|401|ira\b|pension/i.test(a.name)?ATYPES[1]:/invest|stock|broker/i.test(a.name)?ATYPES[2]:/crypto|bitcoin/i.test(a.name)?ATYPES[3]:/home|house/i.test(a.name)?ATYPES[4]:/\bcar\b|truck|vehicle/i.test(a.name)?ATYPES[5]:/check|saving|cash/i.test(a.name)?ATYPES[0]:ATYPES[6]);
const PXC=((window.COMMON_CENTS_CONFIG||{}).premium)||{};
const canPrice=()=>typeof premOn==='function'&&premOn()&&PM.ready&&isPremium()&&!!PXC.marketPrices;
const canHome=()=>typeof premOn==='function'&&premOn()&&PM.ready&&isPremium()&&(DEMO||!!PXC.homeValues);
const cents2=n=>Math.round(n*100)/100;
const money2=n=>(n<0?'-':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const numIn=v=>{const n=parseFloat(String(v).replace(/[$,\s]/g,''));return isFinite(n)&&n>=0?n:NaN};
const cleanSym=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9.\-]/g,'').slice(0,12);
const holdVal=x=>(+x.q||0)*(+x.p||0);
const assetValue=a=>a.hold&&a.hold.length?cents2(a.hold.reduce((s,x)=>s+holdVal(x),0)+(+a.cash||0)):(+a.amt||0);
const daysOld=d=>d?Math.floor((new Date(ymd(new Date())+'T12:00')-new Date(d+'T12:00'))/864e5):null;
const copyAssets=()=>assetList(nwPerson()).map(a=>({...a,...(a.hold?{hold:a.hold.map(x=>({...x}))}:{})}));
/* change since the previous market close, when every holding has one */
function dayMove(a){
  if(!a.hold||!a.hold.length||!a.hold.every(x=>x.c>0))return null;
  return cents2(a.hold.reduce((s,x)=>s+(+x.q||0)*(x.p-x.c),0));
}
const oldest=a=>a.hold&&a.hold.length?a.hold.map(x=>x.at||'').sort()[0]:a.at;
function ageNote(a){
  const at=oldest(a),d=daysOld(at),n=a.hold&&a.hold.length?(a.hold.length+(a.hold.length===1?' holding':' holdings')+' \u00b7 '):'';
  if(d===null)return{t:n+(a.hold&&a.hold.length?'price date unknown':'Tap to update'),old:false};
  const old=d>=(typeOf(a).old||30)&&typeOf(a).k!=='cash';
  const w=(n?'u':'U')+'pdated ';
  return{t:n+w+(d<=0?'today':d===1?'yesterday':d+' days ago'),old};
}
const move=(v,base)=>h('small',{class:v>=0?'up':'down'},(v>=0?'\u25b2 ':'\u25bc ')+money2(Math.abs(v))+(base>0?' ('+(Math.abs(v)/base*100).toFixed(1)+'%)':''));

function renderAssets(){
  const box=$('rk-assetcard');if(!box)return;
  const P=nwPerson(),list=assetList(P),total=assetsOf(P);
  const goalsSaved=Object.values(state.goals).filter(g=>g.who===P.id||g.who==='shared').reduce((t,g)=>t+(g.who==='shared'?gSaved(g)/Math.max(1,people().length):gSaved(g)),0)/100;
  const priced=list.some(a=>a.hold&&a.hold.length),ups=list.map(dayMove).filter(x=>x!==null),up=ups.reduce((s,x)=>s+x,0);
  box.replaceChildren(...[
    h('div',{class:'rkhead'},h('div',{class:'lbl'},'What you own'),priced&&canPrice()?h('button',{type:'button',class:'txtb',id:'as-refresh',onclick:()=>refreshPrices(true)},'Update prices'):null),
    h('div',{class:'astotal'},money0(total)),
    ups.length?h('div',{class:'asmove'},move(up,0),h('span',{class:'gmute'},' in the last market day')):null,
    list.length?null:h('div',{class:'empty'},'Nothing here yet. Add an account, investment, home or car to start tracking its value.'),
    ...ATYPES.map(t=>{
      const L=list.map((a,i)=>[a,i]).filter(([a])=>typeOf(a)===t);if(!L.length)return null;
      return h('section',{class:'asgrp'},h('div',{class:'asgh'},h('span',{},t.ic+' '+t.n),h('span',{},money0(L.reduce((s,[a])=>s+(+a.amt||0),0)))),
        L.map(([a])=>{const n=ageNote(a),m=dayMove(a);
          return h('button',{type:'button',class:'asitem',onclick:()=>openAsset(a)},h('span',{},h('b',{},a.name),h('small',{class:n.old?'old':''},n.t+(n.old?'. Check the value':''))),h('span',{class:'asval'},h('b',{},money0(a.amt)),m===null?null:move(m,(+a.amt||0)-m)));}));
    }),
    h('button',{type:'button',class:'addbtn',style:'width:100%;margin-top:12px',onclick:pickType},'Add an asset'),
    (goalsSaved>0&&!list.some(a=>a.id==='goals'))?h('button',{type:'button',class:'txtb gwide',style:'margin-top:8px',onclick:()=>saveAssets([...copyAssets(),{id:'goals',type:'cash',name:'Saved toward goals',amt:cents2(goalsSaved),at:ymd(new Date())}])},'Add my goal savings ('+money0(goalsSaved)+')'):null,
    h('div',{class:'hint',style:'margin-top:10px'},'What you owe is tracked in Plan \u203a Payoffs and subtracted for you. '+(nwPrivate()?'Only you can see your assets and net worth.':(houseList.find(x=>x.id===activeHid)||{}).count>1?'Each person sees their own net worth in the app. Yours is saved with this shared budget.':'')+(priced?' Prices can be delayed and are not investment advice.':''))
  ].filter(Boolean));
}
/* breakdown under the net worth total */
function assetBreakdown(P){
  const list=assetList(P);
  return ATYPES.map(t=>[t,list.filter(a=>typeOf(a)===t).reduce((s,a)=>s+(+a.amt||0),0)]).filter(([,v])=>v>0)
    .map(([t,v])=>h('div',{class:'nwline sub'},h('span',{},t.n),h('span',{},money0(v))));
}

/* ---- add and edit ---- */
let asOv=null;
function closeAsset(){if(asOv){asOv.remove();asOv=null;removeEventListener('keydown',asKey)}}
function asKey(e){if(e.key==='Escape')closeAsset()}
function asSheet(title_,...kids){
  if(!asOv){blurNow();asOv=h('div',{class:'ov',style:'z-index:30',onclick:e=>{if(e.target===asOv)closeAsset()}});document.body.append(asOv);addEventListener('keydown',asKey)}
  asOv.replaceChildren(h('div',{class:'sheet asform',role:'dialog','aria-label':title_},h('div',{class:'sh'},h('h2',{},title_),h('button',{type:'button',class:'ib','aria-label':'Close',onclick:closeAsset},'\u2715')),...kids.flat().filter(Boolean)));
}
function pickType(){
  asSheet('Add an asset',h('div',{class:'aspick'},ATYPES.map(t=>h('button',{type:'button',onclick:()=>openAsset({type:t.k,name:'',isNew:true})},h('span',{},t.ic),h('b',{},t.n),h('small',{},t.eg)))));
}
function openAsset(a0){
  const t=typeOf(a0),today=ymd(new Date()),crypto=t.k==='crypto',word=crypto?'coin':'fund or stock';
  const d={name:a0.name,amt:a0.amt,cash:a0.cash||'',addr:a0.addr||'',at:a0.at,hold:(a0.hold||[]).map(x=>({...x}))};
  let byHold=!!t.hold&&(d.hold.length>0||(a0.isNew&&t.k!=='retire')),busy=false;
  if(byHold&&!d.hold.length)d.hold.push({s:'',q:'',p:''});
  const err=h('div',{class:'err',role:'alert'}),f=(l,i)=>h('label',{},l,i);
  const total=h('b',{});
  const showTotal=()=>{total.textContent=money2(cents2(d.hold.reduce((s,x)=>s+(numIn(x.q)||0)*(numIn(x.p)||0),0)+(numIn(d.cash)||0)))};
  async function getPrices(){
    const syms=d.hold.map(x=>cleanSym(x.s)).filter(Boolean);
    if(!syms.length){err.textContent='Enter a symbol first.';return}
    busy=true;draw();
    try{
      const got=await PM.api.prices(syms.map(s=>({s,k:crypto?'crypto':'stock'}))),miss=[];
      d.hold.forEach(x=>{const s=cleanSym(x.s),r=got[s];if(r){x.p=r.price;x.c=r.prev;x.at=r.at}else if(s)miss.push(s)});
      err.textContent=miss.length?'No price found for '+miss.join(', ')+'. Check the symbol, or type the price.':'';
    }catch(e){err.textContent=e.message||'Could not get prices.'}
    busy=false;if(asOv)draw();
  }
  async function getHome(){
    if(d.addr.trim().length<8){err.textContent='Enter the full address, with city and state.';return}
    busy=true;err.textContent='';draw();
    try{const r=await PM.api.homeValue(d.addr.trim());d.amt=r.value;err.textContent='';d.note='Estimated between '+money0(r.low)+' and '+money0(r.high)+'. Change it if you know better.'}
    catch(e){err.textContent=e.message||'Could not get an estimate.'}
    busy=false;if(asOv)draw();
  }
  function save(){
    const name=d.name.trim().slice(0,40)||t.n,out={id:a0.id||'a'+Date.now().toString(36)+Math.random().toString(36).slice(2,4),type:t.k,name};
    if(byHold){
      const hs=[];
      for(const x of d.hold){
        const s=cleanSym(x.s),q=numIn(x.q),p=numIn(x.p);
        if(!s&&String(x.q).trim()===''&&String(x.p).trim()==='')continue;
        if(!s||isNaN(q)||isNaN(p)){err.textContent='Each '+word+' needs a symbol, how many you own, and a price.';return}
        const y={s,q,p,at:x.at||today};if(x.c>0)y.c=x.c;hs.push(y);
      }
      const cash=String(d.cash).trim()===''?0:numIn(d.cash);
      if(isNaN(cash)){err.textContent='Enter the cash as a number, like 250.';return}
      if(!hs.length&&!cash){err.textContent='Add at least one '+word+'.';return}
      if(hs.length)out.hold=hs;if(cash)out.cash=cash;
      out.amt=hs.length?assetValue(out):cash;out.at=today;
    }else{
      const v=numIn(d.amt);if(isNaN(v)){err.textContent='Enter what it is worth today, like 12500.';return}
      out.amt=cents2(v);out.at=today;if(t.k==='home'&&d.addr.trim())out.addr=d.addr.trim().slice(0,160);
    }
    const l=copyAssets(),i=l.findIndex(a=>a.id===out.id);if(i<0)l.push(out);else l[i]=out;
    closeAsset();saveAssets(l);toast(name+' is worth '+money0(out.amt));
  }
  function draw(){
    const inp=(k,o)=>h('input',{value:d[k]==null?'':String(d[k]),autocomplete:'off',oninput:e=>{d[k]=e.target.value;if(k==='cash')showTotal()},...o});
    const kids=[f('Name',inp('name',{maxlength:'40',placeholder:t.eg.split(',')[0]}))];
    if(t.hold)kids.push(h('div',{class:'seg asmode'},h('button',{type:'button',class:byHold?'on':'',onclick:()=>{byHold=true;if(!d.hold.length)d.hold.push({s:'',q:'',p:''});err.textContent='';draw()}},crypto?'Enter coins':'Enter holdings'),h('button',{type:'button',class:byHold?'':'on',onclick:()=>{if(byHold&&d.hold.some(x=>x.s))d.amt=(numIn(total.textContent)||d.amt);byHold=false;err.textContent='';draw()}},'Just the balance')));
    if(byHold){
      kids.push(h('div',{class:'ashold head'},h('span',{},'Symbol'),h('span',{},crypto?'Amount':'Shares'),h('span',{},'Price $'),h('span',{})),
        d.hold.map((x,i)=>{const c=(k,o)=>h('input',{value:x[k]==null?'':String(x[k]),autocomplete:'off',oninput:e=>{x[k]=e.target.value;if(k==='p'){x.at=today;delete x.c}if(k==='s'){delete x.c;x.at=today}showTotal()},...o});
          return h('div',{class:'ashold'},c('s',{'aria-label':'Symbol',placeholder:crypto?'BTC':'Symbol',autocapitalize:'characters',maxlength:'12'}),c('q',{'aria-label':crypto?'Amount':'Shares',inputmode:'decimal',placeholder:'0'}),c('p',{'aria-label':'Price',inputmode:'decimal',placeholder:'0.00'}),h('button',{type:'button',class:'ib','aria-label':'Remove '+(x.s||'row'),onclick:()=>{d.hold.splice(i,1);draw()}},'\u2715'))}),
        h('button',{type:'button',class:'link',style:'min-height:44px',onclick:()=>{d.hold.push({s:'',q:'',p:''});draw();const r=asOv.querySelectorAll('.ashold:not(.head) input');r[r.length-3].focus()}},'+ Add another '+word));
      if(!crypto)kids.push(f('Cash in the account $ (optional)',inp('cash',{inputmode:'decimal',placeholder:'0'})));
      if(canPrice()){const b=gBtn(busy?'Getting prices\u2026':'Get market prices',getPrices,'txtb gwide');b.disabled=busy;kids.push(b)}
      else kids.push(h('div',{class:'hint'},'Find the price in your brokerage app and update it when you like.'+(typeof premOn==='function'&&premOn()&&PXC.marketPrices?' Premium does this for you.':'')));
      kids.push(h('div',{class:'nwline tot'},h('span',{},'Value today'),total));showTotal();
    }else{
      if(t.k==='home'&&canHome()){const b=gBtn(busy?'Estimating\u2026':'Estimate from address',getHome,'txtb gwide');b.disabled=busy;kids.push(f('Address',inp('addr',{maxlength:'160',placeholder:'Street, city, state, ZIP',autocomplete:'street-address'})),b)}
      kids.push(f('Worth today $',inp('amt',{inputmode:'decimal',placeholder:'0'})));
      if(d.note)kids.push(h('div',{class:'hint'},d.note));
      kids.push(h('div',{class:'hint'},{home:'Use the full value, not your equity. Your mortgage belongs in Plan \u203a Payoffs.',car:'Look up a private-sale price for your model and mileage. Values usually fall over time.',retire:'Use the balance on your latest statement.'}[t.k]||'Use what it would be worth if you had to turn it into cash today.'));
    }
    const b=gBtn('Save',save);b.style.width='100%';b.disabled=busy;
    kids.push(err,b,a0.isNew?null:h('button',{type:'button',class:'link',style:'display:block;margin:6px auto 0;min-height:44px',onclick:()=>{closeAsset();askConfirm('Delete this asset?',a0.name+' \u00b7 '+money0(a0.amt),()=>saveAssets(copyAssets().filter(x=>x.id!==a0.id)))}},'Delete this asset'));
    asSheet(a0.isNew?'Add '+t.n.toLowerCase():'Edit '+(a0.name||t.n),...kids);
  }
  draw();
}

/* ---- automatic prices (Premium): at most every 6 hours, or when asked ---- */
let pxBusy=false,pxLast=0;
async function refreshPrices(asked){
  if(pxBusy||!canPrice()||(!asked&&Date.now()-pxLast<6*36e5)||(!asked&&asOv))return;
  const hid=budgetId(),who=myPerson().id,want={};
  copyAssets().forEach(a=>(a.hold||[]).forEach(x=>{want[x.s]={s:x.s,k:typeOf(a).k==='crypto'?'crypto':'stock'}}));
  if(!hid||!Object.keys(want).length)return;
  pxBusy=true;const b=$('as-refresh');if(b){b.disabled=true;b.textContent='Updating\u2026'}
  try{
    const got=await PM.api.prices(Object.values(want));
    if(hid===budgetId()&&who===myPerson().id){     // still in the same budget
      let n=0;const l=copyAssets();                // re-read, so edits made meanwhile are kept
      l.forEach(a=>{if(!a.hold)return;a.hold.forEach(x=>{const r=got[x.s];if(r&&(x.p!==r.price||x.at!==r.at||x.c!==r.prev)){x.p=r.price;x.c=r.prev;x.at=r.at;n++}});a.amt=assetValue(a)});
      if(n)saveAssets(l);
      pxLast=Date.now();if(asked){const miss=Object.keys(want).filter(s=>!got[s]);toast(miss.length?'No price found for '+miss.join(', '):'Prices updated')}
    }
  }catch(e){if(asked)toast(e.message||'Could not update prices.')}
  pxBusy=false;render();
}
setInterval(()=>{if(!document.hidden)refreshPrices(false)},20000);
