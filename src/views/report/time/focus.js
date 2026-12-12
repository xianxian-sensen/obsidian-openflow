'use strict';
/* 时间 · 番茄时钟：完成番茄 / 专注时长 / 活跃天数 / 完成率 / 时段分布 / 专注去向 / 完成情况。 */
const { h, fmtNum, shortMD } = require('../../../ui/dom');
const u = require('./helpers');

function recordName(ctx, path) {
  if (!path) return '未关联文档';
  if (path.startsWith('task:')) return path.slice(5);
  const rec = (ctx.records || []).find(r => r.path === path);
  return rec ? rec.name : String(path).split('/').pop().replace(/\.md$/, '');
}

function summaryCells(items) {
  return h('div', { class: 'flow-dash-summary has-divider' },
    items.map(([label, value, unit]) => h('div', { class: 'flow-dash-summary-cell' },
      h('div', { class: 'flow-dash-muted', text: label }),
      h('div', { class: 'flow-dash-summary-value' },
        h('span', { text: String(value) }), unit ? h('span', { class: 'flow-unit', text: unit }) : null))));
}

function render(ctx) {
  const allSessions = u.focusSessions(ctx, null);
  const win = u.rangeWindow(ctx, allSessions, s => s.start);
  const sessions = allSessions.filter(s => u.inWindow(s.date, win));
  const completed = sessions.filter(s => s.status === 'completed');
  const started = sessions.length;
  const terminated = started - completed.length;
  const minutes = Math.round(sessions.reduce((sum, s) => sum + (Number(s.seconds) || 0), 0) / 60);
  const activeDays = new Set(sessions.map(s => u.dayKeyOf(s.date))).size;
  const rate = u.pct(completed.length, started);
  const days = win.days || win.span;

  // 迷你曲线的时间窗：从本段第一条会话到今天，最长 30 天
  let curveStart = win.end;
  if (sessions.length) {
    const earliest = sessions.reduce((min, s) => (s.date < min ? s.date : min), sessions[0].date);
    curveStart = u.startOfDay(earliest) > win.start ? u.startOfDay(earliest) : win.start;
  }
  if (u.diffDays(win.end, curveStart) + 1 > 30) curveStart = u.addDays(win.end, -29);
  const n = u.diffDays(win.end, curveStart) + 1;
  const dates = [], perDayCount = [], perDayMinutes = [];
  for (let i = 0; i < n; i++) {
    const day = u.addDays(curveStart, i);
    dates.push(day);
    perDayCount.push(completed.filter(s => u.dayKeyOf(s.date) === u.dayKeyOf(day)).length);
    perDayMinutes.push(Math.round(sessions.filter(s => u.dayKeyOf(s.date) === u.dayKeyOf(day)).reduce((sum, s) => sum + (Number(s.seconds) || 0), 0) / 60));
  }
  const starts = shortMD(dates[0]), ends = shortMD(dates[dates.length - 1]);

  const cards = h('div', { class: 'flow-dash-metrics' },
    u.metricCard(ctx, {
      label: '完成番茄', icon: u.ICONS.timer,
      desc: '所选范围内状态为「完成」的专注会话数量；日均按范围天数计算。',
      value: completed.length, unit: ' 个',
      foot: [h('span', { text: `日均 ${(completed.length / days).toFixed(1)} 个` })],
      tail: u.curveMini(perDayCount, { dates, onLabel: '有完成的番茄', offLabel: '没有完成', start: starts, end: ends }),
    }),
    u.metricCard(ctx, {
      label: '专注时长', icon: u.ICONS.hourglass,
      desc: '所选范围内所有专注会话（含中途终止）的实际专注分钟总数。',
      value: (minutes / 60).toFixed(1), unit: ' 小时',
      foot: [h('span', { text: `日均 ${(minutes / days).toFixed(1)} 分钟` })],
      tail: u.curveMini(perDayMinutes, { dates, onLabel: '有专注', offLabel: '没有专注', start: starts, end: ends }),
    }),
    u.metricCard(ctx, {
      label: '活跃天数', icon: u.ICONS.calendar,
      desc: '所选范围内有开始专注记录的天数，以及比例。',
      value: activeDays, unit: ' 天',
      foot: [h('span', { text: `活跃占比 ${u.pct(activeDays, days)}%` })],
      tail: u.ratioBlock(activeDays / days, `有专注 ${activeDays} 天`, `没专注 ${days - activeDays} 天`),
    }),
    u.metricCard(ctx, {
      label: '完成率', icon: u.ICONS.target,
      desc: '完成会话 ÷ 开始会话；中途终止的会话计入开始但不计入完成。',
      value: rate, unit: '%',
      foot: [h('span', { text: `共开始 ${started} 个` })],
      tail: u.ratioBlock(rate / 100, `完成 ${completed.length}`, `中途停下 ${terminated}`),
    }));

  const plan = u.bucketPlan(win, 10);
  const series = u.bucketSeries(win, plan.size, sessions, s => s.start, () => 1);
  const perLabel = series.size === 1 ? '每格 1 天' : `每格约 ${series.size} 天`;
  const trend = u.sectionCard(ctx, {
    title: '专注趋势', subtitle: `${perLabel} · ${shortMD(win.start)} – ${shortMD(win.end)}`,
    icon: u.ICONS.bars, desc: '按所选范围自动分桶统计专注会话数量。',
    className: 'flow-focus-dash-trend',
    body: u.trendBars(series, { unit: '个', title: '专注趋势' }),
  });

  const hours = new Array(24).fill(0);
  for (const s of sessions) hours[s.date.getHours()]++;
  const topHour = hours.reduce((best, v, i) => (v > hours[best] ? i : best), 0);
  const hourSegments = [0, 12, 18].map((start, i) => {
    const end = i === 2 ? 24 : [12, 18, 24][i];
    return hours.slice(start, end).reduce((a, b) => a + b, 0);
  });
  const hoursCard = u.sectionCard(ctx, {
    title: '时段分布', subtitle: `最常在 ${String(topHour).padStart(2, '0')} 时开始`,
    icon: u.ICONS.clock, desc: '按专注会话的开始小时统计；环上越高的柱子代表该小时开始得越多。',
    className: 'flow-focus-dash-hours',
    body: [
      h('div', { class: 'flow-dash-center' }, u.hourDial(hours, '个')),
      summaryCells([['0–12 时', hourSegments[0], '个'], ['12–18 时', hourSegments[1], '个'], ['18–24 时', hourSegments[2], '个']]),
    ],
  });

  const byDest = new Map();
  for (const s of sessions) {
    const key = s.path || (s.task ? 'task:'+s.task : '');
    const item = byDest.get(key) || { path: key, count: 0, seconds: 0 };
    item.count++;
    item.seconds += Number(s.seconds) || 0;
    byDest.set(key, item);
  }
  const dests = [...byDest.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 10);
  const destinations = u.sectionCard(ctx, {
    title: '专注去向', subtitle: '按实际专注时长 · 前 10 项',
    icon: u.ICONS.pen, desc: '按会话关联的文档聚合实际专注时长，展示前 10 项。',
    className: 'flow-focus-dash-destinations',
    body: u.rankRows(dests.map(d => ({
      name: recordName(ctx, d.path), value: d.seconds,
      valueHtml: [h('span', { class: 'flow-dash-rank-strong', text: u.fmtDuration(d.seconds) })],
    }))),
  });

  const outcome = u.sectionCard(ctx, {
    title: '完成情况', subtitle: '完成 ÷ 开始',
    icon: u.ICONS.target, desc: '完成会话占所有开始会话的比例；中途终止计入开始。',
    className: 'flow-focus-dash-outcome',
    body: [
      h('div', { class: 'flow-dash-center' }, u.gauge(rate / 100, rate, '%', '完成率')),
      summaryCells([['开始', started, '个'], ['完成', completed.length, '个'], ['中途终止', terminated, '个']]),
    ],
  });

  return h('div', { class: 'flow-time-dash flow-focus-dash flow-dash-page' },
    cards,
    h('div', { class: 'flow-dash-row' }, trend, hoursCard),
    h('div', { class: 'flow-dash-row' }, destinations, outcome));
}

module.exports = { render };
