'use strict';
/* 明暗主题与插件视图跟随 */
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const Plugin=require('../main');
let plugin;afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(settings={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,...settings},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));

test('原生明暗命令双向切换，无成功弹窗，忽略旧浅色覆盖',async()=>{
 const {app,p}=await setup({colorScheme:'light'});
 const leaf=await p.openPanel('动作');const notices=[],ids=[];p.notify=m=>notices.push(m);
 app.commands.executeCommandById=id=>{ids.push(id);env.document.body.classList.toggle('theme-dark');return true;};
 for(const dark of [true,false]){
  await p.runAction('theme');await wait(300);
  assert.equal(env.document.body.classList.contains('theme-dark'),dark);
  assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),dark);
 }
 assert.deepEqual(ids,['theme:toggle-light-dark','theme:toggle-light-dark']);assert.deepEqual(notices,[]);
});
test('旧版按宿主当前明暗选择定向命令',async()=>{
 const {app,p}=await setup();const ids=[];
 app.commands.executeCommandById=id=>{if(id==='theme:toggle-light-dark')return false;ids.push(id);env.document.body.classList.toggle('theme-dark',id==='theme:use-dark');return true;};
 await p.runAction('theme');await p.runAction('theme');assert.deepEqual(ids,['theme:use-dark','theme:use-light']);
});
test('命令无效时保持宿主深色，不再单独把面板刷白',async()=>{
 const {app,p}=await setup({colorScheme:'light'});env.document.body.classList.add('theme-dark');
 const notices=[];p.notify=m=>notices.push(m);app.commands.executeCommandById=id=>id==='theme:toggle-light-dark';
 await p.runAction('theme');const leaf=await p.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true);assert.match(notices[0],/未切换/);
});

test('Obsidian 换主题后插件视图自动重绘，不再停在旧配色',async()=>{const {app,p}=await setup();const leaf=await p.openPanel('动作');await env.flush();assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),false,'开始时是浅色');env.document.body.classList.add('theme-dark');app.workspace.trigger('css-change');await wait(300);assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'css-change 后面板应跟着变深');});
