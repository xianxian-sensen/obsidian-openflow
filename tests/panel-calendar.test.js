'use strict';
/*
 * tests/panel-calendar.test.js — 速记页日历卡片的一致性回归。
 *
 * 线上 bug：速记卡标题写「2026 年 11 月」，标签却写「12月 / 第 51 周」，
 * 网格只停在一行（10 月 26 日那周）。三个原因：
 *   1. 翻月时网格用 displayMonth（该月 1 号那周），标签还在用 selected（今天所在月）；
 *   2. 周次用「年内第几天 ÷ 7」的近似公式，12 月会多算一周；
 *   3. 网格的周次另有第三份实现，三处各写各的。
 * 现在统一走 dom.isoWeek + 同一个锚点日期，本文件把这三条钉住。
 */

require('./register.js');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { isoWeek } = require('../src/ui/dom');
const { render } = require('../src/views/panel');

function draw(now, state = {}, current = null) {
  const root = document.createElement('div');
  const ctx = {
    now: new Date(now),
    // 日历回归用例默认展开日历；「默认折叠」由专门的用例覆盖
    state: Object.assign({ tab: 'capture', captureCalendarCollapsed: false }, state),
    app: { captures: [] },
    settings: { dailyFolder: '日记' },
    records: [], current,
    mobile: true,
    actions: {},
  };
  render(root, ctx, { tab: 'capture' });
  const text = sel => [...root.querySelectorAll(sel)].map(el => el.textContent.trim());
  return {
    selected: [...root.querySelectorAll('.flow-quick-capture-calendar-day.is-selected')].map(n=>n.getAttribute('aria-label')),
    heading: text('.flow-quick-capture-calendar-heading'),
    chips: text('.flow-quick-capture-calendar-entry-label'),
    days: [...root.querySelectorAll('.flow-quick-capture-calendar-day:not(.is-off-window)')].map(el => Number(el.textContent.trim())),
    weeks: text('.flow-quick-capture-calendar-week-number:not(.is-off-window)'),
  };
}

test('速记日历跟随当前日记而不是今天，跨月也选中正确日期',()=>{for(const path of ['日记/2026/12/2026-12-08.md','日记/2026/11/20261109 - 日记.md']){const v=draw('2026-12-13T12:00:00',{}, {path,diary:true});assert.deepEqual(v.selected,[path.includes('1208')||path.includes('12-08')?'打开 2026-12-08 日笔记':'打开 2026-11-09 日笔记']);}});
test('isoWeek：跨年按 ISO-8601 算，不再用「年内天数 ÷ 7」的近似', () => {
  const w = s => isoWeek(new Date(s + 'T12:00:00'));
  assert.equal(w('2026-01-01'), 1);   // 周四，属于 2026 第 1 周
  assert.equal(w('2026-11-12'), 46);
  assert.equal(w('2026-12-12'), 50);  // 近似公式会算成 51
  assert.equal(w('2026-12-28'), 53);
  assert.equal(w('2027-01-01'), 53);  // 属于 2026 年第 53 周
  assert.equal(w('2027-01-04'), 1);
});

test('速记卡：整月铺开，42 个格子都在，不再只剩两行', () => {
  const v = draw('2026-12-12T13:55:00');
  assert.deepEqual(v.heading, ['12月12日']);
  assert.deepEqual(v.chips, ['2026', 'Q4', '12月', '第 50 周']);
  // 12 月网格：11-30 ～ 1-10，6 行 × 7 天
  assert.equal(v.days.length, 42);
  assert.equal(v.days[0], 30);
  assert.equal(v.days[41], 10);
  assert.equal(v.days.filter(d => d === 12).length, 1);
  assert.deepEqual(v.weeks, ['49', '50', '51', '52', '53', '1']);
});

test('速记卡：翻到上个月，标签和网格都跟着那个月，不再三方错位', () => {
  const v = draw('2026-12-12T13:55:00', { captureMonthOffset: -1 });
  assert.deepEqual(v.heading, ['2026 年 11 月']);
  // 以前这里会冒出「12月 / 第 51 周」
  assert.deepEqual(v.chips, ['2026', 'Q4', '11月', '第 46 周']);
  // 以前网格停在 10 月 26 日那一周；现在 11 月整月：10-26 ～ 12-06
  assert.equal(v.days.length, 42);
  assert.equal(v.days[0], 26);
  assert.equal(v.days[41], 6);
  assert.deepEqual(v.weeks, ['44', '45', '46', '47', '48', '49']);
});

test('速记卡：月末翻月不会溢出到下个月（3 月 31 日翻到 2 月锚 28 号）', () => {
  const v = draw('2026-03-31T09:00:00', { captureMonthOffset: -1 });
  assert.deepEqual(v.heading, ['2026 年 2 月']);
  assert.deepEqual(v.chips, ['2026', 'Q1', '2月', '第 9 周']);
  assert.equal(v.days.length, 42);
  // 2026 年 2 月只有 28 天，锚点收敛到 28 号而不是溢出到 3 月 3 日
  assert.ok(v.days.includes(28));
  assert.equal(v.weeks.length, 6);
});

test('速记页：日历默认折叠，输入框排在日历上方', () => {
  const root = document.createElement('div');
  const ctx = {
    now: new Date('2026-12-31T12:00:00'),
    state: { tab: 'capture' }, // 不显式设置 captureCalendarCollapsed
    app: { captures: [] },
    settings: { dailyFolder: '日记' },
    records: [], current: null,
    mobile: true,
    actions: {},
  };
  render(root, ctx, { tab: 'capture' });
  // 默认折叠：不渲染月网格，但日历头还在（可再展开）
  assert.equal(root.querySelector('.flow-quick-capture-calendar-grid'), null);
  assert.ok(root.querySelector('.flow-quick-capture-calendar.is-collapsed'));
  const composer = root.querySelector('.flow-quick-capture-composer');
  const calendar = root.querySelector('.flow-quick-capture-calendar');
  assert.ok(composer && calendar);
  // 输入框在日历之前（上方）
  assert.ok(composer.compareDocumentPosition(calendar) & Node.DOCUMENT_POSITION_FOLLOWING);
});
