const fs=require('fs');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('design/dom/desktop-panel.html','utf8');
const dom=new JSDOM('<!doctype html><body>'+html+'</body>');
const doc=dom.window.document;
const slots=[...doc.querySelectorAll('.flow-unified-panel-slot')];
const out={};
slots.forEach((s,i)=>{const name=['actions','capture','recent','creation','focus','checkin'][i];fs.writeFileSync(`design/dom/panel-${name}.html`,s.outerHTML);console.log(name,(s.outerHTML.length/1024).toFixed(0)+'KB');});
const sw=doc.querySelector('.flow-unified-panel-switcher');fs.writeFileSync('design/dom/panel-switcher.html',sw.outerHTML);console.log('switcher',sw.outerHTML.length);
