'use strict';
/* 报表 · 领域（demo：flow-area-dash） */
const { h, dateCN, fmtNum } = require('../../ui/dom');
const vm = require('../../ui/vm');
const { pieChart } = require('./charts');

const ICONS = {
  trophy: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>',
  hourglass: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M5 22h14"></path><path d="M5 2h14"></path><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"></path><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path></svg>',
  layers: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"></path><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"></path><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"></path></svg>',
  link: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>',
};
const HELP = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const DAY = 86400000;

function laneStats(ctx) {
  const areas = ctx.records.filter(vm.isArea);
  const since = new Date(ctx.now.getTime() - 30 * DAY);
  return areas.map(a => {
    const base = a.path.replace(/\.md$/, '');
    const linked = ctx.records.filter(r => r.type !== 'Area' && vm.linkTargets(r).includes(base));
    const byType = { Note: 0, Task: 0, Project: 0, Info: 0 };
    for (const r of linked) if (byType[r.type] !== undefined) byType[r.type] += 1;
    const recent = linked.filter(r => new Date(r.created) >= since).length;
    const lastTouch = Math.max(a.modified || 0, ...linked.map(r => r.modified || 0));
    const dormantDays = Math.floor((ctx.now.getTime() - lastTouch) / DAY);
    return { area: a, name: a.name, linked: linked.length, recent, byType, dormantDays, active: dormantDays <= 30 };
  });
}

function metricCard(label, desc, value, foot, ratioTail, tickRate, icon) {
  return h('div', { class: 'flow-card is-section is-compact flow-dash-metric' },
    h('div', { class: 'flow-dash-metric-head' },
      h('div', { class: 'flow-dash-metric-label', text: label }),
      h('span', { class: 'flow-dash-icon is-help', 'aria-label': label + '说明', 'aria-description': desc, html: icon || HELP })),
    h('div', { class: 'flow-dash-metric-line' }, h('div', { class: 'flow-dash-metric-value is-text is-wrap-2', text: value })),
    h('div', { class: 'flow-dash-metric-foot' }, h('span', { text: foot })),
    h('div', { class: 'flow-dash-ratio' },
      h('div', { class: 'flow-tick-bar', 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(tickRate / 100) } },
        h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(tickRate / 100) } })),
      h('div', { class: 'flow-dash-ratio-tail' }, h('span', { text: ratioTail[0] }), h('span', { text: ratioTail[1] }))));
}

function render(root, ctx) {
  root.textContent = '';
  const page = h('div', { class: 'flow-dash-page flow-area-dash' });
  const stats = laneStats(ctx);
  const totalLinked = stats.reduce((a, s) => a + s.linked, 0);
  const active = stats.filter(s => s.active);
  const dormant = stats.filter(s => !s.active);
  const empty = stats.filter(s => s.linked === 0).length;
  page.appendChild(h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle', text: `${stats.length} 个领域 · 共 ${fmtNum(totalLinked)} 条关联 · 已归档 0 个` }),
    h('div', { class: 'flow-dash-card-side' })));
  const top = [...stats].sort((a, b) => b.recent - a.recent)[0];
  const sleep = [...stats].sort((a, b) => b.dormantDays - a.dormantDays)[0];
  page.appendChild(h('div', { class: 'flow-dash-metrics is-4 flow-area-metrics' },
    top ? metricCard('关联最多', '近 30 天新增关联最多的领域', top.name, `占近 30 天新增的 ${(() => { const recentAll = stats.reduce((a, x) => a + x.recent, 0); return recentAll ? Math.round((top.recent / recentAll) * 100) : 0; })()}%`, ['本领域 ' + top.recent, '其他 ' + (stats.reduce((a, x) => a + x.recent, 0) - top.recent)], totalLinked ? (top.recent / Math.max(1, ...stats.map(s => s.recent))) * 100 : 0, ICONS.trophy) : null,
    h('div', { class: 'flow-card is-section is-compact flow-dash-metric is-sleep' },
      h('div', { class: 'flow-dash-metric-head' }, h('div', { class: 'flow-dash-metric-label', text: '最久闲置' }), h('span', { class: 'flow-dash-icon is-help', 'aria-label': '最久闲置说明', html: ICONS.hourglass })),
      h('div', { class: 'flow-dash-metric-line' }, h('div', { class: 'flow-dash-metric-value is-text', text: sleep ? sleep.name : '—' })),
      h('div', { class: 'flow-dash-metric-foot flow-dash-readout' }, h('span', { class: 'flow-dash-readout-rest', text: sleep ? `已闲置 ${sleep.dormantDays} 天` : '暂无' }))),
    metricCard('活跃领域', '近 30 天有新增关联或更新的领域', `${active.length} 个`, `活跃占比 ${stats.length ? Math.round((active.length / stats.length) * 100) : 0}%`, ['活跃 ' + active.length, '未活跃 ' + dormant.length], stats.length ? (active.length / stats.length) * 100 : 0, ICONS.layers),
    metricCard('近期关联', '近 30 天新增关联的总条数', `${stats.reduce((a, x) => a + x.recent, 0)} 条`, '近 30 天每天新增', ['近 30 天', `${stats.reduce((a, x) => a + x.recent, 0)} 条`], 1, ICONS.link)));
  // 关联构成
  const stack = h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-area-card flow-area-stack-card' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '关联构成' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '每个领域的笔记 / 任务 / 项目 / 剪藏占比' }),
    h('div', { class: 'flow-dash-card-side' },
      h('div', { class: 'flow-area-chart-legend', 'aria-hidden': 'true' },
        [['笔记', 4], ['任务', 3], ['项目', 2], ['剪藏', 1]].map(([label, heat]) => h('span', { class: 'flow-area-chart-legend-item' }, h('i', { class: `is-heat-${heat}` }), h('span', { text: label })))),
      h('span', { class: 'flow-dash-icon is-help', 'aria-label': '关联构成说明', html: HELP })),
    h('div', { class: 'flow-area-stack-list' }, stats.map(stackRow)));
  function stackRow(s) {
    const segs = [['Note', 4, '笔记'], ['Task', 3, '任务'], ['Project', 2, '项目'], ['Info', 1, '剪藏']]
      .filter(([t]) => s.byType[t] > 0)
      .map(([t, heat, label]) => h('div', {
        class: `flow-bar-seg is-heat-${heat}`,
        title: `${s.name} · ${label} ${s.byType[t]}`,
        style: { '--flow-bar-seg-flex': String(s.byType[t]) },
      }, h('span', { class: 'flow-bar-seg-label' + (String(s.byType[t]).length === 2 ? ' is-len-2' : ' is-len-1'), text: String(s.byType[t]) })));
    return h('div', { class: 'flow-area-stack-row is-clickable', role: 'button', tabindex: '0', title: s.name, 'aria-label': `打开领域 ${s.name}`, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(s.area.path) },
      h('div', { class: 'flow-area-stack-name', text: s.name }),
      h('div', { class: 'flow-bar-stack is-thick flow-area-stack-bar', role: 'img', 'aria-label': `${s.name}：共 ${s.linked} 条`, style: { '--flow-bar-stack-w': '100%' } }, segs),
      h('div', { class: 'flow-area-stack-total', text: String(s.linked) }));
  }
  page.appendChild(stack);
  // 领域四象限（散点示意）
  page.appendChild(h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-area-card flow-area-quadrant-card' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '领域四象限' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '横轴：沉淀（笔记/剪藏），纵轴：执行（任务/项目）' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '领域四象限说明', html: HELP })),
    h('div', { class: 'flow-area-quadrant-body', style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px' },
      [['沉淀多 / 执行多', (stats) => stats.filter(s => s.byType.Note + s.byType.Info >= 10 && s.byType.Task + s.byType.Project >= 10)],
        ['沉淀多 / 执行少', s => s.filter(x => x.byType.Note + x.byType.Info >= 10 && x.byType.Task + x.byType.Project < 10)],
        ['沉淀少 / 执行多', s => s.filter(x => x.byType.Note + x.byType.Info < 10 && x.byType.Task + x.byType.Project >= 10)],
        ['其他', s => s.filter(x => x.byType.Note + x.byType.Info < 10 && x.byType.Task + x.byType.Project < 10)]].map(([label, fn]) => {
        const list = fn(stats);
        return h('div', { class: 'flow-card is-fill is-compact' },
          h('div', { class: 'flow-dash-muted', text: label }),
          h('div', { class: 'flow-dash-metric-value is-text', style: 'font-size:var(--flow-font-title)', text: list.map(x => x.name).join('、') || '—' }));
      }))));
  root.appendChild(page);
}

module.exports = { render };
