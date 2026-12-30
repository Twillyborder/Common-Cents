/* Test version with sample data: open the app with ?demo=premium. Off for everyone else. */
if(/[?&]demo=premium\b/.test(location.search))window.CC_DEMO=true;
if(window.CC_DEMO){
  const day=n=>{const d=new Date();d.setDate(Math.max(1,d.getDate()-n));return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  const old=n=>{const d=new Date(Date.now()-n*864e5);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  window.CC_DEMO_STATE=norm=>{
    const ex={};[['Rent',145000,'fixed',21,'Home'],['Groceries',8240,'spend',12,'Groceries'],['Coffee',575,'spend',6,'Dining'],['Emergency fund',20000,'save',10]]
      .forEach(([name,cents,group,n,tag],i)=>{const id='d'+i;ex[id]={id,name,cents,group,who:'a',date:day(n),created:Date.now()-n*864e5,...(tag?{tag}:{})}});
    return{cfg:norm({people:[{id:'a',name:'Alex',income:480000,age:34,assetList:[
      {id:'s1',type:'cash',name:'Savings',amt:8200,at:day(0)},
      {id:'s2',type:'retire',name:'Work 401(k)',hold:[{s:'INDEX',q:120.5,p:210,at:old(41)},{s:'BONDS',q:300,p:24.5,at:old(41)}],cash:150,amt:32805,at:old(41)},
      {id:'s3',type:'car',name:'Civic',amt:14500,at:old(120)}],assets:55505,nwHist:[{m:old(62).slice(0,7),a:51900,d:0},{m:old(31).slice(0,7),a:53700,d:0}]}],onboarded:true}),expenses:ex,goals:{},payoffs:{p1:{id:'p1',name:'Car loan',total:1800000,paid:650000,bal:1150000,asOf:old(30),rate:6.9,icon:'\ud83d\ude97',who:'a',created:1}}};
  };
  window.CC_DEMO_CREDIT=()=>({remind:true,list:[[190,668],[158,674],[127,671],[95,689],[64,702],[33,711]].map(([n,s],i)=>({id:'c'+i,d:old(n),s,b:'Experian',t:i}))});
  window.CC_DEMO_CASH=()=>{const o={};[[9,'adj','adj',12000,'Starting balance'],[8,'in','tips',14200,'Closing shift'],[6,'in','tips',18650],[6,'out','tipout',2800,'Bar and host'],[5,'out','bank',20000],[3,'in','tips',9700,'Lunch shift'],[2,'in','commission',15000,'Two extra sales'],[1,'in','tips',21100,'Dinner shift'],[1,'out','tipout',3100],[0,'out','spent',2450,'Groceries']].forEach(([n,t,k,cents,note],i)=>{const e={id:'m'+i,t,k,cents,d:old(n),ts:i};if(note)e.n=note;o[e.id]=e});[[8,360],[6,420],[3,300],[1,390]].forEach(([n,min])=>{const d=old(n),id='hrs-'+d;o[id]={id,t:'hrs',d,min,ts:n}});
    [['job','Host','Blue Door Cafe','2019-06','2021-03',1250,28],['job','Server','Blue Door Cafe','2021-03','',2400,32],['cert','Wine certificate','','2024-02'],['big','Bought my first home','','2026-05']].forEach(([k,n,w,d,e,p,hw],i)=>{const x={id:'jr-'+i,t:'jr',k,n,d,ts:i};if(p)Object.assign(x,{p,u:'h',hw});if(p===2400)x.r=[{i:'a',d:'2023-04',p:2650,u:'h'}];if(w)x.w=w;if(e)x.e=e;o[x.id]=x});return o};
  /* stands in for the server: same calls, invented transactions */
  window.CC_DEMO_BANK=()=>{
    let sub=null,conns=[],inbox=[],set={household_id:null,auto_log:false,rules:{}};
    const tx=(id,name,cents,grp,tag,n,skip)=>({id,name,cents,grp,tag:tag||null,tx_date:day(n),account_name:'Checking ..4821',skip_reason:skip||null,status:'new'});
    const wait=v=>new Promise(r=>setTimeout(()=>r(v),350));
    return{
      load:()=>wait({sub,conns:conns.slice(),inbox:inbox.filter(x=>x.status==='new').map(x=>({...x})),set:{...set}}),
      checkout:async()=>{await wait();sub={status:'active',period_end:new Date(Date.now()+30*864e5).toISOString(),cancel_at_period_end:false};return true},
      portal:async()=>{await wait();sub=null;conns=[];inbox=[];return true},
      connect:async()=>{await wait();conns=[{id:'e1',institution:'Sample Bank',status:'ok',last_synced_at:new Date().toISOString()}];
        inbox=[tx('t1','Corner Market',6418,'spend','Groceries',1),tx('t2','City Power',11250,'fixed','Utilities',2),tx('t3','Blue Door Cafe',1395,'spend','Dining',3),tx('t4','Rent Payment',145000,'fixed','Home',21),
          tx('t5','Transfer To Savings',20000,'spend',null,9,'Transfer'),tx('t6','Credit Card Payment',38212,'fixed',null,5,'Card payment'),tx('t7','Payroll',240000,'spend',null,7,'Money in')]},
      disconnect:async()=>{await wait();conns=[];inbox=[]},
      sync:()=>wait({imported:0}),
      /* invented prices: the same symbol always gets the same one */
      prices:async l=>{await wait();const o={};l.forEach(({s,k})=>{if(s==='NONE')return;let n=0;for(const c of s)n=(n*31+c.charCodeAt(0))%9973;const p=s==='INDEX'?224.18:s==='BONDS'?24.92:Math.round((k==='crypto'?900:20)*100+n*4)/100;o[s]={price:p,prev:Math.round(p*(n%2?.991:1.006)*100)/100,at:old(0)}});return o},
      homeValue:async()=>{await wait();return{value:412000,low:389000,high:435000}},
      mark:async(ids,status)=>{inbox.forEach(x=>{if(ids.includes(x.id))x.status=status})},
      save:async s=>{set={...set,...s}},
      later:()=>{inbox.push(tx('t'+Date.now(),'FUEL STOP #'+(100+inbox.length),3800+inbox.length*45,'spend','Gas',0))}
    };
  };
}
