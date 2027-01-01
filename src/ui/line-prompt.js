'use strict';
/*
 * 单行输入弹窗：给「记录一行…」「新建任务…」这类命令用。
 * 输入框回车即提交，Esc 或取消关闭。
 */
const { Modal } = require('obsidian');
const modalForm = require('./modal-form');
const { isImeEnter } = require('./ime');

class LinePromptModal extends Modal {
  constructor(plugin, opts) {
    super(plugin.app);
    this.plugin = plugin;
    this.opts = opts || {};
    this._busy = false;
  }

  onOpen() {
    const form = modalForm.mount(this, {
      title: this.opts.title || '',
      className: 'flow-line-prompt flow-form-line-prompt',
      modalClass: 'flow-form-compact-host flow-line-prompt',
    });
    const field = form.field(form.root, {
      label: '',
      fullWidth: true,
      inputClass: 'flow-line-prompt-input',
      placeholder: this.opts.placeholder || '',
      ariaLabel: this.opts.title || '输入',
    });
    const input = field.input;
    const footer = form.footer();
    footer.addButton('取消', { variant: 'neutral', onClick: () => this.close() });
    footer.addButton(this.opts.submitText || '确定', {
      variant: 'primary',
      onClick: () => { this.submit(input.value); },
    });
    input.addEventListener('keydown', (e) => {
      if (isImeEnter(e)) return;
      if (e.key === 'Enter') { e.preventDefault(); this.submit(input.value); }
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
