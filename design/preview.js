#!/usr/bin/env node
'use strict';
/*
 * Offline preview for a single OpenFlow view.
 *
 *   node design/preview.js --view report --tab overview --out design/preview/x.html [--dark] [--desktop]
 *
 * Renders the real src/views renderer with demo-shaped sample data (design/sample.js)
 * inside jsdom, then writes a standalone HTML page that includes the plugin CSS.
 * Screenshot it with design/shot.sh and compare against design/shots/.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true) : fallback;
};

const view = arg('view', 'report');
const tab = arg('tab', view === 'panel' ? 'dock' : view === 'action' ? 'list' : view === 'report' ? 'overview' : 'dock');
const dark = !!arg('dark', false);
const desktop = !!arg('desktop', false);
const out = String(arg('out', path.join(ROOT, 'design/preview', `${view}-${tab}.html`)));

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'app://obsidian.md/index.html', pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
for (const name of ['Node', 'Element', 'HTMLElement', 'SVGElement', 'DocumentFragment', 'Event', 'CustomEvent', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame']) {
  if (name in dom.window) global[name] = dom.window[name];
}
global.window.matchMedia = global.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

const { makeCtx } = require('./sample');
const ctx = makeCtx({ mobile: !desktop, dark });
ctx.tab = tab;
// 可选的视图内部状态种子：--report-tab time --time-view 字数统计 --state reportRange=90
ctx.state = {};
const reportTab = arg('report-tab', null);
if (reportTab && reportTab !== true) ctx.state.reportTab = String(reportTab);
const timeView = arg('time-view', null);
if (timeView && timeView !== true) ctx.state.timeView = String(timeView);
const creationMode = arg('creation-mode', null);
if (creationMode && creationMode !== true) ctx.state.creationMode = String(creationMode);
const dockArg = arg('dock', null);
if (dockArg !== null && dockArg !== true) ctx.app.dockCommon = String(dockArg).split(',').filter(Boolean);
const stateArg = arg('state', null);
if (stateArg && stateArg !== true) {
  for (const pair of String(stateArg).split(',')) {
    const [k, v] = pair.split('=');
    if (!k) continue;
    ctx.state[k] = /^\d+$/.test(v) ? Number(v) : v;
  }
}

const host = document.getElementById('root');
host.style.width = desktop ? '100%' : '390px';
host.style.height = desktop ? '100vh' : '844px';
host.style.overflow = 'hidden';
const root = document.createElement('div');
root.style.width = '100%';
root.style.height = '100%';
host.appendChild(root);

const mod = require(path.join(ROOT, 'src', 'views', view + '.js'));
const promise = Promise.resolve(mod.render(root, ctx, { tab }));
promise.then(() => {
  const cssFiles = ['imported.css', 'shell.css', 'object-extra.css', 'areas-extra.css', 'time-extra.css', 'panel-extra.css', 'action-extra.css'];
  const css = cssFiles.map(f => {
    const p = path.join(ROOT, 'src/styles', f);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  }).join('\n');
  const shim = `
  html,body{margin:0;padding:0;height:100%;background:${dark ? '#1e1e20' : '#e9e9ea'};font-family:-apple-system,"Noto Sans","PingFang SC",sans-serif}
  /* 模拟 Obsidian 的基础控件重置（真机上由 Obsidian 自带样式提供） */
  button{font:inherit;color:inherit;background:transparent;border:0;padding:0;cursor:pointer;text-align:center}
  input,textarea,select{font:inherit;color:inherit}
  #root{margin:0 auto;position:relative}
  `;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css}</style><style>${shim}</style></head><body>${root.outerHTML}
<script>window.__PREVIEW__ = true;</script></body></html>`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log('preview written:', out, `(${(html.length / 1024).toFixed(0)} KB)`);
}).catch(err => { console.error(err); process.exit(1); });
