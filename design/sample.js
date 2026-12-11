'use strict';
/*
 * design/sample.js — deterministic demo-shaped data for the offline preview.
 *
 * Numbers mirror the demo so screenshots can be compared 1:1 with
 * design/shots/*.png. Nothing here is used by the real plugin.
 */
const { dayKey } = require('../src/ui/dom');

const pad = n => String(n).padStart(2, '0');
const at = (daysAgo, hour = 10, minute = 0) => {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d;
};
const day = daysAgo => dayKey(at(daysAgo, 12));
const stamp = (daysAgo, hour = 10, minute = 0) => `${day(daysAgo)}T${pad(hour)}:${pad(minute)}`;

const AREAS = ['产品研发与工程', '知识管理与写作', '个人效率与习惯', '阅读与信息输入', '健康与体能训练', '财务与资产配置', '英语阅读与考试', '家庭与生活'];
const NOTE_TYPES = ['Log', 'Ask', 'Exp', 'How', 'Idea', 'Ref'];
const TASK_TITLES = [
  '整理 11 月客户访谈录音转写稿并提炼 3 条核心痛点',
  '补充 FLO.W 行动模块图标规范与对比表文案',
  '清理历史剪藏测试文件标签字段',
  '完成移动端行动清单交互复核',
  '归档旧版行动指南草稿并更新跳转链接',
  '核对更新签名与发布日志模板字段',
  '整理 11 月发票与月度支出记录',
  '重写周回顾模板的提问清单',
  '排查日报生成脚本的时间戳问题',
  '把读书笔记的划线同步到 Ref 目录',
  '更新知识库首页导航',
  '复核年度计划拆解的季度目标',
];
const PROJECT_TITLES = [
  'FLO.W Core 行动系统重构',
  'Obsidian 写作工作流专栏',
  '年底财务盘点与 2027 预算',
  '个人知识管理年度复盘',
  '移动端体验优化专项',
  '英语六级阅读冲刺',
  '家庭相册数字化',
  '知识库模板体系升级',
];
const INFO_TITLES = [
  'FLO.W 术语表',
  '微信读书划线速记法',
  '发票归档规则',
  '日笔记模板字段说明',
  'Obsidian Bases 语法备忘',
  '周回顾流程清单',
  '客户访谈提纲',
  '月度支出分类标准',
];

// Deterministic PRNG so screenshots never move between runs.
let seed = 20261211;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = arr => arr[Math.floor(rnd() * arr.length)];

function makeNotes(count) {
  const out = [];
  const folders = { Log: '笔记/Log', Ask: '笔记/Ask', Exp: '笔记/Exp', How: '笔记/How', Idea: '笔记/Idea', Ref: '笔记/Ref' };
  // 841 总笔记，其中日记(Log) 84 篇；最近 30 天新增 39 篇（跟 demo 的数字对齐）
  const typePlan = [['Log', 84], ['Ask', 120], ['Exp', 150], ['How', 130], ['Idea', 140], ['Ref', 217]];
  const types = [];
  for (const [t, n] of typePlan) for (let i = 0; i < n; i++) types.push(t);
  const recent = [];
  for (let i = 0; i < 22; i++) recent.push(29 - Math.floor(i * 29 / 22));
  // 日记（Log）的日期：最近 5 天连续，第 6 天断开，再往前零散 → 连续 5 天
  const logDays = [0, 1, 2, 3, 4, 6, 7, 9, 10, 11, 13, 15, 17, 19, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 148, 152, 156, 160, 164, 168, 172, 176, 180, 184, 188, 192, 196, 200, 204, 208, 212, 216, 220, 224, 228, 232, 236, 240, 244, 248, 252, 256, 260, 264, 268, 272, 276, 280, 284, 288];
  let logIndex = 0;
  for (let i = 0; i < count; i++) {
    const noteType = types[i];
    const created = noteType === 'Log'
      ? at(logDays[logIndex++ % logDays.length], 8 + Math.floor(rnd() * 8), Math.floor(rnd() * 60))
      : (recent.length ? at(recent.pop(), 8 + Math.floor(rnd() * 8), Math.floor(rnd() * 60)) : at(32 + Math.floor(rnd() * 300), 8 + Math.floor(rnd() * 12), Math.floor(rnd() * 60)));
    const modified = new Date(created.getTime() + Math.floor(rnd() * 20) * 86400000);
    const isolated = i >= 834;
    out.push({
      path: `${folders[noteType]}/${dayKey(created).replace(/-/g, '')} - 笔记 ${i + 1}.md`,
      name: `笔记 ${i + 1}`,
      type: 'Note',
      status: '',
      noteType,
      created: created.getTime(),
      modified: Math.min(modified.getTime(), Date.now()),
      words: 40 + Math.floor(rnd() * 120),
      links: isolated ? [] : [`笔记/Log/${dayKey(at(40 + (i % 60))).replace(/-/g, '')} - 笔记 ${(i % 20) + 1}.md`],
      fm: { 'FLO.W': ['Note'], 笔记类型: noteType },
      body: '',
    });
  }
  return out;
}

function makeTasks(count) {
  const out = [];
  // demo: 712 个任务，完成率 79%（564 完成 / 148 未完成 / 25 逾期）
  const statuses = [];
  for (let i = 0; i < 148; i++) statuses.push(['Doing', 'Todo', 'Todo', 'Waiting'][i % 4]);
  for (let i = 0; i < 564; i++) statuses.push('Done');
  for (let i = 0; i < count; i++) {
    const status = statuses[i];
    const daysAgo = i < 22 ? 3 + Math.floor(rnd() * 26) : 31 + Math.floor(rnd() * 400);
    const created = at(daysAgo, 9 + Math.floor(rnd() * 10), Math.floor(rnd() * 60));
    const area = AREAS[i % 6];
    const fm = { 'FLO.W': ['Task'], Status: status, '关联领域': [`[[领域/${area}/领域]]`] };
    if (status === 'Done') fm['完成时间'] = stamp(Math.floor(rnd() * 30), 10, 0);
    if (status !== 'Done') {
      fm['计划开始'] = stamp(3, 9, 0);
      fm['计划结束'] = i < 25 ? stamp(2 + Math.floor(rnd() * 6), 18, 0) : `${day(-(1 + Math.floor(rnd() * 20)))}T18:00`;
    } else if (rnd() > 0.5) {
      fm['计划开始'] = stamp(Math.max(0, daysAgo - 3), 9, 0);
      fm['计划结束'] = stamp(Math.max(0, daysAgo - 1 + Math.floor(rnd() * 6)), 18, 0);
    }
    if (i % 7 === 0) fm['关联项目'] = [`[[项目/${pick(PROJECT_TITLES)}]]`];
    out.push({
      path: `任务/${dayKey(created).replace(/-/g, '')} - ${TASK_TITLES[i % TASK_TITLES.length]}${i > 11 ? ' ' + (Math.floor(i / 12) + 1) : ''}.md`,
      name: `${TASK_TITLES[i % TASK_TITLES.length]}${i > 11 ? ' ' + (Math.floor(i / 12) + 1) : ''}`,
      type: 'Task',
      status,
      noteType: '',
      created: created.getTime(),
      modified: Date.now() - Math.floor(rnd() * 50000000),
      words: Math.floor(rnd() * 300),
      links: [`领域/${area}/领域`],
      fm,
      body: '- [ ] 下一步\n',
    });
  }
  return out;
}

function makeProjects(count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const status = i < 26 ? ['Doing', 'Doing', 'Todo', 'Waiting'][i % 4] : 'Done';
    const created = at(32 + Math.floor(rnd() * 400), 10, 0);
    const area = AREAS[i % 6];
    const fm = { 'FLO.W': ['Project'], Status: status, '关联领域': [`[[领域/${area}/领域]]`] };
    if (status === 'Done') fm['完成时间'] = stamp(Math.floor(rnd() * 40), 15, 0);
    fm['计划开始'] = stamp(Math.floor(rnd() * 60), 9, 0);
    fm['计划结束'] = status !== 'Done' && i < 7 ? stamp(2 + i, 18, 0) : `${day(-(5 + Math.floor(rnd() * 40)))}T18:00`;
    out.push({
      path: `项目/${PROJECT_TITLES[i % PROJECT_TITLES.length]}${i > 7 ? ' ' + (Math.floor(i / 8) + 1) : ''}.md`,
      name: `${PROJECT_TITLES[i % PROJECT_TITLES.length]}${i > 7 ? ' ' + (Math.floor(i / 8) + 1) : ''}`,
      type: 'Project',
      status,
      noteType: '',
      created: created.getTime(),
      modified: Date.now() - Math.floor(rnd() * 90000000),
      words: 300 + Math.floor(rnd() * 2500),
      links: [`领域/${area}/领域`].
      fm,
      body: '',
    });
  }
  return out;
}

function makeInfos(count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const read = i < 97;
    const created = at(45 + Math.floor(rnd() * 400), 11, 0);
    out.push({
      path: `信息/${INFO_TITLES[i % INFO_TITLES.length]} ${i + 1}.md`,
      name: `${INFO_TITLES[i % INFO_TITLES.length]} ${i + 1}`,
      type: 'Info',
      status: read ? 'Done' : 'Todo',
      noteType: '',
      created: created.getTime(),
      modified: created.getTime() + 2 * 86400000,
      words: 500 + Math.floor(rnd() * 3000),
      links: [`领域/${AREAS[[0, 1, 2, 3, 4, 5, 7][i % 7]]}/领域`],
      fm: { 'FLO.W': ['Info'], Status: read ? 'Done' : 'Todo', '关联领域': [`[[领域/${AREAS[[0, 1, 2, 3, 4, 5, 7][i % 7]]}/领域]]`] },
      body: '',
    });
  }
  return out;
}

function makeAreas() {
  return AREAS.map((name, i) => ({
    path: `领域/${name}/领域.md`,
    name,
    type: 'Area',
    status: '',
    noteType: '',
    created: at(200).getTime(),
    modified: Date.now() - (i >= 6 ? 34 + (i - 6) * 10 : Math.floor(rnd() * 5)) * 86400000,
    words: 200,
    links: [],
    fm: { 'FLO.W': ['Area'] },
    body: '',
  }));
}

function makeRecords() {
  return [...makeNotes(841), ...makeTasks(712), ...makeProjects(71), ...makeInfos(157), ...makeAreas()];
}

function makeApp() {
  const habits = ['早起', '阅读 30 分钟', '写日记', '力量训练', '记账', '冥想'].map((name, i) => ({ id: 'h' + i, name, created: at(60).getTime() }));
  const checks = {};
  for (let d = 0; d < 14; d++) {
    for (let h = 0; h < habits.length; h++) {
      const checked = d === 0 ? h !== 3 : (d + h) % 5 !== 0;
      if (checked) checks[habits[h].id + '|' + day(d)] = { checked: true, updatedAt: at(d).getTime() };
    }
  }
  const captures = [];
  const capDays = [];
  for (let i = 0; i < 11; i++) capDays.push(i);          // 最近 11 天连续
  for (let i = 13; i < 37; i += 2) capDays.push(i);      // 更早的隔天记录
  for (const d of capDays) for (let k = 0; k < 3 && captures.length < 67; k++) {
    const i = captures.length;
    captures.push({ id: 'c' + i, time: `${pad(8 + (i % 12))}:${pad((i * 7) % 60)}`, text: ['给新功能做减法的时候，先问它能不能用一句话说清楚。说不清楚，就先不做。', '晚上写东西效率反而高，大概是因为没有「现在应该做什么」的压迫感。', '读完一章先别划线，先用自己的话写三句。', '今天的精力曲线：上午 9-11 最好，下午 3 点最差，晚上 9 点后回升。'][i % 4], date: day(d), path: `笔记/Log/${day(d).replace(/-/g, '')} - 日笔记.md`, converted: i % 7 === 0 ? '任务/x.md' : undefined });
  }
  const focusSessions = [];
  for (let i = 0; i < 40; i++) {
    focusSessions.push({ id: 'f' + i, start: at(Math.floor(i / 3), 9, 0).getTime(), end: at(Math.floor(i / 3), 9, 25).getTime(), seconds: 1500, status: i % 9 === 0 ? 'cancelled' : 'completed', path: '' });
  }
  const wordDaily = {};
  const activity = {};
  for (let d = 29; d >= 0; d--) {
    wordDaily[day(d)] = d === 0 ? 62 : Math.round(20 + rnd() * 60);
    const hours = {};
    hours[9] = 900 + Math.floor(rnd() * 60); hours[10] = 1100 + Math.floor(rnd() * 60); hours[11] = 1000 + Math.floor(rnd() * 60);
    activity[day(d)] = hours;
  }
  return {
    captures: captures.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)),
    habits,
    checks,
    focusSessions,
    favorites: [],
    favoriteGroups: ['默认'],
    recent: [],
    drafts: [],
    goals: {},
    sprint: null,
    wordDaily,
    countdowns: [{ id: 'cd1', name: '英语六级考试', date: at(-12, 9, 0).toISOString().slice(0, 10), yearly: false }],
    activity,
    reminders: {},
    notified: {},
  };
}

function makeCtx(overrides = {}) {
  const records = makeRecords();
  return {
    now: new Date(),
    records,
    app: makeApp(),
    settings: { themeId: 'mint', accent: '#4aa479', focusMinutes: 25, ...(overrides.settings || {}) },
    mobile: overrides.mobile !== undefined ? overrides.mobile : true,
    dark: !!overrides.dark,
    actions: {
      open() {}, openPath() {}, openView() {}, openTab() {}, notify() {}, patch() {}, refresh() {}, openNote() {},
      complete() {}, schedule() {}, capture() {}, convertCapture() {}, deleteCapture() {},
    },
  };
}

module.exports = { makeCtx, makeRecords, makeApp, AREAS, NOTE_TYPES, TASK_TITLES, PROJECT_TITLES };
