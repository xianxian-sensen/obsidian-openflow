'use strict';
/* Six operational panels. Markdown remains the source of capture/object data.
 * Optional persisted UI settings: quickActions, habitsEnabled, recentEnabled.
 * No account, proprietary sync or platform always-on-top claims are made. */
const { ItemView, Modal, Menu, MarkdownView, setIcon } = require('obsidian');
const { dayKey, NOTE_TYPES, countdownDays, OBJECTS } = require('./model');

const TABS = ['动作', '速记', '收藏', '创作', '专注', '打卡'];
const TYPES = [['Task', '任务'], ['Project', '项目'], ['Note', '笔记'], ['Area', '领域'], ['Info', '信息']];
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
/* pickLink 的下拉框显示名 → core.addLink 期望的对象类型名（关联字段名由 core 决定）。 */
const LINK_FIELDS = [['关联任务', 'Task'], ['关联项目', 'Project'], ['关联领域', 'Area'], ['关联笔记', 'Note'], ['关联', 'Info']];
/* 当前页 / 添加关联：每张卡直接进入对应类型的关联流程，最终仍走 pickLink 的映射。 */
const LINK_CARDS = [
  ['link-note', '关联笔记', 'Note', 'sticky-note'],
  ['link-task', '关联任务', 'Task', 'list-todo'],
  ['link-project', '关联项目', 'Project', 'folder-kanban'],
  ['link-area', '关联领域', 'Area', 'network'],
  ['link-info', '关联剪藏', 'Info', 'inbox'],
];
const LINK_TITLES = { Task: '关联任务', Project: '关联项目', Area: '关联领域', Note: '关联笔记', Info: '关联剪藏' };
const NEW_IDS = ['task', 'project', 'note', 'area', 'info', 'base', 'canvas', 'template', 'default-template', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
const CURRENT_IDS = ['link-note', 'link-task', 'link-project', 'link-area', 'link-info', 'link', 'schedule', 'complete', 'properties', 'copy-path', 'copy-link', 'fold', 'unfold', 'clean-properties', 'route', 'related'];
const GENERAL_IDS = ['copy-path', 'copy-link', 'fold', 'unfold', 'clean-properties', 'properties', 'route', 'wide', 'report', 'action', 'theme', 'accent', 'settings', 'refresh', 'diagnose', 'base', 'canvas', 'default-template'];

function el(parent, tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = String(text);
  parent.appendChild(n);
  return n;
}
function clear(n) { n.replaceChildren(); }
function run(p, fn) { return async e => { try { await fn(e); } catch (err) { p.notify(err.message || String(err)); } }; }
function button(parent, text, p, fn, cls = '') {
  const b = el(parent, 'button', `flow-btn ${cls}`, text);
  b.type = 'button';
  b.addEventListener('click', run(p, fn));
  return b;
}
function icon(parent, name) { const n = el(parent, 'span', 'flow-icon'); setIcon(n, name); return n; }
function iconButton(parent, glyph, p, fn, label, cls = '') {
  const b = el(parent, 'button', `flow-btn flow-icon-btn ${cls}`);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  icon(b, glyph);
  b.addEventListener('click', run(p, fn));
  return b;
}
function input(parent, label, value = '', type = 'text') {
  const l = el(parent, 'label', 'flow-field');
  el(l, 'span', 'flow-label', label);
  const i = el(l, type === 'textarea' ? 'textarea' : 'input', 'flow-input');
  if (type !== 'textarea') i.type = type;
  i.value = value ?? '';
  return i;
}
function select(parent, label, items, value) {
  const l = el(parent, 'label', 'flow-field');
  el(l, 'span', 'flow-label', label);
  const s = el(l, 'select', 'flow-input');
  const values = [];
  items.forEach(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; const o = el(s, 'option', '', t); o.value = v; values.push(String(v)); });
  const wanted = value === undefined || value === null ? '' : String(value);
  s.value = values.includes(wanted) ? wanted : (values[0] ?? '');
  return s;
}
function empty(parent, title, detail) {
  const n = el(parent, 'div', 'flow-empty');
  icon(n, 'sprout');
  el(n, 'strong', '', title);
  if (detail) el(n, 'p', '', detail);
  return n;
}
function heading(parent, title, detail) { el(parent, 'h3', 'flow-heading', title); if (detail) el(parent, 'p', 'flow-muted', detail); }
function segments(parent, labels, value, fn) {
  const n = el(parent, 'div', 'flow-segments');
  labels.forEach(x => { const b = el(n, 'button', x === value ? 'is-active' : '', x); b.type = 'button'; b.onclick = () => fn(x); });
  return n;
}
function nameOf(path) { return String(path || '').replace(/.*\//, '').replace(/\.md$/, ''); }
function monthDay(date) { return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`; }
function weekdayOf(date) { return '周' + WEEKDAYS[new Date(date + 'T12:00:00').getDay()]; }
function dayDiff(from, to) { return Math.round((new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')) / 86400000); }
async function openPath(p, path) {
  const f = p.app.vault.getAbstractFileByPath(path) || p.app.metadataCache.getFirstLinkpathDest(path, '');
  if (!f) { p.notify('文件不存在，可能已被移动'); return; }
  await p.app.workspace.getLeaf(false).openFile(f);
}
async function copy(p, text) { if (!navigator.clipboard) throw new Error('当前环境不支持剪贴板，请从原笔记复制'); await navigator.clipboard.writeText(text); p.notify('已复制'); }
function editor(p) { return p.app.workspace.getActiveViewOfType(MarkdownView)?.editor; }
function current(p) { return p.core.current(); }
function requireCurrent(p) { const c = current(p); if (!c) throw new Error('当前标签页不是 Markdown 文档'); return c; }

class FormModal extends Modal {
  constructor(p, title, build, save, label = '保存') { super(p.app); this.p = p; this.title = title; this.build = build; this.save = save; this.label = label; }
  onOpen() {
    this.contentEl.classList.add('flow-modal');
    heading(this.contentEl, this.title);
    const form = el(this.contentEl, 'form', 'flow-form');
    const fields = this.build(form);
    const foot = el(form, 'div', 'flow-toolbar');
    const submit = el(foot, 'button', 'flow-btn flow-primary', this.label);
    submit.type = 'submit';
    button(foot, '取消', this.p, () => this.close());
    form.onsubmit = run(this.p, async e => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      try { await this.save(fields); this.close(); this.p.refreshViews(); } finally { submit.disabled = false; }
    });
    setTimeout(() => form.querySelector('input,textarea,select')?.focus(), 30);
  }
  onClose() { clear(this.contentEl); }
}
function confirm(p, title, detail, fn) { new FormModal(p, title, n => { el(n, 'p', 'flow-muted', detail); return {}; }, fn, '确认').open(); }

function newObject(p, type = 'Task') {
  new FormModal(p, '新建' + (TYPES.find(t => t[0] === type)?.[1] || type), n => {
    const title = input(n, '标题'); title.required = true;
    const kind = select(n, '对象类型', TYPES, type);
    const note = select(n, '笔记类型', NOTE_TYPES, 'Idea');
    const body = input(n, '正文', '', 'textarea');
    const template = select(n, '模板（可选）', [['', '使用默认模板'], ...p.core.files().filter(f => /模板|template/i.test(f.path)).map(f => [f.path, f.name])], '');
    return { title, kind, note, body, template };
  }, async f => {
    const fields = f.kind.value === 'Note' ? { '笔记类型': f.note.value } : {};
    const file = await p.core.createObject(f.kind.value, f.title.value.trim(), fields, f.body.value, f.template.value || undefined);
    await openPath(p, file.path);
  }).open();
}
function schedule(p) {
  const c = requireCurrent(p);
  new FormModal(p, '安排计划', n => ({
    start: input(n, '计划开始', c.fm?.['计划开始'] || '', 'datetime-local'),
    end: input(n, '计划结束', c.fm?.['计划结束'] || '', 'datetime-local'),
    advance: select(n, '提醒提前量', [[0, '当天'], [1, '提前1天'], [2, '提前2天'], [3, '提前3天'], [7, '提前1周']], 0),
  }), f => p.core.schedule(c.path, f.start.value, f.end.value, Number(f.advance.value))).open();
}

/* Bug S1 fix: the modal shows human field names ('关联任务'...), but core.addLink
 * expects object type names (Task/Project/Area/Note/Info). Map before calling. */
function pickLink(p, preset) {
  const c = requireCurrent(p);
  const files = p.core.files(preset || undefined).filter(f => f.path !== c.path);
  const title = preset ? (LINK_TITLES[preset] || '关联文档') : '关联文档';
  new FormModal(p, title, n => {
    const fields = { target: select(n, '目标', files.length ? files.map(f => [f.path, f.name]) : [['', '暂无可关联的文档']]) };
    if (!preset) fields.type = select(n, '关联字段', LINK_FIELDS.map(x => x[0]), '关联');
    return fields;
  }, f => {
    if (!f.target.value) throw new Error('没有可关联的文档');
    const type = preset || (LINK_FIELDS.find(x => x[0] === f.type.value) || [null, 'Info'])[1];
    return p.core.addLink(c.path, f.target.value, type);
  }).open();
}
function properties(p) {
  const c = requireCurrent(p);
  new FormModal(p, '编辑文档属性', n => ({ key: input(n, '属性名称', 'Status'), value: input(n, '属性值', c.status || '') }), f => {
    if (!f.key.value.trim()) throw new Error('属性名称不能为空');
    return p.core.patch(c.path, { [f.key.value.trim()]: f.value.value });
  }).open();
}
function accentModal(p) {
  new FormModal(p, '主题色', n => ({ color: input(n, '强调色', p.settings.accent || '#86c5a8', 'color') }), async f => {
    p.settings.accent = f.color.value;
    await p.saveSettings();
  }).open();
}

function actions(p) { return [
  ['report', '打开报表', 'chart-no-axes-combined', () => p.openReport(), false, '全局'],
  ['action', '行动清单', 'calendar-check', () => p.openAction(), false, '全局'],
  ['settings', 'Core 设置', 'settings', () => p.openSettings(), false, '全局'],
  ['theme', '明暗主题', 'sun-moon', () => p.runAction('theme'), false, '全局'],
  ['accent', '主题色', 'palette', () => accentModal(p), false, '全局'],
  ['refresh', '刷新识别', 'refresh-cw', async () => { await p.core.rebuildIndex(); p.refreshViews(); }, false, '全局'],
  ['diagnose', '诊断与修复', 'shield-check', () => p.openSettings(), false, '全局'],
  ['wide', '全局行宽写作', 'maximize', () => p.runAction('wide'), false, '全局'],
  ['task', '创建任务', 'list-todo', () => newObject(p, 'Task'), false, '新建对象'],
  ['project', '创建项目', 'folder-kanban', () => newObject(p, 'Project'), false, '新建对象'],
  ['note', '创建笔记', 'file-pen-line', () => newObject(p, 'Note'), false, '新建对象'],
  ['area', '创建领域', 'network', () => newObject(p, 'Area'), false, '新建对象'],
  ['info', '创建信息', 'inbox', () => newObject(p, 'Info'), false, '新建对象'],
  ['base', '新建 Base', 'table', () => p.core.createBase(), false, '新建对象'],
  ['canvas', '新建白板', 'layout-dashboard', () => p.core.createCanvas(), false, '新建对象'],
  ['template', '新建模板', 'files', () => new FormModal(p, '创建模板', n => ({ type: select(n, '类型', TYPES, 'Task'), name: input(n, '名称') }), async f => {
    if (!f.name.value.trim()) throw new Error('请输入名称');
    const file = await p.core.createTemplate(f.type.value, f.name.value.trim());
    if (file?.path) await openPath(p, file.path);
  }).open(), false, '模板'],
  ['default-template', '编辑默认模板', 'file-cog', () => new FormModal(p, '编辑默认模板', n => ({ type: select(n, '类型', TYPES, 'Task') }), f => p.core.editDefaultTemplate(f.type.value), '打开').open(), false, '模板'],
  ...[['daily', '日', 'day'], ['weekly', '周', 'week'], ['monthly', '月', 'month'], ['quarterly', '季', 'quarter'], ['yearly', '年', 'year']].map(([id, label, kind]) => [id, label + '笔记', 'calendar-days', async () => { const f = await p.core.periodic(kind); await openPath(p, f.path); }, false, '周期笔记']),
  ...LINK_CARDS.map(([id, label, type, glyph]) => [id, label, glyph, () => pickLink(p, type), true, '添加关联 (Beta)']),
  ['link', '关联文档', 'link', () => pickLink(p), true, '添加关联 (Beta)'],
  ['schedule', '排期', 'alarm-clock', () => schedule(p), true, '执行'],
  ['complete', '标记完成', 'circle-check', () => p.core.complete(requireCurrent(p).path), true, '执行'],
  ['properties', '编辑属性', 'sliders-horizontal', () => properties(p), true, '文档工具'],
  ['copy-path', '复制路径', 'copy', () => p.runAction('copy-path'), true, '文档工具'],
  ['copy-link', '复制内链', 'link-2', () => p.runAction('copy-link'), true, '文档工具'],
  ['fold', '折叠列表', 'chevrons-down-up', () => p.runAction('fold'), true, '文档工具'],
  ['unfold', '展开列表', 'chevrons-up-down', () => p.runAction('unfold'), true, '文档工具'],
  ['clean-properties', '清空空属性', 'eraser', () => p.runAction('clean-properties'), true, '文档工具'],
  ['route', '自动归位', 'folder-input', () => { const c = requireCurrent(p); return p.core.routeFile(c.file || p.app.vault.getAbstractFileByPath(c.path)); }, true, '文档工具'],
  ['related', '关联 Base', 'table-properties', () => p.core.insertRelated('Task', requireCurrent(p).path), true, '插入 Base'],
]; }

class PanelView extends ItemView {
  constructor(leaf, p) {
    super(leaf);
    this.p = p;
    this.tab = '动作';
    this.reorderMode = false;
    this.actionTab = '常用';
    this.creationTab = '草稿';
    this.habitTab = '清单';
    this.date = dayKey();
    this.captureText = '';
    this.captures = [];
    this.renderToken = 0;
    this.bindPath = undefined;
    this.showCalendar = false;
  }
  getViewType() { return 'openflow-panel'; }
  getDisplayText() { return 'OpenFlow'; }
  getIcon() { return 'sprout'; }
  async onOpen() { this.render(); this.registerInterval(window.setInterval(() => this.tick(), 1000)); }
  async onClose() { this.renderToken++; }

  tick() {
    if (this.tab === '专注') {
      const signature = this.p.data.timer ? this.p.data.timer.id + '|' + this.p.data.timer.status : 'idle';
      if (this.timerSignature !== signature) { this.timerSignature = signature; this.render(); return; }
      const n = this.contentEl.querySelector('.flow-timer-value');
      if (n) n.textContent = this.timeText(this.p.core.focusRemaining());
      const ring = this.contentEl.querySelector('.flow-timer');
      if (ring) {
        const t = this.p.data.timer;
        ring.style.setProperty('--flow-progress', t ? `${Math.max(0, Math.min(100, 100 * (1 - this.p.core.focusRemaining() / t.durationMs)))}%` : '0%');
      }
    }
    if (this.tab === '创作' && this.creationTab === '冲刺') this.updateSprint();
  }
  timeText(ms) {
    const s = Math.max(0, Math.ceil((ms || 0) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  render() {
    const token = ++this.renderToken;
    clear(this.contentEl);
    this.contentEl.classList.add('flow-panel');
    this.contentEl.style.setProperty('--flow-accent', this.p.settings.accent || '#86c5a8');
    const shell = el(this.contentEl, 'div', 'flow-shell');
    const tabs = el(shell, 'div', 'flow-tabs');
    tabs.setAttribute('role', 'tablist');
    TABS.forEach(t => {
      const b = button(tabs, t, this.p, () => { this.tab = t; this.render(); }, t === this.tab ? 'is-active' : '');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(t === this.tab));
    });
    this.body = el(shell, 'div', 'flow-panel-body');
    try {
      if (this.tab === '动作') this.renderActions();
      if (this.tab === '速记') this.renderCapture(token);
      if (this.tab === '收藏') this.renderFavorites();
      if (this.tab === '创作') this.renderCreation();
      if (this.tab === '专注') this.renderFocus();
      if (this.tab === '打卡') this.renderHabits();
    } catch (e) { empty(this.body, '暂时无法显示', e.message); }
  }

  /* ---------------------------------------------------------------- 动作 */
  renderActions() {
    const p = this.p;
    segments(this.body, ['常用', '新建', '当前页', '通用'], this.actionTab, x => { this.actionTab = x; this.render(); });
    const all = actions(p);
    const byId = id => all.find(a => a[0] === id);
    const quick = p.settings.quickActions || [];
    let list;
    if (this.actionTab === '常用') list = quick.map(byId).filter(Boolean);
    else if (this.actionTab === '新建') list = NEW_IDS.map(byId).filter(Boolean);
    else if (this.actionTab === '当前页') list = CURRENT_IDS.map(byId).filter(Boolean);
    else list = GENERAL_IDS.map(byId).filter(Boolean);

    const doc = current(p);
    if (this.actionTab === '当前页') {
      const banner = el(this.body, 'div', 'flow-current-banner' + (doc ? '' : ' is-empty'));
      icon(banner, doc ? 'file-text' : 'file-x');
      el(banner, 'strong', '', doc ? `当前对象：${OBJECTS[doc.type] || '文档'}` : '当前标签页不是 Markdown 文档');
      el(banner, 'span', 'flow-muted', doc ? `${doc.name}${doc.status ? ' · ' + doc.status : ''}` : '打开一篇 Markdown 文档后可用');
    }

    if (!list.length) {
      empty(this.body, '常用按钮为空', '在任意页签右键动作，即可加入常用');
      return;
    }
    const groups = this.actionTab === '常用' ? [{ title: '常用按钮', items: list }] : this.groupActions(list);
    groups.forEach(g => {
      if (!g.items.length) return;
      const section = el(this.body, 'section', 'flow-action-group');
      if (g.title) {
        const head = el(section, 'div', 'flow-group-head');
        el(head, 'h4', 'flow-group-title', g.title);
        if (this.actionTab === '常用') button(head, this.reorderMode ? '完成排序' : '调整顺序', p, () => { this.reorderMode = !this.reorderMode; this.render(); }, 'flow-link');
      }
      const grid = el(section, 'div', 'flow-action-grid');
      g.items.forEach(item => this.actionCard(grid, item, quick));
    });
    if (this.actionTab === '常用') el(this.body, 'p', 'flow-footnote', this.reorderMode ? '用 ↑ ↓ 调整顺序，完成后点「完成排序」' : '长按卡片可移出常用 · 桌面可直接拖拽排序 · 点「调整顺序」用箭头排序');
  }
  groupActions(list) {
    const out = [];
    list.forEach(item => {
      const title = item[5] || '';
      let g = out.find(x => x.title === title);
      if (!g) { g = { title, items: [] }; out.push(g); }
      g.items.push(item);
    });
    return out;
  }
  actionCard(grid, item, quick) {
    const p = this.p;
    const [id, label, glyph, fn, needsDoc] = item;
    const isQuick = this.actionTab === '常用';
    const host = isQuick ? el(grid, 'div', 'flow-action-slot') : grid;
    const b = button(host, '', p, fn, 'flow-action-card');
    b.setAttribute('aria-label', label);
    b.title = label;
    icon(b, glyph);
    el(b, 'span', 'flow-action-label', label);
    b.disabled = !!needsDoc && !current(p);
    const move = run(p, async dir => {
      const list = [...(p.settings.quickActions || [])];
      const i = list.indexOf(id), j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      p.settings.quickActions = list;
      await p.saveSettings();
      this.render();
    });
    b.addEventListener('contextmenu', e => {
      e.preventDefault();
      const menu = new Menu();
      const inQuick = quick.includes(id);
      menu.addItem(entry => entry.setTitle(inQuick ? '从常用移除' : '加入常用').setIcon('star').onClick(run(p, async () => {
        p.settings.quickActions = inQuick ? quick.filter(x => x !== id) : [...quick, id];
        await p.saveSettings();
        this.render();
      })));
      if (isQuick) {
        menu.addItem(entry => entry.setTitle('上移').setIcon('arrow-up').onClick(() => move(-1)));
        menu.addItem(entry => entry.setTitle('下移').setIcon('arrow-down').onClick(() => move(1)));
      }
      menu.showAtMouseEvent(e);
    });
    if (isQuick) {
      // 触屏没有 HTML5 拖拽：进入「调整顺序」后卡片右上角出现 ↑↓；桌面仍可直接拖拽
      if (this.reorderMode) {
        const order = el(host, 'div', 'flow-order');
        const list = p.settings.quickActions || [];
        const up = button(order, '↑', p, () => move(-1), 'flow-order-btn');
        up.setAttribute('aria-label', label + ' 上移');
        up.disabled = list.indexOf(id) <= 0;
        const down = button(order, '↓', p, () => move(1), 'flow-order-btn');
        down.setAttribute('aria-label', label + ' 下移');
        down.disabled = list.indexOf(id) >= list.length - 1;
      }
      b.draggable = true;
      b.ondragstart = e => e.dataTransfer.setData('text/flow-action', id);
      b.ondragover = e => e.preventDefault();
      b.ondrop = run(p, async e => {
        e.preventDefault();
        const source = e.dataTransfer.getData('text/flow-action');
        if (!quick.includes(source) || source === id) return;
        const next = quick.filter(x => x !== source);
        next.splice(next.indexOf(id), 0, source);
        p.settings.quickActions = next;
        await p.saveSettings();
        this.render();
      });
    }  }

  /* ---------------------------------------------------------------- 速记 */
  async renderCapture(token) {
    const p = this.p;
    const bar = el(this.body, 'div', 'flow-date-card');
    const head = el(bar, 'div', 'flow-date-head');
    el(head, 'strong', 'flow-date-title', monthDay(this.date));
    el(head, 'span', 'flow-date-week', weekdayOf(this.date));
    const ops = el(bar, 'div', 'flow-date-ops');
    button(ops, '今天', p, () => { this.date = dayKey(); this.render(); }, 'flow-link flow-date-today');
    iconButton(ops, 'rotate-cw', p, () => this.render(), '刷新');
    iconButton(ops, 'chevron-left', p, () => this.shiftDate(-1), '前一天');
    iconButton(ops, 'chevron-right', p, () => this.shiftDate(1), '后一天');
    iconButton(ops, this.showCalendar ? 'chevron-up' : 'calendar-days', p, () => { this.showCalendar = !this.showCalendar; this.render(); }, '月历');

    const box = el(this.body, 'div', 'flow-composer');
    const area = el(box, 'textarea', 'flow-capture-input');
    area.placeholder = '现在的想法是…';
    area.value = this.captureText;
    area.setAttribute('aria-label', '速记内容');
    area.oninput = () => this.captureText = area.value;
    const foot = el(box, 'div', 'flow-toolbar flow-compose-foot');
    el(foot, 'span', 'flow-muted', '↵ 记录 · ⇧↵ 换行');
    iconButton(foot, 'picture-in-picture-2', p, () => p.popout('capture'), '独立小窗');
    iconButton(foot, 'calendar-days', p, () => { this.showCalendar = !this.showCalendar; this.render(); }, '月历');
    const save = button(foot, '发送 ↗', p, async () => {
      if (!area.value.trim()) return;
      save.disabled = true;
      try { await p.core.capture(area.value.trim(), this.date); this.captureText = ''; this.render(); }
      finally { save.disabled = false; }
    }, 'flow-primary flow-send');
    area.onkeydown = e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save.click(); }
    };

    const layout = el(this.body, 'div', 'flow-capture-layout');
    const cal = el(layout, 'div', 'flow-capture-cal' + (this.showCalendar ? ' is-open' : ''));
    this.monthCalendar(cal, this.date, d => { this.date = d; this.render(); });
    const timeline = el(layout, 'div', 'flow-timeline');
    el(timeline, 'p', 'flow-muted', '正在读取日笔记…');
    try {
      const records = await p.core.getCaptures(p.settings.captureDays);
      if (token !== this.renderToken) return;
      this.captures = records;
      clear(timeline);
      const today = dayKey();
      const total = records.filter(c => c.date === this.date).length;
      const headRow = el(timeline, 'div', 'flow-timeline-head');
      el(headRow, 'strong', '', `${this.date === today ? '今天' : monthDay(this.date)} · ${total} 条`);
      iconButton(headRow, 'rotate-cw', p, () => this.render(), '刷新时间线');
      const dates = [...new Set(records.map(c => c.date))].sort().reverse();
      if (!dates.includes(this.date)) dates.unshift(this.date);
      dates.slice(0, 30).forEach(d => {
        const items = records.filter(c => c.date === d);
        const diff = dayDiff(d, today);
        const label = diff === 0 ? '今天' : diff > 0 ? `${diff} 天前` : `${-diff} 天后`;
        const group = el(timeline, 'details', 'flow-capture-group');
        group.open = true;
        const sum = el(group, 'summary', 'flow-capture-group-head');
        el(sum, 'span', 'flow-capture-group-title', `${label} ${d} · ${weekdayOf(d)}`);
        el(sum, 'span', 'flow-capture-group-count', `${items.length} 条`);
        if (!items.length) {
          el(group, 'p', 'flow-empty-line', d === today ? '今天还没有快速捕捉。输入后会在这里按时间展示' : '这天还没有快速捕捉。输入后会在这里按时间展示');
          return;
        }
        items.slice().reverse().forEach(c => this.captureCard(group, c));
      });
    } catch (e) {
      if (token === this.renderToken) { clear(timeline); empty(timeline, '读取失败', e.message); }
    }
  }
  captureCard(parent, c) {
    const p = this.p;
    const card = el(parent, 'article', 'flow-capture-card');
    const meta = el(card, 'div', 'flow-capture-meta');
    icon(meta, 'pencil');
    el(meta, 'time', '', c.time || '');
    el(card, 'div', 'flow-capture-text', c.text);
    if (c.converted) {
      const path = String(c.converted).replace(/^\[\[|\]\]$/g, '');
      const link = button(card, '→ ' + nameOf(path), p, () => openPath(p, path), 'flow-converted');
      link.title = path;
    }
    const ops = el(card, 'div', 'flow-capture-ops');
    button(ops, '转化', p, e => {
      const m = new Menu();
      [['Task', '转为任务'], ['Note', '转为笔记']].forEach(([type, label]) => m.addItem(i => i.setTitle(label).onClick(run(p, async () => {
        await p.core.convertCapture(c, type);
        this.render();
      }))));
      m.showAtMouseEvent(e);
    }, 'flow-link');
    button(ops, '复制', p, () => copy(p, c.text), 'flow-link');
    button(ops, '删除', p, () => confirm(p, '删除这条速记？', '仅删除日笔记中的这条快速捕捉，不删除整篇日笔记。', async () => {
      await p.core.deleteCapture(c);
      this.render();
    }), 'flow-link flow-danger');
  }
  shiftDate(n) {
    const d = new Date(this.date + 'T12:00:00');
    d.setDate(d.getDate() + n);
    this.date = dayKey(d);
    this.render();
  }
  monthCalendar(parent, date, onSelect, habit) {
    const month = new Date(date + 'T12:00:00');
    month.setDate(1);
    const card = el(parent, 'div', 'flow-calendar');
    const bar = el(card, 'div', 'flow-toolbar');
    button(bar, '‹', this.p, () => { month.setMonth(month.getMonth() - 1); card.remove(); this.monthCalendar(parent, dayKey(month), onSelect, habit); });
    el(bar, 'strong', '', `${month.getFullYear()}年 ${month.getMonth() + 1}月`);
    button(bar, '›', this.p, () => { month.setMonth(month.getMonth() + 1); card.remove(); this.monthCalendar(parent, dayKey(month), onSelect, habit); });
    const grid = el(card, 'div', 'flow-month-grid');
    '一二三四五六日'.split('').forEach(d => el(grid, 'span', 'flow-weekday', d));
    for (let i = 0; i < (month.getDay() + 6) % 7; i++) el(grid, 'span', '');
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let i = 1; i <= days; i++) {
      const d = dayKey(new Date(month.getFullYear(), month.getMonth(), i));
      const checked = habit && this.p.data.checks[habit.id + '|' + d]?.checked;
      const b = button(grid, String(i), this.p, () => onSelect(d), `flow-day ${d === date ? 'is-selected' : ''} ${d === dayKey() ? 'is-today' : ''} ${checked ? 'is-checked' : ''}`);
      b.setAttribute('aria-label', d + (checked ? ' 已打卡' : ''));
      if (habit) b.disabled = !this.canCheck(d);
    }
  }

  /* ---------------------------------------------------------------- 收藏 */
  renderFavorites() {
    const p = this.p;
    heading(this.body, '收藏', '让重要的文档，始终在手边。');
    const bar = el(this.body, 'div', 'flow-toolbar flow-favorite-toolbar');
    button(bar, '☆ 收藏当前页', p, () => {
      const c = current(p);
      if (!c) throw new Error('先打开一篇文档');
      this.favoriteModal(c.path);
    }, 'flow-primary');
    button(bar, '新建分组', p, () => new FormModal(p, '新建收藏分组', n => ({ name: input(n, '分组名称') }), async f => {
      const name = f.name.value.trim();
      if (!name) throw new Error('名称不能为空');
      if (p.data.favoriteGroups.includes(name)) throw new Error('分组已存在');
      p.data.favoriteGroups.push(name);
      await p.saveData();
    }).open());
    const search = input(this.body, '筛选收藏', '', 'search');
    search.classList.add('flow-favorite-filter');
    const listing = el(this.body, 'div', 'flow-favorite-list');
    const render = () => {
      clear(listing);
      const matches = p.data.favorites.filter(f => f.path.toLowerCase().includes(search.value.toLowerCase()));
      [...new Set([...p.data.favoriteGroups, ...matches.map(f => f.group)])].forEach(group => {
        const section = el(listing, 'section', 'flow-favorite-group');
        const head = el(section, 'div', 'flow-toolbar');
        el(head, 'strong', '', group);
        el(head, 'span', 'flow-count-badge', String(matches.filter(f => f.group === group).length));
        if (group !== '默认') button(head, '移除分组', p, () => confirm(p, '移除分组？', '分组内的收藏会移到「默认」，不会删除文档。', async () => {
          p.data.favorites.forEach(f => { if (f.group === group) f.group = '默认'; });
          p.data.favoriteGroups = p.data.favoriteGroups.filter(g => g !== group);
          await p.saveData();
          this.render();
        }), 'flow-link');
        const fs = matches.filter(f => f.group === group);
        if (!fs.length) el(section, 'p', 'flow-muted', '暂无收藏');
        fs.forEach(f => {
          const row = el(section, 'div', 'flow-file-row');
          icon(row, 'file-text');
          button(row, nameOf(f.path), p, () => openPath(p, f.path), 'flow-file-link');
          button(row, '移组', p, () => this.favoriteModal(f.path), 'flow-link');
          button(row, '×', p, async () => {
            p.data.favorites = p.data.favorites.filter(x => x !== f);
            await p.saveData();
            this.render();
          }, 'flow-link flow-danger');
        });
      });
      if (!matches.length && !p.data.favorites.length) empty(listing, '收藏值得再次打开的内容', '打开文档后点击上方收藏按钮');
    };
    search.oninput = render;
    render();
    if (p.settings.recentEnabled !== false) {
      heading(this.body, '最近打开');
      const recent = (p.data.recent || []).slice(0, p.settings.recentLimit || 50);
      if (!recent.length) el(this.body, 'p', 'flow-muted', '打开文档后将在这里出现');
      const list = el(this.body, 'div', 'flow-recent-list');
      recent.forEach(r => {
        const path = typeof r === 'string' ? r : r.path;
        if (!path) return;
        const row = el(list, 'div', 'flow-recent-row');
        icon(row, 'clock');
        button(row, nameOf(path), p, () => openPath(p, path), 'flow-recent-file');
      });
    }
  }
  favoriteModal(path) {
    const p = this.p;
    const existing = p.data.favorites.find(f => f.path === path);
    new FormModal(p, '收藏到分组', n => ({ group: select(n, '分组', p.data.favoriteGroups, existing?.group || '默认') }), async f => {
      if (existing) existing.group = f.group.value;
      else p.data.favorites.push({ path, group: f.group.value });
      await p.saveData();
    }).open();
  }

  /* ---------------------------------------------------------------- 创作 */
  renderCreation() {
    const p = this.p;
    segments(this.body, ['草稿', '字数', '冲刺'], this.creationTab, x => { this.creationTab = x; this.render(); });
    const c = current(p);
    heading(this.body, c?.name || '尚未绑定文档', c ? '创作数据仅归属当前文档' : '先打开 Markdown 文档，再管理草稿和目标');
    if (!c) { empty(this.body, '从一篇文档开始', '你的草稿、写作目标和冲刺会按文档分别保存'); return; }
    if (this.creationTab === '草稿') {
      const bar = el(this.body, 'div', 'flow-toolbar');
      button(bar, '暂存选中文字', p, async () => {
        const e = editor(p);
        const text = e?.getSelection();
        if (!text) throw new Error('请先在编辑器选中一段文字');
        await p.core.addDraft(c.path, text);
        e.replaceSelection('');
        this.render();
      }, 'flow-primary');
      button(bar, '新建草稿', p, () => new FormModal(p, '暂存草稿', n => ({ text: input(n, '正文', '', 'textarea') }), async f => {
        if (!f.text.value.trim()) throw new Error('草稿不能为空');
        await p.core.addDraft(c.path, f.text.value);
      }).open());
      const drafts = p.data.drafts.filter(d => d.path === c.path);
      if (!drafts.length) empty(this.body, '把暂时用不上的句子留在这里', '可复制、插回正文，也可拖动草稿到编辑器');
      drafts.forEach(d => {
        const card = el(this.body, 'article', 'flow-draft-card');
        card.draggable = true;
        card.ondragstart = e => e.dataTransfer.setData('text/plain', d.text);
        el(card, 'div', 'flow-capture-text', d.text);
        const bar = el(card, 'div', 'flow-toolbar');
        button(bar, '插入正文', p, () => { const e = editor(p); if (!e) throw new Error('请先进入 Markdown 编辑模式'); e.replaceSelection(d.text); }, 'flow-link');
        button(bar, '复制', p, () => copy(p, d.text), 'flow-link');
        button(bar, '删除', p, () => confirm(p, '删除草稿？', '仅移除这份暂存，不修改原文档。', async () => {
          p.data.drafts = p.data.drafts.filter(x => x.id !== d.id);
          await p.saveData();
          this.render();
        }), 'flow-link flow-danger');
      });
    }
    if (this.creationTab === '字数') {
      const goal = p.data.goals[c.path] || { words: 1000, deadline: '' };
      const stats = el(this.body, 'div', 'flow-stat-grid');
      this.stat(stats, '当前文档', c.words || 0, '字');
      this.stat(stats, '全库字数', p.core.files().reduce((a, f) => a + (f.words || 0), 0), '字');
      const progress = Math.min(100, 100 * (c.words || 0) / Math.max(1, goal.words));
      const card = el(this.body, 'div', 'flow-card flow-word-card');
      const head = el(card, 'div', 'flow-word-head');
      el(head, 'strong', '', '写作目标');
      el(head, 'span', 'flow-word-percent', Math.round(progress) + '%');
      this.progress(card, progress);
      el(card, 'p', 'flow-muted', `${c.words || 0} / ${goal.words} 字${goal.deadline ? ' · 截稿 ' + goal.deadline : ' · 未设截稿'}`);
      const target = input(card, '目标字数', goal.words, 'number');
      target.min = '1';
      const deadline = input(card, '截稿日期', goal.deadline, 'date');
      const foot = el(card, 'div', 'flow-toolbar');
      button(foot, '保存目标', p, async () => {
        const words = Number(target.value);
        if (!Number.isFinite(words) || words < 1) throw new Error('目标字数必须大于 0');
        p.data.goals[c.path] = { words, deadline: deadline.value };
        await p.saveData();
        this.render();
      }, 'flow-primary');
      button(foot, '字数与时间报表', p, () => p.openReport('时间'), 'flow-link');
    }
    if (this.creationTab === '冲刺') {
      const s = p.data.sprint;
      if (s) {
        const card = el(this.body, 'div', 'flow-card flow-sprint-card');
        el(card, 'strong', 'flow-sprint-title', nameOf(s.path));
        el(card, 'div', 'flow-sprint-clock', '');
        el(card, 'p', 'flow-sprint-words flow-muted', '');
        this.updateSprint();
        button(card, '结束冲刺', p, async () => { await p.core.stopSprint(); this.render(); }, 'flow-primary flow-full');
      } else {
        const card = el(this.body, 'div', 'flow-card flow-sprint-card');
        const minutes = select(card, '冲刺时长', [[30, '30 分钟'], [60, '1 小时'], [120, '2 小时'], ['custom', '自定义']], 30);
        const custom = input(card, '自定义分钟', 45, 'number');
        custom.min = '1';
        custom.max = '720';
        custom.parentElement.hidden = true;
        minutes.onchange = () => custom.parentElement.hidden = minutes.value !== 'custom';
        const target = input(card, '净增目标字数', 500, 'number');
        target.min = '1';
        button(card, '开始写作冲刺', p, async () => {
          const m = Number(minutes.value === 'custom' ? custom.value : minutes.value);
          const t = Number(target.value);
          if (!(m >= 1 && m <= 720 && t > 0)) throw new Error('请输入有效时长与目标');
          await p.core.startSprint(c.path, m, t);
          this.render();
        }, 'flow-primary flow-full');
        el(card, 'p', 'flow-footnote', '记录开始时的字数，仅计算本次净增。冲刺不锁定编辑器。');
      }
    }
  }
  updateSprint() {
    const s = this.p.data.sprint;
    if (!s) return;
    const currentFile = this.p.core.files().find(f => f.path === s.path);
    const ms = new Date(s.end).getTime() - Date.now();
    const clock = this.contentEl.querySelector('.flow-sprint-clock');
    if (clock) clock.textContent = ms > 0 ? this.timeText(ms) : '本轮时间已到';
    const words = this.contentEl.querySelector('.flow-sprint-words');
    if (words) words.textContent = `净增 ${Math.max(0, (currentFile?.words || 0) - s.initialWords)} / ${s.target} 字`;
  }
  stat(parent, label, value, unit) {
    const n = el(parent, 'div', 'flow-stat');
    el(n, 'span', 'flow-muted', label);
    const v = el(n, 'strong', '', Number(value).toLocaleString());
    el(v, 'small', '', unit || '');
  }
  progress(parent, value) {
    const track = el(parent, 'div', 'flow-progress');
    const fill = el(track, 'span', '');
    fill.style.width = `${Math.max(0, Math.min(100, value))}%`;
  }

  /* ---------------------------------------------------------------- 专注 */
  renderFocus() {
    const p = this.p;
    const t = p.data.timer;
    const c = current(p);
    const selected = this.bindPath === undefined ? (c?.path || '') : this.bindPath;
    const bound = t ? (t.path || '') : selected;

    const card = el(this.body, 'div', 'flow-focus-card');
    const pop = iconButton(card, 'picture-in-picture-2', p, () => p.popout('focus'), '独立小窗', 'flow-focus-pop');
    pop.classList.add('flow-icon-btn-ghost');
    const ring = el(card, 'div', 'flow-timer');
    ring.style.setProperty('--flow-progress', t ? `${Math.max(0, Math.min(100, 100 * (1 - p.core.focusRemaining() / t.durationMs)))}%` : '0%');
    const center = el(ring, 'div', 'flow-timer-center');
    el(center, 'div', 'flow-timer-value', this.timeText(t ? p.core.focusRemaining() : p.settings.focusMinutes * 60000));
    el(center, 'span', 'flow-muted', t ? (t.status === 'paused' ? '已暂停' : '专注中') : '准备就绪');
    const minutes = Math.round((t ? t.durationMs : p.settings.focusMinutes * 60000) / 60000);
    el(card, 'p', 'flow-focus-status', `${t ? (t.status === 'paused' ? '暂停中' : '专注中') : '空闲'} · ${minutes} 分钟番茄`);

    const bindRow = el(this.body, 'div', 'flow-focus-bind');
    if (bound) {
      const tag = el(bindRow, 'span', 'flow-bind-tag');
      icon(tag, 'target');
      el(tag, 'span', 'flow-bind-name', nameOf(bound));
      tag.title = bound;
      if (!t) {
        const x = el(tag, 'button', 'flow-bind-x', '×');
        x.type = 'button';
        x.setAttribute('aria-label', '取消绑定');
        x.onclick = run(p, () => { this.bindPath = ''; this.render(); });
      }
    } else {
      el(bindRow, 'span', 'flow-muted', '纯专注 · 不绑定文档');
      if (!t) button(bindRow, '＋ 绑定文档', p, () => this.chooseBind(), 'flow-link flow-bind-choose');
    }

    const controls = el(this.body, 'div', 'flow-focus-controls');
    if (!t) {
      button(controls, '▷ 开始专注', p, async () => {
        await p.core.startFocus(bound || undefined);
        this.render();
      }, 'flow-primary flow-full flow-focus-start');
    } else {
      button(controls, t.status === 'paused' ? '▷ 继续专注' : 'Ⅱ 暂停', p, async () => {
        await p.core[t.status === 'paused' ? 'resumeFocus' : 'pauseFocus']();
        this.render();
      }, 'flow-primary flow-full flow-focus-start');
      const row = el(controls, 'div', 'flow-focus-subrow');
      button(row, '终止并记录', p, () => confirm(p, '提前结束本次专注？', '已专注的实际时间会记为「中途终止」。', async () => {
        await p.core.finishFocus('terminated');
        this.render();
      }));
      button(row, '取消，不留记录', p, () => confirm(p, '取消本次专注？', '本次计时作废，不会写入专注记录。', async () => {
        await p.core.cancelFocus();
        this.render();
      }), 'flow-danger');
    }

    const duration = input(this.body, '下一个番茄时长 · 5–180 分钟', p.settings.focusMinutes, 'number');
    duration.parentElement.classList.add('flow-focus-duration');
    duration.min = '5';
    duration.max = '180';
    duration.onchange = run(p, async () => {
      const value = Number(duration.value);
      if (value < 5 || value > 180 || !Number.isFinite(value)) throw new Error('时长须在 5–180 分钟');
      p.settings.focusMinutes = value;
      await p.saveSettings();
      if (!p.data.timer) this.render();
    });

    const sessions = p.data.focusSessions.filter(s => !c || s.path === c.path);
    const total = Math.floor(sessions.reduce((n, s) => n + s.seconds, 0) / 60);
    const stats = el(this.body, 'div', 'flow-focus-stats');
    el(stats, 'span', 'flow-focus-stats-label', c ? '当前页专注' : '累计专注');
    const value = el(stats, 'span', 'flow-focus-stats-value');
    el(value, 'strong', '', `${Math.floor(total / 60)} 时 ${total % 60} 分`);
    el(value, 'span', 'flow-muted', ` · ${sessions.length} 次`);
    el(this.body, 'p', 'flow-footnote', '终止会照实记录已专注时间；取消不会留下记录。');
  }
  chooseBind() {
    const p = this.p;
    const c = current(p);
    const selected = this.bindPath === undefined ? (c?.path || '') : this.bindPath;
    new FormModal(p, '绑定专注文档', n => ({
      doc: select(n, '文档', [['', '纯专注 · 不绑定文档'], ...p.core.files().map(f => [f.path, f.name])], selected),
    }), f => {
      this.bindPath = f.doc.value;
      this.render();
    }).open();
  }

  /* ---------------------------------------------------------------- 打卡 */
  canCheck(date) {
    const today = new Date(dayKey() + 'T12:00:00');
    const d = new Date(date + 'T12:00:00');
    const diff = Math.round((today - d) / 86400000);
    return diff >= 0 && diff <= 7;
  }
  async toggleHabit(h, date) {
    if (!this.canCheck(date)) throw new Error('仅可补打今天与过去 7 天');
    await this.p.core.setHabit(h.id, date, !this.p.data.checks[h.id + '|' + date]?.checked);
    this.render();
  }
  renderHabits() {
    const p = this.p;
    const top = el(this.body, 'div', 'flow-toolbar flow-habits-top');
    const title = el(top, 'div', 'flow-habits-heading');
    el(title, 'h3', 'flow-heading', '让小事，慢慢发生');
    button(top, '添加目标', p, () => this.addHabit(), 'flow-primary');
    const toggles = el(this.body, 'div', 'flow-toggle-row');
    this.toggle(toggles, '启用打卡', p.settings.habitsEnabled !== false, async value => {
      p.settings.habitsEnabled = value;
      await p.saveSettings();
      this.render();
    });
    this.toggle(toggles, '每日打卡写入日笔记', p.settings.writeHabits, async value => {
      p.settings.writeHabits = value;
      await p.saveSettings();
    });
    if (p.settings.habitsEnabled === false) {
      empty(this.body, '打卡已暂停', '打开「启用打卡」后，今天的目标会回到这里；目标和历史记录仍会保留');
      this.renderCountdowns();
      return;
    }
    segments(this.body, ['清单', '周格'], this.habitTab, x => { this.habitTab = x; this.render(); });
    const habits = p.data.habits.filter(h => !h.archived);
    if (!habits.length) empty(this.body, '今天，先从一件小事开始', '添加一个习惯目标，可关联长期关注的领域');
    const today = dayKey();
    if (this.habitTab === '清单') {
      const summary = el(this.body, 'div', 'flow-habit-summary');
      el(summary, 'strong', '', `${monthDay(today)} · ${weekdayOf(today)}`);
      el(summary, 'span', 'flow-muted', `今日 ${habits.filter(h => p.data.checks[h.id + '|' + today]?.checked).length} / ${habits.length}`);
      const list = el(this.body, 'div', 'flow-habit-list');
      habits.forEach(h => {
        const checked = p.data.checks[h.id + '|' + today]?.checked;
        const row = el(list, 'div', 'flow-habit-row' + (checked ? ' is-checked' : ''));
        const check = button(row, checked ? '✓' : '', p, e => { e.stopPropagation(); return this.toggleHabit(h, today); }, `flow-habit-check ${checked ? 'is-checked' : ''}`);
        check.setAttribute('aria-label', (checked ? '取消' : '完成') + h.name);
        const info = el(row, 'div', 'flow-habit-info');
        el(info, 'strong', '', h.name);
        el(info, 'small', 'flow-muted', `连续 ${p.core.habitStreak(h.id)} 天`);
        const right = el(row, 'div', 'flow-habit-right');
        el(right, 'span', 'flow-habit-area', h.area ? nameOf(h.area) : '未关联领域');
        button(right, '归档', p, e => {
          e.stopPropagation();
          confirm(p, '归档这个习惯？', '历史打卡不会删除，可在下方归档区恢复。', async () => {
            h.archived = true;
            await p.saveData();
            this.render();
          });
        }, 'flow-link');
        row.addEventListener('click', run(p, e => {
          if (e.target.closest('button')) return;
          return this.toggleHabit(h, today);
        }));
      });
    } else {
      habits.forEach(h => {
        const layout = el(this.body, 'section', 'flow-habit-layout');
        const card = el(layout, 'div', 'flow-habit-card');
        const head = el(card, 'div', 'flow-habit-card-head');
        const label = el(head, 'div', 'flow-habit-label');
        el(label, 'strong', '', h.name);
        el(label, 'small', 'flow-muted', `${h.area ? nameOf(h.area) + ' · ' : ''}连续 ${p.core.habitStreak(h.id)} 天`);
        button(head, '归档', p, e => {
          e.stopPropagation();
          confirm(p, '归档这个习惯？', '历史打卡不会删除，可在下方归档区恢复。', async () => {
            h.archived = true;
            await p.saveData();
            this.render();
          });
        }, 'flow-link');
        const week = el(card, 'div', 'flow-week-grid');
        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const key = dayKey(d);
          const cell = button(week, '', p, () => this.toggleHabit(h, key), `flow-week-cell ${p.data.checks[h.id + '|' + key]?.checked ? 'is-checked' : ''}`);
          cell.setAttribute('aria-label', key);
          el(cell, 'small', '', i === 0 ? '今天' : ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]);
          el(cell, 'span', '', String(d.getDate()));
          el(cell, 'span', 'flow-week-mark', p.data.checks[h.id + '|' + key]?.checked ? '✓' : '·');
        }
        const calendar = el(layout, 'div', 'flow-habit-month');
        this.monthCalendar(calendar, today, d => this.toggleHabit(h, d), h);
      });
    }
    el(this.body, 'p', 'flow-footnote', '点击日期补打 · 支持今天和过去 7 天 · 今天未打不会立刻中断连续天数');
    const archived = p.data.habits.filter(h => h.archived);
    if (archived.length) {
      const details = el(this.body, 'details', 'flow-history');
      el(details, 'summary', '', `已归档 · ${archived.length}`);
      archived.forEach(h => button(details, '恢复 ' + h.name, p, async () => {
        h.archived = false;
        await p.saveData();
        this.render();
      }, 'flow-recent-file'));
    }
    this.renderCountdowns();
  }
  toggle(parent, label, checked, fn) {
    const l = el(parent, 'label', 'flow-toggle');
    el(l, 'span', '', label);
    const i = el(l, 'input', '');
    i.type = 'checkbox';
    i.checked = !!checked;
    i.onchange = run(this.p, () => fn(i.checked));
  }
  addHabit() {
    const p = this.p;
    new FormModal(p, '添加习惯目标', n => ({
      name: input(n, '目标名称'),
      area: select(n, '关联领域', [['', '不关联'], ...p.core.files('Area').map(f => [f.path, f.name])], ''),
    }), async f => {
      const name = f.name.value.trim();
      if (!name) throw new Error('请填写目标名称');
      p.data.habits.push({ id: 'habit-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7), name, area: f.area.value, created: new Date().toISOString(), archived: false });
      await p.saveData();
    }).open();
  }
  renderCountdowns() {
    const p = this.p;
    const header = el(this.body, 'div', 'flow-toolbar flow-countdown-head');
    heading(header, '倒数与纪念');
    button(header, '＋ 添加', p, () => new FormModal(p, '添加倒数纪念', n => ({
      name: input(n, '名称'),
      date: input(n, '日期', dayKey(), 'date'),
      repeat: select(n, '重复', [['once', '不重复'], ['yearly', '每年重复']], 'once'),
    }), async f => {
      if (!f.name.value.trim() || !f.date.value) throw new Error('请填写名称和日期');
      p.data.countdowns.push({ id: 'countdown-' + Date.now(), name: f.name.value.trim(), date: f.date.value, yearly: f.repeat.value === 'yearly', archived: false });
      await p.saveData();
    }).open(), 'flow-link');
    const items = p.data.countdowns.filter(i => !i.archived);
    items.forEach(item => {
      const row = el(this.body, 'div', 'flow-countdown');
      const text = el(row, 'div', '');
      el(text, 'strong', '', item.name);
      el(text, 'small', 'flow-muted', item.date + (item.yearly ? ' · 每年' : ''));
      const d = countdownDays(item);
      el(row, 'strong', 'flow-countdown-number', d === 0 ? '就是今天' : `${Math.abs(d)} 天${d < 0 ? '已过去' : '后'}`);
      const ops = el(row, 'div', 'flow-toolbar');
      button(ops, '创建日程', p, async () => {
        const date = item.yearly ? (() => {
          const dt = new Date(item.date + 'T09:00:00');
          dt.setFullYear(new Date().getFullYear());
          if (dayKey(dt) < dayKey()) dt.setFullYear(dt.getFullYear() + 1);
          return dayKey(dt);
        })() : item.date;
        const f = await p.core.createObject('Task', item.name, {}, '');
        await p.core.schedule(f.path, date + 'T09:00', date + 'T10:00', 0);
        await openPath(p, f.path);
      }, 'flow-link');
      button(ops, '归档', p, async () => { item.archived = true; await p.saveData(); this.render(); }, 'flow-link');
      button(ops, '删除', p, () => confirm(p, '删除纪念记录？', '只移除这个倒数，不会删除已创建的日程任务。', async () => {
        p.data.countdowns = p.data.countdowns.filter(i => i.id !== item.id);
        await p.saveData();
        this.render();
      }), 'flow-link flow-danger');
    });
    const archived = p.data.countdowns.filter(i => i.archived);
    if (archived.length) {
      const details = el(this.body, 'details', 'flow-history');
      el(details, 'summary', '', `归档纪念 · ${archived.length}`);
      archived.forEach(i => button(details, '恢复 ' + i.name, p, async () => { i.archived = false; await p.saveData(); this.render(); }, 'flow-recent-file'));
    }
  }
}

class QuickModal extends Modal {
  constructor(p, kind = 'capture') { super(p.app); this.p = p; this.kind = kind; }
  onOpen() {
    this.contentEl.classList.add('flow-modal', 'flow-quick-modal');
    const leaf = { containerEl: document.createElement('div') };
    this.panel = new PanelView(leaf, this.p);
    this.panel.contentEl = this.contentEl;
    this.panel.tab = this.kind === 'focus' ? '专注' : '速记';
    this.panel.render();
    this.interval = window.setInterval(() => this.panel.tick(), 1000);
  }
  onClose() {
    window.clearInterval(this.interval);
    if (this.panel) this.panel.renderToken++;
    clear(this.contentEl);
  }
}
exports.PanelView = PanelView;
exports.QuickModal = QuickModal;
