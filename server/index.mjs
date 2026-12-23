/* Entry point for the Neon Function "premium". Secrets come from the function's environment. */
import https from 'node:https';
import pg from 'pg';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {createApp} from './app.mjs';

const env={TELLER_ENV:'sandbox',TELLER_CREDIT_OUT:'positive',...process.env};
const pool=new pg.Pool({connectionString:env.DATABASE_URL,max:5});
const jwks=createRemoteJWKSet(new URL(env.NEON_AUTH_JWKS_URL)),issuer=new URL(env.NEON_AUTH_BASE_URL).origin;

/* Teller needs a client certificate outside its sandbox */
const pem=s=>s?Buffer.from(s,'base64').toString('utf8'):undefined;
const agent=new https.Agent({keepAlive:true,cert:pem(env.TELLER_CERT_B64),key:pem(env.TELLER_KEY_B64)});
function teller(method,path,token){
  return new Promise((ok,no)=>{
    const fail=(m,s)=>{const e=new Error('teller '+m);e.tellerStatus=s;no(e)};
    const r=https.request('https://api.teller.io'+path,{method,agent,auth:token+':',timeout:30000},res=>{
      let b='';res.setEncoding('utf8');res.on('data',d=>b+=d);res.on('end',()=>{
        if(res.statusCode>=300)return fail(res.statusCode,res.statusCode);
        try{ok(b?JSON.parse(b):null)}catch(e){fail('bad reply',502)}
      });
    });
    r.on('timeout',()=>r.destroy(new Error('timeout')));r.on('error',e=>fail(e.message,503));r.end();
  });
}
async function stripe(method,path,params){
  const r=await fetch('https://api.stripe.com'+path,{method,headers:{authorization:'Bearer '+env.STRIPE_SECRET_KEY,'content-type':'application/x-www-form-urlencoded'},
    body:params?new URLSearchParams(params):undefined,signal:AbortSignal.timeout(20000)});
  const j=await r.json();if(!r.ok)throw new Error('stripe '+r.status+' '+((j.error&&j.error.code)||''));
  return j;
}
/* Twelve Data: up to 8 symbols per call; coins look like BTC/USD. Only US-dollar prices are used. */
export function parseQuotes(symbols,j){
  const out={};
  for(const s of symbols){
    const r=symbols.length===1?j:j[s],p=r&&Number(r.close);
    if(!r||r.status==='error'||!(p>0)||(r.currency&&r.currency!=='USD'))continue;
    const c=Number(r.previous_close);
    out[s]={price:p,prev:c>0?c:null,at:String(r.datetime||new Date().toISOString()).slice(0,10)};
  }
  return out;
}
const quotes=env.TWELVEDATA_KEY?async symbols=>{
  const r=await fetch('https://api.twelvedata.com/quote?symbol='+encodeURIComponent(symbols.join(',')),{headers:{authorization:'apikey '+env.TWELVEDATA_KEY},signal:AbortSignal.timeout(20000)});
  const j=await r.json();
  if(!r.ok||(j.status==='error'&&![400,404].includes(j.code)))throw new Error('twelvedata '+(j.code||r.status));
  return parseQuotes(symbols,j);
}:null;
const homeAvm=env.RENTCAST_KEY?async address=>{
  const r=await fetch('https://api.rentcast.io/v1/avm/value?address='+encodeURIComponent(address),{headers:{'X-Api-Key':env.RENTCAST_KEY,accept:'application/json'},signal:AbortSignal.timeout(20000)});
  if(r.status===404||r.status===400)return null;
  if(!r.ok)throw new Error('rentcast '+r.status);
  const j=await r.json();return j.price>0?{value:j.price,low:j.priceRangeLow||j.price,high:j.priceRangeHigh||j.price}:null;
}:null;
async function verifyUser(token){
  try{const {payload}=await jwtVerify(token,jwks,{issuer});return{id:payload.sub,email:payload.email}}catch(e){return null}
}
export default createApp({db:pool,verifyUser,teller,stripe,quotes,homeAvm,env});
