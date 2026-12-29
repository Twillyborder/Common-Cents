/* Progress inside the monthly report: this month next to earlier ones, the same month last year, and the year so far.
   Everything is worked out from logged expenses, so it reaches back as far as the records do. Nothing is stored. */
const PG_IN=['fixed','spend'],PG_UP=['save','invest'];   // less is better / more is better
const pgSum=(t,ks)=>ks.reduce((s,k)=>s+(t[k]||0),0);
const shiftKey=(k,n)=>ym(new Date(+k.slice(0,4),+k.slice(5,7)-1+n,1));
const firstKey=sc=>{let f=null;Object.values(state.expenses).forEach(e=>{if(e.date&&/^\d{4}-\d\d/.test(e.date)&&inScope(e,sc)){const k=e.date.slice(0,7);if(!f||k<f)f=k}});return f};
const shortMoney=c=>{const d=Math.round(c/100);return d>=1e6?'$'+(d/1e6).toFixed(1)+'M':d>=100000?'$'+Math.round(d/1000)+'k':'$'+d.toLocaleString('en-US')};
/* up or down, in words as well as color. good = which way is progress for this row */
function pgDelta(now,was,up){
  const d=now-was;if(Math.abs(d)<100)return h('span',{class:'pg-same'},'same');
  return h('span',{class:(d>0)===up?'ok':'over'},(d>0?'\u25b2 ':'\u25bc ')+shortMoney(Math.abs(d)));
}
function pgBars(title,data,color,key){
  const max=Math.max(1,...data.map(x=>x.v)),top=data.reduce((a,b)=>b.v>a.v?b:a,data[0]),few=data.length<=6;
  return h('div',{class:'pg-chart',role:'img','aria-label':title+': '+data.map(x=>repName(x.k)+' '+shortMoney(x.v)).join(', ')},
    h('div',{class:'rp-h'},h('b',{},title),h('b',{},shortMoney(data[data.length-1].v))),
    h('div',{class:'pg-bars','aria-hidden':'true'},...data.map(x=>h('div',{class:x.k===key?'now':''},
      h('span',{class:'v'},x.k!==key&&(few||x===top)?shortMoney(x.v):''),h('i',{style:'height:'+Math.max(2,Math.round(x.v/max*64))+'px;background:'+color}),h('span',{},MONTHS[+x.k.slice(5,7)-1].slice(0,few?3:1))))));
}
function progressPart(R){
  const {key,sc}=R,first=firstKey(sc);if(!first||first>key)return[];
  const out=[h('div',{class:'lbl',style:'margin:18px 0 8px'},'Your progress')];
  if(first===key){out.push(h('div',{class:'rp-sub'},'This is your first month. Next month\u2019s report will show how you\u2019re changing over time.'));return out}
  /* up to 12 months, starting where the records start */
  const ks=[];for(let i=11;i>=0;i--){const k=shiftKey(key,-i);if(k>=first)ks.push(k)}
  const T=Object.fromEntries(ks.map(k=>[k,monthData(k,sc).tot]));
  out.push(pgBars('Fixed costs and spending',ks.map(k=>({k,v:pgSum(T[k],PG_IN)})),'var(--spend)',key),pgBars('Saved and invested',ks.map(k=>({k,v:pgSum(T[k],PG_UP)})),'var(--ok)',key));
  /* side by side with last month and the same month last year */
  const pk=prevKey(key),yk=shiftKey(key,-12),P=monthData(pk,sc),Y=monthData(yk,sc),hasP=P.list.length>0,hasY=Y.list.length>0,now=T[key];
  if(hasP||hasY){
    const sh=k=>MONTHS[+k.slice(5,7)-1].slice(0,3)+(k.slice(0,4)!==key.slice(0,4)?' \u2019'+k.slice(2,4):'');
    out.push(h('table',{class:'pg-t'},h('thead',{},h('tr',{},h('th',{},''),h('th',{},sh(key)),hasP?h('th',{},'vs '+sh(pk)):null,hasY?h('th',{},'vs '+sh(yk)):null)),
      h('tbody',{},...GROUPS.map(g=>{const up=PG_UP.includes(g.k);return h('tr',{},h('th',{},h('span',{class:'dot',style:'background:'+g.c}),' '+g.n),h('td',{},shortMoney(now[g.k])),hasP?h('td',{},pgDelta(now[g.k],P.tot[g.k],up)):null,hasY?h('td',{},pgDelta(now[g.k],Y.tot[g.k],up)):null)}))));
    out.push(h('div',{class:'rp-sub',style:'margin-top:4px'},'Green is progress: spending less, or saving and investing more.'));
  }
  /* tags that moved the most since last month */
  if(hasP){
    const by=l=>{const t={};l.forEach(e=>{if(e.tag&&PG_IN.includes(grp(e)))t[e.tag]=(t[e.tag]||0)+amt(e,sc)});return t},a=by(monthData(key,sc).list),b=by(P.list);
    const mv=[...new Set([...Object.keys(a),...Object.keys(b)])].map(t=>({t,n:a[t]||0,w:b[t]||0})).filter(x=>Math.abs(x.n-x.w)>=100).sort((x,y)=>Math.abs(y.n-y.w)-Math.abs(x.n-x.w)).slice(0,4);
    if(mv.length)out.push(h('div',{class:'lbl',style:'margin:16px 0 4px'},'Biggest changes by tag'),...mv.map(x=>h('div',{class:'rp-item'},h('span',{},'#'+x.t),h('span',{},shortMoney(x.w)+' \u2192 '+shortMoney(x.n)+'  ',pgDelta(x.n,x.w,false)))));
  }
  /* the year so far, next to the same months a year earlier */
  const y=key.slice(0,4),upTo=+key.slice(5,7),yr=yy=>{const o={n:0,out:0,up:0,met:0};for(let i=1;i<=upTo;i++){const k=yy+'-'+String(i).padStart(2,'0'),m=monthData(k,sc);if(!m.list.length)continue;o.n++;o.out+=pgSum(m.tot,PG_IN);o.up+=pgSum(m.tot,PG_UP);if(buildReport(k,sc).status==='met')o.met++}return o};
  const c=yr(y),l=yr(String(+y-1)),fair=l.n===c.n&&c.n>0;   // only compare years that cover the same number of months
  if(c.n>1)out.push(h('div',{class:'rp-card',style:'margin-top:16px'},h('div',{class:'rp-h'},h('b',{},y+(upTo===12?' in total':' so far')),h('span',{class:'rp-sub'},c.n+' months')),
    h('div',{class:'rp-item'},h('span',{},'Fixed costs and spending'),h('span',{},h('b',{},shortMoney(c.out)),fair?[' ',pgDelta(c.out,l.out,false)]:null)),
    h('div',{class:'rp-item'},h('span',{},'Saved and invested'),h('span',{},h('b',{},shortMoney(c.up)),fair?[' ',pgDelta(c.up,l.up,true)]:null)),
    h('div',{class:'rp-item'},h('span',{},'Months on budget'),h('b',{},c.met+' of '+c.n)),
    fair?h('div',{class:'rp-sub'},'Compared with the same months in '+(+y-1)+'.'):null));
  return out;
}
