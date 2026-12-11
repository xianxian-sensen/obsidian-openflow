'use strict';
/* tests/inline-tasks.test.js — 行内待办（Tasks emoji 语法）解析与任务文件生成 */
const { test } = require('node:test');
const assert = require('node:assert');

const IT = require('../src/inline-tasks.js');
const M = require('../src/model.js');

test('parseTaskLine：六种状态都能识别并映射到插件状态', () => {
  const cases = [
    ['- [ ] 待办', 'Todo', 'Todo'],
    ['- [/] 在做', 'Doing', 'In Progress'],
    ['- [?] 收集箱', 'Waiting', 'On Hold'],
    ['- [>] 推迟', 'Waiting', 'Deferred'],
    ['- [x] 做完', 'Done', 'Done'],
    ['- [-] 放弃', 'Cancel', 'Cancelled'],
  ];
  for (const [line, status, name] of cases) {
    const p = IT.parseTaskLine(line);
    assert.ok(p, '应识别：' + line);
    assert.equal(p.status, status, line);
    assert.equal(p.statusName, name, line);
  }
});

test('parseTaskLine：非任务行返回 null', () => {
  assert.equal(IT.parseTaskLine('- 普通列表'), null);
  assert.equal(IT.parseTaskLine('正文里提到 [x] 不算'), null);
  assert.equal(IT.parseTaskLine('- [ ]'), null, '没有标题的空待办不算');
  assert.equal(IT.parseTaskLine(''), null);
  assert.equal(IT.parseTaskLine(undefined), null);
});

test('parseTaskLine：日期、优先级、标签、缩进与链接', () => {
  const p = IT.parseTaskLine('  - [ ] 周末作业 🛫 2026-11-15 📅 2026-11-16 ⏫ #重要 ');
  assert.equal(p.indent, '  ');
  assert.equal(p.title, '周末作业');
  assert.equal(p.start, '2026-11-15');
  assert.equal(p.due, '2026-11-16');
  assert.equal(p.priority, '高');
  assert.deepEqual(p.tags, ['重要']);

  const linked = IT.parseTaskLine('- [ ] 接着看 [[笔记/Ref/龙族]] 和 #读书');
  assert.equal(linked.title, '接着看 [[笔记/Ref/龙族]] 和');
  assert.deepEqual(linked.tags, ['读书']);

  assert.equal(IT.parseTaskLine('- [ ] 高优先级 🔺').priority, '高');
  assert.equal(IT.parseTaskLine('- [ ] 中 🔼').priority, '中');
  assert.equal(IT.parseTaskLine('- [ ] 低 🔽').priority, '低');
  assert.equal(IT.parseTaskLine('- [ ] 没写').priority, '');
});

test('parseTaskLine：%%注释%% 包裹的写法也能识别', () => {
  const p = IT.parseTaskLine('%%- [ ] 英语阅读两篇%%');
  assert.ok(p);
  assert.equal(p.title, '英语阅读两篇');
});

test('taskFileName：用日期做前缀并清理文件名', () => {
  assert.equal(IT.taskFileName('2026-11-13', '十月记账:淘宝'), '20261113 - 十月记账-淘宝');
  assert.equal(IT.taskFileName('2026-11-13', '  多余 空格  '), '20261113 - 多余 空格');
});

test('buildTaskFile：状态、时间、优先级、标签与关联笔记写进 frontmatter', () => {
  const parsed = IT.parseTaskLine('- [x] 十月记账:淘宝 ⏫ #重要');
  const text = IT.buildTaskFile(parsed, { date: '2026-11-13', sourcePath: '日记/2026/11/2026-11-13.md' });
  assert.match(text, /^---\n/);
  assert.match(text, /^FLO\.W: \[Task\]$/m);
  assert.match(text, /^Status: Done$/m);
  assert.match(text, /^创建时间: 2026-11-13$/m);
  assert.match(text, /^完成时间: 2026-11-13$/m, '没有 ✅ 日期时用来源日期');
  assert.match(text, /^优先级: 高$/m);
  assert.match(text, /^tags: \[重要\]$/m);
  assert.match(text, /^关联笔记: \["\[\[日记\/2026\/11\/2026-11-13\]\]"\]$/m);
  assert.match(text, /# 十月记账:淘宝/);
});

test('buildTaskFile：推迟/收集箱保留原状态，未完成不写完成时间', () => {
  const deferred = IT.parseTaskLine('- [>] 以后再说');
  const text = IT.buildTaskFile(deferred, { date: '2026-11-13' });
  assert.match(text, /^Status: Waiting$/m);
  assert.match(text, /^原状态: Deferred$/m);
  assert.ok(!/^完成时间:/m.test(text));

  const onHold = IT.parseTaskLine('- [?] 先扔收集箱');
  const text2 = IT.buildTaskFile(onHold, { date: '2026-11-13' });
  assert.match(text2, /^原状态: On Hold$/m);
});

test('buildTaskFile：完成日期来自 ✅，开始/截止来自 🛫/📅，标题占位符会替换', () => {
  const parsed = IT.parseTaskLine('- [ ] 作业 🛫 2026-11-15 📅 2026-11-16');
  const text = IT.buildTaskFile(parsed, { date: '2026-11-13', template: '# {{title}}\n\n## 下一步\n' });
  assert.match(text, /^计划开始: 2026-11-15$/m);
  assert.match(text, /^计划结束: 2026-11-16$/m);
  assert.match(text, /# 作业/);
  const done = IT.parseTaskLine('- [x] 做完了 ✅ 2026-11-20');
  assert.match(IT.buildTaskFile(done, { date: '2026-11-13' }), /^完成时间: 2026-11-20$/m);
});

test('linkLine：日记里的任务行改写成纯链接', () => {
  const parsed = IT.parseTaskLine('  - [x] 十月记账');
  assert.equal(IT.linkLine(parsed, '20261113 - 十月记账'), '  - [[20261113 - 十月记账]]');
});
