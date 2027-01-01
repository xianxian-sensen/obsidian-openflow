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
  const defaults = root.querySelector('.flow-settings-card[data-section="默认设置"]');
  const river = root.querySelector('.flow-settings-card[data-section="河流与番茄"]');
  const guide = root.querySelector('.flow-settings-card[data-section="使用教程"]');
  assert.equal(defaults.open, false);
  assert.equal(river.open, false);
  assert.equal(guide.open, false);
  assert.equal(river.hidden, true);

  search.value = '事件分类';
  search.oninput();
  const visible = cards.filter(card => !card.hidden);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].dataset.section, '河流与番茄');
  assert.equal(visible[0].open, true);
  assert.equal(clear.hidden, false);
  assert.match(root.querySelector('.flow-settings-search-status').textContent, /找到 1 个相关分区/);
  const visibleGroups = [...root.querySelectorAll('.flow-settings-group')].filter(group => !group.hidden);
  assert.equal(visibleGroups.length, 1);
  assert.equal(visibleGroups[0].dataset.group, 'modules');

  clear.onclick();
  assert.equal(defaults.hidden, false);
  assert.equal(river.hidden, true);
  assert.equal(defaults.open, false);
  assert.equal(guide.open, false);
  assert.equal(clear.hidden, true);
  assert.equal(root.querySelector('.flow-settings-search-status').hidden, true);
});

test('设置页：展开本页与收起本页一次切换当前分类的分区', async () => {
  const { root } = await setup();
  const toggle = root.querySelector('.flow-settings-expand');
  const cards = [...root.querySelectorAll('.flow-settings-card')].filter(card => !card.hidden);
  assert.equal(toggle.textContent, '展开本页');

  toggle.onclick();
  assert.ok(cards.every(card => card.open));
  assert.equal(toggle.textContent, '收起本页');

  toggle.onclick();
  assert.ok(cards.every(card => !card.open));
  assert.equal(toggle.textContent, '展开本页');
});

test('设置页：分类标签直接切换显示范围，搜索时跨分类查找，点分类会退出搜索', async () => {
  const { root } = await setup();
  const tabs = [...root.querySelectorAll('.flow-settings-nav-item')];
  const common = tabs.find(node => node.textContent === '常用');
  const modules = tabs.find(node => node.textContent === '功能模块');
  assert.equal(common.getAttribute('aria-pressed'), 'true');
  assert.equal(modules.getAttribute('aria-pressed'), 'false');
  assert.equal(root.querySelector('.flow-settings-card[data-section="默认设置"]').hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="提醒设置"]').hidden, true);

  modules.onclick();
  assert.equal(common.getAttribute('aria-pressed'), 'false');
  assert.equal(modules.getAttribute('aria-pressed'), 'true');
  assert.equal(modules.classList.contains('is-active'), true);
  assert.equal(root.querySelector('.flow-settings-card[data-section="提醒设置"]').hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="默认设置"]').hidden, true);

  const search = root.querySelector('[aria-label="搜索设置"]');
  search.value = 'GitHub';
  search.oninput();
  assert.equal(root.querySelector('.flow-settings-card[data-section="关于"]').hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="提醒设置"]').hidden, true);

  common.onclick();
  assert.equal(search.value, '');
  assert.equal(common.getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('.flow-settings-card[data-section="默认设置"]').hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="关于"]').hidden, true);
});

test('设置页：强调色用于页面变量，开关行在移动端使用左右单行布局类', async () => {
  const { root } = await setup();
  assert.equal(root.style.getPropertyValue('--flow-accent'), '#86c5a8');
  const defaults = root.querySelector('.flow-settings-card[data-section="默认设置"]');
  defaults.open = true;
  const toggleRow = [...defaults.querySelectorAll('.flow-setting-row')].find(row => row.querySelector('input[type="checkbox"]'));
  assert.ok(toggleRow, '默认设置应包含开关项');
  assert.equal(toggleRow.classList.contains('flow-setting-row-toggle'), true);
  const colorInput = defaults.querySelector('input[type="color"]');
  assert.ok(colorInput, '默认设置应包含颜色选择器');
  assert.equal(colorInput.title, '点击选择颜色');
});

test('设置页：未保存过提前量时默认提前量下拉显示“当天”，不出现空白', async () => {
  const { root } = await setup();
  const select = root.querySelector('select[aria-label="默认提前量"]');
  assert.ok(select, '提醒设置应有默认提前量下拉');
  assert.equal(select.value, '0');
  assert.equal(select.options[select.selectedIndex].textContent, '当天');
});

test('设置页：任务提醒超过 4 个时默认折叠其余任务，可展开收起', async () => {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, vaultMode: 'adapted', remindersEnabled: true }, data: { reminders: {} } };
  await app.vault.createFolder('任务');
  for (let i = 1; i <= 6; i++) {
    await app.vault.create(`任务/提醒任务${i}.md`, `---\nFLO.W:\n  - Task\nStatus: Doing\n计划开始: 2027-01-0${i}\n---\n\n# 提醒任务${i}\n`);
  }
  plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  const tab = new FlowSettingTab(app, plugin);
  tab.display();
  const root = tab.containerEl;
  const items = [...root.querySelectorAll('.flow-reminder-item')];
  assert.equal(items.length, 6);
  assert.deepEqual(items.map(item => item.hidden), [false, false, false, false, true, true]);
  const more = root.querySelector('.flow-reminder-more');
  assert.ok(more);
  assert.equal(more.textContent, '展开其余 2 个任务');
  await more.onclick();
  assert.ok(items.every(item => !item.hidden));
  assert.equal(more.textContent, '收起任务列表');
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  await more.onclick();
  assert.equal(items[4].hidden, true);
  assert.equal(items[5].hidden, true);
  assert.equal(more.textContent, '展开其余 2 个任务');
});
