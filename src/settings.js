'use strict';
/** All settings remain local. No account, activation, update server or cloud sync.
 * Diagnostics repairs only core-supported structural issues, never erase notes.
 * Visual shell: a card list with icon + title + subtitle, details expand inline. */
const { PluginSettingTab, Modal, setIcon } = require('obsidian');
const { dayKey } = require('./model');
const TM = require('./task-model');
const Diagnostics = require('./diagnostics');
const usageLog = require('./usage-log');
const { styleRoot, themeModal } = require('./theme');
const { parseColor, contrast } = require('./ui/color');

function el(parent, tag, text, cls) { const n = document.createElement(tag); if (tag === 'input') n.type = 'text'; if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; parent.appendChild(n); return n; }
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
function safe(p, fn) { return async (...args) => { try { await fn(...args); } catch (e) { p.notify(e.message || String(e)); } }; }
function btn(parent, text, p, fn, variant) { const b = el(parent, 'button', text, 'flow-setting-button' + (variant ? ' ' + variant : '')); b.type = 'button'; b.onclick = safe(p, fn); return b; }
function icon(parent, name, cls) { const n = el(parent, 'span', undefined, cls || 'flow-icon'); setIcon(n, name); return n; }
function id() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
/** 在浅色强调色上选深墨字、深色强调色上选白字，保证设置页主按钮和强调文字可读。 */
function accentInk(value) {
  const hex = parseColor(value || '#86c5a8') || '#86c5a8';
  const csv = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');
  const dark = '#10231b', white = '#ffffff';
  return contrast(csv, '16,35,27') >= contrast(csv, '255,255,255') ? dark : white;
}
function hexCsv(hex) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');
}
function mixHex(a, b, t) {
  const ac = hexCsv(a), bc = hexCsv(b);
  const out = ac.split(',').map((v, i) => Math.round(Number(v) * (1 - t) + Number(bc.split(',')[i]) * t));
  return '#' + out.map(v => v.toString(16).padStart(2, '0')).join('');
}
/** 浅色模式主按钮统一用可配白字的深底；深色模式保留明亮强调色底与深墨字。 */
function accentSolid(value, dark) {
  let hex = parseColor(value || '#86c5a8') || '#86c5a8';
  if (dark) return hex;
  for (let i = 0; i < 40; i++) {
    if (contrast(hexCsv(hex), '255,255,255') >= 4.5) break;
    hex = mixHex(hex, '#000000', 0.08);
  }
  return hex;
}
function applySettingsAccent(root, p) {
  if (!root || !root.style) return;
  const accent = (p && p.settings && p.settings.accent) || '#86c5a8';
  const dark = !!(root.classList && root.classList.contains('theme-dark')) || !!(root.closest && root.closest('.theme-dark'));
  const solid = accentSolid(accent, dark);
  const onSolid = accentInk(solid);
  const text = dark ? accent : solid;
  root.style.setProperty('--flow-accent', accent);
  root.style.setProperty('--flow-accent-ink', accentInk(accent));
  root.style.setProperty('--flow-accent-surface', `color-mix(in srgb, ${accent} ${dark ? 20 : 14}%, transparent)`);
  root.style.setProperty('--flow-accent-text', text);
  root.style.setProperty('--flow-accent-solid', solid);
  root.style.setProperty('--flow-on-accent-solid', onSolid);
  root.style.setProperty('--flow-accent-solid-hover', `color-mix(in srgb, ${solid} 88%, ${onSolid})`);
}
function clearSettingsAccent(root) {
  if (!root || !root.style) return;
  ['--flow-accent', '--flow-accent-ink', '--flow-accent-surface', '--flow-accent-text', '--flow-accent-solid', '--flow-on-accent-solid', '--flow-accent-solid-hover'].forEach(k => root.style.removeProperty(k));
}

const SECTION_ICONS = {
  '使用教程': 'book-open',
  '默认设置': 'sliders-horizontal',
  '自动路由': 'route',
  '模板管理': 'copy',
  '侧边组件': 'layout-panel-left',
  '报表设置': 'bar-chart-3',
  '习惯管理': 'repeat',
  '提醒设置': 'bell',
  '倒数纪念': 'hourglass',
  '人生配置': 'calendar-heart',
  '诊断报告': 'stethoscope',
  '关于': 'info',
};
const REPO_URL = 'https://github.com/xianxian-sensen/obsidian-openflow';
const GROUP_DEFS = [
  { id: 'common', title: '常用', hint: '高频设置', sections: [
    ['任务系统 2.0', '任务、项目独立成文件，用总览汇总，不自动迁移旧笔记'],
    ['日记', '按年/月存放日记，记录日常、待办与河流'],
  ] },
  { id: 'modules', title: '功能模块', hint: '日常使用的视图与记录', sections: [
    ['侧边组件', '速记、收藏与打卡'],
    ['河流与番茄', '河流打点与番茄钟，已合并旧版专注页签'],
    ['习惯管理', '新增、关联领域、归档与恢复'],
    ['提醒设置', '仅在打开 Obsidian 时提醒计划日期'],
    ['倒数纪念', '重要日子与每年重复'],
    ['报表设置', '报表统计范围与索引刷新'],
    ['人生配置', '生日、寿命与退休年龄（用于日历展示）'],
  ] },
  { id: 'advanced', title: '进阶与维护', hint: '目录、路由与诊断', sections: [
    ['自动路由', '按对象类型和状态自动归位笔记'],
    ['模板管理', '默认模板、自定义模板与新建对象'],
    ['高级自定义', '目录、显示方式、专注参数与快捷动作'],
    ['诊断报告', '只读检查与按需补建'],
  ] },
  { id: 'about', title: '关于', hint: '教程与项目信息', sections: [
    ['使用教程', '三步上手：动作、行动与报表'],
    ['关于', '项目信息、版本与 GitHub 仓库'],
  ] },
];

class SettingsUI {
  constructor(root, p) {
    this.root = root; this.p = p; this.query = '';
    this.activeGroup = GROUP_DEFS[0].id;
    this.openSections = new Set();
    this.cards = []; this.groups = new Map(); this.sections = new Map();
    this.navItems = new Map(); this.fieldSeq = 0;
  }
  async save() { await this.p.saveSettings(); styleRoot(this.root, this.p); this.p.refreshViews(); }

  createGroup(id, title, hint) {
    const section = el(this.body, 'section', undefined, 'flow-settings-group');
    section.dataset.group = id;
    const head = el(section, 'div', undefined, 'flow-settings-group-head');
    el(head, 'span', title, 'flow-settings-group-title');
    if (hint) el(head, 'span', hint, 'flow-settings-group-hint');
    const body = el(section, 'div', undefined, 'flow-settings-group-body');
    const group = { id, title, el: section, body, cards: [] };
    this.groups.set(id, group);
    return group;
  }

  createSectionCard(group, title, subtitle) {
    const card = el(group.body, 'details', undefined, 'flow-settings-card');
    card.dataset.section = title;
    card.dataset.group = group.id;
    card.dataset.search = (title + ' ' + subtitle).toLowerCase();
    card.open = this.openSections.has(title);
    const summary = el(card, 'summary', undefined, 'flow-settings-card-head');
    const glyph = icon(summary, SECTION_ICONS[title] || 'settings-2', 'flow-settings-card-icon flow-icon');
    glyph.setAttribute('aria-hidden', 'true');
    const titles = el(summary, 'span', undefined, 'flow-settings-card-titles');
    el(titles, 'strong', title, 'flow-settings-card-title');
    el(titles, 'small', subtitle, 'flow-settings-card-sub');
    const chevron = icon(summary, 'chevron-down', 'flow-settings-card-chevron flow-icon');
    chevron.setAttribute('aria-hidden', 'true');
    const body = el(card, 'div', undefined, 'flow-settings-card-body');
    const entry = { card, body, title };
    group.cards.push(card);
    this.cards.push(card);
    this.sections.set(title, entry);
    card.addEventListener('toggle', () => {
      if (this.query) return;
      if (card.open) {
        this.openSections.add(title);
        for (const other of this.cards) {
          if (other !== card && other.open) {
            other.open = false;
            this.openSections.delete(other.dataset.section || '');
          }
        }
      } else {
        this.openSections.delete(title);
      }
      this.updateExpandLabel();
    });
    return entry;
  }

  buildCatalog() {
    this.cards = []; this.groups = new Map(); this.sections = new Map();
    for (const def of GROUP_DEFS) {
      const group = this.createGroup(def.id, def.title, def.hint);
      for (const [title, subtitle] of def.sections) this.createSectionCard(group, title, subtitle);
    }
  }

  section(title, subtitle) {
    const existing = this.sections.get(title);
    if (existing) return existing.body;
    let group = this.groups.get('extra');
    if (!group) group = this.createGroup('extra', '其他', '');
    return this.createSectionCard(group, title, subtitle || '').body;
  }

  updateExpandLabel() {
    if (!this.expandBtn) return;
    const visible = this.cards.filter(card => !card.hidden);
    const allOpen = visible.length > 0 && visible.every(card => card.open);
    this.expandBtn.textContent = allOpen ? '收起本页' : '展开本页';
    this.expandBtn.setAttribute('aria-label', allOpen ? '收起当前分类的全部分区' : '展开当前分类的全部分区');
  }

  applyFilter(value) {
    const q = String(value || '').trim().toLowerCase();
    this.query = q;
    let hits = 0;
    for (const card of this.cards) {
      const matched = !q || (card.dataset.search || '').includes(q) || card.textContent.toLowerCase().includes(q);
      const visible = q ? matched : card.dataset.group === this.activeGroup;
      card.hidden = !visible;
      if (q && visible) {
        card.open = true;
        for (const more of card.querySelectorAll('details.flow-more')) {
          more.open = more.textContent.toLowerCase().includes(q);
        }
      } else if (!q) {
        card.open = this.openSections.has(card.dataset.section || '');
        for (const more of card.querySelectorAll('details.flow-more')) more.open = false;
      }
      if (q && visible) hits++;
    }
    const quickMatch = !!q && !!this.quick && this.quick.textContent.toLowerCase().includes(q);
    if (this.quick) this.quick.hidden = q ? !quickMatch : false;
    if (quickMatch) hits++;
    for (const group of this.groups.values()) {
      const hasCard = group.cards.some(card => !card.hidden);
      group.el.hidden = !(hasCard || (group.id === 'common' && quickMatch));
    }
    this.none.hidden = !q || hits > 0;
    if (this.searchStatus) {
      this.searchStatus.hidden = !q || hits === 0;
      this.searchStatus.textContent = q && hits ? `找到 ${hits} 个相关分区` : '';
    }
    if (this.clearBtn) this.clearBtn.hidden = !q;
    this.root.classList.toggle('is-searching', !!q);
    this.syncNav();
    this.updateExpandLabel();
  }

  syncNav() {
    for (const [id, item] of this.navItems) {
      const active = id === this.activeGroup;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  switchGroup(id) {
    if (!this.groups.has(id)) return;
    this.activeGroup = id;
    this.applyFilter('');
  }

  moreDetails(parent, label) {
    const wrap = el(parent, 'details', undefined, 'flow-more');
    const summary = el(wrap, 'summary', undefined, 'flow-more-summary');
    el(summary, 'span', label || '更多选项');
    const glyph = icon(summary, 'chevron-down', 'flow-more-chevron flow-icon');
    glyph.setAttribute('aria-hidden', 'true');
    return el(wrap, 'div', undefined, 'flow-more-body');
  }

  syncConditional() {
    if (!this.root) return;
    const remindersOn = this.p.settings.remindersEnabled !== false;
    const routeOn = !!this.p.settings.autoRoute;
    for (const node of this.root.querySelectorAll('.flow-dep-reminders')) node.hidden = !remindersOn;
    for (const node of this.root.querySelectorAll('.flow-dep-route')) node.hidden = !routeOn;
  }

  row(parent, label, description) {
    const row = el(parent, 'div', undefined, 'flow-setting-row');
    const l = el(row, 'label', label, 'flow-setting-label');
    if (description) el(l, 'span', description, 'flow-setting-description');
    row._label = l;
    return row;
  }

  bindLabel(row, input) {
    if (!row || !row._label) return;
    input.id = input.id || ('flow-setting-' + (++this.fieldSeq));
    row._label.htmlFor = input.id;
  }

  attachFolderList(row, input) {
    const vault = this.p.app && this.p.app.vault;
    if (!vault || typeof vault.getAllLoadedFiles !== 'function') return;
    let items;
    try { items = vault.getAllLoadedFiles() || []; } catch (_) { return; }
    const paths = new Set();
    for (const item of items) {
      if (!item || typeof item !== 'object' || !item.path || !Array.isArray(item.children)) continue;
      const path = String(item.path).replace(/^\/+|\/+$/g, '');
      if (path) paths.add(path);
    }
    if (!paths.size) return;
    const listId = 'flow-folders-' + (++this.fieldSeq);
    const list = el(row, 'datalist');
    list.id = listId;
    for (const path of [...paths].sort((a, b) => a.localeCompare(b)).slice(0, 80)) {
      const option = el(list, 'option');
      option.value = path;
    }
    input.setAttribute('list', listId);
  }

  field(parent, label, key, type, description, options) {
    const row = this.row(parent, label, description || ''), p = this.p;
    if (type === 'checkbox') row.classList.add('flow-setting-row-toggle');
    else if (type === 'color') row.classList.add('flow-setting-row-inline');
    const input = el(row, options ? 'select' : 'input');
    if (options) { for (const [value, text] of options) { const o = el(input, 'option', text); o.value = value; } }
    else input.type = type || 'text';
    input.setAttribute('aria-label', label);
    if (type === 'color') input.title = '点击选择颜色';
    this.bindLabel(row, input);
    if (!options && (type === 'text' || !type) && typeof key === 'string' && /Folder$/.test(key)) this.attachFolderList(row, input);
    if (type === 'number') input.inputMode = 'decimal';
    if (type === 'checkbox') input.checked = !!p.settings[key];
    else if (options) {
      const current = p.settings[key];
      const hasCurrent = options.some(([value]) => String(value) === String(current));
      input.value = hasCurrent ? String(current) : String(options[0][0]);
    } else input.value = p.settings[key] ?? '';
    input.onchange = safe(p, async () => {
      let value = type === 'checkbox' ? input.checked : type === 'number' ? Number(input.value) : input.value;
      if (type === 'number' && !Number.isFinite(value)) throw Error('请输入有效数字');
      if (key === 'focusMinutes' && (value < 5 || value > 180)) throw Error('专注时长范围为 5–180 分钟');
      if (['lifeExpectancy', 'retirementAge'].includes(key) && (value < 1 || value > 120)) throw Error('年龄范围为 1–120');
      if (key === 'captureDays' && (value < 1 || value > 3650)) throw Error('速记天数范围为 1–3650');
      if (key === 'recentLimit' && (value < 1 || value > 500)) throw Error('最近记录条数范围为 1–500');
      if (key === 'dailyFolder' && (value.includes('..') || value.startsWith('/'))) throw Error('请输入库内相对文件夹');
      p.settings[key] = value;
      await this.save();
      if (key === 'accent') applySettingsAccent(this.root, this.p);
      this.syncConditional();
    });
    return input;
  }

  riverField(parent, label, key, type, description) {
    const row = this.row(parent, label, description || ''), p = this.p;
    const input = el(row, 'input');
    input.type = type === 'checkbox' ? 'checkbox' : (type === 'number' ? 'number' : 'text');
    input.setAttribute('aria-label', label);
    this.bindLabel(row, input);
    if (type === 'number') input.inputMode = 'decimal';
    const settings = (p.river && p.river.settings) || {};
    if (type === 'checkbox') input.checked = !!settings[key];
    else input.value = settings[key] ?? '';
    input.onchange = safe(p, async () => {
      if (!p.river) throw Error('河流模块未加载');
      const value = type === 'checkbox' ? input.checked : type === 'number' ? Number(input.value) : String(input.value).trim();
      if (type === 'number' && !Number.isFinite(value)) throw Error('请输入有效数字');
      if (key === 'pomoPick' && (value < 5 || value > 180)) throw Error('番茄时长范围为 5–180 分钟');
      if (['pomoBreak', 'pomoLong'].includes(key) && (value < 1 || value > 60)) throw Error('休息时长范围为 1–60 分钟');
      if (key === 'pomoEvery' && (value < 2 || value > 12)) throw Error('长休间隔范围为 2–12');
      p.river.settings[key] = value;
      if (key === 'dailyFolder') p.settings.diaryFolder = value;
      if (key === 'dailyFormat') p.settings.diaryFormat = value;
      await p.river.saveSettings();
      if (key === 'dailyFolder' || key === 'dailyFormat') await p.saveSettings();
      p.river._dayCache?.clear(); p.river._monthCache?.clear();
      p.river.refreshPanels();
    });
    return input;
  }

  render() {
    const p = this.p, r = this.root;
    clear(r);
    r.classList.add('flow-settings');
    styleRoot(r, p);
    applySettingsAccent(r, p);
    this.query = '';

    const head = el(r, 'header', undefined, 'flow-settings-head');
    const headText = el(head, 'div', undefined, 'flow-settings-head-text');
    el(headText, 'h2', '设置', 'flow-settings-title');
    const meta = el(head, 'div', undefined, 'flow-settings-meta');
    el(meta, 'span', 'v' + (p.manifest?.version || 'local'), 'flow-settings-version');
    el(meta, 'span', '本地运行', 'flow-settings-meta-note');

    const tools = el(r, 'div', undefined, 'flow-settings-tools');
    const toolbar = el(tools, 'div', undefined, 'flow-settings-toolbar');
    const searchWrap = el(toolbar, 'div', undefined, 'flow-settings-search-wrap');
    const searchGlyph = icon(searchWrap, 'search', 'flow-settings-search-icon flow-icon');
    searchGlyph.setAttribute('aria-hidden', 'true');
    const search = el(searchWrap, 'input', undefined, 'flow-settings-search');
    search.type = 'search';
    search.placeholder = '搜索设置…';
    search.setAttribute('aria-label', '搜索设置');
    const clearBtn = el(searchWrap, 'button', '清除', 'flow-settings-search-clear');
    clearBtn.type = 'button';
    clearBtn.setAttribute('aria-label', '清空搜索');
    clearBtn.hidden = true;
    this.expandBtn = null;
    this.clearBtn = clearBtn;

    const nav = el(tools, 'nav', undefined, 'flow-settings-nav');
    nav.setAttribute('aria-label', '设置分类');
    this.navItems = new Map();
    for (const def of GROUP_DEFS) {
      const item = el(nav, 'button', def.title, 'flow-settings-nav-item');
      item.type = 'button';
      item.setAttribute('aria-pressed', 'false');
      item.onclick = () => {
        if (search.value) search.value = '';
        this.switchGroup(def.id);
        if (this.body && typeof this.body.scrollIntoView === 'function') {
          this.body.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };
      this.navItems.set(def.id, item);
    }
    this.searchStatus = el(r, 'p', '', 'flow-settings-search-status');
    this.searchStatus.hidden = true;

    this.body = el(r, 'div', undefined, 'flow-settings-list');
    this.none = el(r, 'p', '没有匹配的分区或关键词。', 'flow-settings-none');
    this.none.hidden = true;
    this.buildCatalog();
    const apply = () => this.applyFilter(search.value);
    search.oninput = apply;
    search.onkeydown = event => {
      if (event.key === 'Escape' && search.value) { search.value = ''; apply(); }
    };
    clearBtn.onclick = () => { search.value = ''; apply(); search.focus(); };
    this.updateExpandLabel();

    const commonGroup = this.groups.get('common');
    const quick = el(commonGroup.body, 'section', undefined, 'flow-quick-settings');
    commonGroup.body.insertBefore(quick, commonGroup.body.firstChild);
    this.quick = quick;
    el(quick, 'div', '常用设置', 'flow-quick-settings-title');
    this.field(quick, '启动时打开面板', 'startupPanel', 'checkbox');
    this.field(quick, '标题添加时间前缀', 'titlePrefix', 'checkbox');
    this.field(quick, '颜色模式', 'appearanceMode', 'select', '默认跟随 Obsidian 外观；只影响 OpenFlow 界面，不改 Obsidian 本体', [['obsidian', '跟随 Obsidian 外观'], ['light', '浅色'], ['dark', '深色']]);
    this.field(quick, '主题强调色', 'accent', 'color', '点击右侧色块更换，立即选中并预览');

    const intro = this.section('使用教程', '秩序 → 链接 → 行动 → 校准');
    el(intro, 'p', p.settings.vaultMode==='adapted'?'通过“任务 · 项目 · 领域”管理独立文件：新建、关联、排期及完成。面板和报表入口共用同一份 Markdown 数据；不扫描日记勾选框为任务、不自动迁移或移动旧笔记。速记、河流等其他功能保留，只有主动操作时才写入。':'① 初始化库结构。② 新建并关联对象。③ 在行动页完成和排期。④ 报表只统计真实记录。', 'flow-setting-help');
    btn(intro, '打开动作面板', p, () => p.openPanel('动作'), 'is-primary');
    btn(intro, '打开行动', p, () => p.openAction());
    btn(intro, '打开报表', p, () => p.openReport());
    btn(intro, p.settings.vaultMode==='adapted'?'刷新对象索引':'初始化库结构', p, async () => { await p.core.initializeVault(); p.notify(p.settings.vaultMode==='adapted'?'索引已刷新，未写入笔记':'库结构已初始化；已有文件不会被覆盖'); });

    const adapted=p.settings.vaultMode==='adapted';
    const integration=this.section('任务系统 2.0','任务、项目独立成文件，用总览汇总，不自动迁移旧笔记');
    el(integration,'p',adapted?'当前为适配模式：不创建系统目录，也不移动已有文件，只读取库内已有内容。任务与项目会按下方目录新建；仪表盘与模板需要手动生成。':'当前为原版兼容模式；切换适配模式不会移动或改写已有文件。');
    btn(integration,'打开任务与项目',p,()=>p.openManagement(),'is-primary');
    btn(integration,'打开任务总览',p,async()=>{await p.core.openDashboard('Task');});
    const taskMore = this.moreDetails(integration, '更多操作与目录');
    btn(taskMore,'建立任务仪表盘与模板',p,async()=>{const made=await p.core.ensureTaskSystem();p.notify('已建立：'+made.join('、'));});
    btn(taskMore,'打开项目总览',p,async()=>{await p.core.openDashboard('Project');});
    btn(taskMore,'打开项目日历',p,async()=>{await p.core.openDashboard('Calendar');});
    if(!adapted)btn(taskMore,'启用安全适配模式',p,async()=>{p.settings.vaultMode='adapted';p.settings.autoRoute=false;await this.save();this.render();});
    for(const [type,label]of [['Task','任务目录'],['Project','项目目录']]){const row=this.row(taskMore,label,'仅影响之后新建文件，不移动已有文件');const input=el(row,'input');input.value=p.settings.objectFolders?.[type]||require('./model').OBJECTS[type];input.setAttribute('aria-label',label);this.attachFolderList(row,input);input.onchange=safe(p,async()=>{const model=require('./model');const folders={...p.settings.objectFolders,[type]:input.value};model.objectFolder(type,{objectFolders:folders});p.settings.objectFolders=folders;await this.save();});}
    const diary = this.section('日记', '按年/月存放日记，记录日常、待办与河流');
    el(diary, 'p', adapted ? '速记直接追加到「📖 日记」，河流写入「🌊 河流」；不再生成旧版日笔记。迁移只搬速记内容、只给旧日记补日记类型标记，不改日记正文。' : '日记文件夹与日期格式同时用于河流；旧模式下的日笔记仍按原规则生成。', 'flow-setting-help');
    const diaryFolderRow = this.row(diary, '日记文件夹', '库内相对路径，默认 日记；河流也写这里');
    const diaryFolderInput = el(diaryFolderRow, 'input');
    diaryFolderInput.value = p.settings.diaryFolder || '日记';
    diaryFolderInput.setAttribute('aria-label', '日记文件夹');
    this.attachFolderList(diaryFolderRow, diaryFolderInput);
    diaryFolderInput.onchange = safe(p, async () => {
      const value = String(diaryFolderInput.value || '').trim().replace(/\/+$/, '');
      if (!value || value.startsWith('/') || value.includes('..')) throw Error('请输入库内相对文件夹');
      p.settings.diaryFolder = value;
      if (p.river) { p.river.settings.dailyFolder = value; await p.river.saveSettings(); }
      await this.save();
    });
    const diaryFormatRow = this.row(diary, '日记日期格式', 'moment 格式，默认 YYYY/MM/YYYY-MM-DD');
    const diaryFormatInput = el(diaryFormatRow, 'input');
    diaryFormatInput.value = p.settings.diaryFormat || 'YYYY/MM/YYYY-MM-DD';
    diaryFormatInput.setAttribute('aria-label', '日记日期格式');
    diaryFormatInput.onchange = safe(p, async () => {
      const value = String(diaryFormatInput.value || '').trim();
      if (!value || value.includes('..')) throw Error('请输入有效日期格式');
      p.settings.diaryFormat = value;
      if (p.river) { p.river.settings.dailyFormat = value; await p.river.saveSettings(); }
      await this.save();
    });
    btn(diary, '打开今天日记', p, async () => { const file = await p.core.periodic('day'); if (file) await p.app.workspace.openLinkText(file.path, '', false); }, 'is-primary');
    const migration = this.moreDetails(diary, '旧数据与迁移');
    this.field(migration, '旧日笔记文件夹', 'dailyFolder', 'text', adapted ? '仅用于迁移：这个目录里的 FLOW 日笔记会搬进日记' : '库内相对路径');
    btn(migration, '迁移旧日笔记到日记', p, async () => { const r = await p.core.migrateDiaries(); p.notify(`迁移完成：旧日笔记 ${r.dailyNotes} 篇、速记 ${r.entries} 条、补 笔记类型: Diary ${r.property} 篇`); this.render(); });
    btn(migration, '只给旧日记补 笔记类型: Diary', p, async () => { const n = await p.core.migrateDiaryFlag(); p.notify('已补 ' + n + ' 篇日记的 笔记类型: Diary'); this.render(); });

    const advancedSettings = this.section('高级自定义', '目录、显示方式、专注参数与快捷动作');
    el(advancedSettings, 'p', '这些选项只影响 OpenFlow 的新建、显示和快捷操作，不会移动已有笔记。', 'flow-setting-help');
    this.field(advancedSettings, '仪表盘文件夹', 'dashboardsFolder', 'text', '新建任务总览、项目总览和日历 Base 的目录');
    this.field(advancedSettings, '模板文件夹', 'templatesFolder', 'text', '默认对象模板和自定义模板的目录');
    this.field(advancedSettings, '专注时长（分钟）', 'focusMinutes', 'number', '范围 5–180 分钟');
    this.field(advancedSettings, '启用行内任务导入', 'inlineTasksEnabled', 'checkbox', '允许从当前笔记或全库扫描 Markdown 复选框');
    this.field(advancedSettings, '功能入口使用记录（仅本地）', 'usageLogEnabled', 'checkbox', '只记录入口名和时间，不读取笔记内容；关闭后不再记录与写入');
    btn(advancedSettings, '清空入口使用记录', p, async () => { await usageLog.clear(p); p.notify('已清空入口使用记录'); }, 'is-danger');
    const themeOptions = [['mint', '薄荷绿'], ['obsidian', '跟随 Obsidian']];
    try { for (const preset of require('./ui/presets.json')) themeOptions.push([preset.id, preset.label]); } catch (_) { /* keep built-in options */ }
    this.field(advancedSettings, '界面主题', 'themeId', '', '选择 OpenFlow 的配色预设', themeOptions);
    this.field(advancedSettings, '面板打开方式', 'panelMode', '', '手机可选主标签页，桌面通常使用右侧边栏', [['sidebar', '右侧边栏'], ['tab', '主标签页']]);
    const quickRow = this.row(advancedSettings, '快捷动作', '每行一个动作 ID；顺序就是面板里的显示顺序');
    const quickInput = el(quickRow, 'textarea');
    quickInput.setAttribute('aria-label', '快捷动作');
    quickInput.value = (p.settings.quickActions || []).join('\\n');
    btn(quickRow, '保存快捷动作', p, async () => {
      const allowed = new Set(['complete', 'theme', 'copy-path', 'copy-link', 'fold', 'unfold', 'clean-properties', 'route', 'wide', 'report', 'action', 'settings', 'refresh', 'diagnose', 'base', 'canvas', 'default-template', 'accent', 'schedule']);
      const actions = [...new Set(quickInput.value.split('\\n').map(s => s.trim()).filter(Boolean))];
      const invalid = actions.find(action => !allowed.has(action));
      if (invalid) throw Error('未知快捷动作：' + invalid);
      p.settings.quickActions = actions;
      await this.save();
      quickInput.value = actions.join('\\n');
      p.notify('快捷动作已保存');
    });
    btn(quickRow, '恢复默认快捷动作', p, async () => {
      const defaults = require('./model').DEFAULT_SETTINGS.quickActions.slice();
      p.settings.quickActions = defaults;
      await this.save();
      this.render();
    });

    const route = this.section('自动路由', '按对象类型、状态和笔记类型自动归位');
    const routeControls=el(route,'fieldset');
    this.field(routeControls, '启用自动路由', 'autoRoute', 'checkbox');
    const routeExtra = el(route, 'div', undefined, 'flow-route-extra flow-dep-route');
    btn(routeExtra, '立即整理现有任务位置', p, async () => {
      const moved = await p.core.reconcileAdaptedRoutes();
      p.notify(moved ? `已整理 ${moved} 个任务/项目` : '没有需要整理的任务/项目');
    });
    if(adapted)el(routeExtra,'p','适配模式按「对象目录 / 状态」归位：收集箱留在对象目录根目录，待处理、进行中、已完成、已取消各进一个子目录；手动拖走的笔记不再拉回。','flow-setting-help');
    else el(routeExtra,'p','自定义规则按类型与属性值精确匹配，优先于默认规则。任务/项目/剪藏需填写状态，笔记需填写笔记类型。领域路径由 core 管理。应用规则前请先检查目标路径。','flow-setting-help');
    const advanced=el(routeExtra,'div');
    for (const [i, item] of (p.settings.routes || []).entries()) {
      const row = el(advanced, 'div', undefined, 'flow-setting-editor');
      el(row, 'strong', `${item.type || '*'} / ${item.field || 'Status'} = ${item.value || '未设置'} → ${item.folder || '未设置'}`);
      btn(row, '移除规则', p, async () => { p.settings.routes.splice(i, 1); await this.save(); this.render(); });
    }
    const form = el(advanced, 'div', undefined, 'flow-setting-editor');
    const rt = el(form, 'select');
    for (const value of ['Task', 'Project', 'Note', 'Info']) { const o = el(rt, 'option', value); o.value = value; }
    rt.setAttribute('aria-label', '规则对象');
    const rs = el(form, 'input'); rs.placeholder = '状态，如 Doing（可留空）'; rs.setAttribute('aria-label', '规则状态');
    const rn = el(form, 'input'); rn.placeholder = '笔记类型，如 Log（可留空）'; rn.setAttribute('aria-label', '规则笔记类型');
    const rf = el(form, 'input'); rf.placeholder = '目标文件夹，如 任务/进行中'; rf.setAttribute('aria-label', '规则目标文件夹');
    btn(form, '新增规则', p, async () => {
      const folder = rf.value.trim().replace(/\/$/, '');
      if (!folder || folder.startsWith('/') || folder.split('/').includes('..')) throw Error('请输入有效库内相对路径');
      p.settings.routes = p.settings.routes || [];
      const value = (rt.value === 'Note' ? rn.value : rs.value).trim();
      if (!value) throw Error(rt.value === 'Note' ? '请填写笔记类型，例如 Log' : '请填写状态，例如 Doing');
      p.settings.routes.push({ type: rt.value, field: rt.value === 'Note' ? '笔记类型' : 'Status', value: value, folder: folder });
      await this.save(); this.render();
    });
    btn(routeExtra, '按当前规则归位全部对象', p, async () => {
      let count = 0;
      for (const r2 of p.core.files()) { await p.core.routeFile(r2.file || p.app.vault.getAbstractFileByPath(r2.path)); count++; }
      await p.core.rebuildIndex(); p.notify(`已检查 ${count} 个对象的归位`);
    });
    const areaBox=el(routeExtra,'div');
    for (const area of p.core.files('Area')) {
      const row = this.row(areaBox, area.name, area.path);
      btn(row, '修复关联页', p, async () => { await p.core.repairArea(area.path); p.notify('关联页已修复'); });
      const name = el(row, 'input'); name.value = area.name; name.setAttribute('aria-label', '领域新名称');
      btn(row, '改名', p, async () => { if (!name.value.trim()) throw Error('名称不能为空'); await p.core.renameArea(area.path, name.value.trim()); this.render(); });
      btn(row, area.status === 'Archived' ? '恢复' : '归档', p, async () => { await p.core.patch(area.path, { Status: area.status === 'Archived' ? 'Doing' : 'Archived' }); this.render(); });
    }
    if(adapted){
      for (const input of advanced.querySelectorAll('input,select,button')) input.disabled = true;
      for (const input of areaBox.querySelectorAll('input,button')) input.disabled = true;
    }
    const templates = this.section('模板管理', '查看默认模板、自定义模板与新建对象');
    el(templates, 'p', '模板是当前库中的 Markdown 文件，可直接编辑；不下载或覆盖第三方模板。', 'flow-setting-help');
    for (const [type, label] of [['Task', '任务'], ['Project', '项目'], ['Note', '笔记'], ['Info', '剪藏'], ['Area', '领域']]) {
      const row = this.row(templates, label);
      btn(row, '编辑默认模板', p, async () => {
        const file = await p.core.editDefaultTemplate(type);
        if (!file) throw Error('默认模板不存在，请先初始化库结构');
        await p.app.workspace.openLinkText(file.path, '', false);
      });
      const input = el(row, 'input'); input.placeholder = '新模板名称'; input.setAttribute('aria-label', label + '模板名称');
      btn(row, '创建模板', p, async () => {
        if (!input.value.trim()) throw Error('请输入模板名称');
        const file = await p.core.createTemplate(type, input.value.trim());
        if (file) await p.app.workspace.openLinkText(file.path, '', false);
        p.notify('模板已创建');
      });
    }

    const panel = this.section('侧边组件', '速记、收藏与打卡');
    this.field(panel, '速记回溯天数', 'captureDays', 'number');
    this.field(panel, '最近打开条数', 'recentLimit', 'number');

    if(!adapted)this.field(panel, '打卡同步到日笔记', 'writeHabits', 'checkbox');

    const riverBox = this.section('河流与番茄', '河流打点与番茄钟，已合并旧版专注页签');
    btn(riverBox, '打开 OpenFlow 时间轴', p, () => require('./river/timeline').openTimeline(p.river));
    this.riverField(riverBox, '时间轴计划 / 实际双列', 'timelineCompare', 'checkbox', '计划读取河流小节无 @ 时间记录及有具体起止时刻的任务');
    this.riverField(riverBox, '显示悬浮计时胶囊', 'capsuleEnabled', 'checkbox', '仅 Obsidian 内显示；点击打开河流，关闭不影响正在计时');
    const categoryRow = this.row(riverBox, '事件分类', '每行一个分类，可新增、改名、移除和调整顺序。只修改以后可选的分类，不改写历史日记或当前活动。');
    const categoryInput = el(categoryRow, 'textarea');
    categoryInput.setAttribute('aria-label', '事件分类');
    categoryInput.value = (p.river?.settings.categories || []).join('\n');
    btn(categoryRow, '保存分类', p, async () => {
      if (!p.river) throw Error('河流模块未加载');
      const clean = require('./river/river').__internals.cleanCategory;
      const categories = [...new Set(categoryInput.value.split('\n').map(clean).filter(Boolean))];
      const previous = p.river.settings.categories;
      const selected = p.river.settings.selectedCategory;
      p.river.settings.categories = categories;
      if (!categories.includes(selected)) p.river.settings.selectedCategory = '';
      try { await p.river.saveSettings(); }
      catch (e) { p.river.settings.categories = previous; p.river.settings.selectedCategory = selected; throw e; }
      categoryInput.value = categories.join('\n');
      p.river.refreshPanels(true);
      p.notify('分类已保存，历史记录未改动');
    });
    this.riverField(riverBox, '河流记录文件夹', 'recordFolder', '', '独立存放河流记录，默认 记录/河流');
    this.riverField(riverBox, '日记文件夹（仅用于打开日记）', 'dailyFolder', '', '仅用于打开原日记，河流不再写入日记');
    this.riverField(riverBox, '日记日期格式（兼容读取）', 'dailyFormat', '', '用于读取旧日记路径');
    this.riverField(riverBox, '河流标题关键字', 'sectionWord', '', '日记里「#### 🌊 河流」的那个词');
    this.riverField(riverBox, '日记模板路径', 'templatePath', '', '新建日记时套用的模板；留空则不套');
    this.riverField(riverBox, '番茄时长（分钟）', 'pomoPick', 'number', '5–180 分钟，从下次番茄生效');
    this.riverField(riverBox, '短休（分钟）', 'pomoBreak', 'number');
    this.riverField(riverBox, '长休（分钟）', 'pomoLong', 'number');
    this.riverField(riverBox, '几个番茄后长休', 'pomoEvery', 'number');
    this.riverField(riverBox, '番茄结束顺手结束河流', 'pomoStopRiver', 'checkbox');

    const reports = this.section('报表设置', '真实统计、索引刷新与字数排除');
    const exclude = this.row(reports, '字数排除文件夹', '每行一项；仅对后续索引与变化记录生效');
    const ta = el(exclude, 'textarea');
    ta.value = (p.settings.wordExclude || []).join('\n');
    ta.setAttribute('aria-label', '字数排除文件夹');
    ta.onchange = safe(p, async () => { p.settings.wordExclude = ta.value.split('\n').map(s => s.trim()).filter(Boolean); await this.save(); await p.core.rebuildIndex(); });
    btn(reports, '重建统计索引', p, async () => { await p.core.rebuildIndex(); p.refreshViews(); p.notify('索引已重建'); });
    btn(reports, '导出全库快照海报（SVG）', p, async () => { const file = await p.core.exportPoster(); if (file) await p.app.workspace.openLinkText(file.path, '', false); });
    el(reports, 'p', '报表的历史数据只来自当前库和插件运行记录。未记录时期不会补造数据；全库字数是当前快照。', 'flow-setting-help');

    const habits = this.section('习惯管理', '新增、关联领域、归档与恢复');
    for (const h of p.data.habits || []) {
      const row = this.row(habits, h.name, `${h.area || '未关联领域'}${h.archived ? ' · 已归档' : ''}`);
      btn(row, h.archived ? '恢复' : '归档', p, async () => { h.archived = !h.archived; await p.saveData(); p.refreshViews(); this.render(); });
    }
    const hf = el(habits, 'div', undefined, 'flow-setting-editor');
    const hn = el(hf, 'input'); hn.placeholder = '习惯名称'; hn.setAttribute('aria-label', '习惯名称');
    const ha = el(hf, 'select'); el(ha, 'option', '未关联领域').value = '';
    for (const a of p.core.files('Area').filter(a => a.status !== 'Archived')) { const o = el(ha, 'option', a.name); o.value = a.path; }
    ha.setAttribute('aria-label', '习惯领域');
    btn(hf, '新增习惯', p, async () => {
      if (!hn.value.trim()) throw Error('请输入习惯名称');
      p.data.habits = p.data.habits || [];
      p.data.habits.push({ id: id(), name: hn.value.trim(), area: ha.value, created: dayKey(), archived: false });
      await p.saveData(); p.refreshViews(); this.render();
    });

    const reminders = this.section('提醒设置', '仅在打开 Obsidian 时提醒计划日期');
    this.field(reminders, '启用计划提醒', 'remindersEnabled', 'checkbox', '需要 Obsidian 正在运行；无系统通知权限时使用应用内提示');
    const defaultAdvance = this.field(reminders, '默认提前量', 'reminderAdvanceDays', 'number', '当天为 0；可选 0 / 1 / 2 / 3 / 7 天', [[0, '当天'], [1, '提前 1 天'], [2, '提前 2 天'], [3, '提前 3 天'], [7, '提前 1 周']]);
    if (defaultAdvance.closest('.flow-setting-row')) defaultAdvance.closest('.flow-setting-row').classList.add('flow-dep-reminders');
    const reminderCount = reminderTaskRecords(p).length;
    const reminderEntry = this.row(reminders, '任务提醒', reminderCount ? `${reminderCount} 个任务已排期，可单独调整依据、提前量或推迟提醒` : '暂无已排期的任务');
    reminderEntry.classList.add('flow-reminder-entry', 'flow-dep-reminders');
    btn(reminderEntry, reminderCount ? `管理任务提醒（${reminderCount}）` : '管理任务提醒', p, async () => {
      new TaskRemindersModal(p).open();
    }, 'is-primary');

    const countdown = this.section('倒数纪念', '重要日子与每年重复');
    for (const c of p.data.countdowns || []) {
      const row = this.row(countdown, c.name, `${c.date}${c.yearly ? ' · 每年重复' : ''}${c.archived ? ' · 已归档' : ''}`);
      btn(row, c.archived ? '恢复' : '归档', p, async () => { c.archived = !c.archived; await p.saveData(); p.refreshViews(); this.render(); });
    }
    const cf = el(countdown, 'div', undefined, 'flow-setting-editor');
    const cn = el(cf, 'input'); cn.placeholder = '事项名称'; cn.setAttribute('aria-label', '倒数事项名称');
    const cd = el(cf, 'input'); cd.type = 'date'; cd.setAttribute('aria-label', '倒数日期');
    const label = el(cf, 'label', ' 每年重复 ');
    const cy = el(label, 'input'); cy.type = 'checkbox';
    btn(cf, '新增纪念日', p, async () => {
      if (!cn.value.trim() || !cd.value) throw Error('请填写名称和日期');
      p.data.countdowns = p.data.countdowns || [];
      p.data.countdowns.push({ id: id(), name: cn.value.trim(), date: cd.value, yearly: cy.checked, archived: false });
      await p.saveData(); p.refreshViews(); this.render();
    });

    const life = this.section('人生配置', '生日、预设寿命和退休年龄（仅日历计算）');
    this.field(life, '生日', 'birthday', 'date', '默认留空，由你自行填写，不读取个人资料');
    this.field(life, '预设寿命（岁）', 'lifeExpectancy', 'number', '仅为人生余额计算参数，并非寿命预测');
    this.field(life, '退休年龄（岁）', 'retirementAge', 'number');

    const diag = this.section('诊断报告', '只读检查与按需补建');
    this.diagnostics = renderDiagnostics(diag, p);

    const about = this.section('关于', '项目信息、版本与 GitHub 仓库');
    el(about, 'p', 'OpenFlow 是 FLO.W 独立复刻的本地优先 Obsidian 插件：完全本地运行，无账号、授权、网络请求或远程更新；任务、项目、日记与统计都保存在当前库。', 'flow-setting-help');
    const versionRow = this.row(about, '当前版本', '来自插件 manifest 的版本号');
    el(versionRow, 'span', 'v' + (p.manifest?.version || 'local'), 'flow-setting-value');
    const repoRow = this.row(about, 'GitHub 仓库', '项目源码、更新日志与问题反馈');
    const repoLink = el(repoRow, 'a', 'github.com/xianxian-sensen/obsidian-openflow', 'flow-setting-link');
    repoLink.href = REPO_URL;
    repoLink.target = '_blank';
    repoLink.rel = 'noopener noreferrer';
    this.syncConditional();
    this.applyFilter('');
  }

  async snooze(record, basis, ms) {
    await this.p.snoozeReminder(record, basis, Date.now() + ms);
    this.p.notify('已推迟提醒'); this.p.refreshViews(); this.render();
  }
}

function renderDiagnostics(root, p) {
  el(root, 'p', '检查仅在本地运行，不读出笔记标题或路径。重建索引不写笔记；完整模式可以单独补建缺失系统文件。', 'flow-setting-help');
  const actions = el(root, 'div', undefined, 'flow-toolbar flow-diagnostics-actions');
  const status = el(root, 'p', '尚未运行诊断。', 'flow-setting-help');
  status.setAttribute('role', 'status');
  const output = el(root, 'div', undefined, 'flow-settings-output');
  let report, busy = false, confirming = false;
  const controls = [];
  const update = () => { for (const control of controls) control.disabled = busy || confirming; copy.disabled ||= !report; };
  const show = () => {
    report = p.core.diagnosticReport(); clear(output);
    el(output, 'p', `OpenFlow 本地检查 · ${report.mode} · ${new Date(report.checkedAt).toLocaleString()} · 需处理 ${report.needs} 项`, 'flow-setting-help');
    for (const [group, rows] of Object.entries(report.groups)) {
      const list = el(output, 'details', undefined, 'flow-settings-card');
      list.open = rows.some(row => row.state === 'warn');
      el(list, 'summary', group, 'flow-settings-card-head');
      const body = el(list, 'div', undefined, 'flow-settings-card-body');
      for (const row of rows) el(body, 'p', `${Diagnostics.labels[row.state]} · ${row.title}：${row.detail}`);
    }
  };
  const run = async (message, fn) => {
    if (busy || p.diagnosticsBusy) { status.textContent = '已有自检操作正在运行。'; return; }
    p.diagnosticsBusy = busy = true; update(); status.textContent = message;
    try { status.textContent = (await fn()) || '检查完成。'; show(); }
    catch (_) { clear(output); report = null; status.textContent = '操作未能完成，请重试。'; }
    finally { p.diagnosticsBusy = busy = false; update(); }
  };
  const check = () => run('正在检查…', () => {});
  controls.push(btn(actions, '运行只读诊断', p, check, 'is-primary'));
  controls.push(btn(actions, '重建索引', p, () => run('正在重建索引…', async () => {
    try { await p.core.rebuildIndex(); } catch (_) { return '索引重建失败，任务结果未更新。'; }
    p.refreshViews(); return '索引已重建，未写入笔记。';
  })));
  const copy = btn(actions, '复制脱敏报告', p, async () => {
    if (!report) return;
    if (!navigator.clipboard?.writeText) { status.textContent = '当前环境不支持复制。'; return; }
    try { await navigator.clipboard.writeText(Diagnostics.format(report)); status.textContent = '已复制脱敏报告。'; }
    catch (_) { status.textContent = '复制失败，请重试。'; }
  });
  controls.push(copy);
  if (p.settings.vaultMode !== 'adapted') controls.push(btn(actions, '补建缺失系统文件', p, () => {
    const groups = Object.entries(p.core.diagnosticPreview()).filter(([, row]) => row.missing || row.blocked);
    if (!groups.some(([, row]) => row.missing)) { status.textContent = groups.length ? '仅有类型冲突，没有可自动补建的文件。' : '没有需要补建的系统文件。'; return; }
    confirming = true; update();
    const confirm = el(root, 'div', undefined, 'flow-settings-output');
    el(confirm, 'p', '只创建下列缺失项，不覆盖已有文件，也不移动笔记。');
    const list = el(confirm, 'ul');
    for (const [group, row] of groups) el(list, 'li', `${group}：缺失 ${row.missing} 项，冲突 ${row.blocked} 项`);
    const close = () => { confirm.remove(); confirming = false; update(); };
    btn(confirm, '取消', p, close);
    btn(confirm, '确认补建', p, async () => { close(); await run('正在补建…', async () => {
      const result = await p.core.repairDiagnosticFiles(); p.refreshViews(); return Diagnostics.repairText(result);
    }); });
  }));
  update();
  return {check};
}

class FlowSettingTab extends PluginSettingTab {
  constructor(app, p) { super(app, p); this.p = p; }
  display() { new SettingsUI(this.containerEl, this.p).render(); }
}

const REMINDER_GROUPS = [
  { id: 'overdue', title: '已逾期' },
  { id: 'today', title: '今天' },
  { id: 'week', title: '7 天内' },
  { id: 'later', title: '以后' },
];

function reminderTaskRecords(p) {
  return p.core.files().filter(r => ['Task', 'Project'].includes(r.type)
    && !r.fm?.['完成时间']
    && !['Done', 'Cancel', 'Archived'].includes(r.status)
    && (r.fm?.['计划开始'] || r.fm?.['计划结束']));
}

function reminderState(p, record) {
  const saved = (p.data.reminders || {})[record.path] || {};
  const basis = saved.basis && record.fm[saved.basis] ? saved.basis : (record.fm['计划开始'] ? '计划开始' : '计划结束');
  const advanceDays = Number(saved.advanceDays ?? p.settings.reminderAdvanceDays ?? 0);
  const raw = saved.snoozeUntil || record.fm[basis];
  const dueMs = TM.localTimestamp(raw) - (saved.snoozeUntil ? 0 : (Number.isFinite(advanceDays) ? advanceDays : 0) * 86400000);
  return { saved, basis, advanceDays: Number.isFinite(advanceDays) ? advanceDays : 0, raw, dueMs };
}

function reminderGroup(dueMs) {
  if (!Number.isFinite(dueMs)) return 'later';
  const due = new Date(dueMs);
  const now = new Date();
  const dueDay = dayKey(due);
  const today = dayKey(now);
  if (dueDay < today) return 'overdue';
  if (dueDay === today) return 'today';
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueStart = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const diff = Math.round((dueStart - start) / 86400000);
  return diff <= 7 ? 'week' : 'later';
}

function formatReminderDue(raw, dueMs) {
  if (!Number.isFinite(dueMs)) return '日期无效';
  const d = new Date(dueMs);
  const p2 = n => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  if (typeof raw === 'number' || /\dT\d/.test(String(raw || ''))) return `${date} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  return date;
}

class TaskRemindersModal extends Modal {
  constructor(p) {
    super(p.app);
    this.p = p;
    this.query = '';
    this.openPath = null;
    this.entries = [];
    this.groups = [];
  }

  onOpen() {
    this.titleEl.setText('任务提醒');
    themeModal(this, this.p);
    this.modalEl.classList.add('flow-reminders-modal-host');
    this.contentEl.classList.add('flow-settings', 'flow-reminders-modal');
    applySettingsAccent(this.contentEl, this.p);
    this.render();
  }

  onClose() {
    clear(this.contentEl);
    this.contentEl.classList.remove('flow-settings', 'flow-reminders-modal');
    clearSettingsAccent(this.contentEl);
    this.modalEl.classList.remove('flow-reminders-modal-host');
  }

  async snooze(record, basis, ms) {
    const p = this.p;
    await p.snoozeReminder(record, basis, Date.now() + ms);
    p.notify('已推迟提醒');
    p.refreshViews();
    this.openPath = record.path;
    this.render();
  }

  render() {
    const p = this.p, r = this.contentEl;
    clear(r);
    const tasks = reminderTaskRecords(p).map(record => {
      const state = reminderState(p, record);
      return { record, state, group: reminderGroup(state.dueMs) };
    }).sort((a, b) => {
      const av = Number.isFinite(a.state.dueMs) ? a.state.dueMs : Infinity;
      const bv = Number.isFinite(b.state.dueMs) ? b.state.dueMs : Infinity;
      return av - bv || a.record.name.localeCompare(b.record.name, 'zh-CN');
    });

    el(r, 'p', tasks.length
      ? `共 ${tasks.length} 个任务有排期。按提醒时间分组，点击任务可调整依据、提前量或推迟提醒。`
      : '目前没有已排期的任务。',
    'flow-reminders-summary');
    if (p.settings.remindersEnabled === false) {
      el(r, 'p', '计划提醒当前已关闭，可在设置中开启「启用计划提醒」。', 'flow-setting-help flow-reminders-off');
    }

    const tools = el(r, 'div', undefined, 'flow-settings-tools');
    const toolbar = el(tools, 'div', undefined, 'flow-settings-toolbar');
    const searchWrap = el(toolbar, 'div', undefined, 'flow-settings-search-wrap flow-reminders-search-wrap');
    const searchGlyph = icon(searchWrap, 'search', 'flow-settings-search-icon flow-icon');
    searchGlyph.setAttribute('aria-hidden', 'true');
    const search = el(searchWrap, 'input', undefined, 'flow-settings-search');
    search.type = 'search';
    search.placeholder = '搜索任务名…';
    search.setAttribute('aria-label', '搜索任务提醒');
    search.value = this.query;
    const clearBtn = el(searchWrap, 'button', '清除', 'flow-settings-search-clear');
    clearBtn.type = 'button';
    clearBtn.setAttribute('aria-label', '清空任务搜索');
    clearBtn.hidden = !this.query;
    const filter = () => {
      const q = search.value.trim().toLowerCase();
      this.query = q;
      let hits = 0;
      for (const entry of this.entries) {
        const hit = !q || entry.record.name.toLowerCase().includes(q);
        entry.el.hidden = !hit;
        if (hit) hits++;
      }
      for (const group of this.groups) group.el.hidden = !group.entries.some(entry => !entry.el.hidden);
      clearBtn.hidden = !q;
      this.empty.hidden = hits > 0 || !tasks.length;
      this.noMatch.hidden = hits > 0 || !q;
      if (this.status) this.status.textContent = q ? `找到 ${hits} 个任务` : '';
      if (this.status) this.status.hidden = !q;
    };
    search.oninput = filter;
    search.onkeydown = event => {
      if (event.key === 'Escape' && search.value) { search.value = ''; filter(); }
    };
    clearBtn.onclick = () => { search.value = ''; filter(); search.focus(); };
    this.status = el(r, 'p', '', 'flow-settings-search-status');
    this.status.hidden = true;

    const list = el(r, 'div', undefined, 'flow-reminders-list');
    this.entries = [];
    this.groups = [];
    for (const def of REMINDER_GROUPS) {
      const groupTasks = tasks.filter(task => task.group === def.id);
      if (!groupTasks.length) continue;
      const group = el(list, 'section', undefined, 'flow-reminder-group');
      group.dataset.group = def.id;
      const head = el(group, 'div', undefined, 'flow-reminder-group-head');
      el(head, 'span', def.title);
      el(head, 'span', String(groupTasks.length), 'flow-reminder-group-count');
      const groupEntries = [];
      for (const task of groupTasks) {
        const { record, state } = task;
        const card = el(group, 'details', undefined, 'flow-reminder-task');
        card.dataset.path = record.path;
        if (this.openPath === record.path) card.open = true;
        const summary = el(card, 'summary', undefined, 'flow-reminder-task-summary');
        const main = el(summary, 'div', undefined, 'flow-reminder-task-main');
        el(main, 'div', record.name, 'flow-reminder-task-name');
        const advanceText = state.saved.snoozeUntil
          ? '已推迟'
          : (state.advanceDays ? `提前 ${state.advanceDays} 天` : '当天');
        el(main, 'div', `${state.basis} · ${advanceText} · ${formatReminderDue(state.raw, state.dueMs)}`, 'flow-reminder-task-meta');
        const chevron = icon(summary, 'chevron-down', 'flow-reminder-task-chevron flow-icon');
        chevron.setAttribute('aria-hidden', 'true');
        card.addEventListener('toggle', () => {
          if (card.open) {
            this.openPath = record.path;
            for (const other of r.querySelectorAll('.flow-reminder-task')) {
              if (other !== card) other.open = false;
            }
          } else if (this.openPath === record.path) {
            this.openPath = null;
          }
        });

        const body = el(card, 'div', undefined, 'flow-reminder-task-body');
        const controls = el(body, 'div', undefined, 'flow-reminder-controls');
        const basis = el(controls, 'select');
        for (const key of ['计划开始', '计划结束']) if (record.fm[key]) { const o = el(basis, 'option', key); o.value = key; }
        basis.value = state.basis;
        basis.setAttribute('aria-label', '提醒依据');
        const days = el(controls, 'select');
        for (const d of [0, 1, 2, 3, 7]) { const o = el(days, 'option', d === 0 ? '当天' : `提前 ${d} 天`); o.value = String(d); }
        days.value = String(state.advanceDays);
        days.setAttribute('aria-label', '提前天数');
        btn(controls, '保存提醒', p, async () => {
          p.data.reminders = p.data.reminders || {};
          p.data.reminders[record.path] = { ...(p.data.reminders[record.path] || {}), basis: basis.value, advanceDays: Number(days.value) };
          await p.saveData();
          p.notify('提醒已保存');
          this.openPath = record.path;
          this.render();
        });
        const actions = el(body, 'div', undefined, 'flow-reminder-actions');
        btn(actions, '推迟 10 分钟', p, () => this.snooze(record, basis.value, 10 * 60000));
        btn(actions, '推迟 1 小时', p, () => this.snooze(record, basis.value, 3600000));
        btn(actions, '明天 09:00', p, async () => {
          const date = new Date();
          date.setDate(date.getDate() + 1);
          date.setHours(9, 0, 0, 0);
          await this.snooze(record, basis.value, date.getTime() - Date.now());
        });
        const entry = { el: card, record };
        groupEntries.push(entry);
        this.entries.push(entry);
      }
      this.groups.push({ el: group, entries: groupEntries });
    }
    this.empty = el(r, 'p', '目前没有已排期的任务。', 'flow-settings-none');
    this.empty.hidden = tasks.length > 0;
    this.noMatch = el(r, 'p', '没有匹配的任务。', 'flow-settings-none');
    this.noMatch.hidden = true;
    filter();
  }
}

class SettingsModal extends Modal {
  constructor(p) { super(p.app); this.p = p; }
  onOpen() { themeModal(this, this.p); this.titleEl.setText('OpenFlow · 设置中心'); new SettingsUI(this.contentEl, this.p).render(); }
  onClose() { clear(this.contentEl); }
}

exports.FlowSettingTab = FlowSettingTab;
exports.SettingsModal = SettingsModal;
exports.TaskRemindersModal = TaskRemindersModal;
exports.accentInk = accentInk;
exports.accentSolid = accentSolid;

class DiagnosticsModal extends Modal {
  constructor(p) { super(p.app); this.p = p; }
  onOpen() { themeModal(this, this.p); this.titleEl.setText('OpenFlow · 系统自检'); styleRoot(this.contentEl, this.p); this.contentEl.classList.add('flow-settings'); applySettingsAccent(this.contentEl, this.p); renderDiagnostics(this.contentEl, this.p).check(); }
  onClose() { clear(this.contentEl); }
}
exports.DiagnosticsModal = DiagnosticsModal;
