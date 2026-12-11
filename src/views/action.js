'use strict';
/*
 * 「FLO.W 行动」视图（今日行动 / 未来规划 / 未读剪藏）
 * 结构与类名照抄 demo（design/dom/desktop-action.html）。
 */
const { h, svg, surface, fmtNum, shortDateCN, mmdd, pad2, weekdayCN } = require('../ui/dom');
const vm = require('../ui/vm');

const TABS = [
  ['list', '今日行动', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="5" width="6" height="6" rx="1"></rect><path d="m3 17 2 2 4-4"></path><path d="M13 6h8"></path><path d="M13 12h8"></path><path d="M13 18h8"></path></svg>'],
  ['calendar', '未来规划', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"></path></svg>'],
  ['reading', '未读剪藏', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>'],
];
const ACTION_ICONS = {
  theme: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".5"></circle><circle cx="17.5" cy="10.5" r=".5"></circle><circle cx="8.5" cy="7.5" r=".5"></circle><circle cx="6.5" cy="12.5" r=".5"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>',
  refresh: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7"></path><path d="M21 4v6h-6"></path></svg>',
  close: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"></path></svg>',
  help: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>',
  check: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"></path></svg>',
};
const STATUS_LABEL = { Doing: 'Doing', Todo: 'Todo', Waiting: 'Waiting', Done: 'Done', Cancel: 'Cancel', Paused: 'Paused' };

function statusTag(r) {
  const cls = ['flow-object-picker-row-right', 'is-tag', 'flow-action-tag'];
  if (r.status === 'Doing') cls.push('is-doing');
  if (r.status === 'Done') cls.push('is-done');
  return h('span', { class: cls.join(' '), text: STATUS_LABEL[r.status] || 'Todo' });
}
function dueInfo(r) {
  const due = vm.dueDate(r);
  if (!due) return null;
  const diff = vm.daysBetween(new Date(), due);
  if (diff < 0) return { text: `逾期 ${-diff} 天`, late: true, title: `计划结束 ${due.getFullYear()}/${due.getMonth() + 1}/${due.getDate()}（已逾期 ${-diff} 天）` };
  if (diff === 0) return { text: '今天截止', late: false, title: '今天截止' };
  return { text: `剩 ${diff} 天`, late: false, title: `计划结束 ${due.getFullYear()}/${due.getMonth() + 1}/${due.getDate()}` };
}
function dueEl(r) {
  const info = dueInfo(r);
  if (!info) return h('span', { class: 'flow-action-plan' }, '');
  const short = info.text === '今天截止' ? '今' : info.late ? info.text.replace('逾期 ', '') : info.text.replace('剩 ', '');
  const quiet = !info.late && info.text !== '今天截止';
  return h('span', { class: ['flow-action-due', quiet ? 'is-quiet' : ''], title: info.title },
    h('span', { class: 'flow-action-due-full', text: info.text }),
    h('span', { class: 'flow-action-due-short', text: short }),
    h('span', { class: 'flow-action-due-days', text: short }));
}
const planText = d => d ? `${d.getMonth() + 1} 月 ${d.getDate()} 日` : '';

function miniButtons(ctx, r, isProject) {
  const complete = h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini', type: 'button', title: '状态改为 Done，完成时间记为今天，并从今日行动移除', onClick: () => ctx.actions && ctx.actions.complete && ctx.actions.complete(r.path) },
    h('span', { class: 'flow-action-mini-full', text: '完成' }),
    h('span', { class: 'flow-action-mini-short', html: ACTION_ICONS.check }));
  const today = h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini flow-action-mini-secondary', type: 'button', title: '把计划结束设成今天', onClick: () => {
    const today0 = new Date();
    const start = vm.planStart(r) || today0;
    if (ctx.actions && ctx.actions.schedule) ctx.actions.schedule(r.path, vm.dayKey(start), vm.dayKey(today0));
  } }, h('span', { class: 'flow-action-mini-full', text: '今天' }), h('span', { class: 'flow-action-mini-short', text: '今' }));
  return h('div', { class: 'flow-action-trow-acts' }, complete, today);
}

function row(ctx, r, { isProject } = {}) {
  const start = vm.planStart(r), end = vm.planEnd(r);
  return h('div', { class: 'flow-action-trow' },
    miniButtons(ctx, r, isProject),
    h('button', { class: 'flow-action-row-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) }),
    h('div', { class: 'flow-action-trow-meta' }, statusTag(r), dueEl(r)),
    h('span', { class: 'flow-action-plan', text: planText(start) }),
    h('span', { class: 'flow-action-plan', text: planText(end) }));
}

function tier(ctx, label, count, { planHeadings = true, collapsed = false } = {}) {
  const labelEl = h('div', { class: 'flow-action-tier-label' },
    h('button', { class: 'flow-action-tier-tag', type: 'button', 'aria-expanded': collapsed ? 'false' : 'true', text: label }),
    h('span', { class: 'flow-action-tier-count', text: String(count) }),
    h('span', { class: 'flow-action-tier-line' }));
  if (planHeadings) {
    labelEl.appendChild(h('span', { class: 'flow-action-plan flow-title-4', text: '计划开始' }));
    labelEl.appendChild(h('span', { class: 'flow-action-plan flow-title-4', text: '计划结束' }));
  }
  return h('div', { class: 'flow-action-tier' + (planHeadings ? ' has-plan-headings' : '') }, labelEl);
}

function checklist(ctx, records, { isProject, limit = 5 } = {}) {
  const today = new Date();
  const overdue = records.filter(r => vm.isOverdue(r, today)).sort((a, b) => vm.overdueDays(b, today) - vm.overdueDays(a, today));
  const future = records.filter(r => {
    if (vm.isOverdue(r, today)) return false;
    const due = vm.dueDate(r);
    return due && vm.daysBetween(today, due) <= 7;
  }).sort((a, b) => (vm.dueDate(a) || 0) - (vm.dueDate(b) || 0));
  const rest = records.filter(r => !overdue.includes(r) && !future.includes(r));
  const wrap = h('div', { class: 'flow-action-checklist' });
  if (overdue.length) {
    wrap.appendChild(tier(ctx, '已逾期' + (isProject ? '项目' : '任务'), overdue.length));
    overdue.slice(0, 6).forEach(r => wrap.appendChild(row(ctx, r, { isProject })));
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${Math.min(6, overdue.length)} / ${overdue.length}` })));
  }
  if (future.length) {
    wrap.appendChild(tier(ctx, isProject ? '有计划结束' : '有计划结束', future.length, { planHeadings: false }));
    future.slice(0, limit).forEach(r => wrap.appendChild(row(ctx, r, { isProject })));
    const more = future.length - limit;
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${Math.min(limit, future.length)} / ${future.length}` }),
      more > 0 ? h('button', { class: 'flow-core-button-neutral flow-action-checklist-more', type: 'button', text: `显示剩余 ${more} 项` }) : null));
  }
  if (rest.length) {
    wrap.appendChild(tier(ctx, '未排期', rest.length, { planHeadings: false }));
    rest.slice(0, 6).forEach(r => wrap.appendChild(row(ctx, r, { isProject })));
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${Math.min(6, rest.length)} / ${rest.length}` })));
  }
  if (!overdue.length && !future.length && !rest.length) {
    wrap.appendChild(h('div', { class: 'flow-action-empty', text: isProject ? '没有待办项目，清空了。' : '没有待办任务，清空了。' }));
  }
  return wrap;
}

function missedReminders(ctx) {
  const reminders = ctx.app.reminders || {};
  const rows = [];
  for (const [path, cfg] of Object.entries(reminders)) {
    const r = ctx.records.find(x => x.path === path);
    if (!r || vm.isDone(r)) continue;
    const basis = cfg.basis || '计划结束';
    const value = r.fm && r.fm[basis];
    if (!value) continue;
    const at = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(at.getTime()) || at > new Date()) continue;
    rows.push({ r, at, cfg });
  }
  if (!rows.length) return null;
  const list = h('div', { class: 'flow-action-rem-list' });
  for (const { r, at } of rows.slice(0, 4)) {
    const diff = vm.daysBetween(at, new Date());
    const label = diff === 0 ? `今天 ${pad2(at.getHours())}:${pad2(at.getMinutes())}` : diff === 1 ? `昨天 ${pad2(at.getHours())}:${pad2(at.getMinutes())}` : `${at.getMonth() + 1}/${at.getDate()} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
    list.appendChild(h('div', { class: 'flow-action-rem-row is-missed is-bare' },
      h('button', { class: 'flow-action-row-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) }),
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini flow-action-rem-clear', type: 'button', text: '清除', onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('已清除提醒：' + r.name) }),
      h('span', { class: 'flow-action-rem-time is-missed', text: label })));
  }
  return h('div', { class: 'flow-action-missed' },
    h('div', { class: 'flow-action-missed-head' },
      h('span', { class: 'flow-action-missed-tag', text: '错过的提醒' }),
      h('span', { class: 'flow-action-tier-count', text: String(rows.length) }),
      h('span', { class: 'flow-action-tier-line' })),
    list);
}

function todayPane(ctx) {
  const state = ctx.state || (ctx.state = {});
  const isProject = state.actionList === 'project';
  const records = ctx.records.filter(r => (isProject ? vm.isProject(r) : vm.isTask(r)) && !vm.isDone(r));
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const today = vm.dayKey(new Date());
  const doneHabits = habits.filter(x => (ctx.app.checks || {})[x.id + '|' + today] && (ctx.app.checks || {})[x.id + '|' + today].checked).length;
  const seg = h('div', { class: 'flow-action-seg flow-panel-tabs' },
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', isProject ? '' : 'is-active'], type: 'button', text: '任务清单', onClick: () => { state.actionList = 'task'; if (ctx.rerender) ctx.rerender(); } }),
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', isProject ? 'is-active' : ''], type: 'button', text: '项目清单', onClick: () => { state.actionList = 'project'; if (ctx.rerender) ctx.rerender(); } }));
  const toolbar = h('div', { class: 'flow-action-toolbar' },
    h('div', { class: 'flow-action-toolbar-start' }, seg,
      h('span', { class: 'flow-action-beta', text: '（Beta）' }),
      h('button', { class: 'flow-core-help-button flow-action-list-help', type: 'button', 'aria-label': '清单说明', title: '按计划时间自动分组：逾期、有计划结束、未排期', html: ACTION_ICONS.help })),
    h('div', { class: 'flow-action-toolbar-end' },
      h('button', { class: 'flow-core-text-button flow-core-text-button-link flow-action-checkin-summary', type: 'button', text: `今日打卡 ${doneHabits} / ${habits.length}`, onClick: () => ctx.actions && ctx.actions.openView && ctx.actions.openView('panel', 'checkin') })));
  const body = h('div', { class: 'flow-action-pane-body' });
  const missed = missedReminders(ctx);
  if (missed) body.appendChild(missed);
  body.appendChild(checklist(ctx, records, { isProject }));
  return h('section', { class: 'flow-report-actions-section flow-action-pane' }, toolbar, body);
}

function calendarPane(ctx) {
  const tasks = ctx.records.filter(r => (vm.isTask(r) || vm.isProject(r)) && !vm.isDone(r) && vm.planEnd(r));
  const groups = new Map();
  for (const r of tasks) {
    const d = vm.planEnd(r);
    const key = vm.dayKey(d);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const body = h('div', { class: 'flow-action-pane-body' });
  const wrap = h('div', { class: 'flow-action-checklist' });
  for (const [key, items] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 40)) {
    const d = new Date(key + 'T12:00:00');
    const diff = vm.daysBetween(new Date(), d);
    const label = diff === 0 ? '今天' : diff === 1 ? '明天' : diff > 1 ? `${diff} 天后` : `逾期 ${-diff} 天`;
    wrap.appendChild(tier(ctx, `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${label}`, items.length, { planHeadings: false }));
    items.forEach(r => wrap.appendChild(row(ctx, r, { isProject: vm.isProject(r) })));
  }
  if (!groups.size) wrap.appendChild(h('div', { class: 'flow-action-empty', text: '还没有排期的事项。' }));
  body.appendChild(wrap);
  return h('section', { class: 'flow-report-actions-section flow-action-pane' }, body);
}

function readingPane(ctx) {
  const infos = ctx.records.filter(r => vm.isInfo(r) && !vm.isDone(r));
  const body = h('div', { class: 'flow-action-pane-body' });
  const wrap = h('div', { class: 'flow-action-checklist' });
  wrap.appendChild(tier(ctx, '未读剪藏', infos.length, { planHeadings: false }));
  for (const r of infos.slice(0, 30)) {
    wrap.appendChild(h('div', { class: 'flow-action-trow' },
      h('div', { class: 'flow-action-trow-acts' },
        h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini', type: 'button', title: '标记为已读', onClick: () => ctx.actions && ctx.actions.complete && ctx.actions.complete(r.path) },
          h('span', { class: 'flow-action-mini-full', text: '读完' }),
          h('span', { class: 'flow-action-mini-short', html: ACTION_ICONS.check }))),
      h('button', { class: 'flow-action-row-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) }),
      h('div', { class: 'flow-action-trow-meta' }, h('span', { class: 'flow-object-picker-row-right is-tag flow-action-tag', text: '未读' })),
      h('span', { class: 'flow-action-plan', text: '' }),
      h('span', { class: 'flow-action-plan', text: '' })));
  }
  if (!infos.length) wrap.appendChild(h('div', { class: 'flow-action-empty', text: '剪藏都读完了。' }));
  body.appendChild(wrap);
  return h('section', { class: 'flow-report-actions-section flow-action-pane' }, body);
}

function render(root, ctx, opts = {}) {
  const state = ctx.state || (ctx.state = {});
  const raw = state.actionTab || opts.tab || ctx.tab || 'list';
  const tab = TABS.some(t => t[0] === raw) ? raw : 'list';
  root.textContent = '';
  const leaf = surface(root, ctx, 'flow-core-action');
  const cls = ['view-content', 'flow-core-report-root', 'is-report-header-v2', 'is-action-page', 'obs-view-content'];
  if (ctx.mobile) cls.push('is-mobile');
  const view = h('div', { class: cls.join(' ') });
  leaf.appendChild(view);
  const tabs = h('div', { class: 'flow-core-report-tabs', role: 'tablist', 'aria-label': 'FLO.W 行动模块' },
    TABS.map(([id, label, icon]) => h('button', {
      class: ['flow-core-report-tab', id === tab ? 'is-active' : ''], type: 'button', role: 'tab',
      'aria-selected': id === tab ? 'true' : 'false', 'data-flow-action-tab': id,
      onClick: () => { state.actionTab = id; if (ctx.rerender) ctx.rerender(); },
    }, h('span', { class: 'flow-core-report-tab-icon', html: icon }), h('span', { class: 'flow-core-report-tab-label', text: label }))));
  const actions = h('div', { class: 'flow-core-report-actions' },
    h('button', { class: 'clickable-icon flow-core-icon-button flow-core-report-action', type: 'button', 'aria-label': '主题色', title: '主题色', html: ACTION_ICONS.theme, onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('主题色') }),
    h('button', { class: 'clickable-icon flow-core-icon-button flow-core-report-action', type: 'button', 'aria-label': '刷新', title: '刷新', html: ACTION_ICONS.refresh, onClick: () => ctx.rerender && ctx.rerender() }),
    h('button', { class: 'clickable-icon flow-core-icon-button flow-core-report-action', type: 'button', 'aria-label': '关闭', title: '关闭', html: ACTION_ICONS.close, onClick: () => ctx.actions && ctx.actions.close && ctx.actions.close() }));
  view.appendChild(h('div', { class: 'flow-core-report-header' }, tabs, actions));
  const body = h('div', { class: 'flow-core-report-body' });
  const panel = h('div', { class: 'flow-report-tab-panel flow-report-tab-panel-actions flow-action-page-panel-list' });
  const cards = h('div', { class: 'flow-report-actions-cards' });
  if (tab === 'list') cards.appendChild(todayPane(ctx));
  else if (tab === 'calendar') cards.appendChild(calendarPane(ctx));
  else cards.appendChild(readingPane(ctx));
  panel.appendChild(cards);
  body.appendChild(panel);
  view.appendChild(body);
}

module.exports = { render, TABS };
