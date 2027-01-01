'use strict';
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const Plugin=require('../main');const {buildCtx}=require('../src/views/views');
let plugin;
afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false},data:{drafts:[{id:'d1',text:'草稿',note:'笔记.md'}]}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
function openConfirm(){return document.querySelector('.flow-confirm-modal');}
function clickButton(root,label){const b=[...root.querySelectorAll('button')].find(x=>x.textContent.trim()===label);assert(b,'找不到按钮：'+label);b.click();}

test('删除保护：速记删除需确认，取消不删、确认才删',async()=>{
 const {p}=await setup();let deleted=null;p.core.deleteCapture=async c=>{deleted=c;return true;};
 const ctx=await buildCtx(p,null,'creation');
 const pending=ctx.actions.deleteCapture({id:'c1',date:'2027-01-01',line:1,text:'速记'});
 const modal=openConfirm();assert(modal,'应弹出确认框');assert.match(modal.textContent,/删除这条速记/);
 assert.equal(deleted,null,'弹出确认时不应删除');
 clickButton(modal,'取消');assert.equal(await pending,false);assert.equal(deleted,null,'取消后不应删除');
 const pending2=ctx.actions.deleteCapture({id:'c1',date:'2027-01-01',line:1,text:'速记'});
 clickButton(openConfirm(),'删除');assert.equal(await pending2,true);assert.deepEqual(deleted,{id:'c1',date:'2027-01-01',line:1,text:'速记'});
});

test('删除保护：草稿删除需确认，取消不删、确认才保存移除',async()=>{
 const {p}=await setup();
 const ctx=await buildCtx(p,null,'creation');
 const pending=ctx.actions.deleteDraft('d1');
 const modal=openConfirm();assert(modal,'应弹出确认框');assert.match(modal.textContent,/删除这份草稿/);
 clickButton(modal,'取消');await pending;assert.equal(p.data.drafts.length,1,'取消后草稿保留');
 const pending2=ctx.actions.deleteDraft('d1');
 clickButton(openConfirm(),'删除');await pending2;assert.equal(p.data.drafts.length,0,'确认后草稿移除');
});
