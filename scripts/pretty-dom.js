// Print a pretty-ish excerpt of a captured demo DOM around a selector.
const fs=require('fs');
const [,,file,needle,back,whole]=process.argv;
const s=fs.readFileSync(file,'utf8');
const i=s.indexOf(needle);
if(i<0){console.error('not found');process.exit(1);}
const start=Math.max(0,i-Number(back||1500));
const end=Number(whole||4000);
let chunk=s.slice(start,start+end);
// crude pretty print
chunk=chunk.replace(/></g,'>\n<');
console.log(chunk.split('\n').slice(0,200).join('\n'));
