'use strict';
/*
 * src/ui/vm.js — view-model helpers shared by the report/action/panel views.
 *
 * The raw record shape (produced by Core#refreshFile) is:
 *   {path,name,type,status,noteType,created,modified,words,links,fm,body,file}
 * `fm` is the note's frontmatter. All UI derives from these records plus the
 * plugin's app-data blob (captures, habits, checks, focusSessions, wordDaily,
 * activity, favorites, countdowns, ...).
 */
const { dayKey, pad2 } = require('./dom');

const one = v => Array.isArray(v) ? v[0] : v;
const dateOf = v => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const s = String(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) || d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2])-1 || d.getDate() !== Number(m[3]) ? null : d;
};
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const DAY = 86400000;
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

const recordStatus = r => {
  const raw = one(r.canonicalStatus || r.fm?.status || r.status || r.fm?.Status || 'todo');
  const value = String(raw).trim().toLowerCase();
  return ({completed:'done',archived:'done',cancel:'abandon',cancelled:'abandon',abandoned:'abandon',waiting:'todo',deferred:'todo',paused:'todo',active:'doing','on hold':'todo'})[value] || value;
};
// Historical callers use isDone for any closed item (completed OR abandoned).
const isDone = r => ['done', 'abandon'].includes(recordStatus(r));
const isTask = r => r.type === 'Task';
const isProject = r => r.type === 'Project';
const isNote = r => r.type === 'Note';
const isInfo = r => r.type === 'Info';
const isArea = r => r.type === 'Area';
const planStart = r => dateOf(r.fm && (r.fm.start_date || r.fm['计划开始']));
const planEnd = r => dateOf(r.fm && (r.fm.due_date || r.fm.target_date || r.fm['计划结束']));
const dueDate = r => planEnd(r);
const doneDate = r => dateOf(r.fm && (r.fm.completed_date || r.fm['完成时间']));
const overdueDays = (r, today = new Date()) => {
  if (isDone(r)) return 0;
  const due = dueDate(r);
  if (!due) return 0;
  const diff = daysBetween(due, today);
  return diff > 0 ? diff : 0;
};
const isOverdue = (r, today = new Date()) => overdueDays(r, today) > 0;

const progress = (records, today = new Date()) => {
  const total = records.length;
  const done = records.filter(r => recordStatus(r) === 'done').length;
  const closed = records.filter(isDone).length;
  const overdue = records.filter(r => isOverdue(r, today)).length;
  return { total, done, open: total - closed, overdue, rate: total ? Math.round((done / total) * 100) : 0 };
};

const daySeq = (start, end) => {
  const out = [];
  for (let t = startOfDay(start).getTime(); t <= startOfDay(end).getTime(); t += DAY) out.push(new Date(t));
  return out;
};

const fmtRelative = (days, kind = 'end') => {
  if (days === 0) return '今天截止';
  if (days > 0) return `${kind === 'overdue' ? '逾期' : '剩'} ${days} 天`;
  return kind === 'overdue' ? '' : `剩 ${-days} 天`;
};

/** 新增文档按天聚合（用文件的 created 时间）。可传 start/end 固定窗口（自定义范围）。 */
const createdByDay = (records, days, start, end) => {
  const endDay = end ? new Date(startOfDay(end)) : startOfDay(new Date());
  const startDay = start ? new Date(startOfDay(start)) : new Date(endDay.getTime() - (days - 1) * DAY);
  const buckets = new Map(daySeq(startDay, endDay).map(d => [dayKey(d), 0]));
  for (const r of records) {
    const key = dayKey(startOfDay(new Date(r.created || Date.now())));
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  }
  return { start: startDay, days: [...buckets.entries()].map(([date, value]) => ({ date, value })) };
};

/** 最活跃时段：app.activity { 'YYYY-MM-DD': { hour: count } }。 */
const hourBuckets = (activity) => {
  const out = new Array(24).fill(0);
  for (const day of Object.values(activity || {})) {
    for (const [hour, count] of Object.entries(day || {})) {
      const i = Number(hour);
      if (i >= 0 && i < 24) out[i] += Number(count) || 0;
    }
  }
  return out;
};
const topHours = (buckets, n = 3) => buckets
  .map((value, hour) => ({ hour, value }))
  .sort((a, b) => b.value - a.value)
  .slice(0, n);

const wordTotal = (wordDaily, days) => {
  const start = new Date(startOfDay(new Date()).getTime() - (days - 1) * DAY);
  const buckets = new Map(daySeq(start, new Date()).map(d => [dayKey(d), 0]));
  let total = 0;
  for (const [date, value] of Object.entries(wordDaily || {})) {
    if (buckets.has(date)) { buckets.set(date, value); total += value; }
  }
  return { total, days: [...buckets.entries()].map(([date, value]) => ({ date, value })) };
};

const streakOf = (keys, today = new Date()) => {
  // keys: Set of 'YYYY-MM-DD' that count as checked
  const d = startOfDay(today);
  if (!keys.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (keys.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
};

const doneInRange = (records, start, end) => records.filter(r => {
  const d = doneDate(r);
  return d && d >= startOfDay(start) && d <= new Date(end.getTime() + DAY - 1);
});

const fmLinkTargets = r => {
  const out = [];
  for (const key of ['关联领域', '关联项目', '关联任务', '关联笔记', '关联']) {
    const raw = r.fm && r.fm[key];
    if (!raw) continue;
    for (const v of (Array.isArray(raw) ? raw : [raw])) {
      const m = /\[\[([^\]|#]+)/.exec(String(v));
      out.push((m ? m[1] : String(v)).replace(/\.md$/, ''));
    }
  }
  return out;
};
const linkTargets = r => [...(r.links || []), ...fmLinkTargets(r)].map(x => String(x).replace(/\.md$/, ''));
const linksTo = (r, target, records = []) => {
  const strip = s => String(s || '').endsWith('.md') ? String(s).slice(0,-3) : String(s || '');
  const normalized=strip(target);
  return linkTargets(r).some(link => {
    if(link===normalized)return true;
    const parent=String(r.path||'').split('/').slice(0,-1).join('/');
    if((parent?parent+'/':'')+link===normalized)return true;
    if(link.includes('/'))return false;
    const matches=records.filter(x=>strip(x.path).split('/').pop()===link);
    return matches.length===1 && strip(matches[0].path)===normalized;
  });
};

/** Build one reverse-link index per report render, not one vault scan per pair.
 * Preserve linksTo's exact/relative/unique-basename semantics (including ambiguity).
 * The snapshot is intentionally local: no stale cache after edits or renames.
 */
const createLinkGraph = records => {
  const strip = s => String(s || '').replace(/\.md$/, '');
  const paths = new Map(), names = new Map(), incoming = new Map();
  for (const r of records) {
    const path = strip(r.path); paths.set(path, r);
    const name = path.split('/').pop();
    names.set(name, names.has(name) ? null : path);
  }
  for (const r of records) {
    const parent = String(r.path || '').split('/').slice(0, -1).join('/');
    const targets = new Set();
    for (const link of linkTargets(r)) {
      targets.add(link);
      targets.add((parent ? parent + '/' : '') + link);
      if (!link.includes('/') && names.get(link)) targets.add(names.get(link));
    }
    for (const target of targets) {
      if (!paths.has(target)) continue;
      if (!incoming.has(target)) incoming.set(target, []);
      incoming.get(target).push(r);
    }
  }
  return {
    incoming: target => incoming.get(strip(target)) || [],
    hasIncoming: r => (incoming.get(strip(r.path)) || []).some(other => other !== r),
  };
};

const areaOf = r => {
  const raw = r.fm && r.fm['关联领域'];
  if (!raw) return null;
  const values = Array.isArray(raw) ? raw : [raw];
  const first = String(values[0] || '');
  const m = /\[\[([^\]|#]+)/.exec(first);
  return (m ? m[1] : first).replace(/\.md$/, '') || null;
};
const projectOf = r => {
  const raw = r.fm && (r.fm['关联项目'] || r.fm.Project);
  if (!raw) return null;
  const values = Array.isArray(raw) ? raw : [raw];
  const first = String(values[0] || '');
  const m = /\[\[([^\]|#]+)/.exec(first);
  return (m ? m[1] : first).replace(/\.md$/, '') || null;
};

const TASK_DONE_STATUSES = ['Done', 'Cancel'];
const statusLabel = s => ({ Todo: 'Todo', Doing: 'Doing', Done: 'Done', Waiting: 'Waiting', Cancel: 'Cancel', Paused: '暂停', Archived: '归档' }[s] || s || 'Todo');

module.exports = {
  recordStatus, one, dateOf, startOfDay, daysBetween, DAY, daySeq, dayKey, pad2,
  isDone, isTask, isProject, isNote, isInfo, isArea, isOverdue, overdueDays,
  planStart, planEnd, dueDate, doneDate, progress, fmtRelative,
  createdByDay, hourBuckets, topHours, wordTotal, streakOf, doneInRange, linksTo, createLinkGraph,
  areaOf, projectOf, statusLabel, linkTargets, fmLinkTargets, TASK_DONE_STATUSES,
};
