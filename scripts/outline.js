// Print an element tree outline of a captured demo DOM fragment.
const fs=require('fs');
const {JSDOM}=require('jsdom');
const [,,file,rootSel,depthArg]=process.argv;
const html=fs.readFileSync(file,'utf8');
const dom=new JSDOM('<!doctype html><body>'+html+'</body>');
const doc=dom.window.document;
const root=rootSel?doc.querySelector(rootSel):doc.body.firstElementChild;
const maxDepth=Number(depthArg||4);
function walk(el,d,out){
  if(!el||el.nodeType!==1)return;
  const cls=el.className&&typeof el.className==='string'?'.'+el.className.trim().split(/\s+/).join('.'):'';
  let ownText='';
  for(const n of el.childNodes) if(n.nodeType===3) ownText+=n.textContent;
  ownText=ownText.replace(/\s+/g,' ').trim().slice(0,40);
  const kids=[...el.children];
  out.push('  '.repeat(d)+el.tagName.toLowerCase()+cls+(ownText?'  「'+ownText+'」':'')+(kids.length?`  (${kids.length})`:''));
  if(d<maxDepth) for(const k of kids) walk(k,d+1,out);
}
const out=[];walk(root,0,out);console.log(out.join('\n'));
