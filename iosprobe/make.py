import re,sys,pathlib
# the real page and styles with made-up filler: no sign-in, no app scripts except the swipe code being tried
d=pathlib.Path(sys.argv[1]);s=(d/'index.html').read_text();app=(d/'app.js').read_text()
s=re.sub(r'<script src="[^"]*"></script>','',s).replace('id="gate"','id="gate" hidden')
m=re.search(r'function swipePages\(el\)\{.*?\n\}\n',app,re.S)
probe='''<button class="fab" id="fab">+</button><div style="position:fixed;top:60px;right:0;z-index:99;background:#ff0;font:12px sans-serif"><span id="pos">POS</span> <button id="rst">RESET</button></div><script>
const $=x=>document.getElementById(x);
const P=$('pages'),B=P||document.body,f=document.createElement('div');f.style.cssText='height:900px;background:linear-gradient(#cfe,#fce)';
document.querySelectorAll('main').forEach(m=>{if(m.id!=='p-budget')m.hidden=true});B.append(f);
let taps=0,on='-';addEventListener('touchstart',e=>{const t=e.touches[0];on=(e.target.closest('nav')?'NAV ':'')+(e.target.id||e.target.tagName)+' y'+Math.round(t.clientY)+' of '+innerHeight+' nav'+Math.round(document.querySelector('nav.nav').getBoundingClientRect().top)},{capture:true,passive:true});$('t-cal').onclick=()=>taps++;
setInterval(()=>{pos.textContent='POS '+Math.round((P?P.scrollTop:0)+scrollY)+' taps '+taps+' touched '+on},100);rst.onclick=()=>{if(P)P.scrollTop=0;scrollTo(0,0)};
'''+(m.group(0)+"swipePages(document.querySelector('nav.nav'));swipePages($('fab'));" if m else '')+'</script>'
(d/'probe.html').write_text(s.replace('</body>',probe+'</body>'))
