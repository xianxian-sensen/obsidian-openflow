'use strict';
/*
 * src/views/report/shared.js — 报表各页签共用的状态与小组件。
 *
 * 范围（周/月/季/半年/年/全部）是「报表级」单一状态：demo 里在任务页选「周」，
 * 切到项目/总览/时间页仍然是「周」（见 design/GAPS-report.md GL-02）。
 * 因此统一写进 ctx.state.reportRange（= 天数，0 表示全部）。
 */
const { h } = require('../../ui/dom');

const RANGES = [['周', 7], ['月', 30], ['季', 90], ['半年', 180], ['年', 365], ['全部', 0]];

function getRange(ctx) {
  const raw = ctx && ctx.state ? ctx.state.reportRange : undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 30;
}

function setRange(ctx, days) {
  if (!ctx.state) ctx.state = {};
  ctx.state.reportRange = Number(days);
  if (ctx.rerender) return ctx.rerender();
  return undefined;
}

/** 统一的「周 月 季 半年 年 全部」范围条（按钮类名与 demo 一致）。 */
function rangeSwitch(ctx, opts = {}) {
  const active = getRange(ctx);
  return h('div', { class: ('flow-report-range-switch ' + (opts.className || '')).trim(), role: 'group', 'aria-label': opts.label || '时间范围' },
    RANGES.map(([label, days]) => h('button', {
      class: ['flow-report-range-button', days === active ? 'is-active' : ''],
      type: 'button', 'aria-pressed': days === active ? 'true' : 'false', text: label,
      onClick: () => setRange(ctx, days),
    })));
}

const RANGE_LABEL = { 7: '近 7 天', 30: '近 30 天', 90: '近 90 天', 180: '近 180 天', 365: '近 365 天', 0: '全部记录' };
const rangeLabel = days => RANGE_LABEL[days] || `近 ${days} 天`;
const rangeDaysText = days => (days === 0 ? '全部' : `${days} 天`);

/** 范围起点（含当天）；0 = 全部时返回最早的记录时间或一年前。 */
function rangeStart(days, now = new Date()) {
  if (!days) return new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - (days - 1));
  return d;
}

function inRange(date, days, now = new Date()) {
  if (!days) return true;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  const start = rangeStart(days, now);
  return d >= start;
}

/** 桶宽（天）：周=1、月≈3、季≈7、半年≈13、年≈24、全部≈30。 */
function bucketSize(days, buckets = 10) {
  if (!days) return 30;
  return Math.max(1, Math.round(days / buckets));
}

module.exports = { RANGES, getRange, setRange, rangeSwitch, rangeLabel, rangeDaysText, rangeStart, inRange, bucketSize };
