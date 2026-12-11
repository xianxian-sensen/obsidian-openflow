'use strict';
/*
 * 对象报表页（任务 / 项目 / 笔记 / 剪藏）：demo 的 flow-object-dash 结构。
 * 每页 = 头部时间范围 + 新增柱图 + 右侧卡片 + 状态分布 + 年度热力图。
 */
const { h, svg, surface, dateCN, shortMD, fmtNum, dayKey } = require('../../ui/dom');
const vm = require('../../ui/vm');
const { barsChart, bucketDays, yearHeatmap, pieChart, dualLine, DAY } = require('./charts');

const HELP = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const RANGES = [['周', 7], ['月', 30], ['季', 90], ['半年', 180], ['年', 365], ['全部', 0], ['自定义', 'custom']];

function rangeSwitch(ctx, state, key) {
  const value = state[key] || 30;
  return h('div', { class: 'flow-report-range-switch' },
    RANGES.map(([label, v]) => h('button', {
      class: ['flow-report-range-button', v === value ? 'is-active' : ''], type: 'button',
      'aria-pressed': v === value ? 'true' : 'false', text: label,
      onClick: () => { state[key] = v; if (ctx.rerender) ctx.rerender(); },
    })));
}

const TS_LABEL = { Task: '任务', Project: '项目', Note: '笔记', Info: '剪藏' };

function growthCard(ctx, cfg, records, days) {
  const total = days.reduce((a, b) => a + b.value, 0);
  const buckets = bucketDays(days, 5);
  const size = Math.max(1, Math.ceil(days.length / 5));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-grow flow-object-growth' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: cfg.growthTitle }),
    h('div', { class: 'flow-dash-card-subtitle', text: `每 ${size} 天 · 共 ${total} ${cfg.unit}` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': cfg.growthTitle + '说明', html: HELP })),
    barsChart(buckets, { unit: cfg.unit }));
}

function progressCard(ctx, cfg, records, days) {
  const doneRecords = records.filter(r => vm.isDone(r));
  const doneRecent = doneRecords.filter(r => {
    const d = vm.doneDate(r) || new Date(r.modified);
    return d && d >= new Date(new Date().getTime() - 30 * DAY);
  });
  const rate = records.length ? Math.round((doneRecords.length / records.length) * 100) : 0;
  const cell = (label, value) => h('div', { class: 'flow-card is-fill is-compact flow-object-progress-cell' },
    h('div', { class: 'flow-object-progress-cell-value', text: String(value) }),
    h('div', { class: 'flow-object-progress-cell-label', text: label }));
  const values = days.map(d => d.value);
  const doneValues = days.map(d => {
    const key = d.date;
    return doneRecords.filter(r => { const dd = vm.doneDate(r); return dd && dayKey(dd) === key; }).length;
  });
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-grow flow-object-progress' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '新建与完成' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '近 30 天' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '新建与完成说明', html: HELP })),
    h('div', { class: 'flow-object-progress-body' },
      h('div', { class: 'flow-dash-metric-value flow-object-progress-value' },
        h('span', { text: '完成' }), h('span', { text: fmtNum(doneRecords.length) }), h('span', { class: 'flow-dash-unit', text: cfg.unit })),
      h('div', { class: 'flow-object-progress-cells' },
        cell('近 30 天新增', days.reduce((a, b) => a + b.value, 0)),
        cell('近 30 天完成', doneRecent.length),
        cell('完成率', rate + '%')),
      h('div', { class: 'flow-object-progress-legend flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest', text: '实线=新建 · 虚线=完成' })),
      dualLine([{ values }, { values: doneValues }], [shortMD(new Date(days[0].date + 'T12:00:00')), '今天'])));
}

function wordsPieCard(ctx, notes) {
  const byType = new Map();
  for (const r of notes) {
    const key = r.noteType || '未标注';
    const cur = byType.get(key) || { label: key, value: 0, count: 0, unit: '篇' };
    cur.value += r.words || 0;
    cur.count += 1;
    byType.set(key, cur);
  }
  const totalWords = notes.reduce((a, r) => a + (r.words || 0), 0);
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-stretch flow-object-type-words' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '各类型字数' }),
    h('div', { class: 'flow-dash-card-subtitle flow-dash-readout' },
      h('span', { class: 'flow-dash-readout-rest', text: `这段时间新建 ${notes.length} 篇 · 共 ${fmtNum(totalWords)} 字` })),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '各类型字数说明', html: HELP })),
    pieChart([...byType.values()].sort((a, b) => b.value - a.value).slice(0, 8), { unit: '字' }));
}

function clippingLinksCard(ctx, infos) {
  const byStatus = [['已读', infos.filter(r => vm.isDone(r)).length], ['未读', infos.filter(r => !vm.isDone(r)).length]];
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-side-top flow-object-clipping-links' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '剪藏关联' }),
    h('div', { class: 'flow-dash-card-subtitle flow-dash-readout' },
      h('span', { class: 'flow-dash-readout-rest', text: `共 ${infos.length} 条剪藏` })),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '剪藏关联说明', html: HELP })),
    pieChart(byStatus.map(([label, count]) => ({ label, value: count, count })), { unit: '条' }));
}

function vizStack(ctx, records, title, unit) {
  const statuses = ['Done', 'Doing', 'Todo', 'Waiting', 'Cancel'];
  const counts = statuses.map(s => ({ s, n: records.filter(r => (r.status || 'Todo') === s).length })).filter(x => x.n > 0);
  const total = Math.max(1, ...counts.map(c => c.n));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-viz-stack-section' },
    h('div', { class: 'flow-core-report-section-head' },
      h('div', {}, h('div', { class: 'flow-core-report-section-title flow-title-3', text: title }))),
    h('div', { class: 'flow-viz-list' },
      counts.map(({ s, n }) => h('div', { class: 'flow-viz-lane is-clickable', role: 'button', tabindex: '0', title: `打开 ${s} 对应的 Base View` },
        h('div', { class: 'flow-viz-lane-name', text: s }),
        h('div', { class: 'flow-bar-track is-mid flow-viz-bar-track' },
          h('div', { class: 'flow-bar-fill is-fill flow-viz-bar-fill', style: { width: `${Math.round((n / total) * 100)}%` } })),
        h('div', { class: 'flow-viz-lane-count' },
          h('span', { class: 'flow-viz-lane-count-value', text: fmtNum(n) }),
          h('span', { class: 'flow-viz-lane-count-unit', text: unit }))))));
}

const CONFIG = {
  Task: { kind: 'tasks', unit: '个', growthTitle: '新增任务', vizTitle: '任务状态分布', heatTitle: '任务创建热力图', side: 'progress' },
  Project: { kind: 'projects', unit: '个', growthTitle: '新增项目', vizTitle: '项目状态分布', heatTitle: '项目创建热力图', side: 'progress' },
  Note: { kind: 'notes', unit: '篇', growthTitle: '新增笔记', vizTitle: '', heatTitle: '笔记创建热力图', side: 'words' },
  Info: { kind: 'clippings', unit: '条', growthTitle: '新增剪藏', vizTitle: '剪藏状态分布', heatTitle: '剪藏创建热力图', side: 'links' },
};

function render(root, ctx, opts = {}) {
  const type = opts.type || 'Task';
  const cfg = CONFIG[type] || CONFIG.Task;
  const state = ctx.state || (ctx.state = {});
  const rangeKey = 'objectRange';
  const range = state[rangeKey] || 30;
  const records = ctx.records.filter(r => r.type === type);
  const days = vm.createdByDay(records, range || 30).days;
  root.textContent = '';
  const leaf = surface(root, ctx, 'flow-core-report');
  const view = h('div', { class: 'view-content flow-core-report-root is-report-header-v2 obs-view-content' });
  leaf.appendChild(view);
  const page = h('div', { class: `flow-dash-page flow-object-dash flow-object-dash-${cfg.kind}` });
  page.appendChild(h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle', text: dateCN(ctx.now) }),
    h('div', { class: 'flow-dash-card-side' }, rangeSwitch(ctx, state, rangeKey))));
  const side = cfg.side === 'words' ? wordsPieCard(ctx, records)
    : cfg.side === 'links' ? clippingLinksCard(ctx, records)
      : progressCard(ctx, cfg, records, days);
  page.appendChild(h('div', { class: ['flow-dash-row', cfg.kind === 'clippings' ? 'is-halves' : 'is-split'].join(' ') },
    growthCard(ctx, cfg, records, days),
    h('div', { class: 'flow-dash-slot' }, side)));
  if (cfg.vizTitle) page.appendChild(vizStack(ctx, records, cfg.vizTitle, cfg.unit));
  page.appendChild(yearHeatmap(records, { getDay: r => new Date(r.created), title: cfg.heatTitle }));
  view.appendChild(page);
}

module.exports = { render, CONFIG };
