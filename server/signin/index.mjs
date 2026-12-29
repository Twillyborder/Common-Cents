/* Sign-in relay (Neon Function "signin").
   iPhones block cookies from other websites, so the app can't keep Neon Auth's cookie. This passes sign-in calls through
   and gives the app the session as a token instead. It stores nothing, logs nothing, and only answers our own site. */
const BASE=(process.env.NEON_AUTH_BASE_URL||'').replace(/\/+$/,'');
const SITES=(process.env.SITES||'https://sownbudget.com,https://twillyborder.github.io').split(',');
const OK={'/sign-in/email':'POST','/sign-up/email':'POST','/sign-out':'POST','/request-password-reset':'POST','/reset-password':'POST','/change-password':'POST','/revoke-other-sessions':'POST','/get-session':'GET','/token':'GET','/email-otp/send-verification-otp':'POST','/email-otp/verify-email':'POST'};
const TOKEN=/^[\w.-]*session_token=[\w.%~+\/=-]{20,600}$/;
export async function handle(req,call=fetch){
  const o=req.headers.get('origin')||'',site=SITES.includes(o),path=new URL(req.url).pathname;
  const h={'content-type':'application/json','cache-control':'no-store',vary:'Origin',...(site?{'access-control-allow-origin':o,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST','access-control-expose-headers':'set-auth-token,set-auth-jwt','access-control-max-age':'86400'}:{})};
  const no=(s,m)=>new Response(JSON.stringify({message:m}),{status:s,headers:h});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
  if(!site)return no(403,'Not allowed');
  if(OK[path]!==req.method)return no(404,'Not found');
  const t=(req.headers.get('authorization')||'').replace(/^Bearer /,''),x={origin:o,'user-agent':req.headers.get('user-agent')||''};
  const ip=req.headers.get('x-forwarded-for');if(ip)x['x-forwarded-for']=ip;
  if(TOKEN.test(t))x.cookie=t;
  let body;if(req.method==='POST'){body=await req.text();if(body.length>5000)return no(413,'Too long');x['content-type']='application/json'}
  let r;try{r=await call(BASE+path,{method:req.method,headers:x,body,redirect:'manual',signal:AbortSignal.timeout(40000)})}catch(e){return no(502,'Sign-in is waking up. Try again.')}
  const c=r.headers.getSetCookie().map(v=>v.split(';')[0]).find(v=>TOKEN.test(v)),j=r.headers.get('set-auth-jwt');
  if(c)h['set-auth-token']=c;if(j)h['set-auth-jwt']=j;
  return new Response(await r.text(),{status:r.status,headers:h});
}
export default{fetch:r=>handle(r)};
