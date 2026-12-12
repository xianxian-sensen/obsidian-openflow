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
const AGENDA_ICONS = {
  plus: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"></path></svg>',
};

const STATUS_LABEL = { Doing: 'Doing', Todo: 'Todo', Waiting: 'Waiting', Done: 'Done', Cancel: 'Cancel', Paused: 'Paused' };

/* 任务/项目状态归一：2.0 小写状态优先，1.0 的显示状态兜底。 */
const STATUS_MAP = { Todo: 'todo', inbox: 'inbox', Inbox: 'inbox', todo: 'todo', Doing: 'doing', doing: 'doing', Done: 'done', done: 'done', Archived: 'done', Cancel: 'abandon', Cancelled: 'abandon', abandon: 'abandon', Waiting: 'todo', Deferred: 'todo', Active: 'doing', 'On Hold': 'todo', Completed: 'done' };
function recordStatus(r) {
  if (!r) return 'todo';
  const canonical = String(r.canonicalStatus || '').toLowerCase();
  if (canonical) return canonical;
  const raw = String(r.status || r.fm?.Status || '').trim();
  return STATUS_MAP[raw] || STATUS_MAP[raw.toLowerCase()] || 'todo';
}
const TASK_FILTERS = [['all', '全部'], ['inbox', '收集箱'], ['todo', '待办'], ['doing', '进行中'], ['done', '已完成'], ['abandon', '已放弃']];
const PROJECT_FILTERS = [['all', '全部'], ['todo', '待开始'], ['doing', '进行中'], ['done', '已完成'], ['abandon', '已放弃']];

/** 状态筛选条：横向可滑的一排 chip，带当前状态的数量。 */
function statusFilter(ctx, { isProject, counts, active }) {
  const state = ctx.state || (ctx.state = {});
  const defs = isProject ? PROJECT_FILTERS : TASK_FILTERS;
  const total = Object.values(counts).reduce((n, v) => n + v, 0);
  return h('div', { class: 'flow-action-status-filter', role: 'tablist', 'aria-label': '按状态筛选' },
    defs.map(([key, label]) => {
      const count = key === 'all' ? total : (counts[key] || 0);
      if (key !== 'all' && count === 0) return null;
      return h('button', {
        class: ['flow-action-status-chip', key === active ? 'is-active' : ''], type: 'button', role: 'tab',
        'aria-selected': key === active ? 'true' : 'false', 'data-status': key,
        text: `${label} ${count}`,
        onClick: () => {
          state.actionStatus = key === 'all' ? 'all' : key;
          if (ctx.rerender) ctx.rerender();
        },
      });
    }));
}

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
  const done = vm.isDone(r);
  const complete = h('button', {
    class: ['flow-core-button-neutral', 'flow-core-button-compact', 'flow-action-mini', done ? 'is-done' : ''],
    type: 'button',
    title: done ? '已完成' : '状态改为 Done，完成时间记为今天，并从今日行动移除',
    disabled: done ? true : undefined,
    onClick: () => {
      if (done) return;
      const state = ctx.state || (ctx.state = {});
      const flash = state.actionDoneFlash || (state.actionDoneFlash = {});
      if (flash[r.path]) return;
      flash[r.path] = true;
      if (ctx.actions && ctx.actions.complete) {
        try { Promise.resolve(ctx.actions.complete(r.path)).catch(() => {}); } catch (_) { /* ignore */ }
      }
      // A-03：先保留一行绿色删除线反馈，再收起（demo：完成动效后该行消失）
      setTimeout(() => { delete flash[r.path]; if (ctx.rerender) ctx.rerender(); }, 1600);
    },
  },
  h('span', { class: 'flow-action-mini-full', text: done ? '已完成' : '完成' }),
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
  const done = vm.isDone(r);
  return h('div', { class: ['flow-action-trow', done ? 'is-done' : ''] },
    miniButtons(ctx, r, isProject),
    h('button', { class: 'flow-action-row-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) }),
    h('div', { class: 'flow-action-trow-meta' }, statusTag(r), dueEl(r)),
    h('span', { class: 'flow-action-plan', text: planText(start) }),
    h('span', { class: 'flow-action-plan', text: planText(end) }));
}

const TIER_DESC = {
  '已逾期任务': '原定计划时间已过的事项，会优先汇总到这里提醒尽早收口\n贴近当下的逾期项靠前展示，方便第一时间补完并清零积压',
  '已逾期项目': '原定计划时间已过的事项，会优先汇总到这里提醒尽早收口\n贴近当下的逾期项靠前展示，方便第一时间补完并清零积压',
  '有计划结束': '落在今天收尾或今天仍处于进行周期内的重点工作\n越临近当下需要决断的事项排在越靠前的位置',
  '有计划开始': '计划在今天开启的新动作，适合顺手启动、让计划真正运转起来\n按当前安排顺序列出，点击即可直接进入查看或勾选状态',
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

function checklist(ctx, records, { isProject, limit = 5, emptyText = '' } = {}) {
  const state = ctx.state || (ctx.state = {});
  const expandedMap = state.actionExpanded || (state.actionExpanded = {});
  const today = new Date();
  const overdue = records.filter(r => vm.isOverdue(r, today)).sort((a, b) => vm.overdueDays(b, today) - vm.overdueDays(a, today));
  // A-01：demo 只有三段 —— 已逾期 / 有计划结束 / 有计划开始（不再有「未排期」）。
  const ending = records.filter(r => {
    if (vm.isOverdue(r, today)) return false;
    const due = vm.dueDate(r);
    if (!due) return false;
    const diff = vm.daysBetween(today, due);
    return diff >= 0 && diff <= 7;
  }).sort((a, b) => (vm.dueDate(a) || 0) - (vm.dueDate(b) || 0));
  const starting = records.filter(r => !overdue.includes(r) && !ending.includes(r))
    .sort((a, b) => {
      const sa = vm.planStart(a), sb = vm.planStart(b);
      if (sa && sb) return sa - sb;
      if (sa) return -1;
      if (sb) return 1;
      return String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN');
    });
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
  if (ending.length) {
    const label = '有计划结束';
    wrap.appendChild(tier(ctx, label, ending.length, { planHeadings: false }));
    const showAll = expandedMap[label] === true;
    const shown = showAll ? ending.length : Math.min(limit, ending.length);
    ending.slice(0, shown).forEach(r => {
      const el = row(ctx, r, { isProject });
      if (isTierCollapsed(ctx, label)) el.style.display = 'none';
      wrap.appendChild(el);
    });
    const more = ending.length - limit;
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${shown} / ${ending.length}` }),
      more > 0 ? h('button', {
        class: 'flow-core-button-neutral flow-action-checklist-more', type: 'button',
        text: showAll ? '收起' : `显示剩余 ${more} 项`,
        onClick: () => { expandedMap[label] = !showAll; if (ctx.rerender) ctx.rerender(); },
      }) : null));
  }
  if (starting.length) {
    const label = '有计划开始';
    wrap.appendChild(tier(ctx, label, starting.length, { planHeadings: false }));
    const showAll = expandedMap[label] === true;
    const shown = showAll ? starting.length : Math.min(limit, starting.length);
    starting.slice(0, shown).forEach(r => {
      const el = row(ctx, r, { isProject });
      if (isTierCollapsed(ctx, label)) el.style.display = 'none';
      wrap.appendChild(el);
    });
    const more = starting.length - limit;
    wrap.appendChild(h('div', { class: 'flow-action-group-footer' },
      h('span', { class: 'flow-action-group-progress', text: `已显示 ${shown} / ${starting.length}` }),
      more > 0 ? h('button', {
        class: 'flow-core-button-neutral flow-action-checklist-more', type: 'button',
        text: showAll ? '收起' : `显示剩余 ${more} 项`,
        onClick: () => { expandedMap[label] = !showAll; if (ctx.rerender) ctx.rerender(); },
      }) : null));
  }
  if (!overdue.length && !ending.length && !starting.length) {
    wrap.appendChild(h('div', { class: 'flow-action-empty', text: emptyText || (isProject ? '没有待办项目，清空了。' : '没有待办任务，清空了。') }));
  }
  return wrap;
}

function missedReminders(ctx) {
  const state = ctx.state || (ctx.state = {});
  const cleared = state.actionClearedReminders || (state.actionClearedReminders = {});
  const reminders = ctx.app.reminders || {};
  const rows = [];
  for (const [path, cfg] of Object.entries(reminders)) {
    if (cleared[path]) continue;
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
      h('button', {
        class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini flow-action-rem-clear',
        type: 'button',
        text: '清除',
        onClick: () => {
          // A-05：宿主若提供 clearReminder 就真正清掉 data.reminders；否则先本地移除并提示。
          cleared[r.path] = true;
          const actions = ctx.actions || {};
          if (typeof actions.clearReminder === 'function') {
            try { Promise.resolve(actions.clearReminder(r.path)).catch(err => { if (actions.notify) actions.notify((err && err.message) || '清除提醒失败'); }); } catch (_) { /* ignore */ }
          } else {
            // 兜底：ctx.app 与 p.data 共享 reminders 对象引用，内存里先真删掉，本次运行内不再触发/展示；
            // 持久化（data.json）需要宿主提供 clearReminder 或 save 动作（见报告）。
            if (ctx.app && ctx.app.reminders && ctx.app.reminders[r.path]) delete ctx.app.reminders[r.path];
            if (actions.notify) actions.notify('已清除提醒「' + r.name + '」');
          }
          if (ctx.rerender) ctx.rerender();
        },
      }),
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
  const flash = state.actionDoneFlash || {};
  const allRecords = ctx.records.filter(r => (isProject ? vm.isProject(r) : vm.isTask(r)));
  const counts = {};
  for (const r of allRecords) { const st = recordStatus(r); counts[st] = (counts[st] || 0) + 1; }
  const active = state.actionStatus || 'all';
  const records = allRecords.filter(r => active === 'all' ? (!vm.isDone(r) || flash[r.path]) : recordStatus(r) === active);
  const filterBar = statusFilter(ctx, { isProject, counts, active });
  const filterLabel = active === 'all' ? '' : (isProject ? PROJECT_FILTERS : TASK_FILTERS).find(([key]) => key === active)?.[1] || '';
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const today = vm.dayKey(new Date());
  const doneHabits = habits.filter(x => (ctx.app.checks || {})[x.id + '|' + today] && (ctx.app.checks || {})[x.id + '|' + today].checked).length;
  const seg = h('div', { class: 'flow-action-seg flow-panel-tabs' },
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', isProject ? '' : 'is-active'], type: 'button', text: '任务清单', onClick: () => { state.actionList = 'task'; state.actionStatus = 'all'; if (ctx.rerender) ctx.rerender(); } }),
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', isProject ? 'is-active' : ''], type: 'button', text: '项目清单', onClick: () => { state.actionList = 'project'; state.actionStatus = 'all'; if (ctx.rerender) ctx.rerender(); } }));
  const toolbar = h('div', { class: 'flow-action-toolbar' },
    h('div', { class: 'flow-action-toolbar-start' }, seg,
      h('span', { class: 'flow-action-beta', text: '（Beta）' }),
      h('button', { class: 'flow-core-help-button flow-action-list-help', type: 'button', 'aria-label': '清单说明', title: '按计划时间自动分组：逾期、有计划结束、有计划开始', html: ACTION_ICONS.help, onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('按计划时间自动分组：逾期 → 有计划结束 → 有计划开始；点分组标签可折叠。上方的状态条可以只看某一种状态。') })),
    h('div', { class: 'flow-action-toolbar-end' },
      h('button', { class: 'flow-core-text-button flow-core-text-button-link flow-action-checkin-summary', type: 'button', text: `今日打卡 ${doneHabits} / ${habits.length}`, onClick: () => ctx.actions && ctx.actions.openView && ctx.actions.openView('panel', 'checkin') })));
  const body = h('div', { class: 'flow-action-pane-body' });
  const missed = missedReminders(ctx);
  if (missed) body.appendChild(missed);
  body.appendChild(checklist(ctx, records, { isProject, emptyText: filterLabel ? `「${filterLabel}」下没有${isProject ? '项目' : '任务'}。` : '' }));
  return h('section', { class: 'flow-report-actions-section flow-action-pane' }, toolbar, filterBar, body);
}

/* ---------------- A-06：未来规划 · 新建日程 ---------------- */
function agendaDateLabel(key) {
  const d = new Date(String(key) + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return String(key || '');
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}
function agendaCreateRequest(ctx, key, title) {
  const actions = ctx.actions || {};
  const state = ctx.state || (ctx.state = {});
  const date = String(key || vm.dayKey(new Date()));
  const text = String(title || '').trim();
  const notify = actions.notify || (() => {});
  if (!text) { notify('请输入日程标题'); return null; }
  const reset = () => { delete state.actionCreateDate; if (ctx.rerender) ctx.rerender(); };
  if (typeof actions.createSchedule === 'function') {
    try {
      const ret = actions.createSchedule({ type: 'Task', title: text, date, start: `${date}T09:00`, end: `${date}T10:00` });
      return Promise.resolve(ret).then(reset, err => notify((err && err.message) || '新建日程失败'));
    } catch (err) { notify(err && err.message ? err.message : '新建日程失败'); return null; }
  }
  // 宿主还没有 createSchedule 时的兜底：打开「新建任务」，并提示补排期。
  notify(`新建日程需要设置日程提醒时间：已打开「新建任务」，请把计划开始设为 ${agendaDateLabel(date)}`);
  if (typeof actions.create === 'function') actions.create('Task');
  reset();
  return null;
}
function agendaCreate(ctx, key) {
  const input = h('input', { class: 'flow-action-agenda-create-input', type: 'text', placeholder: '新建日程：输入标题后回车', 'aria-label': '日程标题' });
  const submit = () => agendaCreateRequest(ctx, key, input.value);
  const cancel = () => { delete (ctx.state || {}).actionCreateDate; if (ctx.rerender) ctx.rerender(); };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  });
  setTimeout(() => { try { input.focus(); } catch (_) { /* ignore */ } }, 0);
  return h('div', { class: 'flow-action-log-create' },
    h('div', { class: 'flow-action-agenda-create' },
      input,
      h('span', { class: 'flow-action-agenda-date', text: agendaDateLabel(key) + ' · 日程' }),
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact', type: 'button', text: '新建', onClick: submit }),
      h('button', { class: 'flow-core-text-button-compact', type: 'button', text: '取消', onClick: cancel })));
}

function calendarPane(ctx) {
  const state = ctx.state || (ctx.state = {});
  const offset = state.planOffset || 0;
  const planType = state.planType || 'task';
  const base = new Date(ctx.now.getFullYear(), ctx.now.getMonth() + offset, 1);
  const monthLabel = `${base.getFullYear()} 年 ${base.getMonth() + 1} 月`;
  const records = ctx.records.filter(r => (planType === 'task' ? vm.isTask(r) : vm.isProject(r)) && !vm.isDone(r));
  // demo 口径：计划开始当天出现「日程」，计划结束当天出现「待办」；同一天两个日期只出现一次（日程优先）
  const byDay = new Map();
  for (const r of records) {
    const startD = vm.planStart(r);
    const endD = vm.planEnd(r);
    const add = (d, kind) => {
      if (!d || d.getMonth() !== base.getMonth() || d.getFullYear() !== base.getFullYear()) return;
      const key = vm.dayKey(d);
      if (!byDay.has(key)) byDay.set(key, []);
      const list = byDay.get(key);
      if (list.some(x => x.r === r)) {
        if (kind === 'schedule') list.find(x => x.r === r).kind = 'schedule';
        return;
      }
      list.push({ r, day: d, kind });
    };
    add(startD, 'schedule');
    add(endD, 'todo');
  }
  const createKey = state.actionCreateDate;
  const openCreate = key => { state.actionCreateDate = key; if (ctx.rerender) ctx.rerender(); };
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
    const isOpen = createKey === key;
    const cls = ['flow-action-log-row'];
    if (isToday) cls.push('is-today');
    if (isToday && items.length > 1) cls.push('is-multi');
    if (d.getDay() === 0 || d.getDay() === 6) cls.push('is-weekend');
    if (d.getDay() === 1) cls.push('is-week-start');
    if (isOpen) cls.push('is-open');
    const rowEl = h('div', { class: cls.join(' '), 'data-date': key });
    rowEl.appendChild(h('div', { class: 'flow-action-log-date' },
      h('span', { class: 'flow-action-log-day', text: String(day) }),
      h('span', { class: 'flow-action-log-weekday', text: isToday ? '今天' : weekday })));
    const itemsEl = h('div', { class: 'flow-action-log-items' });
    for (const { r, kind } of items) {
      const isSchedule = kind === 'schedule' || !!(r.fm && (r.fm['提醒'] || r.fm['日程'] || r.fm['重复']));
      const tag = isSchedule ? '日程' : '待办';
      itemsEl.appendChild(h('div', { class: 'flow-action-log-item' },
        h('div', { class: 'flow-action-log-detail' },
          h('button', { class: 'flow-action-log-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) })),
        h('span', { class: 'flow-object-picker-row-right is-tag is-type flow-action-log-tag' + (isSchedule ? ' is-schedule' : ''), text: tag })));
    }
    rowEl.appendChild(itemsEl);
    if (!isOpen) {
      rowEl.appendChild(h('button', {
        class: 'flow-core-icon-button-compact flow-action-log-plus',
        type: 'button',
        'aria-label': `新建日程：${agendaDateLabel(key)}`,
        title: `新建日程：${agendaDateLabel(key)} 空白处`,
        html: AGENDA_ICONS.plus,
        onClick: e => { if (e && e.stopPropagation) e.stopPropagation(); openCreate(key); },
      }));
      rowEl.addEventListener('click', e => {
        if (e.target && e.target.closest && e.target.closest('button, .flow-action-log-create')) return;
        openCreate(key);
      });
    } else {
      rowEl.appendChild(agendaCreate(ctx, key));
    }
    log.appendChild(rowEl);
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
    h('span', { text: `今天起本月共 ${monthCount} 项 ｜ 点日期行的空白处或「＋」新建 ｜ 新建日程需要设置日程提醒时间` }),
    h('button', {
      class: 'flow-core-button-neutral flow-core-button-compact flow-action-agenda-add',
      type: 'button',
      text: '＋ 新建日程',
      onClick: () => { state.planOffset = 0; openCreate(vm.dayKey(new Date())); },
    }));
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
        [['正序', 'asc'], ['倒序', 'desc']].map(([label, v]) => h('button', { class: ['flow-report-range-button', sort === v ? 'is-active' : ''], type: 'button', text: label, 'aria-pressed': sort === v ? 'true' : 'false', onClick: () => { state.readingSort = v; if (ctx.rerender) ctx.rerender(); } })))),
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
