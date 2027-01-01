'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const modalForm = require('../src/ui/modal-form');
const M = require('../src/model');
const Plugin = require('../main');
const { buildCtx } = require('../src/views/views');

let plugin;
afterEach(() => { plugin?.onunload(); env.reset(); });

async function setup(settings = {}) {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, remindersEnabled: false, ...settings }, data: {} };
  plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  return { app, p: plugin };
}

async function panelActions(p) {
  const leaf = await p.openPanel('动作');
  return (await buildCtx(p, leaf.view, '动作')).actions;
}

const button = (root, text) => [...root.querySelectorAll('button')].find(b => b.textContent === text);

test('modal-form：公共头部、日期时间清除/现在、分段禁用与底栏按钮', () => {
  const contentEl = document.createElement('div');
  const modalEl = document.createElement('div');
  const titleEl = document.createElement('div');
  const form = modalForm.mount({ contentEl, modalEl, titleEl }, { title: '排期', subtitle: '任务A' });
  assert.equal(contentEl.querySelector('.flow-form-title').textContent, '排期');
  assert.equal(contentEl.querySelector('.flow-form-subtitle').textContent, '任务A');
  assert(modalEl.classList.contains('flow-form-modal-host'));

  const section = form.section('计划时间');
  assert.equal(section.querySelector('.flow-form-section-title').textContent, '计划时间');
  const dt = form.dateTime(section, { label: '计划开始', date: '2027-01-10', time: '09:30' });
  assert.deepEqual(dt.getValue(), { date: '2027-01-10', time: '09:30' });
  dt.dateClear.click();
  assert.equal(dt.date, '');
  assert.equal(dt.time, '09:30');
  assert.equal(dt.dateClear.disabled, true);
  dt.nowButton.click();
  assert.equal(dt.date, modalForm.localDateKey());
  assert.match(dt.timeInput.value, /^(?:[01]\d|2[0-3]):[0-5]\d$/);

  const field = form.field(section, { label: '标题', fullWidth: true, value: 'hi' });
  assert(field.row.classList.contains('flow-form-row-full'));
  assert.equal(field.input.value, 'hi');

  const seg = form.segmented(section, {
    label: '提醒依据',
    options: [['计划开始', '计划开始'], ['计划结束', '计划结束']],
    value: '计划开始',
  });
  seg.setOptionDisabled('计划结束', true);
  assert.equal(seg.buttons[1].disabled, true);
  assert.equal(seg.getValue(), '计划开始');

  let clicked = 0;
  const footer = form.footer();
  const save = footer.addButton('保存', { variant: 'primary', onClick: () => { clicked++; } });
  assert(save.classList.contains('flow-form-btn-primary'));
  save.click();
  assert.equal(clicked, 1);
});

test('core.schedule：支持指定提醒依据，也可以关闭/删除提醒', async () => {
  const { app, p } = await setup();
  const task = await p.core.createObject('Task', '排期核心');
  await p.core.schedule(task.path, '2027-01-10T09:00', '2027-01-12T18:00', 1, { basis: '计划结束' });
  assert.deepEqual(p.data.reminders[task.path], { basis: '计划结束', advanceDays: 1 });
  const text = await app.vault.read(task);
  assert.match(text, /(?:计划开始|start_date): 2027-01-10T09:00/);
  assert.match(text, /(?:计划结束|due_date): 2027-01-12T18:00/);
  await p.core.schedule(task.path, '2027-01-10', '2027-01-12', 0, { reminder: false });
  assert.equal(p.data.reminders[task.path], undefined);
  await p.core.schedule(task.path, '2027-01-10', '2027-01-12', 0, { reminder: true, basis: '计划开始' });
  assert.deepEqual(p.data.reminders[task.path], { basis: '计划开始', advanceDays: 0 });
});

test('排期弹窗：日期时间、一次性提醒单选、提醒依据与保存写回', async () => {
  const { app, p } = await setup();
  const task = await p.core.createObject('Task', '写方案');
  await p.openFile(task);
  const actions = await panelActions(p);
  actions.scheduleCurrent();
  const root = env.document.querySelector('.openflow-schedule-modal');
  assert(root, '应该打开排期弹窗');
  assert.equal(root.querySelector('.flow-form-title').textContent, '排期');
  assert.match(root.querySelector('.flow-form-subtitle').textContent, /写方案/);

  const startDate = root.querySelector('[aria-label="计划开始日期"]');
  const startTime = root.querySelector('[aria-label="计划开始时间"]');
  const endDate = root.querySelector('[aria-label="计划结束日期"]');
  const endTime = root.querySelector('[aria-label="计划结束时间"]');
  for (const input of [startDate, startTime, endDate, endTime]) assert(input);
  const switches = [...root.querySelectorAll('[role="switch"][aria-label="指定时间"]')];
  assert.equal(switches.length, 2);
  assert(switches.every(sw => !sw.checked), '新排期默认日期精度');
  for (const sw of switches) sw.click();
  assert(switches.every(sw => sw.checked), '打开精确到分钟后才显示时间');
  startDate.value = '2027-01-10';
  startTime.value = '09:00';
  endDate.value = '2027-01-12';
  endTime.value = '18:00';
  for (const input of [startDate, startTime, endDate, endTime]) input.dispatchEvent(new env.window.Event('input', { bubbles: true }));

  const mode = root.querySelector('[aria-label="提醒方式"]');
  assert(mode && mode.tagName === 'SELECT');
  assert.deepEqual([...mode.options].map(o => o.value), ['off', '0', '1', '2', '3', '7']);
  mode.value = '1';
  mode.dispatchEvent(new env.window.Event('change', { bubbles: true }));

  const segments = [...root.querySelectorAll('.flow-form-segment')];
  assert.equal(segments.length, 2);
  segments[1].click(); // 提醒依据：计划结束
  assert.equal(segments[1].getAttribute('aria-pressed'), 'true');
  const chip = root.querySelector('.flow-form-reminder-preview .flow-form-date-chip');
  assert(chip, '应显示提醒日期预览');
  assert.equal(chip.textContent, '01-11');

  await button(root, '保存').onclick();
  await env.flush();
  const rec = p.core.index.get(task.path);
  assert.equal(rec.fm['计划开始'], '2027-01-10T09:00');
  assert.equal(rec.fm['计划结束'], '2027-01-12T18:00');
  assert.deepEqual(p.data.reminders[task.path], { basis: '计划结束', advanceDays: 1 });
  const text = await app.vault.read(task);
  assert.match(text, /(?:计划开始|start_date): 2027-01-10T09:00/);
  assert.match(text, /(?:计划结束|due_date): 2027-01-12T18:00/);
});

test('排期弹窗：清空日期、取消提醒后保存会移除日期与提醒配置', async () => {
  const { p } = await setup();
  const task = await p.core.createObject('Task', '清理排期');
  await p.core.schedule(task.path, '2027-01-10T09:00', '2027-01-12T18:00', 2, { basis: '计划开始' });
  await p.openFile(task);
  const actions = await panelActions(p);
  actions.scheduleCurrent();
  const root = env.document.querySelector('.openflow-schedule-modal');
  assert(root);
  const chip = root.querySelector('.flow-form-reminder-preview .flow-form-date-chip');
  assert.equal(chip.textContent, '01-08');

  button(root, '清空日期').onclick();
  assert.equal(root.querySelector('[aria-label="计划开始日期"]').value, '');
  assert.equal(root.querySelector('[aria-label="计划开始时间"]').value, '');
  assert.equal(root.querySelector('[aria-label="计划结束日期"]').value, '');
  assert.equal(root.querySelector('[aria-label="计划结束时间"]').value, '');
  assert.ok([...root.querySelectorAll('[role="switch"][aria-label="指定时间"]')].every(sw => !sw.checked), '清空日期后回到日期精度');
  assert.equal(root.querySelector('.flow-form-reminder-preview').textContent, '');

  button(root, '取消提醒').onclick();
  assert.equal(root.querySelector('[aria-label="提醒方式"]').value, 'off');
  assert.equal(button(root, '取消提醒').disabled, true);

  await button(root, '保存').onclick();
  await env.flush();
  const rec = p.core.index.get(task.path);
  assert.ok(!rec.fm['计划开始']);
  assert.ok(!rec.fm['计划结束']);
  assert.equal(p.data.reminders[task.path], undefined);
});

test('排期弹窗：已有混合精度分别回显，保存保留各自精度并能单独切换', async () => {
  const { app, p } = await setup();
  const task = await p.core.createObject('Task', '混合精度排期', { start_date: '2027-01-10', due_date: '2027-01-12T18:00' });
  await p.openFile(task);
  const actions = await panelActions(p);
  actions.scheduleCurrent();
  const root = env.document.querySelector('.openflow-schedule-modal');
  assert(root);
  const switches = [...root.querySelectorAll('[role="switch"][aria-label="指定时间"]')];
  assert.deepEqual(switches.map(sw => sw.checked), [false, true], '开始纯日期、截止精确到分钟');
  const startTime = root.querySelector('[aria-label="计划开始时间"]');
  const endTime = root.querySelector('[aria-label="计划结束时间"]');
  assert.equal(endTime.value, '18:00');
  assert.equal(startTime.value, '');
  assert.equal(root.querySelector('[aria-label="计划开始日期"]').value, '2027-01-10');
  assert.equal(root.querySelector('[aria-label="计划结束日期"]').value, '2027-01-12');

  await button(root, '保存').onclick();
  await env.flush();
  let rec = p.core.index.get(task.path);
  assert.equal(rec.rawFm.start_date, '2027-01-10');
  assert.equal(rec.rawFm.due_date, '2027-01-12T18:00');

  actions.scheduleCurrent();
  const root2 = env.document.querySelector('.openflow-schedule-modal');
  const switches2 = [...root2.querySelectorAll('[role="switch"][aria-label="指定时间"]')];
  switches2[0].click();
  switches2[1].click();
  assert.equal(root2.querySelector('[aria-label="计划开始时间"]').value, '09:00', '开始切到时分用默认 09:00');
  await button(root2, '保存').onclick();
  await env.flush();
  rec = p.core.index.get(task.path);
  assert.equal(rec.rawFm.start_date, '2027-01-10T09:00');
  assert.equal(rec.rawFm.due_date, '2027-01-12', '截止关掉精确到分钟写回纯日期');
  const text = await app.vault.read(task);
  assert.match(text, /start_date: 2027-01-10T09:00/);
  assert.match(text, /due_date: 2027-01-12$/m);
});

test('排期弹窗：精确到分钟但清空时间会提示时间无效且不关闭', async () => {
  const { p } = await setup();
  const task = await p.core.createObject('Task', '缺时间');
  await p.openFile(task);
  const actions = await panelActions(p);
  actions.scheduleCurrent();
  const root = env.document.querySelector('.openflow-schedule-modal');
  const btn = button(root, '保存');
  const sw = root.querySelector('[role="switch"][aria-label="指定时间"]');
  sw.click();
  const startDate = root.querySelector('[aria-label="计划开始日期"]');
  const startTime = root.querySelector('[aria-label="计划开始时间"]');
  startDate.value = '2027-01-10';
  startDate.dispatchEvent(new env.window.Event('input', { bubbles: true }));
  startTime.value = '';
  startTime.dispatchEvent(new env.window.Event('input', { bubbles: true }));
  await btn.onclick();
  await env.flush();
  assert.match(root.textContent, /时间无效/);
  assert.equal(env.document.querySelector('.openflow-schedule-modal'), root, '报错后弹窗还开着');
  assert.ok(!p.core.index.get(task.path).rawFm.start_date);
});

test('面板当前页快捷设今天：已有带时分的字段保留时间，纯日期仍是纯日期', async () => {
  const { p } = await setup();
  const task = await p.core.createObject('Task', '保留时分', { start_date: '2026-12-30', due_date: '2027-01-02T18:30' });
  await p.openFile(task);
  const actions = await panelActions(p);
  await actions.setFieldToday('计划结束');
  let rec = p.core.index.get(task.path);
  assert.equal(rec.rawFm.due_date, M.dayKey() + 'T18:30');
  assert.equal(rec.rawFm.start_date, '2026-12-30');
  await actions.setFieldToday('计划开始');
  rec = p.core.index.get(task.path);
  assert.equal(rec.rawFm.start_date, M.dayKey());
  assert.equal(rec.rawFm.due_date, M.dayKey() + 'T18:30');
});

test('旧版 full 模式：排期弹窗读写计划开始/计划结束并保留精度', async () => {
  const { p } = await setup({ vaultMode: 'full' });
  const task = await p.core.createObject('Task', '旧格式排期', { '计划开始': '2027-01-10T09:30', '计划结束': '2027-01-12' });
  await p.openFile(task);
  const actions = await panelActions(p);
  actions.scheduleCurrent();
  const root = env.document.querySelector('.openflow-schedule-modal');
  assert(root);
  const switches = [...root.querySelectorAll('[role="switch"][aria-label="指定时间"]')];
  assert.deepEqual(switches.map(sw => sw.checked), [true, false]);
  assert.equal(root.querySelector('[aria-label="计划开始日期"]').value, '2027-01-10');
  assert.equal(root.querySelector('[aria-label="计划开始时间"]').value, '09:30');
  assert.equal(root.querySelector('[aria-label="计划结束日期"]').value, '2027-01-12');
  await button(root, '保存').onclick();
  await env.flush();
  const raw = p.core.index.get(task.path).rawFm;
  assert.equal(raw['计划开始'], '2027-01-10T09:30');
  assert.equal(raw['计划结束'], '2027-01-12');
  assert.ok(!('start_date' in raw) && !('due_date' in raw), '旧格式不混入规范字段');
});

test('项目排期弹窗：适配模式写回 start_date / target_date 并保留各自精度', async () => {
  const { app, p } = await setup();
  const project = await p.core.createObject('Project', '项目排期精度', { start_date: '2027-02-01T09:00', target_date: '2027-02-05' });
  await p.openFile(project);
  const actions = await panelActions(p);
  actions.scheduleCurrent();
  const root = env.document.querySelector('.openflow-schedule-modal');
  assert(root);
  const switches = [...root.querySelectorAll('[role="switch"][aria-label="指定时间"]')];
  assert.deepEqual(switches.map(sw => sw.checked), [true, false]);
  assert.equal(root.querySelector('[aria-label="计划开始日期"]').value, '2027-02-01');
  assert.equal(root.querySelector('[aria-label="计划开始时间"]').value, '09:00');
  assert.equal(root.querySelector('[aria-label="计划结束日期"]').value, '2027-02-05');
  switches[1].click();
  assert.equal(root.querySelector('[aria-label="计划结束时间"]').value, '18:00');
  await button(root, '保存').onclick();
  await env.flush();
  const raw = p.core.index.get(project.path).rawFm;
  assert.equal(raw.start_date, '2027-02-01T09:00');
  assert.equal(raw.target_date, '2027-02-05T18:00');
  assert.ok(!('due_date' in raw), '项目不写 due_date');
  const text = await app.vault.read(project);
  assert.match(text, /target_date: 2027-02-05T18:00/);
});
