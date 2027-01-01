'use strict';
const { Modal } = require('obsidian');
const modalForm = require('./modal-form');

/** 轻量确认弹窗：只负责确认/取消，返回 Promise<boolean>。 */
function confirmAction(plugin, opts = {}) {
  return new Promise(resolve => {
    const modal = new Modal(plugin.app);
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      resolve(!!value);
      if (modal.isOpen !== false) modal.close();
    };
    const form = modalForm.mount(modal, {
      title: opts.title || '请确认',
      className: 'flow-confirm-modal',
      modalClass: 'flow-form-compact-host flow-confirm-host',
    });
    form.root.createEl('p', { cls: 'flow-confirm-message', text: opts.body || '' });
    const footer = form.footer();
    footer.addButton(opts.cancelText || '取消', { variant: 'neutral', onClick: () => finish(false) });
    footer.addButton(opts.confirmText || '确定', { variant: opts.danger ? 'danger' : 'primary', onClick: () => finish(true) });
    // 点右上角关闭 / 按 Esc 也视为取消
    const prevOnClose = modal.onClose;
    modal.onClose = function () {
      if (!settled) { settled = true; resolve(false); }
      if (typeof prevOnClose === 'function') prevOnClose.call(this);
    };
    modal.open();
  });
}
module.exports = { confirmAction };
