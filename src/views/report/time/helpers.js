'use strict';
/*
 * src/views/report/time/helpers.js
 * 时间页 7 个子视图共用的小组件与数据工具。
 * DOM 结构与 demo 对齐（design/gaps/report/demo-time-*.png / design/dom），
 * 样式全部复用 src/styles/imported.css，缺口写在 src/styles/time-extra.css。
 */
const { h, svg, shortMD, dayKey, fmtNum, countUp } = require('../../../ui/dom');
const shared = require('../shared');
const { barsChart, curveChart, niceAxisTop } = require('../charts');

const DAY = 86400000;
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const SUBVIEWS = ['打卡统计', '河流', '倒数纪念', '人生余额', '人生曲线', '字数统计', '活跃时段'];

const SVG_HEAD = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">';
const HELP = `${SVG_HEAD}<circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>`;
const ICONS = {
  sun: `${SVG_HEAD}<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>`,
  calendar: `${SVG_HEAD}<rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path></svg>`,
  calendarClock: `${SVG_HEAD}<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"></path><path d="M16 2v4M8 2v4M3 10h5"></path><path d="M17.5 17.5 16 16.3V14"></path><circle cx="16" cy="16" r="6"></circle></svg>`,
  calendarPlus: `${SVG_HEAD}<path d="M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8"></path><path d="M16 2v4M8 2v4M3 10h18M16 19h6M19 16v6"></path></svg>`,
  bars: `${SVG_HEAD}<path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M7 16h8M7 11h12M7 6h3"></path></svg>`,
  target: `${SVG_HEAD}<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>`,
  clock: `${SVG_HEAD}<circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg>`,
  timer: `${SVG_HEAD}<circle cx="12" cy="14" r="8"></circle><path d="M12 10v4l2 2M9 2h6"></path></svg>`,
  hourglass: `${SVG_HEAD}<path d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path></svg>`,
  flame: `${SVG_HEAD}<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>`,
  pen: `${SVG_HEAD}<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path><path d="m15 5 4 4"></path></svg>`,
  coffee: `${SVG_HEAD}<path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"></path><path d="M6 2v2"></path></svg>`,
  briefcase: `${SVG_HEAD}<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path><rect x="2" y="6" width="20" height="14" rx="2"></rect></svg>`,
  flower: `${SVG_HEAD}<path d="M12 7.5a4.5 4.5 0 1 1 4.5 4.5M12 7.5A4.5 4.5 0 1 0 7.5 12M12 7.5V9m4.5 3a4.5 4.5 0 1 1-4.5 4.5m4.5-4.5H15m-3 4.5A4.5 4.5 0 1 1 7.5 12m4.5 4.5V15m-4.5-3H9"></path><circle cx="12" cy="12" r="3"></circle><path d="M12 16v6M8 22h8"></path></svg>`,
  comet: `${SVG_HEAD}<path d="M20.341 6.484A10 10 0 0 1 10.266 21.85"></path><path d="M3.659 17.516A10 10 0 0 1 13.74 2.152"></path><circle cx="12" cy="12" r="3"></circle><circle cx="19" cy="5" r="2"></circle><circle cx="5" cy="19" r="2"></circle></svg>`,
  book: `${SVG_HEAD}<path d="M12 7v14"></path><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path></svg>`,
  moon: `${SVG_HEAD}<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"></path></svg>`,
  history: `${SVG_HEAD}<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path></svg>`,
  grid: `${SVG_HEAD}<rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18M3 15h18M9 3v18M15 3v18"></path></svg>`,
  list: `${SVG_HEAD}<path d="M8 6h13M8 12h13M8 18h13"></path><path d="M3 6h.01M3 12h.01M3 18h.01"></path></svg>`,
  type: `${SVG_HEAD}<path d="M4 7V4h16v3M9 20h6M12 4v16"></path></svg>`,
  // 帮助图标
  help: HELP,
};

/* ------------------------------------------------------------------ */
/* 基础：日期 / 数字 / 帮助                                              */
/* ------------------------------------------------------------------ */
const pad2 = n => String(n).padStart(2, '0');
function nowDate(ctx) { const n = ctx && ctx.now; return n instanceof Date ? new Date(n.getTime()) : new Date(n || Date.now()); }
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function diffDays(a, b) { return Math.round((startOfDay(a) - startOfDay(b)) / DAY); }
function parseDay(key) { return new Date(String(key) + 'T12:00:00'); }
function fmtSigned(n) { const v = Number(n) || 0; return v > 0 ? '+' + fmtNum(v) : v < 0 ? '−' + fmtNum(Math.abs(v)) : '0'; }
function fmtMinutes(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${fmtNum(m)} 分钟`;
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${fmtNum(h)} 小时 ${rest} 分` : `${fmtNum(h)} 小时`;
}
function fmtHoursFromMinutes(minutes) { return (Number(minutes || 0) / 60).toFixed(1); }
function fmtDuration(seconds) {
  const m = Math.round((Number(seconds) || 0) / 60);
  if (m < 60) return `${fmtNum(m)} 分钟`;
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${h} 小时 ${rest} 分` : `${h} 小时`;
}
function ratio(a, b) { return b ? Math.max(0, Math.min(1, a / b)) : 0; }
function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
function dateCN(d) { const x = new Date(d); return `${x.getFullYear()} 年 ${x.getMonth() + 1} 月 ${x.getDate()} 日`; }
function shortCN(d) { const x = new Date(d); return `${x.getMonth() + 1} 月 ${x.getDate()} 日`; }
function weekdayCN(d) { return '日一二三四五六'[new Date(d).getDay()]; }
function dayOfYear(d) { return diffDays(d, new Date(d.getFullYear(), 0, 1)) + 1; }
function daysInYear(y) { return (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365; }
function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

/**
 * 帮助图标：点击/回车弹出 ctx.actions.help(title, body)（GL-01）。
 * ctx 来自 views.js，真机上 help 会打开 HelpModal；预览台没有 help 时降级为 notify。
 */
function helpIcon(ctx, label, desc, iconHtml) {
  const node = h('span', {
    class: 'flow-dash-icon is-help', role: 'button', tabindex: '0',
    'aria-label': label + '说明', 'aria-description': desc || '查看口径说明',
    'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: '',
    html: iconHtml || HELP,
  });
  const open = e => {
    if (e && e.stopPropagation) e.stopPropagation();
    const actions = ctx && ctx.actions;
    if (actions && actions.help) actions.help(label + '说明', desc || '查看口径说明');
    else if (actions && actions.notify) actions.notify(label + '说明');
  };
  node.addEventListener('click', open);
  node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
  return node;
}

/* ------------------------------------------------------------------ */
/* 范围状态：读取报表级 ctx.state.reportRange（GL-02 / TM-00）            */
/* ------------------------------------------------------------------ */
function rangeSwitch(ctx) {
  const spec = shared.getRangeSpec(ctx);
  const now = nowDate(ctx);
  const buttons = shared.RANGES.map(([label, days]) => {
    const start = shared.rangeStart(days, now);
    const active = spec.kind !== 'custom' && days === spec.days;
    const aria = days === 0 ? '全部记录'
      : `${label}，${shared.rangeLabel(days)}：${dateCN(start)} – ${dateCN(now)}`;
    return h('button', {
      class: ['flow-report-range-button', active ? 'is-active' : ''],
      type: 'button', 'aria-label': aria, 'aria-pressed': active ? 'true' : 'false',
      text: label, onClick: () => shared.setRange(ctx, days),
    });
  });
  buttons.push(shared.customRangeButton(ctx));
  return h('div', { class: 'flow-report-range-switch flow-time-dash-range', role: 'group', 'aria-label': '时间范围' }, buttons);
}

function timeSwitch(ctx, view, withRange) {
  const state = ctx.state || (ctx.state = {});
  const tabs = h('div', { class: 'flow-panel-tabs flow-report-time-view-switch', role: 'tablist', 'aria-label': '时间报表子视图' },
    SUBVIEWS.map(name => h('button', {
      class: ['flow-panel-tab', name === view ? 'is-active' : ''],
      role: 'tab', type: 'button', 'aria-label': '切换到' + name,
      'aria-selected': name === view ? 'true' : 'false', text: name,
      onClick: () => { state.timeView = name; if (ctx.rerender) ctx.rerender(); },
    })));
  if (!withRange) return h('div', { class: 'flow-report-time-switch' }, tabs);
  return h('div', { class: 'flow-report-time-switch has-range' }, tabs,
    h('div', { class: 'flow-dash-card-side' }, rangeSwitch(ctx)));
}

/** 视图窗口：范围天数、起止日；全部时以给定记录的最早日期为起点。 */
function rangeWindow(ctx, entries, getDate) {
  const now = nowDate(ctx);
  const spec = shared.getRangeSpec(ctx);
  const end = startOfDay(spec.end || now);
  if (spec.kind !== 'all') {
    const start = startOfDay(spec.start);
    return { days: spec.days, start, end, span: Math.max(1, diffDays(end, start) + 1), all: false, spec };
  }
  let min = null;
  for (const entry of entries || []) {
    const raw = getDate ? getDate(entry) : entry;
    const t = startOfDay(new Date(raw)).getTime();
    if (Number.isFinite(t) && (min === null || t < min)) min = t;
  }
  const start = min === null ? addDays(end, -364) : new Date(min);
  return { days: 0, start, end, span: Math.max(1, diffDays(end, start) + 1), all: true };
}

function bucketPlan(win, bucketCount = 10) {
  const size = win.span <= 7 ? 1 : Math.max(1, shared.bucketSize(win.days || win.span, bucketCount));
  const buckets = [];
  for (let i = 0; i < win.span; i += size) {
    const start = addDays(win.start, i);
    const end = addDays(win.start, Math.min(win.span - 1, i + size - 1));
    buckets.push({ start, end, value: 0 });
  }
  return { size, buckets };
}

function bucketSeries(win, size, entries, getDate, getValue) {
  const plan = bucketPlan(win, 10);
  const bucketSize = size || plan.size;
  const buckets = [];
  for (let i = 0; i < win.span; i += bucketSize) {
    const start = addDays(win.start, i);
    const end = addDays(win.start, Math.min(win.span - 1, i + bucketSize - 1));
    buckets.push({ start, end, value: 0 });
  }
  for (const entry of entries) {
    const d = new Date(getDate(entry));
    if (Number.isNaN(d.getTime())) continue;
    const idx = Math.floor(diffDays(d, win.start) / bucketSize);
    if (idx >= 0 && idx < buckets.length) buckets[idx].value += Number(getValue(entry)) || 0;
  }
  return { size: bucketSize, buckets };
}

/** demo 的柱图：复用 charts.barsChart，补上范围标签与高亮值。 */
function trendBars(series, opts = {}) {
  const { size, buckets } = series;
  const labels = buckets.map(b => shortMD(b.start));
  const tooltipLabels = buckets.map(b => (size === 1 ? dateCN(b.start) : `${shortCN(b.start)} – ${shortCN(b.end)}`));
  const values = buckets.map(b => b.value);
  const hi = values.reduce((best, v, i) => (v > (values[best] ?? -1) ? i : best), 0);
  return barsChart(buckets, {
    unit: opts.unit || '次', prefix: opts.prefix || '', labels, tooltipLabels,
    highlightLabel: `${fmtNum(values[hi] || 0)} ${opts.unit || '次'}`,
    ariaLabel: opts.ariaLabel || `${opts.title || '趋势'}，共 ${fmtNum(values.reduce((a, b) => a + b, 0))} ${opts.unit || '次'}`,
    hideAxisLabels: opts.hideAxisLabels,
  });
}

/* ------------------------------------------------------------------ */
/* 卡片与指标                                                          */
/* ------------------------------------------------------------------ */
function bigValue(value, unit) {
  const node = h('span');
  countUp(node, value);
  return [node, unit ? h('span', { class: 'flow-unit flow-dash-unit', text: unit }) : null];
}
function deltaBlock(lead, value, unit) {
  const tight = unit === '%';
  const shown = `${value}${tight ? '' : unit ? ' ' : ''}${unit || ''}`;
  return h('span', { class: 'flow-dash-muted flow-dash-delta', title: `${lead} ${shown}`.trim() },
    h('span', { class: 'flow-dash-delta-lead' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: lead })),
    h('b', { class: 'flow-dash-delta-value' },
      h('span', { text: String(value) }), unit ? h('span', { class: 'flow-unit' + (tight ? ' is-tight' : ''), text: unit }) : null));
}
function tickBar(value, opts = {}) {
  const r = Math.max(0, Math.min(1, Number(value) || 0));
  return h('div', {
    class: 'flow-tick-bar' + (opts.small === false ? '' : ' is-sm'), role: 'progressbar',
    'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(r * 100)), 'aria-hidden': 'true',
  }, h('div', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(r) } }));
}
function tickRuler(value, mark, opts = {}) {
  const r = Math.max(0, Math.min(1, Number(value) || 0));
  const at = Math.max(0, Math.min(1, Number(mark) || 0));
  const legendItems = [];
  if (opts.fillLabel) legendItems.push(h('span', { class: 'flow-tick-legend-item' },
    h('i', { class: 'flow-tick-legend-fill', 'aria-hidden': 'true' }), h('span', { text: opts.fillLabel })));
  if (opts.markLabel) legendItems.push(h('span', { class: 'flow-tick-legend-item' },
    h('i', { class: 'flow-tick-legend-mark', 'aria-hidden': 'true' }), h('span', { text: opts.markLabel })));
  const ruler = h('div', { class: 'flow-tick-ruler', style: { '--flow-tick-mark-at': String(at) } },
    tickBar(r), h('div', { class: 'flow-tick-mark', 'aria-hidden': 'true' }));
  return legendItems.length
    ? h('div', { class: 'flow-tick-ruler-wrap' }, ruler, h('div', { class: 'flow-tick-legend' }, ...legendItems))
    : ruler;
}
function ratioBlock(value, left, right) {
  const r = Math.max(0, Math.min(1, Number(value) || 0));
  return h('div', { class: 'flow-dash-ratio' }, tickBar(r),
    h('div', { class: 'flow-dash-ratio-tail' }, h('span', { text: left }), h('span', { text: right })));
}
function metricCard(ctx, opts) {
  const line = h('div', { class: 'flow-dash-metric-line' },
    h('span', { class: 'flow-dash-metric-value is-text' }, ...bigValue(opts.value, opts.unit)),
    opts.delta || null);
  return h('article', { class: 'flow-card is-section is-compact flow-dash-metric' + (opts.className ? ' ' + opts.className : '') },
    h('div', { class: 'flow-dash-metric-head' },
      h('span', { class: 'flow-dash-muted', text: opts.label }),
      helpIcon(ctx, opts.label, opts.desc, opts.icon)),
    line,
    opts.foot ? h('div', { class: 'flow-dash-metric-foot flow-dash-muted' }, ...opts.foot) : null,
    opts.tail || null);
}

/** 卡头：标题 / 副标题 / 右侧动作（导航、图例、帮助）。 */
function sectionCard(ctx, opts) {
  const body = [];
  body.push(h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: opts.title }));
  if (opts.subtitle) {
    const sub = typeof opts.subtitle === 'string'
      ? h('div', { class: 'flow-dash-card-subtitle', text: opts.subtitle })
      : h('div', { class: 'flow-dash-card-subtitle flow-dash-readout' }, opts.subtitle);
    body.push(sub);
  }
  const side = [];
  if (opts.side) side.push(...[].concat(opts.side));
  side.push(helpIcon(ctx, opts.title, opts.desc, opts.icon));
  body.push(h('div', { class: 'flow-dash-card-side' }, ...side));
  if (opts.body) body.push(...[].concat(opts.body));
  return h('section', {
    class: ['flow-card is-section flow-core-report-section flow-dash-card', opts.className || ''].filter(Boolean).join(' '),
    style: opts.style,
  }, ...body);
}

/** 迷你曲线 + 每日格点（demo 的 flow-dash-curve 结构）。 */
function curveMini(values, opts = {}) {
  const vals = values.map(v => Number(v) || 0);
  const chart = curveChart({
    values: vals, viewBoxW: 197, viewBoxH: 20, shape: 'smooth', hoverable: false,
    ends: { start: opts.start || '', end: opts.end || '' }, endDot: true,
  });
  const cells = h('div', { class: 'flow-dash-curve-cells', 'aria-hidden': 'false' },
    (opts.dates || []).map((date, i) => {
      const on = vals[i] > 0;
      const label = `${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${on ? (opts.onLabel || '有记录') : (opts.offLabel || '未记录')}`;
      return h('i', { class: on ? 'is-on' : '', title: label });
    }));
  const ends = chart.querySelector('.flow-dash-curve-ends');
  if (ends) chart.insertBefore(cells, ends);
  else chart.appendChild(cells);
  return chart;
}
function cellsMini(values, opts = {}) {
  const cells = h('div', { class: 'flow-dash-curve-cells', 'aria-hidden': 'false' },
    values.map((v, i) => {
      const on = Number(v) > 0;
      const date = opts.dates && opts.dates[i];
      const label = date ? `${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${on ? (opts.onLabel || '有记录') : (opts.offLabel || '未记录')}` : '';
      return h('i', { class: on ? 'is-on' : '', title: label });
    }));
  return h('div', { class: 'flow-dash-curve' }, cells,
    h('div', { class: 'flow-dash-curve-ends' }, h('span', { text: opts.start || '' }), h('span', { text: opts.end || '' })));
}

/** 半圆刻度 gauge（demo flow-tick-gauge，SVG 260x146）。 */
function gauge(percent, valueText, unit, label) {
  const r = Math.max(0, Math.min(1, Number(percent) || 0));
  const ticks = [];
  const total = 36;
  for (let i = 0; i <= total; i++) {
    const angle = Math.PI - (i / total) * Math.PI;
    const inner = 101, outer = 114;
    const x1 = 130 + inner * Math.cos(angle), y1 = 136 - inner * Math.sin(angle);
    const x2 = 130 + outer * Math.cos(angle), y2 = 136 - outer * Math.sin(angle);
    const on = i / total <= r;
    const major = i % 6 === 0;
    ticks.push(`<line class="flow-tick-gauge-tick${major ? ' is-major' : ''}${on ? ' is-on' : ''}" stroke-linecap="round" x1="${x1.toFixed(3)}" x2="${x2.toFixed(3)}" y1="${y1.toFixed(3)}" y2="${y2.toFixed(3)}"></line>`);
  }
  const unitHtml = unit ? `<tspan class="flow-tick-gauge-unit" dx="3">${unit}</tspan>` : '';
  return svg(`<svg aria-label="${label} ${valueText}${unit || ''}" class="flow-tick-gauge" height="146" viewBox="0 0 260 146" width="260" role="img">${ticks.join('')}<text class="flow-tick-gauge-value" text-anchor="middle" x="130" y="108">${valueText}${unitHtml}</text><text class="flow-tick-gauge-label" text-anchor="middle" x="130" y="128">${label}</text></svg>`);
}

/** 24 小时环形图（demo flow-hour-dial）。 */
function hourDial(buckets, unit) {
  const maxHour = Math.max(1, ...buckets);
  const top = buckets.map((v, hour) => ({ hour, value: v })).sort((a, b) => b.value - a.value).slice(0, 3);
  const cx = 70, cy = 70, inner = 24, segs = [];
  for (let hour = 0; hour < 24; hour++) {
    const value = buckets[hour];
    const isPeak = top.some(t => t.hour === hour);
    const outer = value ? 32 + 22 * (value / maxHour) : 32;
    const a0 = (-90 + hour * 15) * Math.PI / 180;
    const a1 = (-90 + (hour + 1) * 15) * Math.PI / 180 - 0.012;
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const [x0, y0] = p(inner, a0), [x1, y1] = p(outer, a0), [x2, y2] = p(outer, a1), [x3, y3] = p(inner, a1);
    const cls = 'flow-hour-dial-seg ' + (value ? (isPeak ? 'is-peak' : 'is-high') : 'is-low');
    segs.push(`<path d="M ${x0.toFixed(2)} ${y0.toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${outer.toFixed(2)} ${outer.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x3.toFixed(2)} ${y3.toFixed(2)} A ${inner} ${inner} 0 0 0 ${x0.toFixed(2)} ${y0.toFixed(2)} Z" class="${cls}"><title>${String(hour).padStart(2, '0')}:00：${fmtNum(value)} ${unit || ''}</title></path>`);
  }
  return svg(`<svg class="flow-hour-dial" viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="24 小时分布">${segs.join('')}<text x="70" y="8" text-anchor="middle" class="flow-hour-dial-label">0</text><text x="132" y="70" text-anchor="middle" class="flow-hour-dial-label">6</text><text x="70" y="132" text-anchor="middle" class="flow-hour-dial-label">12</text><text x="8" y="70" text-anchor="middle" class="flow-hour-dial-label">18</text></svg>`);
}

/** 排行条（目标分布 / 专注去向 / 类型占比共用）。 */
function rankRows(items, opts = {}) {
  const max = Math.max(1, ...items.map(it => Number(it.value) || 0));
  return h('div', { class: 'flow-dash-ranks' },
    items.map(it => h('div', { class: 'flow-dash-rank' },
      h('span', { class: 'flow-dash-rank-name', text: it.name, title: it.name }),
      h('div', { class: 'flow-bar-track' }, h('div', { class: 'flow-bar-fill', style: { width: `${Math.round(((Number(it.value) || 0) / max) * 1000) / 10}%` } })),
      h('span', { class: 'flow-dash-rank-value' }, ...[].concat(it.valueHtml || [
        h('span', { class: 'flow-dash-rank-strong', text: fmtNum(it.value) }),
        h('span', { class: 'flow-dash-muted', text: opts.unit || '' }),
      ])))));
}
function iconNav(aria, text, onClick, disabled) {
  return h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': aria, disabled: disabled ? '' : undefined, text, onClick });
}

/* ------------------------------------------------------------------ */
/* 时间页数据工具                                                      */
/* ------------------------------------------------------------------ */
function dayKeyOf(value) { return dayKey(new Date(value)); }
function inWindow(value, win) {
  const d = startOfDay(new Date(value));
  return d >= win.start && d <= win.end;
}
function wordEntries(ctx) {
  const map = ctx.app && ctx.app.wordDaily ? ctx.app.wordDaily : {};
  return Object.entries(map).map(([date, value]) => ({ date, value: Number(value) || 0 }));
}
function activityEntries(ctx) {
  const map = ctx.app && ctx.app.activity ? ctx.app.activity : {};
  return Object.entries(map).map(([date, hours]) => ({
    date,
    value: hours && typeof hours === 'object' ? Object.values(hours).reduce((a, b) => a + (Number(b) || 0), 0) : Number(hours) || 0,
  }));
}
function activityDayMap(ctx) {
  const map = new Map();
  for (const entry of activityEntries(ctx)) map.set(entry.date, (map.get(entry.date) || 0) + entry.value);
  return map;
}
function activityHourBuckets(ctx, win) {
  const map = ctx.app && ctx.app.activity ? ctx.app.activity : {};
  const out = new Array(24).fill(0);
  for (const [date, hours] of Object.entries(map)) {
    if (win && !inWindow(parseDay(date), win)) continue;
    if (hours && typeof hours === 'object') {
      for (const [hour, value] of Object.entries(hours)) {
        const i = Number(hour);
        if (i >= 0 && i < 24) out[i] += Number(value) || 0;
      }
    }
  }
  return out;
}
function focusSessions(ctx, win) {
  const merged=(ctx.app?.focusSessions || []).map(s=>({...s,source:'legacy'}));
  for(const p of ctx.plugin?.river?.settings?.pomoLog || []){
    if(!p || !Number.isFinite(Number(p.start)))continue;
    if(merged.some(s=>Number(new Date(s.start))===Number(p.start) && Number(new Date(s.end))===Number(p.end)))continue;
    merged.push({start:Number(p.start),end:Number(p.end),seconds:Math.max(0,Number(p.min)||0)*60,status:'completed',path:'',task:p.task||'',source:'river'});
  }
  return merged.map(s=>({...s,date:new Date(s.start)})).filter(s=>!Number.isNaN(s.date.getTime()) && (!win || inWindow(s.date,win)));
}
function habitEligible(habit, day) {
  if(!habit?.created)return true;
  const value=habit.created;
  const created=typeof value==='number'?new Date(value):new Date(String(value).length===10?String(value)+'T00:00:00':value);
  return Number.isNaN(created.getTime()) || startOfDay(day)>=startOfDay(created);
}
function checksIn(ctx, win) {
  const checks = ctx.app && ctx.app.checks ? ctx.app.checks : {};
  const out = [];
  for (const [key, value] of Object.entries(checks)) {
    if (!value || !value.checked) continue;
    const idx = key.lastIndexOf('|');
    const id = key.slice(0, idx), date = key.slice(idx + 1);
    const d = parseDay(date);
    if (Number.isNaN(d.getTime())) continue;
    if (win && !inWindow(d, win)) continue;
    out.push({ id, date, day: d });
  }
  return out;
}
function habitChecks(ctx, id) {
  const checks = ctx.app && ctx.app.checks ? ctx.app.checks : {};
  const out = [];
  for (const [key, value] of Object.entries(checks)) {
    if (!value || !value.checked) continue;
    const idx = key.lastIndexOf('|');
    if (key.slice(0, idx) !== id) continue;
    const date = key.slice(idx + 1);
    const d = parseDay(date);
    if (!Number.isNaN(d.getTime())) out.push({ date, day: d });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
function habitCurrentStreak(ctx, id) {
  const checks = ctx.app && ctx.app.checks ? ctx.app.checks : {};
  const today = startOfDay(nowDate(ctx));
  let d = new Date(today);
  if (!(checks[id + '|' + dayKey(d)] && checks[id + '|' + dayKey(d)].checked)) d = addDays(d, -1);
  let n = 0;
  while (checks[id + '|' + dayKey(d)] && checks[id + '|' + dayKey(d)].checked) { n++; d = addDays(d, -1); }
  return n;
}
function habitLongestStreak(history) {
  let best = 0, run = 0, prev = null;
  for (const item of history) {
    run = prev && diffDays(item.day, prev) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = item.day;
  }
  return best;
}
function habitLastCheck(ctx, id) {
  const history = habitChecks(ctx, id);
  return history.length ? history[history.length - 1] : null;
}
function earliestDate(dates) {
  let min = null;
  for (const d of dates) {
    const t = startOfDay(new Date(d)).getTime();
    if (Number.isFinite(t) && (min === null || t < min)) min = t;
  }
  return min === null ? null : new Date(min);
}
function vaultStart(ctx) {
  const candidates = [];
  if (ctx.settings && ctx.settings.vaultStart) candidates.push(ctx.settings.vaultStart);
  if (ctx.app && ctx.app.vaultStart) candidates.push(ctx.app.vaultStart);
  for (const r of ctx.records || []) candidates.push(r.created);
  for (const entry of wordEntries(ctx)) candidates.push(parseDay(entry.date));
  for (const entry of activityEntries(ctx)) candidates.push(parseDay(entry.date));
  return earliestDate(candidates) || addDays(startOfDay(nowDate(ctx)), -365);
}

/* 类型中文名（activity 类型占比 / 各类型活跃时段共用） */
const TYPE_LABELS = [
  ['Note', '笔记'], ['Task', '任务'], ['Project', '项目'], ['Info', '剪藏'], ['Area', '领域'], ['other', '其他'],
];
function recordTypeCounts(ctx) {
  const counts = new Map(TYPE_LABELS.map(([key]) => [key, 0]));
  for (const r of ctx.records || []) {
    if (counts.has(r.type)) counts.set(r.type, counts.get(r.type) + 1);
  }
  return counts;
}
/** 活跃类型占比：优先真实 activityByType / activityTypes，缺失时按文档数量近似。 */
function activityTypeShares(ctx, win) {
  const app = ctx.app || {};
  const fixed = TYPE_LABELS;
  let exact = null;
  if (app.activityTypes && typeof app.activityTypes === 'object' && !Array.isArray(app.activityTypes)) {
    exact = fixed.map(([key]) => Number(app.activityTypes[key]) || 0);
  } else if (app.activityByType && typeof app.activityByType === 'object') {
    exact = fixed.slice(0, -1).map(([key]) => {
      const days = app.activityByType[key] || {};
      let total = 0;
      for (const [date, hours] of Object.entries(days)) {
        if (win && !inWindow(parseDay(date), win)) continue;
        total += hours && typeof hours === 'object' ? Object.values(hours).reduce((a, b) => a + (Number(b) || 0), 0) : Number(hours) || 0;
      }
      return total;
    });
    exact.push(0);
  }
  const totalMinutes = activityEntries(ctx).reduce((sum, e) => sum + (!win || inWindow(parseDay(e.date), win) ? e.value : 0), 0);
  let values = exact;
  let approximated = false;
  if (!values || values.every(v => !v)) {
    approximated = true;
    const counts = recordTypeCounts(ctx);
    const sum = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
    values = fixed.map(([key]) => Math.round(totalMinutes * ((counts.get(key) || 0) / sum)));
    const typedSum = values.slice(0, -1).reduce((a, b) => a + b, 0);
    values[values.length - 1] = Math.max(0, totalMinutes - typedSum);
  }
  const rows = fixed.map(([key, name], i) => ({ key, name, value: values[i] || 0, pct: totalMinutes ? Math.round(((values[i] || 0) / totalMinutes) * 100) : 0 }));
  return { rows: rows.filter(r => r.value > 0).sort((a, b) => b.value - a.value), totalMinutes, approximated };
}

/** demo 的月历骨架：周一开头，补前置空白与尾部空格。 */
function calendarGrid(ctx, year, month, valueFn, opts = {}) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // 周一=0
  const count = daysInMonth(year, month);
  const today = startOfDay(nowDate(ctx));
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push({ placeholder: true });
  for (let d = 1; d <= count; d++) {
    const date = new Date(year, month, d);
    const future = date > today;
    cells.push({ date, day: d, future, isToday: diffDays(date, today) === 0, ...(valueFn ? valueFn(date, d) : {}) });
  }
  while (cells.length % 7 !== 0) cells.push({ placeholder: true });
  return { cells, offset, count };
}
function weekdaysHeader() {
  return h('div', { class: 'flow-word-weekdays' }, WEEKDAYS.map(w => h('span', { text: w })));
}
function monthNav(ctx, ariaPrev, ariaReset, ariaNext, label, onPrev, onReset, onNext, resetCurrent) {
  return h('div', { class: 'flow-word-navigation' },
    iconNav(ariaPrev, '‹', onPrev),
    iconNav(ariaReset, label, onReset, resetCurrent),
    iconNav(ariaNext, '›', onNext, resetCurrent));
}

/** 柱图：支持负值 / 无记录 / 自定义标签（demo flow-word-chart 同款）。 */
function signedBarsChart(items, opts = {}) {
  const values = items.map(it => Number(it.value) || 0);
  const hasData = items.map(it => it.hasData !== false);
  const dataValues = values.filter((v, i) => hasData[i]);
  const max = Math.max(0, ...dataValues);
  const min = Math.min(0, ...dataValues);
  if (!dataValues.length || (!max && !min)) {
    return h('div', { class: 'flow-word-chart' }, h('div', { class: 'flow-word-axis' }), h('div', { class: 'flow-word-plot' },
      h('div', { class: 'flow-word-no-record', style: 'position:static;transform:none;padding:24px 0;text-align:center', text: '这段时间没有记录' })));
  }
  const positiveOnly = min >= 0;
  let maxTop, minTop, step;
  if (positiveOnly) {
    maxTop = niceAxisTop(max, true);
    minTop = 0;
    step = maxTop / 4;
  } else {
    const stepCandidate = niceStep(Math.max(max, Math.abs(min)) / 3);
    step = stepCandidate;
    maxTop = max > 0 ? Math.ceil(max / step) * step : 0;
    minTop = min < 0 ? Math.ceil(Math.abs(min) / step) * step : 0;
  }
  const span = Math.max(1, maxTop + minTop);
  const zero = (maxTop / span) * 100;
  const ticks = positiveOnly
    ? [maxTop, maxTop * 0.75, maxTop * 0.5, maxTop * 0.25, 0]
    : [maxTop, maxTop / 2, 0, -minTop];
  const labels = items.map((it, i) => (it.label !== undefined ? it.label : ''));
  const axisChars = Math.max(2, ...ticks.map(t => String(fmtNum(t)).length));
  const axis = h('div', { class: 'flow-word-axis', style: { '--flow-word-axis-chars': String(axisChars) } },
    ticks.map((t, i) => h('span', {
      text: t < 0 ? '-' + fmtNum(Math.abs(t)) : fmtNum(t),
      style: i === 0 ? { top: '0%' } : i === ticks.length - 1 ? { bottom: '0' } : { top: `${((maxTop - t) / span) * 100}%`, transform: 'translateY(-50%)' },
    })));
  let maxIdx = -1;
  dataValues.forEach((v, i) => { if (v > 0 && (maxIdx < 0 || v > values[maxIdx])) maxIdx = i; });
  const plot = h('div', { class: 'flow-word-plot', style: { '--word-zero': `${zero}%`, '--word-columns': String(items.length) } },
    [0.25, 0.5, 0.75].map(e => h('div', { class: 'flow-word-gridline', style: { top: `${e * 100}%` }, 'aria-hidden': 'true' })),
    items.map((it, i) => {
      const value = values[i];
      const isData = hasData[i];
      const strong = i === maxIdx && value > 0;
      const height = (Math.abs(value) / span) * 100;
      const bar = !isData ? null : value === 0
        ? h('div', { class: 'flow-word-bar flow-bar-col is-zero', style: { top: `${zero}%`, height: '2px' } })
        : h('div', { class: 'flow-word-bar flow-bar-col ' + (value < 0 ? 'is-negative' : strong ? 'is-strong' : 'is-muted'), style: { top: value < 0 ? `${zero}%` : `${zero - height}%`, height: `${Math.max(0.6, height)}%` } });
      const title = it.title || labels[i];
      const valueText = it.valueText || (isData ? `${fmtSigned(value)}${opts.unit ? ' ' + opts.unit : ''}` : '无记录');
      const tooltip = h('div', { class: 'flow-word-bar-tooltip', role: 'tooltip' }, h('div', { text: title }), h('div', { text: valueText }));
      return h('div', { class: 'flow-word-bar-slot', role: 'img', 'aria-label': `${title} ${valueText}`, title: `${title} ${valueText}`, tabindex: strong ? '0' : '-1' },
        tooltip,
        bar,
        strong ? h('span', {
          class: 'flow-word-bar-flag' + (i === 0 ? ' is-edge-start' : i === items.length - 1 ? ' is-edge-end' : ''),
          style: { '--flow-bar-flag-at': `${height}%` },
          text: `${fmtNum(value)} ${opts.unit || ''}`,
        }) : null,
        h('span', { class: ['flow-word-bar-label', strong ? 'is-highlighted' : ''], text: labels[i] }));
    }));
  return h('div', { class: 'flow-word-chart', role: 'img', 'aria-label': opts.ariaLabel || '柱图' }, axis, plot);
}
function niceStep(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const base = Math.pow(10, Math.floor(Math.log10(value)));
  const frac = value / base;
  const nice = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(f => f >= frac) || 10;
  return nice * base;
}

module.exports = {
  DAY, WEEKDAYS, SUBVIEWS, ICONS, HELP,
  nowDate, startOfDay, addDays, diffDays, parseDay, dayKeyOf, inWindow,
  fmtSigned, fmtMinutes, fmtHoursFromMinutes, fmtDuration, ratio, pct, dateCN, shortCN, weekdayCN, dayOfYear, daysInYear, daysInMonth,
  helpIcon, rangeSwitch, timeSwitch, rangeWindow, bucketPlan, bucketSeries, trendBars,
  bigValue, deltaBlock, tickBar, tickRuler, ratioBlock, metricCard, sectionCard,
  curveMini, cellsMini, gauge, hourDial, rankRows, iconNav,
  wordEntries, activityEntries, activityDayMap, activityHourBuckets, focusSessions, checksIn,
  habitEligible, habitChecks, habitCurrentStreak, habitLongestStreak, habitLastCheck, earliestDate, vaultStart,
  TYPE_LABELS, recordTypeCounts, activityTypeShares,
  calendarGrid, weekdaysHeader, monthNav, signedBarsChart, niceStep,
};
