/* Privacy & security: what protects your data, in plain words, and the controls to manage it.
   Every line here must be true of the live app. Update it, privacy.html and server/data-safety.sql together. */
const SAFE_FACTS=[
  ['🔒','Encrypted','Your budget is encrypted on its way to our database and while it is stored there.'],
  ['🙋','Private to your account','The database checks every request, so an account can only reach budgets it belongs to. Other people need your invite code.'],
  ['🔑','Your password stays secret','Only a scrambled version is stored. Nobody at Sown can read it, and we will never ask you for it.'],
  ['🏦','No bank logins','Sown doesn\u2019t ask for your bank password, card number or Social Security number.'],
  ['🗝️','Lock it if you like','You can lock your own budget, so the person who runs Sown can\u2019t read what\u2019s in it from our database. You keep the recovery code. It\u2019s in Settings, under Privacy & security.'],
  ['🚫','Never sold','We don\u2019t sell your data.'],
  ['📚','Your records are yours to keep','Everything you log stays for as long as you have an account. We never delete it because it\u2019s old.'],
  ['↩️','Undo for mistakes','If you change or delete an entry, the old version is kept for 90 days in case it was a mistake.']
];
const factList=()=>h('div',{class:'safelist'},...SAFE_FACTS.map(([i,t,d])=>h('div',{class:'saferow'},h('span',{'aria-hidden':'true'},i),h('div',{},h('b',{},t),h('span',{},d)))));
function renderSafe(){
  let box=$('safecard');if(!box){box=h('div',{class:'card',id:'safecard'});$('datacard').after(box)}
  const on=!!(authUser&&backend&&!localOnly()),key=on?authUser.uid+lockMark():'-';
  if(box.firstChild&&box.dataset.u===key)return;box.dataset.u=key;
  const btn=(t,f)=>h('button',{type:'button',class:'txtb gwide',style:'margin-bottom:8px',onclick:f},t);
  box.replaceChildren(...[h('div',{class:'lbl'},'How your data is protected'),
    on?factList():h('div',{class:'hint',style:'margin:8px 0 12px'},'You\u2019re using Sown without an account, so your budget is saved only on this device. It isn\u2019t backed up, and anyone who can unlock this device can see it.'),
    on?lockBox():null,
    on?h('div',{class:'lbl',style:'margin:18px 0 8px'},'Your controls'):null,
    on?btn('Change my password',askPassword):null,
    on?btn('Sign out my other devices',askOthers):null,
    btn('Download my data',()=>setSec('data')),
    on?btn('Delete my account',askDelete):null,
    h('a',{class:'txtb gwide helplink',href:'privacy.html'},'Privacy Policy'),h('div',{style:'height:8px'}),
    h('a',{class:'txtb gwide helplink',href:'mailto:'+SUPPORT+'?subject='+encodeURIComponent('Security concern')},'Report a security problem'),
    h('div',{class:'hint',style:'margin-top:12px'},'No app can promise perfect security. '+(on&&lockMark()==='|on'?'The person who runs Sown can reach the database, but can\u2019t read a locked budget there. ':'The person who runs Sown can reach the database to keep it working. ')+'Use a strong password you don\u2019t use anywhere else, and only share invite codes with people you trust.')].filter(Boolean));
}
function askPassword(){
  const f=(p,a)=>h('input',{type:'password',placeholder:p,autocomplete:a,'aria-label':p,style:'margin-bottom:8px'}),was=f('Current password','current-password'),now=f('New password (8+ characters)','new-password'),again=f('New password again','new-password');
  askSheet('Change your password',['Your other devices will be signed out within about 15 minutes.'],'Save',async()=>{
    if(!was.value)throw new Error('Enter your current password.');
    if(now.value.length<8)throw new Error('Use at least 8 characters.');
    if(now.value!==again.value)throw new Error('The new passwords don\u2019t match.');
    if(now.value===was.value)throw new Error('Choose a password that\u2019s different from the old one.');
    await backend.changePassword(was.value,now.value);toast('Your password was changed');
  },h('div',{class:'pwbox'},was,now,again));
}
function askOthers(){
  askSheet('Sign out your other devices?',['This device stays signed in. Any other phone or computer signed in to your account is signed out within about 15 minutes.','If you think someone knows your password, change it instead.'],'Sign them out',async()=>{await backend.signOutOthers();toast('Your other devices were signed out')});
}
/* on the sign-in screen, before anyone types a password */
function showSafe(){
  const close=()=>{ov.remove();removeEventListener('keydown',key)},key=e=>{if(e.key==='Escape')close()};
  const ov=h('div',{class:'ov',style:'z-index:65;align-items:center;padding:20px',role:'dialog','aria-label':'How your data is protected',onclick:e=>{if(e.target===ov)close()}},h('div',{class:'leavebox safebox'},h('div',{style:'font-size:18px;font-weight:700;margin-bottom:6px'},'How your data is protected'),factList(),h('button',{type:'button',class:'addbtn',style:'width:100%;margin-top:14px',onclick:close},'Got it')));
  addEventListener('keydown',key);document.body.append(ov);
}
