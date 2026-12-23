/* Turns a bank transaction into a Common Cents expense, or says why it should be skipped. */
const GROUP={utilities:'fixed',phone:'fixed',insurance:'fixed',loan:'fixed',tax:'fixed',software:'fixed',investment:'invest'};
const TAG={dining:'Dining',bar:'Dining',groceries:'Groceries',fuel:'Gas',transport:'Transport',transportation:'Transport',health:'Health',shopping:'Shopping',clothing:'Clothing',entertainment:'Fun',accommodation:'Travel',utilities:'Utilities',phone:'Phone',insurance:'Insurance',education:'Education',home:'Home',electronics:'Electronics',software:'Subscriptions',charity:'Giving'};
const CARD_PAY=/\b(credit card|card|crd|cardmember|epay|autopay)\b.*\b(payment|pymt|pmt|autopay|epay)\b|\b(payment|pymt|pmt) (thank you|to .*card)\b|\bthank you\b.*\bpayment\b/i;
const TRANSFER=/\b(online|internal|mobile|account)? ?transfer (to|from)\b|\bxfer\b|\btransfer (to|from) (savings|checking)\b/i;

/* exact dollars-string to cents, no floating point */
export function toCents(s){
  const m=/^(-?)(\d+)(?:\.(\d{1,2})\d*)?$/.exec(String(s).trim());
  if(!m)return null;
  return (m[1]?-1:1)*(Number(m[2])*100+Number((m[3]||'').padEnd(2,'0')));
}
const tidy=s=>String(s||'').replace(/\s+/g,' ').trim();
const title=s=>s===s.toUpperCase()?s.toLowerCase().replace(/(^|[\s&-])([a-z])/g,(_,a,b)=>a+b.toUpperCase()):s;

/* creditOut: sign Teller uses for a purchase on a credit card ('positive' or 'negative') */
export function classify(tx,account,{creditOut='positive'}={}){
  const signed=toCents(tx.amount);
  if(!signed||tx.status!=='posted')return null;
  const d=tx.details||{},desc=tidy(tx.description),cat=d.category||'general';
  const out=account.type==='credit'&&creditOut==='positive'?signed>0:signed<0;
  let skip=null;
  if(CARD_PAY.test(desc))skip='Card payment';
  else if(!out)skip=account.type==='credit'?'Refund or payment':'Money in';
  else if(tx.type==='transfer'||TRANSFER.test(desc))skip='Transfer';
  return{id:tx.id,date:tx.date,name:title(tidy(d.counterparty&&d.counterparty.name)||desc||'Bank transaction').slice(0,80),
    cents:Math.abs(signed),grp:GROUP[cat]||'spend',tag:TAG[cat]||null,skip};
}
