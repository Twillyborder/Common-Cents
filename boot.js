/* never leave anyone looking at "Loading": offer a clean reload. Saved budgets and unsent changes are not touched. */
setTimeout(function(){var b=document.getElementById('boot');if(!b)return;
  b.textContent='This is taking longer than usual. ';var x=document.createElement('button');x.type='button';x.className='addbtn';x.style.cssText='display:block;width:100%;margin-top:14px';x.textContent='Try again';
  x.onclick=function(){x.disabled=true;var go=function(){location.reload()},w=[];
    try{if(window.caches)w.push(caches.keys().then(function(k){return Promise.all(k.map(function(n){return caches.delete(n)}))}));
      if(navigator.serviceWorker)w.push(navigator.serviceWorker.getRegistrations().then(function(r){return Promise.all(r.map(function(s){return s.unregister()}))}))}catch(e){}
    Promise.all(w).then(go,go);setTimeout(go,3000)};b.appendChild(x)},9000);
