'use strict';
/*
 * OpenFlow 自己的外观模式。
 * appearanceMode: system（跟随系统，默认）/ obsidian（跟随 Obsidian）/ light / dark
 * 只决定 OpenFlow 自己渲染的界面，不改 Obsidian 宿主主题。
 */
const MODES = ['system', 'obsidian', 'light', 'dark'];
const DEFAULT_MODE = 'system';
const MODE_LABELS = {
  system: '跟随系统',
  obsidian: '跟随 Obsidian 外观',
  light: '浅色',
  dark: '深色',
};

function normalizeMode(mode) {
  return MODES.includes(mode) ? mode : DEFAULT_MODE;
}

function settingsOf(p) {
  return p && p.settings ? p.settings : (p || {});
}

function hostDark() {
  try {
    return !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('theme-dark'));
  } catch (_) {
    return false;
  }
}

/** 系统深浅色；环境不支持 matchMedia 时返回 null，由调用方退回宿主外观。 */
function systemDark() {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    return !!mq.matches;
  } catch (_) {
    return null;
  }
}

function resolveDark(p) {
  const mode = normalizeMode(settingsOf(p).appearanceMode);
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (mode === 'obsidian') return hostDark();
  const sys = systemDark();
  return sys === null ? hostDark() : sys;
}

function applyRootTheme(root, dark) {
  if (!root || !root.classList) return root;
  root.classList.toggle('theme-dark', !!dark);
  root.classList.toggle('theme-light', !dark);
  return root;
}

/** 监听系统深浅色变化，返回取消监听函数。 */
function watchSystemTheme(callback) {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      try { callback(!!mq.matches); } catch (e) { console.error('[OpenFlow] theme change failed', e); }
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
    else if (typeof mq.addListener === 'function') mq.addListener(handler);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', handler);
      else if (typeof mq.removeListener === 'function') mq.removeListener(handler);
    };
  } catch (_) {
    return () => {};
  }
}


/** 给 OpenFlow 自己的界面根节点套上统一外观：主题类 + 主题变量。 */
function styleRoot(root, p, opts) {
  if (!root || !root.classList) return root;
  const settings = settingsOf(p);
  const dark = opts && opts.dark !== undefined ? !!opts.dark : resolveDark(p);
  root.classList.add('obsidian-sim');
  applyRootTheme(root, dark);
  try {
    const { themeVars } = require('./ui/color');
    const { vars } = themeVars(settings.themeId || 'mint', { dark, customColor: settings.accent, document });
    if (root.style) for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  } catch (_) { /* 变量失败不影响主题类 */ }
  return root;
}

/** 弹窗打开时把 OpenFlow 外观套到弹窗容器和内容上，避免继承宿主主题。 */
function themeModal(modal, p) {
  if (!modal) return modal;
  if (modal.modalEl) styleRoot(modal.modalEl, p);
  if (modal.contentEl && modal.contentEl !== modal.modalEl) styleRoot(modal.contentEl, p);
  return modal;
}

module.exports = {
  MODES, DEFAULT_MODE, MODE_LABELS,
  normalizeMode, resolveDark, applyRootTheme, watchSystemTheme,
  hostDark, systemDark, styleRoot, themeModal,
};
