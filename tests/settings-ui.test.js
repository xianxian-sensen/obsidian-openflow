'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const Plugin = require('../main');
const { FlowSettingTab } = require('../src/settings');

let plugin;
afterEach(() => { plugin?.onunload(); env.reset(); });

async function setup() {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, vaultMode: 'adapted' }, data: {} };
  plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  const tab = new FlowSettingTab(app, plugin);
  tab.display();
  return { app, root: tab.containerEl };
}

test('设置页：分区按常用/功能/进阶/关于排列，关于区显示版本与 GitHub 仓库', async () => {
  const { root } = await setup();
  const groups = [...root.querySelectorAll('.flow-settings-group-title')].map(node => node.textContent);
  assert.deepEqual(groups, ['常用', '功能模块', '进阶与维护', '关于']);

  const about = root.querySelector('.flow-settings-card[data-section="关于"]');
  assert.ok(about, '设置页应有关于分区');
  assert.match(about.textContent, new RegExp('v' + (plugin.manifest?.version || 'local')));
  const link = about.querySelector('.flow-setting-link');
  assert.ok(link, '关于分区应有仓库链接');
  assert.equal(link.getAttribute('href'), 'https://github.com/xianxian-sensen/obsidian-openflow');
  assert.equal(link.getAttribute('target'), '_blank');
  assert.match(link.getAttribute('rel') || '', /noopener/);
});

test('设置页：搜索显示命中分区，清空后恢复之前的展开状态', async () => {
  const { root } = await setup();
  const search = root.querySelector('[aria-label="搜索设置"]');
  const clear = root.querySelector('[aria-label="清空搜索"]');
  const cards = [...root.querySelectorAll('.flow-settings-card')];
  const guide = root.querySelector('.flow-settings-card[data-section="使用教程"]');
  const river = root.querySelector('.flow-settings-card[data-section="河流与番茄"]');
  assert.equal(guide.open, true);
  assert.equal(river.open, false);

  search.value = '事件分类';
  search.oninput();
  const visible = cards.filter(card => !card.hidden);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].dataset.section, '河流与番茄');
  assert.equal(visible[0].open, true);
  assert.equal(clear.hidden, false);
  const visibleGroups = [...root.querySelectorAll('.flow-settings-group')].filter(group => !group.hidden);
  assert.equal(visibleGroups.length, 1);
  assert.equal(visibleGroups[0].dataset.group, 'modules');

  clear.onclick();
  assert.ok(cards.every(card => !card.hidden));
  assert.equal(guide.open, true);
  assert.equal(river.open, false);
  assert.equal(clear.hidden, true);
});

test('设置页：全部展开与全部收起一次切换所有分区', async () => {
  const { root } = await setup();
  const toggle = root.querySelector('.flow-settings-expand');
  const cards = [...root.querySelectorAll('.flow-settings-card')];
  assert.equal(toggle.textContent, '全部展开');

  toggle.onclick();
  assert.ok(cards.every(card => card.open));
  assert.equal(toggle.textContent, '全部收起');

  toggle.onclick();
  assert.ok(cards.every(card => !card.open));
  assert.equal(toggle.textContent, '全部展开');
});
