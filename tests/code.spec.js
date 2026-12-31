/* Checks that only read the code. */
import {test,expect} from '@playwright/test';
import {parse} from 'acorn';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {stamped} from './stamp.js';
const root=fileURLToPath(new URL('..',import.meta.url)),read=f=>readFileSync(root+f,'utf8');
const html=read('index.html'),scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);

/* The app's files share one set of names. If two files use the same function name, the later one silently replaces
   the earlier one everywhere. That is what emptied the Payoffs page in v75. */
test('no function replaces another one with the same name',()=>{
  expect(scripts.length).toBeGreaterThan(10);
  const seen={},clash=[];
  for(const f of scripts)for(const n of parse(read(f),{ecmaVersion:'latest',locations:true}).body){
    const names=n.type==='FunctionDeclaration'?[n.id.name]:n.type==='VariableDeclaration'?n.declarations.filter(d=>d.id.type==='Identifier').map(d=>d.id.name):[];
    for(const name of names){const at=f+' line '+n.loc.start.line;if(Object.hasOwn(seen,name))clash.push(name+': '+seen[name]+' and '+at);else seen[name]=at}
  }
  expect(clash,'These names are used twice. Rename one of each pair.').toEqual([]);
});

test('every file the app loads or saves for offline use exists, and offline has them all',()=>{
  const shell=new Function(/const SHELL=\[[\s\S]*?\];/.exec(read('sw.js'))[0]+'return SHELL')().filter(f=>f!=='./');
  const styles=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]),used=[...scripts,...styles];
  expect([...used,...shell].filter(f=>!existsSync(root+f)),'missing files').toEqual([]);
  expect(used.filter(f=>!shell.includes(f)),'not in the SHELL list in sw.js').toEqual([]);
});

test('sw.js knows what every file of this version should be',()=>{
  expect(stamped()===read('sw.js'),'A file changed. Bump CACHE in sw.js, then run: node tests/stamp.js').toBe(true);
});

/* The person who runs Sown can reach the database, and privacy.html says so. Say who can't see something instead. */
test('nothing in the app says that only you can see it',()=>{
  const bad=/\bonly you (can )?see\b|\b(nobody|no one) else can see\b|visible only to you/i;
  expect([...scripts,'index.html','privacy.html','README.md'].flatMap(f=>read(f).split('\n').map((l,i)=>bad.test(l)?f+' line '+(i+1):'').filter(Boolean))).toEqual([]);
});
