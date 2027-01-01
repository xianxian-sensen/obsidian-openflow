'use strict';
const { isImeEvent } = require('./ime');
/**
 * 可搜索选择器（手机友好）。用于侧边栏呼出的「选择任务 / 项目 / 对象」弹窗。
 *
 *   const picker = searchSelect(parent, {
 *     options: [{ value, label, hint }],   // hint 是可选的右侧灰字，比如「任务」
 *     value: '',                            // 初始选中值
 *     placeholder: '搜索任务…',
 *     emptyText: '没有匹配的对象',
 *     showCount: true,                      // 显示「共 N 个 / 匹配 M 个」
 *     onChange(value, option) {},           // 每次选中时回调
 *     onPick(option) {},                    // 点中即确认（传了它就不再改输入框）
 *   });
 *   picker.getValue(); picker.setValue(v); picker.focus();
 */
function searchSelect(parent, opts = {}) {
  const options = Array.isArray(opts.options) ? opts.options.slice() : [];
  const state = { value: opts.value == null ? '' : String(opts.value), active: 0, filtered: options.slice() };

  const root = document.createElement('div');
  root.className = 'flow-search-select';
  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'flow-search-select-input';
  input.placeholder = opts.placeholder || '搜索…';
  input.setAttribute('aria-label', opts.placeholder || '搜索');
  const count = document.createElement('div');
  count.className = 'flow-search-select-count';
  const list = document.createElement('div');
  list.className = 'flow-search-select-list';
  list.setAttribute('role', 'listbox');
  root.appendChild(input);
  root.appendChild(count);
  root.appendChild(list);

  const norm = s => String(s == null ? '' : s).toLowerCase();
  const filtered = () => {
    const q = norm(input.value).trim();
    const hit = !q ? options.slice() : options.filter(o => norm(o.label).includes(q) || norm(o.hint || '').includes(q) || norm(o.value).includes(q));
    return opts.limit ? hit.slice(0, opts.limit) : hit;
  };
  const highlight = () => {
    [...list.querySelectorAll('.flow-search-select-item')].forEach((el, i) => el.classList.toggle('is-active', i === state.active));
  };
  const render = () => {
    state.filtered = filtered();
    if (state.active >= state.filtered.length) state.active = Math.max(0, state.filtered.length - 1);
    list.textContent = '';
    if (!state.filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'flow-search-select-empty';
      empty.textContent = opts.emptyText || '没有匹配项';
      list.appendChild(empty);
    }
    state.filtered.forEach((o, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'flow-search-select-item' + (i === state.active ? ' is-active' : '') + (String(o.value) === state.value ? ' is-selected' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('data-value', String(o.value));
      const label = document.createElement('span');
      label.className = 'flow-search-select-label';
      label.textContent = o.label || o.value || '';
      item.appendChild(label);
      if (o.hint) {
        const hint = document.createElement('span');
        hint.className = 'flow-search-select-hint';
        hint.textContent = o.hint;
        item.appendChild(hint);
      }
      item.onclick = () => choose(o);
      item.onmouseenter = () => { state.active = i; highlight(); };
      list.appendChild(item);
    });
    if (opts.showCount === false) count.textContent = '';
    else {
      const q = input.value.trim();
      count.textContent = q ? `匹配 ${state.filtered.length} / ${options.length} 个` : `共 ${options.length} 个`;
    }
  };
  const choose = o => {
    state.value = String(o.value);
    if (typeof opts.onChange === 'function') opts.onChange(o.value, o);
    if (typeof opts.onPick === 'function') { opts.onPick(o); return; }
    input.value = o.label || '';
    render();
  };
  input.oninput = () => { state.active = 0; render(); };
  input.onkeydown = e => {
    if (isImeEvent(e)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      state.active = Math.max(0, Math.min(state.filtered.length - 1, state.active + (e.key === 'ArrowDown' ? 1 : -1)));
      highlight();
      const active = list.querySelectorAll('.flow-search-select-item')[state.active];
      if (active && active.scrollIntoView) { try { active.scrollIntoView({ block: 'nearest' }); } catch (_) { /* ignore */ } }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (state.filtered[state.active]) choose(state.filtered[state.active]);
    } else if (e.key === 'Escape') {
      if (typeof opts.onEscape === 'function') opts.onEscape();
    }
  };

  render();
  if (parent) parent.appendChild(root);
  return {
    root, input,
    getValue: () => state.value,
    setValue(value) { state.value = value == null ? '' : String(value); render(); },
    focus() { try { input.focus(); } catch (_) { /* ignore */ } },
  };
}

module.exports = { searchSelect };
