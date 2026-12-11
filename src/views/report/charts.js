'use strict';
/*
 * src/views/report/charts.js — 报表里复用的图表（柱图 / 曲线 / 年热力图 / 饼图）。
 *
 * DOM 结构与 demo 一致（design/dom/report-*.html），样式来自 src/styles/imported.css。
 * 这些 helper 也被 overview.js / time.js / areas.js 复用，新增能力一律用可选参数，
 * 保持旧的调用签名（barsChart(buckets,{unit})、pieChart(items,{unit})）仍然有效。
 */
const { h, svg, shortMD, dayKey, fmtNum } = require('../../ui/dom');

const DAY = 86400000;

/* ------------------------------------------------------------------ */
/* 数值/日期小工具                                                      */
/* ------------------------------------------------------------------ */

/** 轴上限：step 取 1/2/2.5/5×10^k 的「好看数字」，轴顶 = 4*step（demo 的 Uf）。 */
function niceAxisTop(max, allowFraction = true) {
  if (!Number.isFinite(max) || max <= 0) return 4;
  const quarter = max / 4;
  if (allowFraction && quarter <= 1) return 4;
  const base = Math.pow(10, Math.floor(Math.log10(quarter)));
  // demo 的 Uf：允许小数刻度时 base<10 用整数档，否则带 1.5/2.5
  const steps = allowFraction
    ? (base < 10 ? [1, 2, 3, 4, 5, 6, 8, 10] : [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10])
    : [1, 2, 2.5, 5, 10];
  const candidates = steps.map(f => f * base);
  const step = candidates.find(s => s >= quarter) || candidates[candidates.length - 1];
  return 4 * step;
}

const mdLabel = d => `${d.getMonth() + 1}/${d.getDate()}`;
const ymdLabel = d => (d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : mdLabel(d));

function dayStart(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

/* ------------------------------------------------------------------ */
/* 柱图：.flow-word-chart（demo「新增文档 / 新增任务」同款）              */
/* ------------------------------------------------------------------ */

/**
 * barsChart(buckets, opts)
 *   buckets: [{ value, label?, tooltipLabel?, start?, end? }]
 *   opts:    unit, prefix('新增'), highlightIndex, highlightLabel, labels[], tooltipLabels[],
 *            ariaLabel, strongIndex（旧名）, hideAxisLabels?
 */
function barsChart(buckets, opts = {}) {
  const unit = opts.unit || '篇';
  const prefix = opts.prefix || '新增';
  const values = buckets.map(b => Math.max(0, Number(b.value) || 0));
  const rawMax = values.length ? Math.max(...values) : 0;
  const axisTop = niceAxisTop(rawMax, true);
  const tickValues = [axisTop, axisTop * 0.75, axisTop * 0.5, axisTop * 0.25, 0];
  const fmtTick = t => (Number.isInteger(t)
    ? fmtNum(t)
    : t.toLocaleString('zh-CN', { maximumFractionDigits: 1 }));
  const ticks = tickValues.map(fmtTick);
  const axisChars = Math.max(1, ...ticks.map(t => String(t).length));
  const fallbackHi = values.reduce((best, v, i) => (v > (values[best] ?? -1) ? i : best), 0);
  const strongIndex = opts.strongIndex !== undefined ? opts.strongIndex
    : (opts.highlightIndex !== undefined ? opts.highlightIndex : fallbackHi);
  const hi = strongIndex >= 0 && (values[strongIndex] || 0) > 0 ? strongIndex : -1;
  const highlightLabel = opts.highlightLabel || (hi >= 0 ? `${fmtNum(values[hi])} ${unit}` : '');
  const axis = h('div', { class: 'flow-word-axis', style: { '--flow-word-axis-chars': String(axisChars) } },
    ticks.map((t, i) => h('span', {
      text: t,
      style: i === 0 ? { top: '0%' } : i === 4 ? { bottom: '0' } : { top: `${i * 25}%`, transform: 'translateY(-50%)' },
    })));
  const asDate = key => new Date(String(key).slice(0, 10) + 'T12:00:00');
  // 没传 labels 时自动选标签：跨月的大桶（如「每月」）用「N月」，否则用日期。
  const autoLabel = b => {
    if (b.label !== undefined) return b.label;
    if (b.start) {
      const start = asDate(b.start);
      const end = b.end ? asDate(b.end) : start;
      const span = Math.round((end - start) / DAY) + 1;
      if (span >= 25) return `${start.getMonth() + 1}月`;
      return shortMD(start);
    }
    return '';
  };
  const rangeText = b => {
    if (b.start && b.end) return `${shortMD(asDate(b.start))} – ${shortMD(asDate(b.end))}`;
    return b.tooltipLabel || b.label || '';
  };
  // 柱子多时自动隔几根隐藏轴标签（demo：19 根柱只显示 1/5、1/9、1/13…）
  const hideStep = buckets.length > 12 ? Math.ceil(buckets.length / 12) : 1;
  const plot = h('div', { class: 'flow-word-plot', style: { '--word-zero': '100%', '--word-columns': String(buckets.length) } },
    [0.25, 0.5, 0.75, 1].map(e => h('div', { class: 'flow-word-gridline', style: { top: `${(1 - e) * 100}%` }, 'aria-hidden': 'true' })),
    buckets.map((b, i) => {
      const value = values[i];
      const pct = axisTop ? (value / axisTop) * 100 : 0;
      const top = 100 - pct;
      const isStrong = i === hi;
      const tone = value === 0 ? 'is-zero' : isStrong ? 'is-strong' : (hi >= 0 ? 'is-muted' : 'is-fill');
      const label = (opts.labels && opts.labels[i] !== undefined) ? opts.labels[i] : autoLabel(b);
      const tooltipTail = `${prefix} ${fmtNum(value)} ${unit}`;
      const tooltip = opts.tooltipLabels && opts.tooltipLabels[i] ? `${opts.tooltipLabels[i]}：${tooltipTail}` : `${rangeText(b)}：${tooltipTail}`;
      const hidden = (opts.hideAxisLabels && opts.hideAxisLabels[i]) || (hideStep > 1 && i % hideStep !== 0);
      return h('div', { class: 'flow-word-bar-slot', role: 'img', 'aria-label': tooltip, title: tooltip, tabindex: isStrong ? '0' : '-1' },
        h('span', { class: 'flow-word-bar-tooltip', role: 'tooltip', text: tooltip }),
        h('div', { class: ['flow-word-bar', 'flow-bar-col', tone], style: { top: `${top}%`, height: `${pct}%` } }),
        isStrong ? h('span', { class: 'flow-word-bar-flag', style: { '--flow-bar-flag-at': `${pct}%` }, 'aria-hidden': 'true', text: highlightLabel }) : null,
        h('span', { class: ['flow-word-bar-label', isStrong ? 'is-highlighted' : '', hidden ? 'is-axis-hidden' : ''], text: label }));
    }));
  return h('div', { class: 'flow-word-chart', role: 'img', 'aria-label': opts.ariaLabel || `新增统计柱图，共 ${buckets.length} 栏` }, axis, plot);
}

/** 把按天数据切成若干桶（30 天柱图 = 5 桶×6 天）。 */
function bucketDays(days, bucketCount = 5) {
  if (!days.length) return [];
  const size = Math.max(1, Math.ceil(days.length / bucketCount));
  const out = [];
  for (let i = 0; i < days.length; i += size) {
    const slice = days.slice(i, i + size);
    out.push({ start: slice[0].date, end: slice[slice.length - 1].date, value: slice.reduce((a, b) => a + b.value, 0) });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 曲线图：.flow-dash-curve（demo「新建与完成 / 最近关联」同款）          */
/* ------------------------------------------------------------------ */

/**
 * curveChart(opts)
 *   values, reference?, labels?, ends:{start,end}, endDot?, grow?, hoverable?,
 *   viewBoxW(240), viewBoxH(78), shape('linear'|'smooth')
 */
function curveChart(opts = {}) {
  const W = opts.viewBoxW || 240;
  const H = opts.viewBoxH || 78;
  const pad = 3;
  const baseline = H - pad;
  const values = (opts.values || []).map(v => Math.max(0, Number(v) || 0));
  const reference = Array.isArray(opts.reference) ? opts.reference.map(v => Math.max(0, Number(v) || 0)) : null;
  const peak = Math.max(
    opts.minPeak || 1,
    ...values.filter(v => v > 0),
    ...(reference || []).filter(v => v > 0),
  );
  const n = values.length;
  const xAt = i => (n <= 1 ? W : (i * W) / (n - 1));
  const yAt = v => baseline - ((baseline - pad) * v) / peak;
  const lineD = arr => {
    if (!arr || arr.length < 2) return '';
    const pts = arr.map((v, i) => [xAt(i), yAt(v)]);
    if (opts.shape === 'smooth' && pts.length > 2) {
      let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        const mx = (p[0] + q[0]) / 2;
        d += `C${mx.toFixed(2)},${p[1].toFixed(2)} ${mx.toFixed(2)},${q[1].toFixed(2)} ${q[0].toFixed(2)},${q[1].toFixed(2)}`;
      }
      return d;
    }
    return pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join('');
  };
  const mainD = lineD(values);
  const refD = reference ? lineD(reference) : '';
  const areaD = mainD
    ? `${mainD}L${W.toFixed(2)},${baseline.toFixed(2)}L0,${baseline.toFixed(2)}Z`
    : '';
  const hasMain = n >= 2 && values.some(v => v > 0);
  const lastX = n ? xAt(n - 1).toFixed(2) : '0';
  const lastY = n ? yAt(values[n - 1]).toFixed(2) : String(baseline);
  const cls = ['flow-dash-curve', opts.hoverable ? 'is-hoverable' : '', opts.grow ? 'is-grow' : ''].filter(Boolean).join(' ');
  return h('div', { class: cls },
    h('div', { class: 'flow-dash-curve-plot' },
      opts.hoverable ? h('div', { class: 'flow-dash-curve-guide', 'aria-hidden': 'true' }) : null,
      svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
        `<line class="flow-dash-curve-baseline" x1="0" y1="${baseline}" x2="${W}" y2="${baseline}"></line>` +
        (reference ? `<path class="flow-dash-curve-line is-reference" d="${refD}"></path>` : '') +
        `<path class="flow-dash-curve-area" d="${areaD}"></path>` +
        `<path class="flow-dash-curve-line${hasMain ? '' : ' is-flat'}" d="${hasMain ? mainD : `M0,${baseline}L${W},${baseline}`}"></path>` +
        (opts.endDot !== false && hasMain ? `<circle class="flow-dash-curve-dot" cx="${lastX}" cy="${lastY}"></circle>` : '') +
        `</svg>`)),
    opts.ends
      ? h('div', { class: 'flow-dash-curve-ends' },
        h('span', { text: opts.ends.start || '' }),
        h('span', { text: opts.ends.end || '' }))
      : null);
}

/* ------------------------------------------------------------------ */
/* 年度热力图：.flow-year-heatmap（demo 同款，含 footer / 图例 / 年份导航）*/
/* ------------------------------------------------------------------ */

/** demo 的分档阈值：按全年非零天数的 25/50/75 分位。 */
function heatBreakpoints(countMap) {
  const nz = [...countMap.values()].filter(v => v > 0).sort((a, b) => a - b);
  if (!nz.length) return [1, 1, 1];
  const q = p => nz[Math.min(nz.length - 1, Math.floor(p * (nz.length - 1)))];
  return [q(0.25), q(0.5), q(0.75)];
}

function heatLevel(count, bp) {
  if (count <= 0) return 0;
  if (count <= bp[0]) return 1;
  if (count <= bp[1]) return 2;
  if (count <= bp[2]) return 3;
  return 4;
}

/* ------------------------------------------------------------------ */
/* 热力图悬浮提示：demo 的 .flow-core-help-popover（桌面 hover 用）       */
/* ------------------------------------------------------------------ */
function attachHeatPopover(grid) {
  if (!grid || typeof document === 'undefined' || !grid.addEventListener) return;
  let popover = null;
  let current = null;
  const hide = () => {
    current = null;
    if (popover) { popover.remove(); popover = null; }
  };
  const show = (cell) => {
    const text = cell.getAttribute('aria-label') || cell.getAttribute('title') || '';
    if (!text) return hide();
    if (!popover) {
      popover = document.createElement('div');
      popover.className = 'flow-core-help-popover';
      document.body.appendChild(popover);
    }
    popover.textContent = text;
    const r = cell.getBoundingClientRect();
    const width = popover.offsetWidth || 0;
    const height = popover.offsetHeight || 0;
    const left = Math.max(4, Math.min(Math.round(r.left + r.width / 2 - width / 2), window.innerWidth - width - 4));
    let top = Math.round(r.top - height - 8);
    if (top < 4) top = Math.round(r.bottom + 8);
    popover.style.left = left + 'px';
    popover.style.top = top + 'px';
    current = cell;
  };
  grid.addEventListener('mouseover', (e) => {
    const target = e.target && e.target.closest ? e.target.closest('.flow-heat-cell') : null;
    if (!target || target.classList.contains('is-empty')) return hide();
    if (target === current) return;
    show(target);
  });
  grid.addEventListener('mouseleave', hide);
  grid.addEventListener('mouseout', (e) => { if (!e.relatedTarget) hide(); });
}

/**
 * yearHeatmap(records, opts)
 *   getDay(r), title, year, minYear, currentYear, noun('任务'), unit('个'),
 *   counts(Map<'YYYY-MM-DD',n>), onYearChange(y) 或 onPrev/onNext/onToday
 */
function yearHeatmap(records, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const currentYear = opts.currentYear || now.getFullYear();
  const year = Number(opts.year) || currentYear;
  const noun = opts.noun || '任务';
  const unit = opts.unit || '个';
  const title = opts.title || '创建热力图';
  const countMap = opts.counts instanceof Map ? opts.counts : (() => {
    const map = new Map();
    const getDay = opts.getDay || (r => new Date(r.created));
    for (const r of records || []) {
      const d = getDay(r);
      if (!d || Number.isNaN(d.getTime())) continue;
      const key = dayKey(d);
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  })();
  const inYear = (key) => String(key).startsWith(String(year) + '-');
  const yearSum = [...countMap.entries()].filter(([k]) => inYear(k)).reduce((a, [, n]) => a + n, 0);
  const yearCounts = new Map([...countMap.entries()].filter(([k]) => inYear(k)));
  const bp = opts.breakpoints || heatBreakpoints(yearCounts);

  const start = new Date(year, 0, 1);
  const startOffset = (start.getDay() + 6) % 7; // 周一 = 0
  const daysInYear = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;
  const totalCells = Math.ceil((startOffset + daysInYear) / 7) * 7;
  const columns = totalCells / 7;
  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const dayIndex = i - startOffset;
    if (dayIndex < 0 || dayIndex >= daysInYear) {
      cells.push(h('div', { class: 'flow-heat-cell is-heat-0 flow-heatmap-day is-empty' }));
      continue;
    }
    const d = new Date(year, 0, 1 + dayIndex);
    const key = dayKey(d);
    const count = yearCounts.get(key) || 0;
    const level = heatLevel(count, bp);
    const label = count > 0 ? `${key} · 新建 ${fmtNum(count)} ${unit}${noun}` : `${key} · 无新增${noun}`;
    cells.push(h('div', {
      class: `flow-heat-cell is-heat-${level} flow-heatmap-day level-${level}`,
      role: 'img', 'aria-label': label, title: label,
      tabindex: count > 0 ? '0' : '-1', 'data-tooltip-position': 'top',
    }));
  }
  const months = [];
  for (let m = 0; m < 12; m++) {
    const first = new Date(year, m, 1);
    const doy = Math.round((first - start) / DAY);
    const col = Math.floor((startOffset + doy) / 7) + 1;
    months.push(h('div', { class: 'flow-year-heatmap-month', style: { 'grid-column': `${col} / span 4` }, text: `${m + 1}月` }));
  }
  const weekdays = ['一', '', '三', '', '五', '', ''].map(t => h('div', { text: t }));
  const nav = (dir, label, disabled, onClick) => h('button', {
    class: 'flow-word-nav', type: 'button', 'aria-label': label,
    disabled: disabled ? '' : null, text: dir, onClick,
  });
  const go = delta => {
    const next = Math.max(opts.minYear || 1970, Math.min(currentYear, year + delta));
    if (next === year) return;
    if (opts.onPrev && delta < 0) return opts.onPrev(next);
    if (opts.onNext && delta > 0) return opts.onNext(next);
    if (opts.onYearChange) opts.onYearChange(next);
  };
  const gridMin = 12 * columns + 2 * Math.max(0, columns - 1);
  const legend = h('div', { class: 'flow-year-heatmap-legend' },
    h('span', { text: '少' }),
    [0, 1, 2, 3, 4].map(n => h('span', { class: `flow-heat-cell is-heat-${n} flow-heatmap-day level-${n}` })),
    h('span', { text: '多' }));
  return h('div', { class: 'flow-card is-section flow-core-report-section' },
    h('div', { class: 'flow-core-report-section-head' },
      h('div', {}, h('div', { class: 'flow-core-report-section-title flow-title-3', text: title })),
      h('div', { class: 'flow-heatmap-year-navigator flow-word-navigation' },
        nav('‹', '上一年', year <= (opts.minYear || 0), () => go(-1)),
        h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': '回到今年', 'aria-current': year === currentYear ? 'date' : null, text: '今年', onClick: () => (opts.onToday ? opts.onToday() : opts.onYearChange && opts.onYearChange(currentYear)) }),
        nav('›', '下一年', year >= currentYear, () => go(1)))),
    h('div', { class: 'flow-year-heatmap', style: { '--flow-year-heatmap-columns': String(columns), '--flow-year-heatmap-grid-min': `${gridMin}px` } },
      h('div', { class: 'flow-year-heatmap-months' }, months),
      h('div', { class: 'flow-year-heatmap-body' },
        h('div', { class: 'flow-year-heatmap-weekdays' }, weekdays),
        (() => { const grid = h('div', { class: 'flow-year-heatmap-grid' }, cells); attachHeatPopover(grid); return grid; })()),
      h('div', { class: 'flow-year-heatmap-footer' },
        h('div', { class: 'flow-year-heatmap-summary', text: `${year} 年共创建 ${fmtNum(yearSum)} ${unit}${noun}` }),
        legend)));
}

/* ------------------------------------------------------------------ */
/* 饼图：.flow-dash-pie（demo「各类型字数」同款）                        */
/* ------------------------------------------------------------------ */

/**
 * pieChart(items, opts)
 *   items: [{ label, value, count?, tone?, percent? }]
 *   opts:  unit('字'), noun('篇'), onSelect(label)
 */
function pieChart(items, opts = {}) {
  const list = (items || []).filter(it => Number(it.value) > 0);
  const total = list.reduce((a, b) => a + (Number(b.value) || 0), 0) || 1;
  const unit = opts.unit || '字';
  const noun = opts.noun || '篇';
  const toneOf = (it, i) => it.tone || (i % 8) + 1;
  const pctOf = it => it.percent || `${((Number(it.value) || 0) / total * 100).toFixed(1)}%`;
  const legend = [];
  let angle = 0;
  const slices = [];
  list.forEach((it, i) => {
    const frac = (Number(it.value) || 0) / total;
    const a0 = (angle * Math.PI) / 180 - Math.PI / 2;
    const a1 = ((angle + frac * 360) * Math.PI) / 180 - Math.PI / 2;
    const p = a => [50 + 50 * Math.cos(a), 50 + 50 * Math.sin(a)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    const large = frac * 360 > 180 ? 1 : 0;
    const title = `${it.label}：${fmtNum(it.count)} ${noun}，${fmtNum(it.value)} ${unit}，占 ${pctOf(it)}`;
    slices.push(`<path d="M50,50 L${x0.toFixed(2)},${y0.toFixed(2)} A50,50 0 ${large},1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" class="flow-dash-pie-slice is-tone-${toneOf(it, i)}"><title>${title}</title></path>`);
    legend.push(h('div', {
      class: 'flow-dash-pie-key is-clickable', title, role: 'button', tabindex: '0',
      'aria-label': `打开 ${it.label} 对应的 Base 视图`,
      onClick: () => { if (opts.onSelect) opts.onSelect(it.label); },
    },
      h('i', { class: `is-tone-${toneOf(it, i)}` }),
      h('span', { class: 'flow-dash-pie-name', text: it.label }),
      h('span', { class: 'flow-dash-pie-value', text: pctOf(it) })));
    angle += frac * 360;
  });
  const ariaLabel = list.length
    ? list.map(it => `${it.label} ${pctOf(it)}`).join('，')
    : '暂无数据';
  const figure = list.length
    ? svg(`<svg class="flow-dash-pie-figure" viewBox="0 0 100 100" role="img" aria-label="${ariaLabel}">${slices.join('')}</svg>`)
    : svg(`<svg class="flow-dash-pie-figure" viewBox="0 0 100 100" role="img" aria-label="暂无数据"><circle cx="50" cy="50" r="50" class="flow-dash-pie-slice is-tone-0 is-blank"></circle></svg>`);
  return h('div', { class: 'flow-dash-pie' },
    figure,
    h('div', { class: 'flow-dash-pie-legend' }, legend));
}

/* ------------------------------------------------------------------ */
/* 双折线（旧 API：新建 / 完成示意图）                                   */
/* ------------------------------------------------------------------ */

function dualLine(series, labels) {
  const W = 240, H = 64, pad = 4;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const step = W / Math.max(1, series[0].values.length - 1);
  const toPath = values => {
    const pts = values.map((v, i) => [step * i, H - pad - (H - pad * 2) * (v / max)]);
    return pts.map((p, i) => (i === 0 ? `M ${p[0].toFixed(2)} ${p[1].toFixed(2)}` : `L ${p[0].toFixed(2)} ${p[1].toFixed(2)}`)).join(' ');
  };
  const paths = series.map((s, i) => `<path class="flow-dash-curve-line${i ? ' is-secondary' : ''}" d="${toPath(s.values)}"></path>`).join('');
  return h('div', { class: 'flow-dash-curve' },
    h('div', { class: 'flow-dash-curve-plot' },
      svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><line class="flow-dash-curve-baseline" x1="0" x2="${W}" y1="${H - pad}" y2="${H - pad}"></line>${paths}</svg>`)),
    h('div', { class: 'flow-dash-curve-ends' }, h('span', { text: labels[0] }), h('span', { text: labels[1] })));
}

module.exports = {
  barsChart, bucketDays, yearHeatmap, pieChart, dualLine, curveChart,
  niceAxisTop, heatBreakpoints, heatLevel, DAY, dayStart, ymdLabel,
};
