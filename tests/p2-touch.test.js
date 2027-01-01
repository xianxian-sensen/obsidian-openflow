'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', name), 'utf8');

test('P2-2：草稿折叠行数、文本按钮与行动分组折叠都有 ≥32px 触控尺寸', () => {
  const unify = read('unify.css');
  assert.match(unify, /\.flow-scratch-buffer-line-count:not\(#\\#\)\s*\{[\s\S]*?width: 32px !important;[\s\S]*?height: 32px !important;/);
  assert.match(unify, /\.flow-scratch-buffer-line-count:not\(#\\#\)::after\s*\{[\s\S]*?inset: -2px;/);
  assert.match(unify, /\.flow-core-text-button:not\(#\\#\),[\s\S]*?min-height: 32px !important;/);
  assert.match(unify, /\.flow-action-tier-tag:not\(#\\#\)\s*\{[\s\S]*?height: 32px !important;[\s\S]*?min-height: 32px !important;/);
  assert.match(unify, /\.flow-action-tier-count:not\(#\\#\)\s*\{[\s\S]*?min-width: 24px;[\s\S]*?height: 24px;/);
  assert.match(unify, /\.flow-favorite-group-toggle:not\(#\\#\)[\s\S]*?height: 32px !important;/);
});

test('P2-2：日期清除、设置导航、河流暂停/停止/番茄操作不再低于 32–36px', () => {
  const modal = read('modal-form.css');
  assert.match(modal, /\.flow-form-pill-clear\s*\{[\s\S]*?flex: 0 0 32px;[\s\S]*?width: 32px;[\s\S]*?height: 32px;/);
  const settings = read('settings.css');
  assert.match(settings, /\.flow-settings \.flow-settings-nav-item\{[\s\S]*?min-height: 32px;/);
  assert.match(settings, /\.flow-settings \.flow-settings-search-clear\{[\s\S]*?min-height: 32px;[\s\S]*?height: 32px;/);
  const river = read('river.css');
  assert.match(river, /\.river-tabs-track \{[\s\S]*?height: 44px;/);
  assert.match(river, /\.river-tabs-sub-option \{[\s\S]*?height: 100%;/);
  assert.match(river, /\.river-tabs-title \{[\s\S]*?height: 100%;/);
  assert.match(river, /\.river-stop \{[\s\S]*?border-radius: 999px;/);
  const panel = read('river-panel.css');
  assert.match(panel, /\.flow-unified-panel-slot\.flow-river-view \.river-stop \{[\s\S]*?height: var\(--flow-btn-h\);/);
  assert.match(panel, /\.river-stop:not\(\.is-ghost\) \{[\s\S]*?background: var\(--flow-primary\);/);
  const unify = read('unify.css');
  assert.doesNotMatch(unify, /\.river-go:not\(#\\#\)/, '不再重染河流主按钮');
  assert.doesNotMatch(unify, /\.river-tabs:not\(#\\#\)/, '不再用全局高优先级规则重排嵌套切换控件');
  assert.match(unify, /\.river-stop:not\(#\\#\)::before\s*\{[\s\S]*?inset: -4px -2px;/);
});
