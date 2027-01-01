'use strict';
/* 明暗主题与插件视图跟随 */
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const Plugin=require('../main');
let plugin;afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(settings={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,...settings},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));

test('明暗主题动作切换 OpenFlow 自己的外观，不改宿主 Obsidian 主题',async()=>{
 const {app,p}=await setup({appearanceMode:'system'});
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

test('Obsidian 换主题后插件视图自动重绘，不再停在旧配色',async()=>{const {app,p}=await setup();const leaf=await p.openPanel('动作');await env.flush();assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),false,'开始时是浅色');env.document.body.classList.add('theme-dark');app.workspace.trigger('css-change');await wait(300);assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'css-change 后面板应跟着变深');});

function installSystemTheme(initialDark){
 const listeners=new Set();
 const mq={matches:!!initialDark,media:'(prefers-color-scheme: dark)',addEventListener:(type,fn)=>{if(type==='change')listeners.add(fn);},removeEventListener:(type,fn)=>{if(type==='change')listeners.delete(fn);}};
 env.window.matchMedia=()=>({get matches(){return mq.matches;},media:mq.media,addEventListener:mq.addEventListener,removeEventListener:mq.removeEventListener});
 return {mq,set(dark){mq.matches=!!dark;for(const fn of [...listeners])fn({matches:!!dark,media:mq.media});}};
}


test('系统主题监听兼容旧版 addListener 接口（旧 Android WebView / iOS WebKit）',async()=>{
 env.reset();
 const listeners=new Set();
 const mq={matches:false,media:'(prefers-color-scheme: dark)',addListener:(type,fn)=>{if(type==='change')listeners.add(fn);},removeListener:(type,fn)=>{if(type==='change')listeners.delete(fn);}};
 env.window.matchMedia=()=>({get matches(){return mq.matches;},media:mq.media,addListener:mq.addListener,removeListener:mq.removeListener});
 const app=env.createApp();app.__pluginData={settings:{startupPanel:false,appearanceMode:'system'},data:{}};
 plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();
 const leaf=await plugin.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true);
 mq.matches=true;for(const fn of [...listeners])fn({matches:true,media:mq.media});
 await wait(300);
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'旧接口收到系统变化后也应重绘');
 assert.equal(env.document.body.classList.contains('theme-dark'),false,'不改宿主主题');
 delete env.window.matchMedia;
});

test('系统切换时已打开的设置弹窗同步深浅色，且不改宿主主题',async()=>{
 env.reset();
 const system=installSystemTheme(false);
 const app=env.createApp();app.__pluginData={settings:{startupPanel:false,appearanceMode:'system'},data:{}};
 plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();
 plugin.openSettings();
 const modal=env.document.querySelector('.modal-container .modal');
 assert.ok(modal);
 assert.equal(modal.classList.contains('theme-light'),true);
 system.set(true);await wait(300);
 assert.equal(modal.classList.contains('theme-dark'),true,'弹窗容器应跟着系统变深');
 assert.equal(modal.querySelector('.flow-settings').classList.contains('theme-dark'),true,'设置页根节点应跟着系统变深');
 assert.equal(env.document.body.classList.contains('theme-dark'),false,'宿主主题类保持不变');
 system.set(false);await wait(300);
 assert.equal(modal.classList.contains('theme-light'),true,'系统切回浅色后弹窗也应恢复');
 delete env.window.matchMedia;
});

test('环境没有 matchMedia 时跟随系统退回读取宿主主题',()=>{
 const theme=require('../src/theme');
 delete env.window.matchMedia;
 env.document.body.className='theme-dark';
 assert.equal(theme.resolveDark({settings:{appearanceMode:'system'}}),true);
 env.document.body.className='theme-light';
 assert.equal(theme.resolveDark({settings:{appearanceMode:'system'}}),false);
});

test('外观模式：跟随系统读系统设置，浅色/深色可覆盖，跟随 Obsidian 读宿主',()=>{
 const theme=require('../src/theme');
 const {mq}=installSystemTheme(true);
 env.document.body.className='';
 assert.equal(theme.resolveDark({settings:{appearanceMode:'system'}}),true,'系统深色时跟随系统应为深色');
 assert.equal(theme.resolveDark({settings:{appearanceMode:'light'}}),false,'固定浅色覆盖系统深色');
 assert.equal(theme.resolveDark({settings:{appearanceMode:'dark'}}),true,'固定深色覆盖系统浅色');
 mq.matches=false;env.document.body.className='theme-dark';
 assert.equal(theme.resolveDark({settings:{appearanceMode:'system'}}),false,'系统浅色时跟随系统应为浅色');
 assert.equal(theme.resolveDark({settings:{appearanceMode:'obsidian'}}),true,'跟随 Obsidian 读宿主深色');
 assert.equal(theme.resolveDark({settings:{}}),false,'未设置时默认跟随系统');
 delete env.window.matchMedia;
});

test('系统切换深浅色时自动刷新 OpenFlow 视图，不改宿主主题',async()=>{
 env.reset();const system=installSystemTheme(false);
 const app=env.createApp();app.__pluginData={settings:{startupPanel:false},data:{}};
 plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();
 const leaf=await plugin.openPanel('动作');await env.flush();
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true,'开始为系统浅色');
 system.set(true);await wait(300);
 assert.equal(env.document.body.classList.contains('theme-dark'),false,'不应修改 Obsidian 宿主主题类');
 assert.equal(env.document.body.dataset.flowAppearance,'dark');
 assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'系统变深色后 OpenFlow 视图应重绘为深色');
 system.set(false);await wait(300);
 assert.equal(leaf.view.contentEl.classList.contains('theme-light'),true,'系统变浅色后 OpenFlow 视图应重绘为浅色');
 delete env.window.matchMedia;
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
