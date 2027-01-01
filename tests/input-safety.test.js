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

test('创作草稿：可切当前笔记/全部草稿，卡片标注可点击来源，未绑定单独说明', () => {
  const opened = [];
  const drafts = [
    { id: 'd1', path: '笔记/当前.md', text: '当前笔记里的草稿', created: new Date('2027-01-01T10:00:00').getTime() },
    { id: 'd2', path: '笔记/另一篇.md', text: '另一篇笔记的草稿', created: new Date('2027-01-01T11:00:00').getTime() },
    { id: 'd3', path: '', text: '没绑定笔记的草稿', created: new Date('2027-01-01T09:00:00').getTime() },
  ];
  const root = document.createElement('div');
  const ctx = {
    now: new Date('2027-01-01T12:00:00'),
    state: { tab: 'creation', creationMode: 'draft' },
    app: { captures: [], drafts },
    settings: { dailyFolder: '日记' }, records: [], current: { path: '笔记/当前.md', name: '当前' },
    mobile: true, actions: { openPath: p => opened.push(p) },
  };
  ctx.rerender = () => render(root, ctx, { tab: 'creation' });
  render(root, ctx, { tab: 'creation' });

  const scopeButtons = [...root.querySelectorAll('.flow-creation-draft-scope-btn')];
  assert.deepEqual(scopeButtons.map(b => b.textContent), ['当前笔记 1', '全部草稿 3']);
  assert.equal(scopeButtons[0].getAttribute('aria-selected'), 'true');
  assert.equal(root.querySelector('.flow-scratch-buffer-input').getAttribute('placeholder'), '草稿保存到当前笔记');
  let cards = [...root.querySelectorAll('.flow-scratch-buffer-card')];
  assert.equal(cards.length, 1);
  assert.match(cards[0].textContent, /当前笔记里的草稿/);
  const source = root.querySelector('.flow-scratch-buffer-card-source');
  assert.equal(source.tagName, 'BUTTON');
  assert.equal(source.textContent, '来自：当前.md');
  source.click();
  assert.deepEqual(opened, ['笔记/当前.md']);

  scopeButtons[1].click();
  cards = [...root.querySelectorAll('.flow-scratch-buffer-card')];
  assert.equal(cards.length, 3);
  const sources = [...root.querySelectorAll('.flow-scratch-buffer-card-source')].map(el => [el.tagName, el.textContent]);
  assert.ok(sources.some(([tag, text]) => tag === 'BUTTON' && text === '来自：另一篇.md'));
  assert.ok(sources.some(([tag, text]) => tag === 'SPAN' && text === '来自：未绑定笔记'));

  ctx.current = null;
  ctx.state.creationDraftScope = undefined;
  ctx.rerender();
  const noDocButtons = [...root.querySelectorAll('.flow-creation-draft-scope-btn')];
  assert.equal(noDocButtons[0].disabled, true);
  assert.equal(noDocButtons[1].getAttribute('aria-selected'), 'true');
  assert.equal(root.querySelector('.flow-scratch-buffer-input').getAttribute('placeholder'), '草稿不绑定笔记，保存到全部草稿');
  assert.equal(root.querySelectorAll('.flow-scratch-buffer-card').length, 3);
});
