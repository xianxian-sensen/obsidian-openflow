'use strict';
/*
 * 单行输入弹窗：给「记录一行…」「新建任务…」这类命令用。
 * 输入框回车即提交，Esc 或取消关闭。
 */
const { Modal } = require('obsidian');

class LinePromptModal extends Modal {
  constructor(plugin, opts) {
    super(plugin.app);
    this.plugin = plugin;
    this.opts = opts || {};
    this._busy = false;
  }

  onOpen() {
    this.titleEl.setText(this.opts.title || '');
    const contentEl = this.contentEl;
    contentEl.addClass('flow-line-prompt');
    const input = contentEl.createEl('input', {
      type: 'text',
      cls: 'flow-line-prompt-input',
      attr: {
        placeholder: this.opts.placeholder || '',
        'aria-label': this.opts.title || '输入',
      },
    });
    const row = contentEl.createDiv({ cls: 'flow-line-prompt-actions' });
    const ok = row.createEl('button', { cls: 'mod-cta', text: this.opts.submitText || '确定' });
    const cancel = row.createEl('button', { text: '取消' });
    ok.onclick = () => { this.submit(input.value); };
    cancel.onclick = () => { this.close(); };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); this.submit(input.value); }
      else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    window.setTimeout(() => { try { input.focus(); } catch (_) { /* ignore */ } }, 0);
  }

  async submit(raw) {
    const text = String(raw || '').trim();
    if (!text || this._busy) return;
    this._busy = true;
    try {
      const ret = typeof this.opts.onSubmit === 'function' ? this.opts.onSubmit(text) : null;
      const keepOpen = (await Promise.resolve(ret)) === true;
      if (!keepOpen) this.close();
    } catch (e) {
      if (this.plugin && typeof this.plugin.notify === 'function') this.plugin.notify((e && e.message) || String(e));
    } finally {
      this._busy = false;
    }
  }

  onClose() { this.contentEl.empty(); }
}

module.exports = { LinePromptModal };
