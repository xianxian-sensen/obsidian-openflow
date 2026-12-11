'use strict';
/** Local-only reports. No synthetic history: file creation time is a snapshot,
 * words are current counts; daily growth requires recorded wordDaily samples.
 * Life curve is elapsed calendar life plus a documented logarithmic time-feel
 * model, never an invented health/productivity score. */
const { ItemView, setIcon } = require('obsidian');
const { dayKey, countdownDays, periodBounds } = require('./model');
const NS = 'http://www.w3.org/2000/svg';
const DAY = 86400000;

/* ------------------------------------------------------------------ */
/* Small DOM helpers. Everything user-derived goes through textContent. */
/* ------------------------------------------------------------------ */
function el(parent, tag, text, cls) { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; parent.appendChild(n); return n; }
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
function safe(p, fn) { return async (...args) => { try { await fn(...args); } catch (e) { p.notify(e.message || String(e)); } }; }
function icon(parent, name, cls) { const n = el(parent, 'span', undefined, cls || 'flow-icon'); setIcon(n, name); return n; }
function iconButton(parent, name, p, fn, label) { const b = el(parent, 'button', undefined, 'flow-iconbtn'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); icon(b, name, 'flow-icon'); b.onclick = safe(p, fn); return b; }
function button(parent, text, p, fn, cls, active) { const b = el(parent, 'button', text, 'flow-btn' + (cls ? ' ' + cls : '') + (active ? ' is-active' : '')); b.type = 'button'; b.onclick = safe(p, fn); return b; }
function navButton(parent, label, iconName, p, fn, active) { const b = el(parent, 'button', undefined, 'flow-rnav-btn' + (active ? ' is-active' : '')); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', active ? 'true' : 'false'); icon(b, iconName, 'flow-rnav-icon'); el(b, 'span', label, 'flow-rnav-text'); b.onclick = safe(p, fn); return b; }
function rangeButton(parent, label, p, fn, active) { const b = el(parent, 'button', label, 'flow-range-btn' + (active ? ' is-active' : '')); b.type = 'button'; b.onclick = safe(p, fn); return b; }
function empty(parent, title, detail, iconName) { const n = el(parent, 'div', undefined, 'flow-empty'); icon(n, iconName || 'sprout', 'flow-empty-icon flow-icon'); el(n, 'strong', title); if (detail) el(n, 'p', detail); return n; }
function card(parent, title, sub, iconName) {
  const box = el(parent, 'section', undefined, 'flow-rcard');
  const head = el(box, 'div', undefined, 'flow-rcard-head');
  const left = el(head, 'div', undefined, 'flow-rcard-titles');
  if (title) el(left, 'h3', title, 'flow-rcard-title');
  if (sub) el(left, 'p', sub, 'flow-muted flow-rcard-sub');
  if (iconName) icon(head, iconName, 'flow-rcard-icon flow-icon');
  return { box, head };
}

/* ------------------------------------------------------------------ */
/* Values and formatting                                               */
/* ------------------------------------------------------------------ */
function stamp(v) { if (!v) return 0; const n = new Date(v).getTime(); return Number.isFinite(n) ? n : 0; }
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function done(r) { return /^(Done|Archived|Cancel)$/i.test(r.status || '') || !!r.fm?.['完成时间']; }
function archived(r) { return /^Archived$/i.test(r.status || ''); }
function pct(n, d) { return d ? Math.round(n / d * 100) : 0; }
function fmtNum(n) { const v = num(n); return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10); }
function fmtMinutes(min) {
  if (!min) return '0 分';
  const m = Math.round(min);
  if (m < 60) return m + ' 分';
  return Math.floor(m / 60) + ' 时 ' + (m % 60) + ' 分';
}
function md(value) {
  const d = value instanceof Date ? value : new Date(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T12:00:00' : value);
  if (Number.isNaN(d.getTime())) return String(value || '');
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}
function weekdayCn(date) { return '日一二三四五六'[date.getDay()]; }
function todayLabel() { const d = new Date(); return md(d) + ' 星期' + weekdayCn(d); }
function localDate(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function dailyDiff(later, earlier) { return Math.round((new Date(later + 'T12:00:00') - new Date(earlier + 'T12:00:00')) / DAY); }
function overdueDays(r) { const end = localDate(r.fm?.['计划结束']); if (!end || done(r)) return 0; const diff = dailyDiff(dayKey(), end); return diff > 0 ? diff : 0; }
function axisMax(v) {
  if (v <= 3) return 3;
  if (v <= 10) return Math.ceil(v / 3) * 3;
  if (v <= 100) return Math.ceil(v / 30) * 30;
  if (v <= 1000) return Math.ceil(v / 300) * 300;
  return Math.ceil(v / 3000) * 3000;
}
function remainLabel(ms) {
  if (ms <= 0) return '0 分';
  const hours = ms / 3600000;
  if (hours < 1) return Math.max(1, Math.ceil(ms / 60000)) + ' 分';
  if (hours < 48) return Math.floor(hours) + ' 小时';
  return Math.floor(hours / 24) + ' 天';
}
function linkTarget(link) { return String(link).replace(/\[\[|\]\]/g, '').split('|')[0].split('#')[0].replace(/\.md$/, '').trim(); }
function relatedOf(area, files) {
  const path = area.path.replace(/\.md$/, '');
  return files.filter(r => r.path !== area.path && r.type && (r.links || []).some(l => { const t = linkTarget(l); return t === path || t === area.name; }));
}
function group(entries, key, value = () => 1) { const m = new Map(); for (const e of entries) { const k = String(key(e) || '未分类'); m.set(k, (m.get(k) || 0) + num(value(e))); } return [...m.entries()].sort((a, b) => b[1] - a[1]); }
function daysBetween(a, b) { return Math.max(1, Math.round(Math.abs(b - a) / DAY)); }
function openFile(p, path) { return p.app.workspace.openLinkText(path, '', false); }
function openNote(p, r) { return openFile(p, r.path); }

/* ------------------------------------------------------------------ */
/* SVG chart helpers                                                   */
/* ------------------------------------------------------------------ */
function mkSvg(parent, W, H, label) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('class', 'flow-chart');
  svg.setAttribute('role', 'img');
  if (label) svg.setAttribute('aria-label', label);
  parent.appendChild(svg);
  return svg;
}
function svgNode(svg, tag, attrs, cls) {
  const n = document.createElementNS(NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (cls) n.setAttribute('class', cls);
  svg.appendChild(n);
  return n;
}
function svgText(svg, x, y, text, cls, anchor) { const t = svgNode(svg, 'text', { x: x, y: y, 'text-anchor': anchor || 'middle' }, cls || 'flow-chart-axis'); t.textContent = String(text); return t; }

function barChart(box, entries, opts) {
  opts = opts || {};
  if (!entries || !entries.length) { empty(box, '该范围没有已记录的数据', '只统计插件记录的真实数据，不会补造历史。', 'bar-chart-2'); return; }
  const W = 680, H = opts.height || 210, ml = 40, mr = 12, mt = 34, mb = 30;
  const svg = mkSvg(box, W, H, opts.title ? opts.title + '：' + entries.map(e => e[0] + ' ' + e[1]).join('，') : '柱状图');
  const values = entries.map(e => num(e[1]));
  const max = opts.yMax || axisMax(Math.max(...values, 1));
  const plotW = W - ml - mr, plotH = H - mt - mb, baseline = mt + plotH;
  for (let i = 0; i <= 3; i++) { const y = mt + plotH * (1 - i / 3); svgNode(svg, 'line', { x1: ml, y1: y, x2: W - mr, y2: y }, 'flow-chart-grid'); svgText(svg, ml - 6, y + 3, Math.round(max * i / 3), 'flow-chart-axis', 'end'); }
  const maxIndex = values.reduce((mi, v, i) => v > values[mi] ? i : mi, 0);
  const step = plotW / entries.length;
  const bw = Math.max(2, Math.min(34, step * 0.62));
  entries.forEach((entry, i) => {
    const v = values[i];
    const x = ml + (i + 0.5) * step, h = Math.max(v > 0 ? 1 : 0, v / max * plotH), y = baseline - h;
    const r = svgNode(svg, 'rect', { x: x - bw / 2, y: y, width: bw, height: Math.max(v > 0 ? 1 : 0, h), rx: 3 }, 'flow-bar' + (i === maxIndex && v > 0 ? ' is-max' : ''));
    const tip = document.createElementNS(NS, 'title'); tip.textContent = entry[0] + '：' + fmtNum(v) + (opts.unit || ''); r.appendChild(tip);
  });
  if (values[maxIndex] > 0 && opts.maxLabel !== false) {
    const text = fmtNum(values[maxIndex]) + (opts.unit || '');
    const w = Math.max(28, String(text).length * 7 + 14);
    const x = Math.min(W - mr - w, Math.max(ml, ml + (maxIndex + 0.5) * step - w / 2));
    const y = Math.max(mt - 2, baseline - values[maxIndex] / max * plotH - 22);
    svgNode(svg, 'rect', { x: x, y: y, width: w, height: 17, rx: 8 }, 'flow-chart-pill');
    svgText(svg, x + w / 2, y + 12, text, 'flow-chart-pill-text');
  }
  const every = Math.max(1, Math.ceil(entries.length / 9));
  entries.forEach((entry, i) => {
    if (i !== 0 && i !== entries.length - 1 && i % every !== 0) return;
    if (i > entries.length - 1 - every / 2 && i !== entries.length - 1) return;
    svgText(svg, ml + (i + 0.5) * step, H - 9, entry[0]);
  });
}

function lineChart(box, spec) {
  const labels = spec.labels || [];
  const series = spec.series || [];
  if (!labels.length || !series.length) { empty(box, '该范围没有已记录的数据', '只统计插件记录的真实数据，不会补造历史。', 'line-chart'); return; }
  const W = 680, H = spec.height || 220, ml = 40, mr = 14, mt = 34, mb = 30;
  const svg = mkSvg(box, W, H, spec.title || '折线图');
  const all = series.flatMap(s => (s.values || []).map(num));
  const max = spec.yMax || axisMax(Math.max(...all, 1));
  const plotW = W - ml - mr, plotH = H - mt - mb, baseline = mt + plotH;
  const divisions = spec.divisions || 3;
  for (let i = 0; i <= divisions; i++) { const y = mt + plotH * (1 - i / divisions); svgNode(svg, 'line', { x1: ml, y1: y, x2: W - mr, y2: y }, 'flow-chart-grid'); svgText(svg, ml - 6, y + 3, Math.round(max * i / divisions), 'flow-chart-axis', 'end'); }
  const xAt = i => labels.length === 1 ? ml + plotW / 2 : ml + i / (labels.length - 1) * plotW;
  const yAt = v => baseline - Math.max(0, Math.min(max, num(v))) / max * plotH;
  series.forEach((s, si) => {
    const pts = (s.values || []).map((v, i) => xAt(i) + ',' + yAt(v));
    if (!pts.length) return;
    if (si === 0 && spec.fillFirst) svgNode(svg, 'polygon', { points: pts.join(' ') + ' ' + xAt(labels.length - 1) + ',' + baseline + ' ' + xAt(0) + ',' + baseline }, 'flow-line-area');
    const line = svgNode(svg, 'polyline', { points: pts.join(' '), fill: 'none' }, 'flow-line' + (si > 0 || s.secondary ? ' is-secondary' : ''));
    if (s.dashed) line.setAttribute('stroke-dasharray', '5 4');
    if (si === 0 && !s.secondary) { const last = pts[pts.length - 1].split(','); svgNode(svg, 'circle', { cx: last[0], cy: last[1], r: 3.4 }, 'flow-line-dot'); }
  });
  if (spec.marker && spec.marker.index >= 0 && spec.marker.index < labels.length) {
    const x = xAt(spec.marker.index);
    svgNode(svg, 'line', { x1: x, y1: mt, x2: x, y2: baseline }, 'flow-chart-marker');
    const label = spec.marker.label || '';
    const w = Math.max(40, label.length * 7 + 12);
    svgNode(svg, 'rect', { x: Math.min(W - mr - w, Math.max(ml, x - w / 2)), y: mt - 16, width: w, height: 17, rx: 8 }, 'flow-chart-pill');
    svgText(svg, Math.min(W - mr - w / 2, Math.max(ml + w / 2, x)), mt - 4, label, 'flow-chart-pill-text');
  }
  const every = Math.max(1, Math.ceil(labels.length / 8));
  labels.forEach((label, i) => {
    if (i !== 0 && i !== labels.length - 1 && i % every !== 0) return;
    if (i > labels.length - 1 - every / 2 && i !== labels.length - 1) return;
    svgText(svg, xAt(i), H - 9, label);
  });
  if (series.length > 1) {
    const legend = el(box, 'div', undefined, 'flow-legend');
    series.forEach(s => { const item = el(legend, 'span', undefined, 'flow-legend-item'); el(item, 'i', undefined, 'flow-legend-dot ' + (s.legendClass || (s.secondary ? 'is-secondary' : 'is-accent'))); el(item, 'span', s.name || ''); });
  }
}

function donutChart(box, segments, center, sub, opts) {
  opts = opts || {};
  const total = (segments || []).reduce((n, s) => n + num(s.value), 0);
  if (!total) { empty(box, opts.emptyTitle || '该范围没有已记录的数据', opts.emptyDetail || '只统计插件记录的真实数据。', 'pie-chart'); return; }
  const svg = mkSvg(box, 180, 180, opts.title || '圆环图');
  svg.setAttribute('class', 'flow-chart flow-donut');
  const cx = 90, cy = 90, r = 64, C = 2 * Math.PI * r;
  svgNode(svg, 'circle', { cx: cx, cy: cy, r: r, fill: 'none', 'stroke-width': 16 }, 'flow-donut-track');
  let acc = 0;
  for (const seg of segments) {
    const value = num(seg.value);
    if (value <= 0) continue;
    const len = value / total * C;
    const c = svgNode(svg, 'circle', { cx: cx, cy: cy, r: r, fill: 'none', 'stroke-width': 16, 'stroke-dasharray': len + ' ' + (C - len), 'stroke-dashoffset': -acc, transform: 'rotate(-90 ' + cx + ' ' + cy + ')' }, 'flow-donut-seg ' + (seg.cls || 'is-accent'));
    const tip = document.createElementNS(NS, 'title'); tip.textContent = seg.name + '：' + fmtNum(value); c.appendChild(tip);
    acc += len;
  }
  svgText(svg, cx, cy - 2, center, 'flow-donut-value');
  svgText(svg, cx, cy + 20, sub, 'flow-donut-sub');
  const legend = el(box, 'div', undefined, 'flow-legend flow-legend-center');
  segments.forEach(seg => { const item = el(legend, 'span', undefined, 'flow-legend-item'); el(item, 'i', undefined, 'flow-legend-dot ' + (seg.cls || 'is-accent')); el(item, 'span', seg.name + ' ' + fmtNum(seg.value)); });
}

function sparkline(parent, values) {
  const svg = mkSvg(parent, 160, 38, '迷你趋势图');
  svg.setAttribute('class', 'flow-spark');
  const vals = (values && values.length ? values : [0]).map(num);
  const max = Math.max(1, ...vals);
  const n = Math.max(1, vals.length - 1);
  const x = i => 3 + i / n * 154;
  const y = v => 34 - v / max * 30;
  const pts = vals.map((v, i) => x(i) + ',' + y(v));
  svgNode(svg, 'polygon', { points: pts.join(' ') + ' 157,37 3,37' }, 'flow-spark-area');
  svgNode(svg, 'polyline', { points: pts.join(' '), fill: 'none' }, 'flow-spark-line');
  const last = pts[pts.length - 1].split(',');
  svgNode(svg, 'circle', { cx: last[0], cy: last[1], r: 2.4 }, 'flow-spark-dot');
}

function hbars(parent, entries, opts) {
  opts = opts || {};
  if (!entries || !entries.length) { empty(parent, opts.emptyTitle || '暂无分布数据', opts.emptyDetail || '只统计插件记录的真实数据。', 'list'); return; }
  const wrap = el(parent, 'div', undefined, 'flow-hbars');
  const max = Math.max(1, ...entries.map(e => num(e[1])));
  entries.forEach(([label, value], i) => {
    const row = el(wrap, 'div', undefined, 'flow-hbar');
    el(row, 'span', label, 'flow-hbar-label');
    const track = el(row, 'div', undefined, 'flow-hbar-track');
    const fill = el(track, 'span', undefined, 'flow-hbar-fill' + (i === 0 ? ' is-top' : ''));
    fill.style.width = Math.max(2, num(value) / max * 100) + '%';
    el(row, 'span', fmtNum(value) + (opts.unit || ''), 'flow-hbar-value');
  });
}

function stackedBars(parent, rows, opts) {
  opts = opts || {};
  if (!rows || !rows.length) { empty(parent, opts.emptyTitle || '暂无关联数据', '只统计插件记录的真实数据。', 'layers'); return; }
  const legend = el(parent, 'div', undefined, 'flow-legend');
  for (const part of opts.parts) { const item = el(legend, 'span', undefined, 'flow-legend-item'); el(item, 'i', undefined, 'flow-legend-dot ' + part.cls); el(item, 'span', part.label); }
  const wrap = el(parent, 'div', undefined, 'flow-stacks');
  rows.forEach(row => {
    const line = el(wrap, 'div', undefined, 'flow-stack-row');
    el(line, 'span', row.label, 'flow-stack-label');
    const bar = el(line, 'div', undefined, 'flow-stack-bar');
    for (const part of opts.parts) {
      const value = num(row.parts[part.key]);
      if (value <= 0) continue;
      const seg = el(bar, 'span', undefined, 'flow-stack-seg ' + part.cls);
      const width = row.total ? value / row.total * 100 : 0;
      seg.style.width = width + '%';
      seg.title = part.label + ' ' + fmtNum(value);
      if (width >= 7) el(seg, 'span', fmtNum(value), 'flow-stack-count');
    }
    el(line, 'span', fmtNum(row.total), 'flow-stack-total');
  });
}

function heatGrid(parent, cells, opts) {
  opts = opts || {};
  if (!cells || !cells.length || !cells.some(c => num(c.value) !== 0)) { empty(parent, opts.emptyTitle || '暂无热力数据', '只统计插件记录的真实数据，未记录的日子不会被估算。', 'calendar'); return; }
  const max = Math.max(1, ...cells.map(c => Math.abs(num(c.value))));
  const start = new Date(cells[0].date + 'T12:00:00');
  const pad = Number.isFinite(start.getTime()) ? (start.getDay() + 6) % 7 : 0;
  const grid = el(parent, 'div', undefined, 'flow-heat');
  for (let i = 0; i < pad; i++) el(grid, 'span', undefined, 'flow-heat-cell is-empty');
  for (const cell of cells) {
    const value = num(cell.value);
    const level = value === 0 ? 0 : Math.max(1, Math.ceil(Math.abs(value) / max * 4));
    const node = el(grid, 'span', undefined, 'flow-heat-cell level-' + level + (value < 0 ? ' is-neg' : ''));
    node.title = cell.date + '：' + fmtNum(value) + (opts.unit || '');
  }
  const legend = el(parent, 'div', undefined, 'flow-heat-legend');
  el(legend, 'span', '少');
  for (let i = 0; i <= 4; i++) el(legend, 'i', undefined, 'flow-heat-swatch level-' + i);
  el(legend, 'span', '多');
  if (opts.note) el(parent, 'p', opts.note, 'flow-note');
}

function statCard(parent, opt) {
  const c = el(parent, 'article', undefined, 'flow-rstat');
  const head = el(c, 'div', undefined, 'flow-rstat-head');
  const label = el(head, 'span', undefined, 'flow-rstat-label');
  if (opt.icon) icon(label, opt.icon, 'flow-rstat-icon flow-icon');
  el(label, 'span', opt.label);
  const val = el(c, 'div', undefined, 'flow-rstat-value');
  const strong = el(val, 'strong', opt.value === undefined || opt.value === null ? '—' : opt.value, opt.compact ? 'is-compact' : '');
  if (opt.unit) el(val, 'span', opt.unit, 'flow-rstat-unit');
  if (opt.sub) el(c, 'p', opt.sub, 'flow-rstat-sub');
  if (opt.dots !== undefined) { const d = el(c, 'div', undefined, 'flow-dots'); const f = el(d, 'span'); f.style.width = Math.max(0, Math.min(100, num(opt.dots))) + '%'; }
  if (opt.spark) sparkline(c, opt.spark);
  if (opt.foot) { const f = el(c, 'div', undefined, 'flow-rstat-foot'); for (const item of opt.foot) el(f, 'span', item[0], item[1] || ''); }
  if (opt.names) {
    const list = el(c, 'div', undefined, 'flow-area-names');
    for (const name of opt.names) { const s = el(list, 'span', undefined, 'flow-area-name'); el(s, 'i', undefined, name.on ? 'is-on' : 'is-off'); el(s, 'span', name.label); }
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* ReportView                                                          */
/* ------------------------------------------------------------------ */
class ReportView extends ItemView {
  constructor(leaf, p) { super(leaf); this.p = p; this.tab = '总览'; this.timeTab = '打卡统计'; this.range = '月'; this.start = ''; this.end = ''; this.help = false; }
  getViewType() { return 'openflow-report'; }
  getDisplayText() { return 'OpenFlow · 报表'; }
  getIcon() { return 'bar-chart-3'; }
  async onOpen() { this.render(); }

  bounds() {
    let end = new Date(); end.setHours(23, 59, 59, 999);
    let start = new Date(); start.setHours(0, 0, 0, 0);
    const days = { '周': 7, '月': 30, '季': 90, '半年': 183, '年': 365 };
    if (this.range === '全部') start = new Date(0);
    else if (this.range === '自定义') { start = new Date(this.start + 'T00:00:00'); end = new Date(this.end + 'T23:59:59.999'); }
    else start.setDate(start.getDate() - (days[this.range] || 30) + 1);
    return [start.getTime(), end.getTime()];
  }
  within(v) { const b = this.bounds(); const t = stamp(v); return t > 0 && t >= b[0] && t <= b[1]; }

  periodWord() {
    const map = { '周': '近 7 天', '月': '近 30 天', '季': '近 90 天', '半年': '近 183 天', '年': '近 365 天', '全部': '全部历史', '自定义': '本段' };
    return map[this.range] || '本段';
  }
  caption(files) {
    const b = this.bounds();
    if (this.range === '全部') {
      const times = (files || []).map(r => stamp(r.created)).filter(Boolean);
      const first = times.length ? Math.min(...times) : b[0];
      return '全部历史 · ' + md(dayKey(new Date(first))) + ' – ' + md(dayKey(new Date(b[1])));
    }
    if (this.range === '自定义') return '自定义 · ' + md(dayKey(new Date(b[0]))) + ' – ' + md(dayKey(new Date(b[1])));
    return this.periodWord() + ' · ' + md(dayKey(new Date(b[0]))) + ' – ' + md(dayKey(new Date(b[1])));
  }

  /* Adaptive buckets: daily for short ranges, monthly for long ones.
   * Labels are real calendar buckets, values are real sums. */
  series(entries, dateFn, valueFn, firstOverride) {
    valueFn = valueFn || (() => 1);
    const b = this.bounds();
    const valid = entries.filter(e => this.within(dateFn(e)));
    if (!valid.length) return [];
    const first = firstOverride !== undefined ? firstOverride : (b[0] === 0 ? Math.min(...valid.map(e => stamp(dateFn(e)))) : b[0]);
    const last = b[1];
    const span = Math.max(DAY, last - first);
    const buckets = [];
    let assign;
    if (span <= 62 * DAY) {
      const bucketDays = Math.max(1, Math.ceil(span / DAY / 14));
      const count = Math.max(1, Math.ceil(span / DAY / bucketDays));
      for (let i = 0; i < count; i++) { const start = first + i * bucketDays * DAY; buckets.push({ start: start, end: start + bucketDays * DAY, label: md(dayKey(new Date(start))), value: 0 }); }
      assign = t => Math.floor((t - first) / (bucketDays * DAY));
    } else {
      const startD = new Date(first); startD.setDate(1); startD.setHours(0, 0, 0, 0);
      const endD = new Date(last);
      const months = (endD.getFullYear() - startD.getFullYear()) * 12 + (endD.getMonth() - startD.getMonth()) + 1;
      const monthly = months <= 36;
      const d = new Date(startD);
      while (d <= endD) {
        const label = monthly ? (d.getMonth() + 1) + '月' : String(d.getFullYear());
        buckets.push({ start: d.getTime(), end: 0, label: label, value: 0 });
        if (monthly) d.setMonth(d.getMonth() + 1); else d.setFullYear(d.getFullYear() + 1);
      }
      assign = t => { const dt = new Date(t); return monthly ? (dt.getFullYear() - startD.getFullYear()) * 12 + (dt.getMonth() - startD.getMonth()) : dt.getFullYear() - startD.getFullYear(); };
    }
    for (const e of valid) { const i = assign(stamp(dateFn(e))); if (i >= 0 && i < buckets.length) buckets[i].value += num(valueFn(e)); }
    return buckets.map(bucket => [bucket.label, Math.round(bucket.value * 10) / 10]);
  }

  heatCells(entries, dateFn, valueFn) {
    valueFn = valueFn || (() => 1);
    const b = this.bounds();
    const end = dayKey(new Date(b[1]));
    const start = dayKey(new Date(b[1] - 365 * DAY));
    const map = new Map();
    for (const e of entries) { const d = dayKey(dateFn(e)); if (d >= start && d <= end) map.set(d, (map.get(d) || 0) + num(valueFn(e))); }
    const cells = [];
    const d = new Date(start + 'T12:00:00');
    const last = new Date(end + 'T12:00:00');
    while (d <= last) { const key = dayKey(d); cells.push({ date: key, value: map.get(key) || 0 }); d.setDate(d.getDate() + 1); }
    return cells;
  }

  activityData() {
    const hours = Array(24).fill(0);
    const matrix = Array.from({ length: 7 }, () => Array(24).fill(0));
    let events = 0;
    for (const [key, value] of Object.entries(this.p.data.activity || {})) {
      if (!this.within(key)) continue;
      if (value && typeof value === 'object') {
        const wd = (new Date(key + 'T12:00:00').getDay() + 6) % 7;
        for (const [h, v] of Object.entries(value)) { const n = Number(h); if (n >= 0 && n < 24) { hours[n] += num(v); matrix[wd][n] += num(v); events += num(v); } }
      } else {
        const dt = new Date(key); const h = dt.getHours(); const wd = (dt.getDay() + 6) % 7;
        hours[h] += num(value); matrix[wd][h] += num(value); events += num(value);
      }
    }
    let best = 0, bestHour = 0;
    for (let h = 0; h < 24; h++) { const sum = hours[h] + hours[(h + 1) % 24] + hours[(h + 2) % 24]; if (sum > best) { best = sum; bestHour = h; } }
    return { hours: hours, matrix: matrix, events: events, best: best, bestHour: bestHour };
  }

  rangeControl(parent) {
    const p = this.p;
    const wrap = el(parent, 'div', undefined, 'flow-range');
    ['周', '月', '季', '半年', '年', '全部', '自定义'].forEach(name => {
      rangeButton(wrap, name, p, () => {
        this.range = name;
        if (name === '自定义') { if (!this.start) this.start = dayKey(new Date(Date.now() - 29 * DAY)); if (!this.end) this.end = dayKey(); }
        this.render();
      }, this.range === name);
    });
    if (this.range === '自定义') {
      const dates = el(parent, 'div', undefined, 'flow-dates');
      for (const key of ['start', 'end']) {
        const input = el(dates, 'input', undefined, 'flow-dateinput');
        input.type = 'date';
        input.value = this[key];
        input.setAttribute('aria-label', key === 'start' ? '开始日期' : '结束日期');
        input.onchange = () => { this[key] = input.value; this.render(); };
      }
    }
    return wrap;
  }

  renderHeader(root) {
    const p = this.p;
    const head = el(root, 'header', undefined, 'flow-rhead');
    const main = el(head, 'div', undefined, 'flow-rhead-main');
    const title = el(main, 'div', undefined, 'flow-rtitle');
    icon(title, 'chart-no-axes-combined', 'flow-rtitle-icon flow-icon');
    el(title, 'h2', 'OpenFlow · 报表');
    el(main, 'p', 'FLO.W 独立复刻 · 本地真实数据，不依赖 Dataview 或网络。', 'flow-rsubtitle');
    const actions = el(head, 'div', undefined, 'flow-ractions');
    button(actions, '行动 ↗', p, () => p.openAction(), 'flow-btn-sm');

    const nav = el(root, 'nav', undefined, 'flow-rnav');
    const tabs = [['总览', 'layout-grid'], ['任务', 'square-check-big'], ['项目', 'folder'], ['笔记', 'file-text'], ['剪藏', 'bookmark'], ['领域', 'network'], ['时间', 'clock']];
    tabs.forEach(([name, glyph]) => navButton(nav, name, glyph, p, () => { this.tab = name; this.render(); }, this.tab === name));
    const tools = el(nav, 'div', undefined, 'flow-rnav-tools');
    iconButton(tools, 'circle-help', p, () => { this.help = !this.help; this.render(); }, '报表说明');
    iconButton(tools, 'refresh-cw', p, async () => { await p.core.rebuildIndex(); this.render(); }, '刷新索引');
    iconButton(tools, 'settings', p, () => p.openSettings(), '设置');

    if (this.help) {
      const help = el(root, 'div', undefined, 'flow-help');
      const h = el(help, 'div', undefined, 'flow-help-head');
      icon(h, 'info', 'flow-icon');
      el(h, 'strong', '报表说明');
      el(help, 'p', '所有数字来自当前库索引与插件运行记录：新建按文件创建时间、完成按「完成时间」、专注/打卡/字数变化只统计已记录数据。历史未采集的部分保持为空，不补造。', 'flow-note');
    }
  }

  render() {
    const p = this.p;
    const root = this.contentEl;
    clear(root);
    root.classList.add('flow-report');
    root.style.setProperty('--flow-accent', p.settings.accent || '#86c5a8');
    this.renderHeader(root);
    const b = this.bounds();
    if (!Number.isFinite(b[0]) || !Number.isFinite(b[1]) || b[0] > b[1]) {
      empty(root, '日期范围无效', '请选择有效的日期范围。', 'calendar-x');
      return;
    }
    const files = p.core.files();
    const body = el(root, 'div', undefined, 'flow-rbody');
    if (this.tab === '时间') { this.renderTime(body, files); return; }
    const bar = el(body, 'div', undefined, 'flow-rtoolbar');
    this.rangeControl(bar);
    el(body, 'p', this.caption(files), 'flow-rcaption');
    if (this.tab === '总览') this.renderOverview(body, files);
    else if (this.tab === '领域') this.renderArea(body, files);
    else this.renderType(body, files);
  }

  /* ---------------------------------------------------------------- */
  /* Overview                                                          */
  /* ---------------------------------------------------------------- */
  renderOverview(root, files) {
    const p = this.p;
    const by = type => files.filter(r => r.type === type);
    const notes = by('Note'), tasks = by('Task'), projects = by('Project'), infos = by('Info'), areas = by('Area').filter(r => !archived(r));
    const created = arr => arr.filter(r => this.within(r.created));
    const doneArr = arr => arr.filter(done);
    const overdue = arr => arr.filter(r => !done(r) && overdueDays(r) > 0);
    el(root, 'p', todayLabel() + ' · 共 ' + files.filter(r => r.type).length + ' 个对象', 'flow-eyebrow');
    const grid = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-stats');

    const nc = created(notes);
    statCard(grid, { label: '笔记总数', icon: 'file-text', value: notes.length, unit: '篇', sub: this.periodWord() + '每天新增', spark: this.series(nc, r => r.created).map(x => x[1]), foot: [['本段新增 ' + nc.length, ''], ['全库 ' + notes.length, '']] });

    const tdone = doneArr(tasks), trate = pct(tdone.length, tasks.length), tover = overdue(tasks);
    statCard(grid, { label: '任务总数', icon: 'square-check-big', value: tasks.length, unit: '个', sub: '完成率 ' + trate + '%', dots: trate, foot: [['未完成 ' + (tasks.length - tdone.length), ''], ['逾期 ' + tover.length, tover.length ? 'is-alert' : '']] });

    const pdone = doneArr(projects), prate = pct(pdone.length, projects.length), pover = overdue(projects);
    statCard(grid, { label: '项目总数', icon: 'folder', value: projects.length, unit: '个', sub: '完成率 ' + prate + '%', dots: prate, foot: [['未完成 ' + (projects.length - pdone.length), ''], ['逾期 ' + pover.length, pover.length ? 'is-alert' : '']] });

    const idone = doneArr(infos), irate = pct(idone.length, infos.length);
    const clipCard = statCard(grid, { label: '剪藏总数', icon: 'bookmark', value: infos.length, unit: '条', sub: '完成率 ' + irate + '%', dots: irate, foot: [['已读 ' + idone.length, ''], ['未读 ' + (infos.length - idone.length), '']] });
    clipCard.classList.add('is-wide');

    const areaLinks = areas.map(area => ({ area: area, links: relatedOf(area, files) }));
    const activeAreas = areaLinks.filter(x => x.links.length > 0);
    const areaCard = statCard(grid, {
      label: '领域总数', icon: 'network', value: areas.length, unit: '个',
      sub: activeAreas.length + ' 个有直接关联 · ' + (areas.length - activeAreas.length) + ' 个暂无关联',
      names: areaLinks.slice().sort((a, b) => b.links.length - a.links.length).slice(0, 8).map(x => ({ label: x.area.name, on: x.links.length > 0 })),
    });
    areaCard.classList.add('is-wide');

    const two = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-two');
    const docsAll = files.filter(r => r.type && this.within(r.created));
    const docs = card(two, '新增文档', this.caption(files) + ' · 共 ' + docsAll.length + ' 篇', 'file-plus');
    this.rangeControl(docs.head);
    barChart(docs.box, this.series(docsAll, r => r.created), { unit: '篇', title: '新增文档' });

    const actData = this.activityData();
    const act = card(two, '最活跃时段', '全部记录里最活跃的三个小时', 'clock');
    if (!actData.events) empty(act.box, '尚未记录活跃时段', '插件运行期间打开 Markdown 文档才会采样，不会估算离线时间。', 'clock');
    else {
      barChart(act.box, actData.hours.map((v, i) => [i + '时', v]), { unit: '次', title: '活跃时段', height: 190 });
      const h = actData.bestHour;
      el(act.box, 'p', '最活跃 ' + String(h).padStart(2, '0') + ':00–' + String((h + 3) % 24).padStart(2, '0') + ':00 · 共 ' + fmtNum(actData.best) + ' 次记录', 'flow-chart-note');
    }

    const recent = files.filter(r => r.type).sort((a, b) => stamp(b.created) - stamp(a.created)).slice(0, 8);
    const recentCard = card(root, '最近创建的对象', '按创建时间倒序 · 展示 8 项', 'history');
    this.objectList(recentCard.box, recent, 8);
  }

  /* ---------------------------------------------------------------- */
  /* Task / Project / Note / Info tabs                                 */
  /* ---------------------------------------------------------------- */
  renderType(root, files) {
    const p = this.p;
    const map = { '任务': 'Task', '项目': 'Project', '笔记': 'Note', '剪藏': 'Info' };
    const type = map[this.tab];
    const all = files.filter(r => r.type === type);
    const created = all.filter(r => this.within(r.created));
    const completed = all.filter(r => this.within(r.fm?.['完成时间']));
    const wordCount = all.reduce((sum, r) => sum + num(r.words), 0);
    const grid = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-4');
    statCard(grid, { label: '当前对象', value: all.length, unit: '个', sub: '实时库存，不受日期筛选', icon: 'layers' });
    statCard(grid, { label: '本段新建', value: created.length, unit: '个', sub: this.periodWord(), icon: 'plus' });
    statCard(grid, { label: '本段完成', value: completed.length, unit: '个', sub: '按「完成时间」统计', icon: 'check' });
    statCard(grid, { label: '当前字数', value: fmtNum(wordCount), unit: '字', sub: '当前快照，非历史增长', icon: 'type' });

    const cols = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-two');
    const c1 = card(cols, '新增趋势', this.periodWord() + ' · 共 ' + created.length + ' 个', 'trending-up');
    barChart(c1.box, this.series(created, r => r.created), { unit: '个', title: '新增' + this.tab });

    const c2 = card(cols, this.tab === '任务' || this.tab === '项目' ? '新建与完成' : this.tab === '笔记' ? '笔记类型分布' : '剪藏状态分布', this.tab === '笔记' ? '按 frontmatter 笔记类型分组' : '按对象状态分组', this.tab === '笔记' ? 'tags' : 'circle-check');
    if (this.tab === '任务' || this.tab === '项目') {
      const baseFirst = this.bounds()[0] || Math.min(...created.map(r => stamp(r.created)), this.bounds()[1]);
      const spanDays = Math.max(1, Math.round((this.bounds()[1] - baseFirst) / DAY));
      const mini = el(c2.box, 'div', undefined, 'flow-mini-stats');
      for (const [label, value] of [['日均新建', (created.length / spanDays).toFixed(1) + ' 个'], ['日均完成', (completed.length / spanDays).toFixed(1) + ' 个'], ['完成占新建', pct(completed.length, created.length) + '%']]) {
        const box = el(mini, 'div', undefined, 'flow-mini-stat'); el(box, 'span', label); el(box, 'strong', value);
      }
      const cSeries = this.series(created, r => r.created, null, baseFirst);
      const doneSeries = new Map(this.series(all, r => r.fm?.['完成时间'], null, baseFirst));
      let accA = 0, accB = 0; const cumA = [], cumB = [];
      for (const [label, v] of cSeries) { accA += v; accB += doneSeries.get(label) || 0; cumA.push(accA); cumB.push(accB); }
      lineChart(c2.box, { labels: cSeries.map(x => x[0]), series: [{ name: '新建', values: cumA }, { name: '完成', values: cumB, secondary: true }], fillFirst: true, yMax: Math.max(1, ...cumA, ...cumB), title: '新建与完成累计' });
    } else if (this.tab === '笔记') {
      hbars(c2.box, group(all, r => r.fm?.['笔记类型'] || '未设类型'), { unit: ' 篇' });
    } else {
      hbars(c2.box, group(all, r => r.status || '未设置'), { unit: ' 条' });
    }

    if (this.tab !== '笔记') {
      const statusCard = card(root, '状态分布', '按 Status 字段统计 · 展开全部 ' + all.length + ' 个对象', 'list-filter');
      hbars(statusCard.box, group(all, r => r.status || '未设置'), { unit: ' 个' });
    }

    const heatCard = card(root, '创建热力', '最近 365 天每天新建数量 · 四档色阶', 'calendar-days');
    heatGrid(heatCard.box, this.heatCells(all, r => r.created), { unit: ' 个', note: '每格一天；颜色越深表示当天创建越多，空白表示没有记录。' });

    const listCard = card(root, '对象列表 · 可打开原文', '展示最近 80 项；统计包含全部对象', 'list');
    this.objectList(listCard.box, all, 80);
  }

  objectList(parent, records, limit) {
    const p = this.p;
    if (!records.length) { empty(parent, '暂无对象', '请从侧栏新建，或为笔记添加 FLO.W 属性。', 'sprout'); return; }
    const list = el(parent, 'div', undefined, 'flow-list');
    for (const r of records.slice().sort((a, b) => stamp(b.created) - stamp(a.created)).slice(0, limit || 80)) {
      const row = el(list, 'div', undefined, 'flow-row flow-list-row');
      const a = el(row, 'a', r.name, 'flow-list-link');
      a.onclick = safe(p, () => openNote(p, r));
      const meta = el(row, 'span', `${r.type} · ${r.status || '未设状态'}`, 'flow-muted flow-list-meta');
      meta.title = r.path;
      if (['Task', 'Project', 'Info'].includes(r.type) && !done(r)) button(row, '完成', p, async () => { await p.core.complete(r.path); this.render(); }, 'flow-btn-sm');
    }
    if (records.length > (limit || 80)) el(parent, 'p', '展示最近 ' + (limit || 80) + ' 项；统计包含全部对象。', 'flow-note');
  }

  /* ---------------------------------------------------------------- */
  /* Area tab                                                          */
  /* ---------------------------------------------------------------- */
  renderArea(root, files) {
    const p = this.p;
    const areas = files.filter(r => r.type === 'Area' && !archived(r));
    const info = areas.map(area => ({ area: area, links: relatedOf(area, files) }));
    const totalLinks = info.reduce((n, x) => n + x.links.length, 0);
    const active = info.filter(x => x.links.length > 0);
    const top = info.slice().sort((a, b) => b.links.length - a.links.length)[0];
    const idle = info.map(x => {
      let last = stamp(x.area.modified);
      for (const r of x.links) last = Math.max(last, stamp(r.modified));
      return { area: x.area, last: last };
    }).filter(x => x.last).sort((a, b) => a.last - b.last)[0];
    el(root, 'p', areas.length + ' 个领域 · 共 ' + totalLinks + ' 条直接关联', 'flow-eyebrow');
    const grid = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-4');
    statCard(grid, { label: '关联最多', icon: 'trophy', value: top ? top.area.name : '—', compact: true, sub: top ? top.links.length + ' 条直接关联' : '暂无关联', dots: top ? pct(top.links.length, Math.max(1, totalLinks)) : 0, foot: top ? [['占全部 ' + pct(top.links.length, Math.max(1, totalLinks)) + '%', '']] : [['—', '']] });
    statCard(grid, { label: '最久闲置', icon: 'hourglass', value: idle ? idle.area.name : '—', compact: true, sub: idle ? '已闲置 ' + Math.max(0, Math.floor((Date.now() - idle.last) / DAY)) + ' 天' : '暂无关联记录' });
    statCard(grid, { label: '活跃领域', icon: 'activity', value: active.length, unit: '个', sub: '活跃占比 ' + pct(active.length, Math.max(1, areas.length)) + '%', dots: pct(active.length, Math.max(1, areas.length)), foot: [['活跃 ' + active.length, ''], ['无关联 ' + (areas.length - active.length), '']] });
    const recentLinks = info.reduce((n, x) => n + x.links.filter(r => this.within(r.created)).length, 0);
    statCard(grid, { label: '近期关联', icon: 'link', value: recentLinks, unit: '条', sub: this.periodWord() + '新增对象关联', foot: [['全部关联 ' + totalLinks, '']] });

    const stackCard = card(root, '关联构成', '每个领域直接关联的对象类型构成', 'layers');
    const partKeys = [['Note', '笔记', 't-note'], ['Task', '任务', 't-task'], ['Project', '项目', 't-project'], ['Info', '剪藏', 't-info']];
    const rows = info.filter(x => x.links.length > 0).map(x => {
      const parts = {};
      for (const [key] of partKeys) parts[key] = x.links.filter(r => r.type === key).length;
      return { label: x.area.name, total: x.links.length, parts: parts };
    }).sort((a, b) => b.total - a.total).slice(0, 12);
    stackedBars(stackCard.box, rows, { parts: partKeys.map(([key, label, cls]) => ({ key: key, label: label, cls: cls })), emptyTitle: '暂无领域关联', emptyDetail: '在对象中通过 [[领域]] 链接后，这里显示真实关联构成。' });

    const listCard = card(root, '领域列表', '点击名称打开领域页', 'network');
    this.objectList(listCard.box, areas, 80);
  }

  /* ---------------------------------------------------------------- */
  /* Time tab                                                          */
  /* ---------------------------------------------------------------- */
  renderTime(root, files) {
    const p = this.p, d = p.data;
    const sub = el(root, 'nav', undefined, 'flow-rsub');
    ['打卡统计', '番茄时钟', '倒数纪念', '人生余额', '人生曲线', '字数统计', '活跃时段'].forEach(name => rangeButton(sub, name, p, () => { this.timeTab = name; this.render(); }, this.timeTab === name));
    el(root, 'p', this.timeCaption(), 'flow-rcaption');

    if (this.timeTab === '番茄时钟') {
      const sessions = (d.focusSessions || []).filter(s => this.within(s.end || s.start));
      const ok = sessions.filter(s => s.status === 'completed');
      const minutes = sessions.reduce((n, s) => n + num(s.seconds), 0) / 60;
      const c = card(root, '番茄时钟', this.caption(files), 'timer');
      this.rangeControl(c.head);
      const grid = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-4');
      statCard(grid, { label: '本段番茄', value: ok.length, unit: '个', sub: '已完成专注会话' });
      statCard(grid, { label: '本段专注', value: fmtMinutes(minutes), sub: '累计专注时长' });
      statCard(grid, { label: '活跃天数', value: new Set(sessions.map(s => dayKey(new Date(s.end || s.start)))).size, unit: '天', sub: '有专注记录的日子' });
      statCard(grid, { label: '完成率', value: pct(ok.length, sessions.length), unit: '%', sub: sessions.length ? ok.length + ' / ' + sessions.length + ' 个会话' : '本段暂无会话' });
      const cols = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-chart');
      const trend = card(cols, '专注趋势', '按实际结束时间聚合', 'bar-chart-2');
      barChart(trend.box, this.series(sessions, s => s.end || s.start, s => num(s.seconds) / 60), { unit: '分', title: '专注趋势' });
      const ratio = card(cols, '完成 / 中途终止', '按状态统计已结束会话', 'pie-chart');
      donutChart(ratio.box, [{ name: '完成', value: ok.length, cls: 'is-accent' }, { name: '中途终止', value: sessions.length - ok.length, cls: 'is-muted' }], pct(ok.length, sessions.length), '完成率', { emptyTitle: '本段暂无专注记录', emptyDetail: '开始一次专注并结束后，这里显示真实记录。' });
      el(c.box, 'p', '专注记录只统计插件运行期间完成的番茄，不补造历史。', 'flow-note');
      return;
    }

    if (this.timeTab === '打卡统计') {
      this.renderCheckin(root, files);
      return;
    }

    if (this.timeTab === '倒数纪念') {
      const items = (d.countdowns || []).filter(c => !c.archived);
      const up = [], past = [];
      for (const item of items) { const days = countdownDays(item); (days >= 0 ? up : past).push({ item: item, days: days }); }
      up.sort((a, b) => a.days - b.days); past.sort((a, b) => b.days - a.days);
      el(root, 'p', '将要 ' + up.length + ' 个 · 已经 ' + past.length + ' 个 · 仅在插件运行时检查', 'flow-eyebrow');
      const cols = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-two');
      const upCard = card(cols, '将要', '天数从少到多', 'hourglass');
      if (!up.length) empty(upCard.box, '没有将要到来的纪念日', '在设置 → 倒数纪念中新增重要日子。', 'hourglass');
      else for (const entry of up) this.countdownRow(upCard.box, entry);
      const pastCard = card(cols, '已经', '已过天数从少到多', 'history');
      if (!past.length) empty(pastCard.box, '还没有已经过去的纪念日', '这里显示本地真实记录，不补造历史。', 'history');
      else for (const entry of past) this.countdownRow(pastCard.box, entry);
      const manage = el(root, 'div', undefined, 'flow-rtoolbar flow-toolbar-end');
      button(manage, '管理倒数纪念', p, () => p.openSettings());
      return;
    }

    if (this.timeTab === '人生余额') {
      const birth = stamp(p.settings.birthday);
      if (!birth) { empty(root, '尚未填写生日', '在设置 → 人生配置中填写生日后，这里只做日历计算，不推断人生质量。', 'cake'); const wrap = el(root, 'div', undefined, 'flow-rtoolbar flow-toolbar-end'); button(wrap, '打开设置', p, () => p.openSettings()); return; }
      this.renderLife(root);
      return;
    }

    if (this.timeTab === '人生曲线') {
      const birth = stamp(p.settings.birthday);
      if (!birth) { empty(root, '尚未填写生日', '在设置 → 人生配置中填写生日后，这里用日历与对数感知模型画曲线，不做健康或成就评分。', 'cake'); const wrap = el(root, 'div', undefined, 'flow-rtoolbar flow-toolbar-end'); button(wrap, '打开设置', p, () => p.openSettings()); return; }
      this.renderLifeCurve(root);
      return;
    }

    if (this.timeTab === '字数统计') {
      const rows = Object.entries(d.wordDaily || {}).map(([date, v]) => ({ date: date, value: typeof v === 'number' ? v : num(v.net ?? v.words ?? v.delta) })).filter(r => this.within(r.date)).sort((a, b) => a.date.localeCompare(b.date));
      const total = files.reduce((n, r) => n + num(r.words), 0);
      const net = rows.reduce((n, r) => n + num(r.value), 0);
      const c = card(root, '字数统计', this.caption(files), 'type');
      this.rangeControl(c.head);
      const grid = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-4');
      statCard(grid, { label: '当前全库字数', value: fmtNum(total), unit: '字', sub: '当前索引快照' });
      statCard(grid, { label: '本段记录净增', value: (net > 0 ? '+' : '') + fmtNum(net), unit: '字', sub: '按插件记录的变化' });
      statCard(grid, { label: '有记录日期', value: rows.length, unit: '天', sub: '只统计有采样的日子' });
      statCard(grid, { label: '日均净增', value: rows.length ? fmtNum(Math.round(net / rows.length)) : '—', unit: '字', sub: '本段记录 / 有记录天数' });
      const trend = card(c.box, '已记录字数趋势', '按插件记录的字数变化，不将当前字数伪装成历史', 'line-chart');
      const series = this.series(rows, r => r.date, r => r.value);
      lineChart(trend.box, { labels: series.map(x => x[0]), series: [{ name: '净增', values: series.map(x => x[1]) }], fillFirst: true, title: '字数净增趋势' });
      const heat = card(c.box, '字数变化热力', '最近 365 天 · 绿色增长，红色净减少', 'calendar-days');
      const allWordRows = Object.entries(d.wordDaily || {}).map(([date, v]) => ({ date: date, value: typeof v === 'number' ? v : num(v.net ?? v.words ?? v.delta) }));
      heatGrid(heat.box, this.heatCells(allWordRows, r => r.date, r => r.value), { unit: ' 字', note: '仅显示插件记录过变化的日期；空白表示当天没有采样。' });
      el(c.box, 'p', '字数变化从启用插件后开始积累，不会把当前全库字数倒推成历史。', 'flow-note');
      return;
    }

    /* 活跃时段 */
    const actData = this.activityData();
    const c = card(root, '活跃时段', this.caption(files), 'clock');
    this.rangeControl(c.head);
    const grid = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-4');
    statCard(grid, { label: '记录活动', value: actData.events, unit: '次', sub: '本机操作采样' });
    statCard(grid, { label: '活跃小时', value: actData.hours.filter(Boolean).length, unit: '个', sub: '有过记录的小时' });
    statCard(grid, { label: '峰值小时', value: actData.events ? String(actData.hours.indexOf(Math.max(...actData.hours))).padStart(2, '0') + ':00' : '—', sub: '记录最多的一小时' });
    statCard(grid, { label: '最活跃时段', value: actData.events ? String(actData.bestHour).padStart(2, '0') + ':00–' + String((actData.bestHour + 3) % 24).padStart(2, '0') + ':00' : '—', sub: '连续三个小时合计最多', compact: true });
    const cols = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-chart');
    const bars = card(cols, '24 小时分布', '按本机记录的文档打开操作', 'bar-chart-2');
    barChart(bars.box, actData.events ? actData.hours.map((v, i) => [i + '时', v]) : [], { unit: '次', height: 200, title: '24 小时分布' });
    const peak = card(cols, '峰值', '记录最多的小时占比', 'pie-chart');
    if (!actData.events) empty(peak.box, '尚未记录活跃时段', '插件运行期间打开 Markdown 文档才会采样。', 'clock');
    else {
      const top = actData.hours.indexOf(Math.max(...actData.hours));
      donutChart(peak.box, [{ name: String(top).padStart(2, '0') + ':00', value: actData.hours[top], cls: 'is-accent' }, { name: '其他时段', value: actData.events - actData.hours[top], cls: 'is-muted' }], actData.events ? pct(actData.hours[top], actData.events) : 0, '峰值占比');
    }
    const heat = card(c.box, '一周 × 小时热力', '按本地记录的星期与小时分布', 'grid-3x3');
    if (!actData.events) empty(heat.box, '尚未记录活跃时段', '这里只展示已记录的本地操作，不估算未采集的时间。', 'clock');
    else {
      const max = Math.max(1, ...actData.matrix.flat());
      const wdNames = ['一', '二', '三', '四', '五', '六', '日'];
      const wrap = el(heat.box, 'div', undefined, 'flow-wheat');
      const corner = el(wrap, 'span', '', 'flow-wheat-corner');
      corner.textContent = '';
      for (let h = 0; h < 24; h += 3) { const label = el(wrap, 'span', String(h).padStart(2, '0'), 'flow-wheat-hour'); label.style.gridColumn = 'span 3'; }
      wdNames.forEach((name, wd) => {
        el(wrap, 'span', '周' + name, 'flow-wheat-day');
        for (let h = 0; h < 24; h++) {
          const v = actData.matrix[wd][h];
          const level = v === 0 ? 0 : Math.max(1, Math.ceil(v / max * 4));
          const cell = el(wrap, 'span', undefined, 'flow-heat-cell level-' + level);
          cell.title = '周' + name + ' ' + String(h).padStart(2, '0') + ':00：' + fmtNum(v) + ' 次';
        }
      });
      el(heat.box, 'p', '只展示已记录的本地操作，不估算未采集的活跃时间。', 'flow-note');
    }
  }

  timeCaption() {
    const map = {
      '番茄时钟': '专注记录只来自插件运行期间实际完成的会话',
      '打卡统计': '打卡与连续天数来自本地记录',
      '倒数纪念': '重要日子与每年重复 · 不受时间范围影响',
      '人生余额': '今天、本周、本月、今年与人生时间线均为日历计算',
      '人生曲线': '日历进度 + 对数感知模型，不做健康或成就评分',
      '字数统计': '只统计插件记录的字数变化',
      '活跃时段': '只展示已记录的本地操作',
    };
    return map[this.timeTab] || '';
  }

  countdownRow(parent, entry) {
    const row = el(parent, 'div', undefined, 'flow-count-row');
    const left = el(row, 'div', undefined, 'flow-count-main');
    el(left, 'strong', entry.item.name, 'flow-count-name');
    el(left, 'span', entry.item.date + (entry.item.yearly ? ' · 每年重复' : ''), 'flow-muted flow-count-date');
    const days = entry.days;
    el(row, 'span', days >= 0 ? days + ' 天后' : '已过 ' + Math.abs(days) + ' 天', 'flow-count-days' + (days < 0 ? ' is-past' : ''));
  }

  renderCheckin(root, files) {
    const d = this.p.data;
    const checks = Object.entries(d.checks || {}).filter(([k, v]) => v.checked && this.within(k.slice(k.lastIndexOf('|') + 1))).map(([k]) => ({ id: k.slice(0, k.lastIndexOf('|')), date: k.slice(k.lastIndexOf('|') + 1) }));
    const habits = (d.habits || []).filter(h => !h.archived);
    const dToday = dayKey();
    const totalDays = Math.max(1, Math.ceil((this.bounds()[1] - this.bounds()[0]) / DAY));
    let possible = 0;
    for (const h of habits) {
      const created = localDate(dayKey(stamp(h.created) ? new Date(stamp(h.created)) : new Date()));
      const dayDiff = created ? Math.max(0, dailyDiff(dToday, created)) : totalDays;
      possible += Math.max(0, Math.min(totalDays, dayDiff + 1));
    }
    const rate = pct(checks.length, possible);
    const byDate = new Map();
    for (const c of checks) { const set = byDate.get(c.date) || new Set(); set.add(c.id); byDate.set(c.date, set); }
    let perfect = 0;
    for (const [date, set] of byDate) { const eligible = habits.filter(h => { const created = localDate(dayKey(new Date(stamp(h.created)))); return !created || date >= created; }); if (eligible.length && set.size >= eligible.length) perfect++; }
    const current = habits.length ? Math.max(0, ...habits.map(h => this.p.core.habitStreak(h.id))) : 0;
    let longest = 0;
    for (const h of habits) {
      let run = 0, prev = null;
      const days = Object.keys(d.checks || {}).filter(k => k.startsWith(h.id + '|') && d.checks[k]?.checked).map(k => k.slice(h.id.length + 1)).sort();
      for (const day of days) { if (prev && dailyDiff(day, prev) === 1) run++; else run = 1; prev = day; longest = Math.max(longest, run); }
    }
    const lastByHabit = habits.map(h => { const days = Object.keys(d.checks || {}).filter(k => k.startsWith(h.id + '|') && d.checks[k]?.checked).map(k => k.slice(h.id.length + 1)).sort(); return { habit: h, last: days.length ? days[days.length - 1] : '' }; });
    const waiting = lastByHabit.slice().sort((a, b) => (a.last || '0000') < (b.last || '0000') ? -1 : 1)[0];
    const waitDays = waiting && waiting.last ? dailyDiff(dToday, waiting.last) : 0;

    const c = card(root, '打卡统计', this.caption(files), 'calendar-check');
    this.rangeControl(c.head);
    const grid = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-4');
    statCard(grid, { label: '打卡完成率', value: habits.length ? rate : 0, unit: '%', sub: checks.length + ' / ' + possible + ' 次' });
    statCard(grid, { label: '全勤天数', value: perfect, unit: '天', sub: '有打卡 ' + byDate.size + ' 天 · ' + pct(perfect, Math.max(1, byDate.size)) + '%' });
    statCard(grid, { label: '当前连续', value: current, unit: '天', sub: '最长连续 ' + longest + ' 天' });
    statCard(grid, { label: '排队的习惯', value: waiting ? waiting.habit.name : '—', sub: waiting && waiting.last ? '距上次打卡已有 ' + waitDays + ' 天' : '暂无打卡记录', compact: true });
    const cols = el(c.box, 'div', undefined, 'flow-rgrid flow-rgrid-two');
    const trend = card(cols, '打卡趋势', '每格约 ' + Math.max(1, Math.ceil(totalDays / 14)) + ' 天', 'bar-chart-2');
    barChart(trend.box, this.series(checks, ck => ck.date), { unit: ' 次', title: '打卡趋势' });
    const dist = card(cols, '目标分布', '按打卡次数排序', 'list');
    hbars(dist.box, habits.map(h => [h.name, checks.filter(ck => ck.id === h.id).length]).sort((a, b) => b[1] - a[1]), { unit: ' 次', emptyTitle: '暂无习惯', emptyDetail: '在设置 → 习惯管理中添加。' });
    const heat = card(c.box, '打卡热力', '最近 365 天 · 四档色阶', 'calendar-days');
    const allChecks = Object.entries(d.checks || {}).filter(([k, v]) => v.checked).map(([k]) => ({ id: k.slice(0, k.lastIndexOf('|')), date: k.slice(k.lastIndexOf('|') + 1) }));
    heatGrid(heat.box, this.heatCells(allChecks, ck => ck.date), { unit: ' 次', note: '每格一天；颜色越深表示当天打卡越多。' });
  }

  renderLife(root) {
    const p = this.p;
    const now = new Date();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(now); dayEnd.setHours(23, 59, 59, 999);
    const week = periodBounds('week', now), month = periodBounds('month', now), year = periodBounds('year', now);
    const periods = [
      { label: '今天还剩', icon: 'sun', start: dayStart, end: dayEnd, remain: dayEnd.getTime() - now.getTime() },
      { label: '本周还剩', icon: 'calendar-fold', start: week.start, end: week.end, remain: week.end.getTime() - now.getTime() },
      { label: '本月还剩', icon: 'calendar', start: month.start, end: month.end, remain: month.end.getTime() - now.getTime() },
      { label: '今年还剩', icon: 'calendar-range', start: year.start, end: year.end, remain: year.end.getTime() - now.getTime() },
    ];
    const grid = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-4');
    for (const item of periods) {
      const ratio = Math.max(0, Math.min(100, Math.round((now.getTime() - item.start.getTime()) / Math.max(1, item.end.getTime() - item.start.getTime()) * 100)));
      statCard(grid, { label: item.label, icon: item.icon, value: remainLabel(item.remain), sub: '已经过去 ' + ratio + '%', dots: ratio });
    }

    const birth = stamp(p.settings.birthday);
    const ageDays = Math.max(0, (Date.now() - birth) / DAY);
    const age = ageDays / 365.2425;
    const years = num(p.settings.lifeExpectancy) || 90;
    const retire = Math.min(years, num(p.settings.retirementAge) || 65);
    const total = years * 365.2425;
    const left = Math.max(0, total - ageDays);
    const lifePct = Math.max(0, Math.min(100, pct(ageDays, total)));
    const yearPct = Math.max(0, Math.min(100, pct(now.getTime() - year.start.getTime(), year.end.getTime() - year.start.getTime())));
    const yearDay = Math.min(365, Math.max(1, Math.ceil((now.getTime() - year.start.getTime()) / DAY)));
    const donuts = el(root, 'div', undefined, 'flow-rgrid flow-rgrid-two');
    const lifeRing = card(donuts, '人生日历进度', '已过 ' + Math.floor(ageDays) + ' 天 / 预设 ' + years + ' 年', 'pie-chart');
    donutChart(lifeRing.box, [{ name: '已经过去', value: lifePct, cls: 'is-accent' }, { name: '还剩', value: 100 - lifePct, cls: 'is-muted' }], lifePct + '%', '日历进度');
    const yearRing = card(donuts, '今年时间进度', '第 ' + yearDay + ' / 365 天', 'calendar-clock');
    donutChart(yearRing.box, [{ name: '已经过去', value: yearPct, cls: 'is-accent' }, { name: '还剩', value: 100 - yearPct, cls: 'is-muted' }], yearPct + '%', '今年已过');
    const life = card(root, '人生时间线', '0 – ' + years + ' 岁 · 退休 ' + retire + ' 岁', 'route');
    const W = 680, H = 150, x0 = 42, x1 = W - 42, y = 78;
    const svg = mkSvg(life.box, W, H, '人生时间线：已过 ' + Math.floor(ageDays) + ' 天，还剩 ' + Math.floor(left) + ' 天');
    svgNode(svg, 'line', { x1: x0, y1: y, x2: x1, y2: y }, 'flow-timeline-line');
    const span = Math.max(1, years);
    const at = value => x0 + Math.max(0, Math.min(1, value / span)) * (x1 - x0);
    const tickEvery = Math.max(5, Math.ceil(years / 9 / 5) * 5);
    for (let t = 0; t <= years; t += tickEvery) {
      const x = at(t);
      svgNode(svg, 'line', { x1: x, y1: y - 4, x2: x, y2: y + 4 }, 'flow-timeline-tick');
      svgText(svg, x, y + 22, t);
    }
    const cx = at(age);
    svgNode(svg, 'line', { x1: cx, y1: y - 34, x2: cx, y2: y + 10 }, 'flow-timeline-now');
    svgNode(svg, 'circle', { cx: cx, cy: y, r: 5 }, 'flow-timeline-dot');
    svgText(svg, cx, y - 40, '你在这里 ' + Math.floor(age) + ' 岁', 'flow-chart-marker-label');
    const rx = at(retire);
    svgNode(svg, 'line', { x1: rx, y1: y - 8, x2: rx, y2: y + 4 }, 'flow-timeline-retire');
    svgText(svg, rx, y - 12, '退休 ' + retire + ' 岁', 'flow-chart-axis');
    const foot = el(life.box, 'div', undefined, 'flow-life-foot');
    for (const [label, value] of [['已走过', pct(ageDays, total) + '%'], ['已过', Math.floor(ageDays) + ' 天'], ['还剩', Math.floor(left) + ' 天']]) {
      const cell = el(foot, 'div', undefined, 'flow-life-stat'); el(cell, 'span', label); el(cell, 'strong', value);
    }
    el(life.box, 'p', '生日与预设寿命来自设置，仅作日历换算，不是寿命预测；出生当天按 1 天计入已过日历。', 'flow-note');
  }

  renderLifeCurve(root) {
    const p = this.p;
    const birth = stamp(p.settings.birthday);
    const ageDays = Math.max(0, (Date.now() - birth) / DAY);
    const age = ageDays / 365.2425;
    const years = num(p.settings.lifeExpectancy) || 90;
    const calendar = Math.max(0, Math.min(1, age / years));
    const perceived = Math.max(0, Math.min(1, Math.log(age + 1) / Math.log(years + 1)));
    el(root, 'p', '现在 ' + Math.floor(age) + ' 岁 · 感知 ' + Math.round(perceived * 100) + '% · 日历 ' + Math.round(calendar * 100) + '%', 'flow-eyebrow');
    const chartCard = card(root, '感知曲线', '感知进度按对数模型先快后慢，虚线是日历进度', 'line-chart');
    const step = Math.max(1, Math.round(years / 12));
    const ages = [];
    for (let a = 0; a <= years; a += step) ages.push(a);
    if (ages[ages.length - 1] !== years) ages.push(years);
    const markerIndex = ages.reduce((best, a, i) => Math.abs(a - age) < Math.abs(ages[best] - age) ? i : best, 0);
    lineChart(chartCard.box, {
      labels: ages.map(a => a + '岁'),
      series: [
        { name: '感知进度', values: ages.map(a => Math.min(100, Math.log(a + 1) / Math.log(years + 1) * 100)) },
        { name: '日历进度', values: ages.map(a => Math.min(100, a / years * 100)), secondary: true, dashed: true },
      ],
      yMax: 100,
      divisions: 4,
      marker: { index: markerIndex, label: '现在 ' + Math.floor(age) + ' 岁' },
      title: '感知曲线',
    });
    const dual = card(root, '双进度条', '同一段人生，日历和感知两条进度对照', 'list');
    const progressRow = (label, percent, detail) => {
      const row = el(dual.box, 'div', undefined, 'flow-progress-row');
      const head = el(row, 'div', undefined, 'flow-progress-head');
      el(head, 'span', label);
      el(head, 'span', Math.round(percent) + '%', 'flow-progress-pct');
      const bar = el(row, 'div', undefined, 'flow-progress flow-progress-lg');
      const fill = el(bar, 'span'); fill.style.width = Math.max(0, Math.min(100, percent)) + '%';
      if (detail) el(row, 'p', detail, 'flow-muted');
    };
    progressRow('日历人生进度', calendar * 100, Math.floor(age) + ' 年 / ' + years + ' 年');
    progressRow('感知人生进度', perceived * 100, '按对数感知模型换算（非健康、成就或寿命评分）');
    el(dual.box, 'p', '感知进度公式：ln(年龄 + 1) / ln(预设寿命 + 1)。它只描述“时间感受随年龄变快”的模型，不是对人生质量或寿命的预测。', 'flow-note');
  }
}

/* ------------------------------------------------------------------ */
/* ActionView                                                          */
/* ------------------------------------------------------------------ */
class ActionView extends ItemView {
  constructor(leaf, p) { super(leaf); this.p = p; this.tab = '今日'; this.checked = false; this.scan = 0; this.scope = 'Task'; this.help = false; }
  getViewType() { return 'openflow-action'; }
  getDisplayText() { return 'OpenFlow · 行动'; }
  getIcon() { return 'list-checks'; }
  async onOpen() { this.render(); }

  renderHeader(root) {
    const p = this.p;
    const head = el(root, 'header', undefined, 'flow-rhead');
    const main = el(head, 'div', undefined, 'flow-rhead-main');
    const title = el(main, 'div', undefined, 'flow-rtitle');
    icon(title, 'list-checks', 'flow-rtitle-icon flow-icon');
    el(title, 'h2', 'OpenFlow · 行动');
    el(main, 'p', '把下一步放在眼前 · 所有变更写回原文', 'flow-rsubtitle');
    const actions = el(head, 'div', undefined, 'flow-ractions');
    button(actions, '报表 ↗', p, () => p.openReport(), 'flow-btn-sm');

    const nav = el(root, 'nav', undefined, 'flow-rnav');
    const tabs = [['今日', '今日行动', 'sun'], ['未来', '未来规划', 'calendar-clock'], ['剪藏', '未读剪藏', 'bookmark'], ['checkbox', 'Checkbox', 'square-check-big']];
    tabs.forEach(([key, label, glyph]) => navButton(nav, label, glyph, p, () => { this.tab = key; this.render(); }, this.tab === key));
    const tools = el(nav, 'div', undefined, 'flow-rnav-tools');
    const toggleLabel = el(tools, 'label', undefined, 'flow-switch');
    el(toggleLabel, 'span', '显示已完成');
    const toggle = el(toggleLabel, 'input');
    toggle.type = 'checkbox';
    toggle.checked = this.checked;
    toggle.onchange = () => { this.checked = toggle.checked; this.render(); };
    iconButton(tools, 'circle-help', p, () => { this.help = !this.help; this.render(); }, '行动说明');
    iconButton(tools, 'refresh-cw', p, async () => { await p.core.rebuildIndex(); await this.render(); }, '刷新索引');
    if (this.help) {
      const help = el(root, 'div', undefined, 'flow-help');
      const h = el(help, 'div', undefined, 'flow-help-head');
      icon(h, 'info', 'flow-icon');
      el(h, 'strong', '行动说明');
      el(help, 'p', '勾选写回 frontmatter「完成时间」并归位；取消勾选把状态改回 Todo。Checkbox 页签直接改写 Markdown 原行，原文变化时拒绝覆盖。', 'flow-note');
    }
  }

  records() {
    const today = dayKey();
    const type = this.tab === '剪藏' ? 'Info' : this.scope;
    return this.p.core.files().filter(r => r.type === type)
      .filter(r => this.checked || !done(r))
      .filter(r => {
        if (this.tab === '剪藏') return true;
        const start = localDate(r.fm?.['计划开始']), end = localDate(r.fm?.['计划结束']);
        if (this.tab === '未来') return (start && start > today) || (end && end > today);
        return true;
      });
  }

  groupOf(r, today) {
    if (done(r)) return '已完成';
    const end = localDate(r.fm?.['计划结束']);
    if (end && end < today) return '已逾期任务';
    if (end) return '有计划结束';
    if (localDate(r.fm?.['计划开始'])) return '有计划开始';
    return '未排期';
  }

  group(parent, title, records, hint) {
    const node = el(parent, 'details', undefined, 'flow-group');
    node.open = true;
    const summary = el(node, 'summary', undefined, 'flow-group-head');
    icon(summary, 'chevron-down', 'flow-group-chevron flow-icon');
    el(summary, 'span', title, 'flow-group-title');
    el(summary, 'span', String(records.length), 'flow-group-count');
    if (hint) el(summary, 'span', hint, 'flow-group-hint');
    const body = el(node, 'div', undefined, 'flow-group-body');
    if (!records.length) { el(body, 'p', '没有符合条件的记录。', 'flow-muted flow-group-empty'); return; }
    records.forEach(r => this.row(body, r));
  }

  row(parent, r) {
    const p = this.p, today = dayKey();
    const row = el(parent, 'div', undefined, 'flow-row flow-action-row');
    const check = el(row, 'input', undefined, 'flow-action-check');
    check.type = 'checkbox';
    check.checked = done(r);
    check.setAttribute('aria-label', '完成 ' + r.name);
    check.onchange = safe(p, async () => {
      try {
        if (check.checked) await p.core.complete(r.path);
        else await p.core.patch(r.path, { Status: 'Todo', '完成时间': null });
        await this.render();
      } catch (e) { check.checked = !check.checked; throw e; }
    });
    if (!done(r)) {
      const buttons = el(row, 'div', undefined, 'flow-action-btns');
      button(buttons, '完成', p, async () => { await p.core.complete(r.path); await this.render(); }, 'flow-btn-sm flow-primary');
      if (r.type !== 'Info') button(buttons, '今天', p, async () => { await p.core.schedule(r.path, today, localDate(r.fm?.['计划结束']) || today); await this.render(); }, 'flow-btn-sm');
    }
    const title = el(row, 'a', r.name, 'flow-action-title');
    title.onclick = safe(p, () => openNote(p, r));
    const meta = el(row, 'div', undefined, 'flow-action-meta');
    const status = r.status || 'Todo';
    el(meta, 'span', status, 'flow-chip chip-' + status.toLowerCase().replace(/[^a-z]/g, ''));
    if (!done(r)) {
      const over = overdueDays(r);
      const end = localDate(r.fm?.['计划结束']);
      if (over > 0) el(meta, 'span', '逾期 ' + over + ' 天', 'flow-chip is-overdue');
      else if (end && end === today) el(meta, 'span', '今天截止', 'flow-chip is-today');
    }
    const start = localDate(r.fm?.['计划开始']), end = localDate(r.fm?.['计划结束']);
    el(meta, 'span', start ? '开始 ' + md(start) : '未排期', 'flow-action-date');
    if (end) el(meta, 'span', '结束 ' + md(end), 'flow-action-date');
    const dateInput = el(row, 'input', undefined, 'flow-action-dateinput');
    dateInput.type = 'date';
    dateInput.value = start;
    dateInput.title = '修改「' + r.name + '」的计划开始';
    dateInput.setAttribute('aria-label', '计划日期 ' + r.name);
    dateInput.hidden = true;
    if (!done(r)) {
      const sched = el(row, 'button', undefined, 'flow-action-sched');
      sched.type = 'button';
      sched.title = '修改计划开始';
      sched.setAttribute('aria-label', '修改「' + r.name + '」的计划开始');
      icon(sched, 'calendar-cog', 'flow-icon');
      sched.onclick = safe(p, () => { dateInput.hidden = false; try { dateInput.focus(); } catch (_) { /* jsdom */ } });
    }
    dateInput.onchange = safe(p, async () => {
      if (dateInput.value) await p.core.schedule(r.path, dateInput.value, end || dateInput.value);
      else await p.core.patch(r.path, { '计划开始': null });
      await this.render();
    });
  }

  async render() {
    const version = ++this.scan, p = this.p, root = this.contentEl;
    clear(root);
    root.classList.add('flow-report', 'flow-action');
    root.style.setProperty('--flow-accent', p.settings.accent || '#86c5a8');
    this.renderHeader(root);
    const body = el(root, 'div', undefined, 'flow-rbody flow-action-body');
    if (this.tab === 'checkbox') { await this.renderCheckbox(body, version); return; }

    if (this.tab === '今日' || this.tab === '未来') {
      const seg = el(body, 'div', undefined, 'flow-segline');
      const segments = el(seg, 'div', undefined, 'flow-segments');
      for (const [key, label] of [['Task', '任务清单'], ['Project', '项目清单']]) {
        const b = el(segments, 'button', label, key === this.scope ? 'is-active' : '');
        b.type = 'button';
        b.onclick = safe(p, () => { this.scope = key; this.render(); });
      }
      el(seg, 'span', '(Beta)', 'flow-beta');
      el(seg, 'span', this.tab === '今日' ? '今天 · ' + todayLabel() : '未来规划', 'flow-segline-hint');
    }

    const records = this.records().sort((a, b) => {
      const ae = localDate(a.fm?.['计划结束']), be = localDate(b.fm?.['计划结束']);
      if (ae && be) return ae.localeCompare(be);
      return ae ? -1 : be ? 1 : 0;
    });
    if (this.tab === '今日') {
      const today = dayKey();
      const groups = new Map();
      for (const r of records) { const key = this.groupOf(r, today); (groups.get(key) || groups.set(key, []).get(key)).push(r); }
      const order = ['已逾期任务', '有计划结束', '有计划开始', '未排期', '已完成'];
      for (const name of order) {
        if (!groups.has(name)) continue;
        this.group(body, name, groups.get(name), name === '已逾期任务' ? '计划结束' : name === '有计划结束' ? '计划结束' : name === '有计划开始' ? '计划开始' : '');
      }
      if (!records.length) empty(body, '今天没有待办行动', '新建任务或项目后会出现在这里；逾期与未来计划会按计划日期自动分组。', 'list-checks');
    } else if (this.tab === '未来') {
      if (!records.length) empty(body, '未来还没有安排', '给任务或项目填写「计划开始 / 计划结束」后会出现在这里。', 'calendar-clock');
      else { el(body, 'p', records.length + ' 项未来计划', 'flow-rcaption'); this.group(body, '未来规划', records, '计划开始'); }
    } else {
      if (!records.length) empty(body, '没有未读剪藏', '剪藏状态变为 Done 后会自动归位。', 'bookmark');
      else { el(body, 'p', records.length + ' 条未读剪藏', 'flow-rcaption'); this.group(body, '未读剪藏', records, '状态'); }
    }
  }

  async renderCheckbox(root, version) {
    const p = this.p;
    el(root, 'p', '逐行读取 Markdown 任务；修改前核对原行，冲突时拒绝覆盖。', 'flow-rcaption');
    let count = 0;
    for (const f of p.app.vault.getMarkdownFiles()) {
      let text;
      try { text = await p.app.vault.cachedRead(f); } catch (e) { p.notify(e.message); continue; }
      if (version !== this.scan) return;
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*)$/);
        if (!match || (!this.checked && match[2] !== ' ')) continue;
        count++;
        const row = el(root, 'div', undefined, 'flow-row flow-check-row');
        const check = el(row, 'input');
        check.type = 'checkbox';
        check.checked = match[2] !== ' ';
        const line = i, original = lines[i];
        el(row, 'span', match[4], 'flow-check-text');
        const anchor = el(row, 'a', f.basename + ':' + (i + 1), 'flow-check-file');
        anchor.onclick = safe(p, () => openFile(p, f.path));
        check.onchange = safe(p, async () => {
          try {
            const update = source => {
              const parts = source.split('\n');
              if (parts[line] !== original) throw Error('原文已变化，请刷新后重试');
              parts[line] = match[1] + (check.checked ? 'x' : ' ') + match[3] + match[4];
              return parts.join('\n');
            };
            if (p.app.vault.process) await p.app.vault.process(f, update);
            else await p.app.vault.modify(f, update(await p.app.vault.read(f)));
            await this.render();
          } catch (e) { check.checked = !check.checked; throw e; }
        });
      }
    }
    if (!count) empty(root, '没有匹配的 Markdown checkbox', '当前库中没有未完成的 - [ ] 任务行。', 'square-check-big');
  }
}

exports.ReportView = ReportView;
exports.ActionView = ActionView;
