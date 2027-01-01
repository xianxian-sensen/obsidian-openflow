'use strict';
const { rewardOf, validPoints } = require('../rewards');
const { isImeEnter } = require('../ui/ime');
/*
 * 「FLO.W 行动」视图（今日行动 / 未来规划 / 未读剪藏）
 * 结构与类名照抄 demo（design/dom/desktop-action.html）。
 */
const { h, svg, surface, fmtNum, shortDateCN, mmdd, pad2, weekdayCN } = require('../ui/dom');
const vm = require('../ui/vm');
const { track } = require('../usage-log');

const TABS = [
  ['overview', '总览', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"></circle><circle cx="5" cy="19" r="2"></circle><circle cx="19" cy="19" r="2"></circle><path d="M12 7v5M12 12H5v5M12 12h7v5"></path></svg>'],
  ['list', '今日行动', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="5" width="6" height="6" rx="1"></rect><path d="m3 17 2 2 4-4"></path><path d="M13 6h8"></path><path d="M13 12h8"></path><path d="M13 18h8"></path></svg>'],
  ['calendar', '未来规划', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"></path></svg>'],
  ['reading', '未读剪藏', '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>'],
];
const ACTION_ICONS = {
  theme: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".5"></circle><circle cx="17.5" cy="10.5" r=".5"></circle><circle cx="8.5" cy="7.5" r=".5"></circle><circle cx="6.5" cy="12.5" r=".5"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>',
  refresh: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7"></path><path d="M21 4v6h-6"></path></svg>',
  close: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"></path></svg>',
  help: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>',
  edit: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>',
  open: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M14 4h6v6"></path><path d="M20 4 10 14"></path><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"></path></svg>',
  chevLeft: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></svg>',
  chevRight: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"></path></svg>',
};
const AGENDA_ICONS = {
  plus: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"></path></svg>',
};

const STATUS_LABEL = { Doing: 'Doing', Todo: 'Todo', Waiting: 'Waiting', Done: 'Done', Cancel: 'Cancel', Paused: 'Paused' };

/* 任务/项目状态归一：2.0 小写状态优先，1.0 的显示状态兜底。 */
const recordStatus = vm.recordStatus;
const TASK_MARKS = {
  todo: ['待办', ''],
  inbox: ['收集箱', '<path d="m5.5 11 13-5-4.5 13-2.5-5.5-6-2.5Zm6 2.5 7-7.5"/>'],
  doing: ['进行中', '<path d="M12 2.5H7a4.5 4.5 0 0 0-4.5 4.5v10A4.5 4.5 0 0 0 7 21.5h5Z" fill="currentColor" stroke="none"/>'],
  abandon: ['已放弃', '<path d="m8.5 8.5 7 7m0-7-7 7"/>'],
  done: ['已完成', '<path class="flow-action-status-tick" d="m7 12 3.2 3.2L17 8.5"/>'],
};
function taskMark(status) {
  return `<svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="19" height="19" rx="4.5"${status === 'done' ? ' fill="currentColor"' : ''}/>${TASK_MARKS[status][1]}</svg>`;
}
const TASK_FILTERS = [['all', '全部'], ['inbox', '收集箱'], ['todo', '待办'], ['doing', '进行中'], ['done', '已完成'], ['abandon', '已放弃']];
const PROJECT_FILTERS = [['all', '全部'], ['todo', '待开始'], ['doing', '进行中'], ['done', '已完成'], ['abandon', '已放弃']];

/** 状态筛选条：横向可滑的一排 chip，带当前状态的数量。 */
function statusFilter(ctx, { isProject, counts, active }) {
  const state = ctx.state || (ctx.state = {});
  const defs = [['open', '待行动'], ...(isProject ? PROJECT_FILTERS : TASK_FILTERS)];
  const total = Object.values(counts).reduce((n, v) => n + v, 0);
  return h('div', { class: 'flow-action-status-filter', role: 'tablist', 'aria-label': '按状态筛选' },
    defs.map(([key, label]) => {
      const count = key === 'all' ? total : key === 'open' ? total-(counts.done||0)-(counts.abandon||0) : (counts[key] || 0);
      if (!['all','open'].includes(key) && count === 0) return null;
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
  const status=recordStatus(r);
  const cls=['flow-object-picker-row-right','is-tag','flow-action-tag'];
  if(status==='doing')cls.push('is-doing');
  if(status==='done')cls.push('is-done');
  return h('span',{class:cls.join(' '),text:({inbox:'收集箱',todo:'待办',doing:'进行中',done:'已完成',abandon:'已放弃'})[status] || status});
}

function dueInfo(r) {
  const due = vm.dueDate(r);
  if (!due) return null;
  const diff = vm.daysBetween(new Date(), due);
  if (diff < 0) return { text: `逾期 ${-diff} 天`, compact: `逾期${-diff}天`, late: true, title: `计划结束 ${due.getFullYear()}/${due.getMonth() + 1}/${due.getDate()}（已逾期 ${-diff} 天）` };
  if (diff === 0) return { text: '今天截止', compact: '今天', late: false, title: '今天截止' };
  return { text: `剩 ${diff} 天`, compact: `剩${diff}天`, late: false, title: `计划结束 ${due.getFullYear()}/${due.getMonth() + 1}/${due.getDate()}` };
}
function dueEl(r) {
  const info = vm.isDone(r) ? null : dueInfo(r);
  if (!info) return h('span', { class: 'flow-action-plan' }, '');
  const quiet = !info.late && info.compact !== '今天';
  return h('span', { class: ['flow-action-due', quiet ? 'is-quiet' : ''], title: info.title },
    h('span', { class: 'flow-action-due-full', text: info.text }),
    h('span', { class: 'flow-action-due-short', text: info.compact }),
    h('span', { class: 'flow-action-due-days', text: info.compact }));
}
const planText = d => d ? `${d.getMonth() + 1} 月 ${d.getDate()} 日` : '';

function miniButtons(ctx, r, isProject) {
  const status = recordStatus(r);
  const done = vm.isDone(r);
  const mark = Object.hasOwn(TASK_MARKS, status) ? status : 'todo';
  const label = isProject && mark === 'todo' ? '待开始' : TASK_MARKS[mark][0];
  const statusButton = h('button', {
    class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini flow-action-status-control',
    type: 'button',
    'data-task-status': mark,
    'aria-label': `${label} · 更改状态`,
    'aria-haspopup': 'dialog',
    title: `${label} · 更改状态`,
    onClick: () => ctx.actions?.changeStatus?.(r.path),
  },
  h('span', { class: 'flow-action-status-mark', html: taskMark(mark) }),
  h('span', { class: 'flow-action-mini-full', text: label }));
  const dateIcon = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path><path d="m9 16 2 2 4-4"></path></svg>';
  const today = h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini flow-action-mini-secondary', type: 'button', title: '把计划结束设成今天', 'aria-label': '把计划结束设成今天', onClick: () => {
    const today0 = new Date();
    const planned = vm.planStart(r);
    const start = planned && vm.daysBetween(today0, planned) <= 0 ? planned : today0;
    const timeOf = raw => { const m = String(raw == null ? '' : raw).match(/[T ](\d{2}:\d{2})/); return m ? 'T' + m[1] : ''; };
    const rawStart = r.fm && (r.fm.start_date || r.fm['计划开始']);
    const rawEnd = r.fm && (r.fm.due_date || r.fm.target_date || r.fm['计划结束']);
    const startValue = vm.dayKey(start) + timeOf(rawStart);
    const endValue = vm.dayKey(today0) + timeOf(rawEnd);
    if (ctx.actions && ctx.actions.schedule) ctx.actions.schedule(r.path, startValue, endValue);
  } }, h('span', { class: 'flow-action-mini-date-icon', html: dateIcon }), h('span', { class: 'flow-action-mini-full', text: '设为今天' }));
  return h('div', { class: 'flow-action-trow-acts' }, statusButton, done ? null : today);
}

function editButton(ctx, r, isProject) {
  const editLabel = isProject ? '编辑项目' : '编辑任务';
  return h('button', {
    class: 'flow-core-icon-button-compact flow-action-edit',
    type: 'button',
    'aria-label': `${editLabel}：${r.name}`,
    title: editLabel,
    html: ACTION_ICONS.edit,
    onClick: e => { if (e && e.stopPropagation) e.stopPropagation(); ctx.actions?.editObject?.(r.path); },
  });
}

function row(ctx, r, { isProject } = {}) {
  const start = vm.planStart(r), end = vm.planEnd(r);
  const done = vm.isDone(r);
  return h('div', { class: ['flow-action-trow', done ? 'is-done' : ''] },
    miniButtons(ctx, r, isProject),
    h('button', { class: 'flow-action-row-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) }),
    h('div', { class: 'flow-action-trow-meta' }, statusTag(r), dueEl(r), r.type === 'Task' && validPoints(rewardOf(r.fm)) ? h('span', { class: 'flow-action-reward', text: '+' + rewardOf(r.fm) + ' 积分' }) : null),
    h('span', { class: 'flow-action-plan', text: planText(start) }),
    h('span', { class: 'flow-action-plan', text: planText(end) }),
    editButton(ctx, r, isProject));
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
      onClick: () => { collapsedMap[label] = open; ctx.actions?.saveActionFolds?.(collapsedMap); if (ctx.rerender) ctx.rerender(); },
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
  const expanded = state.actionExpanded || (state.actionExpanded = {});
  const today = new Date(ctx.now || Date.now());
  const groups = new Map();
  const classify = r => {
    const status = recordStatus(r);
    if (r.__createdOnActionDate) return '当天创建';
    if (status === 'done') return '已完成';
    if (status === 'abandon') return '已放弃';
    // 执行顺序：进行中 → 待处理 → 未排期 → 逾期 → 收集箱 → 待开始。
    // 进行中的事项即使逾期，也优先留在执行区；收集箱单独成组，避免和正式待办混在一起。
    if (status === 'doing') return '进行中';
    if (status === 'inbox') return '收集箱';
    if (vm.isOverdue(r, today)) return '已逾期' + (isProject ? '项目' : '任务');
    const start = vm.planStart(r), end = vm.planEnd(r);
    if (start && vm.daysBetween(today, start) > 0) return '待开始';
    if (!start && !end) return '未排期';
    return '待处理';
  };
  for (const r of records) { const label=classify(r); if (!groups.has(label)) groups.set(label, []); groups.get(label).push(r); }
  const wrap = h('div', { class: 'flow-action-checklist' });
  for (const label of ['当天创建', '进行中', '待处理', '未排期', '已逾期'+(isProject?'项目':'任务'), '收集箱', '待开始', '已完成', '已放弃']) {
    const items = groups.get(label); if (!items?.length) continue;
    items.sort((a,b) => (vm.dueDate(a) || vm.planStart(a) || Infinity) - (vm.dueDate(b) || vm.planStart(b) || Infinity) || String(a.name).localeCompare(String(b.name),'zh-Hans-CN'));
    wrap.appendChild(tier(ctx,label,items.length,{planHeadings:false}));
    const shown = expanded[label] ? items.length : Math.min(limit,items.length);
    for (const r of items.slice(0,shown)) { const el=row(ctx,r,{isProject}); if(isTierCollapsed(ctx,label))el.style.display='none'; wrap.appendChild(el); }
    const footer=h('div',{class:'flow-action-group-footer'});
    if(isTierCollapsed(ctx,label))footer.style.display='none';
    footer.appendChild(h('span',{class:'flow-action-group-progress',text:`已显示 ${shown} / ${items.length}`}));
    if(items.length>limit) footer.appendChild(h('button',{class:'flow-core-button-neutral flow-action-checklist-more',type:'button',text:expanded[label]?'收起':`显示剩余 ${items.length-shown} 项`,onClick:()=>{expanded[label]=!expanded[label];ctx.rerender?.();}}));
    wrap.appendChild(footer);
  }
  if (!records.length) wrap.appendChild(h('div',{class:'flow-action-empty',text:emptyText || '没有待处理事项。'}));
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

function actionDate(ctx) {
  const state = ctx.state || (ctx.state = {});
  const today = vm.dayKey(new Date(ctx.now || Date.now()));
  const value = state.actionDate || today;
  // 只接受 YYYY-MM-DD，避免日期输入框的非法值污染页面状态。
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : today;
}
function actionDateLabel(key) {
  const d = new Date(String(key) + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return key;
  const weekday = '日一二三四五六'[d.getDay()];
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 周${weekday}`;
}
function recordsForActionDate(records, key, todayKey) {
  if (key === todayKey) return records;
  return records.flatMap(r => {
    const created = r.created ? new Date(r.created) : null;
    const createdDay = created && !Number.isNaN(created.getTime()) ? vm.dayKey(created) : null;
    const createdOnDate = createdDay === key;
    const start = vm.planStart(r), end = vm.planEnd(r);
    const startDay = start ? vm.dayKey(start) : null;
    const endDay = end ? vm.dayKey(end) : null;
    // 往日既看计划周期，也看当天新建的事项；新建事项带标记，后面单独分组。
    const inPlan = (startDay && startDay <= key && (!endDay || key <= endDay)) || (!startDay && endDay === key);
    if (!inPlan && !createdOnDate) return [];
    return [{ ...r, __createdOnActionDate: createdOnDate }];
  });
}
function actionDatePicker(ctx, key, todayKey) {
  const state = ctx.state || (ctx.state = {});
  const move = amount => {
    const d = new Date(String(key) + 'T12:00:00');
    d.setDate(d.getDate() + amount);
    state.actionDate = vm.dayKey(d);
    state.actionStatus = vm.dayKey(d) === todayKey ? 'open' : 'all';
    ctx.rerender?.();
  };
  const input = h('input', { class: 'flow-action-date-input', type: 'date', value: key, 'aria-label': '选择行动日期' });
  input.addEventListener('change', e => { state.actionDate = e.currentTarget.value || todayKey; state.actionStatus = state.actionDate === todayKey ? 'open' : 'all'; ctx.rerender?.(); });
  return h('div', { class: 'flow-action-date-picker' },
    h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-tool is-icon', type: 'button', 'aria-label': '前一天', title: '前一天', html: ACTION_ICONS.chevLeft, onClick: () => move(-1) }),
    input,
    h('button', { class: 'flow-action-date-label flow-core-text-button-compact', type: 'button', text: key === todayKey ? '今天' : actionDateLabel(key), 'aria-label': '选择日期', onClick: () => { try { input.showPicker?.(); } catch (_) { input.focus(); } } }),
    h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-tool is-icon', type: 'button', 'aria-label': '后一天', title: '后一天', html: ACTION_ICONS.chevRight, onClick: () => move(1) }),
    key !== todayKey ? h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-tool', type: 'button', text: '回到今天', onClick: () => { state.actionDate = todayKey; state.actionStatus = 'open'; ctx.rerender?.(); } }) : null);
}

function todayPane(ctx) {
  const state = ctx.state || (ctx.state = {});
  const isProject = state.actionList === 'project';
  const todayKey = vm.dayKey(new Date(ctx.now || Date.now()));
  const selectedDate = actionDate(ctx);
  const allRecords = ctx.records.filter(r => (isProject ? vm.isProject(r) : vm.isTask(r)));
  const datedRecords = recordsForActionDate(allRecords, selectedDate, todayKey);
  const counts = {};
  for (const r of datedRecords) { const st = recordStatus(r); counts[st] = (counts[st] || 0) + 1; }
  const active = state.actionStatus || (selectedDate === todayKey ? 'open' : 'all');
  const records = datedRecords.filter(r => active === 'all' ? true : active === 'open' ? !vm.isDone(r) : recordStatus(r) === active);
  const filterBar = statusFilter(ctx, { isProject, counts, active });
  const filterLabel = ['all','open'].includes(active) ? '' : (isProject ? PROJECT_FILTERS : TASK_FILTERS).find(([key]) => key === active)?.[1] || '';
  const seg = h('div', { class: 'flow-action-seg flow-panel-tabs' },
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', isProject ? '' : 'is-active'], type: 'button', text: '任务清单', onClick: () => { state.actionList = 'task'; state.actionStatus = 'open'; if (ctx.rerender) ctx.rerender(); } }),
    h('button', { class: ['flow-action-seg-button', 'flow-panel-tab', isProject ? 'is-active' : ''], type: 'button', text: '项目清单', onClick: () => { state.actionList = 'project'; state.actionStatus = 'open'; if (ctx.rerender) ctx.rerender(); } }));
  const toolbar = h('div', { class: 'flow-action-toolbar' },
    h('div', { class: 'flow-action-toolbar-start' }, seg,
      h('span', { class: 'flow-action-beta', text: '（Beta）' }),
      h('button', { class: 'flow-core-help-button flow-action-list-help', type: 'button', 'aria-label': '清单说明', title: '按状态与日期分组：逾期、进行中、待处理、待开始、未排期', html: ACTION_ICONS.help, onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('今日行动显示当前待行动事项；选择往日日期后可查看当日计划内事项及完成情况。点分组标签可折叠。') })),
    h('div', { class: 'flow-action-toolbar-date' }, actionDatePicker(ctx, selectedDate, todayKey)),
    h('div', { class: 'flow-action-toolbar-end' }));
  const quickCreate = taskQuickCreate(ctx);
  const body = h('div', { class: 'flow-action-pane-body' });
  const missed = missedReminders(ctx);
  if (missed) body.appendChild(missed);
  body.appendChild(checklist(ctx, records, { isProject, emptyText: filterLabel ? `「${filterLabel}」下没有${isProject ? '项目' : '任务'}。` : '' }));
  return h('section', { class: 'flow-report-actions-section flow-action-pane' }, quickCreate, toolbar, filterBar, body);
}

/* ---------------- 今日行动 · 顶部单行新建任务（与未来规划的新建日程对齐） ---------------- */
function taskCreateRequest(ctx, title) {
  const actions = ctx.actions || {};
  const notify = actions.notify || (() => {});
  const text = String(title || '').trim();
  if (!text) { notify('请输入任务标题'); return null; }
  if (typeof actions.createTaskTitle === 'function') {
    try {
      const ret = actions.createTaskTitle(text);
      return Promise.resolve(ret).then(() => { if (ctx.rerender) ctx.rerender(); }, err => notify((err && err.message) || '新建任务失败'));
    } catch (err) { notify((err && err.message) || '新建任务失败'); return null; }
  }
  // 宿主还没有 createTaskTitle 时的兜底：打开完整的新建任务表单
  if (typeof actions.create === 'function') actions.create('Task');
  return null;
}
function taskQuickCreate(ctx) {
  const input = h('input', { class: 'flow-action-agenda-create-input flow-action-task-create-input', type: 'text', placeholder: '新建任务：输入标题后回车', 'aria-label': '任务标题' });
  const submit = () => {
    const text = (input.value || '').trim();
    if (!text) { input.focus(); return; }
    input.value = '';
    taskCreateRequest(ctx, text);
  };
  input.addEventListener('keydown', e => {
    if (isImeEnter(e)) return;
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); input.value = ''; }
  });
  return h('div', { class: 'flow-action-log-create flow-action-task-create' },
    h('div', { class: 'flow-action-agenda-create' },
      input,
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact', type: 'button', text: '新建', onClick: submit })));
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
    if (isImeEnter(e)) return;
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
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
  // 计划开始日标「开始」、结束日标「截止」，跨天区间中间日期标「持续」；同一天开始并结束显示「开始 · 截止」。
  const byDay = new Map();
  const monthStart = new Date(base.getFullYear(), base.getMonth(), 1);
  const monthEnd = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  for (const r of records) {
    const startD = vm.planStart(r);
    const endD = vm.planEnd(r);
    if (!startD && !endD) continue;
    let from = startD || endD;
    let to = endD || startD;
    if (from > to) [from, to] = [to, from];
    let cursor = from < monthStart ? monthStart : new Date(from.getTime());
    const last = to > monthEnd ? monthEnd : to;
    while (cursor <= last) {
      const key = vm.dayKey(cursor);
      const isStart = !!startD && vm.dayKey(startD) === key;
      const isEnd = !!endD && vm.dayKey(endD) === key;
      const relation = isStart && isEnd ? 'both' : isStart ? 'start' : isEnd ? 'end' : 'span';
      const label = relation === 'both' ? '开始 · 截止' : relation === 'start' ? '开始' : relation === 'end' ? '截止' : '持续';
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push({ r, day: new Date(cursor.getTime()), relation, label });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
    }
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
    for (const { r, relation, label } of items) {
      itemsEl.appendChild(h('div', { class: 'flow-action-log-item' },
        h('div', { class: 'flow-action-log-detail' },
          h('button', { class: 'flow-action-log-title', type: 'button', text: r.name, onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(r.path) })),
        h('span', { class: `flow-object-picker-row-right is-tag is-type flow-action-log-tag is-${relation}`, 'data-relation': relation, text: label })));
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

function overviewNode(ctx, record, kind, children = []) {
  const state = ctx.state || (ctx.state = {});
  const openMap = state.actionOverviewOpen || (state.actionOverviewOpen = {});
  const key = record ? record.path : kind;
  const hasChildren = children.length > 0;
  const open = Object.prototype.hasOwnProperty.call(openMap, key) ? !!openMap[key] : kind === 'area';
  const label = kind === 'area' ? '领域' : kind === 'project' ? '项目' : '任务';
  const title = record ? record.name : '未归类';
  const titleClass = ['flow-action-map-title', !record ? 'is-unclassified-title' : ''];
  const count = kind !== 'task' || hasChildren
    ? h('span', { class: 'flow-action-map-count', text: String(children.length) })
    : null;
  const nodeClass = ['flow-action-map-node', `is-${kind}`, !record ? 'is-unclassified' : '', !hasChildren ? 'is-leaf' : ''];
  let node;
  if (hasChildren) {
    node = h('details', { class: nodeClass, 'data-key': key, 'data-name': title.toLowerCase(), open: open ? true : undefined });
    node.addEventListener('toggle', () => { openMap[key] = node.open; });
    const summary = h('summary', { class: ['flow-action-map-summary', record ? 'has-open' : ''].join(' ') },
      h('span', { class: 'flow-action-map-kind', text: label }),
      h('span', { class: titleClass, text: title }),
      count);
    node.appendChild(summary);
    if (record) {
      node.appendChild(h('button', {
        class: 'flow-action-map-open', type: 'button', title: `打开「${title}」`, 'aria-label': `打开「${title}」`, html: ACTION_ICONS.open,
        onClick: e => { e.preventDefault(); e.stopPropagation(); if (ctx.actions?.openPath) ctx.actions.openPath(record.path); },
      }));
    }
    const branch = h('div', { class: 'flow-action-map-children' });
    children.forEach(child => branch.appendChild(child));
    node.appendChild(branch);
  } else {
    node = h('div', { class: nodeClass, 'data-name': title.toLowerCase() });
    const titleEl = record
      ? h('button', { class: titleClass, type: 'button', text: title, onClick: () => { if (ctx.actions?.openPath) ctx.actions.openPath(record.path); } })
      : h('span', { class: titleClass, text: title });
    node.appendChild(h('div', { class: 'flow-action-map-summary' },
      h('span', { class: 'flow-action-map-kind', text: label }),
      titleEl,
      count));
  }
  return node;
}
function overviewPane(ctx) {
  const records = ctx.records || [];
  const areas = records.filter(vm.isArea);
  const projects = records.filter(vm.isProject);
  const tasks = records.filter(vm.isTask);
  const byRef = value => {
    const ref = String(value || '').replace(/\\.md$/, '');
    return records.find(r => r.path.replace(/\\.md$/, '') === ref || r.name === ref || r.path.endsWith('/' + ref + '.md'));
  };
  const areaProjects = new Map(areas.map(a => [a.path, []]));
  const looseProjects = [];
  projects.forEach(project => {
    const area = byRef(vm.areaOf(project));
    if (area && areaProjects.has(area.path)) areaProjects.get(area.path).push(project);
    else looseProjects.push(project);
  });
  const projectTasks = new Map(projects.map(p => [p.path, []]));
  const looseTasks = [];
  tasks.forEach(task => {
    const project = byRef(vm.projectOf(task));
    if (project && projectTasks.has(project.path)) projectTasks.get(project.path).push(task);
    else looseTasks.push(task);
  });
  const taskNode = task => overviewNode(ctx, task, 'task');
  const projectNode = project => overviewNode(ctx, project, 'project', (projectTasks.get(project.path) || []).map(taskNode));
  const roots = h('div', { class: 'flow-action-map' });
  areas.forEach(area => roots.appendChild(overviewNode(ctx, area, 'area', (areaProjects.get(area.path) || []).map(projectNode))));
  if (looseProjects.length) roots.appendChild(overviewNode(ctx, null, 'area', looseProjects.map(projectNode)));
  if (looseTasks.length) roots.appendChild(overviewNode(ctx, null, 'project', looseTasks.map(taskNode)));
  if (!areas.length && !projects.length && !tasks.length) roots.appendChild(h('div', { class: 'flow-action-empty', text: '还没有领域、项目或任务。' }));
  const state = ctx.state || (ctx.state = {});
  const openMap = state.actionOverviewOpen || (state.actionOverviewOpen = {});
  const input = h('input', {
    class: 'flow-action-map-search', type: 'search', placeholder: '搜索领域、项目或任务', 'aria-label': '搜索总览',
  });
  input.value = state.actionOverviewQuery || '';
  const setAllOpen = open => {
    const keys = Array.from(roots.querySelectorAll('details.flow-action-map-node')).map(node => node.dataset.key).filter(Boolean);
    for (const key of keys) openMap[key] = open;
    if (ctx.rerender) ctx.rerender();
  };
  const applyFilter = () => {
    const q = input.value.trim().toLowerCase();
    state.actionOverviewQuery = input.value;
    const walk = (node, ancestorMatch = false) => {
      const own = !q || String(node.dataset.name || '').includes(q);
      const forceShow = !q || ancestorMatch || own;
      let childHit = false;
      const branch = Array.from(node.children).find(el => el.classList && el.classList.contains('flow-action-map-children'));
      if (branch) {
        for (const child of Array.from(branch.children)) {
          if (child.classList && child.classList.contains('flow-action-map-node') && walk(child, forceShow)) childHit = true;
        }
      }
      const show = forceShow || childHit;
      node.hidden = !show;
      if (q && show && node.tagName === 'DETAILS') node.open = true;
      return show;
    };
    for (const node of Array.from(roots.children)) {
      if (node.classList && node.classList.contains('flow-action-map-node')) walk(node);
    }
  };
  input.addEventListener('input', applyFilter);
  const toolbar = h('div', { class: 'flow-action-map-toolbar' },
    h('div', { class: 'flow-action-map-caption', text: '领域 → 项目 → 任务' }),
    h('div', { class: 'flow-action-map-tools' },
      input,
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact', type: 'button', text: '全部展开', onClick: () => setAllOpen(true) }),
      h('button', { class: 'flow-core-button-neutral flow-core-button-compact', type: 'button', text: '全部收起', onClick: () => setAllOpen(false) })));
  if (state.actionOverviewQuery) applyFilter();
  return h('section', { class: 'flow-report-actions-overview-section flow-action-pane' }, toolbar, roots);
}

function render(root, ctx, opts = {}) {
  const state = ctx.state || (ctx.state = {});
  const raw = state.actionTab || opts.tab || ctx.tab || 'list';
  const tab = TABS.some(t => t[0] === raw) ? raw : 'list';
  track('view:action:' + tab);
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
  if (tab === 'overview') cards.appendChild(overviewPane(ctx));
  else if (tab === 'list') cards.appendChild(todayPane(ctx));
  else if (tab === 'calendar') cards.appendChild(calendarPane(ctx));
  else cards.appendChild(readingPane(ctx));
  panel.appendChild(cards);
  body.appendChild(panel);
  view.appendChild(body);
}

module.exports = { render, TABS };
