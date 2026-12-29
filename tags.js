/* Tag picker: your own tags as buttons under every tag field, most used first. Tap one to use it, tap again to take it off, or type a new one. */
const tagKey=t=>String(t||'').trim().toLowerCase().replace(/s$/,'');   // Restaurant, restaurants and Restaurants are one tag
/* one spelling per tag (the one used most), most used first, then most recent */
function tagList(){
  const m={};
  Object.values(state.expenses).forEach(e=>{const t=(e.tag||'').trim();if(!t)return;
    const k=tagKey(t),o=m[k]||(m[k]={n:0,last:'',by:{}});o.n++;o.by[t]=(o.by[t]||0)+1;if((e.date||'')>o.last)o.last=e.date});
  return Object.values(m).sort((a,b)=>b.n-a.n||b.last.localeCompare(a.last)).map(o=>Object.entries(o.by).sort((a,b)=>b[1]-a[1])[0][0]);
}
/* a typed tag that you already have takes the spelling you already use */
function cleanTag(v){const t=String(v||'').trim().slice(0,30);return t&&(tagList().find(x=>tagKey(x)===tagKey(t))||t)}
function tagPick(input){
  const box=h('div',{class:'chips full tagpick',role:'group','aria-label':'Your tags'}),first=tagKey(input.value);
  const draw=()=>{
    const v=input.value.trim().toLowerCase(),k=tagKey(v),all=tagList(),hit=!!k&&all.some(t=>tagKey(t)===k);
    const list=all.filter(t=>!v||hit||t.toLowerCase().includes(v)).sort((a,b)=>(tagKey(b)===first&&!!first)-(tagKey(a)===first&&!!first)).slice(0,20);
    box.hidden=!list.length;
    box.replaceChildren(...list.map(t=>{const on=hit&&tagKey(t)===k;
      return h('button',{type:'button',class:'chipbtn'+(on?' on':''),'aria-pressed':String(on),onmousedown:e=>e.preventDefault(),onclick:()=>{const x=box.scrollLeft;input.value=on?'':t;input.dispatchEvent(new Event('input'));box.scrollLeft=x}},'#'+t)}));
  };
  input.addEventListener('input',draw);draw();
  return{el:box,draw};
}
let fTag=null;
function renderTagPick(){if(!fTag){fTag=tagPick($('f-tag'));$('f-tag').after(fTag.el)}else fTag.draw()}
