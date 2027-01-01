'use strict';
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const River = require('../src/river/river');
const I = River.__internals;

function makeRiver(settings = {}) {
  const r = Object.create(River.prototype);
  r.settings = {
    categories: [], selectedCategory: '', minSeconds: 60,
    running: null, paused: null, pomo: null, pomoStopRiver: true,
    pomoPresets: [15, 25, 40, 60], pomoPick: 25,
    pomoBreak: 5, pomoLong: 15, pomoEvery: 4,
    pomoDays: {}, pomoLog: [],
    ...settings,
  };
  r.saveSettings = async () => {};
  r.refreshPanels = () => {};
  r._startPomoTicker = () => {};
  r._stopPomoTicker = () => { r._stoppedTicker = (r._stoppedTicker || 0) + 1; };
  r.primeAudio = () => {};
  r.writeLine = async () => true;
  r.removeLine = async () => {};
  r.pushUndo = () => {};
  return r;
}

function makeUiPlugin(overrides = {}) {
  const settings = {
    sectionWord: '河流', categories: [], selectedCategory: '', minSeconds: 60,
    uiTab: 'timer', backdateOn: false, backdateAt: null,
    pomoPresets: [15, 25, 40, 60], pomoPick: 25,
    pomoBreak: 5, pomoLong: 15, pomoEvery: 4,
    pomoDays: {}, pomoLog: [], pomo: null, running: null, paused: null,
    pomoStopRiver: true,
    ...overrides,
  };
  const plugin = {
    settings, app: {}, undoStack: [], lastWriteError: null,
    pomoPause() {}, pomoResume() {}, pomoStop() {}, pomoSkip() {},
    pomoToday() { return { n: 0, ms: 0 }; },
    pomoLogToday() { return []; },
    pomoPickedMin() { return 25; },
    pauseCurrent() {}, resumePaused() {}, stopCurrent() {},
    startWith: async () => {}, startBackdatedAt: async () => {},
    openPointModal() {}, openAddModal() {}, openTodayNote() {}, openPanel() {},
    refreshPanels() {},
  };
  return plugin;
}

test('同一时间只保留一个主计时：开始新的正计时会收掉番茄，番茄启动不误伤自己', async () => {
  const now = Date.now();
  const r = makeRiver({
    running: { name: '旧任务', start: now - 5 * 60000, category: '', color: '#9D2933' },
    pomo: { phase: 'focus', task: '旧任务', start: now - 5 * 60000, end: now + 20 * 60000, paused: false, remainMs: 20 * 60000, totalMs: 25 * 60000 },
  });
  await r.startWith('新任务', '学习');
  assert.equal(r.settings.pomo, null, '开始新正计时应结束当前番茄');
  assert.equal(r._stoppedTicker, 1);
  assert.equal(r.settings.running.name, '新任务');

  const r2 = makeRiver();
  await r2.pomoStart('写报告', 25);
  assert.equal(r2.settings.pomo?.task, '写报告', '番茄启动自身不应被当作用户切换而清掉');
  assert.equal(r2.settings.running?.name, '写报告');

  const r3 = makeRiver({
    pomo: { phase: 'focus', task: '旧任务', start: now, end: now + 25 * 60000, paused: false, remainMs: 25 * 60000, totalMs: 25 * 60000 },
  });
  r3.readToday = async () => ({ entries: [], lastEnd: null });
  await r3.startBackdatedAt('补记', now - 3600000, '学习');
  assert.equal(r3.settings.pomo, null, '从更早开始也应结束番茄');
  assert.equal(r3.settings.running.name, '补记');
});

test('计时页只有一个主计时卡：番茄专注时显示倒计时，不叠粉色横幅、不在列表重复计时中', async () => {
  const now = Date.now();
  const start = now - 5000;
  const run = { name: '阅读', start, date: '2027-01-01', category: '学习', color: '#9D2933' };
  const pomo = { phase: 'focus', task: '阅读', start, end: now + 25 * 60000, paused: false, remainMs: 25 * 60000, totalMs: 25 * 60000 };
  const plugin = makeUiPlugin({ running: run, pomo });
  const box = document.createElement('div');
  await I.renderRiverUI(box, plugin, { status: { entries: [], run, paused: null, now, gap: null }, tab: 'timer' });

  assert.equal(box.querySelectorAll('.river-cur').length, 1);
  const card = box.querySelector('.river-cur');
  assert.match(card.textContent, /番茄专注/);
  assert.match(card.textContent, /阅读/);
  assert.equal(card.querySelector('.river-timer').textContent, '25:00');
  assert.ok(card.querySelector('.river-timer').classList.contains('river-pomo-clock'));
  assert.ok(card.querySelector('.river-cur-ic svg.river-ic-svg'), '图标应是内联 SVG');
  assert.equal(card.querySelector('.river-cur-mode')?.textContent, '番茄专注');
  assert.equal(box.querySelector('.river-pomo-mini'), null, '不再出现粉色番茄倒计时横幅');
  assert.equal(box.querySelector('.river-log.is-running'), null, '正在计时不在「今天」列表重复一遍');
  assert.equal(box.querySelector('.river-input').getAttribute('placeholder'), '想换一件事？打字回车就切换');
  const btnTexts = [...card.querySelectorAll('.river-cur-btns button')].map(b => b.textContent);
  assert.deepEqual(btnTexts, ['暂停', '放弃番茄']);
  assert.ok(card.querySelector('.river-stop.is-danger'), '放弃番茄应是危险样式');
  const all = box.textContent;
  for (const emoji of ['🍅', '☕', '⏳', '⏸', '⏮', '☁']) assert.equal(all.includes(emoji), false, '界面不再用 ' + emoji);
});

test('计时页番茄休息时主卡显示休息倒计时与结束休息，不出现空闲卡', async () => {
  const now = Date.now();
  const pomo = { phase: 'break', task: '阅读', start: now, end: now + 5 * 60000, paused: false, remainMs: 5 * 60000, totalMs: 5 * 60000 };
  const plugin = makeUiPlugin({ pomo });
  const box = document.createElement('div');
  await I.renderRiverUI(box, plugin, { status: { entries: [], run: null, paused: null, now, gap: null }, tab: 'timer' });

  const card = box.querySelector('.river-cur');
  assert.equal(box.querySelectorAll('.river-cur').length, 1);
  assert.match(card.textContent, /番茄休息/);
  assert.equal(card.querySelector('.river-cur-mode')?.textContent, '番茄休息');
  assert.equal(card.querySelector('.river-timer').textContent, '05:00');
  assert.deepEqual([...card.querySelectorAll('.river-cur-btns button')].map(b => b.textContent), ['结束休息']);
  assert.equal(card.classList.contains('is-idle'), false);
  assert.equal(card.classList.contains('is-break'), true);
  assert.equal(box.querySelector('.river-backdate'), null, '有番茄在跑时不再显示从更早开始');
});

test('番茄页按钮有主次与危险区分，规则文案明确每 N 个番茄后长休', async () => {
  const now = Date.now();
  const pomo = { phase: 'focus', task: '写报告', start: now, end: now + 25 * 60000, paused: false, remainMs: 25 * 60000, totalMs: 25 * 60000 };
  const plugin = makeUiPlugin({ pomo });
  const box = document.createElement('div');
  await I.renderRiverUI(box, plugin, { status: { entries: [], run: null, paused: null, now, gap: null }, tab: 'pomo' });

  const card = box.querySelector('.river-pomo');
  assert.ok(card);
  const btns = [...card.querySelectorAll('.river-pomo-btns .river-stop')];
  assert.deepEqual(btns.map(b => b.textContent), ['暂停', '跳过专注', '放弃番茄']);
  assert.equal(btns[0].classList.contains('is-ghost'), false);
  assert.equal(btns[0].classList.contains('is-danger'), false);
  assert.equal(btns[1].classList.contains('is-ghost'), true);
  assert.equal(btns[2].classList.contains('is-danger'), true);
  assert.match(box.querySelector('.river-pomo-hint').textContent, /每 4 个番茄后长休 15 分/);
  assert.ok(card.querySelector('.river-pomo-ic svg.river-ic-svg'));
  assert.equal(/[🍅☕]/.test(box.textContent), false, '番茄页不再用 emoji 做图标');

  plugin.settings.pomo = { ...pomo, phase: 'break', task: '写报告' };
  const breakBox = document.createElement('div');
  await I.renderRiverUI(breakBox, plugin, { status: { entries: [], run: null, paused: null, now, gap: null }, tab: 'pomo' });
  assert.deepEqual([...breakBox.querySelectorAll('.river-pomo-btns .river-stop')].map(b => b.textContent), ['暂停', '结束休息']);
  assert.equal(breakBox.querySelector('.river-pomo-mode')?.textContent, '休息中');
});
