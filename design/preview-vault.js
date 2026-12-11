#!/usr/bin/env node
'use strict';
/*
 * 用真实测试仓库的数据渲染视图（离线），用来在部署前检查真实数据下会不会炸/错乱。
 *   node design/preview-vault.js --view report --tab overview --out design/preview/real-overview.html
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const VAULT = process.env.VAULT || '/sdcard/Documents/测试版';
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const view = arg('view', 'report');
const tab = arg('tab', view === 'panel' ? 'dock' : view === 'action' ? 'list' : 'overview');
const out = arg('out', path.join(ROOT, 'design/preview', `vault-${view}-${tab}.html`));
const width = Number(arg('width', 390));
const height = Number(arg('height', 844));

const env = require(path.join(ROOT, 'tests', 'register'));
const obsMock = require(path.join(ROOT, 'tests', 'mock-obsidian.js'));
obsMock.Platform.isMobile = true;
obsMock.Platform.isDesktop = false;
obsMock.Platform.isMobileApp = true;
const FlowReborn = require(path.join(ROOT, 'main.js'));

function walk(dir, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (name === '.obsidian' || name === '.git' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const rel = base ? base + '/' + name : name;
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...walk(full, rel));
    else out.push({ rel, full });
  }
  return out;
}

(async () => {
  env.reset();
  const app = env.createApp();
  const files = walk(VAULT);
  const dirs = new Set();
  for (const f of files) {
    const parts = f.rel.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  for (const d of [...dirs].sort((a, b) => a.split('/').length - b.split('/').length)) {
    try { await app.vault.createFolder(d); } catch (_) { /* exists */ }
  }
  for (const f of files) {
    try {
      if (f.rel.endsWith('.md') || f.rel.endsWith('.base') || f.rel.endsWith('.canvas')) {
        await app.vault.create(f.rel, fs.readFileSync(f.full, 'utf8'));
      }
    } catch (_) { /* ignore duplicates */ }
  }
  if (argv.includes('--dark')) document.body.classList.add('theme-dark');
  let data = { settings: {}, data: {} };
  try { data = JSON.parse(fs.readFileSync(path.join(VAULT, '.obsidian', 'plugins', 'openflow', 'data.json'), 'utf8')); } catch (_) { /* default */ }
  app.__pluginData = data;
  const plugin = new FlowReborn(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  await new Promise(r => setTimeout(r, 50));
  await env.flush();
  const leaf = view === 'report' ? await plugin.openReport(tab)
    : view === 'action' ? await plugin.openAction()
      : await plugin.openPanel(tab === 'dock' ? undefined : ({ capture: '速记', recent: '收藏', focus: '专注', checkin: '打卡', creation: '创作' })[tab]);
  if (view === 'action' && tab !== 'list') { leaf.view.tab = tab; await leaf.view.render(); }
  const sub = arg('sub', '');
  if (sub) { const st = leaf.view._uiState || (leaf.view._uiState = {}); st.timeView = sub; await leaf.view.render(); }
  const host = leaf.view.contentEl;
  const cssFiles = ['imported.css', 'shell.css'];
  const css = cssFiles.map(f => fs.readFileSync(path.join(ROOT, 'src/styles', f), 'utf8')).join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css}</style>
<style>html,body{margin:0;padding:0;height:100%;background:${argv.includes('--dark') ? '#111' : '#e9e9ea'};font-family:-apple-system,"Noto Sans","PingFang SC",sans-serif}button{font:inherit;color:inherit;background:transparent;border:0;padding:0;cursor:pointer;text-align:center}#mount{width:${width}px;height:${height}px;overflow:hidden;margin:0 auto;background:${argv.includes('--dark') ? '#1e1e20' : '#fff'}}</style></head>
<body><div id="mount">${host.outerHTML}</div></body></html>`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log('written', out, (html.length / 1024).toFixed(0) + 'KB', 'records:', plugin.core.files().length);
})().catch(e => { console.error(e); process.exit(1); });
