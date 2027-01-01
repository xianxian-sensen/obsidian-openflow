'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { themeVars } = require('../src/ui/color');

test('主题令牌生成可读的强调三件套（浅色深底白字 / 深色亮底深字）', () => {
  const light = themeVars('mint', { dark: false }).vars;
  assert.equal(light['--flow-accent-surface-source'], '#e9f7f0');
  assert.equal(light['--flow-accent-text-source'], 'rgb(30,110,80)');
  assert.equal(light['--flow-accent-solid-source'], 'rgb(30,110,80)');
  assert.equal(light['--flow-on-accent-solid-source'], '#ffffff');

  const dark = themeVars('mint', { dark: true }).vars;
  assert.equal(dark['--flow-accent-text-source'], 'rgb(140,205,170)');
  assert.equal(dark['--flow-accent-solid-source'], 'rgb(140,205,170)');
  assert.equal(dark['--flow-on-accent-solid-source'], '#10231b');
  assert.match(dark['--flow-accent-surface-source'], /^color-mix\(/);
});

test('统一样式最后加载并覆盖按钮/页签/范围/行动筛选的旧配色入口', () => {
  const root = path.join(__dirname, '..');
  const build = fs.readFileSync(path.join(root, 'scripts', 'build.js'), 'utf8');
  assert.match(build, /'modal-form\.css', 'unify\.css'\]/);
  const unify = fs.readFileSync(path.join(root, 'src', 'styles', 'unify.css'), 'utf8');
  assert.match(unify, /--flow-accent-surface:/);
  assert.match(unify, /--flow-accent-text:/);
  assert.match(unify, /--flow-accent-solid:/);
  assert.match(unify, /--flow-on-accent-solid:/);
  assert.match(unify, /\.flow-core-button-primary:not\(#\\#\)[\s\S]*background: var\(--flow-accent-solid\) !important/);
  assert.match(unify, /\.flow-report-range-button:not\(#\\#\)[\s\S]*height: 32px !important/);
  assert.match(unify, /\.flow-panel-tabs:not\(#\\#\)[\s\S]*flex: 0 0 auto !important/);
  const built = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.ok(built.includes('--flow-accent-solid'), '构建后的 styles.css 应包含统一样式');
});
