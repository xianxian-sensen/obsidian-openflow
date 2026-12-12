'use strict';
/*
 * tests/model.test.js — pure function tests for src/model.js.
 *
 * Run: node --test tests/*.test.js
 *
 * Boundary behaviour that turned out to be a real plugin bug is encoded as a
 * `` test asserting the *correct* behaviour (see REPORT.md).
 */

const { test } = require('node:test');
const assert = require('node:assert');

const M = require('../src/model.js');

const local = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi);

// ---------------------------------------------------------------------------
// constants / routes
// ---------------------------------------------------------------------------
test('常量：对象类型、笔记类型与默认设置', () => {
  assert.deepEqual(M.OBJECTS, { Note: '笔记', Task: '任务', Project: '项目', Area: '领域', Info: '信息' });
  assert.deepEqual(M.NOTE_TYPES, ['Log', 'Ask', 'Exp', 'How', 'Idea', 'Ref', 'Diary']);
  assert.equal(M.DEFAULT_SETTINGS.dailyFolder, '笔记/Log');
  assert.equal(M.DEFAULT_SETTINGS.focusMinutes, 25);
  assert.equal(M.DEFAULT_SETTINGS.captureDays, 365);
  assert.equal(M.DEFAULT_SETTINGS.autoRoute, false);
  assert.equal(M.DEFAULT_SETTINGS.vaultMode, 'adapted');
  assert.equal(M.DEFAULT_SETTINGS.titlePrefix, true);
  assert.equal(M.DEFAULT_SETTINGS.accent, '#86c5a8');
  for (const key of ['captures', 'habits', 'checks', 'focusSessions', 'favorites', 'recent', 'drafts', 'goals', 'wordDaily', 'countdowns', 'activity', 'reminders', 'notified']) {
    assert.ok(key in M.DEFAULT_DATA, 'DEFAULT_DATA 缺少 ' + key);
  }
});

test('defaultRoutes / routes：3×5 状态路由 + 7 篇笔记类型路由，去重且自定义优先', () => {
  const defaults = M.defaultRoutes();
  assert.equal(defaults.length, 22);
  const taskDoing = defaults.find((r) => r.type === 'Task' && r.value === 'Doing');
  const taskTodo = defaults.find((r) => r.type === 'Task' && r.value === 'Todo');
  const taskDone = defaults.find((r) => r.type === 'Task' && r.value === 'Done');
  assert.deepEqual(taskDoing, { type: 'Task', field: 'Status', value: 'Doing', folder: '任务' });
  assert.equal(taskTodo.folder, '任务/待处理');
  assert.equal(taskDone.folder, '任务/已完成');
  const noteLog = defaults.find((r) => r.type === 'Note' && r.value === 'Log');
  assert.deepEqual(noteLog, { type: 'Note', field: '笔记类型', value: 'Log', folder: '笔记/Log' });
  const noteDiary = defaults.find((r) => r.type === 'Note' && r.value === 'Diary');
  assert.deepEqual(noteDiary, { type: 'Note', field: '笔记类型', value: 'Diary', folder: '日记' });
  assert.equal(M.routes().length, 22);
  assert.equal(M.routes({ routes: [] }).length, 22);
  // 自定义规则同 (type,value) 时覆盖默认
  const custom = { type: 'Task', field: 'Status', value: 'Doing', folder: '我的任务' };
  const merged = M.routes({ routes: [custom] });
  assert.equal(merged.length, 22);
  assert.equal(merged.find((r) => r.type === 'Task' && r.value === 'Doing').folder, '我的任务');
  // 每次返回新数组，不污染调用方
  assert.notEqual(M.routes(), M.routes());
});

test('one()：数组取首项，标量原样返回', () => {
  assert.equal(M.one(['a', 'b']), 'a');
  assert.equal(M.one('a'), 'a');
  assert.equal(M.one(undefined), undefined);
  assert.equal(M.one([]), undefined);
});

// ---------------------------------------------------------------------------
// dayKey / localStamp
// ---------------------------------------------------------------------------
test('dayKey：Date、日期字符串与补零', () => {
  assert.equal(M.dayKey(local(2026, 1, 5, 23, 59)), '2026-01-05');
  assert.equal(M.dayKey(local(2026, 12, 31, 0, 1)), '2026-12-31');
  assert.equal(M.dayKey('2026-01-05'), '2026-01-05');
  assert.equal(M.dayKey(new Date('2026-01-05T23:30:00')), '2026-01-05');
  // 不传参数 = 今天
  assert.equal(M.dayKey(), M.dayKey(new Date()));
});

test('localStamp：本地时间 YYYY-MM-DDTHH:mm', () => {
  assert.equal(M.localStamp(local(2026, 12, 11, 9, 5)), '2026-12-11T09:05');
  assert.equal(M.localStamp(local(2026, 1, 2, 0, 0)), '2026-01-02T00:00');
  assert.equal(M.localStamp(local(2026, 6, 7, 23, 59)), '2026-06-07T23:59');
  // 输出可作为计划时间的输入被 new Date 解析
  assert.ok(!Number.isNaN(new Date(M.localStamp()).getTime()));
});

test('parseStamp：创建时间支持日期与日期时刻，非法值返回 0', () => {
  assert.equal(M.parseStamp('2026-08-11'), local(2026, 8, 11, 0, 0).getTime());
  assert.equal(M.parseStamp('2026-08-11T21:30'), local(2026, 8, 11, 21, 30).getTime());
  assert.equal(M.parseStamp('2026-08-11 21:30'), local(2026, 8, 11, 21, 30).getTime());
  assert.equal(M.parseStamp(local(2026, 8, 11, 9, 0)), local(2026, 8, 11, 9, 0).getTime());
  assert.equal(M.parseStamp(''), 0);
  assert.equal(M.parseStamp('昨天'), 0);
  assert.equal(M.parseStamp(undefined), 0);
});

test('回归：dayKey 对非法字符串返回 "NaN-NaN-NaN" 而非报错/回退', () => {
  assert.throws(() => M.dayKey('hello'), /NaN|日期|无效/);
});

// ---------------------------------------------------------------------------
// countWords
// ---------------------------------------------------------------------------
test('countWords：中英文、数字、标点与空文本', () => {
  const cases = [
    ['', 0],
    ['   \n\t ', 0],
    ['hello world', 2],
    ['你好世界', 4],
    ['hello 世界', 3],
    ['hello 世界 2026', 4],
    ['中文，标点！', 4], // 4 个汉字；全角标点不计
    ['2026年', 2],
    ["don't stop", 2],
    ['well-known', 1],
    ['# 标题 heading', 3],
    ['!!!???', 0],
    ['😀😀', 0],
    ['mixed 中英 123 words', 5],
  ];
  for (const [text, expected] of cases) assert.equal(M.countWords(text), expected, JSON.stringify(text));
});

test('countWords：剥离开头 YAML frontmatter', () => {
  assert.equal(M.countWords('---\na: 1\ntitle: 标题\n---\nhello'), 1);
  assert.equal(M.countWords('---\r\na: 1\r\n---\r\nhello world'), 2);
  assert.equal(M.countWords('---\na: 1\n---\n'), 0);
  assert.equal(M.countWords('---\na: 1\n---'), 0, '结尾无换行的 frontmatter 也应剥离');
});

test('countWords：frontmatter 不在开头时按普通文本统计（文档化行为）', () => {
  // 前导空格导致 frontmatter 识别失败，a/1/hello 都被计入 —— 记录现状
  assert.equal(M.countWords('  ---\na: 1\n---\nhello'), 3);
});

test('countWords：扩展 B 区汉字被合并为一个「词」（已知局限）', () => {
  // 𠀀/𠀁 是 CJK 扩展 B，不在 [\u3400-\u9fff] 范围，会落到 \p{L}+ 分支并被当成一个词
  assert.equal(M.countWords('𠀀𠀁'), 1);
});

// ---------------------------------------------------------------------------
// routeFor / inferRoute
// ---------------------------------------------------------------------------
test('routeFor：默认状态路由', () => {
  assert.equal(M.routeFor({ 'FLO.W': ['Task'], Status: 'Doing' }), '任务');
  assert.equal(M.routeFor({ 'FLO.W': 'Task', Status: 'Todo' }), '任务/待处理');
  assert.equal(M.routeFor({ 'FLO.W': ['Task'], Status: 'Done' }), '任务/已完成');
  assert.equal(M.routeFor({ 'FLO.W': ['Task'], Status: 'Waiting' }), '任务/等待中');
  assert.equal(M.routeFor({ 'FLO.W': ['Task'], Status: 'Cancel' }), '任务/已取消');
  assert.equal(M.routeFor({ 'FLO.W': ['Project'], Status: 'Doing' }), '项目');
  assert.equal(M.routeFor({ 'FLO.W': ['Info'], Status: 'Todo' }), '信息/待处理');
  assert.equal(M.routeFor({ 'FLO.W': ['Note'], 笔记类型: 'Log' }), '笔记/Log');
  assert.equal(M.routeFor({ 'FLO.W': ['Note'], 笔记类型: 'Ref' }), '笔记/Ref');
});

test('routeFor：Area 不参与路由，未知类型/缺失字段返回 null', () => {
  assert.equal(M.routeFor({ 'FLO.W': ['Area'] }), null);
  assert.equal(M.routeFor({ 'FLO.W': ['Area'], Status: 'Doing' }), null);
  assert.equal(M.routeFor({ 'FLO.W': ['Nope'], Status: 'Doing' }), null);
  assert.equal(M.routeFor({ 'FLO.W': ['Task'] }), null, '缺 Status 不应命中路由');
  assert.equal(M.routeFor({ 'FLO.W': ['Note'] }), null, '缺 笔记类型 不应命中路由');
  assert.equal(M.routeFor({}), null);
});

test('routeFor：自定义设置优先于默认路由', () => {
  const settings = { routes: [{ type: 'Task', field: 'Status', value: 'Doing', folder: '任务/进行中' }] };
  assert.equal(M.routeFor({ 'FLO.W': ['Task'], Status: 'Doing' }, settings), '任务/进行中');
  // 未覆盖的值仍走默认
  assert.equal(M.routeFor({ 'FLO.W': ['Task'], Status: 'Todo' }, settings), '任务/待处理');
});

test('inferRoute：从所在文件夹反推属性，未知文件夹返回 null', () => {
  assert.deepEqual(M.inferRoute('任务/待处理/x.md'), { 'FLO.W': ['Task'], Status: 'Todo' });
  assert.deepEqual(M.inferRoute('任务/已完成/x.md'), { 'FLO.W': ['Task'], Status: 'Done' });
  assert.deepEqual(M.inferRoute('任务/x.md'), { 'FLO.W': ['Task'], Status: 'Doing' });
  assert.deepEqual(M.inferRoute('项目/x.md'), { 'FLO.W': ['Project'], Status: 'Doing' });
  assert.deepEqual(M.inferRoute('信息/待处理/x.md'), { 'FLO.W': ['Info'], Status: 'Todo' });
  assert.deepEqual(M.inferRoute('笔记/Log/x.md'), { 'FLO.W': ['Note'], 笔记类型: 'Log' });
  assert.equal(M.inferRoute('自由区/x.md'), null);
  assert.equal(M.inferRoute('x.md'), null, '根目录文件没有可推断文件夹');
});

// ---------------------------------------------------------------------------
// streak
// ---------------------------------------------------------------------------
test('streak：今天已打卡则连续计数，今天未打卡从昨天算起', () => {
  const checks = {
    'h|2026-12-11': { checked: true },
    'h|2026-12-10': { checked: true },
    'h|2026-12-09': { checked: false },
    'h|2026-12-08': { checked: true },
  };
  assert.equal(M.streak(checks, 'h', '2026-12-11'), 2);
  assert.equal(M.streak(checks, 'h', '2026-12-12'), 2, '今天未打卡不应立刻中断连续');
  assert.equal(M.streak(checks, 'h', '2026-12-10'), 1);
  assert.equal(M.streak(checks, 'h', '2026-12-09'), 1, '今天 false 时回退到昨天的连续');
  assert.equal(M.streak(checks, 'h', '2026-12-08'), 1);
  assert.equal(M.streak(checks, 'h', '2026-12-07'), 0);
  assert.equal(M.streak({}, 'h', '2026-12-11'), 0);
  assert.equal(M.streak(checks, 'other', '2026-12-11'), 0, '不同习惯互不影响');
  assert.equal(M.streak(checks, 'h', 'bad-date'), 0, '非法日期返回 0 而不是崩溃');
});

test('streak：缺少 checked 字段不算打卡', () => {
  const checks = { 'h|2026-12-11': {}, 'h|2026-12-10': { checked: 1 } };
  assert.equal(M.streak(checks, 'h', '2026-12-11'), 1);
});

// ---------------------------------------------------------------------------
// countdownDays
// ---------------------------------------------------------------------------
test('countdownDays：今天 / 未来 / 过去', () => {
  assert.equal(M.countdownDays({ date: '2026-12-11' }, '2026-12-11'), 0);
  assert.equal(M.countdownDays({ date: '2026-12-12' }, '2026-12-11'), 1);
  assert.equal(M.countdownDays({ date: '2026-12-10' }, '2026-12-11'), -1);
  assert.equal(M.countdownDays({ date: '2027-01-01' }, '2026-12-11'), 21);
  assert.equal(M.countdownDays({ date: '2026-12-25' }, '2026-12-11'), 14);
});

test('countdownDays：每年重复，已过则顺延到明年', () => {
  assert.equal(M.countdownDays({ date: '2026-01-01', yearly: true }, '2026-12-11'), 21);
  assert.equal(M.countdownDays({ date: '2026-12-11', yearly: true }, '2026-12-11'), 0);
  assert.equal(M.countdownDays({ date: '2026-12-20', yearly: true }, '2026-12-11'), 9);
  // 2 月 29 日每年重复：非闰年 JS 会滚动到 3 月 1 日
  assert.equal(M.countdownDays({ date: '2024-02-29', yearly: true }, '2026-02-28'), 1);
});

// ---------------------------------------------------------------------------
// periodBounds
// ---------------------------------------------------------------------------
test('periodBounds：day 边界为当天 00:00:00.000 – 23:59:59.999', () => {
  const { start, end } = M.periodBounds('day', local(2026, 12, 9, 15, 30));
  assert.equal(M.dayKey(start), '2026-12-09');
  assert.equal(M.dayKey(end), '2026-12-09');
  assert.equal(start.getHours(), 0);
  assert.equal(start.getMinutes(), 0);
  assert.equal(start.getSeconds(), 0);
  assert.equal(start.getMilliseconds(), 0);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
  assert.equal(end.getSeconds(), 59);
  assert.equal(end.getMilliseconds(), 999);
  assert.ok(start < end);
});

test('periodBounds：week 从周一到周日（含周日/跨月/跨年）', () => {
  const wed = M.periodBounds('week', local(2026, 12, 9, 15, 30)); // 周三
  assert.equal(M.dayKey(wed.start), '2026-12-07');
  assert.equal(wed.start.getDay(), 1);
  assert.equal(M.dayKey(wed.end), '2026-12-13');
  assert.equal(wed.end.getDay(), 0);
  assert.equal(wed.end.getHours(), 23);
  assert.equal(wed.end.getMilliseconds(), 999);

  const sunday = M.periodBounds('week', local(2026, 12, 13));
  assert.equal(M.dayKey(sunday.start), '2026-12-07', '周日属于上一个周一开启的周');
  assert.equal(M.dayKey(sunday.end), '2026-12-13');

  const crossMonth = M.periodBounds('week', local(2026, 12, 31)); // 周四
  assert.equal(M.dayKey(crossMonth.start), '2026-12-28');
  assert.equal(M.dayKey(crossMonth.end), '2027-01-03');
});

test('periodBounds：month / quarter / year 边界', () => {
  const feb = M.periodBounds('month', local(2026, 2, 10));
  assert.equal(M.dayKey(feb.start), '2026-02-01');
  assert.equal(M.dayKey(feb.end), '2026-02-28');
  const leapFeb = M.periodBounds('month', local(2028, 2, 10));
  assert.equal(M.dayKey(leapFeb.start), '2028-02-01');
  assert.equal(M.dayKey(leapFeb.end), '2028-02-29');

  const dec = M.periodBounds('month', local(2026, 12, 9));
  assert.equal(M.dayKey(dec.end), '2026-12-31');

  const q4 = M.periodBounds('quarter', local(2026, 11, 9));
  assert.equal(M.dayKey(q4.start), '2026-10-01');
  assert.equal(M.dayKey(q4.end), '2026-12-31');
  const q1 = M.periodBounds('quarter', local(2026, 2, 15));
  assert.equal(M.dayKey(q1.start), '2026-01-01');
  assert.equal(M.dayKey(q1.end), '2026-03-31');

  const year = M.periodBounds('year', local(2026, 6, 1));
  assert.equal(M.dayKey(year.start), '2026-01-01');
  assert.equal(M.dayKey(year.end), '2026-12-31');
  assert.equal(year.end.getHours(), 23);
  assert.equal(year.end.getMilliseconds(), 999);
});

test('periodBounds：未知 kind 退化为 day；遍历全年 start<=end', () => {
  const fallback = M.periodBounds('unknown', local(2026, 7, 1, 8, 0));
  assert.equal(M.dayKey(fallback.start), '2026-07-01');
  for (let month = 0; month < 12; month++) {
    for (const kind of ['day', 'week', 'month', 'quarter', 'year']) {
      const { start, end } = M.periodBounds(kind, new Date(2026, month, 15, 12, 0));
      assert.ok(start <= end, kind + ' 2026-' + (month + 1) + ' start 应 <= end');
      assert.equal(start.getHours(), 0, kind + ' start 应为 0 点');
      assert.equal(end.getMilliseconds(), 999, kind + ' end 应含 999ms');
    }
  }
});

// ---------------------------------------------------------------------------
// safeTitle
// ---------------------------------------------------------------------------
test('safeTitle：去空白、替换非法字符、去掉尾部点号', () => {
  assert.equal(M.safeTitle('  我的任务  '), '我的任务');
  assert.equal(M.safeTitle('a/b:c*d?e"f<g>h|i[j]k#l^m'), 'a-b-c-d-e-f-g-h-i-j-k-l-m');
  assert.equal(M.safeTitle('a\\b'), 'a-b');
  assert.equal(M.safeTitle('标题...'), '标题');
  assert.equal(M.safeTitle('换行\n标题'), '换行-标题');
  assert.equal(M.safeTitle('a b'), 'a b', '普通空格保留');
  assert.equal(M.safeTitle('中文：标题'), '中文：标题', '全角冒号不在禁止字符内');
});

test('safeTitle：空/点号标题的边界', () => {
  assert.equal(M.safeTitle(''), '未命名');
  assert.equal(M.safeTitle(undefined), '未命名');
  assert.equal(M.safeTitle(null), '未命名');
  assert.throws(() => M.safeTitle('.'), /请输入有效标题/);
  assert.throws(() => M.safeTitle('..'), /请输入有效标题/);
  assert.throws(() => M.safeTitle('   '), /请输入有效标题/);
  assert.throws(() => M.safeTitle('...'), /请输入有效标题/);
});

test('safeTitle：长度截断到 150', () => {
  assert.equal(M.safeTitle('x'.repeat(200)).length, 150);
  assert.equal(M.safeTitle('x'.repeat(150)), 'x'.repeat(150));
  assert.equal(M.safeTitle('中'.repeat(160)).length, 150);
});

test('回归：safeTitle 截断可能留下尾部非法点号', () => {
  const title = M.safeTitle('x'.repeat(149) + '.yy');
  assert.ok(!title.endsWith('.'), '截断后不应以 "." 结尾，实际: ' + JSON.stringify(title.slice(-3)));
});
