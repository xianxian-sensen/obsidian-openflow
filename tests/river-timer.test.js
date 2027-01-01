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
    uiTab: 'timer', timerMode: 'timer', backdateOn: false, backdateAt: null,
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
    pomoPickedMin() { return Number(settings.pomoPick) || 25; },
    pauseCurrent() {}, resumePaused() {}, stopCurrent() {},
    pomoStart: async (...args) => { plugin._pomoStarts.push(args); },
    setPomoPick: async (min) => { settings.pomoPick = min; plugin._picks.push(min); },
    saveSettings: async () => { plugin._saves += 1; },
    startWith: async (...args) => { plugin._starts.push(args); }, startBackdatedAt: async () => {},
    openPointModal() {}, openAddModal() {}, openTodayNote() {}, openPanel() {},
    refreshPanels() {},
  };
  plugin._pomoStarts = [];
  plugin._starts = [];
  plugin._picks = [];
  plugin._saves = 0;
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
  const lockRadios = [...box.querySelectorAll('.river-mode-radio')];
  assert.equal(lockRadios.length, 2);
  assert.equal(lockRadios.every(r => r.disabled), true, '计时中模式切换应锁定');
  assert.equal(lockRadios.find(r => r.value === 'pomo').checked, true, '活动番茄时模式条反映番茄');
  assert.match(box.querySelector('.river-mode-lock').textContent, /先结束当前计时再切换/);
  const lockInput = box.querySelector('.river-input');
  assert.equal(lockInput.disabled, true, '计时中输入框置灰，避免叠出另一套计时');
  assert.equal(lockInput.getAttribute('placeholder'), '正在番茄专注中，先结束当前计时');
  assert.equal(box.querySelector('.river-go').disabled, true);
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
  assert.equal(box.querySelector('.river-input').disabled, true);
  assert.equal(box.querySelector('.river-input').getAttribute('placeholder'), '番茄休息中，先结束休息再开始');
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


test('番茄启动会把计时页的分类和任务绑定透传给河流段', async () => {
  const r = makeRiver();
  let got = null;
  r.startWith = async (...args) => { got = args; };
  await r.pomoStart('写报告', 25, '学习', '项目A');
  assert.deepEqual(got, ['写报告', '学习', '项目A', { keepPomo: true }]);
  assert.equal(r.settings.pomo.task, '写报告');
});

test('计时页顶部模式条：原生 radio + 持久滑块，默认正计时，切到番茄后预览/预设/提交同步', async () => {
  const plugin = makeUiPlugin();
  const box = document.createElement('div');
  await I.renderRiverUI(box, plugin, {
    status: { entries: [], run: null, paused: null, now: Date.now(), gap: null }, tab: 'timer'
  });

  const radios = [...box.querySelectorAll('input.river-mode-radio')];
  assert.equal(radios.length, 2);
  assert.deepEqual(radios.map(r => r.value), ['timer', 'pomo']);
  assert.equal(radios[0].checked, true);
  assert.equal(radios[1].checked, false);
  assert.equal(radios[0].getAttribute('type'), 'radio');
  assert.equal(radios[0].name, radios[1].name);
  assert.ok(radios[0].id && radios[1].id && radios[0].id !== radios[1].id);
  assert.ok(box.querySelector(`label[for="${radios[0].id}"]`));
  assert.ok(box.querySelector(`label[for="${radios[1].id}"]`));
  assert.equal(radios.some(r => r.hasAttribute('hidden')), false, 'radio 不能用 hidden，要保留键盘/读屏语义');
  assert.equal(radios.some(r => r.disabled), false);
  assert.ok(box.querySelector('.river-mode-track .river-mode-slider'), '滑块是持久节点，不随切换重挂载');
  const slider = box.querySelector('.river-mode-slider');

  let card = box.querySelector('.river-cur');
  assert.match(card.textContent, /正计时/);
  assert.match(card.textContent, /准备开始/);
  assert.match(card.textContent, /打字开始/);
  assert.equal(box.querySelector('.river-timer-presets').style.display, 'none');
  assert.notEqual(box.querySelector('.river-backdate').style.display, 'none');

  radios[1].checked = true;
  radios[1].dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));

  assert.equal(plugin.settings.timerMode, 'pomo');
  assert.equal(plugin._saves, 1);
  assert.equal(box.querySelector('.river-mode-slider'), slider, '切换后滑块节点复用');
  card = box.querySelector('.river-cur');
  assert.match(card.textContent, /番茄专注/);
  assert.match(card.textContent, /准备开始/);
  assert.equal(card.querySelector('.river-timer').textContent, '25:00');
  assert.match(card.textContent, /25 分钟专注 · 5 分钟短休/);
  assert.equal(box.querySelector('.river-timer-presets').style.display, '');
  assert.equal(box.querySelector('.river-backdate').style.display, 'none', '番茄模式空闲不显示从更早开始');

  const chips = [...box.querySelectorAll('.river-preset-chip')];
  assert.deepEqual(chips.map(c => c.textContent), ['15 分钟', '25 分钟', '40 分钟', '60 分钟']);
  assert.equal(chips[1].classList.contains('is-on'), true);
  const input = box.querySelector('.river-input');
  assert.equal(input.disabled, false);
  assert.equal(input.getAttribute('placeholder'), '这 25 分钟做什么？');
  assert.equal(box.querySelector('.river-go').textContent, '开始番茄');

  chips[2].click();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(plugin.settings.pomoPick, 40);
  assert.deepEqual(plugin._picks, [40]);
  assert.equal(box.querySelector('.river-cur .river-timer').textContent, '40:00');
  assert.equal(box.querySelectorAll('.river-preset-chip')[2].classList.contains('is-on'), true);

  input.value = '写报告';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(plugin._pomoStarts, [['写报告', 40, '', null]]);

  // 切回正计时，恢复预览和从更早开始
  radios[0].checked = true;
  radios[0].dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(plugin.settings.timerMode, 'timer');
  assert.match(box.querySelector('.river-cur').textContent, /正计时/);
  assert.match(box.querySelector('.river-cur').textContent, /打字开始/);
  assert.equal(box.querySelector('.river-timer-presets').style.display, 'none');
  assert.notEqual(box.querySelector('.river-backdate').style.display, 'none');
  assert.equal(box.querySelector('.river-go').textContent, '开始');
});

test('多实例模式条各有唯一 radio name/id，且遵守减弱动效设置', async () => {
  const plugin = makeUiPlugin();
  const box1 = document.createElement('div');
  const box2 = document.createElement('div');
  await I.renderRiverUI(box1, plugin, { status: { entries: [], run: null, paused: null, now: Date.now(), gap: null }, tab: 'timer' });
  await I.renderRiverUI(box2, plugin, { status: { entries: [], run: null, paused: null, now: Date.now(), gap: null }, tab: 'timer' });
  const a = [...box1.querySelectorAll('input.river-mode-radio')];
  const b = [...box2.querySelectorAll('input.river-mode-radio')];
  assert.notEqual(a[0].name, b[0].name);
  const ids = new Set([...a, ...b].map(r => r.id));
  assert.equal(ids.size, 4);

  const fs = require('fs');
  const path = require('path');
  const css = fs.readFileSync(path.join(__dirname, '../src/styles/river.css'), 'utf8');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /cubic-bezier\(0\.34,\s*0\.96,\s*0\.6,\s*0\.99\)/);
});
