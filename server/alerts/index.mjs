/* Common Cents instant alerts. One small Neon Function with no libraries.
   GET  /       the public key browsers need to turn on notifications
   GET  /spend?k=KEY&p=AMOUNT MERCHANT   the simplest way for a phone automation to report a purchase
   POST /spend  the same as JSON: {key, merchant, amount, card} or {key, text}
   A key can only add a purchase for its owner to review. It can't read anything. */
import crypto from 'node:crypto';

const PUSH_HOSTS=/(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const b64=b=>Buffer.from(b).toString('base64url');
const clean=(s,n)=>String(s??'').replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);

export function parseAmount(v){
  const s=String(v??'');if(/-\s*[$\d]/.test(s))return 0;
  const m=/\d[\d.,]*/.exec(s);if(!m)return 0;
  const p=/^(.*?)(?:[.,](\d{1,2}))?$/.exec(m[0].replace(/[.,]+$/,''));
  const c=Number(p[1].replace(/\D/g,'')||0)*100+Number((p[2]||'').padEnd(2,'0'));
  return c>0&&c<=1e7?c:0;
}
/* "$41.60 Fuel Stop" in one piece */
export function parseLine(p){
  const none=/^\s/.test(p);p=clean(p,300);     // starts with the space: the amount was empty, so digits belong to the store name
  const m=none?null:/^\D{0,5}\d[\d,]*\.\d\d/.exec(p)||/^\D{0,5}\d[\d.]*,\d\d(?!\d)/.exec(p)||/^\D{0,5}\d[\d,]*(?=\s|$)/.exec(p);
  if(!m)return{cents:0,name:clean(p,80)||'a store'};
  const rest=p.slice(m[0].length).replace(/^[\s|,:;-]*([$\u20ac\u00a3\u00a5]|USD\b)?[\s|,:;-]*/i,'');
  return{cents:parseAmount(m[0]),name:clean(rest,80)||'Card purchase'};
}
/* a bank app's alert text: only purchases count, not refunds, deposits, declines or codes */
export function parseText(t){
  t=clean(t,500);
  if(/declin|denied|refund|deposit|received|credited|revers|payment (is )?due|passcode|verification|code is/i.test(t))return null;
  if(!/purchase|transaction|charge|spent|authoriz|paid|used|debit/i.test(t))return null;
  const a=/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/.exec(t);if(!a)return null;
  let name='';
  for(const m of t.matchAll(/\b(?:at|with|to|from)\s+(.+?)(?=\s+(?:on|for|was|using|ending|is|has|with your)\b|[.,;!]\s|[.,;!]?$)/gi))
    if(!/^(your|you|the|card|account|a |an |\$|\d+:)/i.test(m[1])){name=m[1];break}
  return{cents:parseAmount(a[1]),name:clean(name,80)||'Card purchase'};
}

/* Web Push: RFC 8291 encryption and a signed VAPID token, using only node:crypto */
export function encrypt(payload,p256dh,auth){
  const ua=Buffer.from(p256dh,'base64url'),e=crypto.createECDH('prime256v1'),pub=e.generateKeys(),salt=crypto.randomBytes(16);
  const hk=(ikm,s,info,n)=>Buffer.from(crypto.hkdfSync('sha256',ikm,s,info,n));
  const ikm=hk(e.computeSecret(ua),Buffer.from(auth,'base64url'),Buffer.concat([Buffer.from('WebPush: info\0'),ua,pub]),32);
  const c=crypto.createCipheriv('aes-128-gcm',hk(ikm,salt,'Content-Encoding: aes128gcm\0',16),hk(ikm,salt,'Content-Encoding: nonce\0',12));
  return Buffer.concat([salt,Buffer.from([0,0,16,0,65]),pub,c.update(Buffer.concat([Buffer.from(payload),Buffer.from([2])])),c.final(),c.getAuthTag()]);
}
export function vapid(jwk,endpoint,sub,now){
  const head=b64('{"typ":"JWT","alg":"ES256"}')+'.'+b64(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+43200,sub}));
  const sig=crypto.sign('sha256',Buffer.from(head),{key:crypto.createPrivateKey({key:jwk,format:'jwk'}),dsaEncoding:'ieee-p1363'});
  return'vapid t='+head+'.'+b64(sig)+', k='+pubKey(jwk);
}
const pubKey=j=>b64(Buffer.concat([Buffer.from([4]),Buffer.from(j.x,'base64url'),Buffer.from(j.y,'base64url')]));

/* Neon's SQL over HTTPS */
const neon=url=>async(query,params=[])=>{
  const r=await fetch('https://'+new URL(url).hostname.replace(/^[^.]+\./,'api.')+'/sql',{method:'POST',headers:{'Neon-Connection-String':url,'content-type':'application/json'},body:JSON.stringify({query,params}),signal:AbortSignal.timeout(15000)});
  const j=await r.json();if(!r.ok)throw new Error('db '+(j.code||r.status));return j.rows;
};

export function createAlerts({sql,appUrl,send=fetch,now=()=>Date.now()}){
  let keys=null;
  /* made on first use and kept in a table only the server can read */
  async function getKeys(){
    if(keys)return keys;
    const get=()=>sql("SELECT value FROM app_secrets WHERE name='vapid'");
    let r=await get();
    if(!r.length){
      const j=crypto.generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'});
      await sql("INSERT INTO app_secrets(name,value) VALUES('vapid',$1) ON CONFLICT DO NOTHING",[JSON.stringify(j)]);r=await get();
    }
    return keys=JSON.parse(r[0].value);
  }
  async function notify(uid,msg){
    const subs=await sql('SELECT endpoint,p256dh,auth FROM push_subs WHERE user_id=$1 LIMIT 10',[uid]),k=await getKeys();
    const done=await Promise.all(subs.map(async s=>{
      try{
        const u=new URL(s.endpoint);if(u.protocol!=='https:'||u.port||!PUSH_HOSTS.test(u.hostname))return 0;
        const r=await send(s.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:encrypt(JSON.stringify(msg),s.p256dh,s.auth),
          headers:{authorization:vapid(k,s.endpoint,appUrl,now()),'content-encoding':'aes128gcm','content-type':'application/octet-stream',ttl:'86400',urgency:'high'}});
        if(r.status===404||r.status===410)await sql('DELETE FROM push_subs WHERE user_id=$1 AND endpoint=$2',[uid,s.endpoint]);
        if(!r.ok)console.error('push',u.hostname,r.status);
        return r.ok?1:0;
      }catch(e){console.error('push',e.message);return 0}
    }));
    return done.reduce((a,b)=>a+b,0);
  }
  async function spend(req){
    const u=new URL(req.url);let b;
    if(u.searchParams.has('k'))b={key:u.searchParams.get('k'),line:(/[?&]p=(.*)$/s.exec(u.search)||[])[1]||''};   // everything after p=, even if the store name has an & in it
    else{
      const raw=await req.text();if(raw.length>4000)return[413,{error:'Too long'}];
      try{b=JSON.parse(raw)}catch(e){return[400,{error:'Send JSON'}]}
    }
    if(b&&b.line!==undefined)try{b.line=decodeURIComponent(b.line.replace(/\+/g,' '))}catch(e){}
    const key=clean(b&&b.key,100),who=key&&(await sql('UPDATE spend_keys SET last_used_at=now() WHERE key_hash=$1 RETURNING user_id,tz',[crypto.createHash('sha256').update(key).digest('hex')]))[0];
    if(!who)return[401,{error:'That key does not work. Make a new one in Common Cents.'}];
    if(b.test)return[200,{ok:true,status:'test',sent:await notify(who.user_id,{title:'Common Cents alerts are on',body:'Purchases will show up here.'})}];
    /* kept so the app can show what last arrived from the phone, and why it was or wasn't added */
    const note=(s,t='')=>sql('UPDATE spend_keys SET last_note=$2,last_note_at=now() WHERE user_id=$1',[who.user_id,(s+'|'+t).slice(0,160)]);
    const app=!!clean(b.text,500),x=app?parseText(b.text):b.line!==undefined?parseLine(b.line):{cents:parseAmount(b.amount),name:clean(b.merchant,80)||'Card purchase'};
    if(b.line!==undefined&&!clean(b.line,9)){await note('empty');return[200,{ok:true,status:'empty'}]}
    if(!x){await note('ignored');return[200,{ok:true,status:'ignored'}]}
    if(!x.cents){
      await note('noamount',x.name);
      if(/-\s*[$\d]/.test(String(b.amount||b.line||'')))return[200,{ok:true,status:'ignored'}];
      return[200,{ok:true,status:'noamount',sent:await notify(who.user_id,{title:'Purchase at '+x.name,body:'The amount did not come through. Tap to add it yourself.'})}];
    }
    const [{n}]=await sql("SELECT count(*)::int AS n FROM bank_inbox WHERE user_id=$1 AND source<>'bank' AND created_at>now()-interval '1 day'",[who.user_id]);
    if(Number(n)>=200)return[429,{error:'Too many today'}];
    let day;try{day=new Intl.DateTimeFormat('en-CA',{timeZone:who.tz}).format(now())}catch(e){day=new Date(now()).toISOString().slice(0,10)}
    // the same purchase can arrive from both Wallet and the bank app, or be retried
    const src=app?'app':'wallet';
    const r=await sql(`INSERT INTO bank_inbox(id,user_id,account_name,tx_date,name,cents,grp,source)
      SELECT $1::text,$2::text,$3::text,$4::date,$5::text,$6::bigint,'spend',$7::text WHERE NOT EXISTS(SELECT 1 FROM bank_inbox WHERE user_id=$2 AND cents=$6::bigint AND source<>'bank'
      AND ((source<>$7 AND created_at>now()-interval '15 minutes') OR (source=$7 AND name=$5 AND created_at>now()-interval '1 minute'))) RETURNING id`,
      ['in-'+crypto.randomUUID(),who.user_id,clean(b.card,40)||'Instant alert',day,x.name,String(x.cents),src]);
    const label='$'+(x.cents/100).toLocaleString('en-US',{minimumFractionDigits:2})+' at '+x.name;
    await note(r.length?'added':'duplicate',label);
    if(!r.length)return[200,{ok:true,status:'duplicate'}];
    const sent=await notify(who.user_id,{title:label,body:'Tap to label it.',tag:r[0].id});
    return[200,{ok:true,status:'added',sent}];
  }
  return{async fetch(req){
    const h={'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'GET, POST, OPTIONS'};
    let s=404,j={error:'Not found'};
    try{
      const p=new URL(req.url).pathname;
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
      if(req.method==='GET'&&p==='/'){s=200;j={ok:true,key:pubKey(await getKeys())}}
      else if((req.method==='POST'||req.method==='GET')&&p==='/spend')[s,j]=await spend(req);
    }catch(e){console.error('error',e.message);s=500;j={error:'Something went wrong. Try again.'}}
    return new Response(JSON.stringify(j),{status:s,headers:h});
  }};
}
export default createAlerts({sql:neon(process.env.DATABASE_URL||'postgres://x.y/z'),appUrl:process.env.APP_URL||'https://twillyborder.github.io/Common-Cents/'});
