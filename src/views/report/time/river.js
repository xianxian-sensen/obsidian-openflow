'use strict';
/*
 * 时间 · 河流（取代原「番茄时钟」子视图）
 *
 * 数据来自 `记录/河流` 下的每日文件，以及河流自带的番茄记录。
 * 报表页同步返回容器，真实读取日记是异步的，所以先挂占位再填充。
 */
const { h, dayKey, shortMD } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');

const MAX_DAYS = 2000;

function statCells(items) {
  return h('div', { class: 'flow-dash-summary has-divider' },
    items.map(([label, value, unit]) => h('div', { class: 'flow-dash-summary-cell' },
      h('div', { class: 'flow-dash-muted', text: label }),
      h('div', { class: 'flow-dash-summary-value' },
        h('span', { text: String(value) }), unit ? h('span', { class: 'flow-unit', text: unit }) : null))));
}

function minsToText(min) {
  const n = Math.round(Number(min) || 0);
  if (n < 60) return n + ' 分钟';
  const hours = Math.floor(n / 60);
  const rest = n % 60;
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
}

function render(ctx) {
  track('view:report:time:river');
  const box = h('div', { class: 'flow-time-dash flow-river-dash flow-dash-page' });
  const river = ctx.plugin && ctx.plugin.river;
  if (!river) {
    box.appendChild(h('div', { class: 'flow-note', text: '河流模块未加载' }));
    return box;
  }
  if (river.unmountGroup) river.unmountGroup('report');
  box.appendChild(h('div', { class: 'flow-note', text: '正在读取河流记录…' }));
  window.setTimeout(() => { fill(box, ctx, river).catch(err => {
    box.textContent = '';
    box.appendChild(h('div', { class: 'flow-note', text: '河流读取失败：' + (err && err.message || err) }));
  }); }, 0);
  return box;
}

async function fill(box, ctx, river) {
  const win = u.rangeWindow(ctx, []);
  if (win.all) {
    // 「全部」按库里真实最早的日记算，而不是机械地往回 364 天；
    // 日记太多时只读最近的 MAX_DAYS 天，避免一次翻整库。
    let earliest = null;
    try {
      const keys = river.diaryDayKeys ? river.diaryDayKeys() : [];
      if (keys.length) earliest = new Date(keys[0] + 'T00:00:00');
    } catch (_) { earliest = null; }
    if (earliest && earliest < win.start) win.start = earliest;
    if (win.span > MAX_DAYS) {
      win.start = u.addDays(win.end, -(MAX_DAYS - 1));
      win.span = MAX_DAYS;
    }
  }
  // 「全部」时只读库里真实存在的日记日，避免按天穷举几百次空查询
  let days = null;
  if (win.all && river.diaryDayKeys) {
    try {
      const startKey = dayKey(win.start), endKey = dayKey(win.end);
      days = river.diaryDayKeys().filter(k => k >= startKey && k <= endKey);
    } catch (_) { days = null; }
  }
  if (!days || !days.length) {
    days = [];
    for (let i = 0; i < win.span; i++) days.push(dayKey(u.addDays(win.start, i)));
  }

  const segs = [], points = [];
  for (const day of days) {
    let data = { entries: [] };
    try { data = await river.readDay(day); } catch (_) { data = { entries: [] }; }
    const base = new Date(day + 'T00:00:00').getTime();
    for (const e of data.entries || []) {
      if (e?.kind === 'point') { points.push({ ...e, day }); continue; }
      if (!e || e.kind !== 'time') continue;
      const start = new Date(base + e.startMin * 60000);
      const end = new Date(base + e.endMin * 60000);
      const min = e.durMin != null ? e.durMin : Math.max(0, e.endMin - e.startMin);
      segs.push({ day, start, end, min, category: e.category || '', text: String(e.text || '').trim() || '未命名' });
    }
  }

  const totalMin = segs.reduce((a, s) => a + s.min, 0);
  const longest = segs.reduce((a, s) => Math.max(a, s.min), 0);
  const activeDays = new Set([...segs, ...points].map(s => s.day)).size;
  const pomoLog = (river.settings.pomoLog || []).filter(p => p && p.date >= days[0] && p.date <= days[days.length - 1]);
  const pomoCount = pomoLog.length;
  const pomoMin = pomoLog.reduce((a, p) => a + (Number(p.min) || 0), 0);

  const series = u.bucketSeries(win, u.bucketPlan(win, 10).size, segs, s => s.start, s => s.min);
  const perLabel = series.size === 1 ? '每格 1 天' : `每格约 ${series.size} 天`;

  const byName = new Map();
  for (const s of segs) {
    const key = s.text;
    const item = byName.get(key) || { name: key, min: 0, count: 0 };
    item.min += s.min; item.count += 1;
    byName.set(key, item);
  }
  const top = [...byName.values()].sort((a, b) => b.min - a.min).slice(0, 10);

  const hours = new Array(24).fill(0);
  for (const s of segs) hours[s.start.getHours()] += s.min;
  const topHour = hours.reduce((best, v, i) => (v > hours[best] ? i : best), 0);

  const cards = h('div', { class: 'flow-dash-metrics' },
    u.metricCard(ctx, {
      label: '河流时长', icon: u.ICONS.hourglass,
      desc: '所选范围内河流记录文件里的所有时间块实际时长合计（行尾写了时长就以时长为准）。',
      value: (totalMin / 60).toFixed(1), unit: ' 小时',
      foot: [h('span', { text: `${minsToText(totalMin)} · 日均 ${Math.round(totalMin / win.span)} 分钟` })],
    }),
    u.metricCard(ctx, {
      label: '记录段数', icon: u.ICONS.timer,
      desc: '所选范围内的 @起-止 时间块数量，含手写和插件补记。',
      value: segs.length, unit: ' 段',
      foot: [h('span', { text: `日均 ${(segs.length / win.span).toFixed(1)} 段 · 另有 ${points.length} 个时间点（不计时长）` })],
    }),
    u.metricCard(ctx, {
      label: '活跃天数', icon: u.ICONS.calendar,
      desc: '所选范围内日记河流段至少记了一段的天数。',
      value: activeDays, unit: ' 天',
      foot: [h('span', { text: `占范围 ${u.pct(activeDays, win.span)}%` })],
      tail: u.ratioBlock(activeDays / win.span, `有记录 ${activeDays} 天`, `空着 ${win.span - activeDays} 天`),
    }),
    u.metricCard(ctx, {
      label: '最长一段', icon: u.ICONS.clock,
      desc: '所选范围内单段时间块的最大时长。',
      value: minsToText(longest),
      foot: [h('span', { text: `平均每段 ${segs.length ? Math.round(totalMin / segs.length) : 0} 分钟` })],
    }));

  const trend = u.sectionCard(ctx, {
    title: '时间去向', subtitle: `${perLabel} · ${shortMD(win.start)} – ${shortMD(win.end)}`,
    icon: u.ICONS.bars, desc: '按所选范围自动分桶，统计每格内河流记录的总分钟数。',
    body: u.trendBars(series, { unit: '分钟', title: '河流时长' }),
  });

  const rank = u.sectionCard(ctx, {
    title: '活动分布', subtitle: '按实际时长 · 前 10 项',
    icon: u.ICONS.pen, desc: '把时间块按活动名聚合，时间点单独计数，不虚构时长。',
    body: u.rankRows(top.map(t => ({
      name: t.name, value: t.min,
      valueHtml: [h('span', { class: 'flow-dash-rank-strong', text: minsToText(t.min) })],
    }))),
  });

  const hoursCard = u.sectionCard(ctx, {
    title: '时段分布', subtitle: `最常在 ${String(topHour).padStart(2, '0')} 时开始`,
    icon: u.ICONS.clock, desc: '按每个时间块的开始小时累计分钟数。',
    body: [
      h('div', { class: 'flow-dash-center' }, u.hourDial(hours, '分钟')),
      statCells([['0–12 时', minsToText(hours.slice(0, 12).reduce((a, b) => a + b, 0))], ['12–18 时', minsToText(hours.slice(12, 18).reduce((a, b) => a + b, 0))], ['18–24 时', minsToText(hours.slice(18).reduce((a, b) => a + b, 0))]]),
    ],
  });

  const pomo = u.sectionCard(ctx, {
    title: '番茄钟', subtitle: `河流自带的番茄 · ${shortMD(win.start)} – ${shortMD(win.end)}`,
    icon: u.ICONS.target, desc: '河流面板「专注」页完成的番茄记录（pomoLog），不是旧版插件运行期统计。',
    body: [
      h('div', { class: 'flow-dash-center' }, u.gauge(pomoCount ? Math.min(1, pomoCount / Math.max(1, win.span)) : 0, pomoCount, '个', '完成番茄')),
      statCells([['完成番茄', pomoCount, '个'], ['专注时长', minsToText(pomoMin)], ['日均', (pomoCount / win.span).toFixed(1), '个']]),
    ],
  });

  box.textContent = '';
  box.appendChild(cards);
  box.appendChild(h('div', { class: 'flow-dash-row' }, trend, rank));
  box.appendChild(h('div', { class: 'flow-dash-row' }, hoursCard, pomo));
  const categories = new Map();
  for (const item of [...segs, ...points]) {
    const name = item.category || '未分类';
    const row = categories.get(name) || { name, min: 0, points: 0 };
    row.min += item.min || 0;
    if (item.kind === 'point') row.points++;
    categories.set(name, row);
  }
  box.appendChild(u.sectionCard(ctx, {
    title: '事件分类', subtitle: '时长与时间点分别统计', icon: u.ICONS.pen,
    desc: '时间点只累计次数，不计入时长。',
    body: u.rankRows([...categories.values()].sort((a,b) => b.min - a.min || b.points - a.points).map(row => ({
      name: row.name, value: row.min,
      valueHtml: [h('span', { text: `${minsToText(row.min)} · ${row.points} 个时间点` })],
    }))),
  }));
}

module.exports = { render };
