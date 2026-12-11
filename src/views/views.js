'use strict';
/*
 * src/views/views.js — Obsidian ItemView wrappers for the three OpenFlow views.
 *
 * The actual UI lives in src/views/{report,action,panel}.js as plain DOM
 * renderers fed by a context object (see design/SPEC.md). This file is the only
 * place that talks to the Obsidian workspace: it builds ctx from Core, wires the
 * action callbacks and re-renders on data changes.
 */
const { ItemView, Modal, Platform, TFile, Setting } = require('obsidian');
const M = require('../model');
const report = require('./report');
const action = require('./action');
const panel = require('./panel');

function buildRecords(core) {
  return core.files().map(r => ({
    path: r.path,
    name: r.name,
    type: r.type,
    status: r.status || '',
    noteType: M.one(r.fm && r.fm['笔记类型']) || '',
    created: r.created,
    modified: r.modified,
    words: r.words || 0,
    links: r.links || [],
    fm: r.fm || {},
    body: r.body || '',
    file: r.file,
  }));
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
  let captures = [];
  try { captures = p.core.getCaptures ? await p.core.getCaptures() : []; } catch (_) { captures = []; }
  const ctx = {
    now: new Date(),
    state: view ? (view._uiState || (view._uiState = {})) : {},
    records,
    current: (() => { try { const r = p.core.current(); return r ? { path: r.path, name: r.name, type: r.type } : null; } catch (_) { return null; } })(),
    app: Object.assign({}, p.data, { captures }),
    settings: p.settings,
    mobile: !!Platform.isMobile,
    dark: document.body.classList.contains('theme-dark'),
    tab,
    actions: {
      openPath(path) {
        const file = p.app.vault.getAbstractFileByPath(path);
        if (file instanceof TFile) p.app.workspace.getLeaf(false).openFile(file);
      },
      openTab(t) { if (view) { view.tab = t; view.render(); } },
      openView(name, t) {
        if (name === 'report') p.openReport(t);
        else if (name === 'action') p.openAction();
        else if (name === 'panel') p.openPanel(t);
      },
      notify(text) { p.notify(text); },
      patch(path, fields) { return p.core.patch(path, fields); },
      complete(path) { return p.core.complete(path); },
      schedule(path, start, end) { return p.core.schedule(path, start, end); },
      capture(text) { return p.core.capture(text); },
      convertCapture(c, type, title) { return p.core.convertCapture(c, type, title); },
      deleteCapture(c) { return p.core.deleteCapture(c); },
      refresh() { if (view) view.render(); else p.refreshViews(); },
      toggleTheme() { return p.runAction('theme'); },
      pickTheme() { new ThemeColorModal(p).open(); },
      create(type) { new QuickCreateModal(p, type).open(); },
      createBase() { return p.guard(() => p.core.createBase()); },
      createCanvas() { return p.guard(() => p.core.createCanvas()); },
      openToday() { return p.guard(async () => p.openFile(await p.core.periodic('day'))); },
      setHabit(id, date, checked) { return p.guard(() => p.core.setHabit(id, date, checked)); },
      focusStart() { return p.guard(() => p.core.startFocus(p.core.current()?.path)); },
      focusToggle() { const t = p.data.timer; return p.guard(() => t && t.status === 'running' ? p.core.pauseFocus() : p.core.resumeFocus()); },
      focusFinish() { return p.guard(() => p.core.finishFocus('completed')); },
      popout(kind) { return p.popout(kind); },
      addDraft(path, text) { return p.guard(() => p.core.addDraft(path, text)); },
      deleteDraft(id) { p.data.drafts = (p.data.drafts || []).filter(d => d.id !== id); return p.guard(() => p.saveData()).then(() => ctx.rerender && ctx.rerender()); },
      close() { try { if (view && view.leaf) view.leaf.detach(); } catch (_) { /* ignore */ } },
      openSettings() { p.openSettings(); },
      setTab(t) { if (view) { view.tab = t; return rerenderView(view); } },
    },
  };
  ctx.rerender = () => (view ? rerenderView(view) : Promise.resolve());
  return ctx;
}

/** 真机上把 Obsidian 顶栏（标题 + 状态栏）的高度让出来，避免报表页签被状态栏盖住。 */
function fitInsets(host) {
  if (!Platform.isMobile) { host.style.removeProperty('--openflow-inset-top'); return; }
  let inset = 0;
  let top = 0;
  try {
    // 先按 0 量一次：叶子自己若不在视口最顶端（比如右侧边栏），它自己的顶端
    // 就是内容起点，再叠一层顶栏高度就会出现一块莫名其妙的空白。
    host.style.setProperty('--openflow-inset-top', '0px');
    top = Math.max(0, Math.round(host.getBoundingClientRect().top || 0));
  } catch (_) { top = 0; }
  if (top > 8) {
    inset = top;
  } else {
    try {
      // 主标签页里 Obsidian 的标题栏覆盖在内容之上，量它的 bottom 才是内容真实起点。
      for (const el of document.querySelectorAll('.mobile-navbar, .mobile-header, .view-header')) {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.bottom > 0 && r.bottom < 200) inset = Math.max(inset, r.bottom);
      }
    } catch (_) { inset = 0; }
    if (!inset) inset = 96; // 状态栏 + 标题栏的兜底高度
  }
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
    this.contentEl.createEl('h3', { text: '新建' + this.title });
    let value = '';
    new Setting(this.contentEl).setName('标题').addText(t => { t.setPlaceholder('输入标题'); t.onChange(v => { value = v; }); t.inputEl.focus(); });
    new Setting(this.contentEl).addButton(b => b.setButtonText('创建').setCta().onClick(async () => {
      if (!value.trim()) { this.p.notify('请输入标题'); return; }
      await this.p.guard(() => this.p.core.createObject(this.type, value.trim()));
      this.close();
    })).addButton(b => b.setButtonText('取消').onClick(() => this.close()));
  }
  onClose() { this.contentEl.empty(); }
}

class ThemeColorModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.p = plugin;
  }
  onOpen() {
    const { contentEl } = this;
    const { PRESETS, themeVars } = require('../ui/color');
    const dark = document.body.classList.contains('theme-dark');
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

class ReportView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = 'overview'; }
  getViewType() { return 'openflow-report'; }
  getDisplayText() { return 'FLO.W 报表'; }
  getIcon() { return 'chart-no-axes-combined'; }
  async onOpen() { await this.render(); }
  async render() { const host = resetHost(this); fitInsets(host); return report.render(host, await buildCtx(this.p, this, this.tab), { tab: this.tab }); }
}

class ActionView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = '今日行动'; }
  getViewType() { return 'openflow-action'; }
  getDisplayText() { return 'FLO.W 行动'; }
  getIcon() { return 'list-checks'; }
  async onOpen() { await this.render(); }
  async render() { const host = resetHost(this); fitInsets(host); return action.render(host, await buildCtx(this.p, this, this.tab), { tab: this.tab }); }
}

class PanelView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; this.tab = '动作'; }
  getViewType() { return 'openflow-panel'; }
  getDisplayText() { return 'FLO.W 面板'; }
  getIcon() { return 'panels-top-left'; }
  async onOpen() { await this.render(); }
  async render() { const host = resetHost(this); fitInsets(host); return panel.render(host, await buildCtx(this.p, this, this.tab), { tab: this.tab }); }
}

module.exports = { ReportView, ActionView, PanelView, QuickCreateModal, ThemeColorModal, buildCtx, buildRecords, rerenderView };
