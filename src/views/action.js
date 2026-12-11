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
  chevLeft: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></svg>',
  chevRight: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"></path></svg>',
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

const TIER_DESC = {
  '已逾期任务': '原定计划时间已过的事项，会优先汇总到这里提醒尽早收口\n贴近当下的逾期项靠前展示，方便第一时间补完并清零积压',
  '已逾期项目': '原定计划时间已过的事项，会优先汇总到这里提醒尽早收口\n贴近当下的逾期项靠前展示，方便第一时间补完并清零积压',
  '有计划结束': '已经排好计划结束时间、临近截止的事项\n按截止时间从近到远排列',
  '未排期': '还没有排计划时间的事项\n可以先挑几件在今天顺手推进',
};

function tier(ctx, label, count, { planHeadings = true } = {}) {
  const state = ctx.state || (ctx.state = {});
  const collapsedMap = state.actionTierCollapsed || (state.actionTierCollapsed = {});
  const open = collapsedMap[label] !== true;
  const desc = TIER_DESC[label] || '';
  const labelEl = h('div', { class: 'flow-action-tier-label' },
    h('button', {
      class: 'flow-action-tier-tag', type: 'button', 'aria-expanded': open ? 'true' : 'false', text: label,
      'aria-label': desc || label, title: desc || label,
      onClick: () => { collapsedMap[label] = open; if (ctx.rerender) ctx.rerender(); },
    }),
    h('span', { class: 'flow-action-tier-count', text: String(count) }),
    h('span', { class: 'flow-action-tier-line' }));
  if (planHeadings) {
    labelEl.appendChild(h('span', { class: 'flow-action-plan flow-title-4', text: '计划开始' }));
    labelEl.appendChild(h('span', { class: 'flow-action-plan flow-title-4', text: '计划结束' }));
  }
  return h('div', { class: 'flow-action-tier' + (planHeadings ? ' has-plan-headings' : '') }, labelEl);
}

const isTierCollapsed = (ctx, label) => {
  const state = ctx.state || (ctx.state = {});
  const map = state.actionTierCollapsed || {};
  return map[label] === true;
};

function checklist(ctx, records, { isProject, limit = 5 } = {}) {
  const state = ctx.state || (ctx.state = {});
  const expandedMap = state.actionExpanded || (state.actionExpanded = {});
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
    const label = '已逾期' + (isProject ? '项目' : '任务');
    wrap.appendChild(tier(ctx, label, overdue.length));
    overdue.slice(0, 6).forEach(r => {
      const el = row(ctx, r, { isProject });
      if (isTierCollapsed(ctx, label)) el.style.display = 'none';
      wrap.appendChild(el);
    });
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${Math.min(6, overdue.length)} / ${overdue.length}` })));
  }
  if (future.length) {
    const label = '有计划结束';
    wrap.appendChild(tier(ctx, label, future.length, { planHeadings: false }));
    const showAll = expandedMap[label] === true;
    const shown = showAll ? future.length : Math.min(limit, future.length);
    future.slice(0, shown).forEach(r => {
      const el = row(ctx, r, { isProject });
      if (isTierCollapsed(ctx, label)) el.style.display = 'none';
      wrap.appendChild(el);
    });
    const more = future.length - limit;
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${shown} / ${future.length}` }),
      more > 0 ? h('button', {
        class: 'flow-core-button-neutral flow-action-checklist-more', type: 'button',
        text: showAll ? '收起' : `显示剩余 ${more} 项`,
        onClick: () => { expandedMap[label] = !showAll; if (ctx.rerender) ctx.rerender(); },
      }) : null));
  }
  if (rest.length) {
    const label = '未排期';
    wrap.appendChild(tier(ctx, label, rest.length, { planHeadings: false }));
    rest.slice(0, 6).forEach(r => {
      const el = row(ctx, r, { isProject });
      if (isTierCollapsed(ctx, label)) el.style.display = 'none';
      wrap.appendChild(el);
    });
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
      h('button', { class: 'flow-core-help-button flow-action-list-help', type: 'button', 'aria-label': '清单说明', title: '按计划时间自动分组：逾期、有计划结束、未排期', html: ACTION_ICONS.help, onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('按计划时间自动分组：逾期 → 有计划结束 → 未排期；点分组标签可折叠。') })),
    h('div', { class: 'flow-action-toolbar-end' },
      h('button', { class: 'flow-core-text-button flow-core-text-button-link flow-action-checkin-summary', type: 'button', text: `今日打卡 ${doneHabits} / ${habits.length}`, onClick: () => ctx.actions && ctx.actions.openView && ctx.actions.openView('panel', 'checkin') })));
  const body = h('div', { class: 'flow-action-pane-body' });
  const missed = missedReminders(ctx);
  if (missed) body.appendChild(missed);
  body.appendChild(checklist(ctx, records, { isProject }));
  return h('section', { class: 'flow-report-actions-section flow-action-pane' }, toolbar, body);
}

function calendarPane(ctx) {
  const state = ctx.state || (ctx.state = {});
  const offset = state.planOffset || 0;
  const planType = state.planType || 'task';
  const base = new Date(ctx.now.getFullYear(), ctx.now.getMonth() + offset, 1);
  const monthLabel = `${base.getFullYear()} 年 ${base.getMonth() + 1} 月`;
  const records = ctx.records.filter(r => (planType === 'task' ? vm.isTask(r) : vm.isProject(r)) && !vm.isDone(r));
  const byDay = new Map();
  for (const r of records) {
    const d = vm.planStart(r) || vm.planEnd(r);
    if (!d || d.getMonth() !== base.getMonth() || d.getFullYear() !== base.getFullYear()) continue;
    const key = vm.dayKey(d);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push({ r, day: d });
  }
  const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const startDay = offset === 0 ? ctx.now.getDate() : 1;
  const log = h('div', { class: 'flow-action-log' });
  let monthCount = 0;
  for (let day = startDay; day <= daysInMonth; day++) {
    const d = new Date(base.getFullYear(), base.getMonth(), day);
    const key = vm.dayKey(d);
    const items = (byDay.get(key) || []).sort((a, b) => a.day - b.day);
    monthCount += items.length;
    const weekday = '日一二三四五六'[d.getDay()];
    const isToday = key === vm.dayKey(new Date());
    const cls = ['flow-action-log-row'];
    if (isToday) cls.push('is-today');
    if (isToday && items.length > 1) cls.push('is-multi');
    if (d.getDay() === 0 || d.getDay() === 6) cls.push('is-weekend');
    if (d.getDay() === 1) cls.push('is-week-start');
    const itemsEl = h('div', { class: 'flow-action-log-items' });
    for (const { r } of items) {
      const hasReminder = !!(r.fm && (r.fm['提醒'] || r.fm['日程'] || r.fm['重复']));
      const tag = hasReminder ? '日程' : '待办';
      itemsEl.appendChild(h('div', { class: 'flow-action-log-item' },
        h('div', { class: 'flow-action-log-detail' },
          h('button', { class: 'flow-action-log-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) })),
        h('span', { class: 'flow-object-picker-row-right is-tag is-type flow-action-log-tag' + (hasReminder ? ' is-schedule' : ''), text: tag })));
    }
    log.appendChild(h('div', { class: cls.join(' '), 'data-date': key },
      h('div', { class: 'flow-action-log-date' },
        h('span', { class: 'flow-action-log-day', text: String(day) }),
        h('span', { class: 'flow-action-log-weekday', text: isToday ? '今天' : weekday })),
      itemsEl));
  }
  const seg = h('div', { class: 'flow-action-seg flow-panel-tabs' },
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', planType === 'task' ? 'is-active' : ''], type: 'button', text: '任务规划', onClick: () => { state.planType = 'task'; if (ctx.rerender) ctx.rerender(); } }),
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', planType === 'project' ? 'is-active' : ''], type: 'button', text: '项目规划', onClick: () => { state.planType = 'project'; if (ctx.rerender) ctx.rerender(); } }));
  const toolbar = h('div', { class: 'flow-action-toolbar' },
    h('div', { class: 'flow-action-toolbar-start' },
      h('span', { class: 'flow-action-planning-month', text: monthLabel }), seg),
    h('div', { class: 'flow-action-toolbar-end' },
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-tool is-icon', type: 'button', 'aria-label': '上个月', onClick: () => { state.planOffset = offset - 1; if (ctx.rerender) ctx.rerender(); }, html: ACTION_ICONS.chevLeft }),
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-tool', type: 'button', text: '今天', onClick: () => { state.planOffset = 0; if (ctx.rerender) ctx.rerender(); } }),
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-tool is-icon', type: 'button', 'aria-label': '下个月', onClick: () => { state.planOffset = offset + 1; if (ctx.rerender) ctx.rerender(); }, html: ACTION_ICONS.chevRight })));
  const foot = h('div', { class: 'flow-action-pane-foot' },
    h('span', { text: `今天起本月共 ${monthCount} 项 ｜ 点日期行的空白处或「＋」新建 ｜ 新建日程需要设置日程` }));
  return h('section', { class: 'flow-report-actions-calendar-section flow-dash-page flow-action-pane' },
    toolbar,
    h('div', { class: 'flow-action-pane-body' }, log),
    foot);
}

function readingPane(ctx) {
  const state = ctx.state || (ctx.state = {});
  const sort = state.readingSort || 'desc';
  const carrier = state.readingCarrier || '全部';
  const all = ctx.records.filter(r => vm.isInfo(r) && !vm.isDone(r));
  const list = sort === 'desc'
    ? [...all].sort((a, b) => (b.created || 0) - (a.created || 0))
    : [...all].sort((a, b) => (a.created || 0) - (b.created || 0));
  const carriers = ['全部', '播客', '视频', '书籍', '帖子', '文章'];
  const filtered = carrier === '全部' ? list : list.filter(r => {
    const v = r.fm && (r.fm.来源 || r.fm.载体 || r.fm.类型);
    return v ? String(Array.isArray(v) ? v[0] : v).includes(carrier) : false;
  });
  const toolbar = h('div', { class: 'flow-action-toolbar' },
    h('div', { class: 'flow-action-toolbar-start' },
      h('span', { class: 'flow-action-summary', text: `共 ${filtered.length} 条` }),
      h('fieldset', { class: 'flow-action-reading-sort flow-report-range-switch' },
        [['正序', 'asc'], ['倒序', 'desc']].map(([label, v]) => h('button', { class: ['flow-report-range-button', sort === v ? 'is-active' : ''], type: 'button', text: label, onClick: () => { state.readingSort = v; if (ctx.rerender) ctx.rerender(); } })))),
    h('div', { class: 'flow-action-toolbar-end' },
      h('fieldset', { class: 'flow-action-reading-carriers flow-panel-tabs' },
        carriers.map(c => h('button', { class: ['flow-panel-tab', carrier === c ? 'is-active' : ''], type: 'button', text: c, onClick: () => { state.readingCarrier = c; if (ctx.rerender) ctx.rerender(); } })))));
  const body = h('div', { class: 'flow-action-pane-body' });
  const el = h('div', { class: 'flow-action-reading-list' });
  for (const r of filtered.slice(0, 12)) {
    const d = new Date(r.created || Date.now());
    el.appendChild(h('div', { class: 'flow-action-urow' },
      h('span', { class: 'flow-action-date', text: vm.dayKey(d) }),
      h('div', { class: 'flow-action-reading-main' },
        h('button', { class: 'flow-action-row-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) }))));
  }
  if (!filtered.length) el.appendChild(h('div', { class: 'flow-action-empty', text: '剪藏都读完了。' }));
  if (filtered.length > 12) el.appendChild(h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-reading-more', type: 'button', text: `查看更多（还有 ${filtered.length - 12} 条）` }));
  body.appendChild(el);
  return h('section', { class: 'flow-report-actions-reading-section flow-action-pane' }, toolbar, body);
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
