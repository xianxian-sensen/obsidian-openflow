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

function draw(now, state = {}) {
  const root = document.createElement('div');
  const ctx = {
    now: new Date(now),
    state: Object.assign({ tab: 'capture' }, state),
    app: { captures: [] },
    settings: { dailyFolder: '日记' },
    records: [],
    mobile: true,
    actions: {},
  };
  render(root, ctx, { tab: 'capture' });
  const text = sel => [...root.querySelectorAll(sel)].map(el => el.textContent.trim());
  return {
    heading: text('.flow-quick-capture-calendar-heading'),
    chips: text('.flow-quick-capture-calendar-entry-label'),
    days: [...root.querySelectorAll('.flow-quick-capture-calendar-day:not(.is-off-window)')].map(el => Number(el.textContent.trim())),
    weeks: text('.flow-quick-capture-calendar-week-number:not(.is-off-window)'),
  };
}

test('isoWeek：跨年按 ISO-8601 算，不再用「年内天数 ÷ 7」的近似', () => {
  const w = s => isoWeek(new Date(s + 'T12:00:00'));
  assert.equal(w('2026-01-01'), 1);   // 周四，属于 2026 第 1 周
  assert.equal(w('2026-11-12'), 46);
  assert.equal(w('2026-12-12'), 50);  // 近似公式会算成 51
  assert.equal(w('2026-12-28'), 53);
  assert.equal(w('2027-01-01'), 53);  // 属于 2026 年第 53 周
  assert.equal(w('2027-01-04'), 1);
});

test('速记卡：今天的视图里标题、年/季/月/周标签、网格用同一天', () => {
  const v = draw('2026-12-12T13:55:00');
  assert.deepEqual(v.heading, ['12月12日']);
  assert.deepEqual(v.chips, ['2026', 'Q4', '12月', '第 50 周']);
  // 手机紧凑模式只留选中周 + 上一周：11-30 ～ 12-13
  assert.equal(v.days[0], 30);
  assert.equal(v.days[v.days.length - 1], 13);
  assert.deepEqual(v.weeks, ['49', '50']);
});

test('速记卡：翻到上个月，标签和网格都跟着那个月，不再三方错位', () => {
  const v = draw('2026-12-12T13:55:00', { captureMonthOffset: -1 });
  assert.deepEqual(v.heading, ['2026 年 11 月']);
  // 以前这里会冒出「12月 / 第 51 周」
  assert.deepEqual(v.chips, ['2026', 'Q4', '11月', '第 46 周']);
  // 以前网格停在 10 月 26 日那周（26,27,28,29,30,31,1）
  assert.deepEqual(v.days, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.deepEqual(v.weeks, ['45', '46']);
});

test('速记卡：月末翻月不会溢出到下个月（31 号 → 2 月收敛到 28 号）', () => {
  const v = draw('2026-03-31T09:00:00', { captureMonthOffset: -1 });
  assert.deepEqual(v.heading, ['2026 年 2 月']);
  assert.deepEqual(v.chips, ['2026', 'Q1', '2月', '第 9 周']);
  // 锚点 2-28 → 窗口 2/16 ～ 3/1
  assert.deepEqual(v.days, [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 1]);
});
