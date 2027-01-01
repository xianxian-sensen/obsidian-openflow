'use strict';
/*
 * Shared building blocks for OpenFlow form modals.
 *
 * The markup is deliberately plain DOM so every modal (schedule, quick create,
 * management editor, fields, relation, goal/sprint, line prompt) can share the
 * same look without depending on Obsidian's Setting helper or desktop-only APIs.
 */

function div(cls, parent) {
  const node = document.createElement('div');
  if (cls) node.className = cls;
  if (parent) parent.appendChild(node);
  return node;
}

function textEl(tag, cls, text, parent) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (parent) parent.appendChild(node);
  return node;
}

const pad2 = n => String(n).padStart(2, '0');
function localDateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Create a button with the shared modal button styles. */
function button(label, opts = {}) {
  const variant = opts.variant || 'neutral';
  const cls = ['flow-form-btn', 'flow-form-btn-' + variant];
  if (opts.small) cls.push('flow-form-btn-small');
  if (opts.className) cls.push(opts.className);
  const node = document.createElement('button');
  node.type = 'button';
  node.className = cls.join(' ');
  node.textContent = String(label || '');
  if (opts.ariaLabel) node.setAttribute('aria-label', opts.ariaLabel);
  if (opts.title) node.setAttribute('title', opts.title);
  if (opts.disabled) node.disabled = true;
  if (typeof opts.onClick === 'function') node.onclick = opts.onClick;
  return node;
}

function normalizeOptions(options) {
  return (options || []).map(opt => {
    if (Array.isArray(opt)) return { value: String(opt[0]), label: String(opt[1]), disabled: false };
    return { value: String(opt.value), label: String(opt.label), disabled: !!opt.disabled };
  });
}

/**
 * Mount the shared header/shell on an Obsidian Modal instance.
 * Returns helpers bound to the modal content element.
 */
function mount(modal, opts = {}) {
  try { const { themeModal } = require('../theme'); themeModal(modal, modal.p || modal.plugin); } catch (_) { /* ignore */ }
  const root = modal.contentEl;
  root.textContent = '';
  root.classList.add('flow-form-modal');
  if (opts.className) root.classList.add(...String(opts.className).split(/\s+/).filter(Boolean));
  if (modal.modalEl) {
    modal.modalEl.classList.add('flow-form-modal-host');
    if (opts.modalClass) modal.modalEl.classList.add(...String(opts.modalClass).split(/\s+/).filter(Boolean));
  }
  if (modal.titleEl) {
    modal.titleEl.textContent = '';
    modal.titleEl.classList.add('flow-form-host-title');
  }

  const header = div('flow-form-header', root);
  const title = textEl('h2', 'flow-form-title', opts.title || '', header);
  const subtitle = textEl('p', 'flow-form-subtitle', opts.subtitle || '', header);
  if (!opts.subtitle) subtitle.hidden = true;
  const divider = div('flow-form-divider', root);
  divider.setAttribute('role', 'separator');

  function section(titleText) {
    const sec = div('flow-form-section', root);
    if (titleText) textEl('h3', 'flow-form-section-title', titleText, sec);
    return sec;
  }

  function row(parent, labelText, rowOpts = {}) {
    const wrap = div('flow-form-row', parent);
    if (rowOpts.className) wrap.classList.add(...String(rowOpts.className).split(/\s+/).filter(v => v && v !== 'flow-form-row'));
    const label = textEl('div', 'flow-form-label', labelText || '', wrap);
    if (rowOpts.hideLabel) label.classList.add('flow-form-label-empty');
    const control = div('flow-form-control', wrap);
    return { row: wrap, label, control };
  }

  function field(parent, fieldOpts = {}) {
    const r = row(parent, fieldOpts.label || '', {
      className: ['flow-form-row', fieldOpts.fullWidth ? 'flow-form-row-full' : '', fieldOpts.rowClass].filter(Boolean).join(' '),
      hideLabel: !!fieldOpts.fullWidth,
    });
    const input = document.createElement('input');
    input.className = 'flow-form-input';
    if (fieldOpts.inputClass) input.classList.add(...String(fieldOpts.inputClass).split(/\s+/).filter(Boolean));
    input.type = fieldOpts.type || 'text';
    if (fieldOpts.value !== undefined && fieldOpts.value !== null) input.value = String(fieldOpts.value);
    if (fieldOpts.placeholder) input.placeholder = fieldOpts.placeholder;
    if (fieldOpts.inputMode) input.inputMode = fieldOpts.inputMode;
    if (fieldOpts.min !== undefined) input.min = String(fieldOpts.min);
    if (fieldOpts.max !== undefined) input.max = String(fieldOpts.max);
    if (fieldOpts.step !== undefined) input.step = String(fieldOpts.step);
    if (fieldOpts.required) input.required = true;
    if (fieldOpts.disabled) input.disabled = true;
    input.setAttribute('aria-label', fieldOpts.ariaLabel || fieldOpts.label || '');
    if (typeof fieldOpts.onChange === 'function') {
      input.addEventListener('input', () => fieldOpts.onChange(input.value));
      input.addEventListener('change', () => fieldOpts.onChange(input.value));
    }
    r.control.appendChild(input);
    if (fieldOpts.hint) textEl('p', 'flow-form-hint', fieldOpts.hint, r.control);
    return { row: r.row, label: r.label, control: r.control, input };
  }

  function selectField(parent, fieldOpts = {}) {
    const r = row(parent, fieldOpts.label || '', { className: fieldOpts.rowClass });
    const select = document.createElement('select');
    select.className = 'flow-form-select';
    if (fieldOpts.className) select.classList.add(...String(fieldOpts.className).split(/\s+/).filter(Boolean));
    for (const opt of normalizeOptions(fieldOpts.options)) {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      select.appendChild(o);
    }
    if (fieldOpts.value !== undefined && fieldOpts.value !== null) select.value = String(fieldOpts.value);
    select.setAttribute('aria-label', fieldOpts.ariaLabel || fieldOpts.label || '');
    if (fieldOpts.disabled) select.disabled = true;
    if (typeof fieldOpts.onChange === 'function') select.addEventListener('change', () => fieldOpts.onChange(select.value));
    r.control.appendChild(select);
    if (fieldOpts.hint) textEl('p', 'flow-form-hint', fieldOpts.hint, r.control);
    return { row: r.row, label: r.label, control: r.control, select };
  }

  /**
   * Date + optional time row.
   * “指定时间” switches between date-only and date+minute storage.
   */
  function dateTime(parent, fieldOpts = {}) {
    const withTime = fieldOpts.withTime !== false;
    const showToggle = fieldOpts.precisionToggle !== false && withTime;
    const fallbackTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(fieldOpts.defaultTime || '')) ? String(fieldOpts.defaultTime) : '09:00';
    let precision = fieldOpts.precision === 'minute' || fieldOpts.precision === 'date'
      ? fieldOpts.precision
      : (withTime ? 'minute' : 'date');
    const r = row(parent, fieldOpts.label || '', {
      className: ['flow-form-datetime-row', fieldOpts.rowClass].filter(Boolean).join(' '),
    });
    const control = r.control;
    control.classList.add('flow-form-datetime-control');
    const dateLine = div('flow-form-datetime-line flow-form-datetime-date-line', control);
    const timeLine = div('flow-form-datetime-line flow-form-datetime-time-line', control);

    const makePill = (type, ariaLabel, value, line, clearable = false) => {
      const pill = div('flow-form-pill flow-form-pill-' + type, line);
      const input = document.createElement('input');
      input.type = type;
      input.className = 'flow-form-pill-input flow-form-' + type + '-input';
      input.value = value || '';
      input.setAttribute('aria-label', ariaLabel);
      if (fieldOpts.min) input.min = fieldOpts.min;
      if (fieldOpts.max) input.max = fieldOpts.max;
      pill.appendChild(input);
      let clear = null;
      if (clearable) {
        clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'flow-form-pill-clear flow-form-date-clear';
        clear.textContent = '×';
        clear.setAttribute('aria-label', '清除' + ariaLabel);
        clear.title = '清除' + ariaLabel;
        pill.appendChild(clear);
      }
      return { pill, input, clear };
    };

    const datePart = makePill(
      'date',
      fieldOpts.dateAriaLabel || ((fieldOpts.label || '') + '日期'),
      fieldOpts.date,
      dateLine,
      true,
    );
    const timePart = makePill(
      'time',
      fieldOpts.timeAriaLabel || ((fieldOpts.label || '') + '时间'),
      fieldOpts.time,
      timeLine,
    );
    const nowBtn = document.createElement('button');
    nowBtn.type = 'button';
    nowBtn.className = 'flow-form-shortcut flow-form-now';
    nowBtn.textContent = '现在';
    nowBtn.setAttribute('aria-label', '将' + (fieldOpts.label || '日期') + '设为现在');
    timeLine.appendChild(nowBtn);

    let precisionInput = null;
    if (showToggle) {
      const toggle = document.createElement('label');
      toggle.className = 'flow-form-precision-toggle';
      precisionInput = document.createElement('input');
      precisionInput.type = 'checkbox';
      precisionInput.className = 'flow-form-precision-input';
      precisionInput.setAttribute('role', 'switch');
      precisionInput.setAttribute('aria-label', '指定时间');
      precisionInput.checked = precision === 'minute';
      toggle.appendChild(precisionInput);
      const track = document.createElement('span');
      track.className = 'flow-form-precision-track';
      track.setAttribute('aria-hidden', 'true');
      const thumb = document.createElement('span');
      thumb.className = 'flow-form-precision-thumb';
      track.appendChild(thumb);
      toggle.appendChild(track);
      const text = document.createElement('span');
      text.className = 'flow-form-precision-text';
      text.textContent = '指定时间';
      toggle.appendChild(text);
      timeLine.insertBefore(toggle, timePart.pill);
    }

    const emit = () => {
      syncClear();
      if (typeof fieldOpts.onChange === 'function') fieldOpts.onChange(getValue(), precision);
    };
    const syncClear = () => {
      datePart.clear.disabled = !datePart.input.value;
    };
    const syncPrecision = (fillDefault = false) => {
      const showTime = precision === 'minute';
      timePart.pill.hidden = !showTime;
      nowBtn.hidden = !showTime;
      timeLine.hidden = !showTime && !showToggle;
      if (precisionInput) precisionInput.checked = showTime;
      if (fillDefault && showTime && !timePart.input.value) timePart.input.value = fallbackTime;
    };
    const getValue = () => ({
      date: datePart.input.value || '',
      time: precision === 'minute' ? (timePart.input.value || '') : '',
    });
    const setPrecision = (next, opts = {}) => {
      const normalized = next === 'minute' ? 'minute' : 'date';
      if (normalized === precision) { syncPrecision(); return; }
      if (normalized === 'date') timePart.input.value = '';
      precision = normalized;
      syncPrecision(true);
      if (!opts.silent) emit();
    };
    const setValue = (value = {}) => {
      if (Object.prototype.hasOwnProperty.call(value, 'date')) datePart.input.value = value.date || '';
      if (Object.prototype.hasOwnProperty.call(value, 'time')) timePart.input.value = value.time || '';
      if (Object.prototype.hasOwnProperty.call(value, 'precision')) precision = value.precision === 'minute' ? 'minute' : 'date';
      if (precision === 'date') timePart.input.value = '';
      syncPrecision();
      syncClear();
    };

    datePart.input.addEventListener('input', emit);
    datePart.input.addEventListener('change', emit);
    timePart.input.addEventListener('input', emit);
    timePart.input.addEventListener('change', emit);
    datePart.clear.addEventListener('click', () => {
      datePart.input.value = '';
      emit();
      datePart.input.focus();
    });
    nowBtn.addEventListener('click', () => {
      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      datePart.input.value = localDateKey();
      if (precision === 'minute') timePart.input.value = pad(now.getHours()) + ':' + pad(now.getMinutes());
      emit();
      if (typeof fieldOpts.onToday === 'function') fieldOpts.onToday(localDateKey());
    });
    if (precisionInput) {
      const onPrecisionInput = () => setPrecision(precisionInput.checked ? 'minute' : 'date');
      precisionInput.addEventListener('change', onPrecisionInput);
      precisionInput.addEventListener('click', onPrecisionInput);
    }
    if (precision === 'date') timePart.input.value = '';
    syncPrecision();
    syncClear();

    return {
      row: r.row,
      label: r.label,
      control,
      dateInput: datePart.input,
      dateClear: datePart.clear,
      timeInput: timePart.input,
      timePill: timePart.pill,
      timeLine,
      precisionToggle: precisionInput,
      nowButton: nowBtn,
      getValue,
      setValue,
      setPrecision,
      getPrecision: () => precision,
      get date() { return datePart.input.value || ''; },
      get time() { return precision === 'minute' ? (timePart.input.value || '') : ''; },
      get precision() { return precision; },
    };
  }

  /** Two-or-more option segmented control, displayed as one labelled row. */
  function segmented(parent, fieldOpts = {}) {
    const r = row(parent, fieldOpts.label || '', {
      className: ['flow-form-segmented-row', fieldOpts.rowClass].filter(Boolean).join(' '),
    });
    const wrap = div('flow-form-segmented', r.control);
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', fieldOpts.ariaLabel || fieldOpts.label || '');
    let value = fieldOpts.value !== undefined && fieldOpts.value !== null ? String(fieldOpts.value) : '';
    const buttons = [];
    const setValue = next => {
      value = String(next);
      for (const b of buttons) {
        const active = b.dataset.value === value;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    };
    for (const opt of normalizeOptions(fieldOpts.options)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'flow-form-segment';
      b.textContent = opt.label;
      b.dataset.value = opt.value;
      if (opt.disabled) b.disabled = true;
      b.addEventListener('click', () => {
        if (b.disabled || value === opt.value) return;
        setValue(opt.value);
        if (typeof fieldOpts.onChange === 'function') fieldOpts.onChange(value);
      });
      buttons.push(b);
      wrap.appendChild(b);
    }
    if (!value && buttons.length) value = buttons[0].dataset.value;
    setValue(value);
    const setOptionDisabled = (optionValue, disabled) => {
      const b = buttons.find(item => item.dataset.value === String(optionValue));
      if (b) b.disabled = !!disabled;
    };
    return { row: r.row, label: r.label, control: r.control, el: wrap, buttons, getValue: () => value, setValue, setOptionDisabled };
  }

  function hint(parent, text) {
    return textEl('p', 'flow-form-hint', text, parent);
  }

  function error(parent) {
    const node = div('flow-form-error', parent || root);
    node.setAttribute('role', 'alert');
    return node;
  }

  /** Footer with optional left-side cleanup actions and right-aligned buttons. */
  function footer() {
    const wrap = div('flow-form-footer', root);
    const left = div('flow-form-footer-left', wrap);
    const actions = div('flow-form-actions', wrap);
    return {
      el: wrap,
      left,
      actions,
      addButton(label, buttonOpts = {}) {
        const b = button(label, buttonOpts);
        actions.appendChild(b);
        return b;
      },
    };
  }

  return {
    root,
    header,
    title,
    subtitle,
    divider,
    section,
    row,
    field,
    select: selectField,
    dateTime,
    segmented,
    hint,
    error,
    footer,
  };
}

module.exports = { mount, button, localDateKey };
