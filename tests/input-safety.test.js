'use strict';
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const env = require('./register');
const { render } = require('../src/views/panel');

function keydown(target, init = {}) {
  const ev = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(ev);
  return ev;
}
function composing(target) {
  const ev = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'isComposing', { value: true });
  target.dispatchEvent(ev);
  return ev;
}
function renderPanel(tab, mobile, actions, extra = {}) {
  const root = document.createElement('div');
  const ctx = Object.assign({
    now: new Date('2027-01-01T12:00:00'),
    state: { tab, captureCalendarCollapsed: true, creationMode: 'draft' },
    app: { captures: [], drafts: [] }, settings: { dailyFolder: '日记' }, records: [], current: { path: '笔记/a.md', name: 'a' },
    mobile, actions,
  }, extra);
  render(root, ctx, { tab });
  return root;
}

test('移动端单行输入弹窗占满整行：媒体查询不再覆盖整行行布局', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'modal-form.css'), 'utf8');
  assert.match(css, /\.flow-form-row\.flow-form-row-full\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  const mobile = css.slice(css.indexOf('@media (max-width: 600px)'));
  assert.match(mobile, /\.flow-form-row\.flow-form-row-full\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

test('速记：中文输入法选字回车不提交；手机回车留给换行，桌面回车提交', async () => {
  env.reset();
  const calls = [];
  const root = renderPanel('capture', true, { capture: (text, day) => { calls.push([text, day]); } });
  const input = root.querySelector('.flow-quick-capture-input');
  input.value = '拼音候选';
  assert.equal(composing(input).defaultPrevented, false);
  assert.equal(calls.length, 0);
  const k229 = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  Object.defineProperty(k229, 'keyCode', { value: 229 });
  input.dispatchEvent(k229);
  assert.equal(calls.length, 0);
  assert.equal(keydown(input).defaultPrevented, false, '手机回车应交给 textarea 换行');
  assert.equal(calls.length, 0);

  const deskRoot = renderPanel('capture', false, { capture: (text, day) => { calls.push([text, day]); } });
  const deskInput = deskRoot.querySelector('.flow-quick-capture-input');
  deskInput.value = '桌面提交';
  assert.equal(keydown(deskInput).defaultPrevented, true);
  await env.flush();
  assert.deepEqual(calls, [['桌面提交', '2027-01-01']]);
  env.reset();
});

test('草稿：中文输入法选字回车不保存；手机回车换行，桌面回车保存', async () => {
  env.reset();
  const calls = [];
  const actions = { addDraft: (p, text) => { calls.push([p, text]); } };
  const root = renderPanel('creation', true, actions);
  const input = root.querySelector('.flow-scratch-buffer-input');
  input.value = '草稿候选';
  composing(input);
  assert.equal(calls.length, 0);
  keydown(input);
  assert.equal(calls.length, 0, '手机回车不应提交草稿');

  const deskRoot = renderPanel('creation', false, actions);
  const deskInput = deskRoot.querySelector('.flow-scratch-buffer-input');
  deskInput.value = '桌面草稿';
  assert.equal(keydown(deskInput).defaultPrevented, true);
  await env.flush();
  assert.deepEqual(calls, [['笔记/a.md', '桌面草稿']]);
  env.reset();
});
