// Extract the FLO.W panel action-dock button inventory from the captured demo DOM.
const fs=require('fs');
const {JSDOM}=require('jsdom');
const doc=new JSDOM('<!doctype html><body>'+fs.readFileSync('design/dom/panel-actions.html','utf8')+'</body>').window.document;
const tabs=[...doc.querySelectorAll('.flow-core-action-dock-tabs .flow-panel-tab')].map(b=>({id:b.getAttribute('data-group-id'),label:b.textContent.trim()}));
const groups=[...doc.querySelectorAll('.flow-core-action-dock-group-content')].map(g=>{
  const body=g.querySelector('.flow-core-action-dock-group-body');
  const out=[];
  for(const child of body.children){
    if(child.classList.contains('flow-core-action-dock-subgroup-title')){
      out.push({type:'title',text:child.textContent.trim(),badge:child.querySelector('.flow-core-action-dock-subgroup-badge')?.textContent.trim()||''});
    } else if(child.classList.contains('flow-core-action-dock-subgroup-divider')) out.push({type:'divider'});
    else if(child.classList.contains('flow-core-action-dock-strip-wrap')){
      const strip=child.querySelector('.flow-core-action-dock-strip');
      out.push({type:'strip',commands:[...strip.querySelectorAll('button')].map(b=>({id:b.getAttribute('data-action-id'),label:b.getAttribute('aria-label')||b.textContent.trim(),icon:b.querySelector('svg')?.outerHTML||''}))});
    } else if(child.classList.contains('flow-core-action-dock-current-object')) out.push({type:'current',html:child.outerHTML});
  }
  return {id:g.classList.contains('is-current-page')?'page':null,items:out};
});
const switcher=[...doc.querySelectorAll('.flow-unified-panel-tabrow')];
const sw=fs.readFileSync('design/dom/panel-switcher.html','utf8');
fs.writeFileSync('src/views/panel/actions-data.json',JSON.stringify({tabs,groups},null,1));
console.log(JSON.stringify({tabs,groupCount:groups.map(g=>g.items.length)},null,1));
console.log('switcher', sw.slice(0,1200));
