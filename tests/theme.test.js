'use strict';
/* 明暗主题与插件视图跟随 Obsidian 外观 */
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const Plugin=require('../main');
let plugin;afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(settings={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,...settings},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));

test('明暗主题动作切换 OpenFlow 自己的外观，不改宿主 Obsidian 主题',async()=>{
 const {p}=await setup({appearanceMode:'obsidian'});
 const leaf=await p.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true,'开始为浅色');
 await p.runAction('theme');await wait(300);
 assert.equal(p.settings.appearanceMode,'dark');
 assert.equal(env.document.body.classList.contains('theme-dark'),false,'不应修改宿主主题类');
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true);
 await p.runAction('theme');await wait(300);
 assert.equal(p.settings.appearanceMode,'light');
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true);
});

test('跟随 Obsidian 时宿主深色下点明暗主题会切成固定浅色，宿主保持深色',async()=>{
 env.document.body.classList.add('theme-dark');
 const {p}=await setup({appearanceMode:'obsidian'});
 env.document.body.classList.add('theme-dark');
 const leaf=await p.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true);
 await p.runAction('theme');await wait(300);
 assert.equal(p.settings.appearanceMode,'light');
 assert.equal(env.document.body.classList.contains('theme-dark'),true,'宿主深色保持不变');
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true);
});

test('Obsidian 换主题后插件视图自动重绘，不再停在旧配色',async()=>{
 const {app,p}=await setup({appearanceMode:'obsidian'});
 const leaf=await p.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),false,'开始时是浅色');
 env.document.body.classList.add('theme-dark');app.workspace.trigger('css-change');await wait(300);
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'css-change 后面板应跟着变深');
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),false,'旧的浅色类应移除');
});

test('外观模式只保留跟随 Obsidian / 浅色 / 深色，旧 system 自动迁移',async()=>{
 const theme=require('../src/theme');
 assert.deepEqual(theme.MODES,['obsidian','light','dark']);
 assert.equal(theme.DEFAULT_MODE,'obsidian');
 assert.equal(theme.normalizeMode('system'),'obsidian');
 const {p}=await setup({appearanceMode:'system'});
 assert.equal(p.settings.appearanceMode,'obsidian','旧设置加载时应迁移');
 env.document.body.className='theme-dark';
 assert.equal(theme.resolveDark({settings:{appearanceMode:'obsidian'}}),true,'跟随 Obsidian 读宿主深色');
 assert.equal(theme.resolveDark({settings:{appearanceMode:'light'}}),false,'固定浅色覆盖宿主深色');
 assert.equal(theme.resolveDark({settings:{appearanceMode:'dark'}}),true,'固定深色保持深色');
 env.document.body.className='';
 assert.equal(theme.resolveDark({settings:{}}),false,'未设置时默认跟随 Obsidian 浅色');
 // 即使环境里存在 prefers-color-scheme 深色，也不应再影响 OpenFlow
 env.window.matchMedia=()=>({matches:true,media:'(prefers-color-scheme: dark)',addEventListener(){},removeEventListener(){}});
 assert.equal(theme.resolveDark({settings:{appearanceMode:'obsidian'}}),false,'不再跟随系统深浅色');
 delete env.window.matchMedia;
});

test('宿主切换深浅色时已打开的设置弹窗同步更新',async()=>{
 const {app,p}=await setup({appearanceMode:'obsidian'});
 p.openSettings();
 const modal=env.document.querySelector('.modal-container .modal');
 assert.ok(modal);
 assert.equal(modal.classList.contains('theme-light'),true);
 env.document.body.classList.add('theme-dark');app.workspace.trigger('css-change');await wait(300);
 assert.equal(modal.classList.contains('theme-dark'),true,'弹窗容器应跟着宿主变深');
 assert.equal(modal.querySelector('.flow-settings').classList.contains('theme-dark'),true,'设置页根节点应跟着宿主变深');
 env.document.body.classList.remove('theme-dark');app.workspace.trigger('css-change');await wait(300);
 assert.equal(modal.classList.contains('theme-light'),true,'宿主切回浅色后弹窗也应恢复');
});

test('固定浅色时宿主深色也不影响 OpenFlow 视图的主题标记',async()=>{
 env.document.body.className='theme-dark';
 const {p}=await setup({appearanceMode:'light'});
 env.document.body.classList.add('theme-dark');
 const leaf=await p.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true);
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),false);
 assert.equal(env.document.body.classList.contains('theme-dark'),true,'宿主仍保持自己的深色主题');
});

test('固定浅色时设置页、设置弹窗和速记弹窗都使用 OpenFlow 自己的浅色主题',async()=>{
 env.document.body.classList.add('theme-dark');
 const {p}=await setup({appearanceMode:'light'});
 env.document.body.classList.add('theme-dark');
 p.openSettings();
 const modals=env.document.querySelectorAll('.modal-container .modal');
 const settingsModal=modals[modals.length-1];
 assert.ok(settingsModal, '设置弹窗应打开');
 assert.equal(settingsModal.classList.contains('obsidian-sim'),true);
 assert.equal(settingsModal.classList.contains('theme-light'),true);
 assert.equal(settingsModal.classList.contains('theme-dark'),false);
 const settingsRoot=settingsModal.querySelector('.flow-settings');
 assert.ok(settingsRoot,'应渲染设置页');
 assert.equal(settingsRoot.classList.contains('obsidian-sim'),true);
 assert.equal(settingsRoot.classList.contains('theme-light'),true);
 assert.equal(settingsRoot.classList.contains('theme-dark'),false);
 const { QuickModal } = require('../src/ui/quick-modal');
 new QuickModal(p,'capture').open();
 await env.flush();
 const all=env.document.querySelectorAll('.modal-container .modal');
 const quickModal=all[all.length-1];
 assert.ok(quickModal.classList.contains('theme-light'));
 assert.ok(quickModal.querySelector('.flow-quick-modal'));
 assert.equal(env.document.body.classList.contains('theme-dark'),true,'宿主深色不应被插件改掉');
});
