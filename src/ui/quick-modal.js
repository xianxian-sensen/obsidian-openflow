'use strict';
/*
 * 速记小窗 / 专注小窗共用的宿主与重绘逻辑。
 *
 * 侧边栏面板（openflow-panel）有一套 host（leaf + view-content），小窗没有 leaf，
 * 但它用的是同一套新版渲染器（src/views/panel.js）。这里只负责把 Modal 的
 * contentEl 包装成渲染器认得的 host，并提供一个 rerender 回调。
 *
 * 依赖延迟到调用时 require：views.js 会用到 panel.js 里的 QuickModal，
 * 若在模块加载期就互相 require 会形成环。
 */
const { Modal } = require('obsidian');
const { track } = require('../usage-log');

/** 把任意容器包装成面板渲染器的 host。 */
function makeHost(contentEl, state) {
  return {
    containerEl: contentEl,
    contentEl,
    _uiState: state,
    tab: '动作',
    render: () => {},
  };
}

/** 用新版渲染器画一帧面板（tab 由 state.tab 决定）。 */
async function drawPanel(host, plugin) {
  const { buildCtx } = require('../views/views');
  const panel = require('../views/panel');
  const ctx = await buildCtx(plugin, host, host._uiState && host._uiState.tab);
  ctx.state = host._uiState;
  ctx.rerender = () => { if (!host.closed) panel.render(host.contentEl, ctx, { tab: ctx.state.tab }); };
  panel.render(host.contentEl, ctx, { tab: ctx.state.tab });
  return ctx;
}

class QuickModal extends Modal {
  constructor(plugin, kind = 'capture') {
    super(plugin.app);
    this.plugin = plugin;
    this.kind = kind;
  }

  async onOpen() {
    track('modal:quick-capture');
    require('../theme').themeModal(this, this.plugin);
    this.contentEl.classList.add('flow-quick-modal');
    const state = { tab: 'capture' };
    this.host = makeHost(this.contentEl, state);
    this.host.closed = false;
    await this.redraw();
  }

  async redraw() {
    if (!this.host || this.host.closed) return;
    try {
      this.ctx = await drawPanel(this.host, this.plugin);
    } catch (err) {
      this.plugin.notify('速记小窗渲染失败：' + (err && err.message ? err.message : err));
    }
  }

  onClose() {
    if (this.host) this.host.closed = true;
    this.ctx = null;
    this.contentEl.textContent = '';
  }
}

module.exports = { QuickModal, makeHost, drawPanel };
