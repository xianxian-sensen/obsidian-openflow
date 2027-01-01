'use strict';
const { applyRootTheme } = require('../theme');
/*
 * src/ui/dom.js — tiny DOM builder shared by every OpenFlow view.
 *
 * Views are plain DOM renderers (no framework) so the same code can run inside
 * Obsidian and inside the offline preview harness (design/preview.js).
 */
const { themeVars } = require('./color');

const isNode = v => v instanceof Node;
const SVG_NS = 'http://www.w3.org/2000/svg';

function applyStyle(el, style) {
  if (!style) return;
  if (typeof style === 'string') { el.setAttribute('style', style); return; }
  for (const [k, v] of Object.entries(style)) {
    if (v === undefined || v === null) continue;
    if (k.startsWith('--')) el.style.setProperty(k, String(v));
    else el.style[k] = v;
  }
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') el.appendChild(document.createTextNode(String(child)));
    else if (isNode(child)) el.appendChild(child);
  }
}

/**
 * h('div', {class:'a', text:'x', onclick:fn, style:{}}, child1, child2)
 * Attributes: class/className, text, html (raw), style, on* handlers, dataset,
 * aria-*, everything else via setAttribute.
 */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class' || key === 'className') el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
      else if (key === 'text') el.textContent = value;
      else if (key === 'html') el.innerHTML = value;
      else if (key === 'style') applyStyle(el, value);
      else if (key === 'dataset') for (const [k, v] of Object.entries(value)) el.dataset[k] = v;
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

/** Raw inline SVG markup (icons are copied verbatim from the demo for 1:1 look). */
function svg(markup) {
  const wrap = document.createElement('span');
  wrap.innerHTML = markup;
  const node = wrap.firstElementChild;
  return node || document.createTextNode('');
}

/** Wrap a demo icon path list into a 24x24 stroke icon like the demo. */
function strokeIcon(paths, opts = {}) {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('class', opts.class || 'svg-icon');
  el.setAttribute('fill', 'none');
  el.setAttribute('focusable', 'false');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('stroke-width', String(opts.width || 1.8));
  el.setAttribute('viewBox', '0 0 24 24');
  if (opts.aria) el.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, opts.tag || 'path');
    for (const [k, v] of Object.entries(d)) p.setAttribute(k, String(v));
    el.appendChild(p);
  }
  return el;
}

const nf = new Intl.NumberFormat('zh-CN');
const fmtNum = n => nf.format(Math.round(Number(n) || 0));


/**
 * 数字滚动：先把最终值写进 DOM（预览/测试/无动画环境保持稳定），
 * 再在真实 Obsidian 里从 0 滚到目标值（尊重 prefers-reduced-motion）。
 * 通过 .app-container 判定真实宿主：jsdom 预览与单测没有这个节点。
 */
function countUp(node, value, opts = {}) {
  const text = String(value == null ? '' : value);
  node.textContent = text;
  const raw = Number(text.replace(/,/g, ''));
  if (!Number.isFinite(raw)) return node;
  const doc = node.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.querySelector || !doc.querySelector('.app-container')) return node;
  const win = doc.defaultView;
  if (!win || typeof win.requestAnimationFrame !== 'function') return node;
  try {
    if (win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches) return node;
  } catch (_) { /* ignore */ }
  const decimals = opts.decimals !== undefined ? opts.decimals : (text.includes('.') ? 1 : 0);
  const fmt = n => {
    if (decimals > 0) return String(Number(n.toFixed(decimals)));
    return nf.format(Math.round(n));
  };
  const duration = opts.duration || 460;
  const started = (win.performance && win.performance.now) ? win.performance.now() : Date.now();
  let first = true;
  const step = now => {
    if (first) { first = false; node.textContent = fmt(0); }
    const p = Math.min(1, Math.max(0, ((Number(now) || 0) - started) / duration));
    const eased = 1 - Math.pow(1 - p, 3);
    node.textContent = p >= 1 ? text : fmt(raw * eased);
    if (p < 1) win.requestAnimationFrame(step);
  };
  win.requestAnimationFrame(step);
  return node;
}

const pad2 = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const weekdayCN = d => '日一二三四五六'[d.getDay()];
const dateCN = d => `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${weekdayCN(d)}`;
const shortDateCN = d => `${d.getMonth() + 1}月${d.getDate()}日`;
const shortMD = d => `${d.getMonth() + 1}/${d.getDate()}`; // demo：M/D 不补零（1/5 而非 01/05）
const mmdd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${m[2]}/${m[3]}` : String(s || ''); };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/**
 * Mount helpers: every OpenFlow view lives in
 *   <div class="obsidian-sim openflow-surface [is-mobile] [theme-dark]" style="--flow-*:...">
 *     <div class="workspace-leaf-content" data-type="..."><div class="view-content ...">
 * because the plugin CSS is scoped to `.obsidian-sim` for its design tokens.
 */
function surface(root, ctx, dataType) {
  root.classList.add('obsidian-sim', 'openflow-surface');
  // 平板也是 is-mobile（Obsidian 移动端），但布局规则完全不同：别再挂 is-phone，
  // 否则平板会吃到手机的全屏弹窗和 44px 触摸尺寸。
  if (ctx.tablet) root.classList.add('is-mobile', 'is-tablet');
  else if (ctx.mobile) root.classList.add('is-mobile', 'is-phone', 'is-mobile-layout');
  applyRootTheme(root, !!ctx.dark);
  const { vars } = themeVars(ctx.settings && ctx.settings.themeId || 'mint', {
    dark: !!ctx.dark,
    customColor: ctx.settings && ctx.settings.accent,
    document,
  });
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  if (ctx.settings && ctx.settings.accent) {
    // custom accent from the existing plugin settings wins when no theme id is set
  }
  const leaf = h('div', { class: 'workspace-leaf-content', 'data-type': dataType });
  root.appendChild(leaf);
  return leaf;
}

/** Standard empty-state block used across the product. */
function emptyState(text) {
  return h('div', { class: 'flow-empty', text });
}

/**
 * ISO-8601 周次：周一为一周第一天，跨年按「这一周属于哪一年的第几周」算。
 * 速记卡以前用的是「年内第几天 ÷ 7」的近似公式，12 月会整体多算一周
 * （12-12 是第 50 周，会被显示成第 51 周），标签和网格的周边界对不上。
 */
function isoWeek(date) {
  const t = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7)); // 挪到该周的周四
  const firstThu = new Date(t.getFullYear(), 0, 4);
  return Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getDay() + 6) % 7)) / 7) + 1;
}

module.exports = { h, svg, strokeIcon, surface, emptyState, fmtNum, countUp, dayKey, dateCN, shortDateCN, shortMD, mmdd, pct, pad2, weekdayCN, isoWeek, applyStyle };
