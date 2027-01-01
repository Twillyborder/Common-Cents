/* Settings > FAQ: short answers to the questions people would otherwise email about.
   Every answer must be true of the live app and agree with privacy.html and SAFE_FACTS in secure.js. Say how it is today, and don't promise what may change.
   q: the question. a: one or more paragraphs. more: other words people might search for. go: [button label, then a Settings section in SECS, an email link or a function]. */
const faqMail=s=>'mailto:support@sownbudget.com?subject='+encodeURIComponent(s);
const FAQ=[
  ['Getting started',[
    {q:'Is Sown free?',more:'cost price pay subscription premium',a:['Yes. Everything in Sown today is free to use. If we add paid extras later, you\u2019ll see the price before you decide.']},
    {q:'Is there an app to download?',more:'app store google play install home screen iphone android',a:['Sown isn\u2019t in the App Store or Google Play right now. It runs at sownbudget.com, and you can add it to your Home Screen so it opens like an app.','iPhone: open sownbudget.com in Safari, tap Share, then Add to Home Screen.','Android: open it in Chrome, tap the menu with three dots, then Add to Home screen or Install app.']},
    {q:'How do I get started?',more:'begin setup new how it works video',a:['Enter your monthly take-home pay. Sown divides it between Fixed costs, Spending, Savings and Investing.','Then tap the round + whenever you spend or save. Type the amount and tap where it goes.'],go:['Watch how it works',()=>watchHow()]},
    {q:'What goes in each of the four groups?',more:'category categories bucket fixed costs spending savings investing groceries rent',a:['Fixed costs: what you pay every month, like rent, groceries, gas and insurance.','Spending: eating out, hobbies, clothes and fun.','Savings: an emergency fund, a trip or a down payment.','Investing: retirement accounts and other long-term investments.','The small i on each group in Budget shows more examples.']},
    {q:'What if my income changes?',more:'paycheck pay raise tips irregular salary wage',a:['Tap Edit income on the Budget page any time, and your budget amounts update.','If your pay goes up and down, you could start with what you make in a slower month. The Cash tab keeps track of tips and cash separately. It doesn\u2019t change your monthly income.']}
  ]],
  ['Everyday use',[
    {q:'Does Sown connect to my bank?',more:'link account sync automatic import card plaid transactions',a:['Not today. You log purchases yourself, and Sown doesn\u2019t ask for your bank password or card number.','Instant alerts can save you some typing. Your phone sends a purchase to Sown, and you choose where it goes.'],go:['Open Instant alerts','instant']},
    {q:'How do I fix or delete an expense?',more:'edit change mistake wrong undo remove',a:['On Budget, tap the group it\u2019s in, then tap the expense. You can also tap its day on the Calendar.','Deleted something by accident? Tap Undo in the message that appears.']},
    {q:'How do I add a bill that repeats?',more:'recurring rent subscription monthly weekly every two weeks automatic',a:['Tap the round +, then More details, and switch on Repeats. Choose every week, every 2 weeks or every month.','When it comes due, Sown asks you to check the amount, since some bills change.']},
    {q:'Can I change how my budget is divided?',more:'percent percentages split 50 30 20',a:['Yes. Set your own percentages in Budget split. They need to add up to 100%.'],go:['Open Budget split','split']},
    {q:'What happens when a new month starts?',more:'reset rollover history past months',a:['Your budget starts fresh on the 1st. Earlier months stay on the Calendar, and you can look back at them any time.']},
    {q:'Does it work without internet?',more:'offline connection wifi signal saved',a:['Once you\u2019ve opened Sown on a device, it can open there without a connection. Changes you make are kept on that device and saved to your account when you reconnect.','Wait for \u201cAll changes saved\u201d before you sign out or remove the app.']}
  ]],
  ['Budgeting together',[
    {q:'How do I share a budget with someone?',more:'partner spouse couple family invite code join',a:['In Share, tap Share my code and send it. They make their own account and use your link or code to join.','Anyone who joins sees and can edit everything in that budget, so only send it to people you trust.'],go:['Open Share','account']},
    {q:'What can people I share with see?',more:'partner private net worth cash credit score visible privacy',a:['They see and can edit what\u2019s in the shared budget, such as expenses, income, goals and payoffs.','They can\u2019t see your cash log, hours or Your journey. Your net worth, credit score and progress in Your field are shown to them only if you turn that on.']},
    {q:'Can I share some things and keep my own budget?',more:'separate two budgets private joint household',a:['Yes. In Budgets, tap Join or add a budget and create a new one. Share the code for that one, and keep your own budget for yourself.'],go:['Open Budgets','budgets']},
    {q:'Can we split costs by income?',more:'fair half even percent roommates partner',a:['Yes. Once two or more people are in a budget, Shared split appears in Settings. Choose an even split, a split by income or your own percentages.']},
    {q:'How do I stop sharing?',more:'leave remove person breakup kick out',a:['To leave someone else\u2019s budget, open Share and tap Leave budget. You can save a copy for yourself first.','If it\u2019s your budget, tap Remove next to their name in Share. They lose access and your code changes. What they added stays in the budget.'],go:['Open Share','account']}
  ]],
  ['Your account',[
    {q:'I forgot my password',more:'reset sign in login locked out cant get in',a:['On the sign-in screen, type your email and tap Forgot password? We\u2019ll email you a link to choose a new one. Check your spam folder too.','If you locked your budget, a new password doesn\u2019t replace your recovery code. You may still need the code to open it.']},
    {q:'My confirmation code didn\u2019t arrive',more:'email verify verification spam expired',a:['Check your spam folder and that your email is spelled right. Each code works for 5 minutes, and you can tap Send a new code after 30 seconds. Use the newest email.']},
    {q:'How do I move to a new phone?',more:'switch device transfer computer tablet second',a:['Open Sown on your old phone first and wait for \u201cAll changes saved.\u201d Then sign in on the new phone with the same email and password.','Your look, reminder time and notifications are set on each device, so choose those again.','If you locked your budget, you also need your recovery code. On your old phone, find it in Privacy & security.']},
    {q:'Can I download my data?',more:'export csv spreadsheet excel backup json copy',a:['Yes. Export has a spreadsheet file of your expenses (CSV) and a full backup (JSON).'],go:['Open Export','data']},
    {q:'How do I delete my account?',more:'close cancel remove erase',a:['In Privacy & security, tap Delete my account. It can\u2019t be undone, so download a copy first if you want one.','This erases your sign-in and your own budget from the live app right away. A copy can remain in backups for up to 30 days. Budgets you share stay for the other people in them, including what you added.'],go:['Open Privacy & security','safe']}
  ]],
  ['Privacy and help',[
    {q:'Is my information safe?',more:'security secure encrypted hack private who can see',a:['Your budget is encrypted on its way to our database and while it is stored there. An account can only reach budgets it belongs to.','The person who runs Sown can reach the database, and does so only to run, fix and protect the app. You can lock your own budget so they can\u2019t read what\u2019s in it there. No app can promise perfect security, so use a strong password you don\u2019t use anywhere else.'],go:['Open Privacy & security','safe']},
    {q:'Can I lock my budget so you can\u2019t read it?',more:'encrypt scramble private recovery code lost owner see',a:['Yes, if you\u2019re the only one in your own budget. In Privacy & security, tap Lock my budget. Your phone scrambles it before saving, so the person who runs Sown can\u2019t read what\u2019s in it from our database.','You get a recovery code for opening it on a new phone or after signing out. We don\u2019t have a copy. If you lose it and your budget isn\u2019t open on another device, we can\u2019t get it back.','The lock doesn\u2019t cover budgets you share or purchases from Instant alerts. We can still see your name, your email and when things were saved.'],go:['Open Privacy & security','safe']},
    {q:'Do you sell my data?',more:'privacy share advertisers third party',a:['We don\u2019t sell your data. The Privacy Policy explains what we store, why, and which companies help run Sown.'],go:['Privacy Policy',()=>{location.href='privacy.html'}]},
    {q:'Is this financial advice?',more:'invest advisor professional recommend',a:['No. Sown gives general information to help you plan, and the guides are a starting point. For decisions about taxes, debt or investing, talk to a qualified professional.']},
    {q:'Can I use Sown outside the US?',more:'country currency travel trip abroad canada international dollars',a:['Sown is made for people in the United States. Amounts are in US dollars, and the net worth rankings and retirement limits are for the US.','To make a new account, you need to be in the US. If you already have one, you can still sign in while you travel.']},
    {q:'Something looks wrong. What should I do?',more:'bug broken problem error stuck loading update crash',a:['Close Sown completely, then open it again while you\u2019re online. That also picks up the newest version.','If it still looks wrong, email support@sownbudget.com with what happened and what phone you use. Attach a screenshot if you can, but cover anything you\u2019d like to keep private. Never send your password.'],go:['Email support',faqMail('Something looks wrong in Sown')]},
    {q:'I have an idea for Sown. Where do I send it?',more:'suggestion feature request feedback submit contact',a:['Email it to support@sownbudget.com. Tell us what you\u2019d like to do and what gets in the way today. We can\u2019t promise to add every idea, but hearing what people need helps.'],go:['Email your idea',faqMail('An idea for Sown')]}
  ]]
];
/* every word typed has to start a word in the question, its answer or its extra words */
const faqWords=s=>String(s).toLowerCase().replace(/[\u2019']/g,'').split(/[^a-z0-9]+/).filter(Boolean);
const faqHit=(f,ask)=>{const w=faqWords([f.q,f.more,...f.a].join(' '));return ask.every(x=>w.some(y=>y.startsWith(x)))};
function renderFaq(){
  let box=$('faqcard');if(box)return;
  box=h('div',{class:'card',id:'faqcard'});$('datacard').after(box);
  const find=h('input',{type:'search',class:'faq-find',placeholder:'Search questions','aria-label':'Search questions',autocomplete:'off'});
  const list=FAQ.map(([name,l])=>({head:h('div',{class:'lbl faq-h'},name),rows:l.map(f=>({f,el:h('details',{class:'faq'},h('summary',{},f.q),
    h('div',{class:'faq-a'},...f.a.map(t=>h('p',{},t)),...(f.go?[String(f.go[1]).startsWith('mailto:')?h('a',{class:'link',href:f.go[1]},f.go[0]+' \u203a'):h('button',{type:'button',class:'link',onclick:()=>typeof f.go[1]==='function'?f.go[1]():setSec(f.go[1])},f.go[0]+' \u203a')]:[])))}))}));
  const none=h('p',{class:'hint',role:'status'});
  find.addEventListener('input',()=>{
    const ask=faqWords(find.value);let n=0;
    list.forEach(s=>{let on=0;s.rows.forEach(r=>{const yes=faqHit(r.f,ask);r.el.hidden=!yes;if(yes)on++});s.head.hidden=!on;n+=on});
    none.textContent=n?'':'No match. Try another word, or email us below.';
  });
  box.append(find,none,...list.flatMap(s=>[s.head,...s.rows.map(r=>r.el)]),
    h('div',{class:'appbox'},h('div',{class:'lbl'},'Still need help?'),h('div',{class:'hint'},'Write to '+SUPPORT+'. Never send your password.'),
      h('a',{class:'txtb gwide helplink',href:'mailto:'+SUPPORT+'?subject='+encodeURIComponent('Help with Sown')},'Email support')));
}
