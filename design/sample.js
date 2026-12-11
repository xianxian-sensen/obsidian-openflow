'use strict';
/*
 * design/sample.js — deterministic demo-shaped data for the offline preview.
 *
 * Numbers mirror the demo (design/shots/demo-*.png, design/dom/report-*.html)
 * so screenshots can be compared 1:1. Nothing here is used by the real plugin.
 *
 * Invariants (kept in sync with design/GAPS-report.md §9 D-01~D-12):
 *   笔记 841 / 任务 712 / 项目 71 / 剪藏 157 / 领域 8（另有 2 个归档领域）
 *   近 30 天新增：笔记 39、任务 41、项目 6、剪藏 16
 *   任务月内完成 32；项目月内完成 3；剪藏 Done/Doing/Todo = 97/34/26
 *   领域关联共 666 条（笔记 320 / 任务 176 / 项目 13 / 剪藏 157）
 *   打卡近 30 天 14 天全勤；倒数 4 将要 + 3 已经；字数记录自 2022-01-01
 */
const { dayKey } = require('../src/ui/dom');

const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const shiftDay = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };
const at = (daysAgo, hour = 10, minute = 0) => {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d;
};
const day = daysAgo => dayKey(at(daysAgo, 12));
const stamp = (daysAgo, hour = 10, minute = 0) => `${day(daysAgo)}T${pad(hour)}:${pad(minute)}`;

// 8 个活跃领域，名称与 demo 模板一致；另有 2 个归档领域（D-10 / D-12）。
const AREAS = ['产品研发与工程', '知识管理与写作', '个人效率与习惯', '阅读与信息输入', '健康与体能训练', '财务与资产配置', '英语阅读与表达', '家庭与生活'];
const ARCHIVED_AREAS = ['2025 设计系统专项', '旧版工作台迁移'];
const ACTIVE_AREAS = [0, 1, 2, 3, 4];
const DORMANT_DAYS = { 5: 44, 6: 34, 7: 60 };   // 财务 44 天 / 英语 34 天 / 家庭（空领域）60 天
const areaLink = i => `领域/${AREAS[i]}/领域`;
const areaRef = i => `[[${areaLink(i)}]]`;

// 领域关联构成（demo 共 666 条：笔记 320 / 任务 176 / 项目 13 / 剪藏 157）
const NOTE_AREA_PLAN = [84, 96, 28, 48, 22, 24, 18];      // → 320（顺序按本文件 AREAS）
const TASK_AREA_PLAN = [46, 16, 52, 14, 28, 11, 9];       // → 176
const PROJECT_AREA_PLAN = [4, 13, 3, 14, 2, 1, 1];        // → 38
const INFO_AREA_PLAN = [32, 26, 14, 31, 8, 12, 9];        // → 132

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
const reseed = () => { seed = 20261211; };
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const randInt = (min, max) => min + Math.floor(rnd() * (max - min + 1));
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const shuffle = arr => {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
};
const ageDays = created => Math.floor((startOfDay(new Date()).getTime() - startOfDay(new Date(created)).getTime()) / DAY);

// 近 30 天里的“6 天桶”，从最早到最新；用于对齐 demo 的柱图分布。
const RECENT_GROUPS = [[24, 29], [18, 23], [12, 17], [6, 11], [0, 5]];
function recentOffsets(counts) {
  const out = [];
  counts.forEach((n, gi) => {
    const [lo, hi] = RECENT_GROUPS[gi];
    for (let k = 0; k < n; k++) out.push(randInt(lo, hi));
  });
  return out;
}

/**
 * 按 demo 的领域构成把记录挂到领域上（D-02/D-10；areas 页「共 666 条关联」）。
 * plan[i] 是第 i 个领域要关联多少条记录；第 7 个（家庭与生活）保持 0 → 空领域。
 * 只有 created ≥ 60 天前的记录才会挂到沉睡领域，保证沉睡天数来自数据而不是写死。
 */
function assignAreaLinks(records, plan) {
  const total = plan.reduce((a, b) => a + b, 0);
  if (!total || !records.length) return;
  const dormantTotal = plan[5] + plan[6];
  const activeTotal = total - dormantTotal;
  const oldPool = records.filter(r => ageDays(r.created) >= 60);
  const dormantPicks = [];
  const pool = [...oldPool];
  for (let k = 0; k < dormantTotal && pool.length; k++) {
    const idx = Math.floor(pool.length * (dormantTotal - k - 0.5) / dormantTotal);
    dormantPicks.push(pool.splice(idx, 1)[0]);
  }
  const dormantSet = new Set(dormantPicks);
  const rest = records.filter(r => !dormantSet.has(r));
  const activePicks = [
    ...rest.filter(r => ageDays(r.created) < 30),
    ...rest.filter(r => ageDays(r.created) >= 30),
  ].slice(0, activeTotal);
  const place = (picks, indices) => {
    const bag = [];
    for (const idx of indices) for (let k = 0; k < plan[idx]; k++) bag.push(idx);
    shuffle(bag);
    picks.forEach((r, i) => { r._area = bag[i]; });
  };
  place(dormantPicks, [5, 6]);
  place(activePicks, [0, 1, 2, 3, 4]);
  for (const r of records) {
    const idx = r._area;
    if (idx === undefined) continue;
    delete r._area;
    if (!r.fm) r.fm = {};
    r.fm['关联领域'] = [areaRef(idx)];
    if (!Array.isArray(r.links)) r.links = [];
    r.links.push(areaLink(idx));
    if (idx === 5 || idx === 6) {
      r.modified = at(DORMANT_DAYS[idx], 12, 0).getTime();
    } else {
      r.modified = Math.min(Date.now(), Math.max(r.created, at(randInt(0, 5), 12, randInt(0, 59)).getTime()));
    }
  }
}

// ---------------------------------------------------------------------------
// Notes: 841 篇（近 30 天 39 篇，2026 年 404 篇；7 篇孤岛）
// ---------------------------------------------------------------------------
const RECENT_NOTE_TYPES = [
  'Ask', 'Ask', 'Ask', 'Ask', 'Ask',
  'Exp', 'Exp', 'Exp', 'Exp',
  'How', 'How', 'How',
  'Idea', 'Idea', 'Idea',
  'Ref', 'Ref',
  '', '', '',
];

function makeNotes(count) {
  const out = [];
  const folders = { Log: '笔记/Log', Ask: '笔记/Ask', Exp: '笔记/Exp', How: '笔记/How', Idea: '笔记/Idea', Ref: '笔记/Ref' };
  const typePlan = [['Log', 84], ['Ask', 120], ['Exp', 150], ['How', 130], ['Idea', 140], ['Ref', 217]];
  const types = [];
  for (const [t, n] of typePlan) for (let i = 0; i < n; i++) types.push(t);
  // 日记（Log）：当前连续 5 天（0~4），最长 14 天（6~19），再往后零散；共 84 篇
  const logDays = [
    0, 1, 2, 3, 4,
    6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    30, 34, 38, 42, 46, 50, 54, 58, 62, 66, 70, 74, 78, 82, 86, 90, 94, 98, 102,
    106, 110, 114, 118, 122, 126, 130, 134, 138, 142, 146, 150, 154, 158, 162,
    166, 170, 174, 178, 182, 186, 190, 194, 198, 202, 206, 210, 214, 218, 222,
    226, 230, 234, 238, 242, 246, 250, 254, 258, 262, 266, 270, 274, 278, 282,
    286,
  ];
  // 非 Log 笔记：最近 30 天 20 篇（桶 8/5/2/2/3，与 Log 合计 39 篇、8/7/8/8/8）；
  // 2026 年内 300 篇；更早 437 篇（最早一篇固定在 2022-01-01）
  const recentNonLog = recentOffsets([8, 5, 2, 2, 3]);
  const nonLog2026 = 300;
  let logIndex = 0;
  let nonLogIndex = 0;
  for (let i = 0; i < count; i++) {
    let noteType = types[i];
    const created = (() => {
      if (noteType === 'Log') return at(logDays[logIndex++ % logDays.length], 8 + randInt(0, 6), randInt(0, 59));
      const idx = nonLogIndex++;
      if (idx < recentNonLog.length) {
        noteType = RECENT_NOTE_TYPES[idx];           // 最近 20 篇铺开类型 + 3 篇「未标注」（D-07）
        return at(recentNonLog[idx], 8 + randInt(0, 6), randInt(0, 59));
      }
      if (i === count - 1) return new Date(2022, 0, 1, 10, 0);
      if (idx < recentNonLog.length + nonLog2026) return at(randInt(33, 344), 8 + randInt(0, 6), randInt(0, 59));
      return at(randInt(345, 1799), 8 + randInt(0, 6), randInt(0, 59));
    })();
    const folder = noteType ? folders[noteType] : '笔记';
    const createdTs = created.getTime();
    out.push({
      path: `${folder}/${dayKey(created).replace(/-/g, '')} - 笔记 ${i + 1}.md`,
      name: `笔记 ${i + 1}`,
      type: 'Note',
      status: '',
      noteType,
      created: createdTs,
      modified: Math.min(createdTs + randInt(0, 20) * DAY + randInt(0, 23) * 3600000, Date.now()),
      words: 40 + Math.floor(rnd() * 120),
      links: [],
      fm: noteType ? { 'FLO.W': ['Note'], 笔记类型: noteType } : { 'FLO.W': ['Note'] },
      body: '',
    });
  }
  // demo：当前总字数 84,547；近 30 天新建的 39 篇共 35,180 字
  const recentStart = startOfDay(new Date()).getTime() - 29 * DAY;
  scaleWordTotal(out.filter(r => r.created >= recentStart), 35180);
  scaleWordTotal(out.filter(r => r.created < recentStart), 84547 - 35180);
  // 领域关联（notes 部分 320 条；孤岛笔记不挂领域，保持 7 篇孤岛）
  assignAreaLinks(out.slice(0, 834), NOTE_AREA_PLAN);
  const paths = out.map(r => r.path);
  for (let i = 0; i < out.length; i++) {
    if (i >= 834) { out[i].links = []; continue; }   // 7 篇孤岛
    const target = paths[(i * 73 + 19) % paths.length];
    out[i].links.push(target === out[i].path ? paths[(i + 1) % paths.length] : target);
  }
  return out;
}

function scaleWordTotal(list, total) {
  if (!list.length) return;
  const weights = list.map(() => 20 + Math.floor(rnd() * 80));
  const sum = weights.reduce((a, b) => a + b, 0);
  let assigned = 0;
  list.forEach((r, i) => {
    const words = i === list.length - 1 ? total - assigned : Math.max(1, Math.round(weights[i] * total / sum));
    r.words = words;
    assigned += words;
  });
}

// ---------------------------------------------------------------------------
// Tasks: 712（Done 564 / Doing 80 / Todo 42 / Waiting 26；近 30 天新增 41、完成 32）
// ---------------------------------------------------------------------------
function makeTasks(count) {
  const out = [];
  const recentStatuses = [
    ...Array(12).fill('Done'), ...Array(13).fill('Doing'),
    ...Array(9).fill('Todo'), ...Array(7).fill('Waiting'),
  ];
  const olderStatuses = shuffle([
    ...Array(552).fill('Done'), ...Array(67).fill('Doing'),
    ...Array(33).fill('Todo'), ...Array(19).fill('Waiting'),
  ]);
  const statuses = recentStatuses.concat(olderStatuses);
  const offsets = recentOffsets([8, 8, 7, 7, 11]);            // 41 个近 30 天
  while (offsets.length < 363) offsets.push(randInt(33, 344)); // 2026 年内 363 个
  while (offsets.length < count) offsets.push(randInt(345, 1000));

  // 完成时间：近 30 天完成 32 个（近 30 天新建里 12 个 + 更早任务 20 个）
  const completionOffset = new Array(count).fill(null);
  let olderDoneInWindow = 20;
  for (let i = 0; i < count; i++) {
    if (statuses[i] !== 'Done') continue;
    const off = offsets[i];
    if (i < 41) completionOffset[i] = randInt(0, off);
    else if (olderDoneInWindow > 0 && off >= 95) { completionOffset[i] = randInt(1, Math.min(29, off - 10)); olderDoneInWindow--; }
    else completionOffset[i] = randInt(31, Math.max(31, off - 1));
  }

  let openSeen = 0;
  for (let i = 0; i < count; i++) {
    const status = statuses[i];
    const createdOffset = offsets[i];
    const created = at(createdOffset, 9 + randInt(0, 9), randInt(0, 59));
    const fm = { 'FLO.W': ['Task'], Status: status };
    if (i % 7 === 0) fm['关联项目'] = [`[[项目/${pick(PROJECT_TITLES)}]]`];
    if (status === 'Done') {
      fm['完成时间'] = stamp(completionOffset[i], 10, randInt(0, 59));
    } else {
      openSeen++;
      if (openSeen <= 25) {
        // 25 个逾期：planEnd 落在过去（总览 demo：逾期 25）
        fm['计划开始'] = stamp(2 + randInt(0, 6), 9, 0);
        fm['计划结束'] = stamp(2 + randInt(0, 6), 18, 0);
      } else {
        fm['计划开始'] = stamp(randInt(1, 3), 9, 0);
        fm['计划结束'] = `${day(-(1 + randInt(0, 20)))}T18:00`;
      }
    }
    const title = TASK_TITLES[i % TASK_TITLES.length];
    const name = `${title}${i > 11 ? ' ' + (Math.floor(i / 12) + 1) : ''}`;
    out.push({
      path: `任务/${dayKey(created).replace(/-/g, '')} - ${name}.md`,
      name,
      type: 'Task',
      status,
      noteType: '',
      created: created.getTime(),
      modified: Math.min(created.getTime() + randInt(0, 20) * DAY, Date.now()),
      words: Math.floor(rnd() * 300),
      links: [],
      fm,
      body: '- [ ] 下一步\n',
    });
  }
  assignAreaLinks(out, TASK_AREA_PLAN);
  return out;
}

// ---------------------------------------------------------------------------
// Projects: 71（Done 45 / Doing 22 / Hold 3 / Todo 1；近 30 天新增 6、完成 3、逾期 7）
// ---------------------------------------------------------------------------
function makeProjects(count) {
  const out = [];
  const recentStatuses = ['Done', 'Done', 'Done', 'Doing', 'Doing', 'Hold'];
  const olderStatuses = shuffle([
    ...Array(42).fill('Done'), ...Array(20).fill('Doing'),
    ...Array(2).fill('Hold'), ...Array(1).fill('Todo'),
  ]);
  const statuses = recentStatuses.concat(olderStatuses);
  const offsets = recentOffsets([2, 1, 1, 0, 2]);            // 近 30 天 6 个
  while (offsets.length < 33) offsets.push(randInt(33, 344)); // 2026 年内 33 个
  while (offsets.length < count) offsets.push(randInt(345, 1500));

  let openSeen = 0;
  for (let i = 0; i < count; i++) {
    const status = statuses[i];
    const createdOffset = offsets[i];
    const created = at(createdOffset, 10, 0);
    const fm = { 'FLO.W': ['Project'], Status: status };
    if (status === 'Done') {
      // 近 30 天完成 3 个；其他完成时间摊到 30 天以前
      const doneOffset = i < 6 ? randInt(0, offsets[i]) : randInt(31, Math.max(31, createdOffset - 1));
      fm['完成时间'] = stamp(doneOffset, 15, 0);
    } else {
      openSeen++;
      if (openSeen <= 7) fm['计划结束'] = stamp(2 + randInt(0, 6), 18, 0);
      else fm['计划结束'] = `${day(-(5 + randInt(0, 40)))}T18:00`;
    }
    fm['计划开始'] = stamp(createdOffset + randInt(0, 20), 9, 0);
    const title = PROJECT_TITLES[i % PROJECT_TITLES.length];
    const name = `${title}${i > 7 ? ' ' + (Math.floor(i / 8) + 1) : ''}`;
    out.push({
      path: `项目/${name}.md`,
      name,
      type: 'Project',
      status,
      noteType: '',
      created: created.getTime(),
      modified: Math.min(created.getTime() + randInt(0, 30) * DAY, Date.now()),
      words: 300 + Math.floor(rnd() * 2500),
      links: [],
      fm,
      body: '',
    });
  }
  assignAreaLinks(out, PROJECT_AREA_PLAN);
  return out;
}

// ---------------------------------------------------------------------------
// Clippings: 157（Done 97 / Doing 34 / Todo 26；近 30 天 16 条，其中 12 条已建立关联）
// ---------------------------------------------------------------------------
function makeInfos(count, refs) {
  const out = [];
  const recent = recentOffsets([5, 2, 3, 3, 3]);          // 近 30 天 16 条
  const offsets = [];
  for (let i = 0; i < count; i++) {
    if (i < recent.length) offsets.push(recent[i]);
    else if (i < 74) offsets.push(randInt(33, 344));       // 2026 年内 74 条
    else offsets.push(randInt(345, 1400));
  }
  const notes = ((refs && refs.notes) || []).map(r => r.path.replace(/\.md$/, ''));
  const tasks = ((refs && refs.tasks) || []).map(r => r.path.replace(/\.md$/, ''));
  const projects = ((refs && refs.projects) || []).map(r => r.path.replace(/\.md$/, ''));
  const infoPath = j => `信息/${INFO_TITLES[j % INFO_TITLES.length]} ${j + 1}`;
  for (let i = 0; i < count; i++) {
    const createdOffset = offsets[i];
    const status = i < 97 ? 'Done' : (i < 131 ? 'Doing' : 'Todo'); // D-11
    const created = at(createdOffset, 11, 0);
    const fm = { 'FLO.W': ['Info'], Status: status };
    const links = [];
    // 最近 30 天 16 条里 12 条有「非领域」关联（demo：16 条里 12 条已建立关联）；
    // 更早的剪藏也铺一些关联，让「剪藏关联」热力表各范围都有数。
    const crossLinked = !(i >= 12 && i < 16) && (i < 12 || i % 5 !== 1);
    if (crossLinked) {
      const mode = i % 9;
      if ((mode === 0 || mode === 5) && notes.length) { const t = notes[(i * 31) % notes.length]; fm['关联笔记'] = [`[[${t}]]`]; links.push(t); }
      if ((mode === 1 || mode === 7) && tasks.length) { const t = tasks[(i * 17) % tasks.length]; fm['关联任务'] = [`[[${t}]]`]; links.push(t); }
      if ((mode === 2 || mode === 8) && projects.length) { const t = projects[(i * 13) % projects.length]; fm['关联项目'] = [`[[${t}]]`]; links.push(t); }
      if (mode === 4 && notes.length && projects.length) {
        const n = notes[(i * 7) % notes.length], p = projects[(i * 11) % projects.length];
        fm['关联笔记'] = [`[[${n}]]`]; fm['关联项目'] = [`[[${p}]]`]; links.push(n, p);
      }
      if (mode === 6 && notes.length) { const t = notes[(i * 23) % notes.length]; fm['关联笔记'] = [`[[${t}]]`]; links.push(t); }
      if (i % 3 === 0) { const t = infoPath((i + 37) % count); fm['关联'] = [`[[${t}]]`]; links.push(t); }
    }
    out.push({
      path: `${infoPath(i)}.md`,
      name: `${INFO_TITLES[i % INFO_TITLES.length]} ${i + 1}`,
      type: 'Info',
      status,
      noteType: '',
      created: created.getTime(),
      modified: Math.min(created.getTime() + randInt(0, 10) * DAY, Date.now()),
      words: 500 + Math.floor(rnd() * 3000),
      links,
      fm,
      body: '',
    });
  }
  assignAreaLinks(out, INFO_AREA_PLAN);
  // 部分剪藏正文里也有领域双链 → 热力表「领域」行不再恒 0
  out.forEach((r, i) => {
    const recentHits = i < 12 && (i % 2 === 0 || i === 11);
    const olderHits = i >= 16 && i % 5 < 2;
    if (!recentHits && !olderHits) return;
    const m = /\[\[([^\]|#]+)/.exec(String((r.fm['关联领域'] || [])[0] || ''));
    if (m) r.body = `关联领域：[[${m[1]}]]\n`;
  });
  return out;
}

// ---------------------------------------------------------------------------
// Areas: 8 个活跃领域 + 2 个归档领域（D-12）
// ---------------------------------------------------------------------------
function makeAreas() {
  return AREAS.map((name, i) => {
    const dormant = i === 5 || i === 6 || i === 7;
    const modifiedOffset = dormant ? DORMANT_DAYS[i] : randInt(1, 5);
    return {
      path: `领域/${name}/领域.md`,
      name,
      type: 'Area',
      status: '',
      noteType: '',
      created: at(1500 - i * 20, 10, 0).getTime(),
      modified: at(modifiedOffset, 12, 0).getTime(),
      words: 180 + Math.floor(rnd() * 120),
      links: [],
      fm: { 'FLO.W': ['Area'] },
      body: '',
    };
  });
}

function makeArchivedAreas() {
  return ARCHIVED_AREAS.map((name, i) => ({
    path: `领域/${name}/领域.md`,
    name,
    type: 'Area',
    status: 'Archived',
    noteType: '',
    created: at(700 + i * 120, 10, 0).getTime(),
    modified: at(150 + i * 40, 12, 0).getTime(),
    words: 150,
    links: [],
    fm: { 'FLO.W': ['Area'], 归档: true },
    body: '',
  }));
}

/**
 * 归档领域的关联数据（D-12）：demo 里两个归档领域各有笔记/任务/项目/剪藏计数。
 * 只往旧记录的 links 里追加归档领域双链（不影响头部「共 666 条关联」，那部分只算活跃领域）。
 */
function attachArchivedLinks(records, areaName, counts) {
  const link = `领域/${areaName}/领域`;
  for (const [type, n] of Object.entries(counts)) {
    const pool = records.filter(r => r.type === type
      && ageDays(r.created) >= 120
      && (r.type !== 'Note' || (r.links || []).length > 0)
      && !(r.links || []).includes(link));
    const step = Math.max(1, Math.floor(pool.length / n));
    for (let k = 0; k < n && pool.length; k++) {
      const r = pool[Math.min(pool.length - 1, k * step)];
      if (!r.links.includes(link)) r.links.push(link);
    }
  }
}

function makeRecords() {
  reseed();
  const notes = makeNotes(841);
  const tasks = makeTasks(712);
  const projects = makeProjects(71);
  const infos = makeInfos(157, { notes, tasks, projects });
  const areas = makeAreas();
  const archived = makeArchivedAreas();
  const all = [...notes, ...tasks, ...projects, ...infos];
  // demo「已归档领域」：2025 设计系统专项（31/24/2/11）· 旧版工作台迁移（14/19/1/5）
  attachArchivedLinks(all, ARCHIVED_AREAS[0], { Note: 31, Task: 24, Project: 2, Info: 11 });
  attachArchivedLinks(all, ARCHIVED_AREAS[1], { Note: 14, Task: 19, Project: 1, Info: 5 });
  return [...all, ...areas, ...archived];
}

// ---------------------------------------------------------------------------
// App data: habits/checks/captures/focus/words/activity/countdowns
// ---------------------------------------------------------------------------
const HABITS = ['早起喝水', '阅读 20 分钟', '晚间复盘', '英语精读 15 分', '核心推进', '力量训练'];

function makeChecks(habits) {
  const checks = {};
  // 近 30 天里 14 天全勤；今天 5/6（差 力量训练）；其余天 2~5 个
  const fullDays = new Set([2, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 21]);
  const partial = { 0: 5, 1: 3, 3: 5, 5: 4, 6: 4, 16: 3, 18: 2, 20: 4 };
  for (let d = 0; d < 30; d++) {
    const count = fullDays.has(d) ? habits.length : (partial[d] !== undefined ? partial[d] : 2 + (d % 3));
    for (let h = 0; h < count; h++) checks[habits[h].id + '|' + day(d)] = { checked: true, updatedAt: at(d).getTime() };
  }
  return checks;
}

function makeCaptures() {
  // 当前连续 4 天（0~3），最长 11 天（5~15），共 67 条
  const capDays = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const texts = [
    '给新功能做减法的时候，先问它能不能用一句话说清楚。说不清楚，就先不做。',
    '晚上写东西效率反而高，大概是因为没有「现在应该做什么」的压迫感。',
    '读完一章先别划线，先用自己的话写三句。',
    '今天的精力曲线：上午 9-11 最好，下午 3 点最差，晚上 9 点后回升。',
  ];
  const out = [];
  capDays.forEach((d, di) => {
    const n = di % 2 === 0 ? 4 : 5;
    for (let k = 0; k < n; k++) {
      const i = out.length;
      out.push({
        id: 'c' + i,
        time: `${pad(8 + ((i * 3) % 12))}:${pad((i * 7) % 60)}`,
        text: texts[i % texts.length],
        date: day(d),
        path: `笔记/Log/${day(d).replace(/-/g, '')} - 日笔记.md`,
        converted: undefined,
      });
    }
  });
  return out.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

function makeFocusSessions() {
  const out = [];
  for (let i = 0; i < 40; i++) {
    const dayOffset = Math.floor(i * 30 / 40);
    const start = at(dayOffset, 9, 0).getTime();
    out.push({ id: 'f' + i, start, end: start + 25 * 60000, seconds: 1500, status: i % 9 === 0 ? 'cancelled' : 'completed', path: '' });
  }
  return out;
}

/** wordDaily：2022-01-01 起；今天 +62、近 30 天 +1,198、单日最多 +333（D-06）。 */
function makeWordDaily() {
  const targetByYear = { 2022: 7686, 2023: 13002, 2024: 10050, 2025: 18912, 2026: 13634 };
  const today = startOfDay(new Date());
  const values = new Map();       // 'YYYY-MM-DD' -> number
  const dayList = [];
  for (let d = new Date(2022, 0, 1); d <= today; d = shiftDay(d, 1)) dayList.push(new Date(d));
  for (const year of [2022, 2023, 2024, 2025, 2026]) {
    const days = dayList.filter(d => d.getFullYear() === year);
    if (!days.length) continue;
    const vals = days.map(() => 0);
    const positive = [];
    let negativeSum = 0;
    days.forEach((d, i) => {
      const r = rnd();
      if (r < 0.05) { const v = -(10 + Math.floor(rnd() * 150)); vals[i] = v; negativeSum += v; }
      else if (r < 0.86) positive.push(i);
    });
    const weights = positive.map(() => 20 + rnd() * 100);
    const weightSum = weights.reduce((a, b) => a + b, 0);
    const need = targetByYear[year] - negativeSum;
    positive.forEach((idx, k) => { vals[idx] = Math.max(1, Math.round(weights[k] * need / weightSum)); });
    const sum = vals.reduce((a, b) => a + b, 0);
    const diff = targetByYear[year] - sum;
    if (diff !== 0 && positive.length) vals[positive[0]] += diff;
    days.forEach((d, i) => values.set(dayKey(d), vals[i]));
  }
  // 今天 & 近 30 天总量对齐 demo
  values.set(dayKey(today), 62);
  const last30 = [];
  for (let i = 0; i < 30; i++) last30.push(dayKey(shiftDay(today, -i)));
  const others = last30.slice(1);
  const base = others.map(() => 10 + rnd() * 80);
  const baseSum = base.reduce((a, b) => a + b, 0);
  let assigned = 62;
  others.forEach((key, i) => {
    const v = i === others.length - 1 ? 1198 - assigned : Math.max(0, Math.round(base[i] * (1198 - 62) / baseSum));
    values.set(key, v);
    assigned += v;
  });
  // 单日最多 +333（demo「最多一天 +333 字」）
  values.set('2025-06-15', 333);
  // 再按年份把总额修回 demo（补 333 / 近 30 天覆盖造成的偏差）
  const last30Set = new Set(last30);
  for (const [year, target] of Object.entries(targetByYear)) {
    let sum = 0;
    for (const [k, v] of values) if (k.startsWith(year + '-')) sum += v;
    const diff = target - sum;
    if (!diff) continue;
    const candidates = [...values.keys()].filter(k => k.startsWith(year + '-') && !last30Set.has(k) && k !== '2025-06-15');
    candidates.sort((a, b) => values.get(b) - values.get(a));
    if (candidates.length) values.set(candidates[0], values.get(candidates[0]) + diff);
  }
  const out = {};
  for (const [k, v] of values) out[k] = v;
  return out;
}

/** activity：2026-03-09 起，分钟量级（每小时 ≤ 60）；今天 166、昨天 214（D-06）。 */
function makeActivity() {
  const today = startOfDay(new Date());
  const start = new Date(2026, 2, 9);
  const patterns = [
    [9, 10, 11, 14, 15],
    [9, 10, 11, 16, 17],
    [9, 10, 11, 14, 20, 21],
    [10, 11, 14, 15, 16, 17],
    [9, 10, 11, 20, 21],
    [9, 14, 15, 16, 20],
  ];
  const todayKey = dayKey(today);
  const yesterdayKey = dayKey(shiftDay(today, -1));
  const maxKey = dayKey(shiftDay(today, -9));
  const overrides = new Map([[todayKey, 166], [yesterdayKey, 214], [maxKey, 243]]);
  const out = {};
  for (let d = new Date(start); d <= today; d = shiftDay(d, 1)) {
    const key = dayKey(d);
    const override = overrides.get(key);
    if (!override && rnd() >= 0.8) continue; // 约 20% 的日子没有记录
    const total = override || 65 + Math.floor(rnd() * 160);
    let hours = patterns[Math.floor(rnd() * patterns.length)];
    if (total > 200 && hours.length < 5) hours = patterns[3];
    const buckets = {};
    let remaining = total;
    hours.forEach((h, i) => {
      const slots = hours.length - i;
      const value = Math.max(0, Math.min(60, Math.min(remaining, Math.round(remaining / slots))));
      buckets[h] = value;
      remaining -= value;
    });
    if (remaining > 0) buckets[hours[0]] = Math.min(60, (buckets[hours[0]] || 0) + remaining);
    out[key] = buckets;
  }
  return out;
}

function makeCountdowns() {
  const today = startOfDay(new Date());
  const nextYearly = (month, date) => {
    const d = new Date(today.getFullYear(), month, date);
    if (d < today) d.setFullYear(d.getFullYear() + 1);
    return dayKey(d);
  };
  return [
    { id: 'cd1', name: '11 月复盘与总结', date: dayKey(shiftDay(today, 6)), yearly: false },
    { id: 'cd2', name: '圣诞节', date: nextYearly(11, 25), yearly: true },
    { id: 'cd3', name: '年度产品发布复盘', date: dayKey(shiftDay(today, 20)), yearly: false },
    { id: 'cd4', name: '元旦', date: nextYearly(0, 1), yearly: true },
    { id: 'cd5', name: '毕业十周年纪念', date: dayKey(shiftDay(today, -149)), yearly: false },
    { id: 'cd6', name: '开启本机活动追踪', date: dayKey(shiftDay(today, -260)), yearly: false },
    { id: 'cd7', name: '启用 FLO.W Obsidian 知识库', date: '2022-01-01', yearly: false },
  ];
}

function makeApp() {
  reseed();
  const habits = HABITS.map((name, i) => ({ id: 'h' + i, name, created: at(90).getTime(), archived: false }));
  const checks = makeChecks(habits);
  return {
    captures: makeCaptures(),
    habits,
    checks,
    focusSessions: makeFocusSessions(),
    favorites: [],
    favoriteGroups: ['默认'],
    recent: [],
    drafts: [],
    goals: {},
    sprint: null,
    wordDaily: makeWordDaily(),
    countdowns: makeCountdowns(),
    activity: makeActivity(),
    reminders: {},
    notified: {},
  };
}

function makeCtx(overrides = {}) {
  const records = makeRecords();
  const ctx = {
    now: new Date(),
    records,
    app: makeApp(),
    settings: {
      themeId: 'mint',
      accent: '#4aa479',
      focusMinutes: 25,
      birthday: '1994-05-24',      // demo：32 岁 6 个月（D-09）
      lifeExpectancy: 80,
      retirementAge: 65,
      wordExclude: ['工具/', '信息/'],
      ...(overrides.settings || {}),
    },
    mobile: overrides.mobile !== undefined ? overrides.mobile : true,
    dark: !!overrides.dark,
    actions: {
      open() {}, openPath() {}, openView() {}, openTab() {}, notify() {}, patch() {}, refresh() {}, openNote() {},
      complete() {}, schedule() {}, capture() {}, convertCapture() {}, deleteCapture() {},
      // 预览里没有真弹窗：直接把范围切成近 30 天，交互预览也能看到效果
      showMenu() {},
      setDockCommon(ids) {
        ctx.app.dockCommon = Array.isArray(ids) ? ids.slice() : null;
        if (ctx.rerender) ctx.rerender();
      },
      openCustomRange() {
        if (!ctx.state) ctx.state = {};
        const now = new Date();
        const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        ctx.state.reportRange = 'custom';
        ctx.state.reportRangeStart = key(new Date(now.getTime() - 29 * 86400000));
        ctx.state.reportRangeEnd = key(now);
        if (ctx.rerender) ctx.rerender();
      },
    },
  };
  ctx.settings.focusMinutes = 45;
  // 面板/行动预览需要「当前文档 / 最近打开 / 收藏 / 草稿 / 字数目标 / 冲刺 / 提醒」这些真实库才有的数据
  const notes = records.filter(r => r.type === 'Note');
  const doc = notes.find(r => r.noteType === 'Log') || notes[0] || null;
  if (doc) {
    ctx.current = { path: doc.path, name: doc.name, type: doc.type, words: doc.words || 0 };
    const docPath = doc.path;
    ctx.app.goals = { [docPath]: { words: 2000, setAt: Date.now() - 20 * 86400000 } };
    ctx.app.sprint = { path: docPath, start: Date.now() - 6 * 60000, end: Date.now() + 18 * 60000, initialWords: Math.max(0, (doc.words || 0) - 186), target: 500 };
    ctx.app.drafts = [
      { id: 'd1', path: docPath, text: '首屏只回答三个问题：这是什么、对我有什么用、下一步点哪里。其余全部让位。', created: Date.now() - 2 * 86400000 },
      { id: 'd2', path: docPath, text: '备选标题：让记录自己长出来 / 别急着整理，先收集起来。两条都还不够顺，先放着。', created: Date.now() - 3 * 86400000 },
    ];
  }
  ctx.app.recent = notes.slice(0, 10).map((r, i) => ({ path: r.path, time: Date.now() - i * 3600000 }));
  ctx.app.favorites = [
    { path: notes[0] ? notes[0].path : '主页/笔记总览.md', group: '默认' },
    { path: notes[1] ? notes[1].path : '主页/任务总览.md', group: '常用入口' },
    { path: notes[2] ? notes[2].path : '主页/项目总览.md', group: '常用入口' },
    { path: notes[3] ? notes[3].path : '主页/剪藏总览.md', group: '2026-W48' },
  ];
  ctx.app.favoriteGroups = ['默认', '常用入口', '2026-W48'];
  const reminderTask = records.find(r => r.type === 'Task' && r.fm && r.fm['计划结束'] && new Date(String(r.fm['计划结束']).replace(' ', 'T')) < new Date());
  if (reminderTask) ctx.app.reminders = { [reminderTask.path]: { basis: '计划结束', advanceDays: 0 } };
  return ctx;
}

module.exports = { makeCtx, makeRecords, makeApp, AREAS, ARCHIVED_AREAS, NOTE_TYPES, TASK_TITLES, PROJECT_TITLES };
