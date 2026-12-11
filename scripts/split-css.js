const fs=require('fs'), path=require('path'), postcss=require('postcss');
const dir='/root/workspace/openflow/design/css';
const files=fs.readdirSync(dir).filter(f=>f.endsWith('.css'));
let keep=0, drop=0, keptFiles={};
const out=[];
function walk(node, chain){
  // returns new nodes array
  const res=[];
  for(const child of node.nodes||[]){
    if(child.type==='rule'){
      if(/flow-|obsidian-sim/.test(child.selector)){ res.push(child); keep++; }
      else drop++;
    } else if(child.type==='atrule'){
      if(child.name==='keyframes'||child.name==='font-face'){ drop++; continue; }
      if(child.nodes){
        const kids=walk(child, chain.concat(child));
        if(kids.length){ const c=child.clone({nodes:[]}); c.nodes=kids; res.push(c); }
      }
    } else if(child.type==='comment'){ /* skip */ }
    else res.push(child);
  }
  return res;
}
for(const f of files){
  const css=fs.readFileSync(path.join(dir,f),'utf8');
  const root=postcss.parse(css,{from:f});
  const before=keep;
  const nodes=walk(root,[]);
  const kept=nodes.filter(n=>n.type==='rule'||n.type==='atrule');
  if(kept.length){ out.push(`/* ===== ${f} ===== */\n`+kept.map(n=>n.toString()).join('\n')); }
  keptFiles[f]={rules:keep-before, bytes:kept.map(n=>n.toString()).join('').length};
}
fs.writeFileSync('/root/workspace/openflow/design/css/plugin-extracted.css', out.join('\n'));
console.log(JSON.stringify({keep,drop,keptFiles},null,1));
console.log('size', fs.statSync('/root/workspace/openflow/design/css/plugin-extracted.css').size);
