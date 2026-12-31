'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const modalForm = require('../src/ui/modal-form');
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

test('modal-form：公共头部、日期时间清除/今天、分段禁用与底栏按钮', () => {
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
  dt.todayButton.click();
  assert.equal(dt.date, modalForm.localDateKey());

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
