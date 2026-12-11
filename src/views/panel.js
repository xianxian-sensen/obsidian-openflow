'use strict';
/*
 * 「FLO.W 面板」视图（右侧抽屉 / 侧边栏），6 个页签：
 *   动作 dock | 速记 capture | 收藏 recent | 创作 creation | 专注 focus | 打卡 checkin
 * 结构与类名照抄 demo（design/dom/panel-*.html），样式来自 src/styles/imported.css。
 */
const { h, svg, surface, fmtNum, dateCN, shortMD, dayKey, pad2, weekdayCN } = require('../ui/dom');
const vm = require('../ui/vm');
const M = require('../model');
const ACTIONS_DATA = require('./panel/actions-data.json');

const TABS = [
  ['dock', '动作'],
  ['capture', '速记'],
  ['recent', '收藏'],
  ['creation', '创作'],
  ['river', '河流'],
  ['checkin', '打卡'],
];
const SLOT_CLASS = {
  dock: 'flow-core-action-dock-view flow-unified-panel-surface-shell',
  capture: 'flow-quick-capture-view-shell flow-unified-panel-surface-shell',
  recent: 'flow-recent-view flow-unified-panel-surface-shell',
  creation: 'flow-creation-view flow-unified-panel-surface-shell',
  river: 'flow-river-view flow-unified-panel-surface-shell',
  checkin: 'flow-checkin-view',
};
const ICON = {
  chevronDown: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"></path></svg>',
  chevronUp: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"></path></svg>',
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
  fileText: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"></path><path d="M14 2v4a2 2 0 0 0 2 2h4"></path><path d="M10 9H8"></path><path d="M16 13H8"></path><path d="M16 17H8"></path></svg>',
};

const btnIcon = (markup, cls, label, onClick) => h('button', { class: cls, type: 'button', 'aria-label': label, title: label, html: markup, onClick });

// ---------------------------------------------------------------------------
// 视图内模态（转化速记 / 管理打卡目标）
// 结构照抄 demo：.modal-container > .modal-bg + .modal.flow-core-modal > 关闭钮 +
// .modal-title + .modal-content + .modal-button-container
// ---------------------------------------------------------------------------
function mountDialog(ctx, opts) {
  const root = ctx.__panelRoot;
  const close = () => {
    if (dialogEl && dialogEl.parentElement) dialogEl.parentElement.removeChild(dialogEl);
    try { document.removeEventListener('keydown', onKey); } catch (_) {}
    if (typeof opts.onClose === 'function') opts.onClose();
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const bg = h('div', { class: 'modal-bg', onClick: close });
  const box = h('div', {
    class: 'modal flow-core-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title, tabindex: '-1',
  },
    h('button', { class: 'modal-close-button', type: 'button', 'aria-label': '关闭', html: '<svg class="svg-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"></path></svg>', onClick: close }),
    h('div', { class: 'modal-title', text: opts.title }),
    h('div', { class: 'modal-content' },
      opts.desc ? h('p', { style: { margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 'var(--flow-font-small,12px)', lineHeight: '1.6' }, text: opts.desc }) : null,
      ...(opts.content || []),
      opts.buttons && opts.buttons.length ? h('div', { class: 'modal-button-container' }, opts.buttons) : null));
  const dialogEl = h('div', { class: 'modal-container' }, bg, box);
  if (!root) return { close: () => {}, el: null };
  root.appendChild(dialogEl);
  try { document.addEventListener('keydown', onKey); } catch (_) {}
  try { box.focus(); } catch (_) {}
  return { close, el: dialogEl };
}

const CONVERT_TYPES = [['Note', '笔记'], ['Task', '任务'], ['Project', '项目']];

/** 「转化这条速记」：类型选择 + 可编辑标题（demo: 转化这条速记）。 */
function openConvertDialog(ctx, capture) {
  const notify = t => ctx.actions && ctx.actions.notify && ctx.actions.notify(t);
  if (!(ctx.actions && ctx.actions.convertCapture)) { notify('当前版本不支持转化速记'); return; }
  const firstLine = String(capture.text || '').split('\n')[0].slice(0, 65);
  const titleInput = h('input', { class: 'flow-input', 'aria-label': '转化标题', value: firstLine });
  const label = h('label', { style: { display: 'flex', flexDirection: 'column', gap: '6px', margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 'var(--flow-font-small,12px)' } },
    h('span', { text: '标题' }), titleInput);
  const buttons = CONVERT_TYPES.map(([type, labelText]) => h('button', {
    class: 'flow-core-button-normal', type: 'button', text: labelText,
    onClick: () => {
      const title = (titleInput.value || '').trim() || firstLine;
      Promise.resolve(ctx.actions.convertCapture(capture, type, title)).then(() => {
        dlg.close();
        notify(`已转化为${labelText}「${title}」`);
        if (ctx.rerender) return ctx.rerender();
      }).catch(err => notify((err && err.message) || '转化失败'));
    },
  }));
  const dlg = mountDialog(ctx, {
    title: '转化这条速记',
    desc: '选择要创建的对象类型。速记会写进新对象正文的「来自速记」引用。',
    content: [label],
    buttons,
  });
}

/** 「管理打卡目标」：使用中 / 已归档清单（demo 同款模态，真实库可归档/恢复）。 */
function openHabitDialog(ctx) {
  const notify = t => ctx.actions && ctx.actions.notify && ctx.actions.notify(t);
  const habits = ctx.app.habits || [];
  const active = habits.filter(x => !x.archived);
  const archived = habits.filter(x => x.archived);
  const archive = (habit, next) => {
    const action = next ? (ctx.actions.restoreHabit || ctx.actions.archiveHabit) : (ctx.actions.archiveHabit || ctx.actions.restoreHabit);
    if (typeof action === 'function') {
      Promise.resolve(action(habit.id, next)).then(() => { dlg.close(); openHabitDialog(ctx); if (ctx.rerender) return ctx.rerender(); });
      return;
    }
    notify(next ? '恢复打卡目标需要在设置里管理（已打开设置 → OpenFlow）' : '归档打卡目标需要在设置里管理（已打开设置 → OpenFlow）');
    if (ctx.actions.openSettings) ctx.actions.openSettings();
  };
  const row = (habit, isArchived) => h('div', { class: 'flow-checkin-manage-row', 'data-habit-id': habit.id },
    h('span', { class: 'flow-checkin-manage-grip', text: '⋮⋮' }),
    h('span', { class: 'flow-checkin-manage-name', text: habit.name }),
    h('span', { class: 'flow-checkin-manage-area', text: isArchived ? '已归档' : '使用中' }),
    h('div', { class: 'flow-checkin-manage-actions' },
      h('button', {
        class: 'flow-checkin-manage-action flow-core-text-button', type: 'button', text: isArchived ? '恢复' : '归档',
        onClick: () => archive(habit, isArchived),
      })));
  const dlg = mountDialog(ctx, {
    title: '管理打卡目标',
    desc: `当前共 ${habits.length} 个打卡目标（${active.length} 个使用中 · ${archived.length} 个已归档）。完整库中可新建、排序或归档打卡目标。`,
    content: [
      h('div', { class: 'flow-checkin-manage-list' }, active.map(x => row(x, false))),
      archived.length
        ? h('div', { class: 'flow-checkin-manage-archive' },
          h('div', { class: 'flow-checkin-manage-archive-summary', text: `已归档 ${archived.length} 个` }),
          h('div', { class: 'flow-checkin-manage-archive-list' }, archived.map(x => row(x, true))))
        : null,
    ],
    buttons: [
      h('button', { class: 'flow-core-button-normal', type: 'button', text: '打开设置', onClick: () => { dlg.close(); if (ctx.actions.openSettings) ctx.actions.openSettings(); } }),
      h('button', { class: 'flow-core-button-primary mod-cta', type: 'button', text: '完成', onClick: () => dlg.close() }),
    ],
  });
}

// ---------------------------------------------------------------------------
// 动作 dock
// ---------------------------------------------------------------------------
// 「当前页」组里按当前对象类型置灰不适用的动作（demo 用 .is-inapplicable）
// 需要「当前文档」才能用的动作；其余动作在任何时候都能点。
const CURRENT_ONLY = new Set([
  'set-reminder', 'clear-current-page-reminder', 'complete-flow-object',
  'set-current-page-start-today', 'set-current-page-today',
  'insert-relation-note', 'insert-relation-task', 'insert-relation-project', 'insert-relation-area', 'insert-relation-clip', 'insert-relation-recent',
  'insert-related-projects-base', 'insert-related-tasks-base', 'insert-related-notes-base', 'insert-related-info-base',
  'insert-field-plan-start', 'insert-field-plan-end', 'insert-field-area', 'clear-current-page-empty-fields', 'create-custom-insert-field',
  'refresh-current-page', 'copy-current-page-link', 'copy-current-page-path',
  'fold-current-file-lists', 'unfold-current-file-lists', 'add-current-file-cover', 'add-current-file-time-prefix', 'reveal-file-in-explorer',
]);
function isApplicable(ctx, groupId, actionId) {
  if (!CURRENT_ONLY.has(actionId)) return true;
  return !!ctx.current;
}

/** 把按钮点击接到真实动作上；actions 里没实现的才会退化成提示。 */
function actionHandler(ctx, id) {
  const a = ctx.actions || {};
  const notify = (t) => a.notify && a.notify(t);
  const current = ctx.current;
  const run = (fn) => {
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch(e => notify((e && e.message) || String(e)));
      return r;
    } catch (e) {
      notify((e && e.message) || String(e));
      return undefined;
    }
  };
  const need = (fn) => (current ? run(fn) : notify('请先打开一篇 Markdown 笔记'));
  switch (id) {
    // 全局
    case 'open-report': return run(() => a.openView && a.openView('report'));
    case 'open-action-page': return run(() => a.openView && a.openView('action'));
    case 'open-core-settings': return run(() => a.openSettings && a.openSettings());
    case 'toggle-appearance': return run(() => a.toggleTheme && a.toggleTheme());
    case 'pick-theme-color': return run(() => a.pickTheme && a.pickTheme());
    case 'close-unified-panel': return run(() => a.close && a.close());
    case 'toggle-file-list': return run(() => a.toggleFileList && a.toggleFileList());
    case 'toggle-readable-line-length': return run(() => a.toggleReadableLineLength && a.toggleReadableLineLength());
    case 'toggle-stacked-tabs': return run(() => a.toggleStackedTabs && a.toggleStackedTabs());
    // 新建
    case 'create-task': return run(() => a.create && a.create('Task'));
    case 'create-project': return run(() => a.create && a.create('Project'));
    case 'create-note': return run(() => a.create && a.create('Note'));
    case 'create-area': return run(() => a.create && a.create('Area'));
    case 'create-info': return run(() => a.create && a.create('Info'));
    case 'create-base': return run(() => a.createBase && a.createBase());
    case 'create-canvas': return run(() => a.createCanvas && a.createCanvas());
    case 'create-custom-task-template': return run(() => a.createCustomTemplate('Task'));
    case 'create-custom-project-template': return run(() => a.createCustomTemplate('Project'));
    case 'create-custom-note-template': return run(() => a.createCustomTemplate('Note'));
    case 'template-task': return run(() => a.openTemplate('Task'));
    case 'template-project': return run(() => a.openTemplate('Project'));
    case 'template-note': return run(() => a.openTemplate('Note'));
    // 当前页
    case 'insert-relation-note': return need(() => a.pickRelation('Note'));
    case 'insert-relation-task': return need(() => a.pickRelation('Task'));
    case 'insert-relation-project': return need(() => a.pickRelation('Project'));
    case 'insert-relation-area': return need(() => a.pickRelation('Area'));
    case 'insert-relation-clip': return need(() => a.pickRelation('Info'));
    case 'insert-relation-recent': return need(() => a.pickRecentRelation());
    case 'set-reminder': return need(() => a.scheduleCurrent());
    case 'clear-current-page-reminder': return need(() => a.clearCurrentReminder());
    case 'complete-flow-object':
      if (!current) return notify('请先打开任务、项目或信息笔记');
      if (!['Task', 'Project', 'Info'].includes(current.type)) return notify('只有任务、项目、信息可以标记完成');
      return run(() => a.complete && a.complete(current.path));
    case 'set-current-page-start-today': return need(() => a.setFieldToday('计划开始'));
    case 'set-current-page-today': return need(() => a.setFieldToday('计划结束'));
    case 'insert-related-projects-base': return need(() => a.insertRelatedBase('Project'));
    case 'insert-related-tasks-base': return need(() => a.insertRelatedBase('Task'));
    case 'insert-related-notes-base': return need(() => a.insertRelatedBase('Note'));
    case 'insert-related-info-base': return need(() => a.insertRelatedBase('Info'));
    case 'insert-field-plan-start': return need(() => a.addEmptyField('计划开始'));
    case 'insert-field-plan-end': return need(() => a.addEmptyField('计划结束'));
    case 'insert-field-area': return need(() => a.addEmptyField('关联领域'));
    case 'clear-current-page-empty-fields': return need(() => a.cleanEmptyFields());
    case 'create-custom-insert-field': return need(() => a.customField());
    // 通用
    case 'refresh-current-page': return need(() => a.refreshCurrent());
    case 'copy-current-page-link': return need(() => a.copyCurrentLink());
    case 'copy-current-page-path': return need(() => a.copyCurrentPath());
    case 'fold-current-file-lists': return need(() => a.foldCurrentFileLists());
    case 'unfold-current-file-lists': return need(() => a.unfoldCurrentFileLists());
    case 'add-current-file-cover': return need(() => a.addCover());
    case 'add-current-file-time-prefix': return need(() => a.addTimePrefix());
    case 'set-page-line-width': return run(() => a.toggleWide && a.toggleWide());
    case 'reveal-file-in-explorer': return need(() => a.revealFile());
    default: return notify('这个动作还没有实现：' + id);
  }
}


// 常用按钮可自定义：右键「加入/移出常用」，桌面端拖动排序（demo CSS 里的
// [draggable=true] / .is-dragging / .is-drag-over 就是给这套交互预留的样式）。
const DOCK_COMMANDS = (() => {
  const map = new Map();
  for (const group of ACTIONS_DATA.groups) {
    for (const item of group.items) {
      if (item.type !== 'strip') continue;
      for (const c of item.commands) if (!map.has(c.id)) map.set(c.id, c);
    }
  }
  return map;
})();
const DEFAULT_DOCK_COMMON = (() => {
  const tabIndex = Math.max(0, ACTIONS_DATA.tabs.findIndex(t => t.id === 'common'));
  const group = ACTIONS_DATA.groups[tabIndex] || ACTIONS_DATA.groups[0];
  const ids = [];
  for (const item of group.items) if (item.type === 'strip') for (const c of item.commands) ids.push(c.id);
  return ids;
})();
function dockCommonIds(ctx) {
  const raw = ctx && ctx.app ? ctx.app.dockCommon : null;
  const list = Array.isArray(raw) ? raw : DEFAULT_DOCK_COMMON;
  return list.filter(id => DOCK_COMMANDS.has(id));
}
function setDockCommon(ctx, ids) {
  if (ctx.actions && ctx.actions.setDockCommon) return ctx.actions.setDockCommon(ids);
  // 预览/测试回退：只改当前 ctx
  ctx.app.dockCommon = Array.isArray(ids) ? ids.slice() : null;
  if (ctx.rerender) ctx.rerender();
  return undefined;
}
function dockMenu(ctx, command, inCommon, evt) {
  const ids = dockCommonIds(ctx);
  const items = inCommon
    ? [{ title: '移出常用', icon: 'minus-circle', run: () => setDockCommon(ctx, ids.filter(id => id !== command.id)) }]
    : [{ title: '加入常用', icon: 'plus-circle', run: () => setDockCommon(ctx, [...ids, command.id]) }];
  if (Array.isArray(ctx.app && ctx.app.dockCommon)) {
    items.push({ title: '恢复默认常用', icon: 'rotate-ccw', run: () => setDockCommon(ctx, null) });
  }
  if (ctx.actions && ctx.actions.showMenu) ctx.actions.showMenu(items, evt);
}
function attachLongPress(btn, open) {
  let timer = null, startX = 0, startY = 0;
  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
  btn.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    startX = e.clientX; startY = e.clientY;
    clear();
    timer = setTimeout(() => {
      timer = null;
      btn.__suppressClick = true;
      btn.__lastLongPress = Date.now();
      setTimeout(() => { btn.__suppressClick = false; }, 900);
      open(e);
    }, 480);
  });
  btn.addEventListener('pointermove', e => {
    if (timer && (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10)) clear();
  });
  btn.addEventListener('pointerup', clear);
  btn.addEventListener('pointercancel', clear);
}
function dockCommandButton(ctx, groupId, command, opts = {}) {
  const dragState = opts.dragState;
  const applicable = isApplicable(ctx, groupId, command.id);
  const canDrag = !ctx.mobile && !!dragState;
  const btn = h('button', {
    class: ['flow-core-action-dock-command', applicable ? '' : 'is-inapplicable'],
    type: 'button', 'aria-label': command.label, 'data-action-id': command.id,
    disabled: applicable ? null : '',
    title: applicable ? command.label : command.label + '（当前对象不适用）',
    onClick: () => {
      if (btn.__suppressClick) { btn.__suppressClick = false; return; }
      if (!applicable) { if (ctx.actions && ctx.actions.notify) ctx.actions.notify(command.label + '：当前对象不适用'); return; }
      actionHandler(ctx, command.id);
    },
  }, h('span', { class: 'flow-core-action-dock-command-icon', html: command.icon }), h('span', { class: 'flow-core-action-dock-command-label', text: command.label }));
  const inCommon = dockCommonIds(ctx).includes(command.id);
  btn.addEventListener('contextmenu', e => {
    e.preventDefault();
    // 手机上长按已经弹过菜单，浏览器随后补发的 contextmenu 不再重复弹
    if (Date.now() - (btn.__lastLongPress || 0) < 900) return;
    dockMenu(ctx, command, inCommon, e);
  });
  attachLongPress(btn, e => dockMenu(ctx, command, inCommon, e));
  if (canDrag) {
    btn.setAttribute('draggable', 'true');
    btn.addEventListener('dragstart', e => {
      dragState.id = command.id;
      btn.classList.add('is-dragging');
      try { if (e.dataTransfer) { e.dataTransfer.setData('text/plain', command.id); e.dataTransfer.effectAllowed = 'move'; } } catch (_) { /* ignore */ }
    });
    btn.addEventListener('dragend', () => {
      dragState.id = null;
      btn.classList.remove('is-dragging');
      const strip = btn.parentElement;
      if (strip) strip.querySelectorAll('.is-drag-over').forEach(el => el.classList.remove('is-drag-over'));
    });
  }
  return btn;
}
function dockCommonStrip(ctx, ids, dragState) {
  const strip = h('div', { class: 'flow-core-action-dock-strip' });
  ids.forEach(id => {
    const command = DOCK_COMMANDS.get(id);
    if (!command) return;
    const btn = dockCommandButton(ctx, 'common', command, { dragState });
    if (!ctx.mobile && dragState) {
      btn.addEventListener('dragover', e => {
        if (!dragState.id || dragState.id === id) return;
        e.preventDefault();
        btn.classList.add('is-drag-over');
      });
      btn.addEventListener('dragleave', () => btn.classList.remove('is-drag-over'));
      btn.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.remove('is-drag-over');
        const moving = dragState.id;
        dragState.id = null;
        if (!moving || moving === id) return;
        const list = ids.filter(x => x !== moving);
        const at = list.indexOf(id);
        if (at < 0) return;
        list.splice(at, 0, moving);
        setDockCommon(ctx, list);
      });
      btn.addEventListener('dragend', () => btn.classList.remove('is-drag-over'));
    }
    strip.appendChild(btn);
  });
  if (!ctx.mobile && dragState) {
    strip.addEventListener('dragover', e => { if (dragState.id) e.preventDefault(); });
    strip.addEventListener('drop', e => {
      e.preventDefault();
      const moving = dragState.id;
      dragState.id = null;
      if (!moving) return;
      const list = ids.filter(x => x !== moving);
      if (!list.includes(moving)) list.push(moving);
      setDockCommon(ctx, list);
    });
  }
  return strip;
}

function actionDock(ctx) {
  const state = ctx.state || (ctx.state = {});
  const groupId = state.actionGroup || 'common';
  const dragState = { id: null };
  const tabs = h('div', { class: 'flow-core-action-dock-tabs flow-panel-tabs' },
    ACTIONS_DATA.tabs.map(t => {
      const tab = h('button', {
        class: ['flow-core-action-dock-tab', 'flow-panel-tab', t.id === groupId ? 'is-active' : ''],
        type: 'button', 'data-group-id': t.id, text: t.label,
        onClick: () => { state.actionGroup = t.id; if (ctx.rerender) ctx.rerender(); },
      });
      if (t.id === 'common' && !ctx.mobile) {
        // 把其他分组的动作拖到「常用」页签上，等于加入常用
        tab.addEventListener('dragover', e => { if (!dragState.id) return; e.preventDefault(); tab.classList.add('is-drop-target'); });
        tab.addEventListener('dragleave', () => tab.classList.remove('is-drop-target'));
        tab.addEventListener('drop', e => {
          e.preventDefault();
          tab.classList.remove('is-drop-target');
          const moving = dragState.id;
          dragState.id = null;
          if (!moving) return;
          const list = dockCommonIds(ctx);
          if (!list.includes(moving)) setDockCommon(ctx, [...list, moving]);
        });
      }
      return tab;
    }));
  const groupIndex = Math.max(0, ACTIONS_DATA.groups.findIndex((g, i) => ACTIONS_DATA.tabs[i] && ACTIONS_DATA.tabs[i].id === groupId));
  const group = ACTIONS_DATA.groups[groupIndex] || ACTIONS_DATA.groups[0];
  const body = h('div', { class: 'flow-core-action-dock-group-body' });
  const isCommon = groupId === 'common';
  for (const item of group.items) {
    if (item.type === 'title') {
      body.appendChild(h('div', { class: 'flow-core-action-dock-subgroup-title flow-title-4' },
        h('span', { text: item.text }),
        item.badge ? h('span', { class: 'flow-core-action-dock-subgroup-badge', text: item.badge }) : null));
    } else if (item.type === 'divider') {
      body.appendChild(h('div', { class: 'flow-core-action-dock-subgroup-divider' }));
    } else if (item.type === 'current') {
      const typeLabel = ctx.current ? ({ Task: '任务', Project: '项目', Note: '笔记', Area: '领域', Info: '剪藏' }[ctx.current.type] || '文档') : '未打开文档';
      body.appendChild(h('section', { class: 'flow-core-action-dock-current-object flow-card is-fill is-compact', 'data-current-page-object': ctx.current ? ctx.current.type : '' }, `当前对象：${typeLabel}`));
    } else if (item.type === 'strip') {
      if (isCommon) {
        // 常用组按用户自定义顺序渲染；空的时候给出提示
        const ids = dockCommonIds(ctx);
        if (!ids.length) body.appendChild(h('div', { class: 'flow-dash-muted flow-core-action-dock-empty', text: '还没有常用按钮：右键任意动作可加入常用。' }));
        else body.appendChild(h('div', { class: 'flow-core-action-dock-strip-wrap' }, dockCommonStrip(ctx, ids, dragState)));
        continue;
      }
      const strip = h('div', { class: 'flow-core-action-dock-strip' },
        item.commands.map(c => dockCommandButton(ctx, groupId, c, { dragState })));
      body.appendChild(h('div', { class: 'flow-core-action-dock-strip-wrap' }, strip));
    }
  }
  return h('section', { class: 'flow-core-action-dock-panel flow-panel-surface', 'aria-label': 'FLO.W Core 动作' }, tabs,
    h('div', { class: 'flow-core-action-dock-group-content' }, body));
}

// ---------------------------------------------------------------------------
// 速记 capture
// ---------------------------------------------------------------------------
function monthGrid(date, opts = {}) {
  // 6 行 × 7 天（周一开始）；紧凑模式只保留所选日期所在周和上一周（is-off-window 由 CSS 隐藏）
  const { hasNote = () => false, onOpenWeek = null, onOpenDay = null } = opts;
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const selectedWeek = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  selectedWeek.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  const prevWeek = new Date(selectedWeek);
  prevWeek.setDate(selectedWeek.getDate() - 7);
  // 按「日期」比较，不能用 getTime()：selectedWeek 带当前时分秒，weekStart 是零点，
  // 直接比时间戳会永远不相等 → 本周被判成 is-off-window 被 CSS 隐藏（今天不可见）。
  const selectedWeekKey = dayKey(selectedWeek);
  const prevWeekKey = dayKey(prevWeek);
  const cells = [];
  for (let w = 0; w < 6; w++) {
    const weekStart = new Date(start);
    weekStart.setDate(start.getDate() + w * 7);
    const weekKey = dayKey(weekStart);
    const offWindow = weekKey !== selectedWeekKey && weekKey !== prevWeekKey;
    const weekNo = (() => {
      const t = new Date(weekStart);
      t.setDate(t.getDate() + 3);
      const firstThu = new Date(t.getFullYear(), 0, 4);
      return Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getDay() + 6) % 7)) / 7) + 1;
    })();
    cells.push(h('button', {
      class: ['flow-quick-capture-calendar-week-number', offWindow ? 'is-off-window' : ''], type: 'button', text: String(weekNo),
      'aria-label': `打开第 ${weekNo} 周的周笔记`,
      onClick: () => onOpenWeek && onOpenWeek(weekStart),
    }));
    for (let d = 0; d < 7; d++) {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + d);
      const outside = day.getMonth() !== date.getMonth();
      const cls = ['flow-quick-capture-calendar-day'];
      const key = dayKey(day);
      if (outside) cls.push('is-outside-month');
      if (key === dayKey(new Date())) cls.push('is-today');
      if (offWindow) cls.push('is-off-window');
      if (hasNote(key)) cls.push('has-note');
      cells.push(h('button', {
        class: cls.join(' '), type: 'button', 'aria-label': `打开 ${key} 日笔记`,
        onClick: () => onOpenDay && onOpenDay(key),
      },
        h('span', { class: 'flow-quick-capture-calendar-day-number', text: String(day.getDate()) }),
        hasNote(key) ? h('span', { class: 'flow-quick-capture-calendar-note-marker', 'aria-hidden': 'true' }) : null));
    }
  }
  return cells;
}

function capturePanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const monthOffset = state.captureMonthOffset || 0;
  const todayDate = new Date(ctx.now);
  const displayMonth = new Date(todayDate.getFullYear(), todayDate.getMonth() + monthOffset, 1);
  const selected = state.captureDate ? new Date(state.captureDate + 'T12:00:00') : todayDate;
  const selectedKey = dayKey(selected);
  const captures = (ctx.app.captures || []).filter(c => c.date === selectedKey);
  const heading = monthOffset === 0
    ? `${selected.getMonth() + 1}月${selected.getDate()}日`
    : `${displayMonth.getFullYear()} 年 ${displayMonth.getMonth() + 1} 月`;
  const collapsed = state.captureCalendarCollapsed === true;
  const shiftMonth = n => { state.captureMonthOffset = monthOffset + n; if (ctx.rerender) ctx.rerender(); };
  const controls = h('div', { class: 'flow-quick-capture-calendar-controls' },
    h('button', {
      class: 'flow-quick-capture-calendar-today flow-core-text-button', type: 'button', text: '今天', 'aria-label': '回到今天所在月份',
      onClick: () => { state.captureMonthOffset = 0; state.captureDate = dayKey(new Date()); if (ctx.rerender) ctx.rerender(); },
    }),
    btnIcon(ICON.refresh, 'flow-quick-capture-calendar-refresh flow-core-icon-button', '刷新日历状态', () => ctx.rerender && ctx.rerender()),
    btnIcon(ICON.chevronLeft, 'flow-quick-capture-calendar-nav flow-core-icon-button', '上个月', () => shiftMonth(-1)),
    btnIcon(ICON.chevronRight, 'flow-quick-capture-calendar-nav flow-core-icon-button', '下个月', () => shiftMonth(1)),
    btnIcon(collapsed ? ICON.chevronDown : ICON.chevronUp, 'flow-quick-capture-calendar-nav flow-quick-capture-calendar-collapse flow-core-icon-button', collapsed ? '展开日历' : '收起日历', () => { state.captureCalendarCollapsed = !collapsed; if (ctx.rerender) ctx.rerender(); }));
  const header = h('div', { class: 'flow-quick-capture-calendar-header' },
    h('div', { class: 'flow-quick-capture-calendar-heading flow-title-1', text: heading }), controls);
  const frozen = h('div', { class: 'flow-quick-capture-frozen-host' }, h('div', { class: 'flow-quick-capture-frozen-calendar' }, header));

  const isoWeek = Math.ceil((((selected - new Date(selected.getFullYear(), 0, 1)) / 86400000) + new Date(selected.getFullYear(), 0, 1).getDay() + 1) / 7);
  const openPeriodic = (kind, date) => ctx.actions && ctx.actions.openPeriodic && ctx.actions.openPeriodic(kind, date);
  const subrow = h('div', { class: 'flow-quick-capture-calendar-subrow' },
    h('button', { class: 'flow-quick-capture-calendar-entry is-year', type: 'button', 'aria-label': `打开${selected.getFullYear()}年的年笔记`, onClick: () => openPeriodic('year', selected) }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: String(selected.getFullYear()) })),
    h('button', { class: 'flow-quick-capture-calendar-entry is-quarter', type: 'button', 'aria-label': `打开${selected.getFullYear()}年Q${Math.floor(selected.getMonth() / 3) + 1}的季笔记`, onClick: () => openPeriodic('quarter', selected) }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: 'Q' + (Math.floor(selected.getMonth() / 3) + 1) })),
    h('button', { class: 'flow-quick-capture-calendar-entry is-month', type: 'button', 'aria-label': `打开${selected.getFullYear()}年${selected.getMonth() + 1}月的月笔记`, onClick: () => openPeriodic('month', selected) }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: (selected.getMonth() + 1) + '月' })),
    h('button', { class: 'flow-quick-capture-calendar-entry is-week', type: 'button', 'aria-label': `打开第 ${isoWeek} 周的周笔记`, onClick: () => openPeriodic('week', selected) }, h('span', { class: 'flow-quick-capture-calendar-entry-label', text: '第 ' + isoWeek + ' 周' })));
  const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
  const dailyFolder = (ctx.settings && ctx.settings.dailyFolder) || '';
  const hasNote = key => (ctx.records || []).some(r => r.path && r.path.includes(key.replace(/-/g, '')) && (!dailyFolder || r.path.startsWith(dailyFolder)));
  const grid = h('div', { class: 'flow-quick-capture-calendar-grid' },
    h('div', { class: 'flow-quick-capture-calendar-corner', text: '周' }),
    weekdays.map(w => h('div', { class: 'flow-quick-capture-calendar-weekday', text: w })),
    monthGrid(monthOffset === 0 ? selected : displayMonth, {
      hasNote,
      onOpenWeek: d => openPeriodic('week', d),
      onOpenDay: key => ctx.actions && ctx.actions.openDay && ctx.actions.openDay(key),
    }));
  const calCard = h('div', { class: 'flow-quick-capture-calendar flow-card is-frame' + (collapsed ? ' is-collapsed' : '') }, header,
    collapsed ? null : subrow, collapsed ? null : grid);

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
    if (ctx.actions && ctx.actions.capture) return Promise.resolve(ctx.actions.capture(text)).then(() => {
      if (ctx.actions.notify) ctx.actions.notify('已记录到今日速记');
      if (ctx.rerender) return ctx.rerender();
    });
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  const expandInput = () => {
    input.classList.add('is-expanded');
    input.style.height = '120px';
    try { input.focus(); } catch (_) {}
  };
  const insertNewline = () => {
    const start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
    const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : input.value.length;
    input.value = input.value.slice(0, start) + '\n' + input.value.slice(end);
    try { input.selectionStart = input.selectionEnd = start + 1; input.focus(); } catch (_) {}
  };
  const composer = h('div', { class: 'flow-quick-capture-composer' }, input,
    h('button', { class: 'flow-quick-capture-input-expand', type: 'button', 'aria-label': '展开速记输入框', title: '展开速记输入框', html: ICON.expand, onClick: expandInput }),
    h('div', { class: 'flow-quick-capture-input-hint' }, '⏎ 记录 · ', h('button', { class: 'flow-quick-capture-newline flow-core-text-button', type: 'button', 'aria-label': '插入换行', text: '⇧⏎ 换行', onClick: insertNewline })),
    h('div', { class: 'flow-quick-capture-input-actions' },
      btnIcon(ICON.popout, 'flow-quick-capture-icon-button flow-quick-capture-popout-button flow-core-icon-button', '弹出速记小窗', () => ctx.actions && ctx.actions.popout && ctx.actions.popout('capture')),
      btnIcon(ICON.calendar, 'flow-quick-capture-icon-button flow-core-icon-button', '打开今日日笔记', () => ctx.actions && ctx.actions.openToday && ctx.actions.openToday()),
      btnIcon(ICON.send, 'flow-quick-capture-icon-button flow-quick-capture-submit flow-core-icon-button', '提交快速捕捉', submit)));

  // 列表
  const collapsedGroups = state.captureCollapsedGroups || (state.captureCollapsedGroups = {});
  const allGroups = [...new Set((ctx.app.captures || []).map(c => c.date))];
  const allCollapsed = allGroups.length > 0 && allGroups.every(d => collapsedGroups[d]);
  const setAllCollapsed = value => {
    for (const d of allGroups) collapsedGroups[d] = value;
    if (ctx.rerender) ctx.rerender();
  };
  const list = h('div', { class: 'flow-quick-capture-list' });
  list.appendChild(h('div', { class: 'flow-quick-capture-list-status' },
    h('div', { class: 'flow-quick-capture-timeline-status', text: `今天 · ${(ctx.app.captures || []).filter(c => c.date === dayKey(new Date())).length} 条` }),
    h('div', { class: 'flow-quick-capture-timeline-actions' },
      btnIcon(ICON.random, 'flow-quick-capture-timeline-random flow-core-icon-button', '随机浏览', () => ctx.actions && ctx.actions.notify && ctx.actions.notify('随机浏览历史速记')),
      btnIcon(ICON.collapseAll, 'flow-quick-capture-timeline-collapse-all flow-core-icon-button', allCollapsed ? '展开全部' : '折叠全部', () => setAllCollapsed(!allCollapsed)),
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
    const groupCollapsed = collapsedGroups[date] === true;
    const grp = h('div', { class: ['flow-quick-capture-timeline-group', date === today ? 'is-today' : '', groupCollapsed ? 'is-collapsed' : ''], 'data-flow-capture-date': date },
      h('button', {
        class: 'flow-quick-capture-timeline-date flow-quick-capture-timeline-date-toggle', type: 'button', 'aria-expanded': groupCollapsed ? 'false' : 'true',
        onClick: () => { collapsedGroups[date] = !groupCollapsed; if (ctx.rerender) ctx.rerender(); },
      },
        h('div', { class: 'flow-quick-capture-timeline-date-main-wrap' },
          h('span', { class: 'flow-quick-capture-timeline-date-icon', html: ICON.chevronDown }),
          h('div', { class: 'flow-quick-capture-timeline-date-main', text: `${label} ${date}` })),
        h('div', { class: 'flow-quick-capture-timeline-date-meta', text: `周${weekdayCN(d)} · ${items.length} 条` })));
    if (!groupCollapsed) for (const c of items) {
      const converted = !!c.converted;
      const convertedName = converted ? String(c.converted).replace(/^.*\//, '').replace(/\.md$/, '') : '';
      grp.appendChild(h('div', { class: 'flow-quick-capture-card' + (converted ? ' is-converted' : ''), 'data-flow-capture-id': c.id },
        h('div', { class: 'flow-quick-capture-card-meta' },
          converted ? h('span', { class: 'flow-quick-capture-card-converted', title: `已转化：${convertedName}`, 'aria-label': '已转化', text: '✓', style: { color: 'var(--flow-accent)', marginRight: '2px' } }) : null,
          h('div', { class: 'flow-quick-capture-card-time', text: c.time }),
          h('div', { class: 'flow-quick-capture-card-actions' },
            converted ? null : h('button', { class: 'flow-quick-capture-card-action flow-quick-capture-card-convert flow-core-text-button', type: 'button', 'aria-label': '把这条快速捕捉转化为笔记、任务或项目', text: '转化', onClick: () => openConvertDialog(ctx, c) }),
            h('button', { class: 'flow-quick-capture-card-action flow-quick-capture-card-copy flow-core-text-button', type: 'button', 'aria-label': '复制这条快速捕捉', text: '复制', onClick: () => { try { navigator.clipboard.writeText(c.text); } catch (_) {} } }),
            h('button', { class: 'flow-quick-capture-card-action flow-quick-capture-card-delete flow-core-text-button flow-core-text-button-danger', type: 'button', 'aria-label': '删除这条快速捕捉', text: '删除', onClick: () => ctx.actions && ctx.actions.deleteCapture && ctx.actions.deleteCapture(c) }))),
        h('div', { class: 'flow-quick-capture-card-bubble flow-quick-capture-card-content' + (converted ? ' has-converted-target' : '') },
          h('button', {
            class: 'flow-quick-capture-card-text', type: 'button', text: c.text, 'aria-pressed': 'false', title: '点击标记为已处理',
            style: { background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', display: 'block', font: 'inherit', height: 'auto', margin: '0', padding: '0', textAlign: 'inherit', width: '100%' },
            onClick: e => {
              const card = e.currentTarget.closest('.flow-quick-capture-card');
              if (!card) return;
              const checked = card.classList.toggle('is-checked');
              e.currentTarget.setAttribute('aria-pressed', checked ? 'true' : 'false');
              const time = card.querySelector('.flow-quick-capture-card-time');
              if (time) time.textContent = (checked ? '✓ ' : '') + String(c.time);
            },
          }),
          converted
            ? h('a', {
              class: 'flow-quick-capture-converted-target', href: '#', title: `打开：${c.converted}`,
              onClick: e => { e.preventDefault(); if (ctx.actions && ctx.actions.openPath) ctx.actions.openPath(c.converted); },
            },
              h('span', { class: 'flow-quick-capture-card-converted-icon', html: ICON.fileText }),
              h('span', { text: convertedName }))
            : null)));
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
function fileRow(item, extraClass = '', asButton = false, isActive = false) {
  const title = String(item.path || item.name || '').replace(/^.*\//, '').replace(/\.md$/, '');
  const cls = (asButton ? 'flow-favorite-row' : 'flow-recent-file-row') + (isActive ? ' is-active' : '');
  return asButton
    ? h('button', { class: cls + ' ' + extraClass, type: 'button', title: item.path || title, 'aria-label': `打开收藏 ${title}`, 'data-path': item.path,
      onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(item.path) },
    h('span', { class: 'flow-recent-file-icon', html: ICON.fileText }),
    h('span', { class: 'flow-recent-file-title', text: title }))
    : h('div', { class: cls + ' ' + extraClass, role: 'button', tabindex: '0', 'data-path': item.path,
      onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(item.path) },
    h('span', { class: 'flow-recent-file-icon', html: ICON.fileText }),
    h('span', { class: 'flow-recent-file-title', text: title }));
}

function recentPanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const sub = state.recentTab || '最近打开';
  const tabs = h('div', { class: 'flow-favorites-subtabs flow-panel-tabs' },
    ['收藏', '最近打开'].map(t => h('button', {
      class: ['flow-favorites-subtab', 'flow-panel-tab', t === sub ? 'is-active' : ''], type: 'button', text: t,
      onClick: () => { state.recentTab = t; if (ctx.rerender) ctx.rerender(); },
    })));
  const body = h('div', { class: 'flow-recent-files-scroll' });
  const currentPath = ctx.current ? ctx.current.path : '';
  if (sub !== '收藏') {
    const limit = Number(ctx.settings && ctx.settings.recentLimit) || 10;
    const items = (ctx.app.recent || []).slice(0, limit);
    const list = h('div', { class: 'flow-recent-files-list' }, items.map(it => fileRow(it, '', false, !!currentPath && it.path === currentPath)));
    if (!items.length) list.appendChild(h('div', { class: 'flow-unified-panel-empty', text: '还没有最近打开的文档' }));
    body.appendChild(list);
    return h('div', { class: 'flow-unified-panel-surface flow-recent-panel flow-panel-surface' }, tabs, h('div', { class: 'flow-favorites-hairline' }), body);
  }
  // 收藏：未分组 + 各分组（分组可折叠）
  const favorites = ctx.app.favorites || [];
  const collapsed = state.favoriteCollapsed || (state.favoriteCollapsed = {});
  const groupOrder = [];
  for (const g of (ctx.app.favoriteGroups || [])) if (!groupOrder.includes(g)) groupOrder.push(g);
  for (const f of favorites) { const g = f.group || ''; if (!groupOrder.includes(g)) groupOrder.push(g); }
  const groups = groupOrder.filter(g => g);
  const ungrouped = favorites.filter(f => !f.group);
  const wrap = h('div', { class: 'flow-favorites-list' });
  if (ungrouped.length) {
    wrap.appendChild(h('div', { class: 'flow-favorite-items is-ungrouped', 'data-group-id': '' }, ungrouped.map(it => fileRow(it, '', true))));
  }
  for (const group of groups) {
    const items = favorites.filter(f => (f.group || '') === group);
    if (!items.length) continue;
    const isOpen = collapsed[group] !== false;
    const head = h('div', { class: 'flow-favorite-group-head' },
      h('button', {
        class: 'flow-favorite-group-toggle', type: 'button', 'aria-expanded': isOpen ? 'true' : 'false',
        'aria-label': (isOpen ? '折叠' : '展开') + '收藏分组 ' + group, text: isOpen ? '▾' : '▸',
        onClick: () => { collapsed[group] = !isOpen; if (ctx.rerender) ctx.rerender(); },
      }),
      h('span', { class: 'flow-favorite-group-icon', html: ICON.fileText }),
      h('span', { class: 'flow-favorite-group-title', text: group }),
      h('span', { class: 'flow-favorite-group-count', text: String(items.length) }));
    wrap.appendChild(h('div', { class: 'flow-favorite-group', 'data-group-id': group }, head,
      isOpen ? h('div', { class: 'flow-favorite-items' }, items.map(it => fileRow(it, '', true))) : null));
  }
  if (!favorites.length) wrap.appendChild(h('div', { class: 'flow-empty', text: '还没有收藏的文档。右键任意笔记 →「OpenFlow：加入收藏」。' }));
  body.appendChild(wrap);
  return h('div', { class: 'flow-unified-panel-surface flow-recent-panel flow-panel-surface' }, tabs, h('div', { class: 'flow-favorites-hairline' }), body);
}

// ---------------------------------------------------------------------------
// 创作
// ---------------------------------------------------------------------------
const TRACK_TICKS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

function progressTrack(percent, isSprint) {
  return h('div', { class: isSprint ? 'flow-writing-goal-track flow-writing-sprint-track' : 'flow-writing-goal-track' },
    h('div', { class: 'flow-writing-goal-track-rail' },
      h('div', { class: 'flow-writing-goal-track-fill', style: { width: percent + '%' } }),
      isSprint ? null : h('div', { class: 'flow-writing-goal-track-ticks' },
        TRACK_TICKS.map(t => h('span', { style: { left: t + '%' } })))),
    isSprint ? null : h('div', { class: 'flow-writing-goal-track-cap', style: { left: percent + '%' } }),
    isSprint ? null : h('div', { class: 'flow-writing-goal-track-finish' }));
}

function fmtClock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}

function wordsSlot(ctx, state) {
  const doc = ctx.current;
  const words = doc ? (doc.words || 0) : 0;
  const path = doc ? doc.path : '';
  const goals = ctx.app.goals || {};
  const goal = goals[path] || {};
  const goalWords = Math.max(100, Number(goal.words) || 2000);
  const remain = Math.max(0, goalWords - words);
  const percentRaw = Math.min(100, Math.round((words / goalWords) * 1000) / 10);
  const percentText = Math.round(percentRaw) + '%';
  const goalState = remain === 0 ? 'completed' : 'in-progress';
  const setAt = goal.setAt ? new Date(goal.setAt) : null;
  const sprint = ctx.app.sprint;
  const sprintActive = !!(sprint && sprint.end > Date.now());
  const sprintForDoc = sprintActive && sprint.path === path;

  const docCard = h('div', { class: 'flow-writing-goal-doc' },
    h('div', { class: 'flow-writing-goal-doc-label', text: '当前文档' }),
    h('div', { class: 'flow-writing-goal-doc-name' },
      h('span', { class: 'flow-writing-goal-doc-icon', html: ICON.fileText }),
      h('span', { class: 'flow-writing-goal-doc-title', text: doc ? doc.name : '未打开文档' })));

  const goalCard = h('div', { class: 'flow-writing-zone is-goal flow-card is-frame' },
    h('div', { class: 'flow-writing-zone-head' },
      h('div', { class: 'flow-writing-zone-label flow-title-3', text: '字数目标' })),
    h('div', { class: 'flow-writing-zone-body flow-writing-goal-panel' },
      h('div', { class: 'flow-writing-goal-body', 'data-flow-writing-goal-state': goalState },
        h('div', { class: 'flow-writing-goal-progress-head' },
          h('span', { class: 'flow-writing-goal-status', text: remain > 0 ? `还差 ${fmtNum(remain)} 字` : '已达成目标' }),
          h('span', { class: 'flow-writing-goal-percent', text: percentText })),
        h('div', { class: 'flow-writing-goal-count' },
          h('span', { class: 'flow-writing-goal-count-current', text: fmtNum(words) }),
          h('span', { text: ` / ${fmtNum(goalWords)} 字` })),
        progressTrack(percentRaw, false),
        h('div', { class: 'flow-writing-goal-scale' },
          h('span', { text: '0' }),
          h('span', { class: 'flow-writing-goal-scale-end', text: `终点 ${fmtNum(goalWords)}` })),
        h('div', { class: 'flow-writing-goal-metrics' },
          h('div', { class: 'flow-writing-goal-metric' },
            h('span', { class: 'flow-writing-goal-metric-label', text: '还差' }),
            h('span', { class: 'flow-writing-goal-metric-value', text: `${fmtNum(remain)} 字` })),
          h('div', { class: 'flow-writing-goal-metric' },
            h('span', { class: 'flow-writing-goal-metric-label', text: '目标设于' }),
            h('span', { class: 'flow-writing-goal-metric-value', text: setAt ? `${setAt.getMonth() + 1}月${setAt.getDate()}日` : '尚未设置' }))))),
    h('div', { class: 'flow-writing-zone-footer' },
      h('button', {
        class: 'flow-writing-goal-footer-button flow-core-button-normal', type: 'button', text: '编辑目标',
        onClick: () => ctx.actions && ctx.actions.editGoal && ctx.actions.editGoal(path, goalWords),
      })));

  const sprintCount = sprintActive && doc ? Math.max(0, (doc.words || 0) - (sprint.initialWords || 0)) : 0;
  const sprintTarget = sprintActive ? Math.max(1, Number(sprint.target) || 1) : 500;
  const sprintPercent = Math.min(100, Math.round((sprintCount / sprintTarget) * 1000) / 10);
  const clockEl = h('span', { class: 'flow-writing-sprint-clock', text: sprintActive ? fmtClock(sprint.end - Date.now()) : fmtClock(30 * 60000) });
  const countEl = h('span', { class: 'flow-writing-sprint-count-current', text: sprintActive ? fmtNum(sprintCount) : '0' });
  if (sprintActive) {
    const iv = setInterval(() => {
      if (!clockEl.isConnected) { clearInterval(iv); return; }
      clockEl.textContent = fmtClock(sprint.end - Date.now());
      const w = ctx.current ? (ctx.current.words || 0) : 0;
      countEl.textContent = fmtNum(Math.max(0, w - (sprint.initialWords || 0)));
    }, 1000);
  }
  const sprintCard = h('div', { class: 'flow-writing-zone is-sprint flow-card is-frame' },
    h('div', { class: 'flow-writing-zone-head' },
      h('span', { class: 'flow-writing-zone-label flow-title-3', text: '冲刺' }),
      clockEl),
    h('div', { class: 'flow-writing-zone-body flow-writing-sprint' },
      h('div', { class: 'flow-writing-sprint-body' },
        h('div', { class: 'flow-writing-sprint-count' },
          countEl,
          h('span', { text: ` / ${fmtNum(sprintTarget)} 字` })),
        progressTrack(sprintActive ? sprintPercent : 0, true))),
    h('div', { class: 'flow-writing-zone-footer' },
      h('div', { class: 'flow-writing-sprint-footer' },
        h('button', {
          class: 'flow-writing-sprint-abandon flow-core-text-button', type: 'button',
          text: sprintActive ? '放弃冲刺' : '开始新冲刺',
          onClick: () => {
            if (sprintActive) { if (ctx.actions && ctx.actions.stopSprint) ctx.actions.stopSprint(); }
            else if (ctx.actions && ctx.actions.editSprint) ctx.actions.editSprint();
          },
        }))));

  return h('div', { class: 'flow-creation-sub-slot' },
    h('div', { class: 'flow-writing-goal-view' }, docCard, goalCard, sprintCard));
}

function creationPanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const mode = state.creationMode || 'draft';
  const collapse = state.creationCollapse || 2;
  const currentPath = ctx.current ? ctx.current.path : '';
  const drafts = (ctx.app.drafts || []).filter(d => !currentPath || d.path === currentPath);
  const subtabs = h('div', { class: 'flow-creation-subtabs' },
    h('div', { class: 'flow-creation-subtab-list flow-panel-tabs' },
      [['draft', '草稿'], ['words', '字数']].map(([id, label]) => h('button', {
        class: ['flow-creation-subtab flow-panel-tab', mode === id ? 'is-active' : ''], type: 'button', text: label,
        onClick: () => { state.creationMode = id; if (ctx.rerender) ctx.rerender(); },
      }))));
  const content = h('div', { class: 'flow-creation-content' });
  if (mode === 'words') {
    content.appendChild(wordsSlot(ctx, state));
    return h('div', { class: 'flow-unified-panel-surface flow-creation-panel flow-panel-surface' }, subtabs, h('div', { class: 'flow-creation-hairline' }), content);
  }
  const attribution = h('div', { class: 'flow-scratch-buffer-attribution',
    text: (ctx.current ? ctx.current.name : '未打开文档') + ` · ${drafts.length} 条` });
  const input = h('textarea', { class: 'flow-scratch-buffer-input', rows: '3', 'aria-label': '手动输入草稿', placeholder: '草稿只绑定当前 Markdown' });
  const send = () => {
    const text = (input.value || '').trim();
    if (!text) return;
    input.value = '';
    if (ctx.actions && ctx.actions.addDraft) return Promise.resolve(ctx.actions.addDraft(currentPath, text)).then(() => ctx.rerender && ctx.rerender());
  };
  const composer = h('div', { class: 'flow-scratch-buffer-composer' }, input,
    h('div', { class: 'flow-scratch-buffer-hint', text: '⏎ 保存 · ⇧⏎ 换行' }),
    h('button', { class: 'flow-scratch-buffer-submit flow-core-icon-button', type: 'button', 'aria-label': '保存到草稿', title: '保存到草稿', html: ICON.send, onClick: send }));
  // demo: ⏎ 保存、⇧⏎ 换行
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  const toolbar = h('div', { class: 'flow-scratch-buffer-toolbar' },
    h('div', { class: 'flow-scratch-buffer-preview-lines' },
      h('span', { class: 'flow-scratch-buffer-preview-label', text: '折叠显示' }),
      [1, 2, 3, 4, 5].map(n => h('button', {
        class: ['flow-scratch-buffer-line-count', collapse === n ? 'is-active' : ''],
        type: 'button', 'aria-label': `折叠时显示 ${n} 行`, 'aria-pressed': collapse === n ? 'true' : 'false', text: String(n),
        onClick: () => { state.creationCollapse = n; if (ctx.rerender) ctx.rerender(); },
      })),
      h('span', { class: 'flow-scratch-buffer-preview-unit', text: '行' })),
    h('div', { class: 'flow-scratch-buffer-bulk-actions' },
      h('button', { class: 'flow-scratch-buffer-toolbar-button flow-core-text-button', type: 'button', text: '全部展开', onClick: () => { state.creationCollapse = 0; if (ctx.rerender) ctx.rerender(); } }),
      h('button', { class: 'flow-scratch-buffer-toolbar-button flow-core-text-button', type: 'button', text: '全部收起', onClick: () => { state.creationCollapse = 1; if (ctx.rerender) ctx.rerender(); } })));
  const list = h('div', { class: 'flow-scratch-buffer-list' });
  for (const d of drafts.slice().reverse()) {
    const date = new Date(d.created || Date.now());
    const lines = String(d.text || '').split(/\n/);
    list.appendChild(h('div', { class: 'flow-scratch-buffer-card' + (collapse ? '' : ' is-open'), style: { '--flow-scratch-preview-lines': String(Math.max(1, collapse || lines.length)) } },
      h('div', { class: 'flow-scratch-buffer-card-content is-rendered' }, h('p', { dir: 'auto', style: 'white-space:pre-wrap;margin:0', text: String(d.text || '') })),
      h('div', { class: 'flow-scratch-buffer-card-meta' },
        h('div', { class: 'flow-scratch-buffer-card-time', text: `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())} · ${M.countWords(d.text || '')} 字` }),
        h('div', { class: 'flow-scratch-buffer-card-trail' },
          h('div', { class: 'flow-scratch-buffer-card-actions' },
            h('button', { class: 'flow-scratch-buffer-card-action flow-core-text-button', type: 'button', 'aria-label': '复制草稿', text: '复制', onClick: () => { try { navigator.clipboard.writeText(d.text); } catch (_) {} } }),
            h('button', { class: 'flow-scratch-buffer-card-action is-delete flow-core-text-button flow-core-text-button-danger', type: 'button', 'aria-label': '删除草稿', text: '删除', onClick: () => ctx.actions && ctx.actions.deleteDraft && ctx.actions.deleteDraft(d.id) }))))));
  }
  if (!drafts.length) list.appendChild(h('div', { class: 'flow-quick-capture-empty', text: '还没有草稿。上面写两句，保存后会绑定到当前文档。' }));
  content.appendChild(h('div', { class: 'flow-creation-sub-slot' },
    h('div', { class: 'flow-scratch-buffer-view', style: { '--flow-scratch-preview-lines': String(Math.max(1, collapse || 2)) } }, attribution, composer, toolbar, list)));
  return h('div', { class: 'flow-unified-panel-surface flow-creation-panel flow-panel-surface' },
    subtabs, h('div', { class: 'flow-creation-hairline' }), content);
}

// ---------------------------------------------------------------------------
// 专注
// ---------------------------------------------------------------------------
function focusPanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const timer = ctx.app.timer;
  // 番茄时长：demo 点击「45 分钟番茄」在 45 → 60 → 25 之间循环，立即改表盘。
  // 优先用本会话的覆盖值，其次 settings.focusMinutes；可选 action 负责持久化。
  const settingDuration = Number(ctx.settings.focusMinutes) || 45;
  const durationMin = timer
    ? Math.max(1, Math.round(timer.durationMs / 60000))
    : (Number(state.focusMinutes) || settingDuration);
  const DURATION_CYCLE = [45, 60, 25];
  const cycleDuration = () => {
    if (timer) { if (ctx.actions.notify) ctx.actions.notify('专注进行中，先结束本次专注再调整时长'); return; }
    const idx = DURATION_CYCLE.indexOf(durationMin);
    const next = DURATION_CYCLE[(idx + 1 + DURATION_CYCLE.length) % DURATION_CYCLE.length];
    state.focusMinutes = next;
    if (ctx.actions.setFocusMinutes) {
      Promise.resolve(ctx.actions.setFocusMinutes(next)).then(() => ctx.rerender && ctx.rerender());
    } else if (ctx.rerender) {
      ctx.rerender();
    }
    if (ctx.actions.notify) ctx.actions.notify(`番茄时长已切换为 ${next} 分钟` + (ctx.actions.setFocusMinutes ? '' : '（本次会话生效；持久化在 设置 → OpenFlow → 专注时长）'));
  };
  const remainingSec = timer ? Math.max(0, Math.round((timer.remainingMs - (timer.status === 'running' ? Date.now() - timer.startedAt : 0)) / 1000)) : durationMin * 60;
  const mm = Math.floor(remainingSec / 60), ss = remainingSec % 60;
  const progress = timer ? Math.max(0, Math.min(1, (timer.durationMs - remainingSec * 1000) / timer.durationMs)) : 0;
  const c = 2 * Math.PI * 68;
  const sessions = (ctx.app.focusSessions || []);
  const todayKey = dayKey(new Date());
  const todaySessions = sessions.filter(s0 => dayKey(new Date(s0.start)) === todayKey);
  const weekStart = new Date(ctx.now.getTime() - ((ctx.now.getDay() + 6) % 7) * 86400000);
  const weekSessions = sessions.filter(s0 => new Date(s0.start) >= weekStart);
  const minutes = arr => Math.round(arr.reduce((a, s0) => a + (s0.seconds || 0), 0) / 60);
  const counted = sessions.filter(s0 => s0.status !== 'cancelled');
  const completed = counted.filter(s0 => s0.status === 'completed').length;
  const abandoned = counted.filter(s0 => s0.status !== 'completed').length;
  const totalSessions = Math.max(1, completed + abandoned);
  const rate = Math.round((completed / totalSessions) * 100);
  const dial = h('div', { class: 'flow-focus-clock-card flow-card is-fill' },
    btnIcon(ICON.popout, 'flow-focus-popout-button flow-core-icon-button', '弹出专注小窗', () => ctx.actions && ctx.actions.popout && ctx.actions.popout('focus')),
    h('div', { class: 'flow-focus-dial-wrap' },
      svg(`<svg aria-hidden="true" class="flow-focus-dial" viewBox="0 0 160 160"><circle class="flow-focus-dial-track" cx="80" cy="80" r="68"></circle><circle class="flow-focus-dial-arc" cx="80" cy="80" r="68" stroke-dasharray="${(c * progress).toFixed(1)} ${(c * (1 - progress)).toFixed(1)}" transform="rotate(-90 80 80)"></circle></svg>`),
      h('div', { class: 'flow-focus-dial-center' },
        h('span', { class: 'flow-focus-dial-time', text: `${pad2(mm)}:${pad2(ss)}` }),
        h('span', { class: 'flow-focus-dial-sub', text: timer ? (timer.status === 'running' ? '专注中' : '已暂停') : '准备就绪' }))),
    h('div', { class: 'flow-focus-status-line' },
      h('span', { class: 'flow-focus-status-word' + (timer && timer.status === 'running' ? ' is-running' : ''), text: timer ? (timer.status === 'running' ? '专注中' : '已暂停') : '空闲' }),
      h('span', { text: ' · ' }),
      h('button', { class: 'flow-focus-duration-link flow-core-text-button', type: 'button', 'aria-label': '调整番茄时长', title: '点击切换番茄时长（45 / 60 / 25 分钟）', text: `${durationMin} 分钟番茄`, onClick: cycleDuration })));
  // demo：进行中三键「暂停 / 终止 / 取消」；终止记入中途终止，取消不留记录。
  const finishTimer = (kind) => {
    const actions = ctx.actions || {};
    const notify = t => actions.notify && actions.notify(t);
    if (kind === 'cancel') {
      // 「取消」= 不留记录；views.js 有 focusCancel 时用它，否则提示（不要误写成完成）
      if (actions.focusCancel) {
        Promise.resolve(actions.focusCancel()).then(() => { if (ctx.rerender) return ctx.rerender(); }).catch(() => {});
        notify('已取消本次专注');
      } else {
        notify('取消专注需要在 views.js 里接 focusCancel，当前请先「暂停」或「终止」');
      }
      return;
    }
    // 「终止」= 记录为中途终止；views.js 有 focusAbort 时用它，否则退回结束（会记为完成）
    const run = actions.focusAbort ? actions.focusAbort() : (actions.focusFinish ? actions.focusFinish() : null);
    Promise.resolve(run).then(() => { if (ctx.rerender) return ctx.rerender(); }).catch(() => {});
    notify('已终止本次专注');
  };
  const controls = h('div', { class: 'flow-focus-controls' + (timer ? '' : ' is-single') },
    timer
      ? h('button', { class: 'flow-focus-button is-soft flow-core-button-neutral', type: 'button', text: timer.status === 'running' ? '暂停' : '继续专注', onClick: () => ctx.actions && ctx.actions.focusToggle && ctx.actions.focusToggle() })
      : h('button', { class: 'flow-focus-button is-primary mod-cta flow-core-button-primary', type: 'button', onClick: () => {
        if (ctx.actions && ctx.actions.focusStart) {
          if (state.focusMinutes && !ctx.actions.setFocusMinutes && state.focusMinutes !== settingDuration && ctx.actions.notify) {
            ctx.actions.notify(`实际计时按设置的 ${settingDuration} 分钟（本次会话预览 ${state.focusMinutes} 分钟）`);
          }
          return ctx.actions.focusStart();
        }
      }},
        h('span', { class: 'flow-focus-button-icon', html: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 3 14 9-14 9V3z"></path></svg>' }),
        h('span', { text: '开始专注' })),
    timer ? h('button', { class: 'flow-focus-button is-quiet flow-core-button-neutral', type: 'button', text: '终止', onClick: () => finishTimer('abort') }) : null,
    timer ? h('button', { class: 'flow-focus-button is-quiet is-cancel flow-core-button-neutral', type: 'button', text: '取消', onClick: () => finishTimer('cancel') }) : null);
  const docLine = h('div', { class: 'flow-focus-doc-line' + (ctx.current ? '' : ' flow-focus-doc-line-empty'), text: ctx.current ? ctx.current.name : '未打开文档，将进行纯专注' });
  const statCell = (label, value, unit) => h('div', { class: 'flow-stat-cell flow-card is-fill is-compact' },
    h('div', { class: 'flow-stat-label', text: label }),
    h('div', { class: 'flow-stat-value' }, h('span', { text: value }), h('span', { class: 'flow-stat-unit flow-unit', text: unit })));
  const stats = h('div', { class: 'flow-focus-stats flow-stat-grid' },
    statCell('今日番茄', String(todaySessions.length), '个'),
    statCell('今日专注', String(minutes(todaySessions)), '分'),
    statCell('本周番茄', String(weekSessions.length), '个'),
    statCell('本周专注', String(minutes(weekSessions)), '分'));
  const statsHead = h('div', { class: 'flow-focus-stats-head' },
    h('button', {
      class: 'flow-focus-stats-title flow-focus-stats-link flow-title-3', type: 'button', text: '统计',
      'aria-label': '打开专注报表', title: '打开专注报表',
      onClick: () => ctx.actions && ctx.actions.openReportTime ? ctx.actions.openReportTime('番茄时钟') : ctx.actions && ctx.actions.openView && ctx.actions.openView('report', 'time'),
    }));
  // 时段分布（demo: summary-widget > module-head(标题+图例 少▫▫▫▫多) + half-bottom(hours+axis)）
  const hourCounts = Array.from({ length: 24 }, () => 0);
  for (const s0 of sessions) { const h0 = new Date(s0.start).getHours(); if (hourCounts[h0] !== undefined) hourCounts[h0] += 1; }
  const hourMax = Math.max(1, ...hourCounts);
  const hours = h('div', { class: 'flow-focus-hours' }, hourCounts.map((count, hh) => {
    const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / hourMax) * 4));
    return h('div', { class: `flow-focus-hour-cell flow-heat-cell is-l${level} is-heat-${level}`, title: `${hh} 时 ${count} 个番茄`, 'aria-label': `${hh} 时 ${count} 个番茄` });
  }));
  const hoursAxis = h('div', { class: 'flow-focus-hours-axis' }, [0, 6, 12, 18, 23].map(hh => h('span', { text: `${hh} 时` })));
  const heatLegend = h('span', { class: 'flow-focus-heat-legend' },
    h('span', { text: '少' }),
    [1, 2, 3, 4].map(l => h('span', { class: `flow-focus-heat-swatch flow-heat-cell is-l${l} is-heat-${l}` })),
    h('span', { text: '多' }));
  const hoursWidget = h('div', { class: 'flow-focus-summary-widget' },
    h('div', { class: 'flow-focus-module-head' },
      h('span', { class: 'flow-focus-module-title', text: '时段分布' }), heatLegend),
    h('div', { class: 'flow-focus-half-bottom' }, hours, hoursAxis));
  // 完成情况（demo: split-bar.flow-bar-track.is-mid + split-legend 两行带色块）
  const splitWidget = h('div', { class: 'flow-focus-summary-widget' },
    h('div', { class: 'flow-focus-module-head' },
      h('span', { class: 'flow-focus-module-title', text: '完成情况' }),
      h('span', { class: 'flow-focus-rate-value', text: `完成率 ${rate}%` })),
    h('div', { class: 'flow-focus-split-bar flow-bar-track is-mid' },
      h('div', { class: 'flow-focus-split-completed flow-bar-fill is-strong', style: { width: `${rate}%` } }),
      h('div', { class: 'flow-focus-split-abandoned', style: { width: `${100 - rate}%` } })),
    h('div', { class: 'flow-focus-split-legend' },
      h('div', { class: 'flow-focus-split-row' },
        h('span', { class: 'flow-focus-heat-swatch flow-heat-cell is-l4 is-heat-4' }),
        h('span', { class: 'flow-focus-split-name', text: '完成' }),
        h('span', { class: 'flow-focus-split-num' }, h('span', { text: `${completed} 个` }), h('span', { class: 'flow-focus-split-percent', text: `${rate}%` }))),
      h('div', { class: 'flow-focus-split-row' },
        h('span', { class: 'flow-focus-heat-swatch flow-heat-cell is-abandoned' }),
        h('span', { class: 'flow-focus-split-name', text: '中途终止' }),
        h('span', { class: 'flow-focus-split-num' }, h('span', { text: `${abandoned} 个` }), h('span', { class: 'flow-focus-split-percent', text: `${100 - rate}%` })))));
  const summaryWidgets = h('div', { class: 'flow-focus-summary-widgets' }, hoursWidget, splitWidget);
  const primary = h('div', { class: 'flow-focus-primary' }, dial, controls, docLine,
    h('hr', { class: 'flow-focus-hairline' }), statsHead, stats);

  const docName = path => {
    const rec = (ctx.records || []).find(r => r.path === path);
    return rec ? rec.name : String(path || '').replace(/^.*\//, '').replace(/\.md$/, '');
  };
  const recordsList = sessions.slice().reverse().slice(0, 30).map(s0 => {
    const d = new Date(s0.start);
    const label = `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    const secs = Math.round(s0.seconds || 0);
    const duration = secs >= 60 ? `${Math.round(secs / 60)} 分钟` : secs > 0 ? `${secs} 秒` : '—';
    return h('div', { class: 'flow-focus-recent-row' },
      h('span', { class: 'flow-focus-recent-time', text: label }),
      h('span', { class: 'flow-focus-recent-duration', text: duration }),
      s0.status && s0.status !== 'completed' ? h('span', { class: 'flow-focus-recent-outcome', text: '· 放弃' }) : null,
      s0.path
        ? h('button', {
          class: 'flow-focus-recent-doc', type: 'button', text: docName(s0.path), title: s0.path,
          'aria-label': `打开绑定文档 ${docName(s0.path)}`,
          onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(s0.path),
        })
        : h('span', { class: 'flow-focus-recent-doc is-empty', text: '—' }));
  });
  const recordsSection = h('div', { class: 'flow-focus-wide-records flow-core-report-section flow-focus-records-section flow-card is-frame' },
    h('div', { class: 'flow-focus-stats-head' },
      h('span', { class: 'flow-focus-stats-title flow-title-3', text: '专注记录' }),
      h('span', { class: 'flow-focus-stats-asof', text: '最近 30 条' })),
    h('div', { class: 'flow-focus-recent' },
      recordsList.length ? recordsList : h('div', { class: 'flow-quick-capture-empty', text: '还没有专注记录，开始一次专注后会出现在这里。' })));
  const secondary = h('div', { class: 'flow-focus-secondary' },
    h('div', { class: 'flow-focus-summary' }, summaryWidgets),
    recordsSection);
  return h('div', { class: 'flow-focus-panel' },
    h('div', { class: 'flow-focus-layout' }, primary, secondary));
}

// ---------------------------------------------------------------------------
// 打卡
// ---------------------------------------------------------------------------
function checkinPanel(ctx) {
  const state = ctx.state || (ctx.state = {});
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const checks = ctx.app.checks || {};
  const mode = state.checkinMode || 'grid'; // grid=周格, list=清单
  const offset = state.checkinWeek || 0;
  const today = new Date(ctx.now);
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + offset * 7);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
  const dayKeys = days.map(d => dayKey(d));
  const weekNo = (() => { const t = new Date(monday); t.setDate(t.getDate() + 3); const firstThu = new Date(t.getFullYear(), 0, 4); return Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getDay() + 6) % 7)) / 7) + 1; })();
  const todayKey = dayKey(today);
  const doneToday = habits.filter(x => checks[x.id + '|' + todayKey] && checks[x.id + '|' + todayKey].checked).length;
  const doneWeek = habits.reduce((a, h) => a + dayKeys.filter(k => checks[h.id + '|' + k] && checks[h.id + '|' + k].checked).length, 0);
  const totalWeek = habits.length * 7;
  const weekRate = totalWeek ? Math.round((doneWeek / totalWeek) * 100) : 0;
  const streak = (habit) => {
    let n = 0;
    const d = new Date(today);
    if (!(checks[habit.id + '|' + todayKey] && checks[habit.id + '|' + todayKey].checked)) d.setDate(d.getDate() - 1);
    while (checks[habit.id + '|' + dayKey(d)] && checks[habit.id + '|' + dayKey(d)].checked) { n++; d.setDate(d.getDate() - 1); }
    return n;
  };
  const longest = habits.length ? Math.max(...habits.map(streak)) : 0;
  const fullDays = dayKeys.filter(k => habits.length && habits.every(h => checks[h.id + '|' + k] && checks[h.id + '|' + k].checked)).length;

  const seg = h('div', { class: 'flow-checkin-seg flow-panel-tabs' },
    h('button', { class: ['flow-checkin-seg-button', 'flow-panel-tab', mode === 'list' ? 'is-active' : ''], type: 'button', text: '清单', onClick: () => { state.checkinMode = 'list'; if (ctx.rerender) ctx.rerender(); } }),
    h('button', { class: ['flow-checkin-seg-button', 'flow-panel-tab', mode === 'grid' ? 'is-active' : ''], type: 'button', text: '周格', onClick: () => { state.checkinMode = 'grid'; if (ctx.rerender) ctx.rerender(); } }));
  const nav = h('div', { class: 'flow-checkin-week-nav' },
    mode === 'grid' ? h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': '上一周', text: '‹', onClick: () => { state.checkinWeek = offset - 1; if (ctx.rerender) ctx.rerender(); } }) : null,
    h('span', { class: 'flow-checkin-week-label', text: `第 ${weekNo} 周` }),
    mode === 'grid' ? h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': '下一周', text: '›', onClick: () => { state.checkinWeek = offset + 1; if (ctx.rerender) ctx.rerender(); } }) : null);
  const head = h('div', { class: 'flow-checkin-view-head' }, seg, nav);
  const rangeText = `${days[0].getMonth() + 1} 月 ${days[0].getDate()} 日 – ${days[6].getMonth() + 1} 月 ${days[6].getDate()} 日`;
  // demo 清单模式：单日「11 月 24 日 · 周二」；周格模式：整周区间
  const listDateText = `${today.getMonth() + 1} 月 ${today.getDate()} 日 · 周${weekdayCN(today)}`;
  const dayHead = h('div', { class: 'flow-checkin-day-head' },
    h('span', { class: 'flow-checkin-day-title', text: mode === 'list' ? listDateText : rangeText }),
    h('span', { class: 'flow-checkin-day-meta' }, h('span', { text: '今日 ' }), h('span', { class: 'flow-checkin-day-meta-done', text: String(doneToday) }), h('span', { text: ` / ${habits.length}` })));
  const gridHead = h('div', { class: 'flow-checkin-grid-head' }, h('span', { text: '' }),
    ['一', '二', '三', '四', '五', '六', '日'].map((w, i) => h('span', { class: dayKeys[i] === todayKey ? 'is-today' : '', text: w })));
  const grid = h('div', { class: 'flow-checkin-grid' }, habits.map(habit => h('div', { class: 'flow-checkin-grid-row' },
    h('span', { class: 'flow-checkin-grid-name', title: habit.name, text: habit.name }),
    days.map(d => {
      const key = habit.id + '|' + dayKey(d);
      const on = checks[key] && checks[key].checked;
      const isToday = dayKey(d) === todayKey;
      const future = dayKey(d) > todayKey;
      const cls = ['flow-checkin-cell'];
      if (on) cls.push('is-hit');
      if (isToday) cls.push('is-today');
      if (future) cls.push('is-future');
      const cell = h('button', { class: cls.join(' '), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-label': `${habit.name} ${dayKey(d)}${on ? ' 已打卡' : ''}`, disabled: future ? '' : null });
      cell.addEventListener('click', () => {
        if (future) return;
        // 先本地翻格，别等整页重绘（否则每点一下都像刷新一遍）
        const next = !cell.classList.contains('is-hit');
        cell.classList.toggle('is-hit', next);
        cell.setAttribute('aria-pressed', next ? 'true' : 'false');
        if (ctx.actions && ctx.actions.setHabit) {
          Promise.resolve(ctx.actions.setHabit(habit.id, dayKey(d), next))
            .then(() => { if (ctx.rerender) return ctx.rerender(); })
            .catch(() => {});
        }
        if (ctx.actions && ctx.actions.notify) ctx.actions.notify(next ? `已完成 今天「${habit.name}」打卡` : `已取消 今天「${habit.name}」打卡`);
      });
      return cell;
    }))));
  const listView = mode === 'list'
    ? h('div', { class: 'flow-checkin-grid' }, habits.map(habit => {
      const on = checks[habit.id + '|' + todayKey] && checks[habit.id + '|' + todayKey].checked;
      return h('div', { class: 'flow-checkin-grid-row' },
        h('span', { class: 'flow-checkin-grid-name', title: habit.name, text: habit.name }),
        h('button', { class: ['flow-checkin-cell', on ? 'is-hit' : '', 'is-today'].join(' '), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-label': habit.name + ' 今天', onClick: e => {
          const cell = e.currentTarget;
          const next = !cell.classList.contains('is-hit');
          cell.classList.toggle('is-hit', next);
          cell.setAttribute('aria-pressed', next ? 'true' : 'false');
          if (ctx.actions && ctx.actions.setHabit) {
            Promise.resolve(ctx.actions.setHabit(habit.id, todayKey, next))
              .then(() => { if (ctx.rerender) return ctx.rerender(); })
              .catch(() => {});
          }
          if (ctx.actions && ctx.actions.notify) ctx.actions.notify(next ? `已完成 今天「${habit.name}」打卡` : `已取消 今天「${habit.name}」打卡`);
        } }),
        h('span', { class: 'flow-checkin-day-meta', text: `连续 ${streak(habit)} 天` }));
    }))
    : grid;
  const statCell = (label, value, unit) => h('div', { class: 'flow-stat-cell flow-card is-fill is-compact' },
    h('div', { class: 'flow-stat-label', text: label }),
    h('div', { class: 'flow-stat-value' }, h('span', { text: value }), unit ? h('span', { class: 'flow-stat-unit flow-unit', text: unit }) : null));
  const statsHead = h('div', { class: 'flow-checkin-stats-head' },
    h('button', {
      class: 'flow-checkin-stats-title flow-checkin-stats-link flow-title-3', type: 'button', text: '统计',
      'aria-label': '打开打卡统计报表', title: '打开打卡统计报表',
      onClick: () => ctx.actions && ctx.actions.openReportTime ? ctx.actions.openReportTime('打卡统计') : ctx.actions && ctx.actions.openView && ctx.actions.openView('report', 'time'),
    }),
    h('span', { class: 'flow-checkin-stats-scope', text: '本周' }));
  const stats = h('div', { class: 'flow-checkin-stats flow-stat-grid' },
    statCell('今日完成', String(doneToday), ` / ${habits.length}`),
    statCell('本周完成率', String(weekRate), '%'),
    statCell('最长连续', String(longest), ' 天'),
    statCell('本周全勤', String(fullDays), ' 天'));
  const archivedCount = (ctx.app.habits || []).filter(x => x.archived).length;
  const manageMeta = `${habits.length} 个使用中` + (archivedCount ? ` · ${archivedCount} 个已归档` : '');
  const manage = h('div', { class: 'flow-checkin-manage-entry' },
    h('div', { class: 'flow-checkin-manage-entry-copy' },
      h('div', { class: 'flow-checkin-manage-entry-title', text: '打卡目标' }),
      h('div', { class: 'flow-checkin-manage-entry-meta', text: manageMeta })),
    h('button', { class: 'flow-checkin-manage-open flow-core-button-normal', type: 'button', text: '管理打卡目标', onClick: () => openHabitDialog(ctx) }));
  const writeJournal = () => {
    const actions = ctx.actions || {};
    const notify = t => actions.notify && actions.notify(t);
    if (typeof actions.writeHabitsToDaily === 'function') {
      Promise.resolve(actions.writeHabitsToDaily(todayKey)).then(() => notify('已将今日打卡写入日笔记')).catch(err => notify((err && err.message) || '写入失败'));
      return;
    }
    // 没有专门 action 时：把今天的打卡状态重写一遍（core.setHabit 在开启 writeHabits 时会写日笔记），再打开日笔记
    const pending = habits.map(habit => {
      const on = !!(checks[habit.id + '|' + todayKey] && checks[habit.id + '|' + todayKey].checked);
      return actions.setHabit ? Promise.resolve(actions.setHabit(habit.id, todayKey, on)).catch(() => null) : null;
    }).filter(Boolean);
    Promise.resolve(Promise.all(pending)).then(() => {
      notify('已将今日打卡写入日笔记');
      if (actions.openToday) actions.openToday();
    }).catch(() => notify('写入日笔记失败'));
  };
  const journal = h('div', { class: 'flow-checkin-journal-zone' },
    h('button', { class: 'flow-checkin-manage-open flow-checkin-journal-write flow-core-button-neutral', type: 'button', text: '将打卡动态写入日笔记', onClick: writeJournal }));
  return h('div', { class: 'flow-checkin-panel' },
    h('div', { class: 'flow-checkin-layout' },
      h('div', { class: 'flow-checkin-primary-col' }, head, dayHead, mode === 'grid' ? gridHead : null, listView,
        h('hr', { class: 'flow-checkin-hairline' }), statsHead, stats,
        h('hr', { class: 'flow-checkin-hairline' }), manage,
        h('hr', { class: 'flow-checkin-hairline' }), journal)));
}

// ---------------------------------------------------------------------------
// 河流（Time River 并入 OpenFlow 后取代原「专注」页签）
// ---------------------------------------------------------------------------
function riverPanel(ctx) {
  const host = h('div', { class: 'flow-river-host' });
  const river = ctx.plugin && ctx.plugin.river;
  if (!river) return h('div', { class: 'flow-note', text: '河流模块未加载' });
  window.setTimeout(() => river.mountEmbedded(host, { group: 'panel' }), 0);
  return host;
}

// ---------------------------------------------------------------------------
// shell
// ---------------------------------------------------------------------------
function render(root, ctx, opts = {}) {
  const state = ctx.state || (ctx.state = {});
  const LABELS = { 动作: 'dock', 速记: 'capture', 收藏: 'recent', 创作: 'creation', 河流: 'river', 打卡: 'checkin' };
  const rawTab = state.tab || opts.tab || ctx.tab || 'dock';
  const tab = TABS.some(t => t[0] === rawTab) ? rawTab : (LABELS[rawTab] || 'dock');
  const riverHost = ctx.plugin && ctx.plugin.river;
  if (riverHost) riverHost.unmountGroup('panel');
  root.textContent = '';
  ctx.__panelRoot = root;
  const leaf = surface(root, ctx, 'flow-core-unified-panel');
  const views = {
    dock: () => actionDock(ctx),
    capture: () => capturePanel(ctx),
    recent: () => recentPanel(ctx),
    creation: () => creationPanel(ctx),
    river: () => riverPanel(ctx),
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
