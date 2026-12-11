'use strict';
/*
 * 对象报表页（任务 / 项目 / 笔记 / 剪藏）：demo 的 flow-object-dash 结构。
 * 每页 = 头部时间范围 + 新增柱图 + 右侧卡片 + 状态分布 + 年度热力图。
 */
const { h, svg, dateCN, shortMD, fmtNum, dayKey } = require('../../ui/dom');
const vm = require('../../ui/vm');
const { barsChart, bucketDays, yearHeatmap, pieChart, dualLine, DAY } = require('./charts');

const HELP = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const RANGES = [['周', 7], ['月', 30], ['季', 90], ['半年', 180], ['年', 365], ['全部', 0], ['自定义', 'custom']];
const ICONS = {
  bars: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M7 16h8"></path><path d="M7 11h12"></path><path d="M7 6h3"></path></svg>',
  check: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
  pie: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"></path><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path></svg>',
  link: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>',
};

function rangeSwitch(ctx, state, key) {
  const value = state[key] || 30;
  return h('div', { class: 'flow-report-range-switch' },
    RANGES.map(([label, v]) => h('button', {
      class: ['flow-report-range-button', v === value ? 'is-active' : ''], type: 'button',
      'aria-pressed': v === value ? 'true' : 'false', text: label, 'data-range-kind': v === 'custom' ? 'custom' : '',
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
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': cfg.growthTitle + '说明', html: ICONS.bars })),
    barsChart(buckets, { unit: cfg.unit }));
}

function progressCard(ctx, cfg, records, days) {
  const doneRecords = records.filter(r => vm.isDone(r));
  const created30 = days.reduce((a, b) => a + b.value, 0);
  const done30 = doneRecords.filter(r => { const d = vm.doneDate(r); return d && d >= new Date(new Date().getTime() - 30 * DAY); }).length;
  const rate = created30 ? Math.round((done30 / created30) * 100) : (records.length ? Math.round((doneRecords.length / records.length) * 100) : 0);
  const dayLabels = days;
  const createdCum = []; let acc = 0;
  for (const d of dayLabels) { acc += d.value; createdCum.push(acc); }
  const doneCum = []; let acc2 = 0;
  for (const d of dayLabels) { acc2 += doneRecords.filter(r => { const dd = vm.doneDate(r); return dd && vm.dayKey(dd) === d.date; }).length; doneCum.push(acc2); }
  const cell = (label, value, unit) => h('div', { class: 'flow-card is-fill is-compact flow-object-progress-cell' },
    h('div', { class: 'flow-object-progress-cell-label', text: label }),
    h('div', { class: 'flow-object-progress-cell-value' }, h('span', { text: String(value) }), h('span', { class: 'flow-dash-unit', text: unit })));
  const W = 240, H = 78, pad = 3;
  const max = Math.max(1, ...createdCum, ...doneCum);
  const step = W / Math.max(1, dayLabels.length - 1);
  const toPts = arr => arr.map((v, i) => [step * i, H - pad - (H - pad * 2) * (v / max)]);
  const stepPath = pts => {
    let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i][0].toFixed(2)} ${pts[i - 1][1].toFixed(2)} L ${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
    }
    return d;
  };
  const createdPts = toPts(createdCum), donePts = toPts(doneCum);
  const area = `${stepPath(donePts)} L ${W} ${H - pad} L 0 ${H - pad} Z`;
  const chart = h('div', { class: 'flow-dash-curve is-hoverable is-grow' },
    h('div', { class: 'flow-dash-curve-plot' },
      h('i', { class: 'flow-dash-curve-guide', 'aria-hidden': 'true' }),
      svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><line class="flow-dash-curve-baseline" x1="0" x2="${W}" y1="${H - pad}" y2="${H - pad}"></line><path class="flow-dash-curve-line is-reference" d="${stepPath(createdPts)}"></path><path class="flow-dash-curve-area" d="${area}"></path><path class="flow-dash-curve-line" d="${stepPath(donePts)}"></path><circle class="flow-dash-curve-dot" cx="${donePts[donePts.length - 1][0].toFixed(2)}" cy="${donePts[donePts.length - 1][1].toFixed(2)}"></circle></svg>`)),
    h('div', { class: 'flow-dash-curve-ends' }, h('span', { text: shortMD(new Date(dayLabels[0].date + 'T12:00:00')) }), h('span', { text: '今天' })));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-grow flow-object-progress' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '新建与完成' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '新建与完成说明', html: ICONS.check })),
    h('div', { class: 'flow-object-progress-body' },
      h('div', { class: 'flow-dash-metric-value flow-object-progress-value' },
        h('span', { text: '完成 ' }), h('span', { text: fmtNum(doneRecords.length) }), h('span', { class: 'flow-dash-unit', text: ' ' + cfg.unit })),
      h('div', { class: 'flow-object-progress-cells' },
        cell('日均新建', (created30 / 30).toFixed(1), ' ' + cfg.unit),
        cell('日均完成', (done30 / 30).toFixed(1), ' ' + cfg.unit),
        cell('完成占新建', rate, '%')),
      h('div', { class: 'flow-object-progress-legend flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest' },
          h('span', { class: 'flow-object-progress-key' }, h('i', { class: 'is-reference' }), h('span', { text: '新建' }), h('b', { text: String(created30) })),
          h('span', { class: 'flow-object-progress-key' }, h('i', { class: 'is-main' }), h('span', { text: '完成' }), h('b', { text: String(done30) })))),
      chart));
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
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '各类型字数说明', html: ICONS.pie })),
    pieChart([...byType.values()].sort((a, b) => b.value - a.value).slice(0, 8), { unit: '字' }));
}

function clippingLinksCard(ctx, infos) {
  const DAY2 = 86400000;
  const ranges = [['周', 7], ['月', 30], ['季', 90], ['半年', 180], ['年', 365], ['全部', 0]];
  const kinds = [
    ['笔记', '关联笔记'],
    ['任务', '关联任务'],
    ['项目', '关联项目'],
    ['领域', '关联领域'],
    ['剪藏', '关联'],
  ];
  const maxPct = 100;
  const typeByPath = new Map();
  for (const r of ctx.records) typeByPath.set(r.path.replace(/\.md$/, ''), r.type);
  const linkedKinds = r => {
    const kindsSet = new Set();
    for (const t of vm.linkTargets(r)) {
      const type = typeByPath.get(String(t).replace(/\.md$/, ''));
      if (type) kindsSet.add(type);
    }
    for (const [kindLabel, field] of kinds) if (r.fm && r.fm[field] && (Array.isArray(r.fm[field]) ? r.fm[field].length : true)) kindsSet.add(kindLabel === '剪藏' ? 'Info' : ({ 笔记: 'Note', 任务: 'Task', 项目: 'Project', 领域: 'Area' })[kindLabel]);
    return kindsSet;
  };
  const kindToType = { 笔记: 'Note', 任务: 'Task', 项目: 'Project', 领域: 'Area', 剪藏: 'Info' };
  const level = pctValue => (pctValue <= 0 ? 0 : pctValue < 15 ? 1 : pctValue < 30 ? 2 : pctValue < 50 ? 3 : 4);
  const table = h('div', { class: 'flow-clipping-link-table' });
  table.appendChild(h('div', { class: 'flow-clipping-link-corner', 'aria-hidden': 'true' }));
  ranges.forEach(([label], i) => table.appendChild(h('div', { class: 'flow-clipping-link-head' + (i === 1 ? ' is-current' : ''), text: label })));
  const values = [];
  for (const [kindLabel, field] of kinds) {
    const row = h('div', { style: 'display: contents' });
    row.appendChild(h('div', { class: 'flow-clipping-link-kind', text: kindLabel }));
    for (const [rangeLabel, days] of ranges) {
      const pool = days ? infos.filter(r => new Date(r.created) >= new Date(ctx.now.getTime() - days * DAY2)) : infos;
      const linked = pool.filter(r => linkedKinds(r).has(kindToType[kindLabel])).length;
      const pctValue = pool.length ? Math.round((linked / pool.length) * 100) : 0;
      values.push(pctValue);
      row.appendChild(h('div', {
        class: `flow-heat-cell is-heat-${level(pctValue)} flow-clipping-link-cell`,
        role: 'img', title: `${kindLabel} · ${rangeLabel} · ${linked} 条 · 占 ${pctValue}%`,
        'aria-label': `关联${kindLabel} · ${rangeLabel} · ${linked} 条 · 占 ${pctValue}%`, text: `${pctValue}%`,
      }));
    }
    table.appendChild(row);
  }
  const total = infos.length;
  const linkedTotal = infos.filter(r => linkedKinds(r).size > 0).length;
  const legend = h('div', { class: 'flow-clipping-link-legend' },
    h('span', { text: '0%' }),
    [1, 2, 3, 4].map(n => h('i', { class: `flow-heat-cell is-heat-${n}`, 'aria-hidden': 'true' })),
    h('span', { text: `${Math.max(0, ...values)}%` }));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-side-top flow-object-clipping-links' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '剪藏关联' }),
    h('div', { class: 'flow-dash-card-side' },
      legend,
      h('span', { class: 'flow-dash-icon is-help', 'aria-label': '剪藏关联说明', 'aria-description': '剪藏资料被后续笔记、任务或项目引用的情况，让信息收藏不止于囤积。', html: HELP })),
    h('div', { class: 'flow-dash-card-subtitle flow-dash-readout' },
      h('span', { class: 'flow-dash-readout-rest', text: `近一月剪藏 ${infos.filter(r => new Date(r.created) >= new Date(ctx.now.getTime() - 30 * DAY2)).length} 条，其中 ${linkedTotal} 条已建立关联（${total ? Math.round((linkedTotal / total) * 100) : 0}%）` })),
    h('div', { class: 'flow-clipping-link-body' }, table));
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
  const page = h('div', { class: `flow-dash-page flow-object-dash flow-object-dash-${cfg.kind}` });
  page.appendChild(h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle' }),
    h('div', { class: 'flow-dash-card-side' }, rangeSwitch(ctx, state, rangeKey))));
  const side = cfg.side === 'words' ? wordsPieCard(ctx, records)
    : cfg.side === 'links' ? clippingLinksCard(ctx, records)
      : progressCard(ctx, cfg, records, days);
  page.appendChild(h('div', { class: ['flow-dash-row', cfg.kind === 'clippings' ? 'is-halves' : 'is-split'].join(' ') },
    growthCard(ctx, cfg, records, days),
    h('div', { class: 'flow-dash-slot' }, side)));
  if (cfg.vizTitle) page.appendChild(vizStack(ctx, records, cfg.vizTitle, cfg.unit));
  const tabKey = cfg.kind;
  const yearState = state.objectYears || (state.objectYears = {});
  const yearOffset = yearState[tabKey] || 0;
  const heatYear = new Date().getFullYear() + yearOffset;
  page.appendChild(yearHeatmap(records, {
    getDay: r => new Date(r.created),
    title: cfg.heatTitle,
    year: heatYear,
    onPrev: () => { yearState[tabKey] = yearOffset - 1; if (ctx.rerender) ctx.rerender(); },
    onNext: () => { yearState[tabKey] = Math.min(0, yearOffset + 1); if (ctx.rerender) ctx.rerender(); },
    onToday: () => { yearState[tabKey] = 0; if (ctx.rerender) ctx.rerender(); },
  }));
  root.appendChild(page);
}

module.exports = { render, CONFIG };
