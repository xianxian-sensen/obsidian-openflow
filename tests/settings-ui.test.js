'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const Plugin = require('../main');
const { FlowSettingTab } = require('../src/settings');

let plugin;
afterEach(() => { plugin?.onunload(); env.reset(); });

async function setup(settings = {}) {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, vaultMode: 'adapted', ...settings }, data: {} };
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

test('设置页：搜索显示命中分区，清空后恢复之前的分层和展开状态', async () => {
  const { root } = await setup();
  const search = root.querySelector('[aria-label="搜索设置"]');
  const clear = root.querySelector('[aria-label="清空搜索"]');
  const cards = [...root.querySelectorAll('.flow-settings-card')];
  const quick = root.querySelector('.flow-quick-settings');
  const river = root.querySelector('.flow-settings-card[data-section="河流与番茄"]');
  const guide = root.querySelector('.flow-settings-card[data-section="使用教程"]');
  assert.equal(quick.hidden, false);
  assert.equal(river.open, false);
  assert.equal(guide.open, false);
  assert.equal(river.hidden, true);

  search.value = '事件分类';
  search.oninput();
  const visible = cards.filter(card => !card.hidden);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].dataset.section, '河流与番茄');
  assert.equal(visible[0].open, true);
  assert.equal(quick.hidden, true);
  assert.equal(clear.hidden, false);
  assert.match(root.querySelector('.flow-settings-search-status').textContent, /找到 1 个相关分区/);
  const visibleGroups = [...root.querySelectorAll('.flow-settings-group')].filter(group => !group.hidden);
  assert.equal(visibleGroups.length, 1);
  assert.equal(visibleGroups[0].dataset.group, 'modules');

  search.value = '启动时打开面板';
  search.oninput();
  assert.equal(quick.hidden, false);
  assert.equal(clear.hidden, false);

  clear.onclick();
  assert.equal(quick.hidden, false);
  assert.equal(river.hidden, true);
  assert.equal(river.open, false);
  assert.equal(guide.open, false);
  assert.equal(clear.hidden, true);
  assert.equal(root.querySelector('.flow-settings-search-status').hidden, true);
});

test('设置页：常用设置直接显示，功能卡片一次只展开一个且不再有展开本页按钮', async () => {
  const { root } = await setup();
  const quick = root.querySelector('.flow-quick-settings');
  assert.ok(quick, '常用分类应有直接可见的常用设置');
  assert.equal(quick.querySelector('input[aria-label="启动时打开面板"]') !== null, true);
  assert.equal(quick.querySelector('input[aria-label="标题添加时间前缀"]') !== null, true);
  assert.equal(quick.querySelector('input[aria-label="主题强调色"]') !== null, true);
  const appearance = quick.querySelector('select[aria-label="颜色模式"]');
  assert.ok(appearance, '常用设置应有颜色模式');
  assert.deepEqual([...appearance.options].map(o => [o.value, o.textContent]), [['system', '跟随系统'], ['obsidian', '跟随 Obsidian 外观'], ['light', '浅色'], ['dark', '深色']]);
  assert.equal(appearance.value, 'system');
  assert.equal(root.querySelector('.flow-settings-expand'), null);

  const cards = [...root.querySelectorAll('.flow-settings-card')].filter(card => card.dataset.group === 'common');
  assert.equal(cards.length, 2);
  cards[0].open = true;
  cards[0].dispatchEvent(new env.window.Event('toggle'));
  cards[1].open = true;
  cards[1].dispatchEvent(new env.window.Event('toggle'));
  assert.equal(cards[0].open, false, '展开新卡片时应收起上一张');
  assert.equal(cards[1].open, true);
});

test('设置页：低频操作收进更多选项，默认折叠', async () => {
  const { root } = await setup();
  const taskMore = root.querySelector('.flow-settings-card[data-section="任务系统 2.0"] details.flow-more');
  assert.ok(taskMore);
  assert.equal(taskMore.open, false);
  assert.match(taskMore.textContent, /建立任务仪表盘与模板/);
  assert.match(taskMore.textContent, /任务目录/);
  const diaryMore = root.querySelector('.flow-settings-card[data-section="日记"] details.flow-more');
  assert.ok(diaryMore);
  assert.equal(diaryMore.open, false);
  assert.match(diaryMore.textContent, /迁移旧日笔记到日记/);
  assert.match(diaryMore.textContent, /旧日笔记文件夹/);
});

test('设置页：依赖项随开关渐进显示，关闭提醒或自动路由时隐藏次级内容', async () => {
  const { root } = await setup({ remindersEnabled: false, autoRoute: false });
  const advanceRow = root.querySelector('select[aria-label="默认提前量"]').closest('.flow-setting-row');
  const reminderEntry = root.querySelector('.flow-reminder-entry');
  assert.equal(advanceRow.hidden, true);
  assert.equal(reminderEntry.hidden, true);
  const routeExtra = root.querySelector('.flow-route-extra');
  assert.equal(routeExtra.hidden, true);

  const remindersToggle = root.querySelector('input[aria-label="启用计划提醒"]');
  remindersToggle.checked = true;
  remindersToggle.dispatchEvent(new env.window.Event('change'));
  await env.flush();
  assert.equal(advanceRow.hidden, false);
  assert.equal(reminderEntry.hidden, false);

  const routeToggle = root.querySelector('input[aria-label="启用自动路由"]');
  routeToggle.checked = true;
  routeToggle.dispatchEvent(new env.window.Event('change'));
  await env.flush();
  assert.equal(routeExtra.hidden, false);
});

test('设置页：分类标签直接切换显示范围，搜索时跨分类查找，点分类会退出搜索', async () => {
  const { root } = await setup();
  const tabs = [...root.querySelectorAll('.flow-settings-nav-item')];
  const common = tabs.find(node => node.textContent === '常用');
  const modules = tabs.find(node => node.textContent === '功能模块');
  const commonGroup = root.querySelector('.flow-settings-group[data-group="common"]');
  assert.equal(common.getAttribute('aria-pressed'), 'true');
  assert.equal(modules.getAttribute('aria-pressed'), 'false');
  assert.equal(commonGroup.hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="提醒设置"]').hidden, true);

  modules.onclick();
  assert.equal(common.getAttribute('aria-pressed'), 'false');
  assert.equal(modules.getAttribute('aria-pressed'), 'true');
  assert.equal(modules.classList.contains('is-active'), true);
  assert.equal(root.querySelector('.flow-settings-card[data-section="提醒设置"]').hidden, false);
  assert.equal(commonGroup.hidden, true);

  const search = root.querySelector('[aria-label="搜索设置"]');
  search.value = 'GitHub';
  search.oninput();
  assert.equal(root.querySelector('.flow-settings-card[data-section="关于"]').hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="提醒设置"]').hidden, true);

  common.onclick();
  assert.equal(search.value, '');
  assert.equal(common.getAttribute('aria-pressed'), 'true');
  assert.equal(commonGroup.hidden, false);
  assert.equal(root.querySelector('.flow-settings-card[data-section="关于"]').hidden, true);
});

test('设置页：强调色用于页面变量，开关行在移动端使用左右单行布局类', async () => {
  const { root } = await setup();
  assert.equal(root.style.getPropertyValue('--flow-accent'), '#86c5a8');
  const quick = root.querySelector('.flow-quick-settings');
  const toggleRow = [...quick.querySelectorAll('.flow-setting-row')].find(row => row.querySelector('input[type="checkbox"]'));
  assert.ok(toggleRow, '常用设置应包含开关项');
  assert.equal(toggleRow.classList.contains('flow-setting-row-toggle'), true);
  const colorInput = quick.querySelector('input[type="color"]');
  assert.ok(colorInput, '常用设置应包含颜色选择器');
  assert.equal(colorInput.title, '点击选择颜色');
});

test('设置页：未保存过提前量时默认提前量下拉显示“当天”，不出现空白', async () => {
  const { root } = await setup();
  const select = root.querySelector('select[aria-label="默认提前量"]');
  assert.ok(select, '提醒设置应有默认提前量下拉');
  assert.equal(select.value, '0');
  assert.equal(select.options[select.selectedIndex].textContent, '当天');
});

test('设置页：任务提醒进入独立管理弹窗，支持搜索和单任务展开', async () => {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, vaultMode: 'adapted', remindersEnabled: true }, data: { reminders: {} } };
  await app.vault.createFolder('任务');
  for (let i = 1; i <= 6; i++) {
    await app.vault.create(`任务/提醒任务${i}.md`, `---\nFLO.W:\n  - Task\nStatus: Doing\n计划开始: 2099-01-0${i}\n---\n\n# 提醒任务${i}\n`);
  }
  plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  const tab = new FlowSettingTab(app, plugin);
  tab.display();
  const root = tab.containerEl;
  assert.equal(root.querySelectorAll('.flow-reminder-task').length, 0, '设置页不再直接铺开任务提醒表单');
  const manage = root.querySelector('.flow-reminder-entry .flow-setting-button');
  assert.ok(manage);
  assert.match(manage.textContent, /管理任务提醒（6）/);
  await manage.onclick();

  const modal = document.querySelector('.flow-reminders-modal');
  assert.ok(modal, '应打开任务提醒管理弹窗');
  const tasks = [...modal.querySelectorAll('.flow-reminder-task')];
  assert.equal(tasks.length, 6);
  assert.ok(modal.querySelectorAll('.flow-reminder-group').length >= 1);

  const search = modal.querySelector('[aria-label="搜索任务提醒"]');
  search.value = '提醒任务5';
  search.oninput();
  const visible = tasks.filter(item => !item.hidden);
  assert.equal(visible.length, 1);
  assert.match(visible[0].querySelector('.flow-reminder-task-name').textContent, /提醒任务5/);
  const clear = modal.querySelector('[aria-label="清空任务搜索"]');
  assert.equal(clear.hidden, false);
  clear.onclick();
  assert.ok(tasks.every(item => !item.hidden));

  tasks[0].open = true;
  tasks[0].dispatchEvent(new env.window.Event('toggle'));
  tasks[1].open = true;
  tasks[1].dispatchEvent(new env.window.Event('toggle'));
  assert.equal(tasks[0].open, false, '同一时间只展开一个任务');
  assert.equal(tasks[1].open, true);
  assert.equal(tasks[1].querySelector('select[aria-label="提醒依据"]').value, '计划开始');
  assert.equal(tasks[1].querySelector('select[aria-label="提前天数"]').value, '0');
});
