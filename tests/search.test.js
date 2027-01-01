'use strict';
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const Plugin=require('../main');const {searchSelect}=require('../src/ui/search');const {RelationModal}=require('../src/views/views');
let plugin;afterEach(()=>{plugin?.onunload();env.reset();});

async function setup(){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}

test('可搜索选择器：输入过滤、点击选中、回车确认',()=>{
 const parent=document.createElement('div');
 const picked=[];
 const picker=searchSelect(parent,{options:[{value:'a',label:'买牛奶',hint:'任务'},{value:'b',label:'写周报',hint:'任务'},{value:'c',label:'项目A',hint:'项目'}],placeholder:'搜索任务…',onPick:o=>picked.push(o.value)});
 const input=parent.querySelector('.flow-search-select-input');
 assert.equal(parent.querySelectorAll('.flow-search-select-item').length,3);
 input.value='牛奶';
 input.dispatchEvent(new window.Event('input'));
 assert.equal(parent.querySelectorAll('.flow-search-select-item').length,1);
 assert.match(parent.querySelector('.flow-search-select-count').textContent,/匹配 1 \/ 3/);
 parent.querySelector('.flow-search-select-item').click();
 assert.deepEqual(picked,['a']);
 input.value='';
 input.dispatchEvent(new window.Event('input'));
 input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown'}));
 input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter'}));
 assert.deepEqual(picked,['a','b']);
 // 不传 onPick 时只改值，不关闭；getValue 拿到选中的值
 const second=searchSelect(document.createElement('div'),{options:[{value:'x',label:'X'},{value:'y',label:'Y'}]});
 second.setValue('y');
 assert.equal(second.getValue(),'y');
});

test('侧边栏关联任务弹窗：输入关键字筛选任务，点一下即写进关联属性',async()=>{
 const {app,p}=await setup();
 for(const folder of ['项目','项目/待处理','任务','任务/待处理'])await app.vault.createFolder(folder);
 const host=await app.vault.create('项目/待处理/宿主.md','---\ntype: project\nstatus: doing\ncreated: 2026-12-12\n---\n\n# 宿主\n');
 await app.vault.create('任务/待处理/买牛奶.md','---\ntype: task\nstatus: inbox\ncreated: 2026-12-12\n---\n\n# 买牛奶\n');
 await app.vault.create('任务/待处理/写周报.md','---\ntype: task\nstatus: todo\ncreated: 2026-12-12\n---\n\n# 写周报\n');
 await p.core.rebuildIndex();
 app.workspace.activeFile=host;
 const modal=new RelationModal(p,{type:'Task'});
 modal.open();
 const input=modal.contentEl.querySelector('.flow-search-select-input');
 assert(input,'关联弹窗应带搜索框');
 assert.equal(modal.contentEl.querySelectorAll('.flow-search-select-item').length,2);
 input.value='牛奶';
 input.dispatchEvent(new window.Event('input'));
 const items=modal.contentEl.querySelectorAll('.flow-search-select-item');
 assert.equal(items.length,1,'应按关键字过滤出 1 条');
 items[0].click();
 await env.flush();
 const raw=p.core.index.get(host.path).rawFm;
 assert.match(String(raw['关联任务']||''),/买牛奶/);
});

test('可搜索选择器：中文输入法选字回车不误选项目',()=>{
 const parent=document.createElement('div');
 const picked=[];
 searchSelect(parent,{options:[{value:'a',label:'买牛奶'},{value:'b',label:'写周报'}],onPick:o=>picked.push(o.value)});
 const input=parent.querySelector('.flow-search-select-input');
 const ev=new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
 Object.defineProperty(ev,'isComposing',{value:true});
 input.dispatchEvent(ev);
 assert.deepEqual(picked,[]);
 const ev229=new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
 Object.defineProperty(ev229,'keyCode',{value:229});
 input.dispatchEvent(ev229);
 assert.deepEqual(picked,[]);
 input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter'}));
 assert.deepEqual(picked,['a']);
});
