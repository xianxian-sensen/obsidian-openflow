'use strict';
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const object = require('../src/views/report/object');

test('饼图图例不再伪装成打开 Base 视图的按钮', () => {
  const root = document.createElement('div');
  const calls = [];
  const now = new Date('2026-12-12T12:00:00');
  object.render(root, {
    now, state: { reportRange: 7 }, settings: {}, app: {},
    records: [{ type: 'Note', path: '笔记/想法.md', name: '想法', noteType: 'Idea', words: 120, created: now.getTime(), fm: {} }],
    actions: { help: (...args) => calls.push(args), notify: (...args) => calls.push(args) },
  }, { type: 'Note' });
  const keys = [...root.querySelectorAll('.flow-dash-pie-key')];
  assert.ok(keys.length > 0, '应渲染饼图图例');
  for (const key of keys) {
    assert.equal(key.getAttribute('role'), null, '图例不应声明 button 角色');
    assert.equal(key.getAttribute('tabindex'), null, '图例不应进入键盘按钮序列');
    assert.equal(key.getAttribute('aria-label'), null, '图例不应承诺打开 Base 视图');
    assert.doesNotMatch(key.getAttribute('title') || '', /打开/);
    key.click();
  }
  assert.equal(calls.length, 0, '点击图例不应再弹说明或假跳转');
});
