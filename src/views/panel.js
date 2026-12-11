'use strict';
/*
 * 「FLO.W 面板」视图（右侧抽屉 / 侧边栏），6 个页签：
 *   动作 dock | 速记 capture | 收藏 recent | 创作 creation | 专注 focus | 打卡 checkin
 * 结构与类名照抄 demo（design/dom/panel-*.html），样式来自 src/styles/imported.css。
 */
const { h, svg, surface, fmtNum, dateCN, shortMD, dayKey, pad2, weekdayCN } = require('../ui/dom');
const vm = require('../ui/vm');
const ACTIONS_DATA = require('./panel/actions-data.json');

const TABS = [
  ['dock', '动作'],
  ['capture', '速记'],
  ['recent', '收藏'],
  ['creation', '创作'],
  ['focus', '专注'],
  ['checkin', '打卡'],
];
const SLOT_CLASS = {
  dock: 'flow-core-action-dock-view flow-unified-panel-surface-shell',
  capture: 'flow-quick-capture-view-shell flow-unified-panel-surface-shell',
  recent: 'flow-recent-view flow-unified-panel-surface-shell',
  creation: 'flow-creation-view flow-unified-panel-surface-shell',
  focus: 'flow-focus-view',
  checkin: 'flow-checkin-view',
};
const ICON = {
  chevronDown: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"></path></svg>',
  chevronLeft: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"></path></svg>',
  chevronRight: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"></path></svg>',
  refresh: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7"></path><path d="M21 4v6h-6"></path></svg>',
  expand: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"></path></svg>',
  send: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m22 2-7 20-4-9-9-4Z"></path><path d="M22 2 11 13"></path></svg>',
  calendar: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"></path></svg>',
  popout: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 9V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"></path><rect width="10" height="7" x="12" y="13" rx="2"></rect></svg>',
  random: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m18 14 4 4-4 4"></path><path d="m18 2 4 4-4 4"></path><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"></path><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"></path><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"></path></svg>',
  collapseAll: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m7 20 5-5 5 5"></path><path d="m7 4 5 5 5-5"></path></svg>',
  shield: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
};

const btnIcon = (markup, cls, label, onClick) => h('button', { class: cls, type: 'button', 'aria-label': label, title: label, html: markup, onClick });

// ---------------------------------------------------------------------------
// 动作 dock
// ---------------------------------------------------------------------------
function actionHandler(ctx, id) {
  const a = ctx.actions || {};
  const current = ctx.current;
  const openView = (name) => a.openView && a.openView(name);
  const notify = (t) => a.notify && a.notify(t);
  switch (id) {
    case 'open-report': return openView('report');
    case 'open-action-page': return openView('action');
    case 'open-core-settings': return a.openSettings && a.openSettings();
    case 'toggle-appearance': return a.toggleTheme ? a.toggleTheme() : notify('切换明暗主题');
    case 'close-unified-panel': return a.close && a.close();
    case 'complete-flow-object': return current ? a.complete && a.complete(current.path) : notify('请先打开任务/项目笔记');
    case 'set-reminder': return a.schedule ? a.schedule(current && current.path) : notify('排期');
    case 'pick-theme-color': return a.pickTheme ? a.pickTheme() : notify('主题色');
    case 'create-task': return a.create && a.create('Task');
    case 'create-project': return a.create && a.create('Project');
    case 'create-note': return a.create && a.create('Note');
    case 'create-area': return a.create && a.create('Area');
    case 'create-info': return a.create && a.create('Info');
    case 'create-base': return a.createBase && a.createBase();
    case 'create-canvas': return a.createCanvas && a.createCanvas();
    case 'insert-relation-note': case 'insert-relation-task': case 'insert-relation-project': case 'insert-relation-area': case 'insert-relation-clip':
      return notify('添加关联：' + id.replace('insert-relation-', ''));
    case 'copy-current-page-link': case 'copy-current-page-path': return notify('已复制');
    case 'open-today-daily': case 'open-today-note': return a.openToday && a.openToday();
    default: return notify('动作：' + id);
  }
}

function actionDock(ctx) {
  const state = ctx.state || (ctx.state = {});
  const groupId = state.actionGroup || 'common';
  const tabs = h('div', { class: 'flow-core-action-dock-tabs flow-panel-tabs' },
    ACTIONS_DATA.tabs.map(t => h('button', {
      class: ['flow-core-action-dock-tab', 'flow-panel-tab', t.id === groupId ? 'is-active' : ''],
      type: 'button', 'data-group-id': t.id, text: t.label,
      onClick: () => { state.actionGroup = t.id; if (ctx.rerender) ctx.rerender(); },
    })));
  const groupIndex = Math.max(0, ACTIONS_DATA.groups.findIndex((g, i) => ACTIONS_DATA.tabs[i] && ACTIONS_DATA.tabs[i].id === groupId));
  const group = ACTIONS_DATA.groups[groupIndex] || ACTIONS_DATA.groups[0];
  const body = h('div', { class: 'flow-core-action-dock-group-body' });
  for (const item of group.items) {
    if (item.type === 'title') {
      body.appendChild(h('div', { class: 'flow-core-action-dock-subgroup-title flow-title-4' },
        h('span', { text: item.text }),
        item.badge ? h('span', { class: 'flow-core-action-dock-subgroup-badge', text: item.badge }) : null));
    } else if (item.type === 'divider') {
      body.appendChild(h('div', { class: 'flow-core-action-dock-subgroup-divider' }));
    } else if (item.type === 'current') {
      const name = ctx.current ? ctx.current.name : '未打开文档';
      const typeLabel = ctx.current ? ({ Task: '任务', Project: '项目', Note: '笔记', Area: '领域', Info: '剪藏' }[ctx.current.type] || '文档') : '文档';
      body.appendChild(h('section', { class: 'flow-core-action-dock-current-object flow-card is-fill is-compact' },
        h('span', { class: 'flow-core-action-dock-current-label', text: '当前对象' }),
        h('strong', { class: 'flow-core-action-dock-current-name', text: name }),
        h('span', { class: 'flow-core-action-dock-current-type', text: typeLabel })));
    } else if (item.type === 'strip') {
      const strip = h('div', { class: 'flow-core-action-dock-strip' },
        item.commands.map(c => h('button', {
          class: 'flow-core-action-dock-command', type: 'button', 'aria-label': c.label, 'data-action-id': c.id,
          onClick: () => actionHandler(ctx, c.id),
        }, h('span', { class: 'flow-core-action-dock-command-icon', html: c.icon }), h('span', { class: 'flow-core-action-dock-command-label', text: c.label }))));
      body.appendChild(h('div', { class: 'flow-core-action-dock-strip-wrap' }, strip));
    }
  }
  return h('section', { class: 'flow-core-action-dock-panel flow-panel-surface', 'aria-label': 'FLO.W Core 动作' }, tabs,
    h('div', { class: 'flow-core-action-dock-group-content' }, body));
}

// ---------------------------------------------------------------------------
// 速记 capture
// ---------------------------------------------------------------------------
function monthGrid(date) {
  // 6 行 × 7 天（周一开始）；紧凑模式只保留所选日期所在周和上一周（is-off-window 由 CSS 隐藏）
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const selectedWeek = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  selectedWeek.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  const prevWeek = new Date(selectedWeek);
  prevWeek.setDate(selectedWeek.getDate() - 7);
  const cells = [];
  for (let w = 0; w < 6; w++) {
    const weekStart = new Date(start);
    weekStart.setDate(start.getDate() + w * 7);
    const offWindow = weekStart.getTime() !== selectedWeek.getTime() && weekStart.getTime() !== prevWeek.getTime();
    const weekNo = (() => {
      const t = new Date(weekStart);
      t.setDate(t.getDate() + 3);
      const firstThu = new Date(t.getFullYear(), 0, 4);
      return Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getDay() + 6) % 7)) / 7) + 1;
    })();
    cells.push(h('button', { class: ['flow-quick-capture-calendar-week-number', offWindow ? 'is-off-window' : ''], type: 'button', text: String(weekNo) }));
    for (let d = 0; d < 7; d++) {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + d);
      const outside = day.getMonth() !== date.getMonth();
      const cls = ['flow-quick-capture-calendar-day'];
      if (outside) cls.push('is-outside-month');
      if (dayKey(day) === dayKey(new Date())) cls.push('is-today');
      if (offWindow) cls.push('is-off-window');
      cells.push(h('button', { class: cls.join(' '), type: 'button' },
        h('span', { class: 'flow-quick-capture-calendar-day-number', text: String(day.getDate()) })));
    }
  }
  return cells;
}

function capturePanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const selected = state.captureDate ? new Date(state.captureDate + 'T12:00:00') : new Date(ctx.now);
  const selectedKey = dayKey(selected);
  const captures = (ctx.app.captures || []).filter(c => c.date === selectedKey);
  const heading = `${selected.getMonth() + 1}月${selected.getDate()}日`;
  const controls = h('div', { class: 'flow-quick-capture-calendar-controls' },
    h('button', { class: 'flow-quick-capture-calendar-today flow-core-text-button', type: 'button', text: '今天', onClick: () => { state.captureDate = dayKey(new Date()); if (ctx.rerender) ctx.rerender(); } }),
    btnIcon(ICON.refresh, 'flow-quick-capture-calendar-refresh flow-core-icon-button', '刷新', () => ctx.rerender && ctx.rerender()),
    btnIcon(ICON.chevronLeft, 'flow-quick-capture-calendar-nav flow-core-icon-button', '上一天', () => { const d = new Date(selected); d.setDate(d.getDate() - 1); state.captureDate = dayKey(d); if (ctx.rerender) ctx.rerender(); }),
    btnIcon(ICON.chevronRight, 'flow-quick-capture-calendar-nav flow-core-icon-button', '下一天', () => { const d = new Date(selected); d.setDate(d.getDate() + 1); state.captureDate = dayKey(d); if (ctx.rerender) ctx.rerender(); }));
  const header = h('div', { class: 'flow-quick-capture-calendar-header' },
    h('div', { class: 'flow-quick-capture-calendar-heading flow-title-1', text: heading }), controls);
  const frozen = h('div', { class: 'flow-quick-capture-frozen-host' }, h('div', { class: 'flow-quick-capture-frozen-calendar' }, header));

  const subrow = h('div', { class: 'flow-quick-capture-calendar-subrow' },
    h('button', { class: 'flow-quick-capture-calendar-entry is-year', type: 'button' }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: String(selected.getFullYear()) })),
    h('button', { class: 'flow-quick-capture-calendar-entry is-quarter', type: 'button' }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: 'Q' + (Math.floor(selected.getMonth() / 3) + 1) })),
    h('button', { class: 'flow-quick-capture-calendar-entry is-month', type: 'button' }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: (selected.getMonth() + 1) + '月' })),
    h('button', { class: 'flow-quick-capture-calendar-entry is-week', type: 'button' }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: '第 ' + Math.ceil((((selected - new Date(selected.getFullYear(), 0, 1)) / 86400000) + new Date(selected.getFullYear(), 0, 1).getDay() + 1) / 7) + ' 周' })));
  const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
  const grid = h('div', { class: 'flow-quick-capture-calendar-grid' },
    h('div', { class: 'flow-quick-capture-calendar-corner', text: '周' }),
    weekdays.map(w => h('div', { class: 'flow-quick-capture-calendar-weekday', text: w })),
    monthGrid(selected));
  const calCard = h('div', { class: 'flow-quick-capture-calendar flow-card is-frame' }, header, subrow, grid);

  // 近 12 周热力
  const heatDays = [];
  for (let i = 83; i >= 0; i--) heatDays.push(new Date(ctx.now.getTime() - i * 86400000));
  const perDay = new Map();
  for (const c of ctx.app.captures || []) perDay.set(c.date, (perDay.get(c.date) || 0) + 1);
  const maxCount = Math.max(1, ...perDay.values());
  const months = h('div', { class: 'flow-quick-capture-wide-heat-months' }, heatDays.filter((_, i) => i % 7 === 0).map(d => h('span', { text: (d.getMonth() + 1) + '月' })));
  const heat = h('div', { class: 'flow-quick-capture-wide-heat' }, heatDays.map(d => {
    const count = perDay.get(dayKey(d)) || 0;
    const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / maxCount) * 4));
    return h('div', { class: `flow-quick-capture-wide-heat-cell flow-heat-cell is-heat-${level} is-level-${level}`, title: `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${count} 条速记` });
  }));
  const wideCard = h('div', { class: 'flow-quick-capture-wide-card flow-card is-frame' },
    h('div', { class: 'flow-quick-capture-wide-card-head' },
      h('div', { class: 'flow-quick-capture-wide-card-title flow-title-3', text: '近 12 周' }),
      h('div', { class: 'flow-quick-capture-wide-card-meta', text: `记录 ${fmtNum(ctx.app.captures.length)} 条` })),
    months, heat);
  const side = h('div', { class: 'flow-quick-capture-col-side' }, calCard,
    h('div', { class: 'flow-quick-capture-wide-side' }, wideCard));

  // 输入区
  const input = h('textarea', { class: 'flow-quick-capture-input', 'aria-label': 'FLO.W 快速捕捉', placeholder: '现在的想法是...', rows: '2' });
  const submit = () => {
    const text = (input.value || '').trim();
    if (!text) return;
    input.value = '';
    if (ctx.actions && ctx.actions.capture) return Promise.resolve(ctx.actions.capture(text)).then(() => ctx.rerender && ctx.rerender());
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  const composer = h('div', { class: 'flow-quick-capture-composer' }, input,
    h('button', { class: 'flow-quick-capture-input-expand', type: 'button', 'aria-label': '展开速记输入框', title: '展开速记输入框', html: ICON.expand }),
    h('div', { class: 'flow-quick-capture-input-hint' }, '⏎ 记录 · ', h('button', { class: 'flow-quick-capture-newline flow-core-text-button', type: 'button', 'aria-label': '插入换行', text: '⇧⏎ 换行' })),
    h('div', { class: 'flow-quick-capture-input-actions' },
      btnIcon(ICON.popout, 'flow-quick-capture-icon-button flow-quick-capture-popout-button flow-core-icon-button', '弹出速记小窗', () => ctx.actions && ctx.actions.popout && ctx.actions.popout('capture')),
      btnIcon(ICON.calendar, 'flow-quick-capture-icon-button flow-core-icon-button', '打开今日日笔记', () => ctx.actions && ctx.actions.openToday && ctx.actions.openToday()),
      btnIcon(ICON.send, 'flow-quick-capture-icon-button flow-quick-capture-submit flow-core-icon-button', '提交快速捕捉', submit)));

  // 列表
  const list = h('div', { class: 'flow-quick-capture-list' });
  list.appendChild(h('div', { class: 'flow-quick-capture-list-status' },
    h('div', { class: 'flow-quick-capture-timeline-status', text: `今天 · ${(ctx.app.captures || []).filter(c => c.date === dayKey(new Date())).length} 条` }),
    h('div', { class: 'flow-quick-capture-timeline-actions' },
      btnIcon(ICON.random, 'flow-quick-capture-timeline-random flow-core-icon-button', '随机浏览', () => ctx.actions && ctx.actions.notify && ctx.actions.notify('随机浏览历史速记')),
      btnIcon(ICON.collapseAll, 'flow-quick-capture-timeline-collapse-all flow-core-icon-button', '折叠全部', () => {}),
      btnIcon(ICON.refresh, 'flow-quick-capture-timeline-refresh flow-core-icon-button', '刷新', () => ctx.rerender && ctx.rerender()))));
  const groups = new Map();
  for (const c of (ctx.app.captures || []).slice(0, 200)) {
    if (!groups.has(c.date)) groups.set(c.date, []);
    groups.get(c.date).push(c);
  }
  const today = dayKey(new Date());
  for (const [date, items] of [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8)) {
    const d = new Date(date + 'T12:00:00');
    const diff = vm.daysBetween(d, new Date());
    const label = date === today ? '今天' : diff === 1 ? '昨天' : diff <= 7 ? `${diff} 天前` : date;
    const grp = h('div', { class: ['flow-quick-capture-timeline-group', date === today ? 'is-today' : ''], 'data-flow-capture-date': date },
      h('button', { class: 'flow-quick-capture-timeline-date flow-quick-capture-timeline-date-toggle', type: 'button', 'aria-expanded': 'true' },
        h('div', { class: 'flow-quick-capture-timeline-date-main-wrap' },
          h('span', { class: 'flow-quick-capture-timeline-date-icon', html: ICON.chevronDown }),
          h('div', { class: 'flow-quick-capture-timeline-date-main', text: `${label} ${date}` })),
        h('div', { class: 'flow-quick-capture-timeline-date-meta', text: `周${weekdayCN(d)} · ${items.length} 条` })));
    for (const c of items) {
      grp.appendChild(h('div', { class: 'flow-quick-capture-card', 'data-flow-capture-id': c.id },
        h('div', { class: 'flow-quick-capture-card-meta' },
          h('div', { class: 'flow-quick-capture-card-time', text: c.time }),
          h('div', { class: 'flow-quick-capture-card-actions' },
            h('button', { class: 'flow-quick-capture-card-action flow-quick-capture-card-convert flow-core-text-button', type: 'button', 'aria-label': '转化', text: '转化', onClick: () => ctx.actions && ctx.actions.convertCapture && ctx.actions.convertCapture(c, 'Note') }),
            h('button', { class: 'flow-quick-capture-card-action flow-quick-capture-card-copy flow-core-text-button', type: 'button', 'aria-label': '复制', text: '复制', onClick: () => { try { navigator.clipboard.writeText(c.text); } catch (_) {} } }),
            h('button', { class: 'flow-quick-capture-card-action flow-quick-capture-card-delete flow-core-text-button flow-core-text-button-danger', type: 'button', 'aria-label': '删除', text: '删除', onClick: () => ctx.actions && ctx.actions.deleteCapture && ctx.actions.deleteCapture(c) }))),
        h('div', { class: 'flow-quick-capture-card-bubble flow-quick-capture-card-content' },
          h('button', { class: 'flow-quick-capture-card-text', type: 'button', text: c.text }))));
    }
    list.appendChild(grp);
  }
  if (!groups.size) list.appendChild(h('div', { class: 'flow-quick-capture-empty', text: '今天还没有快速捕捉。输入后会在这里按时间展示' }));
  list.appendChild(h('div', { class: 'flow-quick-capture-timeline-footer' }));

  const main = h('div', { class: 'flow-quick-capture-main' }, side,
    h('div', { class: 'flow-quick-capture-col-main' }, composer, list));
  const view = h('div', { class: 'flow-unified-panel-surface flow-quick-capture-view is-calendar-compact' },
    frozen, h('div', { class: 'flow-quick-capture-scroll' }, main));
  return view;
}

// ---------------------------------------------------------------------------
// 收藏 / 最近打开
// ---------------------------------------------------------------------------
function recentPanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const sub = state.recentTab || '收藏';
  const items = sub === '收藏' ? (ctx.app.favorites || []) : (ctx.app.recent || []);
  const tabs = h('div', { class: 'flow-favorites-subtabs flow-panel-tabs' },
    ['收藏', '最近打开'].map(t => h('button', {
      class: ['flow-favorites-subtab', 'flow-panel-tab', t === sub ? 'is-active' : ''], type: 'button', text: t,
      onClick: () => { state.recentTab = t; if (ctx.rerender) ctx.rerender(); },
    })));
  const list = h('div', { class: 'flow-recent-files-list' },
    items.slice(0, 30).map(it => h('div', { class: 'flow-recent-file-row', role: 'button', tabindex: '0', onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(it.path) },
      h('span', { class: 'flow-recent-file-icon', html: ICON.shield }),
      h('span', { class: 'flow-recent-file-title', text: String(it.path || '').replace(/^.*\//, '').replace(/\.md$/, '') }))));
  if (!items.length) list.appendChild(h('div', { class: 'flow-empty', text: sub === '收藏' ? '还没有收藏的文档' : '还没有最近打开的文档' }));
  return h('div', { class: 'flow-unified-panel-surface flow-recent-panel flow-panel-surface' }, tabs,
    h('div', { class: 'flow-favorites-hairline' }), h('div', { class: 'flow-recent-files-scroll' }, list));
}

// ---------------------------------------------------------------------------
// 创作
// ---------------------------------------------------------------------------
function creationPanel(ctx) {
  const cards = [
    ['AI 写作', '从一段速记扩写成完整笔记', 'sparkles'],
    ['本月回顾', '把这个月的日笔记收拢成一篇回顾', 'book-open'],
    ['随机漫游', '随机打开一篇旧笔记做回顾', 'shuffle'],
  ];
  return h('div', { class: 'flow-unified-panel-surface flow-creation-panel flow-panel-surface' },
    h('div', { class: 'flow-creation-subtabs' },
      h('div', { class: 'flow-creation-subtab-list flow-panel-tabs' },
        h('button', { class: 'flow-creation-subtab flow-panel-tab is-active', type: 'button', text: '开始写' }))),
    h('div', { class: 'flow-creation-hairline' }),
    h('div', { class: 'flow-creation-content' },
      h('div', { class: 'flow-creation-sub-slot' },
        cards.map(([title, desc]) => h('button', {
          class: 'flow-creation-card flow-card is-frame', type: 'button',
          onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify(title),
        }, h('span', { class: 'flow-creation-card-title', text: title }), h('span', { class: 'flow-creation-card-sub', text: desc }))))));
}

// ---------------------------------------------------------------------------
// 专注
// ---------------------------------------------------------------------------
function focusPanel(ctx) {
  const timer = ctx.app.timer;
  const remaining = timer ? Math.max(0, Math.round((timer.remainingMs - (timer.status === 'running' ? Date.now() - timer.startedAt : 0)) / 1000)) : (ctx.settings.focusMinutes || 25) * 60;
  const mm = Math.floor(remaining / 60), ss = remaining % 60;
  const sessions = (ctx.app.focusSessions || []).slice(-30);
  const minutes = sessions.reduce((a, s) => a + Math.round((s.seconds || 0) / 60), 0);
  const r = 54, c = 2 * Math.PI * r;
  const progress = timer ? (timer.durationMs - remaining * 1000) / timer.durationMs : 0;
  const dial = h('div', { class: 'flow-focus-dial-wrap' },
    h('div', { class: 'flow-focus-dial' },
      svg(`<svg viewBox="0 0 140 140"><circle class="flow-focus-dial-track" cx="70" cy="70" r="${r}" fill="none"></circle><circle class="flow-focus-dial-arc" cx="70" cy="70" r="${r}" fill="none" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - progress)}" transform="rotate(-90 70 70)"></circle></svg>`),
      h('div', { class: 'flow-focus-dial-center' },
        h('div', { class: 'flow-focus-dial-time', text: `${pad2(mm)}:${pad2(ss)}` }),
        h('div', { class: 'flow-focus-dial-sub', text: timer ? (timer.status === 'running' ? '专注中' : '已暂停') : '准备开始' }))));
  const controls = h('div', { class: 'flow-focus-controls' },
    timer
      ? h('button', { class: 'flow-focus-button', type: 'button', text: timer.status === 'running' ? '暂停' : '继续', onClick: () => ctx.actions && ctx.actions.focusToggle && ctx.actions.focusToggle() })
      : h('button', { class: 'flow-focus-button', type: 'button', text: '开始专注', onClick: () => ctx.actions && ctx.actions.focusStart && ctx.actions.focusStart() }),
    timer ? h('button', { class: 'flow-focus-button', type: 'button', text: '结束', onClick: () => ctx.actions && ctx.actions.focusFinish && ctx.actions.focusFinish() }) : null);
  const recent = h('div', { class: 'flow-focus-recent' });
  for (const s0 of sessions.slice(-6).reverse()) {
    recent.appendChild(h('div', { class: 'flow-focus-recent-row' },
      h('span', { class: 'flow-focus-recent-time', text: new Date(s0.start).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) }),
      h('span', { class: 'flow-focus-recent-duration', text: Math.round((s0.seconds || 0) / 60) + ' 分钟' }),
      h('span', { class: 'flow-focus-recent-outcome', text: s0.status === 'completed' ? '完成' : '中断' })));
  }
  const widgets = h('div', { class: 'flow-focus-summary-widgets' },
    h('div', { class: 'flow-focus-summary-widget' }, h('span', { text: '累计分钟' }), h('b', { text: fmtNum(minutes) })),
    h('div', { class: 'flow-focus-summary-widget' }, h('span', { text: '次数' }), h('b', { text: fmtNum(sessions.length) })));
  const secondary = h('div', { class: 'flow-focus-secondary' },
    h('div', { class: 'flow-focus-summary' }, widgets,
      h('div', { class: 'flow-focus-records-section' },
        h('div', { class: 'flow-focus-module-head' }, h('div', { class: 'flow-focus-module-title', text: '最近记录' })),
        recent)));
  return h('div', { class: 'flow-focus-panel' },
    h('div', { class: 'flow-focus-layout' },
      h('div', { class: 'flow-focus-primary' },
        h('div', { class: 'flow-focus-status-line' }, h('span', { class: 'flow-focus-status-word', text: timer ? '进行中' : '待开始' })),
        dial, controls,
        h('div', { class: 'flow-focus-doc-line', text: ctx.current ? ctx.current.name : '未打开文档' })),
      secondary));
}

// ---------------------------------------------------------------------------
// 打卡
// ---------------------------------------------------------------------------
function checkinPanel(ctx) {
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const checks = ctx.app.checks || {};
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(new Date(ctx.now.getTime() - i * 86400000));
  const head = h('div', { class: 'flow-checkin-grid-head' },
    h('span', { class: 'flow-checkin-grid-name', text: '习惯' }),
    days.map(d => h('span', { class: 'flow-checkin-week-label', text: `${d.getMonth() + 1}/${d.getDate()}` })));
  const rows = habits.map(habit => h('div', { class: 'flow-checkin-grid-row' },
    h('span', { class: 'flow-checkin-grid-name', text: habit.name }),
    days.map(d => {
      const key = habit.id + '|' + dayKey(d);
      const on = checks[key] && checks[key].checked;
      const isToday = dayKey(d) === dayKey(new Date());
      return h('button', { class: ['flow-checkin-cell', on ? 'is-on' : '', isToday ? 'is-today' : ''], type: 'button', 'aria-label': habit.name + ' ' + dayKey(d), onClick: () => ctx.actions && ctx.actions.setHabit && ctx.actions.setHabit(habit.id, dayKey(d), !on) });
    })));
  const doneToday = habits.filter(x => checks[x.id + '|' + dayKey(new Date())] && checks[x.id + '|' + dayKey(new Date())].checked).length;
  return h('div', { class: 'flow-checkin-panel' },
    h('div', { class: 'flow-checkin-layout' },
      h('div', { class: 'flow-checkin-primary-col' },
        h('div', { class: 'flow-checkin-view-head' },
          h('div', { class: 'flow-checkin-stats-title', text: '本周打卡' }),
          h('div', { class: 'flow-checkin-stats-scope', text: `今天完成 ${doneToday} / ${habits.length} 项` })),
        h('div', { class: 'flow-checkin-grid' }, head, rows),
        h('div', { class: 'flow-checkin-journal-zone' },
          h('button', { class: 'flow-checkin-journal-write', type: 'button', text: '写今天的日笔记', onClick: () => ctx.actions && ctx.actions.openToday && ctx.actions.openToday() })))));
}

// ---------------------------------------------------------------------------
// shell
// ---------------------------------------------------------------------------
function render(root, ctx, opts = {}) {
  const state = ctx.state || (ctx.state = {});
  const LABELS = { 动作: 'dock', 速记: 'capture', 收藏: 'recent', 创作: 'creation', 专注: 'focus', 打卡: 'checkin' };
  const rawTab = state.tab || opts.tab || ctx.tab || 'dock';
  const tab = TABS.some(t => t[0] === rawTab) ? rawTab : (LABELS[rawTab] || 'dock');
  root.textContent = '';
  const leaf = surface(root, ctx, 'flow-core-unified-panel');
  const views = {
    dock: () => actionDock(ctx),
    capture: () => capturePanel(ctx),
    recent: () => recentPanel(ctx),
    creation: () => creationPanel(ctx),
    focus: () => focusPanel(ctx),
    checkin: () => checkinPanel(ctx),
  };
  const tabButtons = TABS.map(([id, label]) => h('button', {
    class: ['flow-unified-panel-tab', id === tab ? 'is-active' : ''],
    'data-flow-unified-tab': id,
    role: 'tab',
    'aria-selected': id === tab ? 'true' : 'false',
    type: 'button',
    onClick: () => { state.tab = id; if (ctx.rerender) ctx.rerender(); else render(root, ctx, Object.assign({}, opts, { tab: id })); },
  }, h('span', { class: 'flow-unified-panel-tab-label', text: label })));
  const tabList = h('div', { class: 'flow-unified-panel-tabs', role: 'tablist', 'aria-label': 'FLO.W 面板切换' }, tabButtons);
  const tabRow = h('div', { class: 'flow-unified-panel-tabrow' }, tabList);
  const switcher = h('div', { class: 'flow-unified-panel-switcher' }, tabRow, h('div', { class: 'flow-unified-panel-hairline' }));
  const content = h('div', { class: 'flow-unified-panel-content' });
  for (const [id] of TABS) {
    const slot = h('div', { class: 'flow-unified-panel-slot ' + SLOT_CLASS[id], style: id === tab ? null : 'display:none' });
    slot.appendChild(id === tab ? views[id]() : h('div'));
    content.appendChild(slot);
  }
  const shell = h('div', { class: 'view-content flow-unified-panel obs-view-content' }, switcher, content);
  leaf.appendChild(shell);
}

module.exports = { render, TABS };
