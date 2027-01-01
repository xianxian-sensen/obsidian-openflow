'use strict';
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { render } = require('../src/views/panel');

function draw(state = {}) {
  const root = document.createElement('div');
  render(root, {
    now: new Date('2027-01-01T12:00:00'),
    state: { tab: 'recent', ...state },
    app: {
      favorites: [{ path: '笔记/收藏笔记.md', name: '收藏笔记' }],
      favoriteGroups: [],
      recent: [{ path: '笔记/最近打开.md', name: '最近打开' }],
    },
    settings: {}, records: [], current: { path: '笔记/收藏笔记.md' }, mobile: true, actions: {},
  }, { tab: 'recent' });
  return root;
}

test('收藏页签默认落在收藏子页，不再先显示最近打开', () => {
  const root = draw();
  const active = root.querySelector('.flow-favorites-subtab.is-active');
  assert.equal(active.textContent, '收藏');
  assert.match(root.textContent, /收藏笔记/);
  assert.doesNotMatch(root.textContent, /最近打开\.md/);
});

test('手动切到最近打开后仍显示最近文档', () => {
  const root = draw({ recentTab: '最近打开' });
  assert.equal(root.querySelector('.flow-favorites-subtab.is-active').textContent, '最近打开');
  assert.match(root.textContent, /最近打开/);
  assert.doesNotMatch(root.textContent, /收藏笔记/);
});
