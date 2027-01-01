'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const env = require('./register');
const { accentInk, accentSolid, FlowSettingTab } = require('../src/settings');
const Plugin = require('../main');

test('设置页强调色自动选择可读前景色', () => {
  assert.equal(accentInk('#86c5a8'), '#10231b', '浅薄荷底应使用深墨字');
  assert.equal(accentInk('#123456'), '#ffffff', '深色底应使用白字');
});

test('设置页选中导航与主按钮不再直接用浅薄荷当文字色', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'settings.css'), 'utf8');
  assert.match(css, /\.flow-settings \.flow-settings-nav-item\.is-active\{[^}]*color: var\(--flow-accent-text/);
  assert.match(css, /\.flow-settings \.flow-setting-button\.is-primary\{[^}]*color: var\(--flow-on-accent-solid/);
  assert.doesNotMatch(css, /\.flow-settings \.flow-setting-button\.is-primary\{[^}]*color: var\(--text-on-accent/);
});

test('主按钮深底令牌在浅色模式下对白字达到 4.5:1', () => {
  const { contrast } = require('../src/ui/color');
  const solid = accentSolid('#86c5a8', false);
  const csv = [1, 3, 5].map(i => parseInt(solid.slice(i, i + 2), 16)).join(',');
  assert.ok(contrast(csv, '255,255,255') >= 4.5, `浅薄荷主按钮应压深到可读：${solid}`);
  assert.equal(accentInk(solid), '#ffffff');
  assert.equal(accentSolid('#86c5a8', true), '#86c5a8', '深色模式保留明亮强调色底');
});

test('设置页根节点写入与强调色匹配的前景变量', async () => {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { startupPanel: false, accent: '#86c5a8' }, data: {} };
  const plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  try {
    const tab = new FlowSettingTab(app, plugin);
    tab.display();
    assert.equal(tab.containerEl.style.getPropertyValue('--flow-accent'), '#86c5a8');
    assert.equal(tab.containerEl.style.getPropertyValue('--flow-accent-ink'), '#10231b');
    assert.equal(tab.containerEl.style.getPropertyValue('--flow-on-accent-solid'), '#ffffff');
    assert.ok(tab.containerEl.style.getPropertyValue('--flow-accent-solid').startsWith('#'), '应写入深底实色令牌');
    assert.ok(tab.containerEl.style.getPropertyValue('--flow-accent-text').startsWith('#'), '应写入可读强调文字令牌');
  } finally { plugin.onunload(); env.reset(); }
});
