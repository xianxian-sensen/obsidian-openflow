'use strict';
/*
 * tests/load.test.js — offline integration tests for the bundled plugin.
 *
 * Run: node --test tests/*.test.js
 *
 * These tests drive main.js exactly the way Obsidian would: they construct the
 * plugin with a mock App/Vault/Workspace, call onload(), fire layout-ready, and
 * render all three views.  Known plugin bugs are kept as `` tests
 * (the expected/correct behaviour is asserted, so the TODO output documents the
 * failure) and are listed in tests/REPORT.md.
 */

const { test, afterEach } = require('node:test');
const assert = require('node:assert');

const env = require('./register.js');
const M = require('../src/model.js');
const FlowReborn = require('../main.js');
const { PanelView } = require('../src/panel.js');
const { QuickModal } = require('../src/ui/quick-modal');
const { ReportView, ActionView } = require('../src/reports.js');
const { SettingsModal } = require('../src/settings.js');

// Capture uncaught/guarded errors so a missing mock API cannot masquerade as a
// passing test.  `test()` bodies are sequential in this file.
const consoleErrors = [];
const originalConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map((a) => (a && a.stack ? a.stack.split('\n')[0] : String(a))).join(' '));
  originalConsoleError(...args);
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const today = M.dayKey();
const shiftDay = (n) => M.dayKey(new Date(new Date(today + 'T12:00:00').getTime() + n * 86400000));
const compact = (date) => date.replace(/-/g, '');
const dailyPath = (date) => '笔记/Log/' + compact(date) + ' - 日笔记.md';

function emptyData() {
  return { captures: [], habits: [], checks: {}, focusSessions: [], timer: null, favorites: [], favoriteGroups: ['默认'], recent: [], drafts: [], goals: {}, sprint: null, wordDaily: {}, countdowns: [], activity: {}, reminders: {}, notified: {} };
}

async function seedLibrary(app) {
  const vault = app.vault;
  for (const folder of ['任务', '任务/待处理', '笔记', '笔记/Log']) await vault.createFolder(folder);
  await vault.create('任务/写测试.md', [
    '---',
    'FLO.W:',
    '  - Task',
    'Status: Doing',
    '计划开始: ' + today + 'T09:00',
    '计划结束: ' + shiftDay(1) + 'T18:00',
    '---',
    '',
    '# 写测试',
    '',
    '- [ ] 第一步',
    '- [ ] 第二步',
    '',
    '正文 hello 世界',
    '',
  ].join('\n'));
  await vault.create('任务/待处理/买牛奶.md', '---\nFLO.W:\n  - Task\nStatus: Todo\n---\n\n# 买牛奶\n\n- [ ] 两盒\n');
  for (const date of [today, shiftDay(-1)]) {
    await vault.create(dailyPath(date), [
      '---',
      'FLO.W:',
      '  - Note',
      '笔记类型: Log',
      '日期: ' + date,
      '---',
      '',
      '# ' + date + ' 日笔记',
      '',
      '## 快速捕捉',
      '',
      '## 今日打卡',
      '',
    ].join('\n'));
  }
}

async function setup(options = {}) {
  env.reset();
  consoleErrors.length = 0;
  const app = env.createApp();
  app.__pluginData = {
    settings: { vaultMode:'full', autoRoute:true, startupPanel: false, remindersEnabled: false, ...(options.settings || {}) },
    data: options.data ? options.data : emptyData(),
  };
  if (options.seed !== false) await seedLibrary(app);
  const plugin = new FlowReborn(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  assertNoInternalErrors('setup/onload');
  return { app, plugin };
}

function internalErrorPattern() {
  return /MOCK_MISSING|is not a function|Cannot read propert|Cannot set propert|Cannot read properties of undefined|undefined is not a function/;
}

function assertNoInternalErrors(label = '') {
  const consoleBad = consoleErrors.filter((line) => internalErrorPattern().test(line));
  assert.deepEqual(consoleBad, [], '测试台/插件运行中出现内部错误 (' + label + '); 首条: ' + (consoleBad[0] || ''));
  const noticeBad = env.notices.filter((n) => internalErrorPattern().test(n.message));
  assert.deepEqual(noticeBad.map((n) => n.message), [], '插件通知中出现内部错误 (' + label + ')');
  const missing = env.missingLog.filter(Boolean);
  assert.deepEqual(missing, [], 'mock-obsidian 未实现的 API 被调用: ' + missing.join(', '));
}

function findButton(root, text) {
  return [...root.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === text) || null;
}

function submitModal(modal, values = {}) {
  const form = modal.contentEl.querySelector('form');
  assert.ok(form, '弹窗中应该有 form');
  const fields = [...form.querySelectorAll('input,textarea,select')];
  for (const [index, value] of Object.entries(values)) {
    const el = fields[Number(index)];
    assert.ok(el, '弹窗缺少第 ' + index + ' 个字段');
    if (el.type === 'checkbox') el.checked = !!value;
    else el.value = value;
  }
  form.onsubmit({ preventDefault() {} });
  return form;
}

async function settled() {
  await env.flush();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await env.flush();
}

function panelTextError(text) {
  return /暂时无法显示|读取失败/.test(text);
}

// 每个测试结束后统一检查：没有 mock 缺口、没有内部异常被 guard 吞掉。
afterEach(() => assertNoInternalErrors('afterEach'));

// ---------------------------------------------------------------------------
// 1. Plugin lifecycle
// ---------------------------------------------------------------------------
test('onload 注册视图、命令、侧栏图标与设置页，且不抛错', async () => {
  const { app, plugin } = await setup();
  assert.deepEqual([...app.workspace._viewFactories.keys()].sort(), ['openflow-action', 'openflow-history', 'openflow-panel', 'openflow-report', 'openflow-river-panel', 'openflow-shop', 'openflow-timeline']);
  const ids = plugin._commands.map((c) => c.id);
  const base = ids.filter((id) => !id.startsWith('river-'));
  assert.equal(base.length, 21);
  assert.deepEqual(base.sort(), ['action', 'capture', 'complete', 'dashboard-calendar', 'dashboard-project', 'dashboard-task', 'import-tasks', 'import-tasks-all', 'initialize', 'manage', 'migrate-diary', 'new-task', 'panel', 'quick-record', 'quick-task', 'report', 'settings', 'shop', 'task-setup', 'today', 'usage-report']);
  assert.deepEqual(ids.filter((id) => id.startsWith('river-')).sort(), ['river-add-entry', 'river-history', 'river-open-panel', 'river-point-entry', 'river-pomodoro', 'river-quick-switch', 'river-stop-current', 'river-test-write', 'river-timeline', 'river-toggle-capsule', 'river-undo']);
  for (const command of plugin._commands) assert.match(command.name, /^(OpenFlow|河流)：/, '命令名称前缀: ' + command.id);
  assert.equal(plugin._ribbon.length, 4);
  assert.equal(plugin._settingTabs.length, 1);
  assert.equal(plugin._intervals.length, 1, '插件应注册 1 秒主循环');
  assert.equal(plugin.manifest.version, require('../package.json').version, '视图里显示的版本号应与 package.json 一致');
  // 主循环 tick 在无计时器时不抛错
  await plugin.tick();
  await settled();
  assertNoInternalErrors('lifecycle-tick');
});


test('报表无数据变化的重复布局刷新保留 DOM，不重复播放数字动画',async()=>{const {plugin}=await setup();const leaf=await plugin.openReport();const root=leaf.view.contentEl.querySelector('.flow-core-report-root');await leaf.view.render();await leaf.view.render();assert.equal(leaf.view.contentEl.querySelector('.flow-core-report-root'),root);});


test('时间轴命令打开独立页面，重复打开复用标签页', async () => {
 const {app,plugin}=await setup();
 const command=plugin._commands.find(c=>c.id==='river-timeline');assert.ok(command);
 const first=await command.callback();await command.callback();
 assert.equal(app.workspace.getLeavesOfType('openflow-timeline').length,1);
 assert.equal(first.view.getDisplayText(),'OpenFlow 时间轴');
 assert.equal(first.view.contentEl.querySelectorAll('.flow-timeline-week button').length,7);
 await first.view.onClose();
});

test('原生设置页分类可编辑保存，不修改历史和当前活动，胶囊可关闭', async () => {
  const {app,plugin}=await setup();
  const {FlowSettingTab}=require('../src/settings');
  const tab=new FlowSettingTab(app,plugin);tab.display();const root=tab.containerEl;
  assert.ok(!root.closest('.flow-quick-modal'));
  const style=document.createElement('style');
  style.textContent=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/styles/settings.css'),'utf8');
  document.head.appendChild(style);
  try {
    assert.equal(getComputedStyle(root.querySelector('.flow-settings-card-head')).display,'flex');
    assert.equal(getComputedStyle(root.querySelector('.flow-settings-card-titles')).flexDirection,'column');
    assert.ok([...style.sheet.cssRules].some(rule => rule.selectorText === '.flow-settings [hidden]' && rule.style.display === 'none'));
  } finally {style.remove();}
  const input=root.querySelector('[aria-label="事件分类"]');assert.ok(input);
  const running={name:'读书',category:'旧分类',start:Date.now()};plugin.river.settings.running=running;
  const history=JSON.stringify(plugin.river.settings.pomoLog);plugin.river.settings.selectedCategory='旧分类';
  input.value='学习\n出行\n学习\n\n生活';
  const save=[...root.querySelectorAll('button')].find(b=>b.textContent==='保存分类');
  await save.onclick();
  assert.deepEqual(plugin.river.settings.categories,['学习','出行','生活']);
  assert.equal(plugin.river.settings.selectedCategory,'');assert.equal(plugin.river.settings.running,running);
  assert.equal(JSON.stringify(plugin.river.settings.pomoLog),history);
  const toggle=root.querySelector('[aria-label="显示悬浮计时胶囊"]');toggle.checked=false;await toggle.onchange();
  assert.equal(plugin.river.settings.capsuleEnabled,false);assert.equal(document.querySelector('.openflow-river-capsule'),null);
  const search=root.querySelector('[aria-label="搜索设置"]');search.value='事件分类';search.oninput();
  const visible=[...root.querySelectorAll('.flow-settings-card')].filter(c=>!c.hidden);
  assert.equal(visible.length,1);assert.equal(visible[0].open,true);
});

test('layout ready 后初始化库结构、建立索引并应用主题', async () => {
  const { app, plugin } = await setup();
  assert.equal(plugin.ready, true);
  assert.equal(app.vault.getAbstractFileByPath('Inbox'), null, '初始化不应擅自创建 Inbox');
  await plugin.core.initializeVault();
  assert.equal(app.vault.getAbstractFileByPath('Inbox'), null, '反复初始化也不能补回 Inbox');
  for (const folder of ['主页', '领域', '任务', '任务/待处理', '任务/已完成', '笔记/Log', '工具/插件/OpenFlow/模板/默认']) {
    const f = app.vault.getAbstractFileByPath(folder);
    assert.ok(f, '缺少目录 ' + folder);
  }
  for (const type of ['Note', 'Task', 'Project', 'Area', 'Info']) {
    assert.ok(app.vault.getAbstractFileByPath('工具/插件/OpenFlow/模板/默认/' + type + '.md'), '缺少默认模板 ' + type);
  }
  assert.ok(app.vault.getAbstractFileByPath('主页/开始使用.md'));
  assert.ok(plugin.core.index.size >= 10, '索引至少包含种子与系统文件，实际 ' + plugin.core.index.size);
  assert.equal(plugin.core.index.get('任务/写测试.md').type, 'Task');
  assert.equal(plugin.core.index.get('任务/写测试.md').status, 'Doing');
  assert.equal(env.document.body.style.getPropertyValue('--flow-accent'), '#86c5a8');
});

test('startupPanel 默认开启时，启动会通过工作区打开面板视图', async () => {
  env.reset();
  consoleErrors.length = 0;
  const app = env.createApp();
  app.__pluginData = { settings: { remindersEnabled: false }, data: emptyData() };
  const plugin = new FlowReborn(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  await new Promise((resolve) => setTimeout(resolve, 10));
  await env.flush();
  assert.equal(plugin.settings.startupPanel, true);
  assert.equal(app.workspace.getLeavesOfType('openflow-panel').length, 1);
  const leaf = app.workspace.getLeavesOfType('openflow-panel')[0];
  assert.ok(leaf.view.contentEl.classList.contains('openflow-host'), '面板应挂载到新版视图容器');
  assert.ok(leaf.view.contentEl.classList.contains('obsidian-sim'), '面板应渲染 demo 样式的作用域容器');
  assertNoInternalErrors('startup-panel');
});

test('persist() 保存 settings 与 data 到宿主', async () => {
  const { app, plugin } = await setup();
  plugin.data.habits.push({ id: 'h-save', name: '保存测试', archived: false });
  plugin.settings.accent = '#123456';
  await plugin.saveData();
  assert.ok(app.__savedData, 'saveData 应写入宿主');
  assert.equal(app.__savedData.settings.accent, '#123456');
  assert.equal(app.__savedData.data.habits[0].name, '保存测试');
  // 再保存一次应串行完成
  await plugin.saveData();
  assert.equal(app.__savedData.data.habits.length, 1);
});

// ---------------------------------------------------------------------------
// 2. Core: index / create / capture / complete / schedule
// ---------------------------------------------------------------------------
test('core.rebuildIndex / files 识别 FLO.W、状态、字数和链接', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  await core.rebuildIndex();
  assert.equal(core.files('Task').length, 2);
  assert.equal(core.files('Note').length, 2);
  const rec = core.index.get('任务/写测试.md');
  assert.equal(rec.name, '写测试');
  assert.equal(rec.path, '任务/写测试.md');
  assert.deepEqual(rec.fm['FLO.W'], ['Task']);
  assert.ok(rec.words > 0, '中英文混合正文应统计字数');
  assert.ok(Array.isArray(rec.links));
  assert.equal(rec.file.path, '任务/写测试.md');
  // 新增文件后 rebuildIndex 能看到（放在 任务/待处理，避免 create 事件按文件夹反推属性）
  await app.vault.create('任务/待处理/新文件.md', '---\nFLO.W: [Task]\nStatus: Todo\n---\n\n# 新文件\n');
  await core.rebuildIndex();
  assert.equal(core.files('Task').length, 3);
  assert.equal(core.index.get('任务/待处理/新文件.md').status, 'Todo');
  // current() 跟随 active file
  app.workspace.activeFile = app.vault.getAbstractFileByPath('任务/写测试.md');
  assert.equal(core.current().path, '任务/写测试.md');
});

test('core.createObject 使用默认模板、按路由落盘并更新索引', async () => {
  const { app, plugin } = await setup();
  const file = await plugin.core.createObject('Task', '买咖啡');
  assert.match(file.path, new RegExp('^任务/待处理/' + compact(today) + ' - 买咖啡\\.md$'));
  const content = await app.vault.read(file);
  assert.match(content, /^---\n/, '应写入 frontmatter');
  assert.match(content, /FLO\.W:\n  - Task/);
  assert.match(content, /Status: Todo/);
  assert.ok(content.includes('# 买咖啡'), '默认模板 {{title}} 应被替换');
  assert.ok(content.includes('#### 下一步'), '应套用 Task 默认模板（引导标题降到 h4）');
  assert.ok(!content.includes('\n## 下一步'), '标题层级不应再是 h2');
  assert.equal(plugin.core.index.get(file.path).type, 'Task');
  assert.equal(plugin.core.index.get(file.path).status, 'Todo');

  // 重复标题不覆盖
  const second = await plugin.core.createObject('Task', '买咖啡');
  assert.notEqual(second.path, file.path);
  assert.match(second.path, /^任务\/待处理\/.*买咖啡 - 2\.md$/);

  // 其他对象类型的默认路由
  const note = await plugin.core.createObject('Note', '一条笔记');
  assert.match(note.path, new RegExp('^笔记/Idea/' + compact(today) + ' - 一条笔记\\.md$'));
  const info = await plugin.core.createObject('Info', '一条信息');
  assert.match(info.path, new RegExp('^信息/待处理/' + compact(today) + ' - 一条信息\\.md$'));

  // 自定义模板
  const tpl = await plugin.core.createTemplate('Task', '自定义模板');
  const fromTpl = await plugin.core.createObject('Task', '用模板创建', {}, '附加正文', tpl.path);
  const fromTplContent = await app.vault.read(fromTpl);
  assert.ok(fromTplContent.includes('# 用模板创建'), '自定义模板 {{title}} 应替换');
  assert.ok(fromTplContent.includes('附加正文'));
});

test('core.createObject 拒绝未知类型 / 非法标题 / 空标题回退', async () => {
  const { plugin } = await setup();
  await assert.rejects(plugin.core.createObject('Unknown', 'x'), /未知对象类型/);
  await assert.rejects(plugin.core.createObject('Task', '.', {}, ''), /请输入有效标题/);
  const fallback = await plugin.core.createObject('Task', '');
  assert.match(fallback.path, / - 未命名\.md$/);
});

test('core.capture 写入当天日笔记并可读回、按日期过滤', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  const result = await core.capture('第一条速记');
  assert.equal(result.path, dailyPath(today));
  assert.match(result.id, /^c/);
  assert.match(result.time, /^\d{2}:\d{2}$/);
  const content = await app.vault.read(app.vault.getAbstractFileByPath(result.path));
  assert.ok(content.includes('## 快速捕捉'));
  assert.ok(content.includes('<!-- flow-capture:' + result.id + ' -->'));
  assert.ok(content.includes('第一条速记'));

  await core.capture('第二条速记');
  const captures = await core.getCaptures();
  assert.equal(captures.length, 2);
  const texts = captures.map((c) => c.text).sort();
  assert.deepEqual(texts, ['第一条速记', '第二条速记'].sort());
  for (const capture of captures) {
    assert.equal(capture.date, today);
    assert.equal(capture.path, dailyPath(today));
    assert.equal(capture.converted, undefined);
  }
  // 写入历史日期
  const oldDate = shiftDay(-1);
  await core.capture('昨天补记', oldDate);
  const all = await core.getCaptures();
  assert.ok(all.some((c) => c.text === '昨天补记' && c.date === oldDate));
});

test('core.capture 拒绝非法格式日期与空白内容', async () => {
  const { plugin } = await setup();
  await assert.rejects(plugin.core.capture('x', 'bad-date'), /日期无效/);
  const before = await plugin.core.getCaptures();
  assert.equal(await plugin.core.capture('   '), undefined, '空白内容不应写入');
  const after = await plugin.core.getCaptures();
  assert.equal(after.length, before.length);
});

test('core.complete 写回 Done/完成时间 并自动归位到 任务/已完成', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  const oldPath = '任务/写测试.md';
  const file = await core.complete(oldPath);
  assert.equal(file.path, '任务/已完成/写测试.md');
  assert.equal(app.vault.getAbstractFileByPath(oldPath), null, '旧路径应不存在');
  const moved = app.vault.getAbstractFileByPath('任务/已完成/写测试.md');
  assert.ok(moved, '文件应移动到 任务/已完成');
  const content = await app.vault.read(moved);
  assert.match(content, /Status: Done/);
  assert.match(content, /完成时间: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
  assert.equal(core.index.get('任务/已完成/写测试.md').status, 'Done');
  assert.equal(core.index.get(oldPath), undefined);
  assert.equal(core.files('Task').length, 2);

  // 反完成（ActionView 的取消勾选路径）
  await core.patch('任务/已完成/写测试.md', { Status: 'Todo', '完成时间': null });
  assert.ok(app.vault.getAbstractFileByPath('任务/待处理/写测试.md'), 'Todo 应归位到 任务/待处理');
  const rec = core.index.get('任务/待处理/写测试.md');
  assert.equal(rec.status, 'Todo');
  assert.equal(rec.fm['完成时间'], undefined, 'null 属性应被删除');
});

test('core.patch 对不存在路径报错，patch(null) 可删除属性', async () => {
  const { app, plugin } = await setup();
  await assert.rejects(plugin.core.patch('任务/不存在.md', { Status: 'Done' }), /笔记不存在/);
  const file = await plugin.core.createObject('Task', '属性测试');
  await plugin.core.patch(file.path, { 自定义字段: '值' });
  let content = await app.vault.read(file);
  assert.match(content, /自定义字段: 值/);
  await plugin.core.patch(file.path, { 自定义字段: null });
  content = await app.vault.read(file);
  assert.equal(/自定义字段/.test(content), false);
});

test('core.schedule 校验起止时间并保存提醒配置', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  const file = await core.createObject('Task', '排期任务');
  await assert.rejects(core.schedule(file.path, '2026-01-02T09:00', '2026-01-01T09:00'), /结束不能早于开始/);
  await assert.rejects(core.schedule(file.path, '不是日期', ''), /开始日期无效/);
  await core.schedule(file.path, today + 'T09:00', shiftDay(2) + 'T10:00', 2);
  const content = await app.vault.read(file);
  assert.ok(content.includes('计划开始: ' + today));
  assert.ok(content.includes('计划结束: ' + shiftDay(2)));
  const reminder = plugin.data.reminders[file.path];
  assert.deepEqual(reminder, { basis: '计划开始', advanceDays: 2 });
});

// ---------------------------------------------------------------------------
// 3. Core: habits / focus / captures conversion / misc
// ---------------------------------------------------------------------------
test('core.setHabit / habitStreak：今天与过去 7 天可补，写入日笔记', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  plugin.data.habits.push({ id: 'h1', name: '喝水', archived: false });
  await core.setHabit('h1', today, true);
  assert.equal(core.habitStreak('h1'), 1);
  assert.equal(plugin.data.checks['h1|' + today].checked, true);
  const daily = await app.vault.read(app.vault.getAbstractFileByPath(dailyPath(today)));
  assert.ok(daily.includes('<!-- flow-habits -->'));
  assert.ok(daily.includes('- [x] 喝水'));
  await assert.rejects(core.setHabit('h1', shiftDay(-8), true), /只能补打今天和过去7天/);
  await assert.rejects(core.setHabit('h1', shiftDay(1), true), /只能补打今天和过去7天/);
  // 补打昨天会创建/更新昨天的日笔记并保持连续
  await core.setHabit('h1', shiftDay(-1), true);
  assert.equal(core.habitStreak('h1'), 2);
  assert.ok(app.vault.getAbstractFileByPath(dailyPath(shiftDay(-1))));
});

test('core 专注计时：开始/暂停/继续/结束/取消', async () => {
  const { plugin } = await setup();
  const core = plugin.core;
  await core.startFocus('任务/写测试.md');
  assert.ok(plugin.data.timer);
  assert.equal(plugin.data.timer.status, 'running');
  assert.ok(core.focusRemaining() > 0 && core.focusRemaining() <= plugin.settings.focusMinutes * 60000);
  await assert.rejects(core.startFocus(), /已有计时器/);
  await core.pauseFocus();
  assert.equal(plugin.data.timer.status, 'paused');
  const frozen = core.focusRemaining();
  assert.ok(frozen > 0);
  await core.resumeFocus();
  assert.equal(plugin.data.timer.status, 'running');
  await core.finishFocus('completed');
  assert.equal(plugin.data.timer, null);
  assert.equal(plugin.data.focusSessions.length, 1);
  const session = plugin.data.focusSessions[0];
  assert.equal(session.status, 'completed');
  assert.equal(session.path, '任务/写测试.md');
  assert.ok(session.seconds >= 0);
  // cancel
  await core.startFocus();
  await core.cancelFocus();
  assert.equal(plugin.data.timer, null);
  assert.equal(plugin.data.focusSessions.length, 1);
});

test('core.convertCapture / deleteCapture 维护标记与转化链接', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  await core.capture('待转化想法');
  const capture = (await core.getCaptures()).find((c) => c.text === '待转化想法');
  const target = await core.convertCapture(capture, 'Task');
  assert.match(target.path, /^任务\/.*待转化想法\.md$/);
  const targetContent = await app.vault.read(target);
  assert.ok(targetContent.includes('来源：[['), '转化对象应带来源链接');
  const afterConvert = (await core.getCaptures()).find((c) => c.text === '待转化想法');
  assert.equal(afterConvert.converted, target.path.replace(/\.md$/, ''));
  // 再次转化应返回同一文件而不是新建
  const again = await core.convertCapture(afterConvert, 'Task');
  assert.equal(again.path, target.path);
  // 删除速记
  await core.capture('要删除的速记');
  const toDelete = (await core.getCaptures()).find((c) => c.text === '要删除的速记');
  await core.deleteCapture(toDelete);
  assert.equal((await core.getCaptures()).some((c) => c.text === '要删除的速记'), false);
});

test('core Area：createObject 自动生成关联页，repairArea 幂等，renameArea 同步改名', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  const area = await core.createObject('Area', '健康');
  assert.equal(area.path, '领域/健康/健康.md');
  const folder = app.vault.getAbstractFileByPath('领域/健康');
  assert.ok(folder, '应创建领域文件夹');
  const names = folder.children.map((c) => c.name).sort();
  assert.deepEqual(names, ['健康 - 关联任务.md', '健康 - 关联项目.md', '健康 - 关联剪藏.md', '健康 - 关联笔记.md', '健康.md'].sort());
  // repairArea 幂等
  await core.repairArea(area.path);
  assert.equal(app.vault.getAbstractFileByPath('领域/健康').children.length, 5);
  // renameArea 重命名文件夹、领域页与关联页
  await core.renameArea(area.path, '身体');
  const renamed = app.vault.getAbstractFileByPath('领域/身体');
  assert.ok(renamed, '领域文件夹应改名');
  assert.ok(app.vault.getAbstractFileByPath('领域/身体/身体.md'), '领域页应改名');
  assert.ok(renamed.children.some((c) => c.name === '身体 - 关联任务.md'));
  assert.equal(renamed.children.length, 5);
  assert.equal(core.files('Area').length, 1);
  assert.equal(core.files('Area')[0].path, '领域/身体/身体.md');
  assertNoInternalErrors('area');
});

test('core.initializeVault 幂等，不重复创建文件', async () => {
  const { app, plugin } = await setup();
  const before = app.vault.getMarkdownFiles().length;
  await plugin.core.initializeVault();
  await plugin.core.initializeVault();
  assert.equal(app.vault.getMarkdownFiles().length, before);
});

test('AI 协作层：初始化写入 AGENTS.md、10 个 SKILL.md 与 contract，且不覆盖用户改动', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  const AI = require('../src/ai-skills.js');
  assert.ok(app.vault.getAbstractFileByPath(AI.AGENTS_PATH), '应写入 AGENTS.md');
  for (const skill of AI.SKILLS) {
    const path = AI.skillPath(skill.name);
    const file = app.vault.getAbstractFileByPath(path);
    assert.ok(file, '应写入 ' + path);
    const text = await app.vault.read(file);
    assert.match(text, new RegExp('^---\nname: ' + skill.name + '\n'), '前端应带 name: ' + skill.name);
  }
  const contract = JSON.parse(await app.vault.read(app.vault.getAbstractFileByPath(AI.CONTRACT_PATH)));
  assert.equal(contract.titlePrefix, true);
  assert.equal(contract.dailyFolder, '笔记/Log');
  assert.deepEqual(contract.statuses, ['Doing', 'Todo', 'Done', 'Waiting', 'Cancel']);
  assert.ok(contract.routes.some((r) => r.type === 'Task' && r.value === 'Todo' && r.folder === '任务/待处理'));
  // 用户改过的 skill 不被覆盖
  const userPath = AI.skillPath('flow-create-task');
  await app.vault.modify(app.vault.getAbstractFileByPath(userPath), '# 我改过的 skill\n');
  await core.ensureAiSkills();
  assert.equal(await app.vault.read(app.vault.getAbstractFileByPath(userPath)), '# 我改过的 skill\n');
  // contract 归插件所有：设置变了就重写
  plugin.settings.titlePrefix = false;
  plugin.settings.dailyFolder = '笔记/日记';
  await core.syncAiContract();
  const updated = JSON.parse(await app.vault.read(app.vault.getAbstractFileByPath(AI.CONTRACT_PATH)));
  assert.equal(updated.titlePrefix, false);
  assert.equal(updated.dailyFolder, '笔记/日记');
  assertNoInternalErrors('ai-skills');
});

test('diagnostic snapshot is read-only, private and truthful about index availability', async () => {
  const {app, plugin: p} = await setup({settings:{vaultMode:'adapted',autoRoute:false}});
  const a = await p.core.createObject('Task','私密测试标题');
  const b = await p.core.createObject('Task','第二项');
  for (const f of [a,b]) await app.fileManager.processFrontMatter(f,fm=>{fm.task_id='private-id';fm.reward=-1;fm.reward_granted=5;});
  await env.flush();
  p.data.rewards={ledger:[{id:'private-row',kind:'task',delta:3,at:1,hidden:true}]};
  const before=await app.vault.read(a), ledger=structuredClone(p.data.rewards);
  const report=p.core.diagnosticReport();
  assert.match(report.groups['索引与任务'].find(r=>r.title==='重复任务 ID').detail,/1 条/);
  assert.match(report.groups['商店'].find(r=>r.title==='发奖待补记').detail,/2 条/);
  assert.equal(report.groups['模板与系统文件'][0].state,'off');
  assert.doesNotMatch((await p.core.diagnose()).join(' '),/私密测试标题|private-id|private-row/);
  assert.equal(await app.vault.read(a),before);
  assert.deepEqual(p.data.rewards,ledger);
  p.data.rewards.ledger={};
  assert.equal(p.core.diagnosticReport().groups['商店'].find(r=>r.title==='积分流水').state,'warn');
  const read=app.vault.cachedRead; app.vault.cachedRead=async()=>{throw Error('secret/path');};
  await assert.rejects(p.core.rebuildIndex()); app.vault.cachedRead=read;
  assert.equal(p.core.diagnosticReport().groups['索引与任务'][0].state,'unknown');
  assert.doesNotMatch((await p.core.diagnose()).join(' '),/secret/);
});

test('diagnostic repair only creates missing files and reports partial failure', async () => {
  const {app,plugin:p}=await setup();
  const specs=p.core.systemFilePlan();
  const guide=specs.find(x=>x.group==='使用指引').path;
  const [failure, keep]=specs.filter(x=>x.group==='周期模板').map(x=>x.path);
  await app.vault.delete(app.vault.getAbstractFileByPath(guide));
  await app.vault.delete(app.vault.getAbstractFileByPath(failure));
  await app.vault.modify(app.vault.getAbstractFileByPath(keep),'自定义内容');
  const create=app.vault.create.bind(app.vault);
  app.vault.create=async(path,body)=>{if(path===failure)throw Error('test failure');return create(path,body);};
  const partial=await p.core.repairDiagnosticFiles();
  assert.equal(partial.created,1);assert.equal(partial.failed,1);
  assert.equal(await app.vault.read(app.vault.getAbstractFileByPath(keep)),'自定义内容');
  app.vault.create=create;
  assert.equal((await p.core.repairDiagnosticFiles()).created,1);
  assert.equal((await p.core.repairDiagnosticFiles()).created,0);
});

test('core.diagnose / exportPoster / periodic / 模板与 Base 可离线运行', async () => {
  const { app, plugin } = await setup();
  const core = plugin.core;
  const lines = await core.diagnose(false);
  assert.ok(lines.length >= 6);
  assert.ok(lines.some((l) => l.startsWith('Markdown 索引：')));
  const repaired = await core.diagnose(true);
  assert.ok(repaired.some((l) => l.includes('已补建缺失系统目录')));
  const poster = await core.exportPoster();
  assert.match(poster.path, /^工具\/附件\/\d{4}\/\d{4}-\d{2}-\d{2} - 月报\.svg$/);
  assert.ok((await app.vault.read(poster)).startsWith('<svg'));
  const week = await core.periodic('week');
  assert.ok(await app.vault.read(week));
  const base = await core.createBase();
  assert.equal(base.path, '仪表盘/新建数据库.base', '新建 Base 落在仪表盘，不再建 Inbox');
  const canvas = await core.createCanvas();
  assert.equal(canvas.path, '工具/附件/新建白板.canvas', '新建白板落在工具/附件，不再建 Inbox');
});

// ---------------------------------------------------------------------------
// 4. Views: PanelView
// ---------------------------------------------------------------------------
async function openTaskForViews(app) {
  const file = app.vault.getAbstractFileByPath('任务/写测试.md');
  app.workspace.activeFile = file;
  app.workspace.activeView = null;
  return file;
}

test('PanelView：五个页签渲染均无「暂时无法显示/读取失败」占位', async () => {
  const { app, plugin } = await setup();
  await openTaskForViews(app);
  const leaf = env.createLeaf(app);
  const view = new PanelView(leaf, plugin);
  await view.onOpen();
  assert.ok(view.contentEl.querySelectorAll('button').length > 0, '面板应有页签按钮');
  for (const tab of ['动作', '速记', '收藏', '创作', '打卡']) {
    view.tab = tab;
    view.render();
    await env.flush();
    if (tab === '速记') await env.waitFor(() => !view.contentEl.textContent.includes('正在读取日笔记'), '速记时间线加载');
    const text = view.contentEl.textContent;
    assert.ok(text.length > 10, '页签 ' + tab + ' 内容为空');
    assert.equal(panelTextError(text), false, '页签 ' + tab + ' 渲染出错: ' + text.slice(0, 120));
  }
  await view.onClose();
  assertNoInternalErrors('PanelView 页签');
});

test('PanelView 动作页签的常用/新建/当前页/通用子页签可切换', async () => {
  const { app, plugin } = await setup();
  await openTaskForViews(app);
  const view = new PanelView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = '动作';
  for (const sub of ['常用', '新建', '当前页', '通用']) {
    view.actionTab = sub;
    view.render();
    await env.flush();
    const text = view.contentEl.textContent;
    assert.ok(text.length > 10);
    assert.equal(panelTextError(text), false, '动作子页签 ' + sub + ' 出错');
  }
});

test('新版面板：常用按钮顺序取自 data.dockCommon，拖动排序写回 data', async () => {
  const { plugin } = await setup();
  plugin.data.dockCommon = ['open-report', 'create-task', 'pick-theme-color'];
  const leaf = await plugin.openPanel('动作');
  await env.flush();
  const view = leaf.view;
  const stripIds = () => [...view.contentEl.querySelectorAll('.flow-core-action-dock-strip .flow-core-action-dock-command')]
    .map((b) => b.getAttribute('data-action-id'));
  assert.deepEqual(stripIds(), ['open-report', 'create-task', 'pick-theme-color', 'open-history', 'modified-history'], '常用组按自定义顺序渲染');
  const btns = [...view.contentEl.querySelectorAll('.flow-core-action-dock-strip .flow-core-action-dock-command')];
  btns[0].dispatchEvent(new env.window.Event('dragstart', { bubbles: true }));
  btns[2].dispatchEvent(new env.window.Event('dragover', { bubbles: true, cancelable: true }));
  btns[2].dispatchEvent(new env.window.Event('drop', { bubbles: true, cancelable: true }));
  await env.flush();
  assert.deepEqual(plugin.data.dockCommon, ['create-task', 'open-report', 'pick-theme-color', 'open-history', 'modified-history'], '拖到第三项前面');
  assert.deepEqual(stripIds(), ['create-task', 'open-report', 'pick-theme-color', 'open-history', 'modified-history'], '重渲染后顺序保持');
});

test('新版面板：右键动作弹出「加入/移出常用」菜单', async () => {
  const { plugin } = await setup();
  plugin.data.dockCommon = ['open-report'];
  const leaf = await plugin.openPanel('动作');
  await env.flush();
  const view = leaf.view;
  const tab = [...view.contentEl.querySelectorAll('.flow-core-action-dock-tab')].find((b) => b.textContent.trim() === '新建');
  tab.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const cmd = view.contentEl.querySelector('.flow-core-action-dock-command[data-action-id="create-task"]');
  assert.ok(cmd, '新建组应有创建任务');
  cmd.dispatchEvent(new env.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.ok(document.querySelector('.menu'), '右键应弹出原生菜单');
  assert.equal(document.querySelector('.menu').parentElement, document.body, '菜单挂在 body 上');
  document.querySelector('.menu').remove();
});

test('数字滚动：真实宿主里从 0 滚到最终值，尊重无动画环境', async () => {
  const { countUp } = require('../src/ui/dom.js');
  const container = document.createElement('div');
  container.className = 'app-container';
  document.body.appendChild(container);
  const node = document.createElement('span');
  container.appendChild(node);
  const original = window.requestAnimationFrame;
  const frames = [];
  window.requestAnimationFrame = (cb) => { frames.push(cb); return frames.length; };
  try {
    countUp(node, '1,234');
    assert.equal(node.textContent, '1,234', '先写最终值，预览/测试环境不会停在 0');
    assert.equal(frames.length, 1, '真实宿主里会排一帧动画');
    const started = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
    frames.shift()(started + 80);
    const mid = node.textContent;
    assert.notEqual(mid, '1,234', '动画中间是过渡值');
    assert.ok(Number(mid.replace(/,/g, '')) < 1234, '中间值小于目标');
    frames.shift()(started + 5000);
    assert.equal(node.textContent, '1,234', '动画结束后回到最终值');
  } finally {
    window.requestAnimationFrame = original;
    container.remove();
  }
});

test('新版报表：指标数字静态文本就是最终值（动画不影响预览/无头环境）', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport('overview');
  await env.flush();
  const values = [...leaf.view.contentEl.querySelectorAll('.flow-dash-metric-value')];
  assert.ok(values.length >= 3, '总览应有多张指标卡');
  const first = values[0].textContent.trim();
  const firstNumber = Number((first.match(/[\d,]+/) || ['0'])[0].replace(/,/g, ''));
  assert.ok(firstNumber > 0, '第一张卡（笔记总数）应直接是最终值，而不是动画起点的 0：' + first);
  assert.ok(/^\d/.test(first), '指标文本应为数字开头: ' + first);
});

test('PanelView 速记页签可发送速记、清空输入并刷新时间线', async () => {
  const { app, plugin } = await setup();
  const view = new PanelView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = '速记';
  view.render();
  await env.flush();
  await env.waitFor(() => view.contentEl.querySelector('.flow-capture-input'), '速记输入框');
  const area = view.contentEl.querySelector('.flow-capture-input');
  area.value = '面板写入的速记';
  area.oninput();
  const send = findButton(view.contentEl, '发送 ↗');
  assert.ok(send, '应有发送按钮');
  send.click();
  await env.waitFor(async () => (await plugin.core.getCaptures()).some((c) => c.text === '面板写入的速记'), '速记写入');
  await env.waitFor(() => view.contentEl.textContent.includes('面板写入的速记'), '时间线刷新');
  const newArea = view.contentEl.querySelector('.flow-capture-input');
  assert.ok(newArea, '重渲染后应仍有速记输入框');
  assert.equal(newArea.value, '', '发送后输入框应被清空');
  assert.equal(panelTextError(view.contentEl.textContent), false);
});

test('PanelView 打卡页签可新增习惯、勾选今天、切换周格', async () => {
  const { plugin } = await setup();
  const view = new PanelView(env.createLeaf(plugin.app), plugin);
  await view.onOpen();
  view.tab = '打卡';
  view.render();
  await env.flush();
  const add = findButton(view.contentEl, '添加目标');
  assert.ok(add);
  add.click();
  const modal = env.obsidian.__mock.openModals.at(-1);
  assert.ok(modal, '应打开新增习惯弹窗');
  submitModal(modal, { 0: '喝水' });
  await env.waitFor(() => plugin.data.habits.length === 1, '习惯保存');
  view.render();
  await env.flush();
  assert.ok(view.contentEl.textContent.includes('喝水'), '习惯应渲染到打卡页签');
  const habit = plugin.data.habits[0];
  assert.equal(habit.name, '喝水');
  assert.equal(habit.archived, false);
  // 勾选今天
  const check = view.contentEl.querySelector('.flow-habit-check');
  assert.ok(check, '应有打卡按钮');
  check.click();
  await env.waitFor(() => plugin.data.checks[habit.id + '|' + today]?.checked === true, '打卡写入');
  // 周格
  view.tab = '打卡';
  view.habitTab = '周格';
  view.render();
  await env.flush();
  const cells = view.contentEl.querySelectorAll('.flow-week-cell');
  assert.ok(cells.length >= 7, '周格应有 7 个格子');
  assert.equal(panelTextError(view.contentEl.textContent), false);
});

test('番茄统一由河流接管：旧专注页签移除，popout(focus) 打开河流番茄', async () => {
  const { app, plugin } = await setup();
  const { QuickModal } = require('../src/ui/quick-modal');
  const modal = new QuickModal(plugin, 'focus');
  modal.open();
  await env.flush();
  assert.equal(modal.host._uiState.tab, 'capture', 'QuickModal 不再有独立专注页，focus 与 capture 都落在速记页');
  modal.close();
  let called = 0;
  const original = plugin.river.openPomodoro;
  plugin.river.openPomodoro = async () => { called++; };
  await plugin.popout('focus');
  assert.equal(called, 1, 'popout(focus) 应交给河流番茄');
  plugin.river.openPomodoro = original;
});

test('PanelView 创作/收藏页签在打开文档后可渲染草稿与最近记录', async () => {
  const { app, plugin } = await setup();
  const task = await openTaskForViews(app);
  const view = new PanelView(env.createLeaf(app), plugin);
  await view.onOpen();
  await plugin.core.addDraft(task.path, '暂存句子');
  plugin.data.favorites.push({ path: '任务/写测试.md', group: '默认' });
  plugin.data.recent = [{ path: '任务/写测试.md', time: Date.now() }];
  view.tab = '创作';
  view.render();
  await env.flush();
  assert.ok(view.contentEl.textContent.includes('暂存句子'));
  view.creationTab = '字数';
  view.render();
  await env.flush();
  assert.ok(view.contentEl.textContent.includes('写作目标'));
  view.tab = '收藏';
  view.render();
  await env.flush();
  assert.ok(view.contentEl.textContent.includes('写测试'));
  assert.ok(view.contentEl.textContent.includes('最近打开'));
  assert.equal(panelTextError(view.contentEl.textContent), false);
});

// ---------------------------------------------------------------------------
// 5. Views: ReportView / ActionView
// ---------------------------------------------------------------------------
test('ReportView：七个页签、七种时间子页签与七种日期范围都可渲染', async () => {
  const { app, plugin } = await setup();
  plugin.settings.birthday = '2000-01-01';
  const view = new ReportView(env.createLeaf(app), plugin);
  await view.onOpen();
  for (const tab of ['总览', '任务', '项目', '笔记', '剪藏', '领域', '时间']) {
    view.tab = tab;
    view.render();
    await env.flush();
    const text = view.contentEl.textContent;
    assert.ok(text.length > 10, '报表页签 ' + tab + ' 内容为空');
    assert.equal(text.includes('请选择有效的日期范围'), false, '报表页签 ' + tab + ' 日期范围异常');
    assert.equal(panelTextError(text), false, '报表页签 ' + tab + ' 渲染出错');
  }
  for (const timeTab of ['打卡统计', '番茄时钟', '倒数纪念', '人生余额', '人生曲线', '字数统计', '活跃时段']) {
    view.tab = '时间';
    view.timeTab = timeTab;
    view.render();
    await env.flush();
    assert.ok(view.contentEl.textContent.length > 10, '时间子页签 ' + timeTab + ' 内容为空');
    assert.equal(panelTextError(view.contentEl.textContent), false, '时间子页签 ' + timeTab + ' 渲染出错');
  }
  for (const range of ['周', '月', '季', '半年', '年', '全部', '自定义']) {
    view.tab = '总览';
    view.range = range;
    if (range === '自定义') { view.start = shiftDay(-7); view.end = today; }
    view.render();
    await env.flush();
    assert.equal(view.contentEl.textContent.includes('请选择有效的日期范围'), false, '日期范围 ' + range + ' 异常');
  }
  // 自定义范围
  view.range = '自定义';
  view.start = shiftDay(-7);
  view.end = today;
  view.render();
  assert.ok(view.contentEl.textContent.includes('OpenFlow'));
  await view.onClose();
  assertNoInternalErrors('ReportView');
});

test('ReportView 统计到种子任务与完成记录', async () => {
  const { app, plugin } = await setup();
  const view = new ReportView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = '任务';
  view.render();
  const text = view.contentEl.textContent;
  assert.ok(text.includes('当前对象'));
  assert.ok(text.includes('写测试'), '任务列表应显示任务名');
  assert.ok(text.includes('买牛奶'));
  // 完成一个任务后再渲染，完成计数应为 1
  await plugin.core.complete('任务/写测试.md');
  view.render();
  const after = view.contentEl.textContent;
  assert.ok(after.includes('本段完成'));
});

test('ActionView：四个页签渲染，checkbox 页签可改写原文', async () => {
  const { app, plugin } = await setup();
  const view = new ActionView(env.createLeaf(app), plugin);
  await view.onOpen();
  for (const tab of ['今日', '未来', '剪藏', 'checkbox']) {
    view.tab = tab;
    await view.render();
    await env.flush();
    assert.ok(view.contentEl.textContent.length > 10, '行动页签 ' + tab + ' 内容为空');
    assert.equal(panelTextError(view.contentEl.textContent), false, '行动页签 ' + tab + ' 渲染出错');
  }
  // checkbox 页签：勾选「第一步」应写回 Markdown
  view.tab = 'checkbox';
  await view.render();
  const rows = [...view.contentEl.querySelectorAll('.flow-row')];
  const row = rows.find((r) => r.textContent.includes('第一步'));
  assert.ok(row, '应列出种子文件中的 Markdown checkbox');
  const checkbox = row.querySelector('input[type=checkbox]');
  assert.equal(checkbox.checked, false);
  checkbox.checked = true;
  checkbox.dispatchEvent(new env.window.Event('change'));
  await env.waitFor(async () => (await app.vault.read(app.vault.getAbstractFileByPath('任务/写测试.md'))).includes('- [x] 第一步'), 'checkbox 写回');
  // 再取消勾选
  view.tab = 'checkbox';
  view.checked = true;
  await view.render();
  const row2 = [...view.contentEl.querySelectorAll('.flow-row')].find((r) => r.textContent.includes('第一步'));
  const cb2 = row2.querySelector('input[type=checkbox]');
  cb2.checked = false;
  cb2.dispatchEvent(new env.window.Event('change'));
  await env.waitFor(async () => (await app.vault.read(app.vault.getAbstractFileByPath('任务/写测试.md'))).includes('- [ ] 第一步'), 'checkbox 取消写回');
  assertNoInternalErrors('ActionView');
});

// ---------------------------------------------------------------------------
// 6. Plugin views via workspace + modals + settings
// ---------------------------------------------------------------------------
test('plugin.openPanel/openReport/openAction 通过工作区叶子打开三个视图', async () => {
  const { app, plugin } = await setup();
  const panelLeaf = await plugin.openPanel('速记');
  assert.equal(panelLeaf.view.getViewType(), 'openflow-panel');
  assert.equal(panelLeaf.view.tab, '速记');
  assert.ok(panelLeaf.view.contentEl.classList.contains('openflow-host'));
  assert.ok(panelLeaf.view.contentEl.classList.contains('obsidian-sim'));
  const reportLeaf = await plugin.openReport('任务');
  assert.equal(reportLeaf.view.getViewType(), 'openflow-report');
  assert.equal(app.workspace.getLeavesOfType('openflow-report').length, 1);
  assert.ok(reportLeaf.view.contentEl.textContent.includes('总览'), '报表应有 7 个页签');
  const actionLeaf = await plugin.openAction();
  assert.equal(actionLeaf.view.getViewType(), 'openflow-action');
  // 重复打开复用已有叶子
  await plugin.openPanel();
  assert.equal(app.workspace.getLeavesOfType('openflow-panel').length, 1);
  assertNoInternalErrors('plugin.view');
});

test('设置页 Tab 与 SettingsModal 可渲染，诊断按钮可运行', async () => {
  const { plugin } = await setup();
  const tab = plugin._settingTabs[0];
  tab.display();
  const sections = [...tab.containerEl.querySelectorAll('summary')];
  assert.ok(sections.length >= 10, '设置页应有至少 10 个分区，实际 ' + sections.length);
  assert.ok(tab.containerEl.textContent.includes('FLO.W 独立复刻'));
  assert.ok(findButton(tab.containerEl, '运行只读诊断'));
  findButton(tab.containerEl, '运行只读诊断').click();
  await env.flush();
  const output = tab.containerEl.querySelector('.flow-settings-output');
  assert.ok(output.textContent.includes('OpenFlow 本地检查'));
  const fsBefore = plugin.app.vault.getMarkdownFiles().length;
  const guide = plugin.app.vault.getAbstractFileByPath('主页/开始使用.md');
  await plugin.app.vault.delete(guide);
  await findButton(tab.containerEl, '补建缺失系统文件').onclick();
  assert.ok(findButton(tab.containerEl, '确认补建'));
  await findButton(tab.containerEl, '取消').onclick();
  assert.equal(plugin.app.vault.getMarkdownFiles().length, fsBefore - 1);
  await plugin._commands.find(cmd => cmd.id === 'initialize').callback();
  const diagModal = env.obsidian.__mock.openModals.at(-1);
  await env.flush();
  assert.match(diagModal.contentEl.textContent, /OpenFlow 本地检查/);
  assert.equal(plugin.app.vault.getMarkdownFiles().length, fsBefore - 1);
  diagModal.close();
  // SettingsModal
  plugin.openSettings();
  const modal = env.obsidian.__mock.openModals.at(-1);
  assert.ok(modal, '应打开设置弹窗');
  assert.ok(modal.titleEl.textContent.includes('OpenFlow'));
  assert.ok(modal.contentEl.querySelectorAll('summary').length >= 10);
  modal.close();
  assertNoInternalErrors('settings');
});

test('速记小窗用新版渲染器：输入框在、样式类已进产物', async () => {
  const { plugin } = await setup();
  const { QuickModal } = require('../src/ui/quick-modal');
  const modal = new QuickModal(plugin, 'capture');
  modal.open();
  await env.flush();
  const input = modal.contentEl.querySelector('.flow-quick-capture-input');
  assert.ok(input, '速记小窗应有新版输入框 .flow-quick-capture-input');
  assert.ok(modal.contentEl.querySelector('.flow-unified-panel'), '速记小窗应复用新版面板外壳');
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'styles.css'), 'utf8');
  for (const cls of ['flow-quick-capture-input', 'flow-quick-capture-card', 'flow-quick-capture-calendar-grid']) {
    assert.ok(css.includes('.' + cls), cls + ' 必须出现在构建产物 styles.css 里');
  }
  modal.close();
});

test('QuickModal 打开速记/专注小窗并关闭不抛错', async () => {
  const { plugin } = await setup();
  for (const kind of ['capture', 'focus']) {
    const modal = new QuickModal(plugin, kind);
    modal.open();
    await env.flush();
    assert.ok(modal.contentEl.textContent.length > 10, kind + ' 小窗应有内容');
    assert.equal(panelTextError(modal.contentEl.textContent), false, kind + ' 小窗渲染出错');
    modal.close();
  }
  assert.equal(env.obsidian.__mock.openModals.length, 0);
  assertNoInternalErrors('QuickModal');
});

test('main.tick 打开排期提醒弹窗（启用提醒时）', async () => {
  env.reset();
  consoleErrors.length = 0;
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, remindersEnabled: true }, data: emptyData() };
  await seedLibrary(app);
  const plugin = new FlowReborn(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  const file = app.vault.getAbstractFileByPath('任务/写测试.md');
  await plugin.core.patch(file.path, { 计划开始: today + 'T00:00' });
  plugin.data.reminders[file.path] = { basis: '计划开始', advanceDays: 0 };
  plugin.lastReminder = 0;
  await plugin.tick();
  await env.flush();
  const modals = env.obsidian.__mock.openModals;
  const reminderModal = modals.find((m) => m.contentEl.textContent.includes('排期提醒'));
  assert.ok(reminderModal, '应打开排期提醒弹窗');
  assert.equal(reminderModal.contentEl.querySelectorAll('.flow-reminder-snooze').length, 3);
  assert.equal(reminderModal.contentEl.querySelectorAll('.setting-item').length, 0);
  assert.ok(env.notices.some((n) => n.message.includes('排期提醒')));
  for (const modal of [...modals]) modal.close();
  assertNoInternalErrors('reminders');
});

// ---------------------------------------------------------------------------
// 7. Workspace events, commands and runAction
// ---------------------------------------------------------------------------
test('工作区事件：editor-change 计字、editor-menu 存草稿、file-menu 收藏、协议捕捉、file-open 最近记录', async () => {
  const { app, plugin } = await setup();
  // 新建一个内容已知的文件并建立索引基线
  const tracked = await app.vault.create('笔记/字数跟踪.md', '---\nFLO.W: [Note]\n笔记类型: Idea\n---\n\none two three\n');
  await plugin.core.refreshFile(tracked);
  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(tracked);
  const mdView = leaf.view;
  plugin.wordBaseline = new Map();
  plugin.data.wordDaily = {};
  const indexWords = plugin.core.index.get(tracked.path).words;
  plugin.data.wordDaily[today] = indexWords;
  mdView.editor.setValue('one two three');
  app.workspace.trigger('editor-change', mdView.editor, mdView);
  plugin.flushWords();
  await env.flush();
  assert.equal(plugin.data.wordDaily[today], indexWords, '首次事件只建立基线');
  mdView.editor.setValue('one two three four five');
  app.workspace.trigger('editor-change', mdView.editor, mdView);
  plugin.flushWords();
  await env.flush();
  assert.equal(plugin.data.wordDaily[today], indexWords + 2, '新增 2 个词应记入当日字数');

  // editor-menu：右键菜单存草稿
  const menu = new env.obsidian.Menu();
  let replaced = false;
  const fakeEditor = { getSelection: () => '选中的文字', replaceSelection: () => { replaced = true; } };
  app.workspace.trigger('editor-menu', menu, fakeEditor, mdView);
  assert.equal(menu.items.length, 1);
  assert.equal(menu.items[0].title, 'OpenFlow：移入草稿');
  menu.items[0].click();
  await env.flush();
  assert.ok(plugin.data.drafts.some((d) => d.text === '选中的文字'));
  assert.equal(replaced, true, '未变化的选区应被清空');

  // file-menu：加入收藏
  const fileMenu = new env.obsidian.Menu();
  app.workspace.trigger('file-menu', fileMenu, tracked);
  assert.equal(fileMenu.items[0].title, 'OpenFlow：加入收藏');
  fileMenu.items[0].click();
  await env.flush();
  assert.ok(plugin.data.favorites.some((f) => f.path === tracked.path));

  // file-open：写入最近打开
  await leaf.openFile(tracked);
  assert.equal(plugin.data.recent[0].path, tracked.path);

  // 协议处理：obsidian://openflow?text=...
  const handler = plugin._protocolHandlers.find((h) => h.action === 'openflow');
  assert.ok(handler);
  handler.handler({ text: '协议写入的速记' });
  await env.waitFor(async () => (await plugin.core.getCaptures()).some((c) => c.text === '协议写入的速记'), '协议捕捉写入');
  assertNoInternalErrors('workspace-events');
});

test('命令回调与 runAction 各分支可执行（complete/copy-path/copy-link/fold/theme/clean-properties/wide/未知）', async () => {
  const { app, plugin } = await setup();
  // complete 命令
  app.workspace.activeFile = app.vault.getAbstractFileByPath('任务/写测试.md');
  const completeCommand = plugin._commands.find((c) => c.id === 'complete');
  assert.ok(completeCommand);
  await completeCommand.callback();
  await env.flush();
  assert.ok(app.vault.getAbstractFileByPath('任务/已完成/写测试.md'), 'complete 命令应完成任务并归位');

  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(app.vault.getAbstractFileByPath('任务/已完成/写测试.md'));
  await plugin.runAction('copy-path');
  await env.flush();
  assert.equal(env.clipboard.text, '任务/已完成/写测试.md');
  await plugin.runAction('copy-link');
  assert.equal(env.clipboard.text, '[[任务/已完成/写测试]]');
  await plugin.runAction('fold');
  assert.deepEqual(app.__executedCommands, ['editor:fold-all']);
  await plugin.runAction('theme');
  assert.equal(plugin.settings.appearanceMode, 'dark');
  await plugin.runAction('clean-properties');
  await plugin.runAction('wide');
  assert.equal(plugin.settings.wideEditor, true);
  await plugin.runAction('unknown-action');
  assert.ok(env.notices.some((n) => n.message.includes('请从面板选择具体操作')));
  // onunload 清理主题
  plugin.onunload();
  assert.equal(env.document.body.style.getPropertyValue('--flow-accent'), '');
});

// ---------------------------------------------------------------------------
// 8. Known real plugin bugs (assert correct behaviour, marked TODO)
// ---------------------------------------------------------------------------
test('回归：默认 quickActions 中 5 个 id 没有对应的动作卡片，常用页签只渲染 4/9', async () => {
  const { app, plugin } = await setup();
  await openTaskForViews(app);
  const view = new PanelView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = '动作';
  view.actionTab = '常用';
  view.render();
  await env.flush();
  const cards = [...view.contentEl.querySelectorAll('.flow-action-card')];
  assert.equal(cards.length, plugin.settings.quickActions.length,
    '默认 quickActions 共 ' + plugin.settings.quickActions.length + ' 项，但只渲染出 ' + cards.length + ' 张卡片: ' +
    plugin.settings.quickActions.join(',') + ' / ' + cards.map((c) => c.textContent).join(','));
});

test('回归：自定义路由覆盖默认规则后，位于原默认文件夹的对象无法再自动归位', async () => {
  const { app, plugin } = await setup();
  const file = app.vault.getAbstractFileByPath('任务/写测试.md');
  plugin.settings.routes = [{ type: 'Task', field: 'Status', value: 'Doing', folder: '任务/进行中' }];
  await plugin.core.routeFile(file);
  assert.equal(file.path, '任务/进行中/写测试.md', 'Status=Doing 应归位到自定义规则目录');
});

test('回归：periodic 生成周/月/季/年笔记时忽略 settings.dailyFolder', async () => {
  const { plugin } = await setup();
  plugin.settings.dailyFolder = '日记';
  const week = await plugin.core.periodic('week');
  assert.ok(week.path.startsWith('日记/'), '周笔记应跟随 dailyFolder，实际: ' + week.path);
});

test('回归：core.capture 只校验日期格式，接受不存在的日历日期', async () => {
  const { plugin } = await setup();
  await assert.rejects(plugin.core.capture('x', '2026-13-45'), /日期无效/);
});

test('回归：面板「关联文档」把任意关联字段都写进 关联笔记', async () => {
  const { plugin } = await setup();
  const a = await plugin.core.createObject('Task', '关联源');
  const b = await plugin.core.createObject('Task', '关联目标');
  // panel pickLink 直接把下拉框显示文本当 type 传给 addLink
  await plugin.core.addLink(a.path, b.path, '关联任务');
  const rec = plugin.core.index.get(a.path);
  assert.ok(rec.fm['关联任务'], '选择「关联任务」应写入 关联任务 字段，实际只写了: ' + Object.keys(rec.fm || {}).join(','));
});

test('回归：remindersEnabled 默认未定义，设置页显示未勾选但提醒实际默认启用', async () => {
  const { plugin } = await setup({ settings: { remindersEnabled: undefined } });
  plugin._settingTabs[0].display();
  const checkbox = plugin._settingTabs[0].containerEl.querySelector('input[aria-label="启用计划提醒"]');
  assert.ok(checkbox, '设置页应有启用计划提醒开关');
  assert.equal(checkbox.checked, true, '运行时默认启用提醒（!==false），UI 应显示为勾选');
});

test('回归：关闭打卡后「倒数与纪念」分区也被隐藏', async () => {
  const { app, plugin } = await setup({ settings: { habitsEnabled: false }, data: Object.assign(emptyData(), { countdowns: [{ id: 'cd1', name: '生日', date: today, yearly: false, archived: false }] }) });
  const view = new PanelView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = '打卡';
  view.render();
  await env.flush();
  assert.ok(view.contentEl.textContent.includes('倒数与纪念'), '关闭打卡不应影响倒数纪念分区');
});

test('回归：startSprint 不校验负时长/负目标，可创建已结束的冲刺', async () => {
  const { plugin } = await setup();
  const file = await plugin.core.createObject('Task', '冲刺校验');
  await assert.rejects(plugin.core.startSprint(file.path, -5, -100), /时长|目标|有效/);
});

test('回归：setHabit 与 dailyPath 接受不存在的日历日期', async () => {
  const { plugin } = await setup();
  await assert.rejects(plugin.core.setHabit('h1', '2026-13-45', true), /日期|无效/);
});

// ---------------------------------------------------------------------------
// 8. 新版 demo 视图：结构、页签持久化
// ---------------------------------------------------------------------------
test('新版报表视图：7 个页签，切换与刷新后保持当前页签', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport();
  const host = leaf.view.contentEl;
  const tabs = [...host.querySelectorAll('.flow-core-report-tab')].map(b => b.getAttribute('data-tab-id'));
  assert.deepEqual(tabs, ['overview', 'tasks', 'projects', 'notes', 'clippings', 'areas', 'time']);
  host.querySelector('[data-tab-id="tasks"]').dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  assert.ok(host.querySelector('.flow-report-tab-panel-tasks'), '切到任务页签');
  await leaf.view.render();
  await env.flush();
  assert.ok(host.querySelector('.flow-report-tab-panel-tasks'), '刷新后仍停在任务页签');
});

test('新版报表：时间页子视图切到打卡统计后有范围切换，点「周」生效', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport('time');
  await env.flush();
  const host = leaf.view.contentEl;
  const btn = [...host.querySelectorAll('.flow-report-time-view-switch .flow-panel-tab')]
    .find(b => b.textContent.trim() === '打卡统计');
  assert.ok(btn, '时间页应有打卡统计子页签');
  btn.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const range = host.querySelector('.flow-report-time-switch .flow-report-range-switch');
  assert.ok(range, '打卡统计应有范围条');
  const week = [...range.querySelectorAll('.flow-report-range-button')].find(b => b.textContent.trim() === '周');
  assert.ok(week, '范围条应有「周」');
  week.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const active = [...host.querySelectorAll('.flow-report-range-button.is-active')].map(b => b.textContent.trim());
  assert.ok(active.includes('周'), '点「周」后范围应高亮');
});

test('新版报表：范围条有「自定义」，应用后按自定义窗口统计', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport('tasks');
  await env.flush();
  const host = leaf.view.contentEl;
  const custom = host.querySelector('.flow-report-range-button[data-range-kind="custom"]');
  assert.ok(custom, '任务页范围条应有「自定义」');
  custom.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const modal = document.querySelector('.modal.flow-time-range-modal');
  assert.ok(modal, '应打开「自定义时间范围」弹窗');
  assert.ok(modal.textContent.includes('开始和结束日期都会计入统计'), '弹窗应有 demo 同款说明');
  const inputs = [...modal.querySelectorAll('input[type="date"]')];
  assert.equal(inputs.length, 2, '弹窗应有开始/结束两个日期');
  inputs[0].value = shiftDay(-40);
  inputs[1].value = shiftDay(-3);
  const apply = [...modal.querySelectorAll('button')].find((b) => b.textContent.trim() === '应用');
  assert.ok(apply, '弹窗应有「应用」');
  apply.click();
  await env.flush();
  const st = leaf.view._uiState;
  assert.equal(st.reportRange, 'custom');
  assert.equal(st.reportRangeStart, shiftDay(-40));
  assert.equal(st.reportRangeEnd, shiftDay(-3));
  const active = [...host.querySelectorAll('.flow-report-range-button.is-active')].map((b) => b.textContent.trim());
  assert.deepEqual(active, ['自定义'], '只有自定义按钮高亮');
  // 38 天 → 桶宽 ceil(38/24)=2 → 19 根柱（与 demo 一致）
  assert.equal(host.querySelectorAll('.flow-report-tab-panel-tasks .flow-word-bar-slot').length, 19);
  const subtitles = [...host.querySelectorAll('.flow-report-tab-panel-tasks .flow-dash-card-subtitle')].map((el) => el.textContent.trim());
  assert.ok(subtitles.some((t) => t.includes('按周') && t.includes('共')), '自定义柱图副标题按 demo 用「按周」');
});

test('新版报表：总览新增文档的副标题与柱数按 demo（月=近30天/5桶，年=近1年/12桶）', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport('overview');
  await env.flush();
  const host = leaf.view.contentEl;
  const growth = () => host.querySelector('.flow-overview-growth');
  const pick = (label) => {
    const btn = [...growth().querySelectorAll('.flow-report-range-button')].find((b) => b.textContent.trim() === label);
    btn.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  };
  const subtitle = () => growth().querySelector('.flow-dash-card-subtitle').textContent;
  assert.ok(subtitle().includes('近 30 天 · 共'), '默认「月」副标题应为 近 30 天');
  assert.equal(growth().querySelectorAll('.flow-word-bar-slot').length, 5, '月 = 5 桶（每 6 天）');
  pick('年');
  await env.flush();
  assert.ok(subtitle().includes('近 1 年 · 共'), '年副标题应为 近 1 年');
  assert.equal(growth().querySelectorAll('.flow-word-bar-slot').length, 12, '年 = 12 桶（每 30 天）');
  pick('季');
  await env.flush();
  assert.equal(growth().querySelectorAll('.flow-word-bar-slot').length, 6, '季 = 6 桶（每 15 天）');
});

test('新版报表：「自定义」弹窗拒绝开始日期晚于结束日期', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport('tasks');
  await env.flush();
  const host = leaf.view.contentEl;
  host.querySelector('.flow-report-range-button[data-range-kind="custom"]').dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const modal = document.querySelector('.modal.flow-time-range-modal');
  const inputs = [...modal.querySelectorAll('input[type="date"]')];
  inputs[0].value = shiftDay(-1);
  inputs[1].value = shiftDay(-5);
  [...modal.querySelectorAll('button')].find((b) => b.textContent.trim() === '应用').click();
  await env.flush();
  assert.ok(!leaf.view._uiState.reportRange || leaf.view._uiState.reportRange !== 'custom', '非法区间不应写入');
  assert.ok(document.querySelector('.modal.flow-time-range-modal'), '弹窗应保持打开');
});

test('新版报表：任务页热力图 hover 出现 demo 同款提示浮层', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport('tasks');
  await env.flush();
  const host = leaf.view.contentEl;
  const cell = host.querySelector('.flow-year-heatmap-grid .flow-heat-cell[aria-label]');
  assert.ok(cell, '热力图应有日期单元格');
  cell.dispatchEvent(new env.window.MouseEvent('mouseover', { bubbles: true }));
  const pop = document.querySelector('.flow-core-help-popover');
  assert.ok(pop, 'hover 后应出现 .flow-core-help-popover');
  assert.equal(pop.textContent, cell.getAttribute('aria-label'), '浮层文案与格子说明一致');
  const grid = cell.parentElement;
  grid.dispatchEvent(new env.window.MouseEvent('mouseleave', { bubbles: true }));
  assert.equal(document.querySelector('.flow-core-help-popover'), null, '移出后浮层消失');
});

test('新版行动视图：按实际排期分组，不把未排期冒充开始', async () => {
  const { app, plugin } = await setup({settings:{autoRoute:false}});
  const mk = async (name, fm) => {
    const file = await app.vault.create('任务/' + name + '.md', '---\nFLO.W: ["Task"]\nStatus: "Todo"\n' + fm + '\n---\n\n#' + name + '\n');
    await plugin.core.refreshFile(file);
  };
  await mk('逾期项', '计划开始: "' + shiftDay(-5) + 'T09:00"\n计划结束: "' + shiftDay(-3) + 'T18:00"\n');
  await mk('临近项', '计划开始: "' + shiftDay(-1) + 'T09:00"\n计划结束: "' + shiftDay(3) + 'T18:00"\n');
  await mk('未排期项', '');
  const leaf = await plugin.openAction();
  await env.flush();
  const text = leaf.view.contentEl.textContent;
  assert.ok(text.includes('已逾期'), '应有已逾期分组');
  assert.ok(text.includes('待处理'), '应有待处理分组');
  assert.ok(text.includes('未排期'), '无日期应进入未排期');
});

test('新版行动视图：任务清单能按状态筛选（2.0 小写状态也认）', async () => {
  const { app, plugin } = await setup();
  const mk = async (name, status) => {
    const file = await app.vault.create('任务/' + name + '.md', '---\ntype: task\nstatus: ' + status + '\ncreated: 2026-12-12\n---\n\n# ' + name + '\n');
    await plugin.core.refreshFile(file);
  };
  await mk('收集的事', 'inbox');
  await mk('要办的事', 'todo');
  await mk('在办的事', 'doing');
  await mk('办完的事', 'done');
  await mk('放弃的事', 'abandon');
  const leaf = await plugin.openAction();
  await env.flush();
  const host = leaf.view.contentEl;
  const chips = [...host.querySelectorAll('.flow-action-status-chip')].map(b => b.textContent.trim());
  const filter = host.querySelector('.flow-action-status-filter');
  assert.equal(filter && filter.getAttribute('role'), 'group', '状态筛选应使用分组语义');
  assert.ok([...filter.querySelectorAll('.flow-action-status-chip')].every(b => b.hasAttribute('aria-pressed')), '每个状态 chip 都应有 aria-pressed');
  assert.ok(chips.some(t => t.startsWith('收集箱')), '应有收集箱筛选：' + chips.join(' / '));
  assert.ok(chips.some(t => t.startsWith('进行中')), '应有进行中筛选');
  assert.ok(chips.some(t => t.startsWith('已完成')), '应有已完成筛选');
  assert.ok(chips.some(t => t.startsWith('已放弃')), '应有已放弃筛选');
  // 默认「全部」不显示已完成/已放弃
  assert.ok(!host.textContent.includes('办完的事'), '默认不该显示已完成任务');
  // 点「已完成」只看完成项
  const doneChip = [...host.querySelectorAll('.flow-action-status-chip')].find(b => b.textContent.trim().startsWith('已完成'));
  doneChip.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const doneChipNow = [...host.querySelectorAll('.flow-action-status-chip')].find(b => b.textContent.trim().startsWith('已完成'));
  assert.equal(doneChipNow.getAttribute('aria-pressed'), 'true', '选中 chip 应同步 aria-pressed');
  assert.ok(host.textContent.includes('办完的事'), '筛选已完成后应显示完成任务');
  assert.ok(!host.textContent.includes('要办的事'), '筛选后不该混入待办任务');
  // 切到项目清单时筛选重置
  const projectTab = [...host.querySelectorAll('.flow-action-seg-button')].find(b => b.textContent.trim() === '项目清单');
  projectTab.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const active = host.querySelector('.flow-action-status-chip.is-active');
  assert.equal(active && active.textContent.trim().split(' ')[0], '待行动', '切清单后筛选应回到待行动');
});

test('回归：总览渲染不再覆盖 ctx.rerender，时间子页签点击可切换', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openReport();
  await env.flush();
  const host = leaf.view.contentEl;
  // openReport 默认渲染总览；总览不能把 ctx.rerender 换成本页自己的重绘，
  // 否则之后所有共用同一个 ctx 的页签都点不动。
  host.querySelector('[data-tab-id="time"]').dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const btn = [...host.querySelectorAll('.flow-report-time-view-switch .flow-panel-tab')]
    .find(b => b.textContent.trim() === '打卡统计');
  assert.ok(btn, '时间页应有子页签');
  btn.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const active = host.querySelector('.flow-report-time-view-switch .flow-panel-tab.is-active');
  assert.equal(active && active.textContent.trim(), '打卡统计', '点击后应切到打卡统计');
  assert.ok(host.querySelector('.flow-report-tab-panel-time'), '仍应停在时间页签');
});

test('新版行动视图：4 个页签且可切换', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openAction();
  const host = leaf.view.contentEl;
  const tabs = [...host.querySelectorAll('[data-flow-action-tab]')].map(b => b.getAttribute('data-flow-action-tab'));
  assert.deepEqual(tabs, ['overview', 'list', 'calendar', 'reading']);
  leaf.view._uiState.actionTab = 'calendar';
  await leaf.view.render();
  await env.flush();
  assert.ok(host.textContent.includes('任务规划'), '未来规划页应渲染任务规划');
});

test('新版面板视图：6 个页签且可切换', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openPanel();
  const host = leaf.view.contentEl;
  const tabs = [...host.querySelectorAll('[data-flow-unified-tab]')].map(b => b.getAttribute('data-flow-unified-tab'));
  assert.deepEqual(tabs, ['dock', 'capture', 'recent', 'creation', 'river', 'checkin']);
  leaf.view._uiState.tab = 'checkin';
  await leaf.view.render();
  await env.flush();
  assert.ok(host.querySelector('.flow-checkin-empty'), '没有目标时应显示添加引导');
});

test('新版面板：动作「主题色」打开色板，选中后写入 settings.themeId', async () => {
  const { plugin } = await setup();
  const leaf = await plugin.openPanel();
  const host = leaf.view.contentEl;
  // 通用分组里才有「主题色」
  host.querySelector('[data-group-id="general"]').dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const btn = host.querySelector('[data-action-id="pick-theme-color"]');
  assert.ok(btn, '通用分组应有主题色动作');
  btn.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  const modal = env.obsidian.__mock.openModals.at(-1);
  assert.ok(modal, '应打开主题色选择器');
  assert.ok(modal.contentEl.textContent.includes('主题色'));
  const swatches = [...modal.contentEl.querySelectorAll('.openflow-theme-swatch')];
  assert.ok(swatches.length > 10, '应列出调色板');
  const moss = swatches.find(b => b.getAttribute('aria-label') === '苔绿');
  assert.ok(moss, '应有苔绿');
  moss.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  await env.flush();
  assert.equal(plugin.settings.themeId, 'moss', '选中后应写入 themeId');
});

test('新版行动视图：有逾期提醒时渲染「错过的提醒」区块', async () => {
  const { app, plugin } = await setup();
  const file = await app.vault.create('任务/提醒测试.md', '---\nFLO.W: ["Task"]\nStatus: "Todo"\n计划开始: "2026-12-01T09:00"\n计划结束: "2026-12-01T18:00"\n---\n\n# 提醒测试\n');
  await plugin.core.refreshFile(file);
  plugin.data.reminders[file.path] = { basis: '计划结束', advanceDays: 0 };
  await plugin.saveData();
  const leaf = await plugin.openAction();
  await env.flush();
  assert.ok(leaf.view.contentEl.textContent.includes('错过的提醒'), '应渲染错过的提醒');
  assert.ok(leaf.view.contentEl.textContent.includes('提醒测试'), '应列出提醒对象');
});

test('行内待办转任务：六种状态各自建任务文件，日记行改写成纯链接', async () => {
  const { app, plugin } = await setup();
  const dir = '日记/2026/11';
  for (const d of ['日记', '日记/2026', dir]) if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d);
  const path = dir + '/2026-11-13.md';
  const diary = await app.vault.create(path, [
    '---',
    'FLO.W:',
    '  - Note',
    '笔记类型: Diary',
    '创建时间: 2026-11-13T21:00',
    '---',
    '',
    '#### ✅ 待办',
    '',
    '- [ ] 周末作业 🛫 2026-11-15 📅 2026-11-16 ⏫ #重要',
    '- [x] 十月记账:淘宝 ⏫',
    ' - [>] 专注记录放进obsidian知识库 🔼',
    '- [?] 佩诗塔用了多少抽 ⏫',
    '- [-] 不做了',
    '- 普通列表项不动',
    '',
    '#### 🌊 河流',
    '',
    '- @19:22-19:54  topbook：GTD 32m',
    '',
  ].join('\n'));
  const res = await plugin.core.importInlineTasks([path]);
  assert.equal(res.tasks, 5);
  assert.equal(res.files, 1);

  const tasks = plugin.core.files('Task').filter((r) => String(r.fm['关联笔记'] || '').includes('2026-11-13'));
  assert.equal(tasks.length, 5, '五条待办应各建一个任务文件');
  const byName = new Map(tasks.map((r) => [r.name, r]));
  assert.ok(byName.has('20261113 - 周末作业'), '文件名应为 日期 - 标题');
  const todo = byName.get('20261113 - 周末作业');
  assert.equal(todo.fm.Status, 'Todo');
  assert.equal(todo.fm['计划开始'], '2026-11-15');
  assert.equal(todo.fm['计划结束'], '2026-11-16');
  assert.equal(todo.fm['优先级'], '高');
  assert.deepEqual(todo.fm.tags, ['重要']);
  const done = byName.get('20261113 - 十月记账-淘宝');
  assert.equal(done.fm.Status, 'Done');
  assert.equal(done.fm['完成时间'], '2026-11-13');
  assert.equal(byName.get('20261113 - 佩诗塔用了多少抽').fm['原状态'], 'On Hold');
  assert.equal(byName.get('20261113 - 不做了').fm.Status, 'Cancel');
  assert.equal(byName.get('20261113 - 专注记录放进obsidian知识库').fm['原状态'], 'Deferred');

  const text = await app.vault.read(diary);
  assert.ok(text.includes('- [[20261113 - 周末作业]]'), '日记里的待办应改成纯链接');
  assert.ok(text.includes(' - [[20261113 - 专注记录放进obsidian知识库]]'), '缩进应保留');
  assert.ok(!text.includes('[x] 十月记账'), '原来的勾选框应消失');
  assert.ok(text.includes('- 普通列表项不动'), '普通列表不动');
  assert.ok(text.includes('- @19:22-19:54'), '河流段不受影响');

  const again = await plugin.core.importInlineTasks([path]);
  assert.equal(again.tasks, 0, '再跑一次不应重复建任务');
});

// ---------------------------------------------------------------------------
// 面板「动作」页：每个按钮都要真干活，不能只弹提示（1.0.2 修复）
// ---------------------------------------------------------------------------
async function openPanelWithTask() {
  const { app, plugin } = await setup();
  const task = app.vault.getAbstractFileByPath('任务/写测试.md');
  await app.workspace.getLeaf(false).openFile(task);
  await env.flush();
  const leaf = await plugin.openPanel();
  await env.flush();
  return { app, plugin, leaf, task };
}
function clickAction(view, id) {
  const btn = view.contentEl.querySelector('.flow-core-action-dock-command[data-action-id="' + id + '"]');
  assert.ok(btn, '按钮不存在：' + id);
  btn.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
}
async function closeModals() {
  const modals = env.obsidian.__mock.openModals;
  while (modals.length) {
    const m = modals.pop();
    try { m.close(); } catch (_) { /* ignore */ }
  }
  await env.flush();
}

test('面板动作页：50 个按钮都接到真实动作，不再只弹提示', async () => {
  const { app, plugin, leaf } = await openPanelWithTask();
  const view = leaf.view;
  const placeholder = [];
  const tabs = ['常用', '新建', '当前页', '通用'];
  for (const name of tabs) {
    const tab = [...view.contentEl.querySelectorAll('.flow-core-action-dock-tab')].find(b => b.textContent.trim() === name);
    assert.ok(tab, '缺少页签：' + name);
    tab.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
    await env.flush();
    const ids = [...view.contentEl.querySelectorAll('.flow-core-action-dock-command')].map(b => b.getAttribute('data-action-id'));
    assert.ok(ids.length, '页签没有按钮：' + name);
    for (const id of ids) {
      const before = env.notices.length;
      clickAction(view, id);
      await env.flush();
      const fresh = env.notices.slice(before).map(n => n.message);
      for (const message of fresh) if (/还没有实现|^动作：/.test(message)) placeholder.push(name + '/' + id + ' → ' + message);
      await closeModals();
      await env.flush();
    }
  }
  assert.deepEqual(placeholder, [], '仍然只有提示的按钮：' + placeholder.join('; '));
  assertNoInternalErrors('panel-actions-all');
});

test('面板动作页：复制路径、设今天、插入 Base、清空空属性、加时间前缀都有真实效果', async () => {
  const { app, plugin, leaf } = await openPanelWithTask();
  const view = leaf.view;
  const gotoGeneral = async () => {
    const tab = [...view.contentEl.querySelectorAll('.flow-core-action-dock-tab')].find(b => b.textContent.trim() === '通用');
    tab.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
    await env.flush();
  };
  const gotoPage = async () => {
    const tab = [...view.contentEl.querySelectorAll('.flow-core-action-dock-tab')].find(b => b.textContent.trim() === '当前页');
    tab.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
    await env.flush();
  };

  await gotoGeneral();
  env.clipboard.text = null;
  clickAction(view, 'copy-current-page-path');
  await env.flush();
  assert.equal(env.clipboard.text, '任务/写测试.md', '复制路径应写入剪贴板');
  env.clipboard.text = null;
  clickAction(view, 'copy-current-page-link');
  await env.flush();
  assert.equal(env.clipboard.text, '[[任务/写测试]]', '复制内链应写入剪贴板');

  await gotoPage();
  clickAction(view, 'set-current-page-start-today');
  await env.flush();
  assert.equal(plugin.core.index.get('任务/写测试.md').fm['计划开始'], M.dayKey() + 'T09:00', '计划开始设为今天并保留原有 09:00');

  clickAction(view, 'insert-field-area');
  await env.flush();
  assert.equal(plugin.core.index.get('任务/写测试.md').fm['关联领域'], '', '应插入空的关联领域属性');
  clickAction(view, 'clear-current-page-empty-fields');
  await env.flush();
  assert.ok(!('关联领域' in plugin.core.index.get('任务/写测试.md').fm), '清空空属性应删掉空字段');

  clickAction(view, 'insert-related-tasks-base');
  await env.flush();
  const taskFile = app.vault.getAbstractFileByPath('任务/写测试.md');
  const text = await app.vault.read(taskFile);
  assert.ok(text.includes('```base'), '应把关联 Base 代码块插进正文');

  await gotoGeneral();
  clickAction(view, 'add-current-file-time-prefix');
  await env.flush();
  assert.ok(app.vault.getAbstractFileByPath('任务/' + M.dayKey().replace(/-/g, '') + ' - 写测试.md'), '文件名应加上日期前缀');
  assertNoInternalErrors('panel-actions-effects');
});

// ---------------------------------------------------------------------------
// 河流（Time River 并入后取代「专注」番茄）
// ---------------------------------------------------------------------------
test('河流页签挂在面板里，能开始一段并写进日记的 🌊 河流', async () => {
  const { app, plugin } = await setup();
  const leaf = await plugin.openPanel('河流');
  const host = leaf.view.contentEl;
  await env.flush();
  await env.waitFor(() => host.querySelector('.river-view'), '河流页签挂载');
  assert.ok(host.textContent.includes('河流') || host.textContent.includes('今天的河流'), '应渲染河流界面');
  assertNoInternalErrors('river-panel-mount');

  const river = plugin.river;
  await river.startWith('写测试');
  assert.ok(river.settings.running && river.settings.running.name === '写测试', '开始后应有 running 状态');
  const start = Date.now() - 8 * 60000; // 假装已经做了 8 分钟
  river.settings.running.start = start;
  await river.stopCurrent();
  await env.flush();

  // 行属于开始的那一天；跨本地午夜运行时仍以开始日为准
  const path = river.riverPath(M.dayKey(new Date(start)));
  const file = app.vault.getAbstractFileByPath(path);
  assert.ok(file, '结束一段后应创建/找到当天河流记录：' + path);
  const text = await app.vault.read(file);
  assert.match(text, /^# \d{4}-\d{2}-\d{2} 河流🌊$/m, '河流记录里应有紧凑标题');
  assert.match(text, /- @\d{1,2}:\d{2}-\d{1,2}:\d{2}\s+写测试\s+\d+m/, '应写入 @起-止 名称 时长 的行：' + text);
  assertNoInternalErrors('river-write');
});

test('报表时间页的「河流」子视图读到日记河流段', async () => {
  const { ReportView } = require('../src/views/views.js');
  const { app, plugin } = await setup();
  const river = plugin.river;
  await river.startWith('写报表');
  river.settings.running.start = Date.now() - 30 * 60000;
  await river.stopCurrent();
  await env.flush();
  const view = new ReportView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = 'time';
  view._uiState = { reportTab: 'time', timeView: '专注记录分布' };
  await view.render();
  await env.flush();
  await env.waitFor(() => view.contentEl.textContent.includes('河流时长'), '河流报表填充');
  const labels = [...view.contentEl.querySelectorAll('.flow-report-time-view-switch .flow-panel-tab')].map(b => b.textContent);
  assert.ok(labels.includes('专注记录分布'), '时间页第三处河流入口应改名为专注记录分布');
  assert.ok(!labels.includes('河流'), '不再保留旧「河流」子视图名');
  const text = view.contentEl.textContent;
  assert.ok(text.includes('时间去向') && text.includes('活动分布'), '应渲染河流统计区块');
  assert.ok(text.includes('写报表'), '应聚合到活动名');
  assert.ok(!text.includes('番茄时钟'), '旧番茄时钟页签应被河流取代');
  await view.onClose();
  assertNoInternalErrors('report-river');
});

test('河流页签：报表 日/月 切换生效，页签槽自己滚动', async () => {
  const { app, plugin } = await setup();
  const leaf = await plugin.openPanel('河流');
  const host = leaf.view.contentEl;
  document.body.appendChild(host);
  await env.flush();
  await env.waitFor(() => host.querySelector('.river-view'), '河流页签挂载');

  const reportLabel = [...host.querySelectorAll('.river-tabs-title')].find(el => el.textContent === '报表');
  assert.ok(reportLabel, '应有「报表」一级选项');
  assert.equal(host.querySelector('.river-tabs-radio--tab-reports').checked, false);
  reportLabel.click();
  await env.waitFor(() => host.querySelector('.river-viewtoggle'), '报表页');
  assert.equal(host.querySelector('.river-tabs-radio--tab-reports').checked, true);
  const monthBtn = [...host.querySelectorAll('.river-viewtoggle button')].find(b => b.textContent === '月');
  assert.ok(monthBtn, '应有「月」按钮');
  monthBtn.click();
  await env.waitFor(() => host.querySelector('.river-month-grid'), '月视图');
  assert.ok(host.querySelector('.river-month-grid').children.length > 0, '月视图应有格子');

  const dayBtn = [...host.querySelectorAll('.river-viewtoggle button')].find(b => b.textContent === '日');
  assert.ok(dayBtn, '应有「日」按钮');
  dayBtn.click();
  await env.waitFor(() => host.querySelector('.river-hist-bar'), '日视图');

  const slot = host.querySelector('.flow-unified-panel-slot.flow-river-view');
  assert.ok(slot, '河流页签槽应带 flow-river-view');
  assert.equal(slot.classList.contains('flow-unified-panel-surface-shell'), false, '槽不要带 surface-shell（会被 overflow:hidden 裁掉）');
  assertNoInternalErrors('river-panel-report');
  host.remove();
});

test('河流报表「全部」按库里最早的记录算，能看到独立河流文件', async () => {
  const { ReportView } = require('../src/views/views.js');
  const { app, plugin } = await setup();
  for (const dir of ['记录', '记录/河流', '记录/河流/2025']) {
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  }
  await app.vault.create('记录/河流/2025/2025-07.md', [
    '# 2025-07 河流🌊',
    '## 2025-07-05',
    '- @9:00-10:30  独立记录里的河流 1h30m',
    '',
  ].join('\n'));
  const view = new ReportView(env.createLeaf(app), plugin);
  await view.onOpen();
  view.tab = 'time';
  view._uiState = { reportTab: 'time', timeView: '专注记录分布', reportRange: 0 };
  await view.render();
  await env.flush();
  await env.waitFor(() => view.contentEl.textContent.includes('河流时长'), '河流报表填充');
  const text = view.contentEl.textContent;
  assert.ok(text.includes('独立记录里的河流'), '「全部」应把 2025-07 的河流记录也算进来：' + text.slice(0, 200));
  await view.onClose();
  assertNoInternalErrors('report-river-all');
});

test('自动路由：随手建在库根的笔记按 FLO.W 归类，日记子目录不动', async () => {
  const { app, plugin } = await setup();
  const root = await app.vault.create('库根任务.md', ['---', 'FLO.W:', '  - Task', 'Status: Done', '---', '', '# 库根任务', ''].join('\n'));
  await plugin.core.refreshFile(root);
  await plugin.core.routeFile(root);
  await env.flush();
  assert.ok(app.vault.getAbstractFileByPath('任务/已完成/库根任务.md'), '库根的任务应按状态归到 任务/已完成');
  assert.equal(app.vault.getAbstractFileByPath('库根任务.md'), null, '原位置的临时文件应已移走');

  for (const dir of ['日记', '日记/2025', '日记/2025/07']) {
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  }
  const diary = await app.vault.create('日记/2025/07/2025-07-05.md', ['---', 'FLO.W:', '  - Note', '笔记类型: Diary', '---', '', '# 旧日记', ''].join('\n'));
  await plugin.core.refreshFile(diary);
  await plugin.core.routeFile(diary);
  await env.flush();
  assert.ok(app.vault.getAbstractFileByPath('日记/2025/07/2025-07-05.md'), '日记子目录是自由区，不能被压平到 日记/ 根');
  assertNoInternalErrors('auto-route');
});

test('提醒去重记录会清理：30 天前的 token 被删掉，新的保留', async () => {
  const old = Date.now() - 40 * 86400000;
  const recent = Date.now() - 1000;
  const { plugin } = await setup({
    settings: { remindersEnabled: false },
    data: Object.assign(emptyData(), { notified: { 'a|计划开始|1': old, 'b|计划结束|2': recent } }),
  });
  const removed = await plugin.pruneNotified();
  assert.equal(removed, 1, '只应清掉 1 条过期记录');
  assert.equal(plugin.data.notified['a|计划开始|1'], undefined);
  assert.equal(plugin.data.notified['b|计划结束|2'], recent);
});

test('适配模式启动与新建 Base/白板都不再创建 Inbox 目录', async () => {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { vaultMode: 'adapted', startupPanel: false, remindersEnabled: false }, data: emptyData() };
  const created = [];
  const orig = app.vault.createFolder.bind(app.vault);
  app.vault.createFolder = async (p) => { created.push(p); return orig(p); };
  const Flow = require('../main');
  const plugin = new Flow(app);
  await plugin.onload();
  await env.flush();
  assert.deepEqual(created.filter(p => /(^|\/)Inbox($|\/)/.test(p)), [], '启动不应创建 Inbox');
  await plugin.core.createBase();
  await plugin.core.createCanvas();
  assert.deepEqual(created.filter(p => /(^|\/)Inbox($|\/)/.test(p)), [], '新建 Base/白板不应创建 Inbox');
});

test('真机顶栏缩进：叶子已经排在顶栏下面（平板/侧边栏）时不补，顶栏不再算两遍', () => {
  const { fitInsets } = require('../src/views/views.js');
  const obsidian = require('obsidian');
  obsidian.Platform.isMobile = true;
  const header = document.createElement('div');
  header.className = 'view-header';
  header.getBoundingClientRect = () => ({ top: 0, bottom: 122, height: 122, left: 0, right: 2560, width: 2560 });
  document.body.appendChild(header);
  const host = document.createElement('div');
  host.className = 'view-content openflow-host';
  // 平板：顶栏 0–122，视图正好从 122 开始（没有压住），补 0，否则内容会掉到 244
  host.getBoundingClientRect = () => ({ top: 122, bottom: 800, height: 678, left: 0, right: 1280, width: 1280 });
  fitInsets(host);
  assert.equal(host.style.getPropertyValue('--openflow-inset-top'), '0px');
  header.remove();
  obsidian.Platform.isMobile = false;
});

test('真机顶栏缩进：顶栏压在视图上方时只补被压住的那一截', () => {
  const { fitInsets } = require('../src/views/views.js');
  const obsidian = require('obsidian');
  obsidian.Platform.isMobile = true;
  const header = document.createElement('div');
  header.className = 'mobile-navbar';
  header.getBoundingClientRect = () => ({ top: 0, bottom: 96, height: 96, left: 0, right: 0, width: 0 });
  document.body.appendChild(header);
  const host = document.createElement('div');
  host.className = 'view-content openflow-host';
  host.getBoundingClientRect = () => ({ top: 0, bottom: 800, height: 800, left: 0, right: 800, width: 800 });
  fitInsets(host);
  assert.equal(host.style.getPropertyValue('--openflow-inset-top'), '96px');
  // 侧边栏抽屉：顶栏在别处，视图起点远在下方 → 不该补
  host.getBoundingClientRect = () => ({ top: 500, bottom: 1200, height: 700, left: 0, right: 400, width: 400 });
  fitInsets(host);
  assert.equal(host.style.getPropertyValue('--openflow-inset-top'), '0px');
  header.remove();
  obsidian.Platform.isMobile = false;
});

test('真机顶栏缩进：叶子贴着视口顶端时按顶栏高度让位（手机）', () => {
  const { fitInsets } = require('../src/views/views.js');
  const obsidian = require('obsidian');
  obsidian.Platform.isMobile = true;
  const header = document.createElement('div');
  header.className = 'view-header';
  header.getBoundingClientRect = () => ({ top: 0, bottom: 96, height: 96, left: 0, right: 0, width: 0 });
  document.body.appendChild(header);
  const host = document.createElement('div');
  host.className = 'view-content openflow-host';
  host.getBoundingClientRect = () => ({ top: 0, bottom: 800, height: 800, left: 0, right: 800, width: 800 });
  fitInsets(host);
  assert.equal(host.style.getPropertyValue('--openflow-inset-top'), '96px');
  header.remove();
  obsidian.Platform.isMobile = false;
});

test('平板标记：surface 挂 is-tablet 而不是 is-phone', () => {
  const { surface } = require('../src/ui/dom.js');
  const root = document.createElement('div');
  surface(root, { tablet: true, mobile: true, settings: {} }, 'flow-core-report');
  assert.ok(root.classList.contains('is-mobile'));
  assert.ok(root.classList.contains('is-tablet'));
  assert.ok(!root.classList.contains('is-phone'));
});

// ---------------------------------------------------------------------------
// 当日灵动岛（2026-12-20）
// ---------------------------------------------------------------------------
test('当日灵动岛：挂在 body 上，今日行动页显示并高亮“任务”，其它页签隐藏', async () => {
  const { plugin } = await setup();
  const { refreshDailyIsland } = require('../src/ui/daily-island.js');
  assert.equal(document.querySelector('.flow-daily-island'), null, '启动时不应常驻');
  const leaf = await plugin.openAction();
  await settled();
  refreshDailyIsland(plugin);
  const nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '今日行动页应出现灵动岛');
  assert.equal(nav.closest('.view-content'), null, '灵动岛应挂在 body 上，不注入页面内容');
  assert.deepEqual([...nav.querySelectorAll('.flow-daily-island-label')].map(n => n.textContent), ['日记', '河流', '任务']);
  assert.equal(nav.querySelector('.flow-daily-island-item.is-active').dataset.kind, 'tasks');

  const cal = leaf.view.contentEl.querySelector('[data-flow-action-tab="calendar"]');
  assert.ok(cal, '应有未来规划页签');
  cal.click();
  await new Promise(r => setTimeout(r, 120));
  await env.flush();
  refreshDailyIsland(plugin);
  assert.equal(document.querySelector('.flow-daily-island'), null, '行动页其它页签不显示灵动岛');
  assertNoInternalErrors('island-action');
});

test('当日灵动岛：日记 → 河流回顾 → 任务互切，自动跳转并高亮', async () => {
  const { app, plugin } = await setup();
  const { refreshDailyIsland } = require('../src/ui/daily-island.js');
  await plugin.openAction();
  await settled();
  refreshDailyIsland(plugin);

  const click = async (kind) => {
    const btn = document.querySelector(`.flow-daily-island-item[data-kind="${kind}"]`);
    assert.ok(btn, '缺少灵动岛按钮：' + kind);
    btn.click();
    await env.flush();
    await settled();
  };

  await click('diary');
  await env.waitFor(() => {
    refreshDailyIsland(plugin);
    return document.querySelector('.flow-daily-island .is-active')?.dataset.kind === 'diary';
  }, '切到今日日记');
  assert.equal(app.workspace.activeLeaf.view.getViewType(), 'markdown');
  assert.equal(app.workspace.activeLeaf.view.file.path, plugin.core.dailyPath(M.dayKey()), '打开的应是今天的日记');

  await click('river');
  await env.waitFor(() => {
    refreshDailyIsland(plugin);
    return document.querySelector('.flow-daily-island .is-active')?.dataset.kind === 'river';
  }, '切到当日河流回顾');
  assert.equal(plugin.river.settings.uiTab, 'reports');
  assert.equal(plugin.river.settings.reportMode, 'day');
  assert.equal(plugin.river.settings.historyDay, M.dayKey());
  const riverLeaf = app.workspace.activeLeaf;
  assert.equal(riverLeaf.view.getViewType(), 'openflow-river-panel');
  await env.waitFor(() => riverLeaf.view.contentEl.classList.contains('river-view') && riverLeaf.view.contentEl.children.length > 0, '河流回顾渲染');

  await click('tasks');
  await env.waitFor(() => {
    refreshDailyIsland(plugin);
    return document.querySelector('.flow-daily-island .is-active')?.dataset.kind === 'tasks';
  }, '切回今日任务');
  assert.equal(app.workspace.activeLeaf.view.getViewType(), 'openflow-action');
  assert.equal(app.workspace.activeLeaf.view._uiState.actionTab, 'list');

  // 再回到今日日记：期间从河流页点击，日记应正常打开且灵动岛回到“日记”
  await click('river');
  await env.flush(); await settled();
  await click('diary');
  await env.waitFor(() => {
    refreshDailyIsland(plugin);
    return document.querySelector('.flow-daily-island .is-active')?.dataset.kind === 'diary';
  }, '从河流切回今日日记');
  assert.equal(app.workspace.activeLeaf.view.getViewType(), 'markdown');
  assertNoInternalErrors('island-switch');
});

test('灵动岛：有 Diary 属性的往日日记也显示，河流计时页与月视图不显示', async () => {
  const { app, plugin } = await setup();
  const { refreshDailyIsland } = require('../src/ui/daily-island.js');
  for (const dir of ['日记', '日记/2025', '日记/2025/07']) {
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  }
  const oldDiary = await app.vault.create('日记/2025/07/2025-07-05.md', [
    '---', 'FLO.W: [Note]', '笔记类型: Diary', '---', '', '# 旧日记', '',
  ].join('\n'));
  await plugin.core.refreshFile(oldDiary);
  await app.workspace.getLeaf(false).openFile(oldDiary);
  await env.flush();
  await new Promise(r => setTimeout(r, 120));
  await env.flush();
  refreshDailyIsland(plugin);
  let nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '往日日记（Diary 属性）也应显示灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'diary');

  // 河流计时页不显示
  await plugin.river.openPanel();
  await env.flush(); await settled();
  const riverLeaf = app.workspace.activeLeaf;
  assert.equal(riverLeaf.view.getViewType(), 'openflow-river-panel');
  plugin.river.settings.uiTab = 'timer';
  await plugin.river.saveSettings();
  await riverLeaf.view.refresh();
  refreshDailyIsland(plugin);
  assert.equal(document.querySelector('.flow-daily-island'), null, 'Time River 计时页不应显示灵动岛');

  // 往日河流回顾也显示
  plugin.river.settings.uiTab = 'reports';
  plugin.river.settings.reportMode = 'day';
  plugin.river.settings.historyDay = shiftDay(-1);
  await plugin.river.saveSettings();
  await riverLeaf.view.refresh();
  refreshDailyIsland(plugin);
  nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '往日河流回顾也应显示灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'river');

  // 月视图不显示
  plugin.river.settings.reportMode = 'month';
  await plugin.river.saveSettings();
  await riverLeaf.view.refresh();
  refreshDailyIsland(plugin);
  assert.equal(document.querySelector('.flow-daily-island'), null, '河流月视图不显示灵动岛');
  assertNoInternalErrors('island-visibility');
});

test('灵动岛：适配模式按日记属性显示今日与往日日记', async () => {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { vaultMode: 'adapted', startupPanel: false, remindersEnabled: false }, data: emptyData() };
  const Flow = require('../main');
  const plugin = new Flow(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  const { refreshDailyIsland } = require('../src/ui/daily-island.js');

  const todayFile = await plugin.core.periodic('day');
  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(todayFile);
  await env.flush();
  refreshDailyIsland(plugin);
  assert.ok(document.querySelector('.flow-daily-island'), '适配模式今日日记应显示灵动岛');
  assert.equal(document.querySelector('.flow-daily-island .is-active').dataset.kind, 'diary');

  // 往日日记（带 Diary 属性）也显示
  for (const dir of ['日记', '日记/2025', '日记/2025/07']) {
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  }
  const old = await app.vault.create('日记/2025/07/2025-07-05.md', '---\nFLO.W: [Note]\n笔记类型: Diary\n---\n\n# 旧日记\n');
  await leaf.openFile(old);
  await env.flush();
  refreshDailyIsland(plugin);
  const nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '往日日记也应显示灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'diary');
  assertNoInternalErrors('island-adapted');
});

test('灵动岛：按日记属性识别，并随当前页签自动切换高亮', async () => {
  const { app, plugin } = await setup();
  const { refreshDailyIsland } = require('../src/ui/daily-island.js');
  // 不在默认路径、文件名也不带日期前缀：靠 笔记类型: Diary + 日期 属性识别。
  await app.vault.createFolder('随笔');
  const file = await app.vault.create('随笔/今日记录.md', [
    '---', 'FLO.W: [Note]', '笔记类型: Diary', '日期: ' + M.dayKey(), '---', '', '# 今日记录', '',
  ].join('\n'));
  await plugin.core.refreshFile(file);
  const diaryLeaf = app.workspace.getLeaf('tab');
  await diaryLeaf.openFile(file);
  await env.flush();
  refreshDailyIsland(plugin);
  let nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '带 Diary 属性的笔记应自动出现灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'diary');

  // 打开行动页，不依赖事件，tick 一秒后高亮也应切到任务。
  const actionLeaf = await plugin.openAction();
  app.workspace.activeLeaf = actionLeaf;
  await plugin.tick();
  nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '行动页仍显示灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'tasks', '高亮应随当前页面切到任务');

  // 切回日记：点灵动岛的「日记」应在当前页签打开今天的日记，而不是再新开一个页签。
  const before = app.workspace._leaves.length;
  nav.querySelector('.flow-daily-island-item[data-kind="diary"]').click();
  await env.flush(); await settled();
  await env.waitFor(() => app.workspace.activeLeaf.view.getViewType() === 'markdown'
    && app.workspace.activeLeaf.view.file.path === plugin.core.dailyPath(M.dayKey()), '切回今日日记');
  assert.equal(app.workspace._leaves.length, before, '应复用当前页签，不新增页签');
  assert.equal(document.querySelector('.flow-daily-island .is-active').dataset.kind, 'diary');

  // 往日日记（带 Diary 属性）同样显示
  const old = await app.vault.create('随笔/往日记录.md', [
    '---', 'FLO.W: [Note]', '笔记类型: Diary', '日期: ' + shiftDay(-1), '---', '', '# 往日记录', '',
  ].join('\n'));
  await plugin.core.refreshFile(old);
  await diaryLeaf.openFile(old);
  await env.flush(); await new Promise(r => setTimeout(r, 120)); await env.flush();
  refreshDailyIsland(plugin);
  nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '往日日记也应显示灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'diary');
  assertNoInternalErrors('island-property');
});

test('灵动岛：三页互切沿用当前查看的日期（行动页选择过去日子）', async () => {
  const { app, plugin } = await setup();
  const { refreshDailyIsland } = require('../src/ui/daily-island.js');
  const D = shiftDay(-1);

  // 在行动页把日期选择器设为过去的一天
  const actionLeaf = await plugin.openAction();
  await env.flush();
  actionLeaf.view._uiState = actionLeaf.view._uiState || {};
  actionLeaf.view._uiState.actionTab = 'list';
  actionLeaf.view._uiState.actionDate = D;
  actionLeaf.view._uiState.actionStatus = 'all';
  await actionLeaf.view.render();
  await env.flush();
  app.workspace.activeLeaf = actionLeaf;
  refreshDailyIsland(plugin);
  let nav = document.querySelector('.flow-daily-island');
  assert.ok(nav, '过去日期的行动页也显示灵动岛');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'tasks');

  // 点「日记」→ 打开所选日期的日记
  nav.querySelector('.flow-daily-island-item[data-kind="diary"]').click();
  await env.flush(); await settled();
  await env.waitFor(() => {
    const v = app.workspace.activeLeaf && app.workspace.activeLeaf.view;
    return v && v.getViewType() === 'markdown' && v.file && v.file.path === plugin.core.dailyPath(D);
  }, '打开所选日期的日记');
  refreshDailyIsland(plugin);
  nav = document.querySelector('.flow-daily-island');
  assert.ok(nav && nav.querySelector('.is-active').dataset.kind === 'diary', '高亮日记');
  assert.equal(nav.dataset.active, 'diary');

  // 点「河流」→ 河流回顾沿用所选日期
  nav.querySelector('.flow-daily-island-item[data-kind="river"]').click();
  await env.flush(); await settled();
  await env.waitFor(() => plugin.river.settings.uiTab === 'reports'
    && plugin.river.settings.reportMode === 'day'
    && plugin.river.settings.historyDay === D, '河流沿用所选日期');
  const riverLeaf = app.workspace.activeLeaf;
  assert.equal(riverLeaf.view.getViewType(), 'openflow-river-panel');
  refreshDailyIsland(plugin);
  nav = document.querySelector('.flow-daily-island');
  assert.equal(nav.querySelector('.is-active').dataset.kind, 'river');

  // 从河流页点「任务」→ 行动页保留所选日期
  nav.querySelector('.flow-daily-island-item[data-kind="tasks"]').click();
  await env.flush(); await settled();
  await env.waitFor(() => {
    const v = app.workspace.activeLeaf && app.workspace.activeLeaf.view;
    return v && v.getViewType() === 'openflow-action' && v._uiState && v._uiState.actionDate === D;
  }, '任务沿用所选日期');
  assert.equal(app.workspace.activeLeaf.view._uiState.actionTab, 'list');
  assert.equal(app.workspace.activeLeaf.view._uiState.actionStatus, 'all');
  assertNoInternalErrors('island-date-context');
});
