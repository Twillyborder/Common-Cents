/* Writes what each file of the app should be into sw.js, so a phone never keeps a mix of two versions.
   Run it after changing any file the app loads: node tests/stamp.js */
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
export const shellOf=sw=>new Function(/const SHELL=\[[\s\S]*?\];/.exec(sw)[0]+'return SHELL')();
export function stamped(){
  const sw=readFileSync(root+'sw.js','utf8');
  const sums=shellOf(sw).map(u=>"  '"+u+"':'"+createHash('sha256').update(readFileSync(root+(u==='./'?'index.html':u))).digest('hex').slice(0,16)+"'");
  return sw.replace(/const SUMS=\{[\s\S]*?\};/,()=>'const SUMS={\n'+sums.join(',\n')+'\n};');
}
if(process.argv[1]===fileURLToPath(import.meta.url))writeFileSync(root+'sw.js',stamped());
