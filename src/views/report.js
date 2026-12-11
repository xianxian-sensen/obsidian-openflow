'use strict';
/*
 * src/views/report.js — "FLO.W 报表" view root (7 tabs).
 *
 * The markup mirrors the demo DOM exactly (see design/dom/desktop-report.html):
 *   .flow-core-report-root
 *     .flow-core-report-header > .flow-core-report-tabs + .flow-core-report-actions
 *     .flow-core-report-body.flow-report-tab-panel-<id>
 */
const { h, surface, svg } = require('../ui/dom');

const TAB_ICONS = {
  overview: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect width="7" height="9" x="3" y="3" rx="1"></rect><rect width="7" height="5" x="14" y="3" rx="1"></rect><rect width="7" height="9" x="14" y="12" rx="1"></rect><rect width="7" height="5" x="3" y="16" rx="1"></rect></svg>',
  tasks: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="8" y="2" width="8" height="4" rx="1"></rect><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"></path><path d="m8.5 13 2.5 2.5L16 10"></path></svg>',
  projects: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M6 17h12l3-8H9.5L8 12H3V6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v1"></path><path d="M3 12v5a2 2 0 0 0 2 2h13"></path></svg>',
  notes: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"></path><path d="M8 11h8"></path><path d="M8 7h6"></path></svg>',
  clippings: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>',
  areas: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="5" cy="6" r="3"></circle><path d="M5 9v6"></path><circle cx="5" cy="18" r="3"></circle><path d="M12 3v18"></path><circle cx="19" cy="6" r="3"></circle><path d="M16 15.7A9 9 0 0 0 19 9"></path></svg>',
  time: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 6v6l4 2"></path><circle cx="12" cy="12" r="10"></circle></svg>',
};
const TABS = [
  ['overview', '总览'],
  ['tasks', '任务'],
  ['projects', '项目'],
  ['notes', '笔记'],
  ['clippings', '剪藏'],
  ['areas', '领域'],
  ['time', '时间'],
];
const ACTION_ICONS = {
  theme: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".5"></circle><circle cx="17.5" cy="10.5" r=".5"></circle><circle cx="8.5" cy="7.5" r=".5"></circle><circle cx="6.5" cy="12.5" r=".5"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>',
  refresh: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7"></path><path d="M21 4v6h-6"></path></svg>',
  close: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"></path></svg>',
};

const PANELS = {
  overview: () => require('./report/overview'),
  tasks: () => require('./report/tasks'),
  projects: () => require('./report/projects'),
  notes: () => require('./report/notes'),
  clippings: () => require('./report/clippings'),
  areas: () => require('./report/areas'),
  time: () => require('./report/time'),
};

function render(root, ctx, opts = {}) {
  const state = ctx.state || (ctx.state = {});
  const tab = state.reportTab || opts.tab || ctx.tab || 'overview';
  state.reportTab = tab;
  root.textContent = '';
  const leaf = surface(root, ctx, 'flow-core-report');
  const viewClasses = ['view-content', 'flow-core-report-root', 'is-report-header-v2', 'obs-view-content'];
  if (ctx.mobile) viewClasses.push('is-mobile');
  const view = h('div', { class: viewClasses.join(' '), 'data-flow-view-type': tab });
  leaf.appendChild(view);

  const tabs = h('div', { class: 'flow-core-report-tabs', role: 'tablist', 'aria-label': '报表页签' },
    TABS.map(([id, label]) => {
      const btn = h('button', {
        class: ['flow-core-report-tab', id === tab ? 'is-active' : ''],
        type: 'button', role: 'tab', 'data-tab-id': id, 'aria-selected': id === tab ? 'true' : 'false',
        onClick: () => { state.reportTab = id; render(root, ctx, { ...opts, tab: id }); },
      }, h('span', { class: 'flow-core-report-tab-icon', 'aria-hidden': 'true', html: TAB_ICONS[id] }), h('span', { class: 'flow-core-report-tab-label', text: label }));
      return btn;
    }));
  const actions = h('div', { class: 'flow-core-report-actions' },
    h('button', { class: 'clickable-icon flow-core-icon-button flow-core-report-action', 'data-tooltip-position': 'bottom', type: 'button', title: '切换主题色', 'aria-label': '切换主题色', html: ACTION_ICONS.theme, onClick: () => { if (ctx.actions && ctx.actions.pickTheme) ctx.actions.pickTheme(); } }),
    h('button', { class: 'clickable-icon flow-core-icon-button flow-core-report-action', 'data-tooltip-position': 'bottom', type: 'button', title: '刷新报表', 'aria-label': '刷新报表', html: ACTION_ICONS.refresh, onClick: () => { if (ctx.actions && ctx.actions.refresh) ctx.actions.refresh(); render(root, ctx, { ...opts, tab }); } }),
    h('button', { class: 'clickable-icon flow-core-icon-button flow-core-report-action', 'data-tooltip-position': 'bottom', type: 'button', title: '关闭报表', 'aria-label': '关闭报表', html: ACTION_ICONS.close, onClick: () => { if (ctx.actions && ctx.actions.close) ctx.actions.close(); } }),
  );
  view.appendChild(h('div', { class: 'flow-core-report-header' }, tabs, actions));
  const body = h('div', { class: `flow-core-report-body flow-report-tab-panel flow-report-tab-panel-${tab}`, role: 'tabpanel' });
  view.appendChild(body);
  const panel = PANELS[tab] ? PANELS[tab]() : null;
  if (panel && panel.render) return Promise.resolve(panel.render(body, ctx));
  body.appendChild(h('div', { class: 'flow-empty', text: '这个页签还在复刻中' }));
  return Promise.resolve();
}

module.exports = { render, TABS, TAB_ICONS };
