'use strict';
/*
 * tests/protocol.test.js — obsidian://openflow 协议入口（伴生安卓 App 通过它唤起插件视图）。
 *
 *   obsidian://openflow?action=panel|report|action|shop|history|settings|river|today[&tab=…]
 *   obsidian://openflow?text=…  等价于快速捕捉
 *
 * 不带 action 或 action 未知时沿用旧行为：打开面板。
 */
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const M = require('../src/model');
const FlowReborn = require('../main.js');

async function setup() {
  env.reset();
  const app = env.createApp();
  app.__pluginData = {
    settings: { vaultMode: 'full', autoRoute: false, startupPanel: false, remindersEnabled: false },
    data: { ...structuredClone(M.DEFAULT_DATA), river: { categories: ['学习'], minSeconds: 60 } },
  };
  const plugin = new FlowReborn(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  return { app, plugin };
}

function handler(plugin, action = 'openflow') {
  const found = plugin._protocolHandlers.find((h) => h.action === action);
  assert.ok(found, `协议处理器 ${action} 未注册`);
  return found.handler;
}

function spy(plugin) {
  const calls = [];
  plugin.openPanel = async (tab) => { calls.push(['panel', tab]); };
  plugin.openReport = async (tab) => { calls.push(['report', tab]); };
  plugin.openAction = () => { calls.push(['action']); };
  plugin.openShop = async () => { calls.push(['shop']); };
  plugin.openHistory = async (tab) => { calls.push(['history', tab]); };
  plugin.openSettings = () => { calls.push(['settings']); };
  plugin.openFile = async (f) => { calls.push(['file', f && f.path]); };
  plugin.river.openPanel = async () => { calls.push(['river']); };
  plugin.core.capture = async (text) => { calls.push(['capture', text]); };
  plugin.core.periodic = async (kind) => {
    calls.push(['periodic', kind]);
    return { path: '日记/2026/12/2026-12-31.md' };
  };
  return calls;
}

test('协议入口已注册，且与河流的 openflow-river 协议互不覆盖', async () => {
  const { plugin } = await setup();
  const actions = plugin._protocolHandlers.map((h) => h.action);
  assert.ok(actions.includes('openflow'));
  assert.ok(actions.includes('openflow-river'));
});

test('不带 action 或未知 action 时打开面板', async () => {
  const { plugin } = await setup();
  const calls = spy(plugin);
  handler(plugin)({});
  await env.flush();
  handler(plugin)({ action: 'no-such-view' });
  await env.flush();
  assert.deepEqual(calls, [['panel', undefined], ['panel', undefined]]);
});

test('按 action 路由到面板 / 行动 / 报表 / 商店 / 历史 / 设置 / 河流', async () => {
  const { plugin } = await setup();
  const calls = spy(plugin);
  const h = handler(plugin);
  h({ action: 'panel' });
  h({ action: 'action' });
  h({ action: 'report' });
  h({ action: 'shop' });
  h({ action: 'history' });
  h({ action: 'settings' });
  h({ action: 'river' });
  await env.flush();
  assert.deepEqual(calls, [
    ['panel', undefined],
    ['action'],
    ['report', undefined],
    ['shop'],
    ['history', undefined],
    ['settings'],
    ['river'],
  ]);
});

test('do 参数与 action 等价，tab 透传给面板 / 报表 / 历史', async () => {
  const { plugin } = await setup();
  const calls = spy(plugin);
  const h = handler(plugin);
  h({ do: 'panel', tab: 'capture' });
  h({ action: 'report', tab: '总览' });
  h({ action: 'history', tab: '打开历史' });
  h({ action: 'panel', tab: '未知页签' });
  await env.flush();
  assert.deepEqual(calls, [
    ['panel', 'capture'],
    ['report', '总览'],
    ['history', '打开历史'],
    ['panel', '未知页签'],
  ]);
});

test('action=today 打开今天日笔记；带 text 时优先快速捕捉', async () => {
  const { plugin } = await setup();
  const calls = spy(plugin);
  const h = handler(plugin);
  h({ action: 'today' });
  await env.flush();
  h({ text: '记一条速记', action: 'report' });
  await env.flush();
  assert.deepEqual(calls, [
    ['periodic', 'day'],
    ['file', '日记/2026/12/2026-12-31.md'],
    ['capture', '记一条速记'],
  ]);
});
