'use strict';
/*
 * 当日切换器（灵动岛）：悬浮在 body 上的独立胶囊。
 *
 * 服务于“某一天”的三个页面：日记（按 日记/笔记类型: Diary 属性识别，不限日期）/
 * 河流回顾（Time River 报表·日视图，取当前查看的那天）/ 任务（行动页「今日行动」页签，
 * 取日期选择器选中的那天）。三页之间互相切换时沿用当前查看的日期。
 * 它不向任何视图的 DOM 里注入节点，也不改动页面布局。
 */
const { dayKey } = require('./dom');
const M = require('../model');
const { track } = require('../usage-log');

const ISLAND_CLASS = 'flow-daily-island';

const ITEMS = [
  ['diary', '日记'],
  ['river', '河流'],
  ['tasks', '任务'],
];

const ICONS = {
  diary: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  river: '<path d="M2.5 8.5c2.2-2.6 4.4-2.6 6.6 0s4.4 2.6 6.6 0 4.4-2.6 6.6 0"/><path d="M2.5 15.5c2.2-2.6 4.4-2.6 6.6 0s4.4 2.6 6.6 0 4.4-2.6 6.6 0"/>',
  tasks: '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
};

function iconSvg(kind) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + (ICONS[kind] || '') + '</svg>';
}

function isDayValue(v) {
  try {
    if (typeof M.isDayKey === 'function') return M.isDayKey(v);
  } catch (_) { /* ignore */ }
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
}

function diaryPathsFor(plugin, day) {
  const paths = new Set();
  try {
    if (plugin.core && typeof plugin.core.diaryPath === 'function') paths.add(plugin.core.diaryPath(day));
  } catch (_) { /* ignore */ }
  if (!plugin.settings || plugin.settings.vaultMode !== 'adapted') {
    try {
      if (plugin.core && typeof plugin.core.dailyPath === 'function') paths.add(plugin.core.dailyPath(day));
    } catch (_) { /* ignore */ }
  }
  return paths;
}

function frontmatterOf(plugin, file) {
  try {
    const cache = plugin.app && plugin.app.metadataCache
      && typeof plugin.app.metadataCache.getFileCache === 'function'
      ? plugin.app.metadataCache.getFileCache(file) : null;
    if (cache && cache.frontmatter) return cache.frontmatter;
  } catch (_) { /* ignore */ }
  try {
    const rec = plugin.core && plugin.core.index && typeof plugin.core.index.get === 'function'
      ? plugin.core.index.get(file.path) : null;
    if (rec) return rec.rawFm || rec.fm || null;
  } catch (_) { /* ignore */ }
  return null;
}

function dayOfDiaryFile(plugin, file) {
  const fm = frontmatterOf(plugin, file) || {};
  for (const value of [fm['日期'], fm.date]) {
    const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const base = String(file.basename || file.path || '');
  const m = base.match(/(\d{4})[-_.]?(\d{2})[-_.]?(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** 日记笔记：优先看属性（日记: true / 笔记类型: Diary），不限日期；也兼容默认日记路径。 */
function isDiaryNote(plugin, file) {
  if (!file) return false;
  const fm = frontmatterOf(plugin, file);
  if (fm && typeof M.isDiary === 'function' && M.isDiary(fm)) return true;
  const day = dayOfDiaryFile(plugin, file);
  return !!(day && diaryPathsFor(plugin, day).has(file.path));
}

/** 河流回顾页当前查看的日期；不是“报表·日视图”就返回 null。 */
function riverReviewDate(plugin) {
  const s = plugin && plugin.river && plugin.river.settings;
  if (!s) return null;
  if (s.uiTab !== 'reports') return null;
  if ((s.reportMode || 'day') !== 'day') return null;
  return isDayValue(s.historyDay) ? s.historyDay : dayKey();
}

function leafType(leaf) {
  if (!leaf) return '';
  try {
    if (leaf.view && typeof leaf.view.getViewType === 'function') {
      const t = leaf.view.getViewType();
      if (t && t !== 'empty' && t !== 'deferred') return t;
    }
  } catch (_) { /* ignore */ }
  try {
    if (typeof leaf.getViewState === 'function') {
      const vs = leaf.getViewState();
      if (vs && vs.type) return vs.type;
    }
  } catch (_) { /* ignore */ }
  return '';
}

function leafFilePath(leaf) {
  if (!leaf) return '';
  try {
    if (leaf.view && leaf.view.file && leaf.view.file.path) return leaf.view.file.path;
  } catch (_) { /* ignore */ }
  try {
    if (typeof leaf.getViewState === 'function') {
      const vs = leaf.getViewState();
      if (vs && vs.state && vs.state.file) return vs.state.file;
    }
  } catch (_) { /* ignore */ }
  return '';
}

function activeLeaf(plugin) {
  const ws = plugin && plugin.app && plugin.app.workspace;
  if (!ws) return null;
  try {
    if (ws.activeLeaf) return ws.activeLeaf;
  } catch (_) { /* ignore */ }
  try {
    if (typeof ws.getMostRecentLeaf === 'function') return ws.getMostRecentLeaf();
  } catch (_) { /* ignore */ }
  return null;
}

function leafArea(leaf) {
  try {
    const el = leaf && leaf.containerEl;
    if (!el || typeof el.getBoundingClientRect !== 'function') return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Number(r.width) || 0) * Math.max(0, Number(r.height) || 0);
  } catch (_) { return 0; }
}

function leafShownFlag(leaf) {
  const el = leaf && leaf.containerEl;
  if (!el) return false;
  try {
    if (typeof el.isShown === 'function' && !el.isShown()) return false;
  } catch (_) { /* ignore */ }
  return true;
}

function allLeaves(ws) {
  const out = [];
  try {
    if (ws && typeof ws.iterateAllLeaves === 'function') ws.iterateAllLeaves((leaf) => { if (leaf) out.push(leaf); });
  } catch (_) { /* ignore */ }
  if (!out.length && ws && typeof ws.getLeavesOfType === 'function') {
    for (const type of ['markdown', 'openflow-action', 'openflow-river-panel', 'openflow-panel']) {
      try { for (const leaf of ws.getLeavesOfType(type)) out.push(leaf); } catch (_) { /* ignore */ }
    }
  }
  return out;
}

function isSidebarLeaf(plugin, leaf) {
  try {
    const ws = plugin && plugin.app && plugin.app.workspace;
    if (ws && leaf && typeof leaf.getRoot === 'function') {
      if (ws.rightSplit && leaf.getRoot() === ws.rightSplit) return true;
      if (ws.leftSplit && leaf.getRoot() === ws.leftSplit) return true;
    }
  } catch (_) { /* ignore */ }
  try {
    if (leaf && leaf.containerEl && typeof leaf.containerEl.closest === 'function') {
      return !!leaf.containerEl.closest('.mod-right-split, .mod-left-split');
    }
  } catch (_) { /* ignore */ }
  return false;
}

/**
 * 当前真正显示在屏幕上的页签。
 * 手机端 workspace.activeLeaf 可能滞后（切页后仍指向旧页签），所以优先按
 * 叶子容器的可见面积判断；无法测量时（测试台 / 极端环境）退回 activeLeaf。
 */
function currentLeaf(plugin) {
  const ws = plugin && plugin.app && plugin.app.workspace;
  if (!ws) return null;
  const visible = allLeaves(ws).filter((leaf) => leafShownFlag(leaf) && leafArea(leaf) > 0);
  if (!visible.length) return activeLeaf(plugin);
  const main = visible.filter((leaf) => !isSidebarLeaf(plugin, leaf));
  const pool = main.length ? main : visible;
  let best = pool[0];
  for (const leaf of pool) if (leafArea(leaf) > leafArea(best)) best = leaf;
  return best;
}

function kindOfLeaf(plugin, leaf) {
  if (!leaf) return null;
  const view = leaf.view;
  const type = leafType(leaf);

  if (type === 'markdown') {
    let file = view && view.file;
    if (!file || !file.path) {
      try {
        const p = leafFilePath(leaf);
        if (p && plugin.app && plugin.app.vault) file = plugin.app.vault.getAbstractFileByPath(p);
      } catch (_) { file = null; }
    }
    if (!file || !file.path) return null;
    return isDiaryNote(plugin, file) ? 'diary' : null;
  }

  if (type === 'openflow-action') {
    // 只认“今日行动”页签；总览 / 未来规划 / 未读剪藏不算任务页。
    const state = (view && view._uiState) || {};
    const tab = state.actionTab || 'list';
    return tab === 'list' || tab === '今日行动' ? 'tasks' : null;
  }

  if (type === 'openflow-river-panel') {
    return riverReviewDate(plugin) ? 'river' : null;
  }

  // 面板页签模式下，OpenFlow 面板里的河流页也算河流回顾。
  if (type === 'openflow-panel') {
    const state = (view && view._uiState) || {};
    const tab = state.tab || (view && view.tab);
    if (tab !== 'river' && tab !== '河流') return null;
    return riverReviewDate(plugin) ? 'river' : null;
  }

  return null;
}

/** 当前页面 + 它正在查看的日期（日记取笔记日期，任务取日期选择器，河流取回顾日期）。 */
function contextOfLeaf(plugin, leaf) {
  const kind = kindOfLeaf(plugin, leaf);
  if (!kind) return null;
  let date = null;
  if (kind === 'diary') {
    let file = leaf.view && leaf.view.file;
    if (!file || !file.path) {
      try {
        const p = leafFilePath(leaf);
        file = p ? plugin.app.vault.getAbstractFileByPath(p) : null;
      } catch (_) { file = null; }
    }
    date = file ? dayOfDiaryFile(plugin, file) : null;
  } else if (kind === 'tasks') {
    const state = (leaf.view && leaf.view._uiState) || {};
    date = isDayValue(state.actionDate) ? state.actionDate : null;
  } else if (kind === 'river') {
    date = riverReviewDate(plugin);
  }
  return { kind, date: date || dayKey() };
}

function currentContext(plugin) {
  const leaf = currentLeaf(plugin);
  return leaf ? contextOfLeaf(plugin, leaf) : null;
}

function activeKind(plugin) {
  const ctx = currentContext(plugin);
  return ctx ? ctx.kind : null;
}

function createIsland(plugin) {
  const nav = document.createElement('nav');
  nav.className = ISLAND_CLASS;
  nav.__flowIslandPlugin = plugin; // 标记归属，避免不同插件实例（如测试台里的前后两个）互相复用节点
  nav.setAttribute('aria-label', '当日页面切换');
  for (const [kind, label] of ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'flow-daily-island-item';
    btn.dataset.kind = kind;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = `<span class="flow-daily-island-icon">${iconSvg(kind)}</span>`
      + `<span class="flow-daily-island-label">${label}</span>`;
    btn.addEventListener('click', (ev) => {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      onItem(plugin, kind);
    });
    nav.appendChild(btn);
  }
  return nav;
}

async function activateLeaf(plugin, leaf) {
  if (!leaf) return;
  const ws = plugin.app.workspace;
  try { if (typeof ws.revealLeaf === 'function') await ws.revealLeaf(leaf); } catch (_) { /* ignore */ }
  try { if (typeof ws.setActiveLeaf === 'function') await ws.setActiveLeaf(leaf, { focus: true }); } catch (_) { /* ignore */ }
}

function findDiaryLeaf(plugin, path) {
  for (const leaf of allLeaves(plugin.app.workspace)) {
    if (leafType(leaf) !== 'markdown') continue;
    if (leafFilePath(leaf) === path) return leaf;
  }
  return null;
}

async function openDiaryAt(plugin, date) {
  const day = isDayValue(date) ? date : dayKey();
  const log = (m) => { try { if (plugin.islandDebug) plugin.islandDebug('diary ' + m); } catch (_) {} };
  const file = await plugin.core.periodic('day', new Date(day + 'T12:00:00'));
  if (!file) return;
  const cur = currentLeaf(plugin);
  log('open ' + day + ' current=' + leafType(cur) + ':' + leafFilePath(cur));
  if (leafType(cur) === 'markdown' && leafFilePath(cur) === file.path) return;

  // 已打开的该日日记页签：包括后台被延迟加载的页签，直接切过去。
  const existing = findDiaryLeaf(plugin, file.path);
  if (existing) {
    log('found existing leaf, activating');
    await activateLeaf(plugin, existing);
    await new Promise((r) => setTimeout(r, 80));
    const now = currentLeaf(plugin);
    log('after activate visible=' + leafType(now) + ':' + leafFilePath(now));
    if (now === existing || leafFilePath(now) === file.path) return;
  }

  // 还没打开：在当前可见页签直接打开，保证一定看到。
  const target = currentLeaf(plugin);
  log('open in visible leaf ' + leafType(target) + ':' + leafFilePath(target));
  if (target && typeof target.openFile === 'function') {
    try { await target.openFile(file, { active: true }); return; } catch (err) { log('openFile failed ' + (err && err.message || err)); }
  }
  try { await plugin.openFile(file); return; } catch (err) { log('plugin.openFile failed ' + (err && err.message || err)); }
  try { await plugin.app.workspace.openLinkText(file.path, '', false); } catch (_) { /* ignore */ }
}

async function openRiverReviewAt(plugin, date) {
  const river = plugin.river;
  if (!river || typeof river.openPanel !== 'function') return;
  const day = isDayValue(date) ? date : dayKey();
  river.settings.uiTab = 'reports';
  river.settings.reportMode = 'day';
  river.settings.historyDay = day;
  try { if (typeof river.saveSettings === 'function') await river.saveSettings(); } catch (_) { /* ignore */ }
  try { await river.openPanel(); } catch (_) { /* ignore */ }
  try { if (typeof river.refreshPanels === 'function') river.refreshPanels(true); } catch (_) { /* ignore */ }
}

async function openActionAt(plugin, date) {
  const day = isDayValue(date) ? date : dayKey();
  let leaf = null;
  try { leaf = await plugin.openAction(); } catch (_) { leaf = null; }
  try {
    if (leaf && leaf.view) {
      leaf.view._uiState = leaf.view._uiState || {};
      const state = leaf.view._uiState;
      state.actionTab = 'list';
      state.actionDate = day;
      state.actionStatus = day === dayKey() ? 'open' : 'all';
      if (typeof leaf.view.render === 'function') await leaf.view.render();
    }
  } catch (_) { /* ignore */ }
}

function onItem(plugin, kind) {
  track('ui:island');
  try { if (plugin.islandDebug) plugin.islandDebug('click ' + kind); } catch (_) { /* ignore */ }
  return plugin.guard(async () => {
    const ctx = currentContext(plugin);
    if (ctx && ctx.kind === kind) { refreshDailyIsland(plugin); return; }
    const date = ctx && ctx.date ? ctx.date : dayKey();
    if (kind === 'diary') await openDiaryAt(plugin, date);
    else if (kind === 'river') await openRiverReviewAt(plugin, date);
    else if (kind === 'tasks') await openActionAt(plugin, date);
    refreshDailyIsland(plugin);
    // 个别宿主的 activeLeaf 在切页后稍晚才更新，补一次延迟刷新。
    try {
      window.setTimeout(() => {
        if (!plugin || plugin.unloading) return;
        try { refreshDailyIsland(plugin); } catch (_) { /* ignore */ }
      }, 200);
    } catch (_) { /* ignore */ }
  });
}

function refreshDailyIsland(plugin) {
  if (!plugin || plugin.unloading || typeof document === 'undefined' || !document.body) {
    removeDailyIsland();
    return null;
  }
  const kind = activeKind(plugin);
  let nav = document.querySelector('.' + ISLAND_CLASS);
  // 不是本插件实例画的节点就丢掉重建（旧实例残留的定时器可能在文档上留下它的灵动岛）
  if (nav && nav.__flowIslandPlugin !== plugin) { nav.remove(); nav = null; }
  if (!kind) {
    if (nav) nav.remove();
    return null;
  }
  if (nav && nav.dataset.active === kind) return nav;
  if (!nav) {
    nav = createIsland(plugin);
    document.body.appendChild(nav);
  }
  nav.dataset.active = kind;
  for (const btn of nav.querySelectorAll('.flow-daily-island-item')) {
    const active = btn.dataset.kind === kind;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-current', active ? 'page' : 'false');
  }
  try {
    if (plugin.islandDebug) {
      const ctx = currentContext(plugin);
      const leaf = currentLeaf(plugin);
      const parts = [];
      for (const l of allLeaves(plugin.app.workspace)) {
        parts.push(leafType(l) + ':area=' + Math.round(leafArea(l)) + ':shown=' + (leafShownFlag(l) ? 1 : 0) + ':' + leafFilePath(l) + (isSidebarLeaf(plugin, l) ? ':side' : ''));
      }
      plugin.islandDebug('island kind=' + kind + ' date=' + (ctx && ctx.date) + ' leaf=' + leafType(leaf) + ':' + leafFilePath(leaf) + ' leaves=[' + parts.join(' | ') + ']');
    }
  } catch (_) { /* ignore */ }
  return nav;
}

function removeDailyIsland() {
  try {
    document.querySelectorAll('.' + ISLAND_CLASS).forEach((el) => el.remove());
  } catch (_) { /* ignore */ }
}

module.exports = { activeKind, refreshDailyIsland, removeDailyIsland, isDiaryNote, currentContext };
