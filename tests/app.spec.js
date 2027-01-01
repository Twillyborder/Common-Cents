/* Opens the app in a phone-sized browser with made-up data and uses it the way a person would.
   Any error in the page fails the check, even if everything on screen looks right. */
import {test as base,expect} from '@playwright/test';
import {Neon,NOW,sampleDocs} from './neon.js';
import {statSync} from 'node:fs';

const test=base.extend({
  neon:async({page},use)=>{
    const neon=new Neon(),errors=[],outside=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&(neon.stamps||!/status of 404/.test(m.text())))errors.push(m.text())});
    await page.route(u=>u.hostname!=='localhost',r=>{
      const u=new URL(r.request().url());
      if(u.hostname.endsWith('.neon.invalid'))return neon.route(r);
      outside.push(u.origin);return r.abort();
    });
    await page.clock.install({time:new Date(NOW)});
    await page.addInitScript(()=>{localStorage.setItem('cc-dragtip','1')});
    await use(neon);
    expect.soft(outside,'the app contacted an address the checks do not allow').toEqual([]);
    expect.soft(neon.unknown).toEqual([]);
    expect.soft(errors,'errors in the page').toEqual([]);
  },
  /* already signed in, with a budget */
  app:async({page,neon},use)=>{
    neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');
    neon.addHouse('h1','u1',sampleDocs());
    await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
    await page.goto('/');
    await expect(page.locator('#gate')).toBeHidden();
    await expect(page.locator('#totline')).toContainText('$1,872.80');
    await page.clock.runFor(3000);   // what the app does a moment after opening (reminders, bills, pop-ups) happens now, not halfway through a check
    await use(page);
  }
});
const tab=(page,name)=>page.locator('nav.nav').getByRole('button',{name}).click();
const plan=async(page,p)=>{await tab(page,'Plan');await page.locator('#p-plan .hub [data-p="'+p+'"]').click()};

test('Budget and Calendar show the month',async({app:page})=>{
  await expect(page.locator('#groups > *')).toHaveCount(4);
  await tab(page,'Calendar');
  await expect(page.locator('#days')).toContainText('20');
  await page.locator('#prev').click();
  await expect(page.locator('#mlabel')).toContainText('March');
});

test('a swipe that starts on the menu bar or + scrolls the page, and a tap there is still a tap',async({app:page})=>{
  const cdp=await page.context().newCDPSession(page),top=()=>page.evaluate(()=>document.getElementById('pages').scrollTop);
  const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y===undefined?[]:[{x,y}]});
  const swipe=async on=>{
    await page.evaluate(()=>{document.getElementById('pages').scrollTop=0});
    const b=await on.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await send('touchStart',x,y);for(let i=1;i<=10;i++){await send('touchMove',x,y-25*i);await page.waitForTimeout(16)}await send('touchEnd');   // the speed of a real finger
  };
  await swipe(page.locator('#t-cash'));
  await expect.poll(top).toBeGreaterThan(150);
  await expect(page.locator('#p-budget')).toBeVisible();   // it scrolled, and didn't open Cash
  await swipe(page.locator('#fab'));
  await expect.poll(top).toBeGreaterThan(150);
  await expect(page.getByRole('dialog',{name:'Quick add'})).toBeHidden();
  await page.waitForTimeout(800);   // while a page glides, a tap only stops it, as on any phone page
  await page.locator('#t-cash').tap();
  await expect(page.locator('#p-cash')).toBeVisible();
});

test('Cash and the tips calendar show what was earned',async({app:page})=>{
  await tab(page,'Cash');
  await expect(page.locator('#cash-bal')).toHaveText('$205.00');
  await page.getByRole('button',{name:'View calendar'}).click();
  await expect(page.getByRole('dialog',{name:'Tips and commission calendar'})).toContainText('$205.00');
});

test('Field, Forecast, Goals and Payoffs show their contents',async({app:page})=>{
  await tab(page,'Plan');
  await page.locator('#fieldcard').click();
  await expect(page.locator('#fieldbox')).not.toBeEmpty();
  await plan(page,'forecast');
  await expect(page.locator('#s-final')).toContainText('$');
  await expect(page.locator('#fc-chart svg')).toBeVisible();
  await plan(page,'goals');
  await expect(page.locator('#goals')).toContainText('Lisbon trip');
  await plan(page,'payoffs');
  const loan=page.locator('#payoffs .g');
  await expect(loan).toHaveCount(1);
  await expect(loan).toContainText('Car loan');
  await expect(loan).toContainText('$8,700.00');
});

test('Rank shows net worth, and Settings opens',async({app:page})=>{
  await tab(page,'Rank');
  await expect(page.locator('#p-rank')).toContainText('$8,200');
  await page.locator('#gear').click();
  await expect(page.locator('#settings')).toBeVisible();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.locator('#settings')).toBeHidden();
});

test('the FAQ opens from Settings, finds answers by search, and its buttons lead to the right place',async({app:page})=>{
  await page.locator('#gear').click();
  await page.locator('#sethub').getByRole('button',{name:'FAQ'}).click();
  const faq=page.locator('#faqcard'),find=faq.getByLabel('Search questions');
  await faq.getByText('Is Sown free?').click();
  await expect(faq).toContainText('Everything in Sown today is free to use');
  await find.fill('zebra');
  await expect(faq.locator('details:visible')).toHaveCount(0);
  await expect(faq.getByRole('status')).toContainText('No match');
  await find.fill('spreadsheet');
  await expect(faq.locator('details:visible')).toHaveCount(1);
  await faq.getByText('Can I download my data?').click();
  await faq.getByRole('button',{name:/Open Export/}).click();
  await expect(page.locator('#datacard')).toBeVisible();
  await expect(faq).toBeHidden();
  await page.locator('#setback').click();
  await page.locator('#sethub').getByRole('button',{name:'FAQ'}).click();
  await find.fill('idea');
  await faq.getByText('I have an idea for Sown').click();
  await expect(faq.getByRole('link',{name:/Email your idea/})).toHaveAttribute('href','mailto:support@sownbudget.com?subject=An%20idea%20for%20Sown');
  // every button leads to a section that exists
  expect(await page.evaluate(()=>FAQ.flatMap(([,l])=>l).filter(f=>f.go&&typeof f.go[1]==='string'&&!f.go[1].startsWith('mailto:')&&!SECS.some(s=>s.k===f.go[1]&&secOn(s))).map(f=>f.q))).toEqual([]);
});

test('an expense can be added, is saved, and is there after reopening',async({app:page,neon})=>{
  await page.locator('#fab').click();
  const add=page.getByRole('dialog',{name:'Quick add'});
  await add.getByLabel('Amount').fill('4.75');
  await add.getByLabel('What was it?').fill('Test coffee');
  await add.getByRole('button',{name:/^Spending/}).click();
  await expect(page.locator('#totline')).toContainText('$1,877.55');
  await expect.poll(()=>neon.saved('expense',e=>e.name==='Test coffee'&&e.cents===475)).toBe(true);
  await page.evaluate(()=>localStorage.removeItem('cc-cache'));
  await page.reload();
  await tab(page,'Calendar');
  await expect(page.locator('#list')).toContainText('Test coffee');
});

test('a goal and a payoff can be added, and a payment lowers the balance',async({app:page,neon})=>{
  await plan(page,'goals');
  await page.locator('#fab').click();
  await page.locator('#g-name').fill('New bike');
  await page.locator('#g-target').fill('600');
  await page.locator('#gform [type=submit]').click();
  await expect(page.locator('#goals')).toContainText('New bike');
  await plan(page,'payoffs');
  await page.locator('#fab').click();
  await page.locator('#po-name').fill('Credit card');
  await page.locator('#po-left').fill('500');
  await page.locator('#poform [type=submit]').click();
  const card=page.locator('#payoffs .g').filter({hasText:'Credit card'});
  await expect(card).toContainText('$500.00');
  await card.getByLabel('Payment amount').fill('120');
  await card.getByRole('button',{name:'Add payment'}).click();
  await expect(card).toContainText('$380.00');
  await expect.poll(()=>neon.saved('goal',g=>g.name==='New bike')&&neon.saved('payoff',p=>p.name==='Credit card'&&p.pays?.length===1)).toBe(true);
});

test('cash can be added',async({app:page,neon})=>{
  await tab(page,'Cash');
  await page.getByRole('button',{name:'+ Cash in'}).click();
  await page.locator('#cash-amt').fill('85');
  await page.locator('.cashform [type=submit]').click();
  await expect(page.locator('#cash-bal')).toHaveText('$290.00');
  await expect.poll(()=>neon.saved('cfg',e=>e.t==='in'&&e.cents===8500&&e.d==='2027-04-20')).toBe(true);
});

test('a milestone can be added, edited, finished and removed, and never touches the cash log',async({app:page,neon})=>{
  await tab(page,'Plan');
  await page.locator('#journeycard').click();
  const J=page.locator('#p-journey'),sheet=page.getByRole('dialog',{name:'Add to your journey'}),jr=t=>neon.saved('cfg',e=>e.t==='jr'&&t(e));
  await J.getByRole('button',{name:'Job'}).click();
  await sheet.getByRole('button',{name:'Add it'}).click();
  await expect(sheet.getByRole('alert')).toHaveText('Give it a name.');
  await sheet.getByLabel('What is it?').fill('Host');
  await sheet.getByLabel('When you started, month').selectOption('06');
  await sheet.getByLabel('When you started, year').fill('2019');
  await sheet.getByRole('switch',{name:'I still work here'}).uncheck();
  await sheet.getByLabel('When you left, year').fill('2018');
  await sheet.getByRole('button',{name:'Add it'}).click();
  await expect(sheet.getByRole('alert')).toContainText('before the date you started');
  await sheet.getByLabel('When you left, year').fill('2021');
  await sheet.getByRole('button',{name:'Add it'}).click();
  await expect(sheet).toHaveCount(0);
  await expect(J).toContainText('1 milestone so far');
  await expect.poll(()=>jr(e=>e.n==='Host'&&e.d==='2019-06'&&e.e==='2021')).toBe(true);
  // a date still to come is a bud on top until it is finished
  await page.locator('#fab').click();
  await sheet.getByRole('button',{name:'Certificate'}).click();
  await sheet.getByLabel('What is it?').fill('Wine level 2');
  await sheet.getByLabel(/, month$/).first().selectOption('09');
  await sheet.getByRole('button',{name:'Add it'}).click();
  await expect(J.locator('.jr-row').first()).toContainText('Growing now');
  await J.getByRole('button',{name:/Wine level 2/}).click();
  await page.getByRole('button',{name:'I finished it'}).click();
  await expect(J).toContainText('2 milestones so far');
  await expect.poll(()=>jr(e=>e.n==='Wine level 2'&&e.d==='2027-04'&&!e.g)).toBe(true);
  await J.getByRole('button',{name:/Host/}).click();
  await page.getByRole('button',{name:'Edit'}).click();
  await page.getByLabel('What is it?').fill('Hostess');
  await page.getByRole('button',{name:'Save'}).click();
  await page.reload();
  await expect(J.getByRole('button',{name:/Hostess/})).toBeVisible();
  await J.getByRole('button',{name:/Hostess/}).click();
  await page.getByRole('button',{name:'Remove from my journey'}).click();
  await expect(J.getByRole('button',{name:/Hostess/})).toHaveCount(0);
  await expect.poll(()=>jr(e=>e.n==='Hostess')).toBe(false);
  await tab(page,'Cash');
  await expect(page.locator('#cash-bal')).toHaveText('$205.00');
});

test('a milestone shows pay per hour before and after, when both sides have hours',async({page,neon})=>{
  const docs=sampleDocs(),shift=(d,cents)=>{docs['cfg/cash-t'+d]={id:'t'+d,t:'in',k:'tips',cents,d,ts:1};docs['cfg/cash-hrs-'+d]={id:'hrs-'+d,t:'hrs',d,min:300,ts:1}};
  ['2026-10-05','2026-11-05','2026-12-05'].forEach(d=>shift(d,10000));
  shift('2027-01-10',90000);                                              // the month it happened is left out
  ['2027-02-05','2027-03-05','2027-04-05'].forEach(d=>shift(d,12000));
  docs['cfg/cash-jr-1']={id:'jr-1',t:'jr',k:'job',n:'Lead server',w:'Harbor House',d:'2027-01',ts:1};
  docs['cfg/cash-jr-2']={id:'jr-2',t:'jr',k:'cert',n:'Old certificate',d:'2022',ts:2};
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',docs);
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/#journey');
  await page.getByRole('button',{name:/Lead server/}).click();
  const item=page.getByRole('dialog',{name:'Lead server'});
  await expect(item).toContainText('$20.00');
  await expect(item).toContainText('$24.00');
  await expect(item).toContainText('Since then');
  await item.getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:/Old certificate/}).click();
  await expect(page.getByRole('dialog',{name:'Old certificate'})).not.toContainText('pay per hour');
});

test('jobs can hold what they paid and be compared, without guessing what is missing',async({page,neon})=>{
  const docs=sampleDocs(),jr=(id,x)=>docs['cfg/cash-jr-'+id]={id:'jr-'+id,t:'jr',k:'job',ts:1,...x};
  jr(1,{n:'Host',d:'2020-01',e:'2021-01',p:1200,u:'h',hw:25});            // $15,600 a year for one year
  jr(2,{n:'Manager',d:'2021-01',e:'2023-01',p:5200000,u:'y'});            // no hours, so no pay per hour
  jr(3,{n:'Server',d:'2023-01'});
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',docs);
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/#journey');
  await page.getByRole('button',{name:'Compare your pay'}).click();
  const cmp=page.getByRole('dialog',{name:'Compare your pay'});
  await expect(cmp).toContainText('$36,400 more a year');
  await cmp.getByRole('button',{name:'In all'}).click();
  await expect(cmp).toContainText('About $119,600');
  await cmp.getByRole('button',{name:'Per hour'}).click();
  await expect(cmp.getByRole('button',{name:'Add hours a week for Manager'})).toBeVisible();
  await cmp.getByRole('button',{name:'Add pay for Server'}).click();
  const edit=page.getByRole('dialog',{name:'Edit milestone'});
  await expect(edit.getByLabel('Starting pay')).toBeFocused();
  await edit.getByLabel('Starting pay').fill('about 20');
  await edit.getByLabel('Hours a week').fill('200');
  await edit.getByRole('button',{name:'Save'}).click();
  await expect(edit.getByRole('alert')).not.toBeEmpty();
  await edit.getByLabel('Starting pay').fill('20.50');
  await edit.getByRole('button',{name:'Save'}).click();
  await expect(edit.getByRole('alert')).toContainText('between 1 and 100');
  await edit.getByLabel('Hours a week').fill('30');
  await edit.getByRole('button',{name:'Save'}).click();
  await expect.poll(()=>neon.saved('cfg',e=>e.id==='jr-3'&&e.p===2050&&e.u==='h'&&e.hw===30)).toBe(true);
  await page.getByRole('button',{name:'Compare your pay'}).click();
  await cmp.getByRole('button',{name:'Per hour'}).click();
  await expect(cmp).toContainText('$8.50 more an hour');
});

test('a raise can be added to a job you still have, and that job is at the top',async({page,neon})=>{
  const docs=sampleDocs();
  docs['cfg/cash-jr-1']={id:'jr-1',t:'jr',k:'job',n:'QA support',d:'2021-04',ts:1};
  docs['cfg/cash-jr-2']={id:'jr-2',t:'jr',k:'cert',n:'First aid',d:'2024-02',ts:2};
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',docs);
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/#journey');
  const rows=page.locator('#p-journey .jr-row'),item=page.getByRole('dialog',{name:'QA support'}),sheet=page.getByRole('dialog',{name:'Add a raise'});
  await expect(rows.first()).toContainText('Now');
  await expect(rows.first()).toContainText('since Apr 2021');
  await expect(rows.last()).toContainText('Started');
  await rows.first().getByRole('button').click();
  await item.getByRole('button',{name:'Add a raise'}).click();
  await sheet.getByLabel('Pay before the raise',{exact:true}).fill('20');
  await sheet.getByLabel('New pay',{exact:true}).fill('25');
  await sheet.getByLabel('When it started, month').selectOption('04');
  await sheet.getByLabel('When it started, year').fill('2020');
  await sheet.getByRole('button',{name:'Add it'}).click();
  await expect(sheet.getByRole('alert')).toContainText('before you started');
  await sheet.getByLabel('When it started, year').fill('2026');
  await sheet.getByRole('button',{name:'Add it'}).click();
  await expect.poll(()=>neon.saved('cfg',e=>e.id==='jr-1'&&e.p===2000&&e.r?.[0].p===2500&&e.r[0].d==='2026-04')).toBe(true);
  await expect(rows.first()).toContainText('$25 an hour');
  await expect(rows.nth(1)).toContainText('+$5');
  await page.getByRole('button',{name:'Compare your pay'}).click();
  await expect(page.getByRole('dialog',{name:'Compare your pay'})).toContainText('$5 more an hour');
  const graph=page.getByRole('img',{name:/from \$20 in 2021 to \$25 now/});
  await expect(graph).toBeVisible();
  await graph.click({position:{x:60,y:60}});
  await expect(page.locator('.jr-say')).toContainText('QA support $20');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  // hours are added later: 5 years at $800 a week, then 1 at $1,000
  await rows.first().getByRole('button').click();
  await item.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Hours a week').fill('40');
  await page.getByRole('button',{name:'Save'}).click();
  await rows.first().getByRole('button').click();
  await expect(item).toContainText('About $260,000');
  await item.getByRole('button',{name:'Edit raise from Apr 2026'}).click();
  await page.getByRole('button',{name:'Remove this raise'}).click();
  await expect.poll(()=>neon.saved('cfg',e=>e.id==='jr-1'&&!e.r&&e.hw===40)).toBe(true);
  await expect(rows).toHaveCount(3);
});

test('the year story plays, and its last screen has no dollar amounts',async({page,neon})=>{
  const docs=sampleDocs(),put=(id,date,cents,group)=>docs['expense/'+id]={id,name:id,cents,group,who:'a',date,created:1};
  put('y1','2026-02-03',30000,'save');put('y2','2026-06-03',50000,'invest');put('y3','2025-06-03',20000,'save');
  docs['cfg/cash-y4']={id:'y4',t:'in',k:'tips',cents:45000,d:'2026-07-04',ts:1};
  docs['cfg/cash-jr-1']={id:'jr-1',t:'jr',k:'job',n:'Host',d:'2020',e:'2026',p:1200,u:'h',ts:1,r:[{i:'a',d:'2026-02',p:1400,u:'h'}]};
  docs['cfg/cash-jr-2']={id:'jr-2',t:'jr',k:'job',n:'Lead server',d:'2026-05',p:1850,u:'h',ts:2};
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',docs);
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/#journey');
  await page.locator('#fab').click();
  const add=page.getByRole('dialog',{name:'Add to your journey'});
  await add.getByRole('button',{name:'Big life moment'}).click();
  await add.getByRole('button',{name:'Bought my first home'}).click();
  await add.getByLabel('When it happened, year').fill('2026');
  await add.getByRole('button',{name:'Add it'}).click();
  await expect.poll(()=>neon.saved('cfg',e=>e.k==='big'&&e.n==='Bought my first home'&&!e.g)).toBe(true);
  await page.getByRole('button',{name:'Play your 2026 story'}).click();
  const story=page.getByRole('dialog',{name:'2026 story'}),next=story.getByRole('button',{name:'Next'});
  await expect(story).toContainText('Your 2026');let seen='';
  while(await next.isVisible()){await next.click();seen+=await story.innerText()}
  for(const t of ['Bought my first home','Lead server','$18.50 an hour','$14 an hour','Up from $12 an hour','$450','$800','$600 more than in 2025'])expect(seen).toContain(t);
  await expect(story).toContainText('My 2026');
  expect(await story.innerText()).not.toMatch(/\$\d/);
  await story.getByRole('button',{name:'Done'}).click();
  await expect(story).toHaveCount(0);
});

test('someone new can create an account, confirm it and reach their budget',async({page,neon})=>{
  await page.goto('/');
  await page.getByRole('button',{name:/Create an account/}).click();
  await page.getByPlaceholder('Your name').fill('Sam');
  await page.getByPlaceholder('Email',{exact:true}).fill('sam@example.com');
  await page.getByPlaceholder(/^Password/).fill('a-long-password');
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await page.getByLabel('Code from the email').fill('123456');
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(()=>neon.saved('cfg',c=>c.people?.[0].name==='Sam')).toBe(true);
  await expect(page.locator('#gatebox')).toContainText('Hi, Sam');
});

test('outside the US nobody can create an account, but people who have one can sign in',async({page,neon})=>{
  neon.addUser('u1','Maya','maya@example.com','correct-horse');
  neon.addHouse('h1','u1',sampleDocs());
  let loc='CA';await page.route('**/cdn-cgi/trace',r=>r.fulfill({contentType:'text/plain',body:'fl=1\nloc='+loc+'\ntls=TLSv1.3\n'}));
  await page.addInitScript(()=>localStorage.setItem('cc-repseen:h1','2027-03'));
  await page.goto('/');
  const box=page.locator('#gatebox');
  await page.getByRole('button',{name:/Create an account/}).click();
  await expect(box).toContainText('Sown is only in the US for now');
  // the sign-up itself refuses too, and nothing reaches the server
  expect(await page.evaluate(()=>backend.signUp('Sam','sam@example.com','a-long-password').then(()=>'made',e=>e.code))).toBe('NOT_IN_US');
  expect(Object.keys(neon.users)).toEqual(['maya@example.com']);
  loc='PR';await page.getByRole('button',{name:'Try again'}).click();
  await expect(page.getByPlaceholder('Your name')).toBeVisible();
  expect(await page.evaluate(()=>backend.inUS())).toBe(true);
  loc='CA';await page.reload();
  await page.getByPlaceholder('Email',{exact:true}).fill('maya@example.com');
  await page.getByPlaceholder('Password',{exact:true}).fill('correct-horse');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.locator('#totline')).toContainText('$1,872.80');
});

test('someone with an account can sign in and see their budget',async({page,neon})=>{
  neon.addUser('u1','Maya','maya@example.com','correct-horse');
  neon.addHouse('h1','u1',sampleDocs());
  await page.addInitScript(()=>localStorage.setItem('cc-repseen:h1','2027-03'));
  await page.goto('/');
  await expect(page.locator('#gatebox')).toContainText('Welcome to Sown');
  const submit=page.getByRole('button',{name:'Sign in',exact:true});
  await page.getByPlaceholder('Email',{exact:true}).fill('maya@example.com');
  await page.getByPlaceholder('Password',{exact:true}).fill('correct-horse');
  await submit.click();
  await expect(page.locator('#totline')).toContainText('$1,872.80');
});

/* someone else in the budget saves or deletes something while the app is open */
const other=(neon,k,data)=>{const d=neon.houses.h1.docs;if(data)d.set(k,{data,updated_at:'t0'});else d.delete(k)};   // the time saved is no help: it comes from a phone's clock
const dinner={id:'e9',name:'Their dinner',cents:10000,group:'spend',who:'a',date:'2027-04-19',created:1};
test('an open budget is only downloaded again when something changed, and changes still show up',async({app:page,neon})=>{
  await page.clock.runFor(12000);
  const n=neon.reads;await page.clock.runFor(60000);
  expect(neon.reads,'nothing changed, so nothing to download').toBe(n);
  other(neon,'expense/e9',dinner);await page.clock.runFor(5000);
  await expect(page.locator('#totline')).toContainText('$1,972.80');
  other(neon,'expense/e9',{...dinner,cents:20000});await page.clock.runFor(5000);
  await expect(page.locator('#totline')).toContainText('$2,072.80');
  other(neon,'expense/e9');await page.clock.runFor(5000);
  await expect(page.locator('#totline')).toContainText('$1,872.80');
});
test('changes still show up while the server has no change marks yet',async({page,neon})=>{
  neon.stamps=false;
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',sampleDocs());
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/');await expect(page.locator('#totline')).toContainText('$1,872.80');
  await page.clock.runFor(9000);other(neon,'expense/e9',dinner);await page.clock.runFor(5000);
  await expect(page.locator('#totline')).toContainText('$1,972.80');
});

/* bills that come due the day the app is opened */
const withBills=async(page,neon,bills,more={})=>{
  const docs=sampleDocs();docs['cfg/main'].bills=bills;Object.assign(docs,more);
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',docs);
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/');await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#totline')).toContainText('$');await page.clock.runFor(3000);
};
const bill=(id,name,cents,more)=>({id,name,cents,day:20,group:'fixed',who:'a',start:'2027-04',...more});

test('a repeating expense that comes due asks for its amount, and next month starts from it',async({page,neon})=>{
  await withBills(page,neon,[bill('w','Water bill',6000)],{'expense/w0':{id:'w0',name:'Water bill',cents:5810,group:'fixed',who:'a',date:'2027-03-20',created:1,bill:'w'}});
  const pop=page.getByRole('dialog',{name:'Water bill is due'});
  await expect(pop).toContainText('Last time: $58.10');
  await expect(page.locator('#totline')).toContainText('$1,932.80');        // counted at the usual amount until it is checked
  await pop.getByLabel('Amount',{exact:true}).fill('0');
  await pop.getByRole('button',{name:'Confirm'}).click();
  await expect(pop.getByRole('alert')).toContainText('greater than 0');
  await pop.getByLabel('Amount',{exact:true}).fill('71.25');
  await pop.getByRole('button',{name:'Confirm $71.25'}).click();
  await expect(pop).toHaveCount(0);
  await expect(page.locator('#totline')).toContainText('$1,944.05');
  await expect.poll(()=>neon.saved('expense',e=>e.id==='r-w-2027-04'&&e.cents===7125&&!e.ask)&&neon.saved('cfg',c=>c.bills?.[0].cents===7125&&!c.bills[0].auto)).toBe(true);
  await page.clock.setFixedTime(new Date('2027-05-20T10:00:00-05:00'));
  await page.evaluate(()=>localStorage.setItem('cc-repseen:h1','2027-04'));
  await page.addInitScript(()=>localStorage.setItem('cc-repseen:h1','2027-04'));
  await page.reload();await expect(page.locator('#gate')).toBeHidden();await page.clock.runFor(5000);
  await expect(pop.getByLabel('Amount',{exact:true})).toHaveValue('71.25');
});

test('repeating expenses can be put off, skipped, or set to stop asking',async({page,neon})=>{
  await withBills(page,neon,[bill('a','Electric bill',9000),bill('b','Gym',3000),bill('c','Phone plan',5000),bill('d','Streaming',1500,{auto:true})]);
  const pop=n=>page.getByRole('dialog',{name:n+' is due'}),check=page.locator('#billcheck');
  await expect(pop('Electric bill')).toContainText('3 to check');           // Streaming added itself
  await pop('Electric bill').getByRole('button',{name:'Later'}).click();
  await page.clock.runFor(5000);
  await expect(page.locator('.billpop')).toHaveCount(0);
  await expect(check).toContainText('3 amounts to check');
  await check.click();
  await pop('Electric bill').getByRole('button',{name:'Skip this month'}).click();
  await page.clock.runFor(1500);
  await pop('Gym').getByRole('switch',{name:'Same amount every month'}).check();
  await pop('Gym').getByRole('button',{name:'Confirm $30.00'}).click();
  await page.clock.runFor(1500);
  await pop('Phone plan').getByRole('button',{name:'Confirm $50.00'}).click();
  await expect(check).toBeHidden();
  await expect.poll(()=>neon.saved('cfg',c=>c.bills?.find(b=>b.id==='b').auto===true&&c.billSkip?.includes('r-a-2027-04'))&&!neon.saved('expense',e=>e.ask||e.id==='r-a-2027-04')&&neon.saved('expense',e=>e.id==='r-d-2027-04')).toBe(true);
  await page.locator('#groups > *').first().click();
  await page.getByRole('button',{name:'Ask me the amount of Gym'}).click();
  await expect.poll(()=>neon.saved('cfg',c=>c.bills?.find(b=>b.id==='b').auto===false)).toBe(true);
});

test('undo puts a confirmed amount back, and confirming all keeps every amount',async({page,neon})=>{
  await withBills(page,neon,[bill('a','Electric bill',9000),bill('b','Water bill',6000)]);
  const pop=page.locator('.billpop');
  await pop.getByLabel('Amount',{exact:true}).fill('100');
  await pop.getByRole('button',{name:'Confirm $100.00'}).click();
  await page.getByRole('button',{name:'Undo'}).click();
  await expect.poll(()=>neon.saved('expense',e=>e.id==='r-a-2027-04'&&e.ask&&e.cents===9000)&&neon.saved('cfg',c=>c.bills?.[0].cents===9000)).toBe(true);
  await page.clock.runFor(1500);
  if(await pop.count())await pop.getByRole('button',{name:'Later'}).click();
  await page.locator('#billcheck').click();
  await pop.getByRole('button',{name:'Confirm all 2'}).click();
  await expect(page.locator('#billcheck')).toBeHidden();
  await expect.poll(()=>neon.saved('expense',e=>e.ask)).toBe(false);
});

test('in a shared budget, another person\u2019s own bill is left for them to check',async({page,neon})=>{
  const docs=sampleDocs()['cfg/main'];
  await withBills(page,neon,[bill('a','Theirs',9000,{who:'b'}),bill('b','Ours',6000,{who:'shared'})],
    {'cfg/main':{...docs,people:[...docs.people,{id:'b',name:'Lee',income:300000}],links:{u1:'a',u2:'b'},bills:[bill('a','Theirs',9000,{who:'b'}),bill('b','Ours',6000,{who:'shared'})]}});
  await expect(page.getByRole('dialog',{name:'Ours is due'})).toBeVisible();
  await expect(page.locator('#billcheck')).toContainText('1 amount to check');
});

/* a purchase the phone reported: a store name and an amount, with no tag */
const tapped=(id,name,cents)=>({id,name,cents,grp:'spend',tag:null,tx_date:'2027-04-20',account_name:'Instant alert',skip_reason:null,status:'new'});
const withPurchase=async(page,neon,purchase,more)=>{neon.inbox=[purchase];await withBills(page,neon,[],more);return page.getByRole('dialog',{name:'New expense'})};
const groceries={'expense/g1':{id:'g1',name:'Food shop',cents:5200,group:'fixed',who:'a',date:'2027-04-03',created:1,tag:'Groceries'}};

test('an Apple Pay purchase offers your tags as buttons, and remembers the one you tap',async({page,neon})=>{
  const pop=await withPurchase(page,neon,tapped('in-1','Corner Market',6418),groceries),chip=pop.getByRole('button',{name:'#Groceries'});
  await expect(pop.getByLabel('Tag',{exact:true})).toHaveValue('');
  await expect(pop.getByRole('button',{name:'Spending'})).toHaveAttribute('aria-pressed','true');
  await expect(pop.getByRole('button',{name:'#Dining'})).toBeVisible();
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed','true');
  await expect(pop.getByRole('button',{name:'Fixed costs'})).toHaveAttribute('aria-pressed','true');   // groceries are a fixed cost
  await pop.getByRole('button',{name:'Add expense'}).click();
  await expect.poll(()=>neon.saved('expense',e=>e.id==='bk-in-1'&&e.tag==='Groceries'&&e.group==='fixed'&&e.cents===6418)).toBe(true);
  await expect.poll(()=>neon.settings?.rules['corner market']?.t).toBe('Groceries');
  neon.inbox.push(tapped('in-2','Corner Market',1999));
  await page.reload();await expect(page.locator('#gate')).toBeHidden();await page.clock.runFor(5000);
  await expect(pop.getByLabel('Tag',{exact:true})).toHaveValue('Groceries');
});

test('a store you logged by hand before comes with its tag, and your own choice of group stays',async({page,neon})=>{
  const pop=await withPurchase(page,neon,tapped('in-3','CORNER MARKET #12',2750),{'expense/g1':{...groceries['expense/g1'],name:'Corner Market'}});
  await expect(pop.getByLabel('Tag',{exact:true})).toHaveValue('Groceries');
  await expect(pop.getByRole('button',{name:'Fixed costs'})).toHaveAttribute('aria-pressed','true');
  await pop.getByRole('button',{name:'Spending'}).click();
  await pop.getByLabel('Tag',{exact:true}).fill('groceries');
  await expect(pop.getByRole('button',{name:'Spending'})).toHaveAttribute('aria-pressed','true');
  await pop.getByRole('button',{name:'Add expense'}).click();
  await expect.poll(()=>neon.saved('expense',e=>e.id==='bk-in-3'&&e.tag==='Groceries'&&e.group==='spend')).toBe(true);
});

/* the app on a later day */
const reopenOn=async(page,day,seen)=>{
  await page.clock.setFixedTime(new Date(day+'T10:00:00-05:00'));
  await page.addInitScript(m=>localStorage.setItem('cc-repseen:h1',m),seen);
  await page.reload();await expect(page.locator('#gate')).toBeHidden();await page.clock.runFor(5000);
};
const posts=(neon,id)=>Object.values(neon.houses).flatMap(h=>[...h.docs]).filter(([k,r])=>k.startsWith('expense/')&&r.data.bill===id).map(([,r])=>r.data.date).sort();

test('an expense can repeat every 2 weeks, and each one asks for its amount',async({page,neon})=>{
  await withBills(page,neon,[]);
  await page.locator('#groups > *').first().click();
  await page.getByRole('button',{name:'Add a repeating expense'}).click();
  const form=page.locator('#form');
  await form.locator('#f-name').fill('Meal kit');await form.locator('#f-amt').fill('45');await form.locator('#f-date').fill('2027-04-05');
  await expect(form.getByRole('switch',{name:'Repeats'})).toBeChecked();
  await form.getByLabel('How often it repeats').selectOption({label:'Every 2 weeks'});
  await expect(form).toContainText('every 2 weeks on Monday');
  await form.getByRole('button',{name:'Add expense'}).click();
  await expect.poll(()=>neon.saved('cfg',c=>c.bills?.[0]?.wk===2&&c.bills[0].from==='2027-04-19')).toBe(true);
  const id=[...neon.houses.h1.docs.get('cfg/main').data.bills][0].id,pop=page.getByRole('dialog',{name:'Meal kit is due'});
  await reopenOn(page,'2027-05-18','2027-04');
  await expect(pop).toContainText('3 to check');                            // Apr 19, May 3 and May 17
  await expect(pop).toContainText('Skip this one');
  await pop.getByRole('switch',{name:'Same amount every time'}).check();
  await pop.getByRole('button',{name:'Confirm $45.00'}).click();
  await page.clock.runFor(1500);
  await pop.getByRole('button',{name:'Skip this one'}).click();
  await expect.poll(()=>posts(neon,id)).toEqual(['2027-04-05','2027-04-19','2027-05-17']);
  await reopenOn(page,'2027-05-31','2027-04');
  await expect.poll(()=>posts(neon,id)).toEqual(['2027-04-05','2027-04-19','2027-05-17','2027-05-31']);   // the skipped one stays out
  if(await pop.count())await pop.getByRole('button',{name:'Later'}).click();
  await page.locator('#groups > *').first().click();
  await expect(page.locator('.ex-body')).toContainText('Every 2 weeks \u00b7 Next Mon, Jun 14');
});

test('a monthly repeat can change to every 2 weeks and back, without adding anything twice',async({page,neon})=>{
  await withBills(page,neon,[bill('s','Streaming',1500,{day:6,auto:true})]);
  await expect.poll(()=>posts(neon,'s')).toEqual(['2027-04-06']);
  const saved=()=>neon.houses.h1.docs.get('cfg/main').data.bills[0];
  const change=async label=>{
    if(!await page.locator('.ex-body').count())await page.locator('#groups > *').first().click();
    await page.getByRole('button',{name:'Edit Streaming'}).first().click();
    await page.locator('.ex-body').getByLabel('How often it repeats').selectOption({label});
    await page.getByRole('button',{name:'Save changes'}).click();
  };
  await change('Every 2 weeks');
  await expect.poll(()=>[saved().wk,saved().from,saved().start]).toEqual([2,'2027-04-20','9999-12']);
  await expect.poll(()=>saved().auto).toBe(true);
  await reopenOn(page,'2027-04-21','2027-03');
  await expect.poll(()=>posts(neon,'s')).toEqual(['2027-04-06','2027-04-20']);
  await change('Every month');
  await expect.poll(()=>[saved().wk,saved().start,saved().day]).toEqual([undefined,'2027-05',20]);
  await reopenOn(page,'2027-05-21','2027-04');
  await expect.poll(()=>posts(neon,'s')).toEqual(['2027-04-06','2027-04-20','2027-05-20']);
});

test('switching an every-2-weeks repeat back on skips the time it was off',async({page,neon})=>{
  await withBills(page,neon,[bill('g','Lawn care',4000,{wk:2,from:'2027-03-09',start:'9999-12',off:true})]);
  await page.locator('#groups > *').first().click();
  await page.getByRole('switch',{name:'Repeat Lawn care'}).check();
  await expect.poll(()=>neon.saved('cfg',c=>c.bills?.[0].from==='2027-05-04'&&!c.bills[0].off)).toBe(true);
  await expect(page.locator('.ex-body')).toContainText('Every 2 weeks \u00b7 Next Tue, May 4');
  expect(posts(neon,'g')).toEqual([]);
});

test('a purchase pays the nearest every-2-weeks repeat',async({page,neon})=>{
  await withBills(page,neon,[]);
  const ids=await page.evaluate(()=>['2027-10-25','2027-11-07','2027-11-09','2027-11-16'].map(d=>billIdFor({id:'x',wk:2,from:'2027-10-25'},d)));   // across the clock change
  expect(ids).toEqual(['r-x-2027-10-25','r-x-2027-11-08','r-x-2027-11-08','r-x-2027-11-22']);
  expect(await page.evaluate(()=>billIdFor({id:'x'},'2027-11-09'))).toBe('r-x-2027-11');
});

const onField=async(page,neon,time,nw)=>{
  await page.clock.setSystemTime(new Date(time));
  const docs=sampleDocs();
  docs['cfg/cash-nw']={...docs['cfg/cash-nw'],field:{start:'2026-01-02',done:{first:'2026-01-02',full:'2026-01-02',debt:'2026-01-02'},no:{match:'2026-01-02'}},...nw};
  delete docs['payoff/p1'];
  docs['goal/ef']={id:'ef',name:'Emergency fund',target:900000,saved:900000,who:'a',created:2};   // the full fund goes by what is saved
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',docs);
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/#field');
};
test('the IRA and 401(k) steps show the limit for the year next to what was put in',async({page,neon})=>{
  await onField(page,neon,'2026-12-30T10:00:00-06:00',{});
  const box=page.locator('#fieldbox'),ira=page.getByRole('dialog',{name:'Max your Roth IRA'}),k=page.getByRole('dialog',{name:'Max your 401(k)'});
  await expect(box).toContainText('Up to $7,500 for 2026');
  await page.getByRole('button',{name:'Work on this step'}).click();
  await expect(ira).toContainText('In 2027 it stays $7,500');
  await ira.getByLabel('Put in so far for 2026').fill('about 3');
  await ira.getByRole('button',{name:'Save'}).click();
  await expect(ira.getByRole('alert')).not.toBeEmpty();
  await ira.getByLabel('Put in so far for 2026').fill('3000');
  await ira.getByRole('button',{name:'Save'}).click();
  await expect(ira).toHaveCount(0);                                              // Save closes the window
  await expect(page.locator('#toast')).toContainText('$4,500.00 to go for 2026');
  await expect.poll(()=>neon.saved('cfg',e=>e.field?.put?.[2026]?.roth===300000)).toBe(true);
  await expect(box).toContainText('$3,000 of $7,500 for 2026');
  await page.getByRole('button',{name:'Full map'}).click();
  await page.getByRole('button',{name:/Max your 401\(k\)/}).click();
  await expect(k).toContainText('$24,500');
  await expect(k).toContainText('In 2027 it goes up to $25,500');
  await k.getByLabel('Put in so far for 2026').fill('24500');
  await k.getByRole('button',{name:'Save'}).click();
  await expect(k).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Full map'})).toBeVisible();
  await expect(page.locator('.fd-lab').filter({hasText:'Max your 401(k)'})).toContainText('Done');
});

test('the limits follow the year and the age, and last year\u2019s IRA stays open until the tax deadline',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{age:61});
  await expect(page.locator('#fieldbox')).toContainText('Up to $8,600 for 2027');
  await page.getByRole('button',{name:'Work on this step'}).click();
  const ira=page.getByRole('dialog',{name:'Max your Roth IRA'});
  await ira.getByRole('button',{name:'2026'}).click();
  await ira.getByLabel('Put in so far for 2026').fill('9000');
  await ira.getByRole('button',{name:'Save'}).click();
  await expect(ira).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('$400.00 over the 2026 limit');
  await page.getByRole('button',{name:'Work on this step'}).click();
  await expect(ira).toContainText('$400.00 over the limit');
  await ira.getByRole('button',{name:'2027'}).click();
  await expect(ira).toContainText('Nothing added yet');
  const at=(k,y,age)=>page.evaluate(([k,y,age])=>lmOf(k,y,age),[k,y,age]);
  expect((await at('k401',2027,61)).cents).toBe(3725000);
  expect((await at('k401',2027,64)).cents).toBe(3400000);
  expect((await at('k401',2026,50)).cents).toBe(3250000);
  expect(await at('k401',2031,30)).toMatchObject({late:true});   // a year with no numbers yet uses the latest ones and says so
});

test('sharing a field never gives away how much went into an IRA',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{field:{start:'2026-01-02',done:{first:'x',full:'x',debt:'x'},no:{match:'x'},put:{2027:{roth:300000}}}});
  await expect(page.locator('#fieldbox')).toContainText('$3,000 of $7,500');
  expect(await page.evaluate(()=>fSnap(fieldData()))).toMatchObject({cur:'roth',pc:0});
});

/* the full emergency fund: a range from logged fixed costs */
const fundField={start:'2027-01-02',done:{first:'2027-02-01',debt:'2027-03-01'},no:{match:'2027-02-01'}};
const fixedIn=(month,cents,who='a')=>({['expense/f-'+month+who]:{id:'f-'+month+who,name:'Rent',cents,group:'fixed',who,date:month+'-01',created:1}});
const fundGoal=(o={})=>({'goal/ef':{id:'ef',name:'Emergency fund',target:100000,saved:100000,who:'a',created:2,...o}});
const openFund=async(page,neon,more,cfg={})=>{
  const docs=sampleDocs(),blank=Object.fromEntries(Object.keys(docs).filter(k=>k.startsWith('expense/')).map(k=>[k,{...docs[k],group:'spend',need:false}]));
  await withBills(page,neon,[],{...blank,'cfg/main':{...docs['cfg/main'],...cfg},'cfg/cash-nw':{...docs['cfg/cash-nw'],field:fundField},'payoff/p1':{...docs['payoff/p1'],bal:0,paid:1200000},...more});
  await tab(page,'Plan');await page.locator('#fieldcard').click();
};
const step=page=>page.getByRole('dialog',{name:/emergency fund/i});

test('the full emergency fund offers 3 to 6 months of logged fixed costs',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',200000),...fixedIn('2027-04',90000),...fundGoal()});
  await expect(page.locator('#fieldbox .fd-p')).toHaveText('Your range: $6,000 to $12,000');
  await page.getByRole('button',{name:'Work on this step'}).click();
  await expect(step(page)).toContainText('From the $2,000 in fixed costs you logged in March.');
  await step(page).getByRole('button',{name:'6 months'}).click();
  await expect(step(page)).toContainText('The goal is $12,000 for 6 months.');
  await step(page).getByRole('button',{name:'Close'}).click();
  await expect(page.locator('#fieldbox .fd-p')).toHaveText('$1,000 of $12,000');
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.target===1200000&&g.saved===100000)).toBe(true);
  await page.getByRole('button',{name:'Undo'}).click();
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.target===100000)).toBe(true);
});

test('with no emergency goal, picking an amount starts one',async({page,neon})=>{
  await openFund(page,neon,fixedIn('2027-04',201234));
  await page.evaluate(()=>openStep('full'));
  await expect(step(page)).toContainText('logged in April so far.');
  await step(page).getByRole('button',{name:'4 months'}).click();
  await expect(step(page).getByRole('button',{name:'4 months'})).toHaveAttribute('aria-pressed','true');
  await expect.poll(()=>neon.saved('goal',g=>g.name==='Emergency fund'&&g.target===805000&&g.saved===0)).toBe(true);
  await page.getByRole('button',{name:'Undo'}).click();
  await expect.poll(()=>neon.saved('goal',g=>g.name==='Emergency fund')).toBe(false);
});

test('savings only finish the full fund by themselves at 6 months, or at the amount picked',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',200000),...fundGoal({saved:700000})});
  await expect(page.locator('#fieldbox .fd-h')).toHaveText('Full emergency fund');
  await page.getByRole('button',{name:'Work on this step'}).click();
  await step(page).getByRole('button',{name:'3 months'}).click();
  await step(page).getByRole('button',{name:'Close'}).click();
  await expect(page.locator('#fieldbox .fd-h')).toHaveText('Max your Roth IRA');
});

test('with almost no fixed costs logged, the fund goes by the budget as before',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',5000),...fundGoal()});
  await expect(page.locator('#fieldbox .fd-p')).toHaveText('$1,000 of $6,300');
  await page.getByRole('button',{name:'Work on this step'}).click();
  await expect(step(page).locator('.ef-r')).toHaveCount(0);
  await expect(step(page).getByRole('button',{name:'Add to Emergency fund'})).toBeVisible();
});

test('Together uses everyone\u2019s fixed costs, and a shared goal is only changed there',async({page,neon})=>{
  const people=[{id:'a',name:'Maya',income:420000},{id:'b',name:'Lee',income:300000}];
  await openFund(page,neon,{...fixedIn('2027-03',200000),...fixedIn('2027-03',100000,'b'),...fundGoal({who:'shared'})},{people,links:{u1:'a',u2:'b'},jointField:{done:{first:'2027-02-01',debt:'2027-02-01'}}});
  const at=n=>page.evaluate(id=>{scope=id;scopeTouched=true;render()},n);
  await at('a');await page.evaluate(()=>openStep('full'));
  await expect(step(page)).toContainText('$6,000 to $12,000');
  await expect(step(page).locator('.ef-row')).toHaveCount(0);
  await step(page).getByRole('button',{name:'Close'}).click();
  await at('all');await page.evaluate(()=>openStep('full'));
  await expect(step(page)).toContainText('Our range$9,000 to $18,000From the $3,000 in fixed costs we logged in March.');
  await step(page).getByRole('button',{name:'5 months'}).click();
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.target===1500000&&g.who==='shared')).toBe(true);
});

/* the first $1,000, and the amounts on the full map */
const early={field:{start:'2027-01-02',done:{},no:{match:'2027-02-01'}}};
const openMap=async(page,neon,more,cfg)=>{
  await openFund(page,neon,{'cfg/cash-nw':{...sampleDocs()['cfg/cash-nw'],...early},...more},cfg);
  await page.getByRole('button',{name:'Full map'}).click();
};
const lab=(page,n)=>page.locator('.fd-lab').filter({hasText:n}),first=page=>page.getByRole('dialog',{name:'First $1,000 saved'});

test('the first $1,000 is tracked on the full map, starts a goal, and Save closes the window',async({page,neon})=>{
  await openMap(page,neon,fixedIn('2027-03',200000));
  await expect(lab(page,'First $1,000')).toContainText('$0 of $1,000');
  await expect(lab(page,'Full emergency fund')).toContainText('$6,000 to $12,000');
  await lab(page,'First $1,000').click();
  for(const[v,say]of[['','Enter how much'],['about 3','Type just the amount']]){
    await first(page).getByLabel('Saved so far').fill(v);
    await first(page).getByRole('button',{name:'Save'}).click();
    await expect(first(page).getByRole('alert')).toContainText(say);
    await expect(first(page).getByLabel('Saved so far')).toHaveValue(v);
  }
  await first(page).getByLabel('Saved so far').fill('350');
  await first(page).getByRole('button',{name:'Save'}).click();
  await expect(first(page)).toHaveCount(0);
  await expect(lab(page,'First $1,000')).toContainText('You are here, 35%$350 of $1,000');
  await expect.poll(()=>neon.saved('goal',g=>g.name==='Emergency fund'&&g.target===100000&&g.saved===35000&&g.who==='a')).toBe(true);
  await page.getByRole('button',{name:'Undo'}).click();
  await expect(lab(page,'First $1,000')).toContainText('$0 of $1,000');
  await expect.poll(()=>neon.saved('goal',g=>g.name==='Emergency fund')).toBe(false);
});

test('the first $1,000 keeps savings logged toward the goal, and undo takes back a step it finished',async({page,neon})=>{
  await openMap(page,neon,{...fundGoal({target:1200000,saved:20000}),'expense/s1':{id:'s1',name:'Emergency fund',cents:5000,group:'save',goal:'ef',who:'a',date:'2027-04-10',created:1}});
  await expect(lab(page,'First $1,000')).toContainText('$250 of $1,000');
  await expect(lab(page,'Full emergency fund')).toContainText('Goal: $12,000');
  await lab(page,'First $1,000').click();
  await first(page).getByLabel('Saved so far').fill('1000');
  await first(page).getByRole('button',{name:'Save'}).click();
  await expect(first(page)).toHaveCount(0);
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.saved===95000&&g.target===1200000)).toBe(true);   // $50 of it is a Savings entry
  await expect(lab(page,'First $1,000')).toContainText('$1,000 saved');
  await expect(lab(page,'Full emergency fund')).toContainText('$1,000 of $12,000');
  await page.evaluate(()=>fieldSettle());
  await page.getByRole('button',{name:'Undo'}).click();
  await expect(lab(page,'First $1,000')).toContainText('$250 of $1,000');
  await expect.poll(()=>neon.saved('cfg',e=>!!e.field&&!e.field.done.first)).toBe(true);
});

test('the full emergency fund takes what is saved, shows how close it is, and says when it is fully funded',async({page,neon})=>{
  await openFund(page,neon,fixedIn('2027-03',200000));
  await page.getByRole('button',{name:'Full map'}).click();
  const full=lab(page,'Full emergency fund'),save=async v=>{await full.click();await step(page).getByLabel('Saved so far').fill(v);await step(page).getByRole('button',{name:'Save'}).click();await expect(step(page)).toHaveCount(0)};
  await full.click();
  await step(page).getByRole('button',{name:'4 months'}).click();
  await step(page).getByLabel('Saved so far').fill('3000');
  await step(page).getByRole('button',{name:'Save'}).click();
  await expect(step(page)).toHaveCount(0);
  await expect(full).toContainText('$3,000 of $8,000');
  await full.click();
  await expect(step(page)).toContainText('$5,000.00 to go. The goal is $8,000 for 4 months.');
  await expect(step(page)).toContainText('Covers about 1.5 months');
  await step(page).getByRole('button',{name:'Close'}).click();
  await save('8000');
  await expect(full).toContainText('Fully funded, $8,000');
  await full.click();
  await expect(step(page)).toContainText('Fully funded. The goal is $8,000 for 4 months.');
  await expect.poll(()=>neon.saved('goal',g=>g.name==='Emergency fund'&&g.target===800000&&g.saved===800000)).toBe(true);
});

test('the full emergency fund shows which fixed costs it is based on',async({page,neon})=>{
  const fx=(id,name,cents)=>({['expense/'+id]:{id,name,cents,group:'fixed',who:'a',date:'2027-03-0'+id.slice(1),created:1}});
  await openFund(page,neon,{...fx('f1','Rent',100000),...fx('f2','Groceries',20000),...fx('f3','groceries',10000),...fx('f4','Phone',7000),...fundGoal({saved:500000})});
  await page.evaluate(()=>openStep('full'));
  await expect(step(page)).toContainText('$3,220.00 to go to 6 months, $8,220. Pick your goal below.');
  await expect(step(page)).toContainText('Covers about 3.6 months at $1,370 a month');
  await step(page).getByText('See what\u2019s in the $1,370').click();
  await expect(step(page).locator('.ef-l .rp-item')).toHaveText(['Rent$1,000.00','Groceries \u00b7 2 times$300.00','Phone$70.00','One month$1,370.00']);
  await expect(step(page)).toContainText('edit it in March on the Calendar tab');
});

test('the full emergency fund is green only while what is saved reaches the goal, even if it was marked done before',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',137000),...fundGoal({saved:300000}),'cfg/cash-nw':{...sampleDocs()['cfg/cash-nw'],field:{...fundField,done:{...fundField.done,full:'2027-03-02'}}}});
  await page.getByRole('button',{name:'Full map'}).click();
  const full=lab(page,'Full emergency fund'),save=async v=>{await full.click();await step(page).getByLabel('Saved so far').fill(v);await step(page).getByRole('button',{name:'Save'}).click();await expect(step(page)).toHaveCount(0)};
  await expect(full).toContainText('You are here');
  await expect(full).toContainText('$3,000 of $4,110 to $8,220');
  await full.click();
  await expect(step(page)).not.toContainText('Checked off');
  await expect(step(page).getByRole('button',{name:/done/i})).toHaveCount(0);
  await expect(step(page)).toContainText('Until you pick one, that\u2019s 6 months.');
  await step(page).getByRole('button',{name:'Close'}).click();
  await save('8,220');
  await expect(full).toContainText('Fully funded, $8,220');
  await page.evaluate(()=>fieldSettle());
  await save('3000');
  await expect(full).toContainText('$3,000 of $4,110 to $8,220');
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.saved===300000)).toBe(true);
  // picking 3 months makes that the amount to reach
  await full.click();await step(page).getByRole('button',{name:'3 months'}).click();await step(page).getByRole('button',{name:'Close'}).click();
  await expect(full).toContainText('$3,000 of $4,110');
  await save('4110');
  await expect(full).toContainText('Fully funded, $4,110');
});

test('every emergency fund goal is green at its amount and above, and never below',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',137000),...fundGoal({saved:0,who:'a'})});
  await page.getByRole('button',{name:'Full map'}).click();
  const full=lab(page,'Full emergency fund'),goals={3:4110,4:5480,5:6850,6:8220},shut=()=>step(page).getByRole('button',{name:'Close'}).click();
  const pick=n=>step(page).getByRole('button',{name:n+' months'}).click(),save=async v=>{await step(page).getByLabel('Saved so far').fill(String(v));await step(page).getByRole('button',{name:'Save'}).click();await expect(step(page)).toHaveCount(0)};
  const is=async(n,v)=>{const g=goals[n];if(v>=g)await expect(full).toContainText('Fully funded, $'+v.toLocaleString('en-US'));else{await expect(full).not.toContainText('Fully funded');await expect(full).toContainText(' of $'+g.toLocaleString('en-US'))}};
  // the goal first and then the amount
  for(const n of [3,4,5,6])for(const v of [goals[n]-1,goals[n],goals[n]+890]){await full.click();await pick(n);await save(v);await is(n,v)}
  // the amount first and then every goal, up and back down, with $5,000 saved
  await full.click();await save(5000);
  for(const n of [3,4,5,6,5,4,3]){await full.click();await pick(n);await expect(step(page).locator('.ef-row .on')).toHaveText('$'+goals[n].toLocaleString('en-US')+n+' months');await shut();await is(n,5000)}
  // it is still so after opening the app again
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.target===411000&&g.saved===500000)).toBe(true);
  await page.reload();await expect(page.locator('#gate')).toBeHidden();
  await page.evaluate(()=>{fMap=true;renderField()});
  await is(3,5000);
});

test('tapping months keeps an amount typed but not saved yet, and undo takes only the goal back',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',137000),...fundGoal({saved:300000})});
  await page.getByRole('button',{name:'Full map'}).click();
  const full=lab(page,'Full emergency fund');
  await full.click();
  await expect(step(page).locator('.ef-row .on')).toHaveCount(0);                 // nothing looks picked before it is
  await step(page).getByLabel('Saved so far').fill('5000');
  await step(page).getByRole('button',{name:'3 months'}).click();
  await expect(step(page).getByLabel('Saved so far')).toHaveValue('5000');
  await step(page).getByRole('button',{name:'Save'}).click();
  await expect(full).toContainText('Fully funded, $5,000');
  await full.click();await step(page).getByRole('button',{name:'6 months'}).click();
  await page.getByRole('button',{name:'Undo'}).click();
  await expect(step(page).locator('.ef-row .on')).toContainText('3 months');
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.target===411000&&g.saved===500000)).toBe(true);
});

test('$3,000 is only a place to start, and never finishes the full fund by itself',async({page,neon})=>{
  await openFund(page,neon,{},{people:[{id:'a',name:'Maya',income:100000}]});   // no fixed costs logged, and a budget too small to go by
  await page.getByRole('button',{name:'Full map'}).click();
  const full=lab(page,'Full emergency fund');
  await full.click();await step(page).getByLabel('Saved so far').fill('3000');
  await expect(step(page)).toContainText('starts an Emergency fund goal of $1,000');
  await step(page).getByRole('button',{name:'Save'}).click();
  await expect(full).toContainText('You are here');
  await expect(full).toContainText('$3,000 saved so far');
  await full.click();
  await expect(step(page)).toContainText('A good start. Pick your goal next.');
  await expect(step(page)).not.toContainText('Checked off');
});

test('a $3,000 goal the app started doesn\u2019t count as picked once 3 months comes to more',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',137000),...fundGoal({target:300000,saved:300000})});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(lab(page,'Full emergency fund')).toContainText('$3,000 of $4,110 to $8,220');
});

test('Together goes by what is saved too, not by one person\u2019s finished fund',async({page,neon})=>{
  const people=[{id:'a',name:'Maya',income:420000},{id:'b',name:'Lee',income:300000,fs:{o:0,done:['first','full'],no:[],cur:'debt',pc:0}}];
  await openFund(page,neon,{...fixedIn('2027-03',137000),...fundGoal({who:'shared',saved:300000})},{people,links:{u1:'a',u2:'b'},jointField:{done:{first:'x',debt:'x',full:'x'}}});
  await page.evaluate(()=>{scope='all';scopeTouched=true;render()});
  await page.getByRole('button',{name:'Full map'}).click();
  const full=page.locator('.fd-lab').filter({hasText:'Our emergency fund'});
  await expect(full).toContainText('$3,000 of $4,110 to $8,220');
  await full.click();
  await expect(step(page).getByRole('button',{name:/done/i})).toHaveCount(0);
});

test('once it is done, the first $1,000 says just that, and the whole amount stays on the full fund',async({page,neon})=>{
  await openFund(page,neon,{...fixedIn('2027-03',200000),...fundGoal({saved:500000})});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(lab(page,'First $1,000')).toHaveText('First $1,000 saved$1,000 saved');
  await expect(lab(page,'Full emergency fund')).toContainText('$5,000 of $6,000 to $12,000');
  await lab(page,'First $1,000').click();
  await expect(first(page)).toContainText('Checked offYou\u2019ve saved$1,000');
  await expect(first(page)).not.toContainText('$5,000');
  await expect(first(page).getByLabel('Saved so far')).toHaveCount(0);
  await first(page).getByRole('button',{name:'Close'}).click();
  await lab(page,'Full emergency fund').click();
  await expect(step(page).getByLabel('Saved so far')).toHaveValue('5000.00');
});

test('the first $1,000 is green only while $1,000 is saved, even if it was marked done before',async({page,neon})=>{
  await openMap(page,neon,{...fundGoal({saved:40000}),'cfg/cash-nw':{...sampleDocs()['cfg/cash-nw'],field:{...early.field,done:{first:'2027-02-01'}}}});
  const one=lab(page,'First $1,000'),save=async(name,v)=>{await page.evaluate(k=>openStep(k),name);const w=name==='first'?first(page):step(page);await w.getByLabel('Saved so far').fill(v);await w.getByRole('button',{name:'Save'}).click();await expect(w).toHaveCount(0)};
  await expect(one).toContainText('You are here, 40%$400 of $1,000');
  await one.click();
  await expect(first(page).getByRole('button',{name:/done/i})).toHaveCount(0);
  await expect(first(page)).toContainText('This turns green when what\u2019s saved reaches $1,000.');
  await first(page).getByRole('button',{name:'Close'}).click();
  await save('first','999.99');
  await expect(one).toContainText('You are here');
  await save('first','1000');
  await expect(one).toHaveText('First $1,000 saved$1,000 saved');
  await page.evaluate(()=>fieldSettle());
  await save('full','600');
  await expect(one).toContainText('You are here, 60%$600 of $1,000');
  await expect.poll(()=>neon.saved('goal',g=>g.id==='ef'&&g.saved===60000)).toBe(true);
});

test('Together tracks a shared first $1,000, and each person\u2019s own tab only shows it',async({page,neon})=>{
  const people=[{id:'a',name:'Maya',income:420000},{id:'b',name:'Lee',income:300000}];
  await openMap(page,neon,{},{people,links:{u1:'a',u2:'b'}});
  const at=n=>page.evaluate(id=>{scope=id;scopeTouched=true;render()},n);
  await at('all');await page.evaluate(()=>openStep('first'));
  await first(page).getByLabel('Saved so far').fill('400');
  await first(page).getByRole('button',{name:'Save'}).click();
  await expect(first(page)).toHaveCount(0);
  await expect.poll(()=>neon.saved('goal',g=>g.name==='Emergency fund'&&g.saved===40000&&g.who==='shared')).toBe(true);
  await at('a');await page.evaluate(()=>openStep('first'));
  await expect(first(page)).toContainText('$600.00 to go. The goal is $1,000.');
  await expect(first(page)).toContainText('change it on the Together tab');
  await expect(first(page).getByLabel('Saved so far')).toHaveCount(0);
});

/* a 401(k) that comes out of each paycheck */
test('401(k) from a paycheck adds itself up, and never touches income or the budget',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{});
  const k=page.getByRole('dialog',{name:'Max your 401(k)'}),kp=page.getByRole('dialog',{name:'401(k) from my paycheck'});
  const money=()=>page.evaluate(()=>[income('all'),JSON.stringify(monthData('2027-02','all').tot),Object.keys(state.expenses).length]);
  await page.locator('#fieldbox').getByText('Max your Roth IRA').first().waitFor();
  const before=await money();
  await page.evaluate(()=>openStep('k401'));
  await k.getByRole('button',{name:'Set my percentage and match'}).click();
  await kp.getByRole('button',{name:'Dollar amount'}).click();
  await kp.getByRole('button',{name:'Save'}).click();
  await expect(kp.getByRole('alert')).toContainText('Enter the amount');
  await kp.getByLabel('Taken out of each paycheck').fill('250');
  await kp.getByRole('button',{name:'Save'}).click();
  await expect(kp.getByRole('alert')).toContainText('payday');
  await kp.getByLabel('Your last payday').fill('2027-02-05');
  await kp.getByRole('button',{name:'It\u2019s been the same since January'}).click();
  await expect(kp.getByLabel('In so far for 2027')).toHaveValue('750.00');        // Jan 8, Jan 22, Feb 5
  await expect(kp).toContainText('you\u2019ll have $6,500.00 in by the end of 2027');
  await kp.getByRole('button',{name:'Save'}).click();
  await expect(page.locator('.ov:not([hidden])')).toHaveCount(0);
  await page.evaluate(()=>openStep('k401'));
  await expect(k).toContainText('$750.00 in');
  await expect(k).toContainText('$250.00 every 2 weeks');
  await expect(k).toContainText('Next: Fri, Feb 19');
  await expect.poll(()=>neon.saved('cfg',e=>e.field?.pay?.c===25000&&e.field.put[2027].k401===75000)).toBe(true);
  expect(await money()).toEqual(before);
  await page.clock.setSystemTime(new Date('2027-02-19T10:00:00-06:00'));
  await page.evaluate(()=>openStep('k401'));
  await expect(k).toContainText('$1,000.00 in');
  await k.getByLabel('Fix the total for 2027').fill('900');                       // typed on a payday, so that payday is already in it
  await k.getByRole('button',{name:'Save'}).click();
  await expect(k).toHaveCount(0);
  await page.evaluate(()=>openStep('k401'));
  await expect(k).toContainText('$900.00 in');
  await k.getByRole('button',{name:'Change my paycheck 401(k)'}).click();
  await kp.getByRole('button',{name:'Stop adding it'}).click();
  await expect(k).toContainText('$900.00 in');
  await expect(k.getByRole('button',{name:'Set my percentage and match'})).toBeVisible();
});

test('401(k) from a paycheck can be added from Investing or income, before the field is set up',async({app:page,neon})=>{
  const kp=page.getByRole('dialog',{name:'401(k) from my paycheck'}),inv=page.getByRole('dialog',{name:'Investing',exact:true});
  await page.getByRole('button',{name:/Edit income/}).click();
  await page.getByRole('button',{name:'My 401(k) comes out before this'}).click();
  await expect(kp).toBeVisible();
  await kp.getByRole('button',{name:'Close'}).click();
  await page.evaluate(()=>openBucket('invest'));
  await inv.getByRole('button',{name:'Set my percentage and match'}).click();
  await kp.getByRole('button',{name:'Dollar amount'}).click();
  await kp.getByLabel('Taken out of each paycheck').fill('100');
  await kp.getByLabel('How often you\u2019re paid').selectOption('w');
  await kp.getByLabel('Your last payday').fill('2027-04-16');
  await kp.getByRole('button',{name:'Save'}).click();
  await expect(inv).toContainText('$100.00 in 2027');                              // no total typed: starts with the last payday
  await expect.poll(()=>neon.saved('cfg',e=>e.field?.pay?.c===10000&&!e.field.start)).toBe(true);
  await inv.getByRole('button',{name:'Close'}).click();
  await tab(page,'Plan');await page.locator('#fieldcard').click();
  await expect(page.locator('#fieldbox')).toContainText('What have you already grown?');
  await page.getByRole('button',{name:/^Start at/}).click();
  await expect.poll(()=>neon.saved('cfg',e=>!!e.field?.start&&e.field.pay?.c===10000&&e.field.put[2027].k401===0)).toBe(true);
});

test('paydays are counted right for every schedule, across years and up to the limit',async({app:page})=>{
  const days=(f,d,a,b)=>page.evaluate(([f,d,a,b])=>kpDays({c:1,f,d},a,b),[f,d,a,b]);
  expect((await days('w','2027-01-01','2026-12-31','2027-12-31')).length).toBe(53);
  expect(await days('b','2027-06-04','2026-12-31','2027-02-05')).toEqual(['2027-01-01','2027-01-15','2027-01-29']);
  expect(await days('b','2027-01-01','2027-03-01','2027-04-01')).toEqual(['2027-03-12','2027-03-26']);   // across the clock change
  expect(await days('s','2027-01-15','2027-01-31','2027-03-31')).toEqual(['2027-02-15','2027-02-28','2027-03-15','2027-03-30']);
  expect(await days('s','2027-01-31','2027-01-31','2027-03-31')).toEqual(['2027-02-16','2027-02-28','2027-03-16','2027-03-31']);
  expect(await days('m','2026-11-30','2026-12-01','2027-02-28')).toEqual(['2026-12-30','2027-01-30','2027-02-28']);
  const total=(F,y,t)=>page.evaluate(([F,y,t])=>kpTotal(F,y,2550000,t),[F,y,t]);
  const F={pay:{c:100000,f:'b',d:'2026-12-18'},put:{2026:{k401:900000,at:'2026-12-10'}}};
  expect(await total(F,2026,'2027-03-01')).toBe(1000000);     // last year stays as it ended
  expect(await total(F,2027,'2027-01-01')).toBe(100000);      // and the new one starts from zero
  expect(await total({pay:{c:300000,f:'w',d:'2027-01-08'}},2027,'2027-12-31')).toBe(2550000);
  expect(await total({pay:{c:'x',f:'w',d:'2027-01-08'},put:{2027:{k401:500}}},2027,'2027-12-31')).toBe(500);
});

test('a 401(k) can be a percentage of total pay with a match in parts, and the match never uses up the limit',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{});
  const k=page.getByRole('dialog',{name:'Max your 401(k)'}),kp=page.getByRole('dialog',{name:'401(k) from my paycheck'}),alert=kp.getByRole('alert'),save=()=>kp.getByRole('button',{name:'Save'}).click();
  await page.getByRole('button',{name:'Full map'}).click();
  await page.getByRole('button',{name:/Max your 401\(k\)/}).click();
  await k.getByRole('button',{name:'Set my percentage and match'}).click();
  await save();
  await expect(alert).toContainText('Enter your total pay');
  await kp.getByLabel('Your total pay, before anything comes out').fill('65000');       // a year, so $2,500 every 2 weeks
  await kp.getByLabel('Goes into your 401(k)').fill('140');
  await save();
  await expect(alert).toContainText('Pick a percentage');
  await kp.getByRole('button',{name:'5%',exact:true}).click();
  await kp.getByLabel('Match part 1, how much they match').fill('100%');
  await save();
  await expect(alert).toContainText('how much of your pay that covers');
  await kp.getByLabel('Match part 1, of how much of your pay').fill('3');
  await kp.getByRole('button',{name:/Add a second part/}).click();
  await kp.getByLabel('Match part 2, how much they match').fill('50');
  await kp.getByLabel('Match part 2, of how much of your pay').fill('3');
  await expect(kp).toContainText('You: $125.00 each paycheck. Your company: $100.00, or 4% of your pay. Put in 6% to get the whole match.');
  await kp.getByRole('button',{name:'10%',exact:true}).click();
  await expect(kp).toContainText('You: $250.00 each paycheck. Your company: $112.50, or 4.5% of your pay.');
  await expect(kp).not.toContainText('to get the whole match');
  await kp.getByLabel('Your last payday').fill('2027-02-05');
  await kp.getByRole('button',{name:'It\u2019s been the same since January'}).click();
  await expect(kp).toContainText('To fill it you\u2019d need about 44%.');         // $24,750 over 23 paydays of $2,500
  await save();
  await expect(page.locator('.ov:not([hidden])')).toHaveCount(0);                                 // back on the map
  await page.getByRole('button',{name:/Max your 401\(k\)/}).click();
  await expect(k).toContainText('$750.00 in, $24,750.00 to go');                    // only the person's own part
  await expect(k).toContainText('10% of pay, $250.00 every 2 weeks');
  await expect(k).toContainText('Your company adds $112.50 (4.5% of pay) each time, about $2,925 a year.');
  await expect.poll(()=>neon.saved('cfg',e=>{const p=e.field?.pay;return p?.c===25000&&p.g===250000&&p.gy===6500000&&p.pc===10&&p.m===11250&&JSON.stringify(p.mt)==='[[100,3],[50,3]]'})).toBe(true);
  await k.getByRole('button',{name:'Change my paycheck 401(k)'}).click();
  await expect(kp.getByLabel('Your total pay, before anything comes out')).toHaveValue('65000.00');
  await expect(kp.getByLabel('Match part 2, how much they match')).toHaveValue('50');
  await kp.getByLabel('Is that a year or a paycheck?').selectOption('p');
  await kp.getByLabel('Your total pay, before anything comes out').fill('3000');
  await kp.getByRole('button',{name:'Remove match part 2'}).click();
  await expect(kp).toContainText('You: $300.00 each paycheck. Your company: $90.00, or 3% of your pay.');
  const earn=(mt,pc)=>page.evaluate(([mt,pc])=>kpEarn(mt,pc),[mt,pc]);
  expect(await earn([[100,3],[50,3]],2)).toBe(2);
  expect(await earn([[100,3],[50,3]],6)).toBe(4.5);
  expect(await earn([[50,6]],20)).toBe(3);
});

test('the 401(k) steps are green only when the numbers get there, even if they were marked done before',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{field:{start:'2026-01-02',done:{first:'x',match:'x',full:'x',debt:'x',roth:'x',k401:'x'},put:{2027:{k401:426600,at:'2027-02-09'}}}});
  const m=page.locator('.fd-lab').filter({hasText:'company match'}),k=page.locator('.fd-lab').filter({hasText:'Max your 401(k)'}),box=page.getByRole('dialog',{name:'Max your 401(k)'}),mb=page.getByRole('dialog',{name:'Get the full 401(k) company match'}),kp=page.getByRole('dialog',{name:'401(k) from my paycheck'});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(m).toContainText('You are here');
  await expect(k).toContainText('$4,266 of $25,500 for 2027');
  await k.click();
  await expect(box).toContainText('$4,266.00 in');
  await expect(box.getByRole('button',{name:/done/i})).toHaveCount(0);
  await box.getByLabel('Put in so far for 2027').fill('25500');
  await box.getByRole('button',{name:'Save'}).click();
  await expect(k).toContainText('Done');
  // the match
  const put=async(open,pc)=>{await m.click();await mb.getByRole('button',{name:open}).click();if(open.startsWith('Add')){await kp.getByLabel('Your total pay, before anything comes out').fill('65000');await kp.getByLabel('Match part 1, how much they match').fill('100');await kp.getByLabel('Match part 1, of how much of your pay').fill('6');await kp.getByLabel('Your last payday').fill('2027-02-05')}await kp.getByLabel('Goes into your 401(k)').fill(pc);await kp.getByRole('button',{name:'Save'}).click();await expect(page.locator('.ov:not([hidden])')).toHaveCount(0)};
  await put('Add up my 401(k) from each paycheck','5');
  await expect(m).toContainText('You are here');
  await m.click();
  await expect(mb).toContainText('You put in 5% of the 6% it takes');
  await mb.getByRole('button',{name:'Close'}).click();
  await put('Change my paycheck 401(k)','6');
  await expect(m).toContainText('Done');
  await m.click();
  await expect(mb).toContainText('You get the whole match');
  await expect(mb.locator('.sub')).toHaveCount(0);
});

test('the match step is green for every way of putting in enough, and says what is missing when it is not',async({page,neon})=>{
  const at='2026-12-30T14:00:00-06:00',done={first:'x',match:'x'},base={c:15000,f:'b',d:'2026-12-18'},pc={...base,g:250000,pc:6};
  await onField(page,neon,at,{field:{start:'2026-01-02',done,put:{2026:{k401:426600,at:'2026-12-29'}}}});
  const see=F=>page.evaluate(F=>{const s={s:''};matchStep(s,F);return[s.done,s.s]},F);
  for(const mt of [[[100,3],[50,3]],[[100,6]],[[50,6]],[[100,1.1],[50,2.2],[25,2.7]]])expect((await see({pay:{...pc,mt}}))[0]).toBe(true);
  expect(await see({pay:{...pc,mt:[[100,3],[50,6]]}})).toEqual([false,'You put in 6% of the 9% it takes']);
  expect(await see({pay:pc})).toEqual([false,'Add how much your company matches']);
  expect(await see({pay:{...base,m:7500}})).toEqual([false,'Add your percentage and match']);
  expect((await see({pay:pc,mq:{up:6}}))[0]).toBe(true);
  expect((await see({pay:{...base,m:7500},mq:{pc:6,up:6}}))[0]).toBe(true);
  expect((await see({mq:{pc:6,up:'6'}}))[0]).toBe(false);
  // only a total was typed, like someone who ticked this step before it went by the numbers
  const m=page.locator('.fd-lab').filter({hasText:'company match'}),debt=page.locator('.fd-lab').filter({hasText:'Clear your debt'}),mb=page.getByRole('dialog',{name:'Get the full 401(k) company match'}),kp=page.getByRole('dialog',{name:'401(k) from my paycheck'});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(m).toContainText('You are here, add your match');
  await m.click();
  await mb.getByRole('button',{name:'Save'}).click();
  await expect(mb).toContainText('Enter the percentage of your pay you put in');
  await mb.getByLabel('How much of your pay you put in').fill('4');
  await mb.getByLabel('Your company matches up to').fill('6%');
  await mb.getByRole('button',{name:'Save'}).click();
  await expect(page.locator('.ov:not([hidden])')).toHaveCount(0);
  await expect(m).toContainText('You are here, 66%');
  await m.click();
  await mb.getByLabel('How much of your pay you put in').fill('6');
  await mb.getByRole('button',{name:'Save'}).click();
  await expect(m).toContainText('Done');
  await expect(debt).toContainText('You are here');
  await expect.poll(()=>neon.saved('cfg',e=>e.field?.mq?.pc===6&&e.field.mq.up===6)).toBe(true);
  // a lower percentage on the paycheck 401(k) wins, the match from the step still counts, and stopping it never brings the old 6% back
  await m.click();await mb.getByRole('button',{name:'Add up my 401(k) from each paycheck'}).click();
  await kp.getByLabel('Your total pay, before anything comes out').fill('65000');
  await kp.getByLabel('Goes into your 401(k)').fill('3');
  await kp.getByLabel('Your last payday').fill('2026-12-18');
  await kp.getByRole('button',{name:'Save'}).click();
  await expect(m).toContainText('You are here, 50%');
  await m.click();
  await expect(mb.getByLabel('How much of your pay you put in')).toHaveCount(0);
  await mb.getByRole('button',{name:'Change my paycheck 401(k)'}).click();
  await kp.getByRole('button',{name:'Stop adding it'}).click();
  await mb.getByRole('button',{name:'Close'}).click();
  await expect(m).toContainText('You are here, add your percentage');
});

test('a match in two parts is saved the way the boxes show it, and turns the step green',async({page,neon})=>{
  // 6% and the pay were saved, but the match never was: its boxes used to show 100, 3, 50 and 3 as examples, and Save dropped them
  await onField(page,neon,'2026-12-30T14:00:00-06:00',{field:{start:'2026-01-02',done:{first:'x'},pay:{c:15000,f:'b',d:'2026-12-18',g:250000,pc:6}}});
  const m=page.locator('.fd-lab').filter({hasText:'company match'}),mb=page.getByRole('dialog',{name:'Get the full 401(k) company match'}),kp=page.getByRole('dialog',{name:'401(k) from my paycheck'}),change=async()=>{await m.click();await mb.getByRole('button',{name:'Change my paycheck 401(k)'}).click()};
  const a1=kp.getByLabel('Match part 1, how much they match'),b1=kp.getByLabel('Match part 1, of how much of your pay'),a2=kp.getByLabel('Match part 2, how much they match'),b2=kp.getByLabel('Match part 2, of how much of your pay'),save=kp.getByRole('button',{name:'Save'});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(m).toContainText('You are here, add your match');
  await change();
  for(const b of [a1,b1])await expect(b).toHaveAttribute('placeholder','0%');
  await kp.getByRole('button',{name:/Add a second part/}).click();
  await expect(a2).toHaveValue('50');await expect(b2).toHaveValue('3');
  await save.click();
  await expect(kp).toContainText('Fill in the first part of the match too.');
  await a1.fill('100');await b1.fill('3');
  await kp.getByRole('button',{name:'Add another part'}).click();
  await save.click();
  await expect(kp).toContainText('Fill in this part of the match, or remove it.');
  await kp.getByRole('button',{name:'Remove match part 3'}).click();
  await expect(kp).toContainText('4.5% of your pay');
  await save.click();
  await expect(m).toContainText('Done');
  await expect(page.locator('.fd-lab').filter({hasText:'Clear your debt'})).toContainText('You are here');
  await expect.poll(()=>neon.saved('cfg',e=>JSON.stringify(e.field?.pay?.mt)==='[[100,3],[50,3]]')).toBe(true);
  await change();
  for(const [b,v] of [[a1,'100'],[b1,'3'],[a2,'50'],[b2,'3']])await expect(b).toHaveValue(v);
});

test('someone without a 401(k) or a match can skip it, without it turning green',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{field:{start:'2026-01-02',done:{first:'x',full:'x',debt:'x'},no:{roth:'x'}}});
  const m=page.locator('.fd-lab').filter({hasText:'company match'}),k=page.locator('.fd-lab').filter({hasText:'Max your 401(k)'});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(m).toContainText('You are here');
  await m.click();await page.getByRole('button',{name:'My job doesn\u2019t offer a match'}).click();
  await expect(m).toContainText('No company match');
  await expect(k).toContainText('You are here');
  await k.click();await page.getByRole('button',{name:'I don\u2019t have a 401(k)'}).click();
  await expect(k).toContainText('No 401(k)');
  await expect(page.locator('.fd-lab').filter({hasText:'Invest beyond that'})).toContainText('You are here');
  await expect(page.locator('#fieldbox')).toContainText('3 of 8 steps grown');
  await expect.poll(()=>neon.saved('cfg',e=>!!e.field?.no?.match&&!!e.field.no.k401)).toBe(true);
  expect(await page.evaluate(()=>fRead(fSnap(fieldData())))).toMatchObject({done:['first','debt','full'],no:['match','roth','k401'],cur:'beyond'});
  await m.click();await page.getByRole('button',{name:'My job does offer a match'}).click();
  await expect(m).toContainText('You are here');
});

test('the Roth IRA step is green only at the limit, and can be skipped without losing what was entered',async({page,neon})=>{
  await onField(page,neon,'2027-02-10T10:00:00-06:00',{field:{start:'2026-01-02',done:{first:'x',full:'x',debt:'x',roth:'x'},no:{match:'x'},put:{2027:{roth:300000}}}});
  const r=page.locator('.fd-lab').filter({hasText:'Max your Roth IRA'}),box=page.getByRole('dialog',{name:'Max your Roth IRA'});
  await page.getByRole('button',{name:'Full map'}).click();
  await expect(r).toContainText('You are here');                                  // marked done before, with $3,000 of $7,500 in
  await r.click();
  await expect(box.getByRole('button',{name:/done/i})).toHaveCount(0);
  await box.getByRole('button',{name:'Skip this step'}).click();
  await expect(r).toContainText('Skipped, $3,000 in');
  await expect(page.locator('.fd-lab').filter({hasText:'Max your 401(k)'})).toContainText('You are here');
  await r.click();await box.getByRole('button',{name:'Put it back on my path'}).click();
  await expect(r).toContainText('You are here');
  await r.click();await box.getByLabel('Put in so far for 2027').fill('7500');await box.getByRole('button',{name:'Save'}).click();
  await expect(r).toContainText('Done');
  await page.clock.setSystemTime(new Date('2028-01-02T10:00:00-06:00'));await page.evaluate(()=>render());
  await expect(r).toContainText('You are here');                                  // a new year, a new limit
});

test('Together opens your own Roth IRA step instead of ticking it',async({page,neon})=>{
  const people=[{id:'a',name:'Maya',income:420000},{id:'b',name:'Lee',income:300000}];
  await openFund(page,neon,{},{people,links:{u1:'a',u2:'b'}});
  await page.evaluate(()=>{scope='all';scopeTouched=true;render();openStep('roth')});
  await page.getByRole('dialog',{name:'Max your Roth IRAs'}).getByRole('button',{name:'Open mine'}).click();
  await expect(page.getByRole('dialog',{name:'Max your Roth IRA',exact:true}).getByLabel('Put in so far for 2027')).toBeVisible();
});

/* ---------- the hidden money coach ---------- */
const chat=(page,...qs)=>page.evaluate(qs=>{let ctx=null,r;for(const q of qs){r=coachReply(q,ctx);ctx=r.ctx||null}return[r.a,...(r.p||[]),r.used||''].join(' ')},qs);

test('the coach is hidden until it is switched on for this device',async({app:page})=>{
  const b=page.getByRole('button',{name:'Ask coach'}),logo=page.locator('.brand img');
  await expect(b).toHaveCount(0);
  for(let i=0;i<7;i++)await logo.click();
  await expect(b).toBeVisible();
  await page.goto('/?coach=off');await expect(page.locator('#gate')).toBeHidden();await expect(b).toHaveCount(0);
  await page.goto('/?coach=test');await expect(b).toBeVisible();
  await page.goto('/');await expect(b).toBeVisible();
});

test('the coach answers what is left, saving for a car, and renting or buying',async({app:page})=>{
  expect(await chat(page,'How much of my budget do I have left? This month?')).toContain('You have $2,327.20 left of this month’s $4,200.00.');
  expect(await chat(page,'how much spending do I have left')).toContain('$1,217.20 left of $1,260.00');
  expect(await chat(page,'How long would it take for me to save up for this new car?')).toContain('How much does the car cost?');
  expect(await chat(page,'How long would it take for me to save up for this new car?','thirty thousand')).toContain('About 6 years, so around April 2033.');
  expect(await chat(page,'How long to save for a car','$30,000','I already have 6,000','what if I save $800 a month')).toContain('About 2 years and 6 months');
  expect(await chat(page,'how much do I need to save a month to buy a $25k car in 2 years')).toContain('save $1,042 a month');
  expect(await chat(page,'does it make sense for me to buy this house or continue renting?')).toContain('What’s the price of the house?');
  const h=await chat(page,'does it make sense for me to buy this house or continue renting?','400 thousand','20 percent');
  expect(h).toContain('Renting comes out ahead if you stay 7 years');expect(h).toContain('Loan payment $2,174');expect(h).toContain('$1,380, from what you logged');
  const cheap=await page.evaluate(()=>[cbHome({price:30000000,down:6000000,rent:300000,rate:4},10),cbHome({price:12000000,down:12000000,rent:0,rate:5},1)].map(r=>[r.even,Math.round(r.pay),r.diff>0]));
  expect(cheap[0][0]).toBeGreaterThan(0);expect(cheap[0]).toEqual([cheap[0][0],114580,true]);expect(cheap[1]).toEqual([0,0,false]);   // $240,000 at 4% is $1,145.80 a month
  expect(await chat(page,'should I buy bitcoin')).toContain('I can’t pick investments');
  expect(await chat(page,'how much is left on my car loan')).toContain('You owe $8,700.00 on Car loan.');
});

test('the coach logs a purchase the way it was said, and Undo takes it back',async({app:page,neon})=>{
  await page.goto('/?coach=test');await expect(page.locator('#gate')).toBeHidden();
  await page.getByRole('button',{name:'Ask coach'}).click();
  const c=page.getByRole('dialog',{name:'Money coach'}),say=async t=>{await c.getByLabel('Your question').fill(t);await c.getByRole('button',{name:'Ask',exact:true}).click()};
  const type=c.getByRole('button',{name:'I’ll type instead'});if(await type.count())await type.click();
  await say('Hey, um, yeah, I just went to the grocery store. I want to log $3.71 into my fixed cost. With the hash or with the tag groceries.');
  await expect(c).toContainText('Logged $3.71 in Fixed costs, tagged Groceries.');
  await expect.poll(()=>neon.saved('expense',e=>e.cents===371&&e.group==='fixed'&&e.tag==='Groceries'&&e.name==='Grocery store'&&e.date==='2027-04-20'&&e.who==='a')).toBe(true);
  await c.getByRole('button',{name:'Undo'}).click();
  await expect(c).toContainText('Undone');
  await expect.poll(()=>neon.saved('expense',e=>e.cents===371)).toBe(false);
  await say('I spent 12 bucks at Chipotle yesterday');
  await expect(c).toContainText('a fixed cost or spending?');
  await c.getByRole('button',{name:'Spending',exact:true}).click();
  await expect.poll(()=>neon.saved('expense',e=>e.name==='Chipotle'&&e.cents===1200&&e.group==='spend'&&e.date==='2027-04-19')).toBe(true);
  await say('undo that');await expect(c).toContainText('I took that back');
  await expect.poll(()=>neon.saved('expense',e=>e.name==='Chipotle')).toBe(false);
  const n=await page.evaluate(()=>Object.keys(state.expenses).length);   // none of these are something to log
  for(const q of['log $3 for coffee and $5 for lunch','can I afford a $200 jacket','I want to buy a car for $20,000','I got paid $500','should I spend $40 on shoes'])await chat(page,q);
  expect(await page.evaluate(()=>Object.keys(state.expenses).length)).toBe(n);
  await page.keyboard.press('Escape');await expect(c).toHaveCount(0);
});

test('in a shared budget the coach counts only your part, and logs as you',async({page,neon})=>{
  await openFund(page,neon,{},{people:[{id:'a',name:'Maya',income:400000},{id:'b',name:'Lee',income:300000}],links:{u1:'a',u2:'b'}});
  const o=await page.evaluate(()=>{state.expenses={x:{id:'x',name:'Dinner',cents:5000,group:'spend',need:false,who:'b',date:ymd(new Date())},y:{id:'y',name:'Movie',cents:4000,group:'spend',need:false,who:'shared',split:['a','b'],date:ymd(new Date())}};
    const a=coachReply('how much spending do I have left').a,r=coachReply('log $10 for snacks in spending');return[a,state.expenses[r.undo].who]});
  expect(o).toEqual(['Spending: $1,180.00 left of $1,200.00.','a']);
});

test('the coach asks before it listens, talks back, can be muted, and falls back to typing',async({page,neon})=>{
  await page.addInitScript(()=>{
    window.recs=[];window.said=[];const SR=function(){recs.push(this);this.start=()=>{this.on=true};this.abort=()=>{this.on=false}};
    Object.defineProperty(window,'SpeechRecognition',{value:SR,configurable:true});
    window.SpeechSynthesisUtterance=function(t){this.text=t};
    Object.defineProperty(window,'speechSynthesis',{value:{speak:u=>said.push(u),cancel(){}}});
  });
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');neon.addHouse('h1','u1',sampleDocs());
  await page.addInitScript(()=>{localStorage.setItem('cc_neon_session','session_token=test');localStorage.setItem('cc-repseen:h1','2027-03')});
  await page.goto('/?coach=test');await expect(page.locator('#gate')).toBeHidden();
  await page.getByRole('button',{name:'Ask coach'}).click();
  const c=page.getByRole('dialog',{name:'Money coach'}),live=()=>page.evaluate(()=>recs.filter(r=>r.on).length);
  await expect(c).toContainText('your browser may send the sound');expect(await live()).toBe(0);
  await c.getByRole('button',{name:'Turn on voice'}).click();
  await expect(c).toContainText('I’m listening');expect(await live()).toBe(1);
  await page.evaluate(()=>{const r=recs.at(-1);r.onresult({results:[[{transcript:'how much of my budget is left this month'}]]});r.on=false;r.onend()});
  await expect(c).toContainText('Your coach is talking');await expect(c).toContainText('You have $2,327.20 left');
  expect(await live()).toBe(0);expect(await page.evaluate(()=>said.at(-1).text)).toContain('$1,217.20 for Spending');
  await page.evaluate(()=>said.at(-1).onend());
  await expect(c).toContainText('I’m listening');expect(await live()).toBe(1);
  await c.getByRole('button',{name:'Mute'}).click();await expect(c).toContainText('You’re muted');expect(await live()).toBe(0);
  await c.getByRole('button',{name:'Muted'}).click();expect(await live()).toBe(1);
  await page.evaluate(()=>recs.at(-1).onerror({error:'service-not-allowed'}));
  await expect(c).toContainText('Tap the microphone on your keyboard');expect(await live()).toBe(0);
  await c.getByRole('button',{name:'Talk instead'}).click();expect(await live()).toBe(1);
  await c.getByRole('button',{name:'End'}).click();await expect(c).toHaveCount(0);expect(await live()).toBe(0);
});

/* sharing the how-to video: the browser's share sheet is replaced with one that writes down what it was given */
const openHow=async(page,mode)=>{
  await page.evaluate(mode=>{
    window.shared=[];let first=true;
    Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>mode!=='nofiles'});
    Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{
      if(mode==='slow'&&first){first=false;throw new DOMException('tap again','NotAllowedError')}
      window.shared.push(d.files?{name:d.files[0].name,type:d.files[0].type,size:d.files[0].size}:d);
    }});
    watchHow();
  },mode);
  return page.locator('.vidbox').getByRole('button').first();
};
test('Share video sends the video itself, and Close still works',async({app:page})=>{
  const b=await openHow(page,'files');await expect(b).toHaveText('Share video');await b.click();
  await expect.poll(()=>page.evaluate(()=>window.shared)).toEqual([{name:'How Sown works.mp4',type:'video/mp4',size:statSync(new URL('../how-it-works.mp4',import.meta.url)).size}]);
  await expect(b).toBeEnabled();await expect(b).toHaveText('Share video');
  await page.locator('.vidbox').getByRole('button',{name:'Close'}).click();
  await expect(page.locator('.vidbox')).toHaveCount(0);
});
test('Share video asks for one more tap when the download took too long',async({app:page})=>{
  const b=await openHow(page,'slow');await b.click();
  await expect(b).toHaveText('Ready. Tap to share');await b.click();
  await expect.poll(()=>page.evaluate(()=>window.shared.length)).toBe(1);
  await expect(b).toHaveText('Share video');
});
test('Share video sends a link where files cannot be shared',async({app:page})=>{
  const b=await openHow(page,'nofiles');await b.click();
  await expect.poll(()=>page.evaluate(()=>window.shared.length)).toBe(1);
  const text=await page.evaluate(()=>window.shared[0].text);
  expect(text).toContain('http://localhost:8097/how-it-works.mp4');
  expect(text).toContain('http://localhost:8097/?new=1');
  expect(text).not.toContain('join=');
});

/* sample previews: what someone with nothing in the app sees */
const blank=async(page,neon,docs={})=>{
  neon.signedIn=neon.addUser('u1','Maya','maya@example.com','correct-horse');
  neon.addHouse('h1','u1',{'cfg/main':{people:[{id:'a',name:'Maya',income:0}],links:{u1:'a'},onboarded:true,personal:true,pFixed:50,pSpend:30,pSave:10,pInvest:10},...docs});
  await page.addInitScript(()=>localStorage.setItem('cc_neon_session','session_token=test'));
  await page.goto('/');await expect(page.locator('#gate')).toBeHidden();await page.clock.runFor(3000);
};
test('an empty app shows a sample on every page, and none of it is saved',async({page,neon})=>{
  await blank(page,neon);
  const S=page.locator('.sm'),is=k=>expect(S).toHaveAttribute('data-k',k);
  const before=JSON.stringify([...neon.houses.h1.docs.keys()]);
  await is('budget');await expect(page.locator('#groups')).toBeHidden();
  for(const [p,secs] of Object.entries({calendar:['expenses','reports'],cash:[],field:[],journey:[],forecast:[],goals:[],payoffs:[],rank:['assets','networth','trend','ranking','credit']})){
    await page.evaluate(x=>go(x),p);await is(p);await expect(S.locator('.sm-pill')).toHaveText('Sample');
    for(const s of secs){await page.locator('main:not([hidden]) .flowbar [data-s="'+s+'"]').click();await is(s)}
  }
  await page.clock.runFor(5000);
  expect(JSON.stringify([...neon.houses.h1.docs.keys()])).toBe(before);
});
test('a sample goes away when something real is added, or when it is hidden',async({page,neon})=>{
  await blank(page,neon);const S=page.locator('.sm');
  await S.getByRole('button',{name:'Set my monthly income'}).click();
  await page.getByRole('dialog',{name:'Edit income'}).getByRole('textbox').fill('3200');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(S).toHaveAttribute('data-k','log');await expect(page.locator('#groups')).toContainText('$1,600.00');
  await S.getByRole('button',{name:'Add your first expense'}).click();
  const add=page.getByRole('dialog',{name:'Quick add'});
  await add.getByLabel('Amount').fill('4.75');await add.getByRole('button',{name:/^Spending/}).click();
  await expect(S).toHaveCount(0);await expect(page.locator('#fab')).toBeVisible();
  await tab(page,'Cash');await S.getByRole('button',{name:'Log my last shift'}).click();
  await page.locator('#cash-amt').fill('85');await page.locator('.cashform [type=submit]').click();
  await expect(page.locator('#cash-bal')).toHaveText('$85.00');await expect(S).toHaveCount(0);
  await plan(page,'goals');await S.getByRole('button',{name:'Hide this sample'}).click();
  await expect(S).toHaveCount(0);await expect(page.locator('#goals .empty')).toBeVisible();
  await page.reload();await expect(page.locator('#goals .empty')).toBeVisible();await expect(S).toHaveCount(0);
});
test('a budget with things in it shows no samples',async({app:page})=>{
  for(const p of ['budget','calendar','cash','forecast','goals','payoffs','rank']){await page.evaluate(x=>go(x),p);await expect(page.locator('.sm')).toHaveCount(0)}
});
test('hiding a sample on one account leaves it there for another account on the same phone',async({page,neon})=>{
  await blank(page,neon);const S=page.locator('.sm');
  await tab(page,'Cash');await S.getByRole('button',{name:'Hide this sample'}).click();await expect(S).toHaveCount(0);
  neon.addUser('u2','Sam','sam@example.com','correct-horse');
  neon.addHouse('h2','u2',{'cfg/main':{people:[{id:'a',name:'Sam',income:0}],links:{u2:'a'},onboarded:true,personal:true,pFixed:50,pSpend:30,pSave:10,pInvest:10}});
  const swap=async email=>{await page.evaluate(()=>backend.signOut());await expect(page.locator('#gate')).toBeVisible();await page.evaluate(e=>backend.signIn(e,'correct-horse'),email);await expect(page.locator('#gate')).toBeHidden();await tab(page,'Budget');await expect(S).toHaveAttribute('data-k','budget');await tab(page,'Cash')};
  await swap('sam@example.com');await expect(S).toHaveAttribute('data-k','cash');
  await swap('maya@example.com');await expect(S).toHaveCount(0);
});

/* ---------- the lock ---------- */
const openSafe=async page=>{await page.evaluate(()=>{$('settings').hidden=false;setSec('safe')});await page.locator('#lockbox').scrollIntoViewIfNeeded()};
const lockIt=async page=>{
  await openSafe(page);await page.locator('#lockbox').getByRole('button',{name:'Lock my budget'}).click();
  await page.getByRole('button',{name:'Get my recovery code'}).click();
  const code=await page.locator('.lockcode').textContent(),box=page.getByRole('alertdialog',{name:'Save your recovery code'});
  await box.getByLabel('Last 4 characters of the code').fill('0000');await box.getByRole('button',{name:'Lock my budget'}).click();
  await expect(box).toContainText('aren\u2019t the last 4');
  await box.getByLabel('Last 4 characters of the code').fill(code.slice(-4));await box.getByRole('button',{name:'Lock my budget'}).click();
  await expect(page.locator('#lockbox')).toContainText('Locked.');
  return code;
};
const readable=/Rent|Dinner|Maya|138000|Lisbon|Car loan|8200/;
const stored=neon=>JSON.stringify([...neon.houses.h1.docs]);
test('a locked budget is unreadable on the server, and still works on the phone',async({app:page,neon})=>{
  expect(stored(neon)).toMatch(readable);
  const code=await lockIt(page),raw=code.replaceAll('-','');
  expect(raw).toMatch(/^[A-Z2-9]{24}$/);
  expect(stored(neon)).not.toMatch(readable);
  neon.sent=[];
  await page.evaluate(()=>{$('settings').hidden=true;
    dbm.doc('expenses/e9').set({id:'e9',name:'Secret gift',cents:10000,group:'spend',who:'a',date:'2027-04-19',created:1});
    setCfg({pFixed:45,pSpend:35})});
  await expect.poll(()=>neon.houses.h1.docs.has('expense/e9')).toBe(true);
  await expect.poll(()=>page.evaluate(()=>backend.pending())).toBe(0);
  await expect(page.locator('#totline')).toContainText('$1,972.80');
  expect(neon.sent.join()+stored(neon)).not.toMatch(/Secret gift|Maya|pFixed/);
  expect(neon.sent.join()+stored(neon),'the code never leaves the phone').not.toContain(raw);
  await page.reload();
  await expect(page.locator('#totline')).toContainText('$1,972.80');
  expect(await page.evaluate(()=>state.cfg.pFixed)).toBe(45);
});
test('a new phone needs the code, a wrong one opens nothing, and a password reset does not replace it',async({app:page,neon})=>{
  const code=await lockIt(page);
  await page.evaluate(()=>backend.signOut());
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('cc-lock:')).length)).toBe(0);
  neon.users['maya@example.com'].password='a-new-password';   // as a reset email does
  const before=stored(neon);
  await page.getByPlaceholder('Email',{exact:true}).fill('maya@example.com');
  await page.getByPlaceholder('Password',{exact:true}).fill('a-new-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.locator('#gatebox')).toContainText('Your budget is locked');
  await page.getByLabel('Recovery code').fill('ABCD-EFGH-JKLM-NPQR-STUV-WXYZ');
  await page.getByRole('button',{name:'Open my budget'}).click();
  await expect(page.locator('#gatebox')).toContainText('doesn\u2019t open this budget');
  await page.clock.runFor(20000);
  expect(stored(neon),'nothing is written while it is locked').toBe(before);
  await page.getByLabel('Recovery code').fill(code.toLowerCase().replaceAll('-',' '));
  await page.getByRole('button',{name:'Open my budget'}).click();
  await expect(page.locator('#totline')).toContainText('$1,872.80');
});
test('turning the lock off brings everything back, and another phone asks before it goes along',async({app:page,neon})=>{
  const plain=()=>JSON.stringify([...neon.houses.h1.docs].map(([k,r])=>[k,r.data]).sort());
  const was=plain();await lockIt(page);
  const mine=await page.evaluate(()=>Object.entries(localStorage).find(([k])=>k.startsWith('cc-lock:')));
  await page.locator('#lockbox').getByRole('button',{name:'Turn off the lock'}).click();
  await page.getByRole('button',{name:'Turn it off'}).click();
  await expect(page.locator('#lockbox').getByRole('button',{name:'Lock my budget'})).toBeVisible();
  expect(plain()).toBe(was);
  await page.evaluate(([k,v])=>localStorage.setItem(k,v),mine);   // a phone that still believes it is locked
  await page.reload();
  await expect(page.locator('#gatebox')).toContainText('The lock was turned off');
  await page.getByRole('button',{name:'I turned it off, continue'}).click();
  await expect(page.locator('#gate')).toBeHidden();
  await expect(page.locator('#totline')).toContainText('$1,872.80');
});
test('a lost code: starting over needs DELETE typed, and gives an empty budget',async({app:page,neon})=>{
  await lockIt(page);
  await page.evaluate(()=>Object.keys(localStorage).filter(k=>/^cc-(lock:|cache)/.test(k)).forEach(k=>localStorage.removeItem(k)));
  await page.reload();
  await page.getByRole('button',{name:'I lost my code'}).click();
  await page.getByRole('button',{name:'Delete and start over'}).click();
  expect(neon.houses.h1,'nothing is deleted without typing DELETE').toBeTruthy();
  await page.getByLabel('Type DELETE').fill('delete');
  await page.getByRole('button',{name:'Delete and start over'}).click();
  await expect.poll(()=>!!neon.houses.h1).toBe(false);
  await expect.poll(()=>neon.saved('cfg',c=>c.people?.[0].name==='Maya')).toBe(true);
});
test('signing out of a locked budget shows the code first',async({app:page})=>{
  const code=await lockIt(page);
  await page.evaluate(()=>signOutAsk());
  const box=page.getByRole('alertdialog',{name:'Do you have your recovery code?'});
  await expect(box).toContainText(code);
  await box.getByRole('button',{name:'Sign out'}).click();
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
});
