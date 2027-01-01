'use strict';
/*
 * 对象报表页（任务 / 项目 / 笔记 / 剪藏）：demo 的 flow-object-dash 结构。
 *
 * 每页 = 范围切换 + 「新增 X」柱图 + 右侧卡片（新建与完成 / 各类型字数 / 剪藏关联）
 *       + 状态分布 + 年度热力图。
 * 结构与类名照抄 demo（design/dom/report-{tasks,projects,notes,clippings}.html），
 * 范围状态走 shared.js 的报表级 ctx.state.reportRange（GAPS GL-02）。
 */
const { h, fmtNum, countUp, dayKey } = require('../../ui/dom');
const { track } = require('../../usage-log');
const vm = require('../../ui/vm');
const { getRangeSpec, rangeSwitch, rangeStart, rangeDates } = require('./shared');
const { barsChart, yearHeatmap, pieChart, curveChart, DAY } = require('./charts');

/* ------------------------------------------------------------------ */
/* 图标 / 文案                                                          */
/* ------------------------------------------------------------------ */

const ICON = {
  help: '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>',
  growth: '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M5 21v-6"></path><path d="M12 21V9"></path><path d="M19 21V3"></path></svg>',
  done: '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
  pie: '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"></path><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path></svg>',
  link: '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>',
};

/** 口径说明统一用圆形问号图标（GL-01）。 */
function helpIcon(ctx, label, description) {
  const tip = description || '';
  return h('span', {
    class: 'flow-dash-icon is-help', role: 'button', tabindex: '0',
    'aria-label': label, 'aria-description': tip, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: '', html: ICON.help,
    onClick: () => {
      const act = ctx.actions || {};
      if (act.help) act.help(label, tip);
      else if (act.notify) act.notify(label);
    },
    onKeyDown: ev => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      const act = ctx.actions || {};
      if (act.help) act.help(label, tip);
      else if (act.notify) act.notify(label);
    },
  });
}

/** 所有卡片（标题 / 副标题 / 帮助图标 / 内容）共用的头部结构。 */
function cardHead(title, subtitleNode, sideNode) {
  return [
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: title }),
    subtitleNode || h('div', { class: 'flow-dash-card-subtitle' }),
    h('div', { class: 'flow-dash-card-side' }, sideNode || null),
  ];
}

/* ------------------------------------------------------------------ */
/* 类型配置                                                             */
/* ------------------------------------------------------------------ */

const TYPES = {
  Task: {
    kind: 'tasks', noun: '任务', unit: '个', growthTitle: '新增任务', statusTitle: '任务状态分布', heatTitle: '任务创建热力图',
    growthHelp: '按所选周期统计新增任务的分布变化，帮你看出哪些阶段任务集中涌入。',
    progressHelp: '把同一时间段内的新建任务与已完成任务放在一起对照，直观衡量消化效率。',
    statusOrder: ['Done', 'Doing', 'Todo', 'Wait'],
    statusMap: { Waiting: 'Wait' },
  },
  Project: {
    kind: 'projects', noun: '项目', unit: '个', growthTitle: '新增项目', statusTitle: '项目状态分布', heatTitle: '项目创建热力图',
    growthHelp: '按所选周期展示新立项节奏，辅助控制同时推进的项目数量。',
    progressHelp: '对照区间内新增与收尾的项目数量，观察是否能形成稳定闭环。',
    statusOrder: ['Done', 'Doing', 'Hold', 'Todo'],
    statusMap: { Waiting: 'Hold' },
  },
  Note: {
    kind: 'notes', noun: '笔记', unit: '篇', growthTitle: '新增笔记', statusTitle: '', heatTitle: '笔记创建热力图',
    growthHelp: '反映知识沉淀的持续输出节奏，对比不同周期间的知识增量。',
    wordsHelp: '展示不同用途笔记各自积累的篇幅与字数比重，帮你判断知识结构是否均衡。',
    side: 'words',
  },
  Info: {
    kind: 'clippings', noun: '剪藏', unit: '条', growthTitle: '新增剪藏', statusTitle: '剪藏状态分布', heatTitle: '剪藏创建热力图',
    growthHelp: '展示外部文章与资料剪藏的收集频率，方便判断是否需要集中消化。',
    linksHelp: '统计剪藏资料被后续笔记、任务或项目引用的情况，让信息收藏不止于囤积。',
    side: 'links',
    statusOrder: ['Done', 'Doing', 'Todo', 'Wait'],
    statusMap: { Waiting: 'Wait' },
  },
};

const RANGE_TITLE = { 0: '全部时间', 7: '近一周', 30: '近一月', 90: '近一季', 180: '近半年', 365: '近一年' };
const rangeTitle = days => RANGE_TITLE[days] || `近 ${days} 天`;

/* ------------------------------------------------------------------ */
/* 数据小工具                                                           */
/* ------------------------------------------------------------------ */

const toDate = v => {
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const spanDays = (start, end) => Math.round((startOfDay(end) - startOfDay(start)) / DAY) + 1;

function createdCountMap(records) {
  const map = new Map();
  for (const r of records) {
    const d = toDate(r.created);
    if (!d) continue;
    const key = dayKey(d);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

function rangeBounds(spec, now, records) {
  const end = startOfDay(spec.end || now);
  if (spec.kind === 'custom') return { start: startOfDay(spec.start), end, span: spec.days };
  if (spec.days) return { start: startOfDay(rangeStart(spec.days, now)), end, span: spec.days };
  let min = null;
  for (const r of records) {
    const d = toDate(r.created);
    if (d && (!min || d < min)) min = d;
  }
  const start = min ? startOfDay(min) : addDays(end, -364);
  return { start, end, span: Math.max(1, spanDays(start, end)) };
}

const inBounds = (date, bounds) => {
  const d = toDate(date);
  if (!d) return false;
  const x = startOfDay(d);
  return x >= bounds.start && x <= bounds.end;
};

/* ------------------------------------------------------------------ */
/* 新增柱图（growth card）                                              */
/* ------------------------------------------------------------------ */

function growthGrain(days) {
  if (days === 0) return { kind: 'month' };
  if (days === 7 || days <= 10) return { kind: 'day' };
  if (days === 30) return { kind: 'span', size: 6 };
  if (days === 90) return { kind: 'span', size: 15 };
  if (days === 180 || days === 365) return { kind: 'month' };
  if (days <= 45) return { kind: 'span', size: Math.max(1, Math.ceil(days / 5)) };
  if (days <= 120) return { kind: 'span', size: Math.max(1, Math.ceil(days / 6)) };
  return { kind: 'month' };
}

const MONTH_SPAN = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function customGrowthGrain(span) {
  // demo：自定义范围 ≤31 天按天，否则按 ceil(天数/24) 分桶
  if (span <= 31) return { kind: 'day' };
  return { kind: 'span', size: Math.max(1, Math.ceil(span / 24)) };
}

function growthSeries(countMap, bounds, spec, now) {
  const isCustom = spec.kind === 'custom';
  const days = spec.days;
  const grain = isCustom ? customGrowthGrain(bounds.span) : growthGrain(days);
  const buckets = [];
  let labels = [];
  let tooltips = [];
  if (grain.kind === 'day') {
    for (let d = bounds.start; d <= bounds.end; d = addDays(d, 1)) {
      const key = dayKey(d);
      buckets.push(countMap.get(key) || 0);
      labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
      tooltips.push(`${d.getMonth() + 1}月${d.getDate()}日`);
    }
  } else if (grain.kind === 'span') {
    const size = grain.size || 6;
    for (let i = 0; i < bounds.span; i += size) {
      const from = addDays(bounds.start, i);
      const to = addDays(bounds.start, Math.min(bounds.span - 1, i + size - 1));
      let value = 0;
      for (let d = from; d <= to; d = addDays(d, 1)) value += countMap.get(dayKey(d)) || 0;
      buckets.push(value);
      // demo：预设范围标桶的结束日（10/31、11/6…），自定义范围标开始日（1/5、1/9…）
      const labelDay = isCustom ? from : to;
      labels.push(`${labelDay.getMonth() + 1}/${labelDay.getDate()}`);
      tooltips.push(`${from.getMonth() + 1}/${from.getDate()}–${to.getMonth() + 1}/${to.getDate()}`);
    }
  } else {
    // 按月：跳过首月不完整的那一段（demo 的 180/365 都从下一个整月开始）
    const monthStart = (y, m) => new Date(y, m, 1);
    let cursor = bounds.start;
    // preset 的 180/365 会跳过不完整的首月；「全部」则保留最早记录所在的月
    // Keep the first partial month in the selected range.
    const list = [];
    for (let d = cursor; d <= bounds.end; d = monthStart(d.getFullYear(), d.getMonth() + 1)) {
      const next = monthStart(d.getFullYear(), d.getMonth() + 1);
      const last = new Date(Math.min(addDays(next, -1).getTime(), bounds.end.getTime()));
      let value = 0;
      for (let x = d; x <= last; x = addDays(x, 1)) value += countMap.get(dayKey(x)) || 0;
      list.push({ d, last, value });
    }
    if (!list.length) {
      // 范围不足一个整月时退回按天
      for (let d = bounds.start; d <= bounds.end; d = addDays(d, 1)) {
        buckets.push(countMap.get(dayKey(d)) || 0);
        labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
        tooltips.push(`${d.getMonth() + 1}月${d.getDate()}日`);
      }
    } else {
      const step = Math.max(1, Math.ceil(list.length / 12));
      list.forEach((item, i) => {
        buckets.push(item.value);
        labels.push(list.length > 12 && i % step !== 0 ? '' : `${item.d.getMonth() + 1}月`);
        tooltips.push(item.d.getFullYear() === now.getFullYear()
          ? `${item.d.getMonth() + 1} 月`
          : `${item.d.getFullYear()} 年 ${item.d.getMonth() + 1} 月`);
      });
    }
  }
  const total = buckets.reduce((a, b) => a + b, 0);
  let hi = -1, peak = 0;
  buckets.forEach((v, i) => { if (v > peak) { peak = v; hi = i; } });
  const grainText = isCustom
    ? (grain.kind === 'day' ? '按天' : '按周')
    : grain.kind === 'day' ? '按天' : grain.kind === 'span' ? `每 ${grain.size} 天` : '按月';
  const lead = isCustom ? `${rangeDates(bounds.start, bounds.end)} · ` : '';
  return {
    buckets, labels, tooltips, total, highlightIndex: hi,
    subtitle: `${lead}${grainText} · 共 ${fmtNum(total)}`,
  };
}

function growthCard(ctx, cfg, countMap, bounds, spec, now) {
  const series = growthSeries(countMap, bounds, spec, now);
  const highlightLabel = series.highlightIndex >= 0 ? `${fmtNum(series.buckets[series.highlightIndex])} ${cfg.unit}` : '';
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-grow flow-object-growth' },
    ...cardHead(cfg.growthTitle,
      h('div', { class: 'flow-dash-card-subtitle', text: `${series.subtitle} ${cfg.unit}` }),
      helpIcon(ctx, `${cfg.growthTitle}说明`, cfg.growthHelp)),
    barsChart(series.buckets.map((value, i) => ({ value, label: series.labels[i] })), {
      unit: cfg.unit,
      labels: series.labels,
      tooltipLabels: series.tooltips,
      highlightIndex: series.highlightIndex,
      highlightLabel,
      hideAxisLabels: series.labels.map(label => label === ''),
    }));
}

/* ------------------------------------------------------------------ */
/* 新建与完成（progress card）                                          */
/* ------------------------------------------------------------------ */

function curveSampleDates(bounds) {
  const span = bounds.span;
  const dates = [];
  if (span <= 31) {
    for (let d = bounds.start; d <= bounds.end; d = addDays(d, 1)) dates.push(new Date(d));
    return dates;
  }
  if (span <= 200) {
    // 周采样：从「今天」往回 7 天一步（demo 的 90 天 = 13 个点）
    for (let d = new Date(bounds.end); d >= bounds.start; d = addDays(d, -7)) dates.unshift(new Date(d));
    return dates;
  }
  // 月采样：从今天所在月往回取每月最后一天
  const end = bounds.end;
  let d = new Date(end.getFullYear(), end.getMonth() + 1, 0);
  if (d > end) d = new Date(end);
  while (d >= bounds.start) {
    dates.unshift(new Date(d));
    const prevMonthEnd = new Date(d.getFullYear(), d.getMonth(), 0);
    d = prevMonthEnd;
  }
  if (dates.length && dates[0] > bounds.start) {
    // 保留第一个 >= start 的采样点即可（demo 不回填 start 点）
  }
  return dates;
}

const pointLabel = (d, now) => (d.getFullYear() !== now.getFullYear() ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : `${d.getMonth() + 1}/${d.getDate()}`);

function progressCard(ctx, cfg, records, bounds, days, now) {
  const created = records.filter(r => inBounds(r.created, bounds));
  const completed = records.filter(r => {
    if (vm.recordStatus(r) !== 'done') return false;
    const d = vm.doneDate(r);
    return d && inBounds(d, bounds);
  });
  const totalCreated = created.length;
  const totalCompleted = completed.length;
  const dayCount = Math.max(1, bounds.span);
  const rate = totalCreated ? Math.min(999, Math.round((totalCompleted / totalCreated) * 100)) : 0;
  const samples = curveSampleDates(bounds);
  const createdCum = [];
  const doneCum = [];
  for (const point of samples) {
    const limit = new Date(point.getFullYear(), point.getMonth(), point.getDate(), 23, 59, 59, 999);
    let c = 0, k = 0;
    for (const r of records) {
      const cd = toDate(r.created);
      if (cd && cd <= limit && startOfDay(cd) >= bounds.start) c++;
      if (vm.recordStatus(r) === 'done') {
        const dd = vm.doneDate(r);
        if (dd && dd <= limit && startOfDay(dd) >= bounds.start) k++;
      }
    }
    createdCum.push(c);
    doneCum.push(k);
  }
  const curve = curveChart({
    values: doneCum,
    reference: createdCum,
    labels: samples.map(d => pointLabel(d, now)),
    ends: { start: pointLabel(bounds.start, now), end: pointLabel(bounds.end, now) },
    grow: true,
    hoverable: true,
  });
  const cell = (label, value) => h('div', { class: 'flow-card is-fill is-compact flow-object-progress-cell' },
    h('div', { class: 'flow-dash-muted', text: label }),
    h('div', { class: 'flow-object-progress-cell-value', text: value }));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-grow flow-object-progress' },
    ...cardHead('新建与完成',
      h('div', { class: 'flow-dash-card-subtitle' }),
      helpIcon(ctx, '新建与完成说明', cfg.progressHelp)),
    h('div', { class: 'flow-object-progress-body' },
      h('div', { class: 'flow-dash-metric-value flow-object-progress-value' },
        h('span', { text: '完成 ' }),
        countUp(h('span'), fmtNum(totalCompleted)),
        h('span', { class: 'flow-dash-unit', text: cfg.unit })),
      h('div', { class: 'flow-object-progress-cells' },
        cell('日均新建', `${(totalCreated / dayCount).toFixed(1)} ${cfg.unit}`),
        cell('日均完成', `${(totalCompleted / dayCount).toFixed(1)} ${cfg.unit}`),
        cell('完成占新建', `${rate}%`)),
      h('div', { class: 'flow-object-progress-legend flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest' },
          h('span', { class: 'flow-object-progress-key' },
            h('i', { class: 'is-reference' }),
            h('span', { text: '新建' }),
            h('b', { text: fmtNum(totalCreated) })),
          h('span', { class: 'flow-object-progress-key' },
            h('i', { class: 'is-main' }),
            h('span', { text: '完成' }),
            h('b', { text: fmtNum(totalCompleted) })))),
      curve));
}

/* ------------------------------------------------------------------ */
/* 各类型字数（notes side card）                                        */
/* ------------------------------------------------------------------ */

// 模型里的英文代码 → demo 的中文语义名（NT-02），未知兜底「未标注」。
const NOTE_TYPE_META = {
  Log: { label: 'Log', tone: 1 },
  Ask: { label: '思考', tone: 4 },
  Exp: { label: '复盘', tone: 3 },
  How: { label: '方法论', tone: 7 },
  Idea: { label: '灵感', tone: 8 },
  Ref: { label: '读书笔记', tone: 1 },
  Diary: { label: '日记', tone: 6 },
  Concept: { label: '概念', tone: 2 },
  Project: { label: '项目记录', tone: 6 },
  Review: { label: '复盘', tone: 3 },
  Reading: { label: '读书笔记', tone: 1 },
  Thinking: { label: '思考', tone: 4 },
  思考: { label: '思考', tone: 4 },
  概念: { label: '概念', tone: 2 },
  方法论: { label: '方法论', tone: 7 },
  项目记录: { label: '项目记录', tone: 6 },
  复盘: { label: '复盘', tone: 3 },
  读书笔记: { label: '读书笔记', tone: 1 },
  灵感: { label: '灵感', tone: 8 },
  未标注: { label: '未标注', tone: 5 },
};
const noteTypeMeta = raw => NOTE_TYPE_META[String(raw == null ? '' : raw).trim()] || { label: '未标注', tone: 5 };

function wordsPieCard(ctx, cfg, records, bounds, days, now) {
  const pool = days ? records.filter(r => inBounds(r.created, bounds)) : records;
  const byType = new Map();
  for (const r of pool) {
    const meta = noteTypeMeta(r.noteType);
    const cur = byType.get(meta.label) || { label: meta.label, tone: meta.tone, value: 0, count: 0 };
    cur.value += Number(r.words) || 0;
    cur.count += 1;
    byType.set(meta.label, cur);
  }
  const totalWords = pool.reduce((a, r) => a + (Number(r.words) || 0), 0);
  const items = [...byType.values()].sort((a, b) => b.value - a.value);
  const subtitle = days
    ? `这段时间新建 ${fmtNum(pool.length)} 篇 · 共 ${fmtNum(totalWords)} 字`
    : `全部 ${fmtNum(pool.length)} 篇笔记 · 共 ${fmtNum(totalWords)} 字`;
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-stretch flow-object-type-words' },
    ...cardHead('各类型字数',
      h('div', { class: 'flow-dash-card-subtitle flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest', text: subtitle })),
      helpIcon(ctx, '各类型字数说明', cfg.wordsHelp)),
    items.length
      ? pieChart(items, {
        unit: '字', noun: '篇',
        onSelect: label => {
          const act = ctx.actions || {};
          if (act.help) act.help(`笔记 · ${label} 视图`, `查看分类为「${label}」的笔记文档清单。`);
          else if (act.notify) act.notify(`笔记 · ${label} 视图`);
        },
      })
      : h('div', { class: 'flow-dash-muted', text: '这段时间没有新建笔记' }));
}

/* ------------------------------------------------------------------ */
/* 剪藏关联（clippings side card）                                      */
/* ------------------------------------------------------------------ */

const CLIP_RANGES = [['周', 7], ['月', 30], ['季', 90], ['半年', 180], ['年', 365], ['全部', 0]];
const CLIP_KINDS = [['笔记', 'Note'], ['任务', 'Task'], ['项目', 'Project'], ['领域', 'Area'], ['剪藏', 'Info']];

function buildTypeResolver(records) {
  const byPath = new Map();
  const byName = new Map();
  for (const r of records) {
    const p = String(r.path || '').replace(/\.md$/, '');
    byPath.set(p, r.type);
    const name = p.split('/').pop();
    if (!byName.has(name)) byName.set(name, r.type);
    else if (byName.get(name) !== r.type) byName.set(name, null);
  }
  return target => {
    const t = String(target || '').trim().replace(/\.md$/, '');
    if (!t) return null;
    if (byPath.has(t)) return byPath.get(t);
    const name = t.split('/').pop();
    if (byName.has(name) && byName.get(name)) return byName.get(name);
    return null;
  };
}

/** 剪藏被哪些类型的文档真正引用：正文双链 + 关联项目/任务/笔记（CL-01/02）。 */
function clippingLinkedTypes(r, resolve) {
  const set = new Set();
  const body = String(r.body || '');
  const re = /\[\[([^\]|#]+)/g;
  let m;
  while ((m = re.exec(body))) {
    const type = resolve(m[1]);
    if (type) set.add(type);
  }
  for (const field of ['关联项目', '关联任务', '关联笔记', '关联']) {
    const raw = r.fm && r.fm[field];
    if (!raw) continue;
    for (const v of (Array.isArray(raw) ? raw : [raw])) {
      const linkMatch = /\[\[([^\]|#]+)/.exec(String(v));
      const type = resolve(linkMatch ? linkMatch[1] : v);
      if (type) set.add(type);
    }
  }
  return set;
}

function clippingLinksCard(ctx, cfg, records, bounds, spec, now) {
  const days = spec.days;
  const resolve = buildTypeResolver(ctx.records || records);
  const currentIndex = CLIP_RANGES.findIndex(([, d]) => d === days);
  const columns = CLIP_RANGES.map(([label, d], i) => ({ label, days: d, current: i === currentIndex }));
  const rows = CLIP_KINDS.map(([label, type]) => {
    const cells = CLIP_RANGES.map(([, d]) => {
      const pool = d ? records.filter(r => {
        const created = toDate(r.created);
        return created && created >= rangeStart(d, now);
      }) : records;
      const linked = pool.filter(r => clippingLinkedTypes(r, resolve).has(type)).length;
      const percent = pool.length ? Math.round((linked / pool.length) * 100) : 0;
      return { label, days: d, count: linked, total: pool.length, percent };
    });
    return { label, cells };
  });
  const maxPercent = Math.max(0, ...rows.flatMap(r => r.cells.map(c => c.percent)));
  const level = percent => {
    if (percent <= 0) return 0;
    if (percent <= maxPercent * 0.25) return 1;
    if (percent <= maxPercent * 0.5) return 2;
    if (percent <= maxPercent * 0.75) return 3;
    return 4;
  };
  const poolRange = spec.kind === 'all' ? records : records.filter(r => inBounds(r.created, bounds));
  const linkedRange = poolRange.filter(r => clippingLinkedTypes(r, resolve).size > 0).length;
  const rangePct = poolRange.length ? Math.round((linkedRange / poolRange.length) * 100) : 0;
  const rangeLead = spec.kind === 'custom' ? `${spec.label} · ` : rangeTitle(days);
  const subtitleParts = [
    `${rangeLead}剪藏 ${fmtNum(poolRange.length)} 条，`,
    `其中 ${fmtNum(linkedRange)} 条已建立关联（${rangePct}%）`,
  ];
  const table = h('div', { class: 'flow-clipping-link-table' },
    h('div', { class: 'flow-clipping-link-corner', 'aria-hidden': 'true' }),
    columns.map(col => h('div', { class: ['flow-clipping-link-head', col.current ? 'is-current' : ''].filter(Boolean).join(' '), text: col.label })),
    rows.map(row => h('div', { style: { display: 'contents' } },
      h('div', { class: 'flow-clipping-link-kind', text: row.label }),
      row.cells.map(cell => {
        const lv = level(cell.percent);
        const detail = `关联${row.label} · ${columns.find(c => c.days === cell.days)?.label || ''} · ${cell.count} 条 · 占 ${cell.percent}%`;
        return h('div', {
          class: `flow-heat-cell is-heat-${lv} flow-clipping-link-cell`,
          role: 'img', title: detail, 'aria-label': detail, text: `${cell.percent}%`,
        });
      }))),
    currentIndex >= 0 ? h('div', {
      class: `flow-clipping-link-current is-col-${currentIndex + 1}`,
      'aria-hidden': 'true',
      style: { '--flow-clipping-link-col': String(currentIndex + 2) },
    }) : null);
  const legend = h('div', { class: 'flow-clipping-link-legend', 'aria-hidden': 'true' },
    h('span', { text: '0%' }),
    [0, 1, 2, 3, 4].map(n => h('i', { class: `flow-heat-cell is-heat-${n}` })),
    h('span', { text: `${maxPercent}%` }));
  const hasLinks = rows.some(row => row.cells.some(cell => cell.count > 0));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-side-top flow-object-clipping-links' },
    ...cardHead('剪藏关联',
      h('div', { class: 'flow-dash-card-subtitle flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest' },
          subtitleParts.map(text => h('span', { class: 'flow-dash-readout-seg', text })))),
      [legend, helpIcon(ctx, '剪藏关联说明', cfg.linksHelp)]),
    h('div', { class: 'flow-clipping-link-body' },
      table,
      !hasLinks ? h('div', { class: 'flow-dash-muted', text: records.length ? '这些剪藏还没有建立关联' : '还没有剪藏' }) : null));
}

/* ------------------------------------------------------------------ */
/* 状态分布（viz stack）                                                */
/* ------------------------------------------------------------------ */

function openStatus(ctx, cfg, row) {
  const act = ctx.actions || {};
  const title = `${cfg.noun} · ${row.label} 视图`;
  const body = `查看当前处于「${row.label}」阶段的${cfg.noun}清单（所选范围共 ${fmtNum(row.count)} ${cfg.unit}）。`;
  if (act.openBase) {
    const baseType = { tasks: 'Task', projects: 'Project', notes: 'Note', clippings: 'Info' }[cfg.kind] || 'Task';
    Promise.resolve(act.openBase(baseType, ({收集箱:'inbox',待办:'todo',进行中:'doing',已完成:'done',已放弃:'abandon'})[row.label] || row.label)).catch(() => {});
    return;
  }
  if (act.help) act.help(title, body);
  else if (act.notify) act.notify(title);
}

function statusRows(cfg, records) {
  const counts = new Map();
  for (const r of records) {
    const raw = ['Task','Project'].includes(r.type) ? ({inbox:'收集箱',todo:'待办',doing:'进行中',done:'已完成',abandon:'已放弃'}[vm.recordStatus(r)] || vm.recordStatus(r)) : r.status || 'Todo';
    const label = (cfg.statusMap || {})[raw] || raw;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const order = cfg.statusOrder || [];
  const known = order.filter(label => counts.has(label));
  const unknown = [...counts.keys()].filter(label => !order.includes(label));
  const labels = [...known, ...unknown];
  return labels
    .map((label, orderIndex) => ({ label, count: counts.get(label) || 0, orderIndex }))
    .filter(row => row.count > 0)
    .sort((a, b) => (b.count - a.count) || (a.orderIndex - b.orderIndex));
}

function vizStack(ctx, cfg, records) {
  const rows = statusRows(cfg, records);
  const max = Math.max(1, ...rows.map(r => r.count));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-viz-stack-section' },
    h('div', { class: 'flow-core-report-section-head' },
      h('div', {}, h('div', { class: 'flow-core-report-section-title flow-title-3', text: cfg.statusTitle }))),
    rows.length
      ? h('div', { class: 'flow-viz-list' },
        rows.map(row => h('div', {
          class: 'flow-viz-lane is-clickable', role: 'button', tabindex: '0',
          'aria-label': `打开 ${cfg.noun} ${row.label} 对应的 Base View`,
          title: `打开 ${row.label} 对应的 Base View`,
          onClick: () => openStatus(ctx, cfg, row),
          onKeyDown: ev => {
            if (ev.key !== 'Enter' && ev.key !== ' ') return;
            ev.preventDefault();
            openStatus(ctx, cfg, row);
          },
        },
          h('div', { class: 'flow-viz-lane-name', text: row.label }),
          h('div', { class: 'flow-bar-track is-mid flow-viz-bar-track' },
            h('div', { class: 'flow-bar-fill is-fill flow-viz-bar-fill', style: { width: `${((row.count / max) * 100).toFixed(1)}%` } })),
          h('div', { class: 'flow-viz-lane-count' },
            h('span', { class: 'flow-viz-lane-count-value', text: fmtNum(row.count) }),
            h('span', { class: 'flow-viz-lane-count-unit', text: cfg.unit })))))
      : h('div', { class: 'flow-dash-muted', text: '暂无数据' }));
}

/* ------------------------------------------------------------------ */
/* 页面                                                                 */
/* ------------------------------------------------------------------ */

function render(root, ctx, opts = {}) {
  track('view:report:' + ({ Task: 'tasks', Project: 'projects', Note: 'notes', Info: 'clippings' }[opts.type] || 'tasks'));
  const type = opts.type || 'Task';
  const cfg = TYPES[type] || TYPES.Task;
  const now = toDate(ctx.now) || new Date();
  ctx.state = ctx.state || {};
  const spec = getRangeSpec(ctx);
  const days = spec.days;
  const records = (ctx.records || []).filter(r => r.type === type);
  const countMap = createdCountMap(records);
  const bounds = rangeBounds(spec, now, records);
  root.textContent = '';

  const page = h('div', { class: `flow-dash-page flow-object-dash flow-object-dash-${cfg.kind}` });

  // 头部：范围切换（报表级单一状态）
  page.appendChild(h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle' }),
    h('div', { class: 'flow-dash-card-side' }, rangeSwitch(ctx))));

  const side = cfg.side === 'words' ? wordsPieCard(ctx, cfg, records, bounds, days, now)
    : cfg.side === 'links' ? clippingLinksCard(ctx, cfg, records, bounds, spec, now)
      : progressCard(ctx, cfg, records, bounds, days, now);

  page.appendChild(h('div', { class: ['flow-dash-row', cfg.kind === 'clippings' ? 'is-halves' : 'is-split'].join(' ') },
    growthCard(ctx, cfg, countMap, bounds, spec, now),
    h('div', { class: 'flow-dash-slot' }, side)));

  if (cfg.statusTitle) page.appendChild(vizStack(ctx, cfg, records.filter(r => inBounds(r.created, bounds))));

  // 年度热力图（年份导航放在 state 里，GL-03）
  const currentYear = now.getFullYear();
  let minYear = currentYear;
  for (const r of records) {
    const d = toDate(r.created);
    if (d && d.getFullYear() < minYear) minYear = d.getFullYear();
  }
  const years = ctx.state.objectYears || (ctx.state.objectYears = {});
  const heatYear = Math.min(currentYear, Math.max(minYear, years[cfg.kind] || currentYear));
  years[cfg.kind] = heatYear;
  const setYear = y => {
    years[cfg.kind] = Math.min(currentYear, Math.max(minYear, y));
    if (ctx.rerender) ctx.rerender();
  };
  page.appendChild(yearHeatmap(records, {
    getDay: r => toDate(r.created),
    title: cfg.heatTitle,
    noun: cfg.noun,
    unit: cfg.unit,
    year: heatYear,
    minYear,
    currentYear,
    counts: countMap,
    now,
    onPrev: y => setYear(y !== undefined ? y : heatYear - 1),
    onNext: y => setYear(y !== undefined ? y : heatYear + 1),
    onToday: () => setYear(currentYear),
    onYearChange: y => setYear(y),
  }));

  root.appendChild(page);
}

module.exports = { render, TYPES };
