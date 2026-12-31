/* A pretend Neon: accounts and budgets kept in memory for one test, answering the calls backend-neon.js makes. */
export const NOW='2027-04-20T10:00:00-05:00';
const TOKEN='session_token=test';
const jwt='x.'+Buffer.from(JSON.stringify({exp:4102444800})).toString('base64url')+'.x';

/* made-up budget for the signed-in tests */
export function sampleDocs(){
  const ex=(id,date,name,cents,group,more)=>['expense/'+id,{id,name,cents,group,who:'a',date,created:Date.parse(date),...more}];
  const cash=(id,d,k,cents)=>['cfg/cash-'+id,{id,t:'in',k,cents,d,ts:Date.parse(d)}];
  return Object.fromEntries([
    ['cfg/main',{people:[{id:'a',name:'Maya',income:420000}],links:{u1:'a'},onboarded:true,personal:true,pFixed:50,pSpend:30,pSave:10,pInvest:10}],
    ['cfg/cash-nw',{age:34,assetList:[{id:'s1',type:'cash',name:'Savings',amt:8200,at:'2027-04-01'}]}],
    ex('e1','2027-04-02','Rent',138000,'fixed',{tag:'Home'}),
    ex('e2','2027-04-09','Dinner out',4280,'spend',{tag:'Dining'}),
    ex('e3','2027-04-08','Trip money',15000,'save',{goal:'g1'}),
    ex('e4','2027-04-12','Car payment',30000,'fixed',{pay:'p1'}),
    ex('e5','2027-03-05','Index fund',20000,'invest'),
    ['goal/g1',{id:'g1',name:'Lisbon trip',target:180000,saved:50000,who:'a',created:1}],
    ['payoff/p1',{id:'p1',name:'Car loan',total:1200000,bal:900000,asOf:'2027-04-01',rate:0,paid:300000,who:'a',icon:'🚗',created:1}],
    cash('c1','2027-04-16','tips',8500),cash('c2','2027-04-17','tips',12000)
  ]);
}

export class Neon{
  constructor(){this.users={};this.houses={};this.signedIn=null;this.inbox=[];this.settings=null;this.unknown=[];this.stamps=true;this.reads=0;this.sent=[]}
  addUser(id,name,email,password,ok=true){return this.users[email]={id,name,email,password,emailVerified:ok,createdAt:'2027-04-20T15:00:00Z'}}
  addHouse(id,owner,docs={}){return this.houses[id]={id,name:'My budget',owner,personal:true,code:'TESTCODE'+id,docs:new Map(Object.entries(docs).map(([k,data])=>[k,{data,updated_at:'t0'}]))}}
  saved(kind,test){return Object.values(this.houses).flatMap(h=>[...h.docs]).some(([k,r])=>k.startsWith(kind+'/')&&test(r.data))}

  async route(route){
    const req=route.request(),url=new URL(req.url()),origin=await req.headerValue('origin')||'*';
    const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'authorization,content-type,prefer','Access-Control-Allow-Methods':'GET,POST,PATCH,DELETE','Access-Control-Expose-Headers':'set-auth-token,set-auth-jwt'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
    let status=200,body=null,headers={};
    try{const r=this.answer(req.method(),url,req.postDataJSON());body=r.body;status=r.status||200;headers=r.headers||{}}
    catch(e){status=500;body={message:String(e)};this.unknown.push(String(e))}
    return route.fulfill({status,headers:{...cors,...headers},contentType:'application/json',body:JSON.stringify(body)});
  }
  answer(method,url,data){
    const call=method+' '+url.pathname.replace(/^\/neondb\/(auth|rest\/v1)/,''),q=url.searchParams;
    const inn=u=>{this.signedIn=u;return{body:{user:u},headers:{'set-auth-token':TOKEN}}};
    const is=k=>(q.get(k)||'').replace(/^eq\./,'');
    switch(call){
      case'GET /get-session':return this.signedIn?{body:{user:this.signedIn,session:{}},headers:{'set-auth-jwt':jwt}}:{body:null};
      case'POST /sign-in/email':{const u=this.users[data.email];return u&&u.password===data.password?inn(u):{status:401,body:{message:'Invalid email or password'}}}
      case'POST /sign-up/email':return inn(this.addUser('u'+(Object.keys(this.users).length+1),data.name,data.email,data.password,false));
      case'POST /email-otp/send-verification-otp':return{body:{success:true}};
      case'POST /email-otp/verify-email':if(data.otp!=='123456')return{status:400,body:{message:'Invalid code'}};this.users[data.email].emailVerified=true;return inn(this.users[data.email]);
      case'POST /sign-out':this.signedIn=null;return{body:{success:true}};
      case'GET /households':return{body:Object.values(this.houses).filter(h=>h.owner===this.signedIn.id).map(({docs,locked,...h})=>h)};
      case'GET /members':return{body:Object.values(this.houses).map(h=>({household_id:h.id,user_id:h.owner}))};
      case'POST /rpc/ensure_personal_household':{
        const have=Object.values(this.houses).find(h=>h.owner===this.signedIn.id),h=have||this.addHouse('h'+this.signedIn.id,this.signedIn.id);
        return{body:[{pid:h.id,is_new:!have}]}}
      case'POST /rpc/budget_stamp':{if(!this.stamps)return{status:404,body:{message:'Could not find the function'}};const h=this.houses[data.hid];return{body:h?JSON.stringify([...h.docs]):null}}
      case'POST /rpc/set_lock':{
        const h=this.houses[data.hid],bad=m=>({status:400,body:{message:m}});this.sent.push(JSON.stringify(data.rows));
        if(data.stamp!==JSON.stringify([...h.docs]))return bad('Something was saved at the same moment. Nothing was changed. Try again.');
        if(data.rows.length!==h.docs.size||data.rows.some(r=>!!r.data.enc!==data.turn_on))return bad('Nothing was changed: part of the budget was missing');
        data.rows.forEach(r=>h.docs.set(r.kind+'/'+r.id,{data:r.data,updated_at:'lock'}));h.locked=data.turn_on;return{body:true}}
      case'POST /rpc/delete_household':delete this.houses[data.code];return{body:null};
      case'POST /request-password-reset':return{body:{status:true}};
      case'GET /spend_keys':case'GET /bank_connections':case'GET /subscriptions':return{body:[]};
      case'GET /bank_inbox':return{body:this.inbox.filter(x=>x.status==='new')};
      case'PATCH /bank_inbox':this.inbox.forEach(x=>{if(q.get('id').includes('"'+x.id+'"'))x.status=data.status});return{status:204,body:null};
      case'GET /bank_settings':return{body:this.settings?[this.settings]:[]};
      case'POST /bank_settings':this.settings={household_id:null,auto_log:false,rules:{},...this.settings,...data};return{status:201,body:null};
    }
    if(url.pathname.endsWith('/docs')){
      if(data){
        this.sent.push(JSON.stringify(data));
        const h=this.houses[data.household_id||data[0]?.household_id||is('household_id')];   // the same rule as docs_lock() in server/lock.sql
        if([data].flat().some(r=>!!r.data.enc!==!!h.locked))return{status:400,body:{message:'blocked: this budget is '+(h.locked?'':'not ')+'locked'}};
      }
      if(method==='POST'){
        for(const r of [data].flat())this.houses[r.household_id].docs.set(r.kind+'/'+r.id,{data:r.data,updated_at:r.updated_at});
        return{status:201,body:null}}
      const docs=this.houses[is('household_id')].docs;
      const rows=[...docs].map(([k,r])=>({kind:k.slice(0,k.indexOf('/')),id:k.slice(k.indexOf('/')+1),...r}))
        .filter(r=>['kind','id','updated_at'].every(k=>!q.has(k)||r[k]===is(k)));
      if(method==='GET'&&!q.has('id'))this.reads++;
      if(method==='GET')return{body:rows.slice(+q.get('offset')||0)};
      if(method==='PATCH'){rows.forEach(r=>docs.set(r.kind+'/'+r.id,{data:data.data,updated_at:data.updated_at}));return{body:rows.map(r=>({id:r.id}))}}
      if(method==='DELETE'){rows.forEach(r=>docs.delete(r.kind+'/'+r.id));return{status:200,body:null}}
    }
    throw new Error('The app made a call the pretend server does not know: '+call+'. Add it to tests/neon.js.');
  }
}
