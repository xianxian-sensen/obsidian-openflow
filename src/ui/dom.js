'use strict';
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
  if (ctx.mobile) root.classList.add('is-mobile', 'is-phone', 'is-mobile-layout');
  if (ctx.dark) root.classList.add('theme-dark');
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

module.exports = { h, svg, strokeIcon, surface, emptyState, fmtNum, dayKey, dateCN, shortDateCN, shortMD, mmdd, pct, pad2, weekdayCN, applyStyle };
