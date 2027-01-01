'use strict';
/*
 * 报表 · 总览（1:1 复刻 demo 的 .flow-overview-dash）
 * 结构参照 design/dom/report-overview.html，样式来自 src/styles/imported.css。
 */
const { h, svg, fmtNum, countUp, dateCN, shortMD, shortDateCN } = require('../../ui/dom');
const { track } = require('../../usage-log');
const shared = require('./shared');
const vm = require('../../ui/vm');

const DAY = 86400000;

// ---------------------------------------------------------------------------
// small building blocks
// ---------------------------------------------------------------------------
const HELP_ICON = '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const ICON = {
  notes: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"></path><path d="M8 11h8"></path><path d="M8 7h6"></path></svg>',
  tasks: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="8" y="2" width="8" height="4" rx="1"></rect><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"></path><path d="m8.5 13 2.5 2.5L16 10"></path></svg>',
  projects: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M6 17h12l3-8H9.5L8 12H3V6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v1"></path><path d="M3 12v5a2 2 0 0 0 2 2h13"></path></svg>',
  clippings: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>',
  areas: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="5" cy="6" r="3"></circle><path d="M5 9v6"></path><circle cx="5" cy="18" r="3"></circle><path d="M12 3v18"></path><circle cx="19" cy="6" r="3"></circle><path d="M16 15.7A9 9 0 0 0 19 9"></path></svg>',
  growth: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M7 16v-3"></path><path d="M11 16V9"></path><path d="M15 16v-5"></path><path d="M19 16V7"></path></svg>',
  peak: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 6v6l4 2"></path><circle cx="12" cy="12" r="10"></circle></svg>',
  diary: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M8 2v4"></path><path d="M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path></svg>',
  capture: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
  words: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M3 7V5a2 2 0 0 1 2-2h2"></path><path d="M17 3h2a2 2 0 0 1 2 2v2"></path><path d="M21 17v2a2 2 0 0 1-2 2h-2"></path><path d="M7 21H5a2 2 0 0 1-2-2v-2"></path><path d="M7 8h8"></path><path d="M7 12h10"></path><path d="M7 16h6"></path></svg>',
  checkin: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
  explore: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m18 14 4 4-4 4"></path><path d="m18 2 4 4-4 4"></path><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"></path><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"></path><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"></path></svg>',
};
const DESCS = {
  notes: '展示库中已积累的知识笔记规模与近期每日新增节奏，帮你一眼感知持续记录的趋势。',
  tasks: '汇总当前库中的任务总量、已完成占比以及仍待推进的事项分布。',
  projects: '汇总各阶段项目的完成情况与进行中规模，避免多线并行时漏掉关键收尾。',
  clippings: '统计剪藏总量和已读进度，提醒你把收藏真正读完。',
  areas: '将你的核心关注领域区分为近期持续投入的「活跃领域」与暂未更新的「沉睡领域」。',
  growth: '按周/月/季/半年/年查看新增文档节奏，找到产出高峰。',
  peak: '统计全部记录里最活跃的三个小时，帮你安排高价值工作。',
  diary: '追踪每日复盘与日笔记的坚持情况，用连续天数直观反映记录习惯是否稳定。',
  capture: '统计速记的数量与连续记录天数，捕捉一闪而过的想法。',
  words: '展现长期写作输出的总字数与近期净增变化。',
  checkin: '查看今天的打卡完成情况和本周完成率。',
  explore: '发现库中尚未与其他内容建立关联的孤立笔记。',
};

const muted = text => h('span', { class: 'flow-dash-muted', text });
let HELP_CTX = null;
const helpIcon = (label, desc) => h('span', {
  class: 'flow-dash-icon is-help', role: 'button', tabindex: '0',
  'aria-label': label + '说明', 'aria-description': desc, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: '',
  html: HELP_ICON,
  onClick: e => { e.stopPropagation(); if (HELP_CTX && HELP_CTX.actions && HELP_CTX.actions.help) HELP_CTX.actions.help(label + '说明', desc); },
});
const head = (label, key) => h('div', { class: 'flow-dash-metric-head' }, muted(label), helpIcon(label, DESCS[key]));
const metricValue = (num, unit) => {
  const valueNode = h('span');
  countUp(valueNode, num);
  return h('span', { class: 'flow-dash-metric-value' }, valueNode, h('span', { class: 'flow-dash-unit', text: unit }));
};
const delta = (lead, value) => h('span', { class: 'flow-dash-muted flow-dash-delta' },
  h('span', { class: 'flow-dash-delta-lead' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: lead })),
  h('b', { class: 'flow-dash-delta-value', text: value }));
const tickBar = rate => h('div', { class: 'flow-tick-bar', 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(rate / 100) } },
  h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(rate / 100) } }));

/** 30 天曲线卡片：曲线 + 30 格 + 两端日期，用于笔记/字数统计。 */
function curveBlock(values, opts) {
  const W = 197, H0 = 20, BASE = 17, TOP = 3;
  const max = Math.max(1, ...values.map(v => v.value));
  const n = values.length;
  const step = W / Math.max(1, n - 1);
  const pt = (v, i) => [step * i, BASE - (BASE - TOP) * (v / max)];
  const pts = values.map((v, i) => pt(v.value, i));
  const d = pts.map((p, i) => {
    if (i === 0) return `M ${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
    const prev = pts[i - 1];
    const cx = (prev[0] + p[0]) / 2;
    return `C ${cx.toFixed(2)} ${prev[1].toFixed(2)}, ${cx.toFixed(2)} ${p[1].toFixed(2)}, ${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
  }).join(' ');
  const area = `${d} L ${W} ${BASE} L 0 ${BASE} Z`;
  const last = pts[pts.length - 1] || [0, BASE];
  const plot = h('div', { class: 'flow-dash-curve-plot' },
    h('div', { class: 'flow-dash-curve-plot-svg', style: 'display:contents' },
      svg(`<svg viewBox="0 0 ${W} ${H0}" preserveAspectRatio="none" aria-hidden="true"><line class="flow-dash-curve-baseline" x1="0" x2="${W}" y1="${BASE}" y2="${BASE}"></line><path class="flow-dash-curve-area" d="${area}"></path><path class="flow-dash-curve-line" d="${d}"></path><circle class="flow-dash-curve-dot" cx="${last[0].toFixed(2)}" cy="${last[1].toFixed(2)}"></circle><circle class="flow-dash-curve-dot is-hover" cx="0" cy="0"></circle></svg>`)),
    h('i', { class: 'flow-dash-curve-guide', 'aria-hidden': 'true' }));
  const cells = h('div', { class: 'flow-dash-curve-cells', 'aria-hidden': 'false' },
    values.map(v => {
      const d0 = new Date(v.date + 'T12:00:00');
      const on = v.value > 0;
      const cls = on ? (opts.cellsSoft ? 'is-on is-soft' : 'is-on') : '';
      return h('i', { class: cls, title: `${d0.getMonth() + 1} 月 ${d0.getDate()} 日 · ${on ? opts.onLabel : opts.offLabel}` });
    }));
  const ends = h('div', { class: 'flow-dash-curve-ends' },
    h('span', { text: shortMD(new Date(values[0].date + 'T12:00:00')) }),
    opts.total ? h('span', { class: 'flow-dash-curve-total is-collapsible' },
      h('span', { class: 'flow-dash-curve-total-lead' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: opts.totalLead })),
      h('span', { class: 'flow-dash-curve-total-value', text: opts.total })) : null,
    h('span', { text: shortMD(new Date(values[values.length - 1].date + 'T12:00:00')) }));
  return { plot, cells, ends, max };
}

// ---------------------------------------------------------------------------
// cards
// ---------------------------------------------------------------------------
function notesCard(ctx, dateTitle) {
  const notes = ctx.records.filter(vm.isNote);
  const recent = vm.createdByDay(notes, 30);
  const monthTotal = recent.days.reduce((a, b) => a + b.value, 0);
  const { plot, cells, ends } = curveBlock(recent.days, { onLabel: '有新笔记', offLabel: '未记录', total: `${monthTotal} 篇`, totalLead: '共' });
  const card = h('div', { class: 'flow-card is-section is-compact flow-dash-metric is-clickable', 'data-flow-dash-metric': 'notes', role: 'button', tabindex: '0', 'aria-label': '打开笔记总览' },
    head('笔记总数', 'notes'),
    h('div', { class: 'flow-dash-metric-line' }, metricValue(fmtNum(notes.length), '篇')),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted flow-dash-readout' }, h('span', { class: 'flow-dash-readout-rest', text: '最近 30 天每天新增' })),
    h('div', { class: 'flow-dash-curve is-hoverable' }, plot, cells, ends));
  card.addEventListener('click', () => ctx.actions && ctx.actions.openTab && ctx.actions.openTab('notes'));
  return card;
}

function ratioCard(ctx, key, label, records, unit) {
  const p = vm.progress(records, ctx.now);
  const tailLeft = key === 'clippings' ? `已读 ${p.done}` : `未完成 ${p.open}`;
  const tailRight = key === 'clippings' ? `未读完 ${p.open}` : `逾期 ${p.overdue}`;
  const card = h('div', { class: 'flow-card is-section is-compact flow-dash-metric is-clickable', 'data-flow-dash-metric': key, role: 'button', tabindex: '0', 'aria-label': `打开${label}总览` },
    head(label, key),
    h('div', { class: 'flow-dash-metric-line' }, metricValue(fmtNum(p.total), unit)),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted' }, h('span', { html: `完成率 <b style="font-weight:inherit">${p.rate}</b>%` })),
    h('div', { class: 'flow-dash-ratio' }, tickBar(p.rate),
      h('div', { class: 'flow-dash-ratio-tail' }, h('span', { text: tailLeft }), h('span', { text: tailRight }))));
  card.addEventListener('click', () => ctx.actions && ctx.actions.openTab && ctx.actions.openTab(key));
  return card;
}

const shortName = (name, n = 3) => (name.length > n ? name.slice(0, n) + '…' : name);

const isArchivedArea = a => {
  if (!a) return false;
  const fm = a.fm || {};
  const status = String(fm['Status'] || fm.status || a.status || '');
  return status === 'Archived' || status === '归档' || !!fm['归档'] || /归档/.test(String(a.path || ''));
};

function areasCard(ctx) {
  const areas = ctx.records.filter(vm.isArea).filter(a => !isArchivedArea(a));
  const since = new Date(ctx.now.getTime() - 30 * DAY);
  const graph = vm.createLinkGraph(ctx.records);
  const lanes = areas.map(a => {
    const base = a.path.replace(/\.md$/, '');
    const linked = graph.incoming(base).filter(r => r.type !== 'Area');
    const recentLinks = linked.filter(r => new Date(r.created) >= since).length;
    const lastTouch = Math.max(a.modified || 0, ...linked.map(r => r.modified || 0));
    const dormantDays = Math.floor((ctx.now.getTime() - (lastTouch || 0)) / DAY);
    return { area: a, name: a.name, recentLinks, dormantDays, active: dormantDays <= 30 };
  }).sort((x, y) => (y.active - x.active) || (y.recentLinks - x.recentLinks));
  const active = lanes.filter(l => l.active);
  const dormant = lanes.filter(l => !l.active);
  const empty = areas.filter(a => !graph.incoming(a.path).some(r => r.type !== 'Area')).length;
  const laneCell = (l, idx, lead) => h('span', { class: ['flow-dash-lane-cell', lead ? 'is-lead' : ''], title: l.name },
    h('span', { class: 'flow-dash-lane-name is-clickable', role: 'button', tabindex: '0', 'aria-label': `打开 ${l.name}`, text: shortName(l.name), onClick: e => { e.stopPropagation(); ctx.actions && ctx.actions.openPath && ctx.actions.openPath(l.area.path); } }),
    h('span', { class: 'flow-dash-lane-value', text: l.active ? `+${l.recentLinks}` : `${l.dormantDays} 天` }));
  return h('div', { class: 'flow-card is-section is-compact flow-dash-metric is-span-2 is-clickable', 'data-flow-dash-metric': 'areas', role: 'button', tabindex: '0', 'aria-label': '打开领域总览' },
    head('领域总数', 'areas'),
    h('div', { class: 'flow-dash-metric-line' },
      metricValue(fmtNum(areas.length), '个'),
      h('span', { class: 'flow-dash-lanes-extra', title: `空领域 ${empty} 个`, text: `空领域 ${empty} 个` }),
      h('span', { class: 'flow-dash-lanes-legend' },
        h('span', { class: 'flow-dash-lanes-legend-item' }, h('i', { class: 'flow-dash-lane-dot is-strong', 'aria-hidden': 'true' }), h('span', { text: '活跃' })),
        h('span', { class: 'flow-dash-lanes-legend-item' }, h('i', { class: 'flow-dash-lane-dot is-muted', 'aria-hidden': 'true' }), h('span', { text: '沉睡' })))),
    h('div', { class: 'flow-dash-lanes-divider', 'aria-hidden': 'true' }),
    h('div', { class: 'flow-dash-lanes-body' },
      h('div', { class: 'flow-dash-lane is-first' },
        h('i', { class: 'flow-dash-lane-dot is-strong', 'aria-hidden': 'true' }),
        active.slice(0, 4).map((l, i) => laneCell(l, i, i === 0))),
      dormant.length ? h('div', { class: 'flow-dash-lane is-second' },
        h('i', { class: 'flow-dash-lane-dot is-muted', 'aria-hidden': 'true' }),
        dormant.slice(0, 2).map((l, i) => h('span', { class: ['flow-dash-lane-cell', i === 0 ? 'is-lead' : ''], title: l.name },
          h('span', { class: 'flow-dash-lane-name is-clickable', role: 'button', tabindex: '0', 'aria-label': `打开 ${l.name}`, text: shortName(l.name), onClick: e => { e.stopPropagation(); ctx.actions && ctx.actions.openPath && ctx.actions.openPath(l.area.path); } }),
          h('span', { class: 'flow-dash-lane-value', title: `${l.dormantDays} 天没有新关联也没有打卡`, text: `${l.dormantDays} 天` })))) : null));
}

/** 新增文档：柱状图（周/月/季/半年/年/全部 + 自定义） */
function growthCard(ctx) {
  const spec = shared.getRangeSpec(ctx);
  const all = ctx.records.filter(r => vm.isNote(r) || vm.isProject(r) || vm.isInfo(r));
  const span = (() => {
    if (spec.kind !== 'all') return spec.days;
    const times = all.map(r => new Date(r.created || 0).getTime()).filter(t => Number.isFinite(t) && t > 0);
    if (!times.length) return 30;
    return Math.min(1825, Math.max(30, vm.daysBetween(new Date(Math.min(...times)), ctx.now) + 1));
  })();
  const allDays = vm.createdByDay(
    all, span,
    spec.kind === 'all' ? undefined : spec.start,
    spec.kind === 'all' ? undefined : spec.end,
  ).days;
  const total = allDays.reduce((a, b) => a + b.value, 0);
  const days = allDays;
  // demo 的分桶：周逐日、月每 6 天、季/半年每 15 天、年每 30 天、全部 ≈12 桶；
  // 自定义按 ceil(天数/24) 取桶宽（30 天 → 每 2 天）
  const size = spec.kind === 'custom' ? Math.max(1, Math.ceil(span / 24))
    : spec.kind === 'all' ? Math.max(1, Math.ceil(span / 12))
      : spec.days === 7 ? 1 : spec.days === 30 ? 6 : spec.days === 90 ? 15 : spec.days === 180 ? 15 : spec.days === 365 ? 30 : 15;
  // 年：demo 从「今天」往回切整 30 天桶，开头不足一桶的几天直接丢掉（365 = 12×30 + 5）
  const offset = spec.days === 365 ? days.length - Math.floor(days.length / size) * size : 0;
  const buckets = [];
  for (let i = offset; i < days.length; i += size) {
    const slice = days.slice(i, i + size);
    buckets.push({ start: slice[0].date, end: slice[slice.length - 1].date, value: slice.reduce((a, b) => a + b.value, 0) });
  }
  const max = Math.max(1, ...buckets.map(b => b.value));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(s0 => s0 * 4 >= max) || 500;
  const axisMax = step * 4;
  const ticks = [4, 3, 2, 1, 0].map(k => String(k * step));
  const maxIdx = buckets.reduce((best, b, i) => (b.value > buckets[best].value ? i : best), 0);
  const fmtRange = b => `${shortMD(new Date(b.start + 'T12:00:00'))} – ${shortMD(new Date(b.end + 'T12:00:00'))}`;
  const rangeText = spec.kind === 'custom' ? spec.label : spec.kind === 'all' ? '全部' : spec.days === 365 ? '近 1 年' : `近 ${spec.days} 天`;
  // 跨度超过一年（全部）时，轴标签用 demo 的「年/月」写法（25/7）
  const axisLabel = key => {
    const d = new Date(key + 'T12:00:00');
    return span > 365 ? `${String(d.getFullYear()).slice(2)}/${d.getMonth() + 1}` : shortMD(d);
  };
  const chart = h('div', { class: 'flow-word-chart', role: 'img', 'aria-label': `新增文档柱图：${rangeText} · 共 ${total} 篇` },
    h('div', { class: 'flow-word-axis', style: { '--flow-word-axis-chars': '2' } },
      ticks.map((t, i) => h('span', { text: t, style: i === 0 ? 'top:0' : i === 4 ? 'bottom:0' : `top:${i * 25}%;transform:translateY(-50%)` }))),
    h('div', { class: 'flow-word-plot', style: { '--word-zero': '100%', '--word-columns': String(buckets.length) } },
      [0, 1, 2, 3].map(i => h('div', { class: 'flow-word-gridline', style: { top: `${i * 25}%` }, 'aria-hidden': 'true' })),
      buckets.map((b, i) => {
        const isStrong = i === maxIdx;
        const height = Math.max(2, Math.round((b.value / axisMax) * 100));
        const text = `${fmtRange(b)}：新增 ${b.value} 篇`;
        return h('div', { class: 'flow-word-bar-slot', title: text },
          h('span', { class: 'flow-word-bar-tooltip', role: 'tooltip', text }),
          isStrong ? h('span', { class: 'flow-word-bar-flag', style: { '--flow-bar-flag-at': `${height}%` }, text: `${b.value} 篇` }) : null,
          h('div', { class: ['flow-word-bar', 'flow-bar-col', isStrong ? 'is-strong' : 'is-muted'], style: { top: `${100 - height}%`, height: `${height}%` } }),
          h('span', { class: ['flow-word-bar-label', isStrong ? 'is-highlighted' : ''], text: axisLabel(b.start) }));
      })));
  const side = h('div', { class: 'flow-dash-card-side' },
    shared.rangeSwitch(ctx, { label: '新增文档范围' }),
    helpIcon('新增文档', DESCS.growth));
  const card = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-overview-growth', 'aria-label': '新增文档统计' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '新增文档' }),
    h('span', { class: 'flow-dash-card-subtitle', text: `${rangeText} · 共 ${total} 篇` }),
    side, chart);
  return h('div', { class: 'flow-dash-slot flow-overview-growth-slot' }, card);
}

/** 最活跃时段：24 小时表盘 */
function peakCard(ctx, sideSlot) {
  const buckets = vm.hourBuckets(ctx.app.activity || {});
  const top = vm.topHours(buckets, 3).filter(x => x.value > 0);
  const max = Math.max(1, ...buckets);
  const bandStart = top.length ? Math.min(...top.map(t => t.hour)) : 9;
  const peakHour = top.length ? top[0].hour : 9;
  const rangeText = `${String(bandStart).padStart(2, '0')}:00–${String((bandStart + 3) % 24).padStart(2, '0')}:00`;
  // 占比按「记录创建时间」的小时分布算（activity 只覆盖插件运行期间）
  const hourCount = new Array(24).fill(0);
  for (const r of ctx.records) { const d = new Date(r.created || Date.now()); hourCount[d.getHours()] += 1; }
  const recordTotal = hourCount.reduce((a, b) => a + b, 0);
  const share = recordTotal ? Math.round(((hourCount[bandStart] + hourCount[(bandStart + 1) % 24] + hourCount[(bandStart + 2) % 24]) / recordTotal) * 100) : 0;
  // 24 段环形图：内半径 24，外半径按强度 32..54
  const cx = 70, cy = 70, inner = 24, segs = [];
  for (let hour = 0; hour < 24; hour++) {
    const a0 = (-90 + hour * 15) * Math.PI / 180;
    const a1 = (-90 + (hour + 1) * 15) * Math.PI / 180 - 0.012;
    const value = buckets[hour];
    const ratio = value / max;
    const outer = value ? 32 + 22 * ratio : 32;
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const [x0, y0] = p(inner, a0), [x1, y1] = p(outer, a0), [x2, y2] = p(outer, a1), [x3, y3] = p(inner, a1);
    const isPeak = top.some(t => t.hour === hour);
    const cls = 'flow-hour-dial-seg ' + (value ? (isPeak ? 'is-peak' : 'is-high') : 'is-low');
    segs.push(`<path d="M ${x0.toFixed(2)} ${y0.toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${outer.toFixed(2)} ${outer.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x3.toFixed(2)} ${y3.toFixed(2)} A ${inner} ${inner} 0 0 0 ${x0.toFixed(2)} ${y0.toFixed(2)} Z" class="${cls}"><title>${String(hour).padStart(2, '0')}:00–${String(hour + 1).padStart(2, '0')}:00：${value} 个活跃分钟</title></path>`);
  }
  const dial = h('div', { class: 'flow-hour-dial-panel is-regular' },
    h('div', { class: 'flow-hour-dial-body' },
      h('div', { class: 'flow-hour-dial-figure' },
        svg(`<svg class="flow-hour-dial" viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="24 小时活跃分布表盘，最活跃时段 ${rangeText}">${segs.join('')}<text x="70" y="8" text-anchor="middle" dominant-baseline="central" class="flow-hour-dial-label">0</text><text x="132" y="70" text-anchor="middle" dominant-baseline="central" class="flow-hour-dial-label">6</text><text x="70" y="132" text-anchor="middle" dominant-baseline="central" class="flow-hour-dial-label">12</text><text x="8" y="70" text-anchor="middle" dominant-baseline="central" class="flow-hour-dial-label">18</text></svg>`)),
      h('div', { class: 'flow-hour-dial-stats' },
        h('div', { class: 'flow-hour-dial-stat' },
          h('span', { class: 'flow-hour-dial-key' }, h('i', { class: 'is-peak', 'aria-hidden': 'true' }), h('span', { text: '最活跃' })),
          h('div', { class: 'flow-hour-dial-value', text: rangeText })),
        h('div', { class: 'flow-hour-dial-stat' },
          h('span', { class: 'flow-hour-dial-key' }, h('i', { class: 'is-high', 'aria-hidden': 'true' }), h('span', { text: '占全部' })),
          h('div', { class: 'flow-hour-dial-value', text: `${share}%` })))));
  const card = h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-overview-peak is-stretch is-clickable' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '最活跃时段' }),
    h('span', { class: 'flow-dash-card-subtitle', text: '全部记录里最活跃的三个小时' }),
    h('div', { class: 'flow-dash-card-side' }, helpIcon('最活跃时段', DESCS.peak)),
    dial);
  card.addEventListener('click', () => {
    if (ctx.actions && ctx.actions.openReportTime) ctx.actions.openReportTime('活跃时段');
    else if (ctx.actions && ctx.actions.openTab) ctx.actions.openTab('time');
  });
  return h('div', { class: 'flow-dash-row is-halves flow-overview-peak-row' }, card, sideSlot);
}

/** 日记 / 速记统计（cells-only 卡片） */
function cellsOnlyCard(ctx, { key, label, count, maxStreak, currentStreak, values, onLabel, unit }) {
  const { cells, ends } = curveBlock(values, { onLabel, offLabel: '未记录', cellsSoft: true });
  return h('article', { class: 'flow-card is-section is-compact flow-dash-metric is-clickable', 'data-flow-dash-metric': key },
    head(label, key),
    h('div', { class: 'flow-dash-metric-line' }, metricValue(fmtNum(count), unit), delta('最长', `${maxStreak} 天`)),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted' }, h('span', { html: `当前连续 <b style="font-weight:inherit">${currentStreak}</b> 天` })),
    h('div', { class: 'flow-dash-curve is-cells-only' }, cells, ends));
}

function wordsCard(ctx) {
  const words = vm.wordTotal(ctx.app.wordDaily || {}, 30);
  const totalWords = ctx.records.reduce((a, r) => a + (vm.isNote(r) ? r.words : 0), 0);
  const today = (ctx.app.wordDaily || {})[vm.dayKey(ctx.now)] || 0;
  const { plot, cells, ends } = curveBlock(words.days, { onLabel: '有写作', offLabel: '未写作', total: `+${fmtNum(words.total)} 字`, totalLead: '共' });
  const card = h('article', { class: 'flow-card is-section is-compact flow-dash-metric is-clickable', 'data-flow-dash-metric': 'words', role: 'button', tabindex: '0', 'aria-label': '打开字数统计报表' },
    head('字数统计', 'words'),
    h('div', { class: 'flow-dash-metric-line' }, metricValue(fmtNum(totalWords), '字'), delta('今天', `+${today}`)),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted flow-dash-readout' }, h('span', { class: 'flow-dash-readout-rest', text: '近 30 天每天净增' })),
    h('div', { class: 'flow-dash-curve is-hoverable' }, plot, cells, ends));
  card.addEventListener('click', () => {
    if (ctx.actions && ctx.actions.openReportTime) ctx.actions.openReportTime('字数统计');
    else if (ctx.actions && ctx.actions.openTab) ctx.actions.openTab('time');
  });
  return card;
}

function checkinCard(ctx) {
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const checks = ctx.app.checks || {};
  const today = vm.dayKey(ctx.now);
  const doneToday = habits.filter(x => checks[x.id + '|' + today] && checks[x.id + '|' + today].checked);
  const missing = habits.filter(x => !doneToday.includes(x));
  // 本周完成率
  let total = 0, done = 0;
  for (let i = 0; i <= (ctx.now.getDay()+6)%7; i++) {
    const day = vm.dayKey(new Date(ctx.now.getTime() - i * DAY));
    for (const habit of habits) {
      if (!require('./time/helpers').habitEligible(habit,new Date(day+'T12:00:00'))) continue;
      total++;
      if (checks[habit.id + '|' + day] && checks[habit.id + '|' + day].checked) done++;
    }
  }
  const rate = total ? Math.round((done / total) * 100) : 0;
  return h('article', { class: 'flow-card is-section is-compact flow-dash-metric is-clickable', 'data-flow-dash-metric': 'checkin' },
    head('打卡统计', 'checkin'),
    h('div', { class: 'flow-dash-metric-line' }, metricValue(String(doneToday.length), `/ ${habits.length} 项`), delta('本周', `${rate}%`)),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted' }, h('span', { html: `今天完成 ${doneToday.length} / ${habits.length} 项` })),
    h('div', { class: 'flow-dash-goals' },
      h('div', { class: 'flow-dash-goals-grid', style: { '--flow-dash-goals-cols': String(habits.length) } },
        habits.map(x => h('i', { class: doneToday.includes(x) ? 'is-on' : '', title: `${x.name}（今日${doneToday.includes(x) ? '已' : '未'}打卡）` }))),
      h('div', { class: 'flow-dash-goals-tail', title: !habits.length ? '还没有打卡目标' : missing.length ? `还差 ${missing.map(x => x.name).join('、')}` : '今天全部完成', text: !habits.length ? '还没有打卡目标' : missing.length ? `还差 ${missing.map(x => x.name).join('、')}` : '今天全部完成' })));
}

function exploreCard(ctx) {
  const notes = ctx.records.filter(vm.isNote);
  const graph = vm.createLinkGraph(ctx.records);
  const isolated = notes.filter(r => !vm.linkTargets(r).length && !graph.hasIncoming(r));
  const openRandom = list => {
    if (!list.length) { ctx.actions && ctx.actions.notify && ctx.actions.notify('没有可打开的笔记'); return; }
    const pick = list[Math.floor(Math.random() * list.length)];
    if (ctx.actions && ctx.actions.openPath) ctx.actions.openPath(pick.path);
  };
  const share = notes.length ? Math.round((isolated.length / notes.length) * 100) : 0;
  return h('article', { class: 'flow-card is-section is-compact flow-dash-metric', 'data-flow-dash-metric': 'explore' },
    head('探索', 'explore'),
    h('div', { class: 'flow-dash-metric-line' }, metricValue(fmtNum(isolated.length), '篇孤岛笔记'), delta('占', `${share}%`)),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted has-aside' },
      h('button', { class: 'flow-core-text-button-compact flow-core-text-button-link flow-dash-link flow-lab-card-action', style: 'font-size:var(--flow-font-small, 12px)', title: '在孤岛笔记里随机打开一篇', text: '孤岛笔记 →', onClick: () => openRandom(isolated) }),
      h('button', { class: 'flow-core-text-button-compact flow-core-text-button-link flow-dash-link flow-lab-card-action', style: 'font-size:var(--flow-font-small, 12px)', title: '在全库随机打开一篇', text: '随机浏览 →', onClick: () => openRandom(notes) })),
    h('div', { class: 'flow-dash-starfield', 'aria-hidden': 'true' }, svg(`<svg width="194" height="40" viewBox="0 0 194 40">${Array.from({ length: 16 }, (_, i) => `<circle class="flow-dash-starfield-dot" cx="${6 + i * 12}" cy="6" r="1.5" fill="var(--flow-bar-track, var(--background-modifier-border))"></circle>`).join('')}<path class="flow-dash-starfield-star" d="M 34 2.4 L 35.25 4.75 L 37.6 6 L 35.25 7.25 L 34 9.6 L 32.75 7.25 L 30.4 6 L 32.75 4.75 Z" fill="var(--flow-bar-strong, var(--interactive-accent))"></path></svg>`)));
}

// ---------------------------------------------------------------------------
// page
// ---------------------------------------------------------------------------
function render(root, ctx) {
  track('view:report:overview');
  root.textContent = '';
  HELP_CTX = ctx;
  // 只在本地保留一个"重绘本页"的入口；ctx.rerender 属于整个报表视图，
  // 一旦被总览覆盖，之后切到别的页签（共用同一个 ctx）就再也点不动了。
  ctx._overviewRerender = () => render(root, ctx);
  const page = h('div', { class: 'flow-dash-page flow-overview-dash' });
  page.appendChild(h('header', { class: 'flow-dash-head' },
    h('span', { class: 'flow-dash-card-subtitle', text: dateCN(ctx.now) }),
    h('div', { class: 'flow-dash-card-side' })));
  page.appendChild(h('section', { class: 'flow-dash-metrics is-grid-3 flow-overview-objects', 'aria-label': '核心对象概览' },
    notesCard(ctx), ratioCard(ctx, 'tasks', '任务总数', ctx.records.filter(vm.isTask), '个'),
    ratioCard(ctx, 'projects', '项目总数', ctx.records.filter(vm.isProject), '个'),
    ratioCard(ctx, 'clippings', '剪藏总数', ctx.records.filter(vm.isInfo), '条'), areasCard(ctx)));
  const diary = ctx.records.filter(r => vm.isNote(r) && (require('../../model').isDiary(r.fm) || r.noteType === 'Log' || r.noteType === 'Diary'));
  const captures = ctx.app.captures || [];
  const diaryDays = new Map();
  for (const r of diary) diaryDays.set(vm.dayKey(new Date(r.created)), (diaryDays.get(vm.dayKey(new Date(r.created))) || 0) + 1);
  const capDays = new Map();
  for (const c of captures) capDays.set(c.date, (capDays.get(c.date) || 0) + 1);
  const seq = vm.daySeq(new Date(ctx.now.getTime() - 29 * DAY), ctx.now);
  const diaryValues = seq.map(d => ({ date: vm.dayKey(d), value: diaryDays.get(vm.dayKey(d)) || 0 }));
  const capValues = seq.map(d => ({ date: vm.dayKey(d), value: capDays.get(vm.dayKey(d)) || 0 }));
  const diaryStreak = vm.streakOf(new Set(diaryDays.keys()), ctx.now);
  const capStreak = vm.streakOf(new Set(capDays.keys()), ctx.now);
  const maxRun = keys => {let best=0,run=0,prev=null;for(const key of [...keys].filter(k=>k<=vm.dayKey(ctx.now)).sort()){const d=vm.dateOf(key);if(!d)continue;run=prev && vm.daysBetween(prev,d)===1?run+1:1;best=Math.max(best,run);prev=d;}return best;};
  const sideSlot = h('div', { class: 'flow-dash-slot' },
    h('div', { class: 'flow-dash-metrics is-stack flow-overview-side' },
      cellsOnlyCard(ctx, { key: 'diary', label: '日记统计', count: diary.length, maxStreak: maxRun(diaryDays.keys()), currentStreak: diaryStreak, values: diaryValues, onLabel: '已写日笔记', unit: '篇' }),
      cellsOnlyCard(ctx, { key: 'capture', label: '速记统计', count: captures.length, maxStreak: maxRun(capDays.keys()), currentStreak: capStreak, values: capValues, onLabel: '有速记记录', unit: '条' })));
  const board = h('div', { class: 'flow-dash-row is-board flow-overview-board' },
    growthCard(ctx),
    peakCard(ctx, sideSlot));
  board.appendChild(h('section', { class: 'flow-dash-metrics is-grid-3 flow-overview-last', 'aria-label': '写作与探索' },
    wordsCard(ctx), checkinCard(ctx), exploreCard(ctx)));
  page.appendChild(board);
  root.appendChild(page);
}

module.exports = { render };
