'use strict';
/*
 * OpenFlow 自己的外观模式。
 * appearanceMode: obsidian（跟随 Obsidian，默认）/ light / dark
 * 只决定 OpenFlow 自己渲染的界面，不改 Obsidian 宿主主题。
 * 旧版 `system` 值会按默认迁移到 obsidian，不再单独监听系统深浅色。
 */
const MODES = ['obsidian', 'light', 'dark'];
const DEFAULT_MODE = 'obsidian';
const MODE_LABELS = {
  obsidian: '跟随 Obsidian 外观',
  light: '浅色',
  dark: '深色',
};

function normalizeMode(mode) {
  if (mode === 'system') return DEFAULT_MODE;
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

function resolveDark(p) {
  const mode = normalizeMode(settingsOf(p).appearanceMode);
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return hostDark();
}

function applyRootTheme(root, dark) {
  if (!root || !root.classList) return root;
  root.classList.toggle('theme-dark', !!dark);
  root.classList.toggle('theme-light', !dark);
  return root;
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
  normalizeMode, resolveDark, applyRootTheme,
  hostDark, styleRoot, themeModal,
};
