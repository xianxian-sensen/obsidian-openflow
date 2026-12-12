'use strict';
/*
 * src/views/report/shared.js — 报表各页签共用的状态与小组件。
 *
 * 范围（周/月/季/半年/年/全部/自定义）是「报表级」单一状态：demo 里在任务页选「周」，
 * 切到项目/总览/时间页仍然是「周」（见 design/GAPS-report.md GL-02）。
 * 统一写进 ctx.state：
 *   reportRange      30           预设天数（0 = 全部）
 *   reportRange      'custom'     自定义范围
 *   reportRangeStart 'YYYY-MM-DD' 自定义开始（含）
 *   reportRangeEnd   'YYYY-MM-DD' 自定义结束（含）
 */
const { h, shortMD } = require('../../ui/dom');

const DAY = 86400000;
const RANGES = [['周', 7], ['月', 30], ['季', 90], ['半年', 180], ['年', 365], ['全部', 0]];
const CUSTOM = 'custom';

const pad2 = n => String(n).padStart(2, '0');
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const keyOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseKey = key => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
  if (!m) return null;
  const x = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  x.setHours(0, 0, 0, 0);
  return Number.isNaN(x.getTime()) || x.getFullYear() !== Number(m[1]) || x.getMonth() !== Number(m[2])-1 || x.getDate() !== Number(m[3]) ? null : x;
};
const todayKey = (now = new Date()) => keyOf(startOfDay(now));

const RANGE_LABEL = { 7: '近 7 天', 30: '近 30 天', 90: '近 90 天', 180: '近 180 天', 365: '近 365 天', 0: '全部记录' };
const rangeLabel = days => RANGE_LABEL[days] || `近 ${days} 天`;
const rangeDaysText = days => (days === 0 ? '全部' : `${days} 天`);

/** 日期区间文案：同年 `1/5 – 2/10`，跨年带上年份（与 demo 一致）。 */
function rangeDates(start, end) {
  const s = startOfDay(start);
  const e = startOfDay(end);
  const sameYear = s.getFullYear() === e.getFullYear();
  const one = d => (sameYear ? shortMD(d) : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`);
  return `${one(s)} – ${one(e)}`;
}

/**
 * 当前范围的完整描述：
 *   { kind:'preset'|'custom'|'all', days, start, end, startKey, endKey, label }
 * custom 的 days 是含首尾的实际天数；all 时 start 为 null（由调用方取最早记录）。
 */
function getRangeSpec(ctx) {
  const now = ctx && ctx.now instanceof Date ? ctx.now : new Date();
  const today = startOfDay(now);
  const state = (ctx && ctx.state) || {};
  const raw = state.reportRange;
  if (raw === CUSTOM) {
    const sk = parseKey(state.reportRangeStart);
    const ek = parseKey(state.reportRangeEnd);
    if (sk && ek) {
      let start = sk <= ek ? sk : ek;
      let end = sk <= ek ? ek : sk;
      if (end > today) end = today;
      if (start > end) start = end;
      const days = Math.max(1, Math.round((end - start) / DAY) + 1);
      const label = rangeDates(start, end);
      return { kind: CUSTOM, days, start, end, startKey: keyOf(start), endKey: keyOf(end), label };
    }
    // 状态坏了（缺日期）→ 退回「近 30 天」，别让页面白掉
  }
  const n = Number(raw);
  const days = Number.isFinite(n) && n >= 0 ? n : 30;
  const end = today;
  if (days === 0) return { kind: 'all', days: 0, start: null, end, startKey: null, endKey: keyOf(end), label: '全部记录' };
  const start = addDays(end, -(days - 1));
  return { kind: 'preset', days, start, end, startKey: keyOf(start), endKey: keyOf(end), label: rangeLabel(days) };
}

/** 兼容旧代码：只要天数。custom 会返回实际天数。 */
function getRange(ctx) {
  return getRangeSpec(ctx).days;
}

function rerender(ctx) {
  if (ctx && ctx.rerender) return ctx.rerender();
  return undefined;
}

function setRange(ctx, days) {
  if (!ctx.state) ctx.state = {};
  ctx.state.reportRange = Number(days);
  delete ctx.state.reportRangeStart;
  delete ctx.state.reportRangeEnd;
  return rerender(ctx);
}

/** 写入自定义范围（含首尾），并重绘。日期会被夹在 [1970-01-01, 今天] 内。 */
function setCustomRange(ctx, startKey, endKey) {
  if (!ctx.state) ctx.state = {};
  const today = todayKey(ctx && ctx.now instanceof Date ? ctx.now : new Date());
  let sk = parseKey(startKey) ? String(startKey) : null;
  let ek = parseKey(endKey) ? String(endKey) : null;
  if (!sk || !ek) return false;
  if (sk > ek) { const t = sk; sk = ek; ek = t; }
  if (ek > today) ek = today;
  if (sk > ek) sk = ek;
  ctx.state.reportRange = CUSTOM;
  ctx.state.reportRangeStart = sk;
  ctx.state.reportRangeEnd = ek;
  rerender(ctx);
  return true;
}

/** 打开「自定义时间范围」弹窗（真机由 views.js 实现；预览/测试可回退成直接设值）。 */
function openCustomRange(ctx) {
  const act = (ctx && ctx.actions) || {};
  if (typeof act.openCustomRange === 'function') return act.openCustomRange();
  const spec = getRangeSpec(ctx);
  const start = spec.kind === 'custom' ? spec.startKey : spec.startKey || keyOf(addDays(new Date(), -29));
  const end = spec.kind === 'custom' ? spec.endKey : todayKey();
  return setCustomRange(ctx, start, end);
}

/** 「自定义」按钮（手机端由 shell.css 按 data-range-kind 隐藏）。 */
function customRangeButton(ctx) {
  const spec = getRangeSpec(ctx);
  const active = spec.kind === CUSTOM;
  const title = active ? `自定义：${spec.label}` : '自定义开始和结束日期';
  return h('button', {
    class: ['flow-report-range-button', active ? 'is-active' : ''],
    type: 'button', 'aria-label': '自定义开始和结束日期', 'aria-pressed': active ? 'true' : 'false',
    'data-flow-report-range': 'custom', 'data-range-kind': 'custom', title,
    text: '自定义', onClick: () => openCustomRange(ctx),
  });
}

/** 统一的「周 月 季 半年 年 全部 自定义」范围条（按钮类名与 demo 一致）。 */
function rangeSwitch(ctx, opts = {}) {
  const spec = getRangeSpec(ctx);
  const buttons = RANGES.map(([label, days]) => {
    const active = spec.kind !== CUSTOM && days === spec.days;
    const start = days ? addDays(spec.end, -(days - 1)) : null;
    const aria = days === 0 ? '全部记录' : `${label}，${rangeLabel(days)}：${rangeDates(start, spec.end)}`;
    return h('button', {
      class: ['flow-report-range-button', active ? 'is-active' : ''],
      type: 'button', 'aria-pressed': active ? 'true' : 'false',
      'aria-label': aria, 'data-flow-report-range': String(days), title: aria,
      text: label, onClick: () => setRange(ctx, days),
    });
  });
  buttons.push(customRangeButton(ctx));
  return h('div', { class: ('flow-report-range-switch ' + (opts.className || '')).trim(), role: 'group', 'aria-label': opts.label || '时间范围' }, buttons);
}

/** 范围起点（含当天）；0 = 全部时返回一年前。预设口径，自定范围请直接用 spec.start。 */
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

module.exports = {
  RANGES, CUSTOM, getRange, getRangeSpec, setRange, setCustomRange, openCustomRange,
  rangeSwitch, customRangeButton, rangeLabel, rangeDaysText, rangeDates,
  rangeStart, inRange, bucketSize, keyOf, parseKey, startOfDay, addDays, todayKey,
};
