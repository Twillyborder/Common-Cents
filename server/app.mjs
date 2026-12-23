/* Common Cents Premium server. One Neon Function: Stripe subscriptions + Teller bank import.
   Everything outside this file (database, token check, Teller, Stripe) is passed in, so it can be tested. */
import crypto from 'node:crypto';
import {classify} from './classify.mjs';

const MAX_BANKS=3,SYNC_GAP_MIN=10,GRACE_DAYS=3,OVERLAP_DAYS=10,MAX_PAGES=20,PRICE_HOURS=6;
class Err extends Error{constructor(status,msg){super(msg);this.status=status}}

/* ---- encryption for bank tokens (AES-256-GCM, bound to the owner) ---- */
export function seal(key,text,aad){
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(aad));
  const body=Buffer.concat([c.update(text,'utf8'),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64');
}
export function unseal(key,b64,aad){
  const b=Buffer.from(b64,'base64'),d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
  d.setAAD(Buffer.from(aad));d.setAuthTag(b.subarray(12,28));
  return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8');
}

/* ---- Teller Connect signature: proves the enrollment really came from Teller for this session ---- */
export function tellerSigOk(publicKeyB64,parts,signatures){
  try{
    const key=crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(publicKeyB64,'base64')]),format:'der',type:'spki'});
    const msg=Buffer.from(parts.join('.')),digest=crypto.createHash('sha256').update(msg).digest();
    return (signatures||[]).slice(0,5).some(s=>{const sig=Buffer.from(String(s),'base64');return sig.length===64&&(crypto.verify(null,digest,key,sig)||crypto.verify(null,msg,key,sig))});
  }catch(e){return false}
}

/* ---- Stripe webhook signature ---- */
export function stripeSigOk(secret,raw,header,nowMs){
  let t=null;const v1=[];
  String(header||'').split(',').forEach(p=>{const i=p.indexOf('=');const k=p.slice(0,i).trim(),v=p.slice(i+1);if(k==='t')t=v;if(k==='v1')v1.push(v)});
  if(!t||!(Math.abs(nowMs/1000-Number(t))<=300))return false;
  const want=crypto.createHmac('sha256',secret).update(t+'.'+raw).digest();
  return v1.some(v=>{const b=Buffer.from(v,'hex');return b.length===want.length&&crypto.timingSafeEqual(b,want)});
}

export const premiumFrom=(s,nowMs)=>!!s&&['active','trialing','past_due'].includes(s.status)&&!!s.period_end&&new Date(s.period_end).getTime()+GRACE_DAYS*864e5>nowMs;
const day=d=>new Date(d).toISOString().slice(0,10);

export function createApp({db,verifyUser,teller,stripe,quotes,homeAvm,env,now=()=>Date.now()}){
  const key=Buffer.from(env.TOKEN_KEY,'base64');
  if(key.length!==32)throw new Error('TOKEN_KEY must be 32 random bytes, base64 encoded');
  const origins=env.APP_ORIGINS.split(',').map(s=>s.trim()),appUrl=env.APP_URL;
  const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
  const subOf=async uid=>(await q('SELECT * FROM subscriptions WHERE user_id=$1',[uid]))[0];
  const needPremium=async uid=>{if(!premiumFrom(await subOf(uid),now()))throw new Err(402,'Bank linking is part of Premium.')};

  /* ---------- billing ---------- */
  async function checkout(uid,email){
    const s=await subOf(uid);
    if(premiumFrom(s,now()))throw new Err(409,'You already have Premium.');
    const p={mode:'subscription','line_items[0][price]':env.STRIPE_PRICE_ID,'line_items[0][quantity]':'1',client_reference_id:uid,
      'subscription_data[metadata][user_id]':uid,success_url:appUrl+'?upgraded=1',cancel_url:appUrl};
    if(s&&s.stripe_customer_id)p.customer=s.stripe_customer_id;else if(email)p.customer_email=email;
    return{url:(await stripe('POST','/v1/checkout/sessions',p)).url};
  }
  async function portal(uid){
    const s=await subOf(uid);
    if(!s||!s.stripe_customer_id)throw new Err(404,'No subscription found.');
    return{url:(await stripe('POST','/v1/billing_portal/sessions',{customer:s.stripe_customer_id,return_url:appUrl})).url};
  }
  /* Always re-reads the subscription from Stripe, so late or out-of-order events can't store old data. */
  async function webhook(raw,sig){
    if(!stripeSigOk(env.STRIPE_WEBHOOK_SECRET,raw,sig,now()))throw new Err(400,'Bad signature');
    const ev=JSON.parse(raw),o=ev.data.object;
    const id=ev.type==='checkout.session.completed'?o.subscription:/^customer\.subscription\./.test(ev.type)?o.id:null;
    if(!id)return{ok:true};
    const s=await stripe('GET','/v1/subscriptions/'+encodeURIComponent(id)),uid=s.metadata&&s.metadata.user_id;
    if(!uid)return{ok:true};
    const end=s.current_period_end||(s.items&&s.items.data&&s.items.data[0]&&s.items.data[0].current_period_end);
    // an old, ended subscription must not switch off a newer one
    await q(`INSERT INTO subscriptions(user_id,stripe_customer_id,stripe_subscription_id,status,period_end,cancel_at_period_end)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id) DO UPDATE SET stripe_customer_id=EXCLUDED.stripe_customer_id,
      stripe_subscription_id=EXCLUDED.stripe_subscription_id,status=EXCLUDED.status,period_end=EXCLUDED.period_end,
      cancel_at_period_end=EXCLUDED.cancel_at_period_end,updated_at=now()
      WHERE subscriptions.stripe_subscription_id=EXCLUDED.stripe_subscription_id OR EXCLUDED.status IN('active','trialing')
        OR subscriptions.status NOT IN('active','trialing','past_due')`,
      [uid,typeof s.customer==='string'?s.customer:s.customer.id,s.id,s.status,end?new Date(end*1000).toISOString():null,!!(s.cancel_at_period_end||s.cancel_at)]);
    return{ok:true};
  }

  /* ---------- banks ---------- */
  async function nonce(uid,b){
    await needPremium(uid);
    const own=await q('SELECT id FROM bank_connections WHERE user_id=$1',[uid]);
    if(own.length>=MAX_BANKS&&!own.some(c=>c.id===b.reconnect))throw new Err(409,'You can link up to '+MAX_BANKS+' banks. Remove one to add another.');
    const n=crypto.randomBytes(24).toString('hex');
    await q('DELETE FROM bank_nonces WHERE expires_at<$1',[new Date(now()).toISOString()]);
    await q('INSERT INTO bank_nonces(nonce,user_id,expires_at) VALUES($1,$2,$3)',[n,uid,new Date(now()+30*6e4).toISOString()]);
    return{nonce:n,applicationId:env.TELLER_APP_ID,environment:env.TELLER_ENV};
  }
  async function connect(uid,b){
    await needPremium(uid);
    const e=b.enrollment||{},en=e.enrollment||{},tok=e.accessToken,tu=e.user&&e.user.id;
    if(typeof b.nonce!=='string'||typeof tok!=='string'||typeof tu!=='string'||typeof en.id!=='string')throw new Err(400,'The bank connection was incomplete. Try again.');
    const used=await q('DELETE FROM bank_nonces WHERE nonce=$1 AND user_id=$2 AND expires_at>$3 RETURNING nonce',[b.nonce,uid,new Date(now()).toISOString()]);
    if(!used.length)throw new Err(400,'That bank session expired. Try again.');
    if(!tellerSigOk(env.TELLER_SIGNING_KEY,[b.nonce,tok,tu,en.id,env.TELLER_ENV],e.signatures))throw new Err(400,'Could not verify the bank connection.');
    const month=day(now()).slice(0,8)+'01',inst=String((en.institution&&en.institution.name)||'Bank').slice(0,60);
    // one statement, so two quick requests can't both slip under the limit check for the same bank
    const row=await q(`INSERT INTO bank_connections(id,user_id,institution,token_enc,import_from)
      SELECT $1,$2,$3,$4,$5::date WHERE (SELECT count(*) FROM bank_connections WHERE user_id=$2 AND id<>$1)<$6
      ON CONFLICT(id) DO UPDATE SET token_enc=EXCLUDED.token_enc,status='ok',last_synced_at=NULL WHERE bank_connections.user_id=EXCLUDED.user_id RETURNING *`,
      [en.id,uid,inst,seal(key,tok,uid),month,MAX_BANKS]);
    if(!row.length){
      await teller('DELETE','/accounts',tok).catch(()=>{});
      throw new Err(409,'You can link up to '+MAX_BANKS+' banks. Remove one to add another.');
    }
    return{id:en.id,institution:inst,imported:await syncOne(row[0])};
  }
  async function syncOne(c){
    const tok=unseal(key,c.token_enc,c.user_id),started=new Date(now()).toISOString();
    const from=c.last_synced_at?[day(new Date(c.last_synced_at).getTime()-OVERLAP_DAYS*864e5),day(c.import_from)].sort()[1]:day(c.import_from);
    let n=0;
    try{
      const accounts=await teller('GET','/accounts',tok);
      for(const a of accounts){
        if(a.status!=='open')continue;
        let last=null;
        for(let p=0;p<MAX_PAGES;p++){
          const page=await teller('GET','/accounts/'+encodeURIComponent(a.id)+'/transactions?count=250&start_date='+from+(last?'&from_id='+encodeURIComponent(last):''),tok);
          if(!page.length)break;
          for(const t of page){
            if(t.date<from)continue;
            const x=classify(t,a,{creditOut:env.TELLER_CREDIT_OUT});if(!x)continue;
            const r=await q(`INSERT INTO bank_inbox(id,user_id,connection_id,account_name,tx_date,name,cents,grp,tag,skip_reason)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(id) DO NOTHING RETURNING id`,
              [x.id,c.user_id,c.id,(a.name+(a.last_four?' ..'+a.last_four:'')).slice(0,60),x.date,x.name,x.cents,x.grp,x.tag,x.skip]);
            if(!r.length||x.skip)continue;
            // already reported by an instant alert: pair them up instead of asking twice
            const hit=await q(`UPDATE bank_inbox SET matched_id=$1 WHERE id=(SELECT id FROM bank_inbox WHERE user_id=$2 AND source<>'bank' AND matched_id IS NULL
              AND cents=$3 AND tx_date BETWEEN $4::date-5 AND $4::date+1 ORDER BY abs(tx_date-$4::date),created_at LIMIT 1) RETURNING id`,[x.id,c.user_id,x.cents,x.date]);
            if(hit.length)await q("UPDATE bank_inbox SET status='dismissed',matched_id=$2 WHERE id=$1",[x.id,hit[0].id]);else n++;
          }
          const next=page[page.length-1].id;if(page.length<250||next===last)break;last=next;
        }
      }
      await q("UPDATE bank_connections SET last_synced_at=$2,status='ok' WHERE id=$1",[c.id,started]);
    }catch(e){
      if(!e.tellerStatus)throw e;
      const gone=[401,403,404,410].includes(e.tellerStatus);
      await q('UPDATE bank_connections SET status=$2 WHERE id=$1',[c.id,gone?'reconnect':'delayed']);
    }
    return n;
  }
  async function sync(uid){
    await needPremium(uid);
    const list=await q("SELECT * FROM bank_connections WHERE user_id=$1 AND (last_synced_at IS NULL OR last_synced_at<$2)",[uid,new Date(now()-SYNC_GAP_MIN*6e4).toISOString()]);
    let n=0;for(const c of list)n+=await syncOne(c);
    return{imported:n};
  }
  /* Removes access at Teller first: that is what stops the monthly charge for the connection. */
  async function drop(c){
    try{await teller('DELETE','/accounts',unseal(key,c.token_enc,c.user_id))}
    catch(e){if(![401,403,404,410].includes(e.tellerStatus))throw new Err(502,'The bank service did not respond. Try again in a minute.')}
    await q('DELETE FROM bank_connections WHERE id=$1',[c.id]);
  }
  async function disconnect(uid,id){
    const c=(await q('SELECT * FROM bank_connections WHERE id=$1 AND user_id=$2',[String(id),uid]))[0];
    if(!c)throw new Err(404,'That bank is not linked.');
    await drop(c);return{ok:true};
  }
  /* Daily: import for Premium members, and unlink banks of anyone whose Premium ended a week ago. */
  async function daily(){
    const out={synced:0,removed:0,failed:0};
    for(const c of await q('SELECT c.*,s.status AS sub_status,s.period_end FROM bank_connections c LEFT JOIN subscriptions s USING(user_id)')){
      const s={status:c.sub_status,period_end:c.period_end};
      try{
        if(premiumFrom(s,now())){await syncOne(c);out.synced++}
        else if(!c.period_end||new Date(c.period_end).getTime()+7*864e5<now()){await drop(c);out.removed++}
      }catch(e){out.failed++;console.error('daily',c.id,e.message)}
    }
    return out;
  }

  /* ---------- market values ---------- */
  /* Prices are cached for everyone, so the number of paid lookups depends on symbols, not on members. */
  async function prices(uid,b){
    await needPremium(uid);
    if(!quotes)throw new Err(503,'Market prices are not turned on yet.');
    const want=new Map();
    for(const x of (Array.isArray(b.symbols)?b.symbols:[]).slice(0,60)){
      const s=String((x&&x.s)||'').toUpperCase();
      if(/^[A-Z0-9][A-Z0-9.\-]{0,11}$/.test(s))want.set(x.k==='crypto'?s+'/USD':s,s);
    }
    const keys=[...want.keys()];if(!keys.length)return{prices:{}};
    const have=new Map((await q('SELECT symbol,price,prev_close,as_of::text AS as_of,fetched_at FROM market_prices WHERE symbol=ANY($1)',[keys])).map(r=>[r.symbol,r]));
    // unknown symbols are remembered for a day, so typos do not use up lookups
    const stale=keys.filter(k=>{const r=have.get(k);return!r||new Date(r.fetched_at).getTime()<now()-(r.price===null?24:PRICE_HOURS)*36e5});
    for(let i=0;i<stale.length;i+=8){
      const part=stale.slice(i,i+8);let got;
      try{got=await quotes(part)}catch(e){console.error('quotes',e.message);break}   // keep showing the last known price
      for(const k of part){
        const g=got[k],old=have.get(k);
        if(!g&&old&&old.price!==null)continue;
        const r=(await q(`INSERT INTO market_prices(symbol,price,prev_close,as_of,fetched_at) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(symbol) DO UPDATE SET price=EXCLUDED.price,prev_close=EXCLUDED.prev_close,as_of=EXCLUDED.as_of,fetched_at=EXCLUDED.fetched_at
          RETURNING symbol,price,prev_close,as_of::text AS as_of`,[k,g?g.price:null,g?g.prev:null,g?g.at:null,new Date(now()).toISOString()]))[0];
        have.set(k,r);
      }
    }
    const out={};
    for(const [k,s] of want){const r=have.get(k);if(r&&r.price!==null)out[s]={price:Number(r.price),prev:r.prev_close===null?null:Number(r.prev_close),at:r.as_of}}
    return{prices:out};
  }
  async function homeValue(uid,b){
    await needPremium(uid);
    if(!homeAvm)throw new Err(503,'Home estimates are not turned on yet.');
    const a=String(b.address||'').replace(/\s+/g,' ').trim();
    if(a.length<8||a.length>160)throw new Err(400,'Enter the full address, with city and state.');
    // only a scrambled form of the address is kept, enough to recognise it next time
    const hash=crypto.createHmac('sha256',key).update(a.toLowerCase()).digest('hex'),since=new Date(now()-30*864e5).toISOString();
    const recent=await q('SELECT * FROM home_values WHERE user_id=$1 AND fetched_at>$2',[uid,since]);
    const hit=recent.find(r=>r.address_hash===hash);
    if(hit)return{value:Number(hit.value),low:Number(hit.low),high:Number(hit.high)};
    if(recent.length>=2)throw new Err(429,'You can estimate 2 homes a month. Enter the value yourself for now.');
    let r;try{r=await homeAvm(a)}catch(e){throw new Err(502,'The estimate service did not respond. Try again later.')}
    if(!r)throw new Err(404,'No estimate found for that address. Enter the value yourself.');
    await q(`INSERT INTO home_values(user_id,address_hash,value,low,high,fetched_at) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(user_id,address_hash) DO UPDATE SET value=EXCLUDED.value,low=EXCLUDED.low,high=EXCLUDED.high,fetched_at=EXCLUDED.fetched_at`,[uid,hash,r.value,r.low,r.high,new Date(now()).toISOString()]);
    return r;
  }

  async function route(req){
    const path=new URL(req.url).pathname.replace(/\/+$/,'');
    if(req.method!=='POST')throw new Err(404,'Not found');
    if(path==='/stripe-webhook')return webhook(await req.text(),req.headers.get('stripe-signature'));
    // Neon strips client-sent X-Neon-* headers, so this one proves the call came from its scheduler
    if(path==='/daily'){if(!req.headers.get('x-neon-trigger-invocation-id'))throw new Err(401,'Not allowed');return daily()}
    const auth=req.headers.get('authorization')||'';
    const u=/^bearer /i.test(auth)?await verifyUser(auth.slice(7)):null;
    if(!u||!u.id)throw new Err(401,'Please sign in again.');
    const body=async()=>{try{return JSON.parse(await req.text())||{}}catch(e){throw new Err(400,'Bad request')}};
    switch(path){
      case'/checkout':return checkout(u.id,u.email);
      case'/portal':return portal(u.id);
      case'/bank/nonce':return nonce(u.id,await body());
      case'/bank/connect':return connect(u.id,await body());
      case'/bank/sync':return sync(u.id);
      case'/prices':return prices(u.id,await body());
      case'/home-value':return homeValue(u.id,await body());
      case'/bank/disconnect':return disconnect(u.id,(await body()).id);
    }
    throw new Err(404,'Not found');
  }
  return{async fetch(req){
    const o=req.headers.get('origin'),headers={'content-type':'application/json','cache-control':'no-store',vary:'Origin'};
    if(o&&origins.includes(o))Object.assign(headers,{'access-control-allow-origin':o,'access-control-allow-headers':'authorization, content-type','access-control-allow-methods':'POST, OPTIONS'});
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
    try{return new Response(JSON.stringify(await route(req)),{status:200,headers})}
    catch(e){
      if(!(e instanceof Err))console.error('error',e.message); // never log tokens or transactions
      return new Response(JSON.stringify({error:e instanceof Err?e.message:'Something went wrong. Try again.'}),{status:e instanceof Err?e.status:500,headers});
    }
  }};
}
