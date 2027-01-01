'use strict';
const { resolveDark, themeModal } = require('../theme');
const R = require('../rewards');
/*
 * src/views/views.js — Obsidian ItemView wrappers for the three OpenFlow views.
 *
 * The actual UI lives in src/views/{report,action,panel}.js as plain DOM
 * renderers fed by a context object (see design/SPEC.md). This file is the only
 * place that talks to the Obsidian workspace: it builds ctx from Core, wires the
 * action callbacks and re-renders on data changes.
 */
const { ItemView, Modal, Platform, TFile, Setting, Menu } = require('obsidian');
const M = require('../model');
const TM = require('../task-model');
const report = require('./report');
const action = require('./action');
const panel = require('./panel');
const { searchSelect } = require('../ui/search');
const modalForm = require('../ui/modal-form');

function buildRecords(core) {
  if (core._viewRecords?.revision === core.index?.revision && core.index?.revision !== undefined) return core._viewRecords.value;
  const value = core.files().map(r => ({
    path: r.path,
    name: r.name,
    type: r.type,
    status: r.status || '',
    canonicalStatus: r.canonicalStatus || '',
    noteType: M.one(r.fm && r.fm['笔记类型']) || '',
    created: r.created,
    modified: r.modified,
    words: r.words || 0,
    links: r.links || [],
    fm: r.fm || {},
    body: r.body || '',
    file: r.file,
  }));
  core._viewRecords = { revision: core.index?.revision, value };
  return value;
}

/** 视图内部自己的 .view-content 是滚动容器；重绘时把滚动位置带过去，避免整页跳回顶部。 */
const SCROLL_SELECTOR = '.workspace-leaf-content > .view-content';
async function rerenderView(view) {
  const host = view.contentEl;
  const before = (host && host.querySelector(SCROLL_SELECTOR)) || host;
  const top = before ? before.scrollTop || 0 : 0;
  const left = before ? before.scrollLeft || 0 : 0;
  await view.render();
  const after = (view.contentEl && view.contentEl.querySelector(SCROLL_SELECTOR)) || view.contentEl;
  if (after) {
    if (top) after.scrollTop = top;
    if (left) after.scrollLeft = left;
  }
}

async function buildCtx(plugin, view, tab) {
  const p = plugin;
  const records = buildRecords(p.core);
  if (view instanceof ActionView) (view._uiState ||= {}).actionTierCollapsed = { ...p.data.actionTierCollapsed };
  // Renderers switch tabs using the same ctx. A lazy getter supports that
  // without loading captures for task/action pages which never use them.
  const appData = Object.assign({}, p.data);
  Object.defineProperty(appData, 'captures', { enumerable: true, get() {
    try { return p.core.captureSnapshot ? p.core.captureSnapshot() : (p.data.captures || []); } catch (_) { return []; }
  } });
  const ctx = {
    now: new Date(),
    state: view ? (view._uiState || (view._uiState = {})) : {},
    records,
    current: (() => { try { const r = p.core.current(); return r ? { path: r.path, name: r.name, type: r.type, words: r.words || 0 } : null; } catch (_) { return null; } })(),
    app: appData,
    plugin: p,
    settings: p.settings,
    mobile: !!Platform.isMobile,
    tablet: !!Platform.isTablet,
    dark: resolveDark(p),
    tab,
    actions: {
      saveActionFolds(map) { p.data.actionTierCollapsed = { ...map }; return p.guard(() => p.saveData()); },
      openPath(path) {
        const file = p.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) return;
        if (view instanceof ActionView && records.some(r => r.path === path && ['Task', 'Project'].includes(r.type))) {
          return p.guard(() => view.openActionNote(file));
        }
        return p.app.workspace.getLeaf(false).openFile(file);
      },
      openTab(t) { if (view) { view.tab = t; view.render(); } },
      openView(name, t) {
        if (name === 'report') p.openReport(t);
        else if (name === 'action') p.openAction();
        else if (name === 'shop') return p.openShop();
        else if (name === 'history-open') p.openHistory('打开历史');
        else if (name === 'history-modified') p.openHistory('修改历史');
        else if (name === 'panel') p.openPanel(t);
      },
      notify(text) { p.notify(text); },
      patch(path, fields) { return p.core.patch(path, fields); },
      complete(path) { return p.core.complete(path); },
      changeStatus(path) {
        const rec = p.core.index.get(path);
        if (!rec || !['Task', 'Project'].includes(rec.type)) return p.notify('请先打开任务或项目');
        const TM = require('../task-model');
        const canonical = !!TM.kind(rec.rawFm || {});
        const states = TM.states(rec.type);
        const selected = TM.normalizeStatus(rec.type, canonical ? rec.rawFm.status : rec.status) || TM.defaultStatus(rec.type);
        const editableReward = rec.type === 'Task' && selected !== 'done' && !R.receiptOf(rec.rawFm);
        const modal = new FieldsModal(p, {
          title: rec.type === 'Project' ? '项目详情' : '任务详情', desc: rec.name,
          fields: [{key: 'status', label: '状态', type: 'select', value: selected,
            options: states.map(s => [s, TM.STATUS_LABELS[s]])},
            ...(editableReward ? [{ key: 'reward', label: '完成奖励（积分，可选）', value: R.rewardOf(rec.rawFm), inputMode: 'numeric' }] : []),
            ...(rec.fm?.['完成时间'] || rec.rawFm?.completed_date ? [{ key: 'completedAt', label: '完成时间', type: 'static', value: rec.fm?.['完成时间'] || rec.rawFm?.completed_date }] : [])],
          onSubmit: async values => {
            if (!states.includes(values.status)) throw Error('状态无效');
            const current = p.core.index.get(rec.file.path);
            if (!current) throw Error('任务已不存在，请重新打开');
            const reward = editableReward ? { [R.POINTS]: R.points(values.reward) } : {};
            if (canonical) await p.core.patch(current.path, {
              ...reward, status: values.status,
              ...(values.status === 'done' ? { completed_date: current.rawFm?.completed_date || current.fm?.completed_date || M.localStamp() } : {}),
            });
            else await p.core.patch(current.path, {...reward, Status: {inbox:'Inbox',todo:'Todo',doing:'Doing',done:'Done',abandon:'Cancel'}[values.status],
              完成时间: values.status === 'done' ? (current.rawFm?.['完成时间'] || current.fm?.['完成时间'] || M.localStamp()) : null});
            p.notify('状态已更改：' + TM.STATUS_LABELS[values.status]);
          },
        });
        modal.open();
        return modal;
      },
      editObject(path) {
        const rec = p.core.index.get(path);
        if (!rec || !['Task', 'Project'].includes(rec.type)) { p.notify('请先打开任务或项目'); return; }
        const { ManagementModal } = require('../management');
        const modal = new ManagementModal(p, rec.type);
        modal.openEditor(rec);
        return modal;
      },
      schedule(path, start, end) { return p.core.schedule(path, start, end); },
      capture(text, date) { return p.core.capture(text, date); },
      convertCapture(c, type, title) { return p.core.convertCapture(c, type, title); },
      deleteCapture(c) { return p.core.deleteCapture(c); },
      refresh() { if (view) view.render(); else p.refreshViews(); },
      toggleTheme() { return p.runAction('theme'); },
      pickTheme() { new ThemeColorModal(p).open(); },
      openCustomRange() { new CustomRangeModal(p, ctx).open(); },
      showMenu(items, evt) {
        const menu = new Menu();
        for (const item of items || []) {
          if (!item) continue;
          if (item.separator) { menu.addSeparator(); continue; }
          menu.addItem(i => {
            i.setTitle(item.title || '');
            if (item.icon && i.setIcon) i.setIcon(item.icon);
            if (item.disabled && i.setDisabled) i.setDisabled(true);
            i.onClick(() => { if (typeof item.run === 'function') item.run(); });
          });
        }
        try {
          if (evt && typeof menu.showAtMouseEvent === 'function') menu.showAtMouseEvent(evt);
          else if (typeof menu.showAtPosition === 'function') menu.showAtPosition({ x: (evt && evt.clientX) || 96, y: (evt && evt.clientY) || 96 });
        } catch (_) { /* ignore */ }
      },
      setDockCommon(ids) {
        if (ids === null || ids === undefined) delete p.data.dockCommon;
        else p.data.dockCommon = Array.from(new Set((ids || []).filter(id => typeof id === 'string')));
        return p.guard(async () => {
          await p.saveData();
          if (view) await rerenderView(view);
          else p.refreshViews();
        });
      },
      create(type) {
        if (p.settings.vaultMode === 'adapted') {
          if (type === 'Task') return p.openQuickTask();
          if (type === 'Project') {
            const { ManagementModal } = require('../management');
            const modal = new ManagementModal(p, type);
            modal.quick = true;
            return modal.open();
          }
        }
        return new QuickCreateModal(p, type).open();
      },
      createTaskTitle(title) {
        const t = String(title || '').trim();
        if (!t) { p.notify('请输入任务标题'); return Promise.resolve(null); }
        return p.guard(async () => {
          const file = await p.core.createObject('Task', t);
          const path = file && file.path ? file.path : '';
          p.notify('已新建任务：' + t);
          return path;
        });
      },
      createBase() { return this.createAndOpen(() => p.core.createBase()); },
      createCanvas() { return this.createAndOpen(() => p.core.createCanvas()); },
      createAndOpen(create) {
        return p.guard(async () => {
          const file = await create();
          await p.openFile(file);
          if (Platform.isMobile || p.app.isMobile) p.app.workspace.rightSplit?.collapse?.();
          return file;
        });
      },
      openToday() { return p.guard(async () => p.openFile(await p.core.periodic('day'))); },
      openDay(key) { return p.guard(async () => p.openFile(await p.core.periodic('day', new Date(String(key) + 'T12:00:00')))); },
      openPeriodic(kind, date) { const d = date instanceof Date ? date : new Date(); return p.guard(async () => p.openFile(await p.core.periodic(kind, d))); },
      openBase(type, status) {
        if(p.settings.vaultMode==='adapted'&&['Task','Project'].includes(type)){return p.openManagement(type,status);}
        const names = { Task: '任务', Project: '项目', Note: '笔记', Area: '领域', Info: '剪藏' };
        const label = names[type] || '任务';
        const path = `主页/${label}总览.base`;
        const file = p.app.vault.getAbstractFileByPath(path);
        if (file instanceof TFile) {
          return p.app.workspace.getLeaf(false).openFile(file).then(() => status);
        }
        p.notify('还没有生成「' + label + '总览」Base，可在插件设置里补建主页 Base');
        return Promise.resolve(null);
      },
      openReportTime(sub) {
        return Promise.resolve(p.openReport('time')).then(leaf => {
          if (leaf && leaf.view) {
            const st = leaf.view._uiState || (leaf.view._uiState = {});
            st.reportTab = 'time';
            st.timeView = sub;
            if (leaf.view.render) return leaf.view.render();
          }
          return null;
        });
      },
      setHabit(id, date, checked) { return p.guard(() => p.core.setHabit(id, date, checked)); },
      focusStart() { return p.guard(() => p.core.startFocus(p.core.current()?.path)); },
      focusToggle() { const t = p.data.timer; return p.guard(() => t && t.status === 'running' ? p.core.pauseFocus() : p.core.resumeFocus()); },
      focusFinish() { return p.guard(() => p.core.finishFocus('completed')); },
      focusAbort() { return p.guard(() => p.core.finishFocus('abandoned')).then(() => rerenderView(view)); },
      focusCancel() { return p.guard(() => p.core.cancelFocus()).then(() => rerenderView(view)); },
      setFocusMinutes(n) {
        const m = Math.min(180, Math.max(5, Number(n) || 45));
        p.settings.focusMinutes = m;
        return p.guard(() => p.saveSettings()).then(() => rerenderView(view));
      },
      archiveHabit(id, archived) {
        const habit = (p.data.habits || []).find(x => x.id === id);
        if (!habit) return Promise.resolve();
        habit.archived = archived !== false;
        return p.guard(() => p.saveData()).then(() => rerenderView(view));
      },
      restoreHabit(id) {
        const habit = (p.data.habits || []).find(x => x.id === id);
        if (!habit) return Promise.resolve();
        habit.archived = false;
        return p.guard(() => p.saveData()).then(() => rerenderView(view));
      },
      writeHabitsToDaily(date) {
        const key = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : (p.core && p.core.todayKey ? p.core.todayKey() : new Date().toISOString().slice(0, 10));
        if (p.settings.vaultMode === 'adapted' || !p.settings.writeHabits) return p.notify('当前设置不写入日笔记');
        const checks = p.data.checks || {};
        const habits = (p.data.habits || []).filter(x => !x.archived);
        return p.guard(async () => {
          for (const h of habits) {
            const on = !!(checks[h.id + '|' + key] && checks[h.id + '|' + key].checked);
            await p.core.setHabit(h.id, key, on);
          }
          if (habits.length) p.notify('已写入打卡：' + key);
        }).then(() => rerenderView(view));
      },
      popout(kind) { return p.popout(kind); },
      addDraft(path, text) { return p.guard(() => p.core.addDraft(path, text)); },
      setGoal(path, words) {
        const n = Number(words);
        if (!Number.isFinite(n) || n < 100) { p.notify('目标字数不能小于 100'); return Promise.resolve(); }
        p.data.goals = p.data.goals || {};
        const prev = p.data.goals[path] || {};
        p.data.goals[path] = { ...prev, words: n, setAt: prev.setAt || Date.now(), updatedAt: Date.now() };
        return p.guard(() => p.saveData()).then(() => rerenderView(view));
      },
      startSprint(minutes, target) {
        const path = p.core.current() && p.core.current().path;
        if (!path) { p.notify('请先打开一篇 Markdown 文档'); return Promise.resolve(); }
        return p.guard(() => p.core.startSprint(path, minutes, target)).then(() => rerenderView(view));
      },
      stopSprint() { return p.guard(() => p.core.stopSprint()).then(() => rerenderView(view)); },
      createSchedule(payload) {
        const p2 = payload || {};
        const title = String(p2.title || '').trim() || '新日程';
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p2.date || '')) ? String(p2.date) : new Date().toISOString().slice(0, 10);
        const start = p2.start || '09:00';
        const end = p2.end || '10:00';
        return p.guard(async () => {
          const file = await p.core.createObject(p2.type || 'Task', title);
          const path = file && file.path ? file.path : (file && file.file ? file.file.path : '');
          if (path && p.core.patch) await p.core.patch(path, { '计划开始': date + 'T' + start, '计划结束': date + 'T' + end });
          p.notify('已新建日程：' + title);
          return path;
        }).then(() => rerenderView(view));
      },
      clearReminder(path, announce = false) {
        if (!path) return Promise.resolve();
        if (p.data.reminders) delete p.data.reminders[path];
        if (p.data.notified) delete p.data.notified[path];
        return p.guard(async () => { await p.saveData(); if (announce) p.notify('已取消提醒'); return rerenderView(view); });
      },
      updateCountdown(id, patch) {
        const list = p.data.countdowns || [];
        const item = list.find(c => c.id === id);
        if (!item) return Promise.resolve();
        Object.assign(item, patch || {});
        return p.guard(() => p.saveData()).then(() => rerenderView(view));
      },
      deleteCountdown(id) {
        p.data.countdowns = (p.data.countdowns || []).filter(c => c.id !== id);
        return p.guard(() => p.saveData()).then(() => rerenderView(view));
      },
      addCountdown(name, date) {
        const label = String(name || '').trim();
        if (!label) return Promise.resolve();
        p.data.countdowns = p.data.countdowns || [];
        const when = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : new Date().toISOString().slice(0, 10);
        p.data.countdowns.push({ id: 'cd' + Date.now() + Math.random().toString(36).slice(2, 6), name: label, date: when, yearly: true, archived: false });
        return p.guard(async () => { await p.saveData(); p.notify('已添加倒数：' + label + '（' + when + '）'); return rerenderView(view); });
      },
      help(title, body) { new HelpModal(p, title, body).open(); },
      editGoal(path, words) { new WritingGoalModal(p, path, words).open(); },
      editSprint() { new SprintModal(p).open(); },
      deleteDraft(id) { p.data.drafts = (p.data.drafts || []).filter(d => d.id !== id); return p.guard(() => p.saveData()).then(() => ctx.rerender && ctx.rerender()); },
      close() { try { if (view && view.leaf) view.leaf.detach(); } catch (_) { /* ignore */ } },
      openSettings() { p.openSettings(); },

      // ---- 面板「动作」页的真实实现（1.1.1 起，不再只是提示） ----
      currentPath() { const r = p.core.current(); return r ? r.path : ''; },
      requirePath() { const path = this.currentPath(); if (!path) throw new Error('请先打开一篇 Markdown 笔记'); return path; },
      copyText(text, message) {
        return Promise.resolve()
          .then(() => navigator.clipboard.writeText(String(text)))
          .then(() => { p.notify(message || '已复制'); })
          .catch(() => p.notify('当前环境不支持剪贴板'));
      },
      copyCurrentPath() { const path = this.requirePath(); return this.copyText(path, '已复制路径'); },
      copyCurrentLink() { const path = this.requirePath(); return this.copyText('[[' + path.replace(/\.md$/, '') + ']]', '已复制内链'); },
      pickRelation(type) { this.requirePath(); new RelationModal(p, { type }).open(); },
      pickRecentRelation() { this.requirePath(); new RelationModal(p, { recents: true, title: '关联最近打开' }).open(); },
      scheduleCurrent() { const path = this.requirePath(); new ScheduleModal(p, path).open(); },
      clearCurrentReminder() {
        const path = this.requirePath();
        return this.clearReminder(path, true);
      },
      setFieldToday(field) {
        const path = this.requirePath();
        const rec = p.core.index.get(path) || {};
        const canonicalKind = TM.kind(rec.rawFm || {});
        const canonicalField = field === '计划开始' ? 'start_date' : (canonicalKind === 'Project' ? 'target_date' : 'due_date');
        const raw = canonicalKind ? rec.rawFm?.[canonicalField] : (rec.rawFm?.[field] ?? rec.fm?.[field]);
        const parsed = TM.readWhen(raw);
        const value = M.dayKey() + (parsed && parsed.precision === 'minute' ? 'T' + parsed.time : '');
        return p.guard(() => p.core.patch(path, { [field]: value })).then(() => rerenderView(view));
      },
      refreshCurrent() {
        const path = this.requirePath();
        const file = p.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) throw new Error('当前文件不存在');
        return p.guard(async () => { await p.core.refreshFile(file); p.refreshViews(); p.notify('已刷新识别'); });
      },
      cleanEmptyFields() {
        const path = this.requirePath();
        const rec = p.core.index.get(path) || {};
        const fields = {};
        for (const [key, value] of Object.entries(rec.rawFm || rec.fm || {})) if (value === '' || value === null || (Array.isArray(value) && !value.length)) fields[key] = null;
        if (!Object.keys(fields).length) { p.notify('没有空属性'); return Promise.resolve(); }
        return p.guard(async () => { await p.core.patch(path, fields); p.notify('已清空空属性'); });
      },
      addEmptyField(field) {
        const path = this.requirePath();
        return p.guard(() => p.core.patch(path, { [field]: '' }, { onlyMissing: true })).then(() => rerenderView(view));
      },
      customField() {
        const path = this.requirePath();
        new FieldsModal(p, {
          title: '添加自定义属性',
          fields: [{ key: 'name', label: '属性名', value: '' }, { key: 'value', label: '属性值', value: '' }],
          onSubmit: async (v) => {
            if (!v.name) throw new Error('属性名不能为空');
            await p.core.patch(path, { [v.name]: v.value });
            p.notify('已写入属性：' + v.name);
            await rerenderView(view);
          },
        }).open();
      },
      createCustomTemplate(type) {
        new FieldsModal(p, {
          title: '新建' + (M.OBJECTS[type] || '') + '模板',
          fields: [{ key: 'name', label: '模板名', value: '' }],
          onSubmit: async (v) => {
            if (!v.name) throw new Error('模板名不能为空');
            const file = await p.core.createTemplate(type, v.name);
            if (file && file.path) await p.app.workspace.getLeaf(false).openFile(file);
            p.notify('已新建模板：' + v.name);
          },
        }).open();
      },
      openTemplate(type) {
        return p.guard(async () => {
          const file = await p.core.editDefaultTemplate(type);
          if (!(file instanceof TFile)) throw new Error('默认模板不存在，可在设置里补建');
          await p.app.workspace.getLeaf(false).openFile(file);
        });
      },
      insertRelatedBase(type) {
        const path = this.requirePath();
        return p.guard(async () => { await p.core.insertRelated(type, path); p.notify('已插入 ' + (M.OBJECTS[type] || '') + ' Base'); });
      },
      foldLists(mode) {
        const id = mode === 'unfold' ? 'editor:unfold-all' : 'editor:fold-all';
        const ok = p.app.commands.executeCommandById(id);
        if (!ok) p.notify('当前视图不支持' + (mode === 'unfold' ? '展开' : '折叠') + '，请先打开 Markdown 笔记');
        return Promise.resolve(ok);
      },
      foldCurrentFileLists() { this.requirePath(); return this.foldLists('fold'); },
      unfoldCurrentFileLists() { this.requirePath(); return this.foldLists('unfold'); },
      addCover() {
        const path = this.requirePath();
        new FieldsModal(p, {
          title: '添加封面',
          desc: '填图片链接、库内路径（工具/附件/…）或 https 地址。',
          fields: [{ key: 'cover', label: '封面', value: '' }],
          onSubmit: async (v) => {
            if (!v.cover) throw new Error('请填写封面地址');
            await p.core.patch(path, { '封面': v.cover });
            p.notify('已写入封面属性');
            await rerenderView(view);
          },
        }).open();
      },
      addTimePrefix() {
        const path = this.requirePath();
        return p.guard(async () => {
          const file = p.app.vault.getAbstractFileByPath(path);
          if (!(file instanceof TFile)) throw new Error('当前文件不存在');
          const prefix = M.dayKey().replace(/-/g, '') + ' - ';
          if (file.basename.startsWith(prefix)) { p.notify('标题已经有时间前缀'); return; }
          const dest = (file.parent ? file.parent.path + '/' : '') + prefix + file.basename + '.md';
          if (p.app.vault.getAbstractFileByPath(dest)) throw new Error('同名文件已存在');
          await p.app.fileManager.renameFile(file, dest);
          p.notify('已加时间前缀');
        });
      },
      revealFile() {
        const path = this.requirePath();
        try {
          if (p.app.commands.executeCommandById('file-explorer:reveal-active-file')) return Promise.resolve(true);
        } catch (_) { /* ignore */ }
        if (typeof p.app.showInFolder === 'function') { p.app.showInFolder(path); return Promise.resolve(true); }
        p.notify('当前环境不支持定位文件');
        return Promise.resolve(false);
      },
      toggleFileList() {
        const ok = p.app.commands.executeCommandById(Platform.isMobile ? 'app:show-left-sidebar' : 'app:toggle-left-sidebar');
        if (!ok) p.notify('当前环境不支持切换文件列表');
        return Promise.resolve(ok);
      },
      toggleReadableLineLength() {
        return p.guard(async () => {
          const vault = p.app.vault;
          const current = typeof vault.getConfig === 'function' ? vault.getConfig('readableLineLength') : true;
          if (typeof vault.setConfig === 'function') await vault.setConfig('readableLineLength', !current);
          p.notify(!current ? '已关闭全局行宽限制' : '已开启全局行宽限制');
        });
      },
      toggleStackedTabs() {
        const ok = p.app.commands.executeCommandById('workspace:toggle-stacked-tabs');
        if (!ok) p.notify('当前 Obsidian 版本不支持堆叠标签页');
        return Promise.resolve(ok);
      },
      toggleWide() {
        p.settings.wideEditor = !p.settings.wideEditor;
        return p.guard(() => p.saveSettings()).then(() => {
          if (p.applyTheme) p.applyTheme();
          p.notify(p.settings.wideEditor ? '已展开行宽' : '已恢复默认行宽');
        });
      },
      setTab(t) { if (view) { view.tab = t; return rerenderView(view); } },
    },
  };
  ctx.rerender = () => (view ? rerenderView(view) : Promise.resolve());
  return ctx;
}

/**
 * 真机上把 Obsidian 顶栏（标题 + 状态栏）的高度让出来，避免报表页签被状态栏盖住。
 *
 * 只补「顶栏真正压住视图的那部分」：缩进 = 顶栏底边 - 视图自己的顶边。
 * 早先的写法是「视图不在视口顶端就把视图顶端当成缩进」，平板上顶栏没有浮在内容上、
 * 视图本身已经排在顶栏下面，于是同一段高度被补了两遍，内容凭空掉下去一大块。
 */
function fitInsets(host) {
  if (!Platform.isMobile) { host.style.removeProperty('--openflow-inset-top'); return; }
  let top = 0;
  try {
    host.style.setProperty('--openflow-inset-top', '0px');
    top = Math.max(0, Math.round(host.getBoundingClientRect().top || 0));
  } catch (_) { top = 0; }
  let chrome = 0;
  try {
    for (const el of document.querySelectorAll('.mobile-navbar, .mobile-header, .view-header')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.bottom > 0 && r.bottom < 400) chrome = Math.max(chrome, r.bottom);
    }
  } catch (_) { chrome = 0; }
  let inset = chrome > 0 ? Math.max(0, chrome - top) : (top <= 8 ? 96 : 0);
  if (inset > 260) inset = 0;
  host.style.setProperty('--openflow-inset-top', Math.round(inset) + 'px');
}

/** Wipe the view's contentEl and let a renderer own it. */
function resetHost(view) {
  const el = view.contentEl;
  el.textContent = '';
  el.className = 'view-content openflow-host';
  return el;
}

class QuickCreateModal extends Modal {
  constructor(plugin, type) {
    super(plugin.app);
    this.p = plugin;
    this.type = type;
    this.title = ({ Task: '任务', Project: '项目', Note: '笔记', Area: '领域', Info: '剪藏' })[type] || '内容';
  }
  onOpen() {
    const p = this.p;
    const form = modalForm.mount(this, { title: '新建' + this.title, className: 'openflow-quick-create-modal' });
    const title = form.field(form.root, { label: '标题', placeholder: '输入标题', ariaLabel: '标题' });
    title.input.focus();
    let reward = null;
    if (this.type === 'Task') reward = form.field(form.root, {
      label: '完成奖励',
      placeholder: '不填则无奖励',
      inputMode: 'numeric',
      ariaLabel: '完成奖励（积分，可选）',
    });
    let area = null;
    if (this.type === 'Note') area = form.select(form.root, {
      label: '关联领域（可选）',
      ariaLabel: '关联领域',
      options: [['', '不关联'], ...p.core.files('Area').map(item => [item.path, item.name])],
    });
    const footer = form.footer();
    footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    footer.addButton('创建', {
      variant: 'primary',
      onClick: async () => {
        if (!title.input.value.trim()) { p.notify('请输入标题'); return; }
        if (this.busy) return;
        this.busy = true;
        const file = await p.guard(() => p.core.createObject(
          this.type,
          title.input.value.trim(),
          this.type === 'Task'
            ? { [R.POINTS]: R.points(reward ? reward.input.value : '') }
            : area && area.select.value
              ? { '关联领域': ['[[' + area.select.value.slice(0, -3) + ']]'] }
              : {},
        ));
        if (!file) { this.busy = false; return; }
        this.close();
        await p.guard(async () => {
          await p.openFile(file);
          if (Platform.isMobile || p.app.isMobile) p.app.workspace.rightSplit?.collapse?.();
        });
      },
    });
  }
  onClose() { this.contentEl.empty(); }
}

class WritingGoalModal extends Modal {
  constructor(plugin, path, words) {
    super(plugin.app);
    this.p = plugin;
    this.path = path || '';
    this.words = Number(words) || 0;
  }
  onOpen() {
    const form = modalForm.mount(this, {
      title: '编辑字数目标',
      subtitle: '目标只影响这个面板的进度显示，不会写入笔记。',
      className: 'openflow-goal-modal',
    });
    const preset = (this.p.data.goals && this.p.data.goals[this.path] && this.p.data.goals[this.path].words) || 2000;
    const field = form.field(form.root, {
      label: '目标字数',
      type: 'number',
      min: 100,
      step: 100,
      value: String(preset),
      ariaLabel: '目标字数',
    });
    const input = field.input;
    const presetRow = document.createElement('div');
    presetRow.className = 'flow-form-preset-row openflow-goal-presets';
    form.root.appendChild(presetRow);
    for (const n of [500, 1000, 1500, 2000, 3000]) {
      const b = modalForm.button(n + ' 字', {
        variant: 'neutral',
        small: true,
        onClick: () => { input.value = String(n); },
      });
      presetRow.appendChild(b);
    }
    const footer = form.footer();
    footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    footer.addButton('保存目标', {
      variant: 'primary',
      onClick: async () => {
        const n = Number(input.value);
        if (!Number.isFinite(n) || n < 100) { this.p.notify('请输入不小于 100 的目标字数'); return; }
        await this.p.guard(() => this.p.data.goals && 0);
        this.p.data.goals = this.p.data.goals || {};
        const prev = this.p.data.goals[this.path] || {};
        this.p.data.goals[this.path] = { ...prev, words: n, setAt: prev.setAt || Date.now(), updatedAt: Date.now() };
        await this.p.guard(() => this.p.saveData());
        this.p.refreshViews();
        this.p.notify('字数目标已调整为 ' + n + ' 字');
        this.close();
      },
    });
    try { input.focus(); } catch (_) {}
  }
  onClose() { this.contentEl.empty(); }
}

class SprintModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.p = plugin;
  }
  onOpen() {
    const form = modalForm.mount(this, {
      title: '开始写作冲刺',
      subtitle: '冲刺按当前文档的净增字数计算。',
      className: 'openflow-goal-modal',
    });
    const minuteField = form.field(form.root, {
      label: '冲刺时长（分钟）',
      type: 'number',
      min: 1,
      max: 720,
      value: String(this.p.settings.focusMinutes || 25),
      ariaLabel: '冲刺时长（分钟）',
    });
    const targetField = form.field(form.root, {
      label: '目标字数',
      type: 'number',
      min: 1,
      value: '500',
      ariaLabel: '目标字数',
    });
    const minuteInput = minuteField.input;
    const targetInput = targetField.input;
    const presetRow = document.createElement('div');
    presetRow.className = 'flow-form-preset-row openflow-goal-presets';
    form.root.appendChild(presetRow);
    for (const [m, t] of [[15, 300], [25, 500], [45, 1000]]) {
      const b = modalForm.button(`${m} 分钟 · ${t} 字`, {
        variant: 'neutral',
        small: true,
        onClick: () => { minuteInput.value = String(m); targetInput.value = String(t); },
      });
      presetRow.appendChild(b);
    }
    const footer = form.footer();
    footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    footer.addButton('开始冲刺', {
      variant: 'primary',
      onClick: async () => {
        try {
          await this.p.guard(() => this.p.core.startSprint(
            this.p.core.current() && this.p.core.current().path,
            Number(minuteInput.value),
            Number(targetInput.value),
          ));
          this.close();
        } catch (err) { this.p.notify((err && err.message) || '无法开始冲刺'); }
      },
    });
  }
  onClose() { this.contentEl.empty(); }
}

/** 报表「自定义」时间范围弹窗（demo: modal.flow-core-modal.flow-time-range-modal）。 */
class CustomRangeModal extends Modal {
  constructor(plugin, ctx) {
    super(plugin.app);
    this.p = plugin;
    this.ctx = ctx || {};
  }
  onOpen() {
    themeModal(this, this.p);
    const shared = require('./report/shared');
    const ctx = this.ctx;
    const pad2 = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const today = ymd(new Date());
    const spec = shared.getRangeSpec(ctx);
    const startKey = spec.startKey || ymd(new Date(Date.now() - 29 * 86400000));
    const endKey = spec.endKey || today;

    try { this.modalEl.addClass('flow-core-modal', 'flow-time-range-modal'); } catch (_) { /* ignore */ }
    this.titleEl.setText('自定义时间范围');
    const { contentEl } = this;
    contentEl.addClass('flow-core-modal-content');
    contentEl.createEl('p', { cls: 'flow-time-range-modal-note', text: '开始和结束日期都会计入统计；结束日期不能晚于今天。' });

    const row = (name, value) => {
      const item = contentEl.createDiv({ cls: 'setting-item' });
      item.createDiv({ cls: 'setting-item-info' }).createDiv({ cls: 'setting-item-name', text: name });
      const control = item.createDiv({ cls: 'setting-item-control' });
      const input = control.createEl('input', { cls: 'flow-input' });
      input.setAttribute('type', 'date');
      input.setAttribute('aria-label', name);
      input.setAttribute('max', today);
      input.value = value;
      return input;
    };
    const startInput = row('开始日期', startKey);
    const endInput = row('结束日期', endKey);
    endInput.setAttribute('min', startInput.value);
    startInput.addEventListener('change', () => { endInput.setAttribute('min', startInput.value); });

    const actions = contentEl.createDiv({ cls: 'modal-button-container flow-time-range-modal-actions' });
    const cancel = actions.createEl('button', { cls: 'flow-core-button-neutral', text: '取消' });
    cancel.setAttribute('type', 'button');
    cancel.onclick = () => this.close();
    const apply = actions.createEl('button', { cls: 'flow-core-button-primary mod-cta', text: '应用' });
    apply.setAttribute('type', 'button');
    apply.onclick = () => {
      const sk = String(startInput.value || '');
      const ek = String(endInput.value || '');
      if (!sk || !ek) { this.p.notify('请选择开始和结束日期'); return; }
      if (sk > ek) { this.p.notify('开始日期不能晚于结束日期'); return; }
      if (ek > today) { this.p.notify('结束日期不能晚于今天'); return; }
      shared.setCustomRange(ctx, sk, ek);
      this.close();
    };
  }
  onClose() { this.contentEl.empty(); }
}

class HelpModal extends Modal {
  constructor(plugin, title, body) {
    super(plugin.app);
    this.p = plugin;
    this.helpTitle = title || '说明';
    this.helpBody = body || '';
  }
  onOpen() {
    themeModal(this, this.p);
    const { contentEl } = this;
    contentEl.addClass('openflow-help-modal');
    contentEl.createEl('h3', { text: this.helpTitle });
    const wrap = contentEl.createDiv({ cls: 'openflow-help-body' });
    for (const line of String(this.helpBody).split('\n')) {
      if (line.trim()) wrap.createEl('p', { text: line });
    }
    const actions = contentEl.createDiv({ cls: 'openflow-goal-actions' });
    const ok = actions.createEl('button', { text: '知道了', cls: 'mod-cta' });
    ok.setAttribute('type', 'button');
    ok.onclick = () => this.close();
  }
  onClose() { this.contentEl.empty(); }
}

class ThemeColorModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.p = plugin;
  }
  onOpen() {
    themeModal(this, this.p);
    const { contentEl } = this;
    const { PRESETS, themeVars } = require('../ui/color');
    const dark = resolveDark(this.p);
    const current = this.p.settings.themeId || 'mint';
    contentEl.addClass('openflow-theme-modal');
    contentEl.createEl('h3', { text: '主题色' });
    contentEl.createEl('p', { text: '选一个色板，报表、面板、行动的强调色和热力色会一起换。', cls: 'openflow-theme-hint' });
    const grid = contentEl.createDiv({ cls: 'openflow-theme-grid' });
    const options = [{ id: 'obsidian', label: '跟随 Obsidian' }, ...PRESETS];
    for (const preset of options) {
      const btn = grid.createEl('button', { cls: 'openflow-theme-swatch' + (preset.id === current ? ' is-active' : '') });
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-label', preset.label);
      let rgb = '128,128,128';
      try { rgb = themeVars(preset.id, { dark, document }).theme.rgb || rgb; } catch (_) { /* keep fallback */ }
      const dot = btn.createDiv({ cls: 'openflow-theme-dot' });
      dot.style.background = 'rgb(' + rgb + ')';
      btn.createSpan({ cls: 'openflow-theme-name', text: preset.label });
      btn.onclick = async () => {
        this.p.settings.themeId = preset.id;
        await this.p.guard(() => this.p.saveSettings());
        this.p.refreshViews();
        this.p.notify('主题色：' + preset.label);
        this.close();
      };
    }
  }
  onClose() { this.contentEl.empty(); }
}


const FIELD_LABELS = { Note: '关联笔记', Task: '关联任务', Project: '关联项目', Area: '关联领域', Info: '关联' };

/** 通用表单弹窗：fields = [{key,label,type?,value?,options?}]，onSubmit(values) 抛错会显示在弹窗里。 */
class FieldsModal extends Modal {
  constructor(plugin, opts) {
    super(plugin.app);
    this.p = plugin;
    this.opts = opts || {};
  }
  onOpen() {
    const form = modalForm.mount(this, {
      title: this.opts.title || '',
      subtitle: this.opts.desc || '',
      className: 'openflow-field-modal',
    });
    const inputs = {};
    for (const f of this.opts.fields || []) {
      const label = f.label || f.key;
      if (f.type === 'static') {
        const r = form.row(form.root, label);
        const span = document.createElement('span');
        span.className = 'flow-form-static';
        span.textContent = f.value == null ? '' : String(f.value);
        r.control.appendChild(span);
        inputs[f.key] = span;
      } else if (f.type === 'select') {
        const field = form.select(form.root, {
          label,
          ariaLabel: label,
          options: f.options || [],
          value: f.value,
        });
        inputs[f.key] = field.select;
      } else {
        const field = form.field(form.root, {
          label,
          ariaLabel: label,
          type: f.type === 'number' ? 'number' : 'text',
          inputMode: f.inputMode,
          value: f.value,
        });
        inputs[f.key] = field.input;
      }
    }
    const error = form.error();
    const footer = form.footer();
    footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    const ok = footer.addButton('确定', {
      variant: 'primary',
      onClick: async () => {
        if (ok.disabled) return;
        ok.disabled = true;
        const values = {};
        for (const [key, el] of Object.entries(inputs)) values[key] = String(el.value ?? el.textContent ?? '').trim();
        try {
          await this.opts.onSubmit(values);
          this.close();
        } catch (e) {
          error.setText(e && e.message ? e.message : String(e));
        } finally { ok.disabled = false; }
      },
    });
  }
  onClose() { this.contentEl.empty(); }
}

/** 排期：写计划开始/结束（日期 + 可选时间）和一次性提醒（依据 + 提前量）。 */
class ScheduleModal extends Modal {
  constructor(plugin, path) {
    super(plugin.app);
    this.p = plugin;
    this.path = path;
  }
  onOpen() {
    const p = this.p;
    const rec = p.core.index.get(this.path);
    const fm = (rec && rec.fm) || {};
    const parseStamp = (v) => TM.readWhen(v) || { date: '', time: '', precision: 'date' };
    const rawFm = rec?.rawFm || {};
    const canonicalKind = TM.kind(rawFm);
    const startInit = parseStamp(canonicalKind ? rawFm.start_date : (rawFm['计划开始'] ?? fm['计划开始']));
    const endInit = parseStamp(canonicalKind ? (canonicalKind === 'Project' ? rawFm.target_date : rawFm.due_date) : (rawFm['计划结束'] ?? fm['计划结束']));
    const saved = p.data.reminders && p.data.reminders[this.path];
    const savedDays = saved && Number.isFinite(Number(saved.advanceDays)) ? Number(saved.advanceDays) : 0;
    const dayOptions = [[0, '当天'], [1, '提前 1 天'], [2, '提前 2 天'], [3, '提前 3 天'], [7, '提前 1 周']];
    if (!dayOptions.some(d => d[0] === savedDays)) dayOptions.push([savedDays, savedDays === 0 ? '当天' : `提前 ${savedDays} 天`]);
    const modeOptions = [['off', '不提醒'], ...dayOptions.map(([days, label]) => [String(days), label])];
    const initialBasis = saved && (saved.basis === '计划开始' || saved.basis === '计划结束')
      ? saved.basis
      : (!startInit.date && endInit.date ? '计划结束' : '计划开始');

    const form = modalForm.mount(this, {
      title: '排期',
      subtitle: (rec && rec.name) || String(this.path || '').replace(/\.md$/, ''),
      className: 'openflow-schedule-modal',
    });

    const planSection = form.section('计划时间');
    let syncBasis, renderPreview, updateCleanup;
    const onPlanChange = () => { if (syncBasis) syncBasis(); if (renderPreview) renderPreview(); if (updateCleanup) updateCleanup(); };
    const startDT = form.dateTime(planSection, { label: '计划开始', date: startInit.date, time: startInit.time, precision: startInit.precision, defaultTime: '09:00', onChange: onPlanChange });
    const endDT = form.dateTime(planSection, { label: '计划结束', date: endInit.date, time: endInit.time, precision: endInit.precision, defaultTime: '18:00', onChange: onPlanChange });

    const remindSection = form.section('提醒');
    const modeField = form.select(remindSection, {
      label: '提醒方式',
      options: modeOptions,
      value: String(savedDays),
      onChange: () => { if (renderPreview) renderPreview(); if (updateCleanup) updateCleanup(); },
    });
    const basisField = form.segmented(remindSection, {
      label: '提醒依据',
      options: [['计划开始', '计划开始'], ['计划结束', '计划结束']],
      value: initialBasis,
      onChange: () => { if (renderPreview) renderPreview(); },
    });

    const error = form.error();
    const footer = form.footer();
    const cleanupRow = document.createElement('div');
    cleanupRow.className = 'flow-form-cleanup-row';
    footer.left.appendChild(cleanupRow);
    const preview = document.createElement('div');
    preview.className = 'flow-form-reminder-preview';
    footer.left.appendChild(preview);

    const clearDatesBtn = modalForm.button('清空日期', {
      variant: 'ghost',
      small: true,
      onClick: () => {
        startDT.setValue({ date: '', time: '', precision: 'date' });
        endDT.setValue({ date: '', time: '', precision: 'date' });
        onPlanChange();
      },
    });
    const cancelReminderBtn = modalForm.button('取消提醒', {
      variant: 'ghost',
      small: true,
      onClick: () => {
        modeField.select.value = 'off';
        if (renderPreview) renderPreview();
        if (updateCleanup) updateCleanup();
      },
    });
    cleanupRow.appendChild(clearDatesBtn);
    cleanupRow.appendChild(cancelReminderBtn);

    const compose = (dt) => {
      const value = dt.getValue();
      if (!value.date) return null;
      return TM.formatWhen(value.date, value.time, dt.getPrecision());
    };

    syncBasis = () => {
      const hasStart = !!startDT.date;
      const hasEnd = !!endDT.date;
      basisField.setOptionDisabled('计划开始', !hasStart);
      basisField.setOptionDisabled('计划结束', !hasEnd);
      const current = basisField.getValue();
      if (current === '计划开始' && !hasStart && hasEnd) basisField.setValue('计划结束');
      else if (current === '计划结束' && !hasEnd && hasStart) basisField.setValue('计划开始');
    };

    const addPreviewChip = (text, title) => {
      const chip = document.createElement('span');
      chip.className = 'flow-form-date-chip';
      if (title) chip.title = title;
      chip.innerHTML = '<svg class="flow-form-date-chip-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 11h18"></path></svg>';
      const label = document.createElement('span');
      label.textContent = text;
      chip.appendChild(label);
      preview.appendChild(chip);
    };

    renderPreview = () => {
      preview.textContent = '';
      const mode = modeField.select.value;
      if (mode === 'off') return;
      const basis = basisField.getValue();
      const dt = basis === '计划开始' ? startDT : endDT;
      if (!dt.date) return;
      const parts = dt.date.split('-').map(Number);
      if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return;
      const days = Number(mode) || 0;
      const when = new Date(parts[0], parts[1] - 1, parts[2]);
      when.setDate(when.getDate() - days);
      const pad = n => String(n).padStart(2, '0');
      const text = `${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
      const full = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}` + (dt.time ? ' ' + dt.time : '');
      addPreviewChip(text, full);
    };

    updateCleanup = () => {
      const mode = modeField.select.value;
      cancelReminderBtn.disabled = mode === 'off';
      clearDatesBtn.disabled = !startDT.date && !startDT.time && !endDT.date && !endDT.time;
    };

    const cancelBtn = footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    cancelBtn.classList.add('flow-form-cancel');
    const saveBtn = footer.addButton('保存', {
      variant: 'primary',
      onClick: async () => {
        try {
          const start = compose(startDT);
          const end = compose(endDT);
          const mode = modeField.select.value;
          const hasDate = !!(start || end);
          await p.core.schedule(this.path, start, end, mode === 'off' ? 0 : Number(mode) || 0, {
            reminder: mode !== 'off' && hasDate,
            basis: basisField.getValue(),
          });
          p.notify('已排期');
          this.close();
        } catch (e) { error.setText(e.message || String(e)); }
      },
    });
    saveBtn.classList.add('flow-form-save');

    syncBasis();
    renderPreview();
    updateCleanup();
    try { startDT.dateInput.focus(); } catch (_) { /* ignore */ }
  }
  onClose() { this.contentEl.empty(); }
}

/** 添加关联：选一个对象，写进当前文档的关联属性。 */
class RelationModal extends Modal {
  constructor(plugin, opts) {
    super(plugin.app);
    this.p = plugin;
    this.opts = opts || {};
  }
  onOpen() {
    const p = this.p;
    const cur = p.core.current();
    const form = modalForm.mount(this, {
      title: this.opts.title || '添加关联',
      className: 'openflow-relation-modal',
    });
    if (!cur) { form.hint(form.root, '请先打开一篇 Markdown 笔记，再添加关联。'); return; }
    const types = this.opts.type ? [this.opts.type] : ['Note', 'Task', 'Project', 'Area', 'Info'];
    let list = [];
    if (this.opts.recents) {
      list = (p.data.recent || []).map(r => p.core.index.get(r.path)).filter(r => r && r.type).map(r => ({ ...r, kind: r.type }));
    } else {
      for (const type of types) for (const r of p.core.files(type) || []) list.push({ ...r, kind: type });
    }
    list = list.filter(r => r.path !== cur.path);
    if (!list.length) {
      form.hint(form.root, '还没有可关联的对象。');
      const emptyFooter = form.footer();
      emptyFooter.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
      return;
    }
    form.hint(form.root, '输入名字筛选，点一项即关联（也支持键盘 ↑↓ 和回车）。');
    const picker = searchSelect(form.root, {
      options: list.map(r => ({ value: r.path, label: r.name || r.path, hint: FIELD_LABELS[r.kind] || r.kind || '' })),
      placeholder: this.opts.type === 'Task' ? '搜索任务…' : (this.opts.recents ? '搜索最近打开…' : '搜索任务 / 项目 / 笔记…'),
      emptyText: '没有匹配的对象',
      onPick: async (o) => {
        const target = list.find(r => r.path === o.value);
        if (!target) return;
        try {
          await p.core.addLink(cur.path, target.path, target.kind);
          p.notify('已关联' + (FIELD_LABELS[target.kind] || '文档') + '：' + target.name);
          this.close();
        } catch (e) { p.notify(e.message || String(e)); }
      },
    });
    const footer = form.footer();
    footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    picker.focus();
  }
  onClose() { this.contentEl.empty(); }
}

/** A newer async render must win; don't clear the live DOM before ctx is ready. */
async function renderLatest(view, renderer) {
  const seq = (view._renderSeq || 0) + 1; view._renderSeq = seq;
  const ctx = await buildCtx(view.p, view, view.tab);
  if (seq !== view._renderSeq) return;
  // Layout-change can be triggered by our own DOM updates on mobile. Do not
  // rebuild an unchanged report and restart every metric animation.
  let fingerprint;
  if (renderer === report) {
    const app = { ...ctx.app }; delete app.recent;
    fingerprint = JSON.stringify({tab:view.tab,state:ctx.state,settings:ctx.settings,app,revision:view.p.core.index.revision,dark:ctx.dark,mobile:ctx.mobile,tablet:ctx.tablet,day:M.dayKey()});
    if (view._reportFingerprint === fingerprint && view.contentEl.querySelector('.flow-core-report-root')) { fitInsets(view.contentEl); return; }
  }
  const host = resetHost(view); fitInsets(host);
  await renderer.render(host, ctx, { tab: view.tab });
  if (renderer === report) view._reportFingerprint = fingerprint;
}

class ReportView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = 'overview'; }
  getViewType() { return 'openflow-report'; }
  getDisplayText() { return 'FLO.W 报表'; }
  getIcon() { return 'chart-no-axes-combined'; }
  async onOpen() { await this.render(); }
  async render() { return renderLatest(this, report); }
}

function clearActionReturn(p) {
  p.actionReturn?.button?.remove();
  p.actionReturn = null;
}
function updateActionReturn(p) {
  const target = p.actionReturn;
  if (!target) return;
  const { source, leaf, file } = target, ws = p.app.workspace;
  const active = ws.getMostRecentLeaf();
  if (active === source.leaf || !ws.getLeavesOfType('openflow-action').includes(source.leaf) ||
      !ws.getLeavesOfType('markdown').includes(leaf) || (leaf.view.file && leaf.view.file !== file)) {
    clearActionReturn(p);
    return;
  }
  if (active !== leaf || leaf.view.file !== file) { target.button?.remove(); return; }
  if (!target.button) {
    const button = leaf.containerEl.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'flow-action-return-ball';
    button.title = '返回行动';
    button.setAttribute('aria-label', '返回刚才的行动清单');
    button.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7M5 12h14"/></svg>';
    button.onclick = () => p.guard(async () => {
      if (p.actionReturn !== target) return;
      clearActionReturn(p);
      await ws.revealLeaf(source.leaf);
      await source.render();
      const scroll = source.contentEl.querySelector(SCROLL_SELECTOR) || source.contentEl;
      scroll.scrollTop = target.top;
      scroll.scrollLeft = target.left;
    });
    target.button = button;
  }
  if (target.button.parentNode !== leaf.containerEl) leaf.containerEl.appendChild(target.button);
}

class ActionView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = '今日行动'; }
  getViewType() { return 'openflow-action'; }
  getDisplayText() { return 'FLO.W 行动'; }
  getIcon() { return 'list-checks'; }
  async onOpen() { await this.render(); }
  async onClose() { if (this.p.actionReturn?.source === this) clearActionReturn(this.p); }
  async render() { return renderLatest(this, action); }
  async openActionNote(file) {
    if (this._openingNote) return;
    this._openingNote = true;
    const p = this.p, ws = p.app.workspace;
    const scroll = this.contentEl.querySelector(SCROLL_SELECTOR) || this.contentEl;
    const target = { source: this, file, top: scroll.scrollTop, left: scroll.scrollLeft };
    clearActionReturn(p);
    try {
      target.leaf = ws.getLeaf('tab');
      await target.leaf.openFile(file, { active: true });
      if (p.unloading || !ws.getLeavesOfType('openflow-action').includes(this.leaf)) return;
      p.actionReturn = target;
      updateActionReturn(p);
    } finally { this._openingNote = false; }
  }
}

class HistoryView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = '打开历史'; }
  getViewType() { return 'openflow-history'; }
  getDisplayText() { return 'OpenFlow 历史'; }
  getIcon() { return 'history'; }
  async onOpen() { await this.render(); }
  async render() {
    const root = this.contentEl; root.empty(); root.addClass('flow-history-view');
    root.style.setProperty('--flow-accent', this.p.settings.accent || '#86c5a8');
    const head = root.createDiv({ cls: 'flow-history-head' });
    head.createEl('h2', { text: '页面历史' });
    head.createEl('p', { text: '记录 OpenFlow 启用后打开和修改过的 Markdown 页面。' });
    const tabs = root.createDiv({ cls: 'flow-history-tabs' });
    for (const tab of ['打开历史', '修改历史']) { const b=tabs.createEl('button',{text:tab,cls:this.tab===tab?'is-active':''}); b.onclick=()=>{this.tab=tab;this.render();}; }
    const rows = this.tab === '打开历史' ? (this.p.data.openHistory || []) : (this.p.data.modifiedHistory || []);
    const list = root.createDiv({ cls: 'flow-history-list' });
    if (!rows.length) { list.createDiv({ cls: 'flow-history-empty', text: this.tab === '打开历史' ? '还没有打开历史' : '还没有修改历史' }); return; }
    for (const item of rows) {
      const row=list.createDiv({cls:'flow-history-row'});
      const meta=row.createDiv({cls:'flow-history-meta'});
      meta.createEl('time',{text:new Date(item.time).toLocaleString(undefined,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})});
      const file=this.p.app.vault.getAbstractFileByPath(item.path);
      const title=row.createEl('button',{text:file?.basename||item.path,cls:'flow-history-title'});
      title.onclick=()=>file&&this.p.app.workspace.getLeaf(false).openFile(file);
      row.createEl('span',{text:item.path,cls:'flow-history-path'});
    }
  }
}

class PanelView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = '动作'; }
  getViewType() { return 'openflow-panel'; }
  getDisplayText() { return 'FLO.W 面板'; }
  getIcon() { return 'panels-top-left'; }
  async onOpen() { await this.render(); }
  async render() { return renderLatest(this, panel); }
}

module.exports = { ReportView, ActionView, HistoryView, PanelView, updateActionReturn, clearActionReturn, QuickCreateModal, ThemeColorModal, HelpModal, WritingGoalModal, SprintModal, CustomRangeModal, RelationModal, buildCtx, buildRecords, rerenderView, fitInsets };
