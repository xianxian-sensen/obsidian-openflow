'use strict';
/*
 * src/views/report/charts.js — 报表里复用的图表（柱图 / 折线 / 年热力图 / 饼图）。
 * 结构照抄 demo 的 DOM，样式来自 src/styles/imported.css。
 */
const { h, svg, shortMD, dayKey, fmtNum } = require('../../ui/dom');
const vm = require('../../ui/vm');

const DAY = 86400000;

/** 柱图：.flow-word-chart（demo 的「新增文档」同款） */
function barsChart(buckets, opts = {}) {
  const { unit = '篇', strongIndex } = opts;
  const max = Math.max(1, ...buckets.map(b => b.value));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => s * 4 >= max) || 500;
  const axisMax = step * 4;
  const ticks = [4, 3, 2, 1, 0].map(k => String(k * step));
  const maxIdx = strongIndex !== undefined ? strongIndex : buckets.reduce((best, b, i) => (b.value > buckets[best].value ? i : best), 0);
  const fmtRange = b => `${shortMD(new Date(b.start + 'T12:00:00'))} – ${shortMD(new Date(b.end + 'T12:00:00'))}`;
  const axis = h('div', { class: 'flow-word-axis', style: { '--flow-word-axis-chars': '2' } },
    ticks.map((t, i) => h('span', { text: t, style: i === 0 ? 'top:0' : i === 4 ? 'bottom:0' : `top:${i * 25}%;transform:translateY(-50%)` })));
  const plot = h('div', { class: 'flow-word-plot', style: { '--word-zero': '100%', '--word-columns': String(buckets.length) } },
    [0, 1, 2, 3].map(i => h('div', { class: 'flow-word-gridline', style: { top: `${i * 25}%` }, 'aria-hidden': 'true' })),
    buckets.map((b, i) => {
      const strong = i === maxIdx;
      const height = Math.max(2, Math.round((b.value / axisMax) * 100));
      const text = `${fmtRange(b)}：新增 ${b.value} ${unit}`;
      return h('div', { class: 'flow-word-bar-slot', title: text },
        h('span', { class: 'flow-word-bar-tooltip', role: 'tooltip', text }),
        strong ? h('span', { class: 'flow-word-bar-flag', style: { '--flow-bar-flag-at': `${height}%` }, text: `${b.value} ${unit}` }) : null,
        h('div', { class: ['flow-word-bar', 'flow-bar-col', strong ? 'is-strong' : 'is-muted'], style: { top: `${100 - height}%`, height: `${height}%` } }),
        h('span', { class: ['flow-word-bar-label', strong ? 'is-highlighted' : ''], text: shortMD(new Date(b.start + 'T12:00:00')) }));
    }));
  return h('div', { class: 'flow-word-chart' }, axis, plot);
}

/** 把按天数据切成 5-6 天的桶（和 demo 的 30 天柱图一致） */
function bucketDays(days, bucketCount = 5) {
  const size = Math.max(1, Math.ceil(days.length / bucketCount));
  const out = [];
  for (let i = 0; i < days.length; i += size) {
    const slice = days.slice(i, i + size);
    out.push({ start: slice[0].date, end: slice[slice.length - 1].date, value: slice.reduce((a, b) => a + b.value, 0) });
  }
  return out;
}

/** 年度热力图（demo：flow-year-heatmap） */
function yearHeatmap(records, opts = {}) {
  const { getDay, year = new Date().getFullYear(), title = '创建热力图', onPrev, onNext, onToday } = opts;
  const isThisYear = year === new Date().getFullYear();
  const counts = new Map();
  for (const r of records) {
    const d = getDay(r);
    if (!d) continue;
    const key = dayKey(d);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const max = Math.max(1, ...counts.values());
  const start = new Date(year, 0, 1);
  const startOffset = (start.getDay() + 6) % 7; // 周一=0
  const cells = [];
  for (let i = 0; i < 53 * 7; i++) {
    const d = new Date(year, 0, 1 + i - startOffset);
    const inYear = d.getFullYear() === year;
    const count = inYear ? (counts.get(dayKey(d)) || 0) : 0;
    const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / max) * 4));
    cells.push(h('div', {
      class: `flow-heat-cell is-heat-${inYear ? level : 0} flow-heatmap-day${inYear ? '' : ' is-empty'}`,
      title: inYear ? `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${count} 项` : '',
    }));
  }
  const months = [];
  for (let m = 0; m < 12; m++) {
    const first = new Date(year, m, 1);
    const col = Math.floor(((first - start) / DAY + startOffset) / 7) + 1;
    months.push(h('div', { class: 'flow-year-heatmap-month', style: { 'grid-column': `${col} / span 4` }, text: `${m + 1}月` }));
  }
  const weekdays = ['一', '', '三', '', '五', '', ''].map(t => h('div', { text: t }));
  return h('div', { class: 'flow-card is-section flow-core-report-section' },
    h('div', { class: 'flow-core-report-section-head' },
      h('div', {}, h('div', { class: 'flow-core-report-section-title flow-title-3', text: title })),
      h('div', { class: 'flow-heatmap-year-navigator flow-word-navigation' },
        h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': '上一年', text: '‹', onClick: () => onPrev && onPrev() }),
        h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': '回到今年', 'aria-current': isThisYear ? 'date' : null, text: '今年', onClick: () => onToday && onToday() }),
        h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': '下一年', disabled: isThisYear ? '' : null, text: '›', onClick: () => { if (!isThisYear && onNext) onNext(); } }))),
    h('div', { class: 'flow-year-heatmap-label', text: String(year) + ' 年' }),
    h('div', { class: 'flow-year-heatmap', style: { '--flow-year-heatmap-columns': '53', '--flow-year-heatmap-grid-min': '740px' } },
      h('div', { class: 'flow-year-heatmap-months' }, months),
      h('div', { class: 'flow-year-heatmap-body' },
        h('div', { class: 'flow-year-heatmap-weekdays' }, weekdays),
        h('div', { class: 'flow-year-heatmap-grid' }, cells))));
}

/** 饼图 + 图例（demo：flow-dash-pie） */
function pieChart(items, opts = {}) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1;
  const slices = [];
  const legend = [];
  let angle = 0;
  items.forEach((it, i) => {
    const frac = it.value / total;
    const a0 = angle * Math.PI / 180 - Math.PI / 2;
    const a1 = (angle + frac * 360) * Math.PI / 180 - Math.PI / 2;
    const p = a => [50 + 50 * Math.cos(a), 50 + 50 * Math.sin(a)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    const large = frac * 360 > 180 ? 1 : 0;
    if (frac > 0) slices.push(`<path d="M50,50 L${x0.toFixed(2)},${y0.toFixed(2)} A50,50 0 ${large},1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" class="flow-dash-pie-slice is-tone-${(i % 8) + 1}"><title>${it.label}：${it.count} ${opts.unit || '篇'}，占 ${(frac * 100).toFixed(1)}%</title></path>`);
    const pctText = (frac * 100).toFixed(1) + '%';
    legend.push(h('div', { class: 'flow-dash-pie-key is-clickable', role: 'button', tabindex: '0', title: `${it.label}：${it.count} ${opts.unit || '篇'}，占 ${pctText}` },
      h('i', { class: `is-tone-${(i % 8) + 1}` }),
      h('span', { class: 'flow-dash-pie-name', text: it.label }),
      h('span', { class: 'flow-dash-pie-value', text: pctText })));
    angle += frac * 360;
  });
  return h('div', { class: 'flow-dash-pie' },
    svg(`<svg class="flow-dash-pie-figure" viewBox="0 0 100 100" role="img" aria-label="${items.map(i => `${i.label} ${(i.value / total * 100).toFixed(1)}%`).join('，')}">${slices.join('')}</svg>`),
    h('div', { class: 'flow-dash-pie-legend' }, legend));
}

/** 双折线（新建 / 完成）示意图 */
function dualLine(series, labels) {
  const W = 240, H = 64, pad = 4;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const step = W / Math.max(1, series[0].values.length - 1);
  const toPath = values => {
    const pts = values.map((v, i) => [step * i, H - pad - (H - pad * 2) * (v / max)]);
    return pts.map((p, i) => (i === 0 ? `M ${p[0].toFixed(2)} ${p[1].toFixed(2)}` : `L ${p[0].toFixed(2)} ${p[1].toFixed(2)}`)).join(' ');
  };
  const paths = series.map((s, i) => `<path class="flow-dash-curve-line${i ? ' is-secondary' : ''}" d="${toPath(s.values)}"></path>`).join('');
  const last = series[0].values[series[0].values.length - 1] || 0;
  return h('div', { class: 'flow-dash-curve' },
    h('div', { class: 'flow-dash-curve-plot' },
      svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><line class="flow-dash-curve-baseline" x1="0" x2="${W}" y1="${H - pad}" y2="${H - pad}"></line>${paths}</svg>`)),
    h('div', { class: 'flow-dash-curve-ends' }, h('span', { text: labels[0] }), h('span', { text: labels[1] })));
}

module.exports = { barsChart, bucketDays, yearHeatmap, pieChart, dualLine, DAY };
