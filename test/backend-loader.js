/* Starts the cloud backend only when config.js is filled in.
   app.js awaits window.CC_BACKEND (null means device-only mode). */
(function(){
  var cfg=((window.COMMON_CENTS_CONFIG||{}).neon)||{};
  if(window.CC_DEMO){window.CC_BACKEND=Promise.resolve(null);return}
  var configured=!!(cfg.authUrl&&cfg.apiUrl);
  window.CC_BACKEND=configured
    ? import('./backend-neon.js').then(function(m){return m.createBackend(Object.assign({functionUrl:((window.COMMON_CENTS_CONFIG||{}).premium||{}).functionUrl||''},cfg))}).catch(function(e){
        console.error('Cloud sync unavailable',e);
        window.CC_BACKEND_ERROR=String((e&&e.message)||e);
        return null;
      })
    : Promise.resolve(null);
})();
