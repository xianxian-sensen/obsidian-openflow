'use strict';
/** All settings remain local. No account, activation, update server or cloud sync.
 * Diagnostics repairs only core-supported structural issues, never erase notes.
 * Visual shell: a card list with icon + title + subtitle, details expand inline. */
const { PluginSettingTab, Modal, setIcon } = require('obsidian');
const { dayKey } = require('./model');

function el(parent, tag, text, cls) { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; parent.appendChild(n); return n; }
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
function safe(p, fn) { return async (...args) => { try { await fn(...args); } catch (e) { p.notify(e.message || String(e)); } }; }
function btn(parent, text, p, fn) { const b = el(parent, 'button', text, 'flow-setting-button'); b.type = 'button'; b.onclick = safe(p, fn); return b; }
function icon(parent, name, cls) { const n = el(parent, 'span', undefined, cls || 'flow-icon'); setIcon(n, name); return n; }
function id() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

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
};

class SettingsUI {
  constructor(root, p) { this.root = root; this.p = p; this.query = ''; }
  async save() { await this.p.saveSettings(); this.p.refreshViews(); }

  section(title, subtitle) {
    const card = el(this.body, 'details', undefined, 'flow-settings-card');
    card.dataset.search = (title + ' ' + subtitle).toLowerCase();
    const summary = el(card, 'summary', undefined, 'flow-settings-card-head');
    const glyph = icon(summary, SECTION_ICONS[title] || 'settings-2', 'flow-settings-card-icon flow-icon');
    glyph.setAttribute('aria-hidden', 'true');
    const titles = el(summary, 'span', undefined, 'flow-settings-card-titles');
    el(titles, 'strong', title, 'flow-settings-card-title');
    el(titles, 'small', subtitle, 'flow-settings-card-sub');
    const chevron = icon(summary, 'chevron-right', 'flow-settings-card-chevron flow-icon');
    chevron.setAttribute('aria-hidden', 'true');
    return el(card, 'div', undefined, 'flow-settings-card-body');
  }

  row(parent, label, description) {
    const row = el(parent, 'div', undefined, 'flow-setting-row');
    const l = el(row, 'label', label, 'flow-setting-label');
    if (description) el(l, 'span', description, 'flow-setting-description');
    return row;
  }

  field(parent, label, key, type, description, options) {
    const row = this.row(parent, label, description || ''), p = this.p;
    const input = el(row, options ? 'select' : 'input');
    if (options) { for (const [value, text] of options) { const o = el(input, 'option', text); o.value = value; } }
    else input.type = type || 'text';
    input.setAttribute('aria-label', label);
    if (type === 'checkbox') input.checked = !!p.settings[key];
    else input.value = p.settings[key] ?? '';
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
    });
    return input;
  }

  riverField(parent, label, key, type, description) {
    const row = this.row(parent, label, description || ''), p = this.p;
    const input = el(row, 'input');
    input.type = type === 'checkbox' ? 'checkbox' : (type === 'number' ? 'number' : 'text');
    input.setAttribute('aria-label', label);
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
      await p.river.saveSettings();
    });
    return input;
  }

  render() {
    const p = this.p, r = this.root;
    clear(r);
    r.classList.add('flow-settings');

    const head = el(r, 'header', undefined, 'flow-settings-head');
    const headText = el(head, 'div', undefined, 'flow-settings-head-text');
    el(headText, 'h2', 'OpenFlow · 设置', 'flow-settings-title');
    el(headText, 'p', 'FLO.W 独立复刻 · 完全本地运行。无账号、授权、网络请求或远程更新；所有记录保留在当前库。', 'flow-settings-intro');
    const badge = el(head, 'div', undefined, 'flow-settings-badge');
    el(badge, 'i', undefined, 'flow-settings-dot');
    el(badge, 'span', '本地运行');

    const search = el(r, 'input', undefined, 'flow-settings-search');
    search.type = 'search';
    search.placeholder = '搜索分区或设置关键词…';
    search.setAttribute('aria-label', '搜索设置');
    this.query = '';
    search.oninput = () => {
      const q = search.value.toLowerCase();
      this.query = q;
      let hits = 0;
      for (const card of this.body.children) {
        const hit = card.textContent.toLowerCase().includes(q);
        card.hidden = !hit;
        if (q && hit) card.open = true;
        if (hit) hits++;
      }
      this.none.hidden = hits > 0;
    };

    const status = el(r, 'div', undefined, 'flow-settings-status');
    const statusIcon = icon(status, 'circle-check', 'flow-settings-status-icon flow-icon');
    statusIcon.setAttribute('aria-hidden', 'true');
    const statusText = el(status, 'div', undefined, 'flow-settings-status-text');
    el(statusText, 'strong', '已激活');
    el(statusText, 'span', '版本 ' + (p.manifest?.version || 'local') + ' · 本地数据 · 无运维服务', 'flow-muted');

    this.body = el(r, 'div', undefined, 'flow-settings-list');
    this.none = el(r, 'p', '没有匹配的分区或关键词。', 'flow-settings-none');
    this.none.hidden = true;

    const intro = this.section('使用教程', '秩序 → 链接 → 行动 → 校准');
    el(intro, 'p', '① 初始化库结构，或给现有笔记添加 FLO.W: Task / Project / Note / Info / Area。② 在面板新建并关联对象，属性决定自动归位。③ 在行动页完成、排期或编辑原文 checkbox。④ 报表只统计真实记录；专注、打卡与字数变化从启用插件后开始积累。', 'flow-setting-help');
    btn(intro, '打开动作面板', p, () => p.openPanel('动作'));
    btn(intro, '打开行动', p, () => p.openAction());
    btn(intro, '打开报表', p, () => p.openReport());
    btn(intro, '初始化库结构', p, async () => { await p.core.initializeVault(); p.notify('库结构已初始化；已有文件不会被覆盖'); });

    const defaults = this.section('默认设置', '启动入口、新建对象与日笔记');
    this.field(defaults, '启动时打开面板', 'startupPanel', 'checkbox');
    this.field(defaults, '标题添加时间前缀', 'titlePrefix', 'checkbox');
    this.field(defaults, '日笔记文件夹', 'dailyFolder', 'text', '库内相对路径');
    this.field(defaults, '主题强调色', 'accent', 'color');

    const route = this.section('自动路由', '按对象类型、状态和笔记类型自动归位');
    this.field(route, '启用自动路由', 'autoRoute', 'checkbox');
    el(route, 'p', '自定义规则按类型与属性值精确匹配，优先于默认规则。任务/项目/剪藏需填写状态，笔记需填写笔记类型。领域路径由 core 管理。应用规则前请先检查目标路径。', 'flow-setting-help');
    for (const [i, item] of (p.settings.routes || []).entries()) {
      const row = el(route, 'div', undefined, 'flow-setting-editor');
      el(row, 'strong', `${item.type || '*'} / ${item.field || 'Status'} = ${item.value || '未设置'} → ${item.folder || '未设置'}`);
      btn(row, '移除规则', p, async () => { p.settings.routes.splice(i, 1); await this.save(); this.render(); });
    }
    const form = el(route, 'div', undefined, 'flow-setting-editor');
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
    btn(route, '按当前规则归位全部对象', p, async () => {
      let count = 0;
      for (const r2 of p.core.files()) { await p.core.routeFile(r2.file || p.app.vault.getAbstractFileByPath(r2.path)); count++; }
      await p.core.rebuildIndex(); p.notify(`已检查 ${count} 个对象的归位`);
    });
    for (const area of p.core.files('Area')) {
      const row = this.row(route, area.name, area.path);
      btn(row, '修复关联页', p, async () => { await p.core.repairArea(area.path); p.notify('关联页已修复'); });
      const name = el(row, 'input'); name.value = area.name; name.setAttribute('aria-label', '领域新名称');
      btn(row, '改名', p, async () => { if (!name.value.trim()) throw Error('名称不能为空'); await p.core.renameArea(area.path, name.value.trim()); this.render(); });
      btn(row, area.status === 'Archived' ? '恢复' : '归档', p, async () => { await p.core.patch(area.path, { Status: area.status === 'Archived' ? 'Doing' : 'Archived' }); this.render(); });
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

    const panel = this.section('侧边组件', '速记、收藏、专注与打卡');
    this.field(panel, '速记回溯天数', 'captureDays', 'number');
    this.field(panel, '最近打开条数', 'recentLimit', 'number');

    this.field(panel, '面板打开方式', 'panelMode', '', '侧边栏与桌面一致；主标签页适合手机全屏使用', [['sidebar', '右侧边栏（默认，与桌面一致）'], ['tab', '主标签页（全屏）']]);
    this.field(panel, '打卡同步到日笔记', 'writeHabits', 'checkbox');

    const riverBox = this.section('河流与番茄', 'Time River 并入后的河流打点与番茄钟（取代原「专注」页签）');
    this.riverField(riverBox, '河流日记文件夹', 'dailyFolder', '', '与核心日记一致，默认 日记');
    this.riverField(riverBox, '日记日期格式', 'dailyFormat', '', 'moment 格式，默认 YYYY/MM/YYYY-MM-DD');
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

    const reminders = this.section('提醒设置', '应用运行时检查计划日期，无后台承诺');
    this.field(reminders, '启用计划提醒', 'remindersEnabled', 'checkbox', '需要 Obsidian 正在运行；无系统通知权限时使用应用内提示');
    this.field(reminders, '默认提前量', 'reminderAdvanceDays', 'number', '当天为 0；可选 0 / 1 / 2 / 3 / 7 天', [[0, '当天'], [1, '提前 1 天'], [2, '提前 2 天'], [3, '提前 3 天'], [7, '提前 1 周']]);
    for (const r2 of p.core.files().filter(r => ['Task', 'Project'].includes(r.type) && r.status !== 'Done' && !r.fm?.['完成时间'] && (r.fm?.['计划开始'] || r.fm?.['计划结束']))) {
      const row = this.row(reminders, r2.name);
      const basis = el(row, 'select');
      for (const key of ['计划开始', '计划结束']) if (r2.fm[key]) { const o = el(basis, 'option', key); o.value = key; }
      const saved = (p.data.reminders || {})[r2.path];
      basis.value = saved?.basis || basis.value;
      basis.setAttribute('aria-label', '提醒依据');
      const days = el(row, 'select');
      for (const d of [0, 1, 2, 3, 7]) { const o = el(days, 'option', d === 0 ? '当天' : `提前 ${d} 天`); o.value = String(d); }
      days.value = String(saved?.advanceDays ?? p.settings.reminderAdvanceDays ?? 0);
      days.setAttribute('aria-label', '提前天数');
      btn(row, '保存提醒', p, async () => {
        p.data.reminders = p.data.reminders || {};
        p.data.reminders[r2.path] = { ...(p.data.reminders[r2.path] || {}), basis: basis.value, advanceDays: Number(days.value) };
        await p.saveData(); p.notify('提醒已保存');
      });
      btn(row, '推迟 10 分钟', p, () => this.snooze(r2, basis.value, 10 * 60000));
      btn(row, '推迟 1 小时', p, () => this.snooze(r2, basis.value, 3600000));
      btn(row, '明天 09:00', p, async () => { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(9, 0, 0, 0); await this.snooze(r2, basis.value, date.getTime() - Date.now()); });
    }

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

    const diag = this.section('诊断报告', '只读检查、可控修复与本地环境');
    el(diag, 'p', '无联网检查、无账号或设备授权；不上传库内容。修复仅调用本地 core，保留笔记正文。', 'flow-setting-help');
    const output = el(diag, 'div', '尚未运行诊断。', 'flow-settings-output');
    btn(diag, '运行只读诊断', p, async () => { const lines = await p.core.diagnose(false); output.textContent = lines.length ? lines.join('\n') : '未发现结构问题'; });
    btn(diag, '修复库结构与关联', p, async () => { const lines = await p.core.diagnose(true); output.textContent = lines.length ? lines.join('\n') : '修复检查完成'; await p.core.rebuildIndex(); p.refreshViews(); });
    btn(diag, '显示本地统计', p, () => {
      output.textContent = JSON.stringify({ brand: 'OpenFlow', version: p.manifest?.version || 'local', objects: p.core.files().length, habits: p.data.habits?.length || 0, focusSessions: p.data.focusSessions?.length || 0, countdowns: p.data.countdowns?.length || 0, network: 'disabled; no remote service' }, null, 2);
    });
  }

  async snooze(record, basis, ms) {
    const date = new Date(Date.now() + ms);
    const value = `${dayKey(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    await this.p.core.patch(record.path, { [basis]: value });
    this.p.data.reminders = this.p.data.reminders || {};
    this.p.data.reminders[record.path] = { ...(this.p.data.reminders[record.path] || {}), basis: basis, snoozeUntil: date.getTime(), advanceDays: 0 };
    await this.p.saveData(); this.p.notify('已推迟并同步计划日期'); this.p.refreshViews(); this.render();
  }
}

class FlowSettingTab extends PluginSettingTab {
  constructor(app, p) { super(app, p); this.p = p; }
  display() { new SettingsUI(this.containerEl, this.p).render(); }
}

class SettingsModal extends Modal {
  constructor(p) { super(p.app); this.p = p; }
  onOpen() { this.titleEl.setText('OpenFlow · 设置中心'); new SettingsUI(this.contentEl, this.p).render(); }
  onClose() { clear(this.contentEl); }
}

exports.FlowSettingTab = FlowSettingTab;
exports.SettingsModal = SettingsModal;
