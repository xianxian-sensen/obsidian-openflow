'use strict';
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const object = require('../src/views/report/object');
const overview = require('../src/views/report/overview');
const areas = require('../src/views/report/areas');
const activity = require('../src/views/report/time/activity');
const words = require('../src/views/report/time/words');
const life = require('../src/views/report/time/life');

const makeCtx = () => ({
  now: new Date('2026-12-12T12:00:00'), state: { reportRange: 7 },
  records: [], app: {}, settings: {}, actions: {},
});
const HELP_MARK = '<circle cx="12" cy="12" r="10"></circle>';
const QUESTION = 'M9.09 9a3 3 0 0 1 5.83 1';

function assertHelpIcons(root, label) {
  const icons = [...root.querySelectorAll('.flow-dash-icon.is-help')];
  assert.ok(icons.length > 0, label + '应至少有一个帮助按钮');
  for (const icon of icons) {
    assert.match(icon.innerHTML, /circle cx="12" cy="12" r="10"/, label + '帮助按钮应为圆形图标');
    assert.match(icon.innerHTML, /M9\.09 9a3 3 0 0 1 5\.83 1/, label + '帮助按钮应为问号图标');
  }
}

test('报表口径说明帮助按钮统一使用圆形问号图标', () => {
  const pages = [];
  {
    const root = document.createElement('div');
    object.render(root, makeCtx(), { type: 'Task' });
    pages.push(['任务报表', root]);
  }
  {
    const root = document.createElement('div');
    overview.render(root, makeCtx());
    pages.push(['总览报表', root]);
  }
  {
    const root = document.createElement('div');
    const c = makeCtx();
    c.records = [
      { path: '领域/学习.md', name: '学习', type: 'Area', fm: {}, links: [] },
      { path: '笔记/关联.md', name: '关联', type: 'Note', fm: { 关联领域: ['[[学习]]'] }, links: [], created: c.now.getTime(), modified: c.now.getTime() },
    ];
    areas.render(root, c);
    pages.push(['领域报表', root]);
  }
  pages.push(['活跃时段', activity.render(makeCtx())]);
  pages.push(['字数统计', words.render(makeCtx())]);
  pages.push(['人生余额', life.render(makeCtx())]);
  for (const [label, root] of pages) assertHelpIcons(root, label);
});
