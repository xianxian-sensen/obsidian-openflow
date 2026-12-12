'use strict';
/* 明暗主题与插件视图跟随（1.1.6） */
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const Plugin=require('../main');
let plugin;afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(settings={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,...settings},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));

test('明暗主题：换主题接口真的生效时切 Obsidian 本体主题',async()=>{const {app,p}=await setup();await p.runAction('theme');assert.equal(app.__theme,'moonstone','浅色时应切到深色主题');assert.equal(env.document.body.classList.contains('theme-dark'),true,'body 应带上 theme-dark');assert.equal(p.settings.colorScheme,'auto','接口有效时不覆盖插件自己的明暗');await wait(260);});

test('明暗主题：没有换主题接口时退回插件明暗，面板真的变深',async()=>{const {app,p}=await setup();delete app.changeTheme;delete app.setTheme;await p.runAction('theme');assert.equal(p.settings.colorScheme,'dark','接口缺失时应切插件自己的明暗');const leaf=await p.openPanel('动作');await env.flush();assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'面板根节点应带 theme-dark');});

test('明暗主题：接口存在但调了不动，也要退回插件明暗',async()=>{const {app,p}=await setup();app.changeTheme=()=>{};delete app.setTheme;await p.runAction('theme');assert.equal(p.settings.colorScheme,'dark','空接口不应被当成成功');});

test('Obsidian 换主题后插件视图自动重绘，不再停在旧配色',async()=>{const {app,p}=await setup();const leaf=await p.openPanel('动作');await env.flush();assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),false,'开始时是浅色');env.document.body.classList.add('theme-dark');app.workspace.trigger('css-change');await wait(300);assert.equal(leaf.view.contentEl.classList.contains('theme-dark'),true,'css-change 后面板应跟着变深');});
