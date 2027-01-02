'use strict';

/*
 * 河流打点 v0.2 —— 仿 aTimeLogger，但向"日记"低头
 *
 * 设计上承认三件事：
 *   1. aTimeLogger 的按钮是分类，你的河流是日记 —— 所以按钮只负责时间，文字随时能改。
 *   2. 你白天不一定会点，日记是晚上写的 —— 所以面板本身就得是"今天的河流"，能补、能改、能删。
 *   3. 插件不该是孤岛 —— 日记里能内嵌，外部可用 obsidian://time-river 一步触发。
 *
 * 数据格式还是你原来那一行：- @8:54-9:15  刷视频
 */

const {
  Plugin, ItemView, Modal, Notice, Setting, PluginSettingTab, MarkdownRenderChild,
  Platform, moment, normalizePath
} = require('obsidian');

const Timeline = require('./timeline');
const { searchSelect } = require('../ui/search');
const VIEW_TYPE = 'openflow-river-panel';
const PROTOCOL = 'openflow-river';

const DEFAULT_SETTINGS = {
  dailyFolder: '日记',
  dailyFormat: 'YYYY/MM/YYYY-MM-DD',
  recordFolder: '记录/河流',
  sectionWord: '河流',
  minSeconds: 60,
  gapMinutes: 20,
  templatePath: '模板/日记.md',
  uiTab: 'timer',
  timerMode: 'timer', // 计时页顶部模式：'timer' 正计时 | 'pomo' 番茄
  historyDay: null,   // 回顾页停在哪一天（'YYYY-MM-DD'，空就是今天）
  reportMode: 'day',  // 报表页看「日」还是「月」
  historyMonth: null, // 月视图停在哪个月（'YYYY-MM'，空就是本月）
  categories: ['学习', '生活', '出行', '休息'],
  selectedCategory: '',
  capsuleEnabled: true,
  capsulePosition: null,
  running: null, // { name, color, start, date, category, pausedAt?, pauses?: [[from, to], ...] }
  paused: null,  // 兼容旧版快照：旧段已经写入，继续时才开新段
  spoolAcks: [], // 伴生 App 批次的处理回执：[{ file, status: applied|partial|skipped|rejected, reason, at, ops }]

  /* 番茄钟 */
  pomoPresets: [15, 25, 40, 60], // 常用番茄时间（分钟），长按可改
  pomoPick: 25,       // 这次选中的常用时间
  pomoBreak: 5,       // 短休息
  pomoLong: 15,       // 长休息
  pomoEvery: 4,       // 几个番茄之后长休息
  pomoStopRiver: true,// 番茄结束时顺手结束这一段河流
  pomo: null,         // { phase:'focus'|'break', task, start, end, paused, remainMs, totalMs }
  pomoDays: {},       // 'YYYY-MM-DD' -> { n: 个数, ms: 专注毫秒 }
  pomoLog: [],        // 番茄流水 [{ date, task, min, start, end }]，完整保留；展示层单独限制条数
  themeDays: {}       // 主题日：YYYY-MM-DD -> { title, note, color }
};

/* ---------------- 纯函数 ---------------- */

const todayKey = () => moment().format('YYYY-MM-DD');
const fmtHM = (ms) => moment(ms).format('H:mm');
const hmFromMin = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
const isHeading = (line) => /^#{1,6}\s/.test(line);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 一段跑多久算「大概是忘了点」 */
const STALE_MS = 4 * 3600 * 1000;
/** 手机与电脑时钟允许的最大偏差；超过则拒绝该操作，避免未来时间戳污染计时 */
const SPOOL_CLOCK_SKEW_MS = 2 * 60 * 1000;
const SPOOL_ACK_LIMIT = 80;

const ENTRY_RE = /^(\s*)-\s*(~)?@\s*(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})\s+(.*)$/;
const POINT_RE = /^(\s*)-\s*@\s*(\d{1,2}):(\d{2})\s+(\S.*)$/;
const cleanCategory = value => String(value || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40);
function categorySuffix(category) {
  const value = cleanCategory(category);
  // 分类随河流行落盘（隐藏注释），报表/图例和再次编辑时才能还原分类。
  return value ? ` <!-- river-category:${encodeURIComponent(value)} -->` : '';
}
function splitCategory(text) {
  const m = String(text).match(/\s*<!-- river-category:([^\s]*?) -->\s*$/);
  if (!m) return { text, category: '' };
  try { return { text: String(text).slice(0, m.index).trim(), category: cleanCategory(decodeURIComponent(m[1])) }; }
  catch (_) { return { text, category: '' }; }
}
const UNCATEGORIZED = '未分类';
const categoryGroupName = value => cleanCategory(value) || UNCATEGORIZED;
const entryGroupName = entry => categoryGroupName(entry && entry.category);
/* 绑定任务：统一存成 { path, name }，写回日记时用 Obsidian 别名双链 [[任务路径|任务名]] */
function taskBasename(path) { return String(path || '').split('/').pop() || String(path || ''); }
function cleanTaskPath(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
    .replace(/^\[\[/, '').replace(/\]\]$/, '').split('|')[0].split('#')[0]
    .replace(/\.md$/i, '').trim();
}
function cleanTaskName(value) {
  return String(value || '').replace(/[\r\n|\[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
function normalizeTask(task) {
  if (!task) return null;
  if (typeof task === 'string') {
    const raw = task.trim();
    if (!raw) return null;
    const m = raw.match(/^\[\[([^\[\]|#]+)(?:\|([^\[\]]+))?\]\]$/);
    if (m) {
      const path = cleanTaskPath(m[1]);
      if (!path) return null;
      return { path, name: cleanTaskName(m[2] || taskBasename(path)) || taskBasename(path) };
    }
    const path = cleanTaskPath(raw);
    return path ? { path, name: taskBasename(path) } : null;
  }
  if (typeof task !== 'object') return null;
  const path = cleanTaskPath(task.path ?? task.link ?? task.value ?? '');
  if (!path) return null;
  return { path, name: cleanTaskName(task.name ?? task.label ?? '') || taskBasename(path) };
}
function taskLinkText(task) {
  const t = normalizeTask(task);
  return t ? `[[${t.path}|${t.name}]]` : '';
}
/** 行内正文末尾的双链识别为绑定任务，并保留其余正文（正文里的其他双链不动） */
function splitTaskLink(text) {
  const raw = String(text || '');
  const m = raw.match(/^(.*?)(?:\s*)\[\[([^\[\]|#]+)(?:\|([^\[\]]+))?\]\]\s*$/);
  if (!m) return { text: raw.trim(), task: null };
  const path = cleanTaskPath(m[2]);
  if (!path) return { text: raw.trim(), task: null };
  return { text: String(m[1] || '').replace(/\s+$/, '').trim(), task: { path, name: cleanTaskName(m[3] || '') || taskBasename(path) } };
}
function withTaskLink(text, task) {
  const body = String(text || '').trim();
  const link = taskLinkText(task);
  return link ? (body ? `${body} ${link}` : link) : body;
}
function pointLine(at, text, category, task) {
  return `- @${fmtHM(at)}  ${withTaskLink(String(text || '').replace(/[\r\n]+/g, ' '), task)}${categorySuffix(category)}`;
}
const TASK_STATUS_TEXT = { inbox: '收集箱', todo: '待办', doing: '进行中', done: '已完成', abandon: '已取消' };

/** 分类选择弹窗：可直接输入新分类，也可点已有分类 */
class RiverCategoryPickerModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts || {};
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    const { contentEl } = this;
    contentEl.addClass('river-entry-modal', 'river-bind-modal');
    contentEl.createEl('h3', { text: '选择分类' });
    const input = contentEl.createEl('input', {
      type: 'text', cls: 'river-modal-input',
      attr: { placeholder: '输入新分类，或点下面的已有分类', 'aria-label': '输入新分类' }
    });
    input.value = cleanCategory(this.opts.value);
    const list = contentEl.createDiv({ cls: 'river-pick-list' });
    const cats = () => [...new Set([...(this.plugin.settings.categories || []), cleanCategory(this.opts.value)].map(cleanCategory).filter(Boolean))];
    const choose = (value) => {
      if (typeof this.opts.onPick === 'function') this.opts.onPick(cleanCategory(value));
      this.close();
    };
    let touched = false;
    const renderList = () => {
      const q = touched ? cleanCategory(input.value).toLowerCase() : '';
      const matches = cats().filter((cat) => !q || cat.toLowerCase().includes(q));
      list.textContent = '';
      if (!matches.length) {
        list.createDiv({ cls: 'river-pick-empty', text: q ? '没有已有分类，点「用这个分类」新建' : '还没有分类，输入一个再确定' });
        return;
      }
      for (const cat of matches) {
        const item = list.createEl('button', { type: 'button', cls: 'river-pick-item' + (cat === cleanCategory(this.opts.value) ? ' is-selected' : ''), text: cat });
        item.onclick = () => choose(cat);
      }
    };
    input.oninput = () => { touched = true; renderList(); };
    input.onkeydown = (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229 && !ev.repeat) {
        ev.preventDefault();
        const v = cleanCategory(input.value);
        if (v) choose(v);
      }
    };
    renderList();
    const actions = contentEl.createDiv({ cls: 'river-modal-actions' });
    const clear = actions.createEl('button', { type: 'button', text: '不分类' });
    clear.onclick = () => choose('');
    const cancel = actions.createEl('button', { type: 'button', text: '算了' });
    cancel.onclick = () => this.close();
    const ok = actions.createEl('button', { type: 'button', cls: 'mod-cta', text: '用这个分类' });
    ok.onclick = () => {
      const v = cleanCategory(input.value);
      if (!v) { new Notice('写一下分类名，或点「不分类」'); input.focus(); return; }
      choose(v);
    };
    input.focus();
  }

  onClose() { this.contentEl.empty(); }
}

/** 任务选择弹窗：搜索任务库里的 Task，点一下选中；已绑定时可取消 */
class RiverTaskPickerModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts || {};
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    const { contentEl } = this;
    contentEl.addClass('river-entry-modal', 'river-bind-modal');
    contentEl.createEl('h3', { text: '选择任务' });
    const current = normalizeTask(this.opts.value);
    const records = (this.plugin.p?.core?.files?.('Task') || []).slice().sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN'));
    const options = records.map((r) => {
      const path = cleanTaskPath(r.path);
      const status = r.canonicalStatus || r.fm?.status || r.rawFm?.status || '';
      return { value: path, label: r.name || taskBasename(path), hint: TASK_STATUS_TEXT[status] || '' };
    });
    if (current && !options.some((o) => o.value === current.path)) {
      options.unshift({ value: current.path, label: current.name, hint: '当前绑定' });
    }
    const picker = searchSelect(contentEl, {
      options,
      value: current ? current.path : '',
      placeholder: '搜索任务…',
      emptyText: records.length ? '没有匹配的任务' : '任务库里还没有 Task',
      onPick: (o) => {
        if (typeof this.opts.onPick === 'function') this.opts.onPick(normalizeTask({ path: o.value, label: o.label }));
        this.close();
      }
    });
    const actions = contentEl.createDiv({ cls: 'river-modal-actions' });
    if (current) {
      const clear = actions.createEl('button', { type: 'button', cls: 'river-pick-clear', text: '取消绑定' });
      clear.onclick = () => {
        if (typeof this.opts.onPick === 'function') this.opts.onPick(null);
        this.close();
      };
    }
    const cancel = actions.createEl('button', { type: 'button', text: '算了' });
    cancel.onclick = () => this.close();
    picker.focus();
  }

  onClose() { this.contentEl.empty(); }
}

/** 河流记录的两个胶囊按钮：分类、选择任务。每次新记默认不选，只在这次记录里生效 */
function riverBindingControls(container, plugin, opts = {}) {
  let category = cleanCategory(opts.category);
  let task = normalizeTask(opts.task);
  const row = container.createDiv({ cls: 'river-bind-row' });
  // 用 span 而不是 button：Obsidian 宿主对 button 有一堆全局样式，手机端会把胶囊压成小圆点并让文字溢出
  const catBtn = row.createEl('span', { cls: 'river-bind-btn river-bind-category', attr: { role: 'button', tabindex: '0' } });
  const taskBtn = row.createEl('span', { cls: 'river-bind-btn river-bind-task', attr: { role: 'button', tabindex: '0' } });
  const render = () => {
    catBtn.setText(category || '分类');
    catBtn.classList.toggle('has-value', !!category);
    catBtn.setAttribute('aria-label', category ? `分类：${category}` : '选择分类');
    catBtn.setAttribute('title', category ? `分类：${category}（点击更换）` : '选择分类');
    taskBtn.setText(task ? task.name : '选择任务');
    taskBtn.classList.toggle('has-value', !!task);
    taskBtn.setAttribute('aria-label', task ? `任务：${task.name}` : '选择任务');
    taskBtn.setAttribute('title', task ? `任务：${task.path}（点击更换或取消绑定）` : '选择任务');
  };
  const openCategory = () => {
    new RiverCategoryPickerModal(plugin.app || plugin.p?.app, plugin, {
      value: category,
      onPick: (v) => { category = cleanCategory(v); render(); }
    }).open();
  };
  const openTask = () => {
    new RiverTaskPickerModal(plugin.app || plugin.p?.app, plugin, {
      value: task,
      onPick: (v) => { task = normalizeTask(v); render(); }
    }).open();
  };
  const wire = (el, action) => {
    el.onclick = (ev) => { ev.preventDefault(); action(); };
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); action(); }
    });
  };
  wire(catBtn, openCategory);
  wire(taskBtn, openTask);
  render();
  return {
    el: row,
    getCategory: () => category,
    getTask: () => task,
    setCategory: (v) => { category = cleanCategory(v); render(); },
    setTask: (v) => { task = normalizeTask(v); render(); }
  };
}

/* 行尾的时长字段：40m / 40 分钟 / 1h40m / 1 小时 40 分。
   暂停过的那段，起止跨度不等于真正专注的时间，这种行以时长字段为准。 */
const DUR_HM_RE = /(?:^|\s)(\d{1,3}(?:\.\d+)?)\s*(?:小时|时|hrs?|h)(?:\s*(\d{1,3}(?:\.\d+)?)\s*(?:分钟|分|mins?|m))?\s*$/i;
const DUR_M_RE = /(?:^|\s)(\d{1,3}(?:\.\d+)?)\s*(?:分钟|分|mins?|m)\s*$/i;

/** 把行尾时长切下来；切不出来就原样返回 */
function splitDurSuffix(text) {
  const str = String(text || '');
  let m = str.match(DUR_HM_RE);
  if (m) {
    const min = Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0);
    const rest = str.replace(DUR_HM_RE, '').trim();
    if (min > 0 && min <= 1440 && rest) return { text: rest, durMin: min };
  }
  m = str.match(DUR_M_RE);
  if (m) {
    const min = Number(m[1]);
    const rest = str.replace(DUR_M_RE, '').trim();
    if (min > 0 && min <= 1440 && rest) return { text: rest, durMin: min };
  }
  return { text: str.trim(), durMin: null };
}

/** 这一段实际多长（分钟）：写了时长字段就用它，没有就用起止跨度 */
function entryMin(e) {
  if (!e || e.kind === 'point') return 0;
  if (e.durMin != null) return e.durMin;
  return Math.max(0, (e.endMin || 0) - (e.startMin || 0));
}

/** 分钟数写回行尾的样子：40m / 1h40m */
function fmtDurSuffix(min) {
  const n = Math.round(Number(min) || 0);
  if (n <= 0) return '';
  if (n < 60) return `${n}m`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
}

/** 一行日记的原文：新写的行一律带上行尾时长，和手写/导入的老行一个样 */
function entryLine(startMs, endMs, text, durMin, category, approximate = false, task = null) {
  const span = (Number(endMs) - Number(startMs)) / 60000;
  const min = durMin != null ? Number(durMin) : span;
  const tail = min > 0 ? fmtDurSuffix(Math.max(1, Math.round(min))) : '';
  return `- ${approximate ? '~' : ''}@${fmtHM(startMs)}-${fmtHM(endMs)}  ${withTaskLink(String(text || '').replace(/[\r\n]+/g, ' '), task)}${tail ? ` ${tail}` : ''}${categorySuffix(category)}`;
}

/** 全角数字/冒号/＠/破折号 → 半角，只为匹配，显示仍用原始行 */
function normalizeWidths(str) {
  return String(str || '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/：/g, ':')
    .replace(/＠/g, '@')
    .replace(/[–—]/g, '-');
}

function pad2(n) { return String(n).padStart(2, '0'); }

/** 跨天记到别的日记时，在提示里点明是哪天 */
function otherDayHint(startMs) {
  const d = moment(startMs).format('YYYY-MM-DD');
  return d === todayKey() ? '' : `（记到 ${moment(startMs).format('M月D日')}）`;
}

function fmtDuration(ms) {
  const min = Math.floor(Math.max(0, ms) / 60000);
  if (min < 1) return '不到 1 分钟';
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}

/** 有效时长：按结算时间裁剪暂停区间，不把停表时段算进去。 */
function activeRunMs(run, end) {
  if (!run?.start) return 0;
  const overlap = (from, to) => Math.max(0, Math.min(end, to) - Math.max(run.start, from));
  const paused = (run.pauses || []).reduce((sum, [from, to]) => sum + overlap(from, to), 0);
  return Math.max(0, end - run.start - paused - (run.pausedAt ? overlap(run.pausedAt, end) : 0));
}

function finishSegment(run, now, minMs) {
  const durationMs = activeRunMs(run, now);
  if (durationMs <= 0 || durationMs < minMs) return { written: null, tooShort: true };
  return { written: { start: run.start, end: now, text: run.name, category: run.category || '', task: normalizeTask(run.task), durationMs }, tooShort: false };
}

/** 在「河流」小节末尾插一行；小节不存在就补在文件最后 */
function insertIntoSection(content, word, line) {
  const lines = content.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (isHeading(lines[i]) && lines[i].includes(word)) { start = i; break; }
  }
  if (start === -1) {
    const body = content.replace(/\s+$/, '');
    return `${body}\n\n#### 🌊 ${word}\n${line}\n`;
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (isHeading(lines[i])) { end = i; break; }
  }
  let pos = end;
  while (pos > start + 1 && lines[pos - 1].trim() === '') pos--;
  lines.splice(pos, 0, line);
  if (pos + 1 < lines.length && isHeading(lines[pos + 1])) lines.splice(pos + 1, 0, '');
  return lines.join('\n');
}

/**
 * 解析河流小节。
 * 返回带 raw（原始整行）的条目，方便之后按原文精确改/删。
 * kind: 'time' = 有 @时间 的行（可编辑），'plain' = 其他列表行（只读）
 */
function parseSection(content, word) {
  const lines = content.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (isHeading(lines[i]) && lines[i].includes(word)) { start = i; break; }
  }
  if (start === -1) return [];
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (isHeading(lines[i])) break;
    const raw = lines[i];
    const norm = normalizeWidths(raw);
    const planned = /^\s*-\s+(?!~?@)\d{1,2}:\d{2}/.test(norm);
    const parsed = planned ? norm.replace(/^(\s*-\s+)/, '$1@') : norm;
    const m = parsed.match(ENTRY_RE);
    if (m) {
      const sm = Number(m[3]) * 60 + Number(m[4]);
      let em = Number(m[5]) * 60 + Number(m[6]);
      if (em < sm) em += 1440;
      if (Number(m[3]) > 23 || Number(m[4]) > 59 || Number(m[5]) > 23 || Number(m[6]) > 59) continue;
      const meta = splitCategory(m[7]);
      const dur = splitDurSuffix(meta.text);
      const { text, task } = splitTaskLink(dur.text);
      out.push({ kind: planned ? 'plan' : 'time', startMin: sm, endMin: em, text, durMin: dur.durMin, ...(meta.category ? { category: meta.category } : {}), ...(task ? { task } : {}), raw });
    } else if (parsed.match(POINT_RE)) {
      const p = parsed.match(POINT_RE);
      if (Number(p[2]) > 23 || Number(p[3]) > 59) continue;
      const meta = splitCategory(p[4]);
      const { text, task } = splitTaskLink(meta.text);
      out.push({ kind: planned ? 'plan-point' : 'point', startMin: Number(p[2]) * 60 + Number(p[3]), endMin: null, text, ...(task ? { task } : {}), category: meta.category, raw });
    } else if (/^\s*-\s+\S/.test(raw)) {
      out.push({ kind: 'plain', startMin: null, endMin: null, text: raw.replace(/^\s*-\s+/, ''), raw });
    }
  }
  return out;
}

/** 一天的日记内容 → 河流条目 + 末尾时间（纯函数，便于测试与缓存） */
/** 从整月文件内容里取某一天，并解析成当天记录。 */
function parseDayFromContent(day, content, sectionWord) {
  const lines = String(content || '').split('\n');
  const dayHead = `## ${day}`;
  const dayStart = lines.findIndex(line => line.trim() === dayHead);
  const dayText = dayStart >= 0
    ? (() => {
        let end = lines.length;
        for (let i = dayStart + 1; i < lines.length; i++) if (/^##\s+/.test(lines[i])) { end = i; break; }
        return `#### 🌊 河流\n${lines.slice(dayStart + 1, end).filter(x => !/^####\s+/.test(x)).join('\n')}`;
      })()
    : String(content || '');
  return parseDayContent(day, dayText, sectionWord);
}

/** 整月文件只切一次行，再按日期分给每天；按天单独切整月文本会重复扫描 30 多遍。 */
function parseMonthDaysFromContent(content, days, sectionWord) {
  const text = String(content || '');
  const lines = text.split('\n');
  const wanted = new Set((days || []).map(c => c.day));
  const sections = new Map();
  let current = null;
  let buf = [];
  let sawDayHeading = false;
  const close = () => {
    if (!current) return;
    if (!sections.has(current)) sections.set(current, buf);
    current = null;
    buf = [];
  };
  for (const line of lines) {
    const trimmed = line.trim();
    const m = /^## (\d{4}-\d{2}-\d{2})$/.exec(trimmed);
    if (m) {
      close();
      sawDayHeading = true;
      if (wanted.has(m[1])) { current = m[1]; buf = []; }
      continue;
    }
    if (/^##\s+/.test(line)) { close(); continue; }
    if (current) buf.push(line);
  }
  close();

  const out = new Map();
  for (const cell of (days || [])) {
    let data;
    if (sections.has(cell.day)) {
      const dayText = `#### 🌊 河流\n${sections.get(cell.day).filter(x => !/^####\s+/.test(x)).join('\n')}`;
      data = parseDayContent(cell.day, dayText, sectionWord);
    } else if (!sawDayHeading) {
      data = parseDayContent(cell.day, text, sectionWord);
    } else {
      data = { entries: [], lastEnd: null };
    }
    out.set(cell.day, data);
  }
  return out;
}

function parseDayContent(day, content, sectionWord) {
  const entries = parseSection(content, sectionWord);
  const timed = entries.filter((e) => e.kind === 'time');
  let lastEnd = null;
  if (timed.length) {
    const maxEnd = timed.reduce((a, b) => Math.max(a, b.endMin), 0);
    lastEnd = moment(day, 'YYYY-MM-DD').startOf('day').valueOf() + maxEnd * 60000;
    if (lastEnd > Date.now()) lastEnd = null;
  }
  return { entries, lastEnd };
}

/** 月历网格：7 列、周一起；用 Date 算，测试桩也能跑 */
function monthGrid(monthKey) {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return { weeks: [], days: [] };
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return { weeks: [], days: [] };
  const count = new Date(y, mo, 0).getDate();
  const firstDow = (new Date(y, mo - 1, 1).getDay() + 6) % 7; // 0 = 周一
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  const days = [];
  for (let d = 1; d <= count; d++) {
    const cell = { day: `${y}-${pad2(mo)}-${pad2(d)}`, num: d };
    cells.push(cell);
    days.push(cell);
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { weeks, days };
}

/** 一天里每个活动占多久；超过 maxParts 种就并成「其他」 */
function dayTotals(entries, maxParts) {
  const limit = Math.max(1, Number(maxParts) || 6);
  const map = new Map();
  for (const e of entries || []) {
    if (!e || e.kind !== 'time') continue;
    const name = entryGroupName(e);
    const cur = map.get(name) || { name, color: colorForEntry(name), min: 0 };
    cur.min += entryMin(e);
    map.set(name, cur);
  }
  const arr = [...map.values()].filter((x) => x.min > 0).sort((a, b) => b.min - a.min);
  if (arr.length <= limit) return arr;
  const head = arr.slice(0, limit - 1);
  const rest = arr.slice(limit - 1);
  head.push({
    name: '其他',
    color: '#94a3b8',
    min: rest.reduce((a, x) => a + x.min, 0)
  });
  return head;
}

/** 面板「要不要重建」的指纹：数据没变就别重建 DOM */
function statusKey(status, extra) {
  const e = (status && status.entries) || [];
  const x = extra || {};
  return [
    'tab:' + (x.tab || ''),
    'mode:' + (x.mode || ''),
    'day:' + (x.day || ''),
    'stamp:' + (x.stamp || ''),
    'run:' + (status && status.run ? `${status.run.name}:${status.run.category || ''}:${normalizeTask(status.run.task)?.path || ''}@${Math.floor(status.run.start / 60000)}:${status.run.pausedAt || 0}:${status.run.pauses?.length || 0}` : '-'),
    'paused:' + (status && status.paused ? status.paused.name : '-'),
    'gap:' + (status && status.gap ? Math.floor(status.gap.minutes) : '-'),
    'pomo:' + (x.pomo || '-'),
    'err:' + (x.err ? '1' : '0'),
    'undo:' + (x.undo || 0),
    'entries:' + e.map((x2) => `${x2.kind}:${x2.startMin}-${x2.endMin}:${x2.durMin == null ? '' : x2.durMin}:${x2.text}:${x2.category || ''}:${normalizeTask(x2.task)?.path || ''}`).join('|')
  ].join('§');
}

function timeStrToMs(value, dayKey) {
  const raw = normalizeWidths(String(value || '').trim());
  const m = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const base = moment(dayKey, 'YYYY-MM-DD').startOf('day').valueOf();
  return base + (Number(m[1]) * 60 + Number(m[2])) * 60000;
}

function msToTimeStr(ms) {
  const m = moment(ms);
  return `${pad2(m.hour())}:${pad2(m.minute())}`;
}

/* ---------------- 插件 ---------------- */

class RiverLogPlugin {
  constructor(plugin) {
    this.p = plugin;
    this.app = plugin.app;
    this.manifest = { id: 'openflow-river', name: 'OpenFlow 河流', version: (plugin.manifest && plugin.manifest.version) || '1.0.2', minAppVersion: '1.4.0', author: 'xianxian-sensen', description: '河流打点', isDesktopOnly: false };
  }

  /* ---- 桥接 Obsidian Plugin API 到 OpenFlow 主插件 ---- */
  async loadData() { return (this.p.data && this.p.data.river) || {}; }
  async saveData(data) { this.p.data.river = data; return this.p.saveData(); }
  registerView(type, factory) { return this.p.registerView(type, factory); }
  addCommand(cmd) { return this.p.addCommand(Object.assign({}, cmd, { id: 'river-' + cmd.id, name: '河流：' + cmd.name })); }
  addRibbonIcon(icon, title, cb) { return this.p.addRibbonIcon('waves', 'OpenFlow 河流', cb); }
  registerInterval(id) { return this.p.registerInterval(id); }
  registerEvent(ref) { return this.p.registerEvent(ref); }
  register(fn) { return this.p.register(fn); }
  registerMarkdownCodeBlockProcessor(lang, fn) { return this.p.registerMarkdownCodeBlockProcessor('flow-river', fn); }
  registerObsidianProtocolHandler(action, fn) { return this.p.registerObsidianProtocolHandler(PROTOCOL, fn); }
  addSettingTab() { /* 河流设置并入 OpenFlow 设置面板，见 settings.js */ }

  async onload() {
    await this.loadSettings();
    this.undoStack = [];
    this.lastWriteError = null;
    this.backdateOn = false;   // 「从更早开始」开关，只在内存里
    this.backdateAt = null;    // 用户选的开始时间点

    /* 性能相关的内部状态 */
    this._bootStart = Date.now();
    this._bootMs = 0;
    this._dayCache = new Map();
    this._refreshTimer = null;
    this._saveTimer = null;
    this._saveDirty = false;
    this._monthCache = new Map();
    this._pomoTimer = null;
    this._uiTimer = null;
    this._openViews = 0;

    this.registerView(VIEW_TYPE, (leaf) => new RiverPanelView(leaf, this));
    this.registerView(Timeline.TYPE, leaf => new Timeline.TimelineView(leaf, this));
    this.addCommand({ id: 'timeline', name: '打开 OpenFlow 时间轴', callback: () => Timeline.openTimeline(this) });
    this.addRibbonIcon('activity', 'Time River', () => this.openPanel());

    this.addCommand({ id: 'open-panel', name: '打开河流面板', callback: () => this.openPanel() });
    this.addCommand({ id: 'quick-switch', name: '开始 / 切换（打字）…', callback: () => new QuickStartModal(this.app, this).open() });
    this.addCommand({ id: 'stop-current', name: '停止当前活动', callback: () => this.stopCurrent() });
    this.addCommand({ id: 'pomodoro', name: '番茄钟', callback: () => this.openPomodoro() });
    this.addCommand({ id: 'history', name: '回顾往日', callback: () => this.openHistory() });
    this.addCommand({ id: 'add-entry', name: '补记一段…', callback: () => this.openAddModal() });
    this.addCommand({ id: 'point-entry', name: '记一个时间点…', callback: () => this.openPointModal() });
    this.addCommand({ id: 'toggle-capsule', name: '显示 / 隐藏计时胶囊', callback: async () => { this.settings.capsuleEnabled = this.settings.capsuleEnabled === false; await this.saveSettings(); } });
    this.updateCapsule();
    this.addCommand({ id: 'undo', name: '撤销上一步', callback: () => this.undo() });
    this.addCommand({ id: 'test-write', name: '测试写入（写一行再删掉）', callback: () => this.testWrite() });

    // 日记里写 ```river 就能出面板
    this.registerMarkdownCodeBlockProcessor('flow-river', (source, el, ctx) => {
      const child = new RiverBlock(el, this, source);
      ctx.addChild(child);
    });

    // 外部一步触发：obsidian://time-river?do=start&name=游戏
    this.registerObsidianProtocolHandler(PROTOCOL, (params) => this.handleUri(params));

    this.addSettingTab(new RiverSettingTab(this.app, this));

    // 定时器都改成按需：没有面板不跑刷新，没有番茄不跑到点检查
    this.app.workspace.onLayoutReady(() => {
      // 让 Obsidian 先把首屏画完，再做恢复和事件订阅
      window.setTimeout(async () => {
        if (this._unloaded) return;
        try {
          await this.recover();
          await this.importSpool();
          if (!this._spoolTimer) this._spoolTimer = window.setInterval(() => this.importSpool().catch((e) => console.error('[time-river] spool import', e)), 5 * 60 * 1000);
          if (this._unloaded) return;
          const isSpoolBatch = (p) => typeof p === 'string'
            && p.startsWith('.obsidian/plugins/openflow/spool/') && /\.json$/i.test(p);
          this.registerEvent(this.app.vault.on('create', (f) => {
            if (!f || !isSpoolBatch(f.path)) return;
            this.importSpool().catch((e) => console.error('[time-river] spool import', e));
          }));
          // App 用 SAF 先写 .part 再 rename 成 .json：某些平台只发 rename 不发 create
          this.registerEvent(this.app.vault.on('rename', (f, oldPath) => {
            if (!f || !(isSpoolBatch(f.path) || isSpoolBatch(oldPath))) return;
            this.importSpool().catch((e) => console.error('[time-river] spool import', e));
          }));
          this.registerEvent(this.app.vault.on('modify', (f) => this.onDailyFileMaybe(f)));
          this.registerEvent(this.app.vault.on('create', (f) => this.onDailyFileMaybe(f)));
          if (this.settings.pomo && !this.settings.pomo.paused) this._startPomoTicker();
        } catch (e) {
          console.error('[time-river] ready failed', e);
        }
        this._layoutReady = true; // 先让 recover 清掉隔夜状态，再开始判到点
        this._bootMs = Date.now() - this._bootStart;
      }, 0);
    });
  }

  onunload() {
    this._unloaded = true;
    // 退出前把还没落盘的设置写掉（合并写盘最多延迟 400ms）
    if (this._saveTimer) { window.clearTimeout(this._saveTimer); this._saveTimer = null; }
    if (this._saveDirty) { this._saveDirty = false; try { this.saveData(this.settings); } catch (e) { /* ignore */ } }
    if (this._capsule) this._capsule.remove();
    if (this._capsuleTimer) window.clearInterval(this._capsuleTimer);
    this._capsule = null; this._capsuleTimer = null;
    this._stopUiTicker(); this._stopPomoTicker();
    if (this._refreshTimer) window.clearTimeout(this._refreshTimer);
    if (this._spoolTimer) window.clearInterval(this._spoolTimer);
    if (this._panelModal) { try { this._panelModal.close(); } catch (e) { /* ignore */ } this._panelModal = null; }
    this.app.workspace.detachLeavesOfType(VIEW_TYPE);
    this.app.workspace.detachLeavesOfType(Timeline.TYPE);
  }

  async loadSettings() {
    const data = (await this.loadData()) || {};
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
    this.settings.categories = [...new Set((Array.isArray(this.settings.categories) ? this.settings.categories : DEFAULT_SETTINGS.categories).map(cleanCategory).filter(Boolean))];
  }

  async saveSettings() {
    // 内存已是最新。400ms 内的连续操作（开→停→再开）合并成一次全量写盘；
    // 卸载、切后台、spool 确认前会走 flushSettings() 立即落盘。
    this._saveDirty = true;
    if (!this._saveTimer) {
      this._saveTimer = window.setTimeout(() => {
        this._saveTimer = null;
        this.flushSettings().catch((e) => console.error('[time-river] save', e));
      }, 400);
    }
    this.updateCapsule();
  }

  async flushSettings() {
    if (this._saveTimer) { window.clearTimeout(this._saveTimer); this._saveTimer = null; }
    if (!this._saveDirty) return;
    this._saveDirty = false;
    await this.saveData(this.settings);
  }

  rememberCategory(value) {
    const category = cleanCategory(value);
    if (category && !(this.settings.categories || []).includes(category)) this.settings.categories = [...(this.settings.categories || []), category];
    return category;
  }

  openPointModal(text, opts) {
    const o = opts || {};
    new EntryModal(this.app, this, {
      point: true, startMs: Date.now(), text: text || '',
      category: o.category || '', task: o.task || null
    }).open();
  }

  updateCapsule() {
    if (this._unloaded || typeof document === 'undefined' || !document.body) return;
    const run = this.settings.running, paused = this.settings.paused, pomo = this.settings.pomo;
    const active = this.settings.capsuleEnabled !== false && (run || paused || pomo);
    if (!active) {
      if (this._capsule) this._capsule.remove();
      this._capsule = null;
      if (this._capsuleTimer) window.clearInterval(this._capsuleTimer);
      this._capsuleTimer = null;
      return;
    }
    if (!this._capsule) {
      const button = document.body.createEl('button', { cls: 'openflow-river-capsule', attr: { 'aria-label': '打开河流计时', title: '拖动调整位置，点击打开河流' } });
      let drag = null;
      button.addEventListener('pointerdown', (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        const rect = button.getBoundingClientRect();
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
        button.setPointerCapture?.(event.pointerId);
        button.classList.add('is-dragging');
        event.preventDefault();
      });
      button.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
        if (!drag.moved) return;
        const maxLeft = Math.max(8, window.innerWidth - button.offsetWidth - 8);
        const maxTop = Math.max(8, window.innerHeight - button.offsetHeight - 8);
        const left = Math.min(maxLeft, Math.max(8, drag.left + dx));
        const top = Math.min(maxTop, Math.max(8, drag.top + dy));
        button.style.left = `${left}px`;
        button.style.right = 'auto';
        button.style.top = `${top}px`;
        button.style.bottom = 'auto';
        event.preventDefault();
      });
      const finishDrag = async (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const moved = drag.moved;
        drag = null;
        button.classList.remove('is-dragging');
        if (moved) {
          button.dataset.wasDragged = '1';
          const rect = button.getBoundingClientRect();
          this.settings.capsulePosition = { left: Math.round(rect.left), top: Math.round(rect.top) };
          await this.saveData(this.settings);
          event.preventDefault();
        }
      };
      button.addEventListener('pointerup', finishDrag);
      button.addEventListener('pointercancel', finishDrag);
      button.addEventListener('click', () => {
        if (button.dataset.wasDragged) { button.dataset.wasDragged = ''; return; }
        this.openPanel();
      });
      this._capsule = button;
    }
    const pos = this.settings.capsulePosition;
    if (pos && Number.isFinite(Number(pos.left)) && Number.isFinite(Number(pos.top))) {
      this._capsule.style.left = `${Math.max(8, Number(pos.left))}px`;
      this._capsule.style.top = `${Math.max(8, Number(pos.top))}px`;
      this._capsule.style.right = 'auto';
      this._capsule.style.bottom = 'auto';
    }
    const tick = () => {
      if (document.visibilityState === 'hidden' || !this._capsule) return;
      const r = this.settings.running, p = this.settings.paused, timer = this.settings.pomo;
      const state = r ? (r.pausedAt ? 'paused' : 'running') : p ? 'paused' : timer ? 'pomo' : 'idle';
      const label = r ? `${r.name} · ${fmtClock(activeRunMs(r, Date.now()))}${r.pausedAt ? ' · 已暂停' : ''}` : p ? `${p.name} · 已暂停` : timer ? `${timer.task || '番茄钟'} · ${pomoClock(pomoRemainMs(timer, Date.now()))}${timer.paused ? ' · 暂停' : ''}` : '';
      this._capsule.dataset.state = state;
      this._capsule.setText(label);
      this._capsule.style.setProperty('--river-capsule-color', r?.color || p?.color || 'var(--interactive-accent)');
    };
    tick();
    if (!this._capsuleTimer) this._capsuleTimer = window.setInterval(tick, 1000);
  }

  /* ----- spool 外部 App 信箱 ----- */
  /** 串行化：文件监听与定时轮询可能同时触发，不能把同一批操作应用两次。 */
  importSpool() {
    const run = () => this.importSpoolOnce();
    this._spoolChain = (this._spoolChain || Promise.resolve()).then(run, run);
    return this._spoolChain;
  }

  async importSpoolOnce() {
    const adapter = this.app?.vault?.adapter;
    if (!adapter || typeof adapter.list !== 'function') return 0;
    const dir = '.obsidian/plugins/openflow/spool';
    try { if (!(await adapter.exists(dir)) && adapter.mkdir) await adapter.mkdir(dir); } catch (_) { return 0; }
    let listed;
    try { listed = await adapter.list(dir); } catch (_) { return 0; }
    const paths = (listed?.files || []).filter((p) => /\.json$/i.test(p));
    const batches = [];
    for (const path of paths) {
      let batch;
      try { batch = JSON.parse(await adapter.read(path)); } catch (e) { console.error('[time-river] invalid spool batch', path, e); continue; }
      if (!batch || batch.v !== 1 || !Array.isArray(batch.ops) || !Array.isArray(batch.records)) continue;
      // 记录合并尚未实现：带 records 的批次原样保留，不能被当作已消费删掉
      if (batch.records.length) continue;
      // 文件名只精确到秒：同一秒写入的多个批次要靠批次里的操作时间定先后
      let firstAt = null;
      for (const op of batch.ops) {
        const at = Number(op?.at);
        if (Number.isFinite(at) && at > 0 && (firstAt == null || at < firstAt)) firstAt = at;
      }
      if (firstAt == null) continue;
      batches.push({ path, batch, firstAt });
    }
    batches.sort((a, b) => a.firstAt - b.firstAt || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    let consumed = 0;
    for (const { path, batch } of batches) {
      const file = String(path).split('/').pop();
      const queue = batch.ops.map((op) => ({ kind: 'op', at: Number(op.at), value: op }))
        .concat(batch.records.map((record) => ({ kind: 'record', at: Number(record.start), value: record })))
        .filter((item) => Number.isFinite(item.at) && item.at > 0).sort((a, b) => a.at - b.at);
      const results = [];
      for (const item of queue) {
        if (item.kind !== 'op') continue; // records are deliberately not accepted until record merge is implemented
        const op = item.value;
        const at = Number(item.at);
        const base = { op: typeof op.op === 'string' ? op.op : '', at, rid: typeof op.rid === 'string' ? op.rid : '' };
        const mark = (status, reason) => results.push({ ...base, status, reason: reason || '' });
        if (!Number.isFinite(at) || at <= 0) { mark('skipped', 'invalid_time'); continue; }
        const now = Date.now();
        // 手机时钟比电脑快太多：拒绝而不是制造一段落在未来的计时
        if (at > now + SPOOL_CLOCK_SKEW_MS) { mark('rejected', 'clock_ahead'); continue; }
        if (op.op === 'start') {
          // 独立开始：只允许在空闲时由外部 App 发起；超过 15 分钟仍未同步的旧请求直接丢弃
          // （与 App 本地待同步 TTL 一致），防止日后意外开始。
          if (now - at > 15 * 60 * 1000) { mark('skipped', 'expired'); continue; }
          const startName = String(op.name || '').trim();
          if (!startName) { mark('rejected', 'invalid_name'); continue; }
          const current = this.settings.running;
          // 删除文件失败导致的重试：同一段 start 已经生效过，视为成功而不是重复创建
          if (current && Number(current.start) === Math.floor(at) && String(current.name || '') === startName) {
            mark('applied', ''); continue;
          }
          if (!(await this.startFromSpool(op, at))) {
            mark('rejected', current || this.settings.paused ? 'busy' : 'invalid_start');
            continue;
          }
          mark('applied', ''); continue;
        }
        const run = this.settings.running;
        if (!run) { mark('skipped', 'no_running'); continue; }
        const expected = op.expectedStart == null ? null : Number(op.expectedStart);
        const expectedPaused = op.expectedPausedAt == null ? 0 : Number(op.expectedPausedAt);
        // 批次已按操作时间排序，且状态变更都是同步完成的：快照对不上说明这段计时已经结束或被别处改过，
        // 这条操作不会再有机会生效。跳过并消费，同时在回执里写明原因。
        if (expected != null && Number(run.start) !== expected) { mark('skipped', 'stale_snapshot'); continue; }
        // 继续类操作带的暂停时刻必须和当前暂停一致；对应的暂停早已结束（重复或过期请求）同样跳过
        if (expectedPaused > 0 && Number(run.pausedAt || 0) !== expectedPaused) { mark('skipped', 'stale_snapshot'); continue; }
        if (op.op === 'pause') {
          if (expectedPaused === 0) {
            // 已经暂停，或暂停时刻落在已结束的暂停区间里：都是迟到的重复暂停
            if (Number(run.pausedAt || 0) !== 0) { mark('skipped', 'duplicate'); continue; }
            if (this.isInsideClosedPause(run, at)) { mark('skipped', 'duplicate'); continue; }
          }
          await this.pauseCurrent({ fromSpool: true, at });
          mark('applied', ''); continue;
        }
        if (op.op === 'resume') {
          if (!(expectedPaused > 0 && Number(run.pausedAt || 0) === expectedPaused)) { mark('skipped', 'stale_snapshot'); continue; }
          await this.resumePaused({ fromSpool: true, at });
          mark('applied', ''); continue;
        }
        if (op.op === 'stop') {
          const tooShort = activeRunMs(run, at) < this.settings.minSeconds * 1000;
          await this.stopCurrent(at, { fromSpool: true });
          mark('applied', tooShort ? 'too_short' : ''); continue;
        }
        mark('rejected', 'unknown_op');
      }
      if (!results.length) continue;
      const applied = results.filter((r) => r.status === 'applied');
      const failed = results.filter((r) => r.status !== 'applied');
      const status = failed.length === 0 ? 'applied'
        : applied.length > 0 ? 'partial'
          : failed.some((r) => r.status === 'rejected') ? 'rejected' : 'skipped';
      const reason = failed.length ? (failed[0].reason || '') : '';
      this.recordSpoolAck(file, status, reason, results);
      // 批次确认删除前先确保状态与回执已落盘，避免“App 认为写入了、插件还没写”的窗口
      await this.flushSettings();
      try { await adapter.remove(path); consumed++; } catch (e) { console.error('[time-river] spool ack failed', e); }
    }
    return consumed;
  }

  /** 把一次批次的处理结果写进 data.river.spoolAcks，供 App 区分生效 / 跳过 / 被拒。 */
  recordSpoolAck(file, status, reason, ops) {
    if (!file) return;
    const entry = { file, status, reason: reason || '', at: Date.now(), ops: Array.isArray(ops) ? ops : [] };
    const list = Array.isArray(this.settings.spoolAcks) ? this.settings.spoolAcks.filter((x) => x && x.file !== file) : [];
    list.push(entry);
    if (list.length > SPOOL_ACK_LIMIT) list.splice(0, list.length - SPOOL_ACK_LIMIT);
    this.settings.spoolAcks = list;
    // 跳过 / 拒绝的批次不会走 saveSettings()，这里主动标记待写盘
    this._saveDirty = true;
  }

  /** 该暂停是否已经结束并记进 pauses（说明对应的继续已经生效过）。 */
  wasPauseClosed(run, pausedAt) {
    const t = Number(pausedAt);
    return !!(run?.pauses || []).some(([from, to]) => Number(from) === t && Number(to) >= t);
  }

  /** 操作时刻是否落在已经结束的暂停区间里（迟到的重复请求）。 */
  isInsideClosedPause(run, at) {
    const t = Number(at);
    return !!(run?.pauses || []).some(([from, to]) => t >= Number(from) && t < Number(to));
  }

  /** spool start：App 在空闲时独立开始一段河流；已有计时或暂停快照时拒绝。 */
  async startFromSpool(op, at) {
    const name = String(op.name || '').trim();
    if (!name) return false;
    if (this.settings.running || this.settings.paused) return false;
    const start = Number.isFinite(at) && at > 0 ? Math.floor(at) : Date.now();
    const category = cleanCategory(op.category || '');
    if (category) this.rememberCategory(category);
    this.settings.running = {
      name,
      category,
      color: colorForEntry(categoryGroupName(category)),
      start,
      date: moment(start).format('YYYY-MM-DD')
    };
    this.settings.paused = null;
    await this.saveSettings();
    this.refreshPanels();
    return true;
  }

  /* ----- 外部入口 ----- */

  async handleUri(params) {
    const doWhat = params.do || params.action || '';
    try {
      if (doWhat === 'start' || doWhat === 'switch') {
        const name = (params.name || '').trim();
        const minutes = Number(params.minutes || 0);
        if (minutes > 0) {
          // 直接记一段已经过去的时间：?do=gap&minutes=20&name=刷视频
          const end = Date.now();
          await this.writeLine(end - minutes * 60000, end, name || '未命名', todayKey());
          new Notice(`已补记 ${name || '一段'} ${minutes} 分钟`);
          this.refreshPanels();
          return;
        }
        if (name) { await this.startWith(name, params.category || ''); return; }
        new QuickStartModal(this.app, this).open();
        return;
      }
      if (doWhat === 'point') {
        const name = String(params.name || params.text || '').trim();
        if (name) await this.savePoint(Date.now(), name, params.category || '');
        else this.openPointModal();
        return;
      }
      if (doWhat === 'stop') { await this.stopCurrent(); return; }
      if (doWhat === 'pomo' || doWhat === 'pomodoro' || doWhat === 'focus') {
        await this.openPomodoro();
        const name = (params.name || '').trim();
        const minutes = Number(params.minutes || params.min || 0);
        if (name || minutes > 0) await this.pomoStart(name, minutes);
        return;
      }
      if (doWhat === 'add' || doWhat === 'gap') {
        await this.openAddModal(params.name || params.text || '');
        return;
      }
      await this.openPanel();
    } catch (e) {
      console.error('[time-river] uri failed', e);
      new Notice('Time River：这个链接没处理成');
    }
  }

  /* ----- 面板 ----- */

  async openPanel() {
    const mobile = Platform.isMobileApp || Platform.isMobile;
    // 手机端不占主视图：用全屏 Modal 打开，关掉就回到原来的笔记
    if (mobile) {
      if (this._panelModal && this._panelModal.isOpen) return this._panelModal.refresh();
      this._panelModal = new RiverPanelModal(this.app, this);
      this._panelModal.open();
      return;
    }
    const found = this.app.workspace.getLeavesOfType(VIEW_TYPE);
    if (found.length) {
      this.app.workspace.revealLeaf(found[0]);
      return;
    }
    let leaf = null;
    if (this.app.workspace.getRightLeaf) leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) leaf = this.app.workspace.getLeaf(true);
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  /* ----- 嵌在 OpenFlow 面板 / 报表页里的河流（可多个） ----- */
  mountEmbedded(el, opts) {
    if (!this._embeds) this._embeds = [];
    this._embeds = this._embeds.filter((x) => x.el !== el);
    this._embeds.push({ el, opts: opts || {}, key: '', group: (opts && opts.group) || '' });
    this._refreshOne(el, true);
    this._startUiTicker();
  }

  unmountEmbedded(el) {
    if (!this._embeds) return;
    if (el) this._embeds = this._embeds.filter((x) => x.el !== el);
    else this._embeds = [];
  }

  unmountGroup(group) {
    if (!this._embeds) return;
    this._embeds = this._embeds.filter((x) => x.group !== group);
  }

  async _refreshOne(el, force) {
    const targets = this._embeds || [];
    const item = targets.find((x) => x.el === el);
    if (!item || !item.el || document.visibilityState === 'hidden' || (!force && !item.el.isConnected) || (!force && item.el.isShown && !item.el.isShown())) return;
    const active = document.activeElement;
    if (active && item.el.contains(active) && isRiverTextEntry(active)) return;
    const opts = item.opts || {};
    const tab = opts.tab || this.settings.uiTab || 'timer';
    const status = await this.buildStatus();
    const pomo = this.settings.pomo;
    const reportMode = tab === 'reports' ? (this.settings.reportMode === 'month' ? 'month' : 'day') : '';
    const reportDay = reportMode === 'month' ? this.historyMonth() : (reportMode === 'day' ? this.historyDay() : '');
    const key = statusKey(status, {
      tab,
      mode: reportMode,
      day: reportDay,
      pomo: pomo ? `${pomo.phase}:${pomo.start}:${pomo.paused ? 1 : 0}` : '-',
      err: this.lastWriteError ? 1 : 0,
      undo: (this.undoStack || []).length
    });
    if (key === item.key && !force) { this._tickOne(item); return; }
    item.key = key;
    await renderRiverUI(item.el, this, {
      tab: opts.tab,
      compact: opts.compact,
      status,
      refresh: () => this._refreshOne(item.el, true)
    });
  }

  async refreshEmbedded(force) {
    for (const item of (this._embeds || []).slice()) await this._refreshOne(item.el, force);
  }

  /** 只推秒数，不整块重建 */
  _tickOne(item) {
    const box = item && item.el;
    if (!box || document.visibilityState === 'hidden' || !box.isConnected || (box.isShown && !box.isShown())) return;
    const now = Date.now();
    const run = this.settings.running;
    const p = this.settings.pomo;
    const elapsed = activeRunMs(run, now);
    const el = box.querySelector('.river-timer');
    if (el && run && !p) el.setText(fmtClock(elapsed));
    const totalEl = box.querySelector('.river-total-live');
    if (totalEl && typeof box._riverBaseMin === 'number') {
      const extra = activeRunMs(run, now) / 60000;
      totalEl.setText(fmtDurMin(box._riverBaseMin + extra));
    }
    if (run) {
      const dur = box.querySelector('.river-log.is-running .river-log-dur');
      if (dur) dur.setText(fmtDurMin(activeRunMs(run, now) / 60000));
    }
    if (p && !p.paused) {
      const t = pomoClock(pomoRemainMs(p, now));
      box.querySelectorAll('.river-pomo-clock, .river-card-clock').forEach((n) => n.setText(t));
    }
  }

  tickEmbedded() {
    this._embeds = (this._embeds || []).filter(item => item.el?.isConnected);
    for (const item of this._embeds) this._tickOne(item);
  }

  /** 合并同一轮里的多次刷新；immediate 时立刻重绘 */
  refreshPanels(immediate) {
    if (immediate) {
      if (this._refreshTimer) { window.clearTimeout(this._refreshTimer); this._refreshTimer = null; }
      this.flushPanels();
      return;
    }
    if (this._refreshTimer) return;
    this._refreshTimer = window.setTimeout(() => {
      this._refreshTimer = null;
      this.flushPanels();
    }, 30);
  }

  flushPanels() {
    if (document.visibilityState === 'hidden' || this._unloaded) return;
    for (const leaf of this.app.workspace.getLeavesOfType(Timeline.TYPE)) {
      if (leaf.view?.render && document.visibilityState !== 'hidden' && (!leaf.containerEl?.isShown || leaf.containerEl.isShown())) Promise.resolve(leaf.view.render(false)).catch(e => console.error('[OpenFlow timeline]', e));
    }
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.containerEl?.isShown && !leaf.containerEl.isShown()) continue;
      if (leaf.view && typeof leaf.view.refresh === 'function') leaf.view.refresh();
    }
    if (this._panelModal && this._panelModal.isOpen) {
      try { this._panelModal.refresh(); } catch (e) { console.error('[time-river] modal refresh', e); }
    }
    if (this._embeds && this._embeds.length) this.refreshEmbedded();
    // 日记里的 ```river 内嵌块由 Obsidian 在文件变化后自己重绘
  }

  /* ----- 按需定时器 ----- */

  _startUiTicker() {
    if (this._uiTimer || typeof window === 'undefined') return;
    this._uiTimer = window.setInterval(() => {
      try { this.refreshPanels(); } catch (e) { console.error('[time-river] ui tick', e); }
    }, 60000);
    this.registerInterval(this._uiTimer);
  }

  _stopUiTicker() {
    if (!this._uiTimer) return;
    window.clearInterval(this._uiTimer);
    this._uiTimer = null;
  }

  _startPomoTicker() {
    if (this._pomoTimer || typeof window === 'undefined') return;
    this._pomoTimer = window.setInterval(() => {
      try { this.pomoTick(); } catch (e) { console.error('[time-river] pomo tick', e); }
    }, 1000);
    this.registerInterval(this._pomoTimer);
  }

  _stopPomoTicker() {
    if (!this._pomoTimer) return;
    window.clearInterval(this._pomoTimer);
    this._pomoTimer = null;
  }

  /** 只管「当天日记」和「回顾页当前那天」的修改 */
  onDailyFileMaybe(file) {
    if (!file || !file.path) return;
    const timelineDays = this.app.workspace.getLeavesOfType(Timeline.TYPE).flatMap(leaf => {
      const day = leaf.view?.day;
      if (!day) return [];
      const prev = new Date(day + 'T12:00:00'); prev.setDate(prev.getDate() - 1);
      return [this.datePath(day), this.datePath(moment(prev).format('YYYY-MM-DD'))];
    });
    const paths = [this.datePath(todayKey()), this.datePath(this.historyDay()), this.riverPath(todayKey()), this.riverPath(this.historyDay()), ...timelineDays.flatMap(day => [this.riverPath(day), this.riverPath(moment(day).subtract(1, 'day').format('YYYY-MM-DD'))])];
    if (paths.indexOf(file.path) === -1) return;
    if (this._dayCache) this._dayCache.clear();
    if (this._monthCache) this._monthCache.clear();
    this.refreshPanels();
  }

  /** 库里已有河流记录文件的日期，升序。 */
  diaryDayKeys() {
    const folder = String(this.settings.recordFolder || '记录/河流').replace(/^\/+|\/+$/g, '');
    const out = new Set();
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (folder && !f.path.startsWith(folder + '/')) continue;
      const base = f.basename;
      const m = base.match(/^(\d{4})-(\d{2})-(\d{2})$/) || base.match(/^(\d{4})(\d{2})(\d{2})$/);
      if (m) out.add(`${m[1]}-${m[2]}-${m[3]}`);
      else {
        const mm = base.match(/^(\d{4})-(\d{2})$/);
        if (mm) { const count = new Date(Number(mm[1]), Number(mm[2]), 0).getDate(); for (let d = 1; d <= count; d++) out.add(`${mm[1]}-${mm[2]}-${String(d).padStart(2,'0')}`); }
      }
    }
    return [...out].sort();
  }

  /** 文件版本戳：mtime + size，用来判断缓存与视图要不要刷新 */
  dayStamp(day) {
    const file = this.app.vault.getAbstractFileByPath(this.riverPath(day));
    if (!file || !file.stat) return `${day}:0:0`;
    return `${day}:${file.stat.mtime || 0}:${file.stat.size || 0}`;
  }

  async openPomodoro() {
    this.settings.uiTab = 'timer';
    this.settings.timerMode = 'pomo';
    await this.saveSettings();
    await this.openPanel();
    this.refreshPanels();
  }

  async openHistory() {
    this.settings.uiTab = 'reports';
    this.settings.historyDay = todayKey();
    this.settings.reportMode = 'day';
    await this.saveSettings();
    await this.openPanel();
    this.refreshPanels();
  }

  /* ----- 打点 ----- */

  async startWith(name, category = '', task = null, opts = {}) {
    category = this.rememberCategory(category);
    task = normalizeTask(task);
    const text = String(name || '').trim();
    if (!text) return;
    const now = Date.now();
    const run = this.settings.running;
    if (run && run.name === text && (run.category || '') === category && (normalizeTask(run.task)?.path || '') === (task?.path || '')) return this.resumePaused(); // 同一件事，继续原段

    // 同一时间只保留一个主计时：从计时页开始/切换正计时时，收掉还在跑的番茄。
    if (!(opts && opts.keepPomo) && this.clearPomoForRiverStart()) new Notice('已结束当前番茄，开始新的计时');

    const prev = run ? JSON.parse(JSON.stringify(run)) : null;
    const minMs = this.settings.minSeconds * 1000;
    const make = (startMs) => ({
      name: text,
      category,
      task,
      color: colorForEntry(categoryGroupName(category)),
      start: startMs,
      date: moment(startMs).format('YYYY-MM-DD')
    });

    let pending = null;
    if (run) {
      const done = finishSegment(run, now, minMs);
      if (done.tooShort) {
        // 打错/点错：这么短不算一段，并进新的；同样提示一次，和「停止」保持一致
        new Notice(`${run.name} 太短，没记`);
        this.settings.running = { ...make(run.pausedAt ? now : run.start), ...(!run.pausedAt && run.pauses ? { pauses: run.pauses } : {}) };
      } else {
        pending = done.written;
        this.settings.running = make(now);
      }
    } else {
      this.settings.running = make(now);
    }
    this.settings.paused = null; // 清除旧版暂停快照

    // 界面先动，再落盘
    await this.saveSettings();
    this.refreshPanels();

    if (pending) {
      const minutes = pending.durationMs / 60000;
      if (!await this.writeLine(pending.start, pending.end, pending.text, undefined, pending.category, false, minutes, pending.task)) return;
      const line = entryLine(pending.start, pending.end, pending.text, minutes, pending.category, false, pending.task);
      const dayKey = moment(pending.start).format('YYYY-MM-DD');
      this.pushUndo(`切到「${text}」`, async () => {
        this.settings.running = prev;
        await this.saveSettings();
        await this.removeLine(line, dayKey);
        this.refreshPanels();
      });
      new Notice(`已记 ${pending.text} · ${fmtDuration(pending.durationMs)}${otherDayHint(pending.start)}`);
      this.refreshPanels();
    }
  }

  /** endMs 传了就截到那个时间点（番茄到点时人还没回来，别把空隙算进去） */
  /** 忘了点开始：从指定的时刻起算，现在开始并接着计时 */
  async startBackdatedAt(name, atMs, category = '', task = null) {
    const text = String(name || '').trim();
    if (!text) return false;
    const cat = this.rememberCategory(category);
    const boundTask = normalizeTask(task);
    if (this.settings.running) return this.startWith(text, cat, boundTask);
    const at = Number(atMs);
    if (!Number.isFinite(at) || at <= 0) return false;

    const now = Date.now();
    if (at > now) { new Notice('开始时间不能在以后'); return false; }

    const { lastEnd } = await this.readToday();
    const dayStart = moment().startOf('day').valueOf();
    // 只夹到当天开头：你选的时间就是实际开始时间，被上一段占着也照用
    const start = Math.max(dayStart, at);
    if (now - start < 60000) return this.startWith(text, cat, boundTask);

    if (this.clearPomoForRiverStart()) new Notice('已结束当前番茄，从更早开始计时');
    this.settings.running = {
      name: text,
      category: cat,
      task: boundTask,
      color: colorForEntry(categoryGroupName(cat)),
      start,
      date: moment(start).format('YYYY-MM-DD')
    };
    this.settings.paused = null;
    await this.saveSettings();
    this.refreshPanels();

    const overlap = lastEnd && start < lastEnd ? Math.round((lastEnd - start) / 60000) : 0;
    new Notice(`开始记「${text}」，从 ${fmtHM(start)} 算起${overlap > 0 ? `（和上一段重叠 ${overlap} 分钟）` : ''}`);
    return true;
  }

  async stopCurrent(endMs, opts) {
    const fromPomo = !!(opts && opts.fromPomo);
    const run = this.settings.running;
    if (!run) {
      if (this.settings.paused) { // 暂停中结束，就是不继续了
        const back = this.settings.paused;
        this.settings.paused = null;
        if (!fromPomo) this.stopLinkedPomo(back.name);
        await this.saveSettings();
        this.refreshPanels();
      }
      return;
    }
    const now = Date.now();
    // 与 pause/resume 一致：采用外部给的停止时刻，不做 Math.min(now) 截断。
    // 否则手机时钟略快时，stop 会被截到 start 之前而误判太短、不写记录。
    const cut = Number(endMs) > 0 ? Math.floor(Number(endMs)) : now;
    const stopAt = cut;
    const prev = JSON.parse(JSON.stringify(run));
    const done = finishSegment(run, stopAt, this.settings.minSeconds * 1000);

    this.settings.running = null;
    if (!fromPomo) this.stopLinkedPomo(run.name); // 计时页结束了，番茄也别再倒计时
    await this.saveSettings();
    this.refreshPanels();

    if (done.tooShort) {
      new Notice(`${run.name} 太短，没记`);
      this.refreshPanels();
      return;
    }

    const { start, end, text, durationMs } = done.written;
    const minutes = durationMs / 60000;
    if (!await this.writeLine(start, end, text, undefined, run.category, false, minutes, run.task)) return;
    const line = entryLine(start, end, text, minutes, run.category, false, run.task);
    const dayKey = moment(start).format('YYYY-MM-DD');
    this.pushUndo('结束这一段', async () => {
      this.settings.running = prev;
      await this.saveSettings();
      await this.removeLine(line, dayKey);
      this.refreshPanels();
    });
    new Notice(`已记 ${text} · ${fmtDuration(durationMs)}${otherDayHint(start)}`);
    this.refreshPanels();
  }

  /** 暂停当前计时；时间戳保留在同一段里，落盘时扣除暂停时长。 */
  async pauseCurrent(opts) {
    const run = this.settings.running;
    if (!run || run.pausedAt) return;
    const fromPomo = !!(opts && opts.fromPomo);
    const at = Number(opts && opts.at);
    // 采用外部给的时刻而不是本机截断：App 会把同一个值当 expectedPausedAt 发回来，截断会让「继续」永远对不上快照
    const now = Number.isFinite(at) && at > 0 ? Math.floor(at) : Date.now();
    this.settings.running = { ...run, pausedAt: now };
    if (!fromPomo) this.pauseLinkedPomo(run.name);
    await this.saveSettings();
    this.refreshPanels();
  }

  /** 继续同一段计时，并累计暂停时长。 */
  async resumePaused(opts) {
    const run = this.settings.running;
    const legacy = !run && this.settings.paused;
    if (!run?.pausedAt && !legacy) return;
    const at = Number(opts && opts.at);
    const now = Number.isFinite(at) && at > 0 ? Math.floor(at) : Date.now();
    if (legacy) {
      // 旧版已写过暂停前的一段，不改写历史也不重复记账。
      this.settings.running = { name: legacy.name, category: legacy.category, color: legacy.color,
        start: now, date: moment(now).format('YYYY-MM-DD') };
      this.settings.paused = null;
    } else {
      const { pausedAt, ...rest } = run;
      this.settings.running = { ...rest, pauses: [...(run.pauses || []), [pausedAt, Math.max(now, pausedAt)]] };
    }
    if (!opts?.fromPomo) this.resumeLinkedPomo(this.settings.running.name);
    await this.saveSettings();
    this.refreshPanels();
  }

  async recover() {
    const paused = this.settings.paused;
    if (paused && paused.date && paused.date !== todayKey()) {
      this.settings.paused = null;
      await this.saveSettings();
      new Notice('跨天了，昨天暂停的那段不继续了');
    }

    // 昨天没收尾的番茄：到点了就替他把计数和那一行收好，别一觉醒来全丢了
    const pomo = this.settings.pomo;
    if (pomo && pomo.start && moment(pomo.start).format('YYYY-MM-DD') !== todayKey()) {
      await this.recoverPomo(pomo);
    }
    const run = this.settings.running;
    if (!run || !run.start || run.pausedAt) return;
    const runDate = run.date || moment(run.start).format('YYYY-MM-DD');
    // 跨日暂停后恢复的仍是同一段，不按原开始日自动截断。
    if (runDate === todayKey() || run.pauses?.length) {
      if (activeRunMs(run, Date.now()) > STALE_MS) {
        new StaleSessionModal(this.app, this, run).open();
      }
      return;
    }

    const endOfDay = moment(runDate, 'YYYY-MM-DD').endOf('day').valueOf();
    const end = Math.min(endOfDay, Date.now());
    const done = finishSegment(run, end, this.settings.minSeconds * 1000);
    if (!done.tooShort) {
      await this.writeLine(run.start, end, run.name, runDate, run.category, false, done.written.durationMs / 60000, run.task);
    }
    this.settings.running = null;
    await this.saveSettings();
    new Notice(`跨天了，${runDate} 的「${run.name}」截到 23:59 记上`);
  }

  /** 隔夜的番茄：到点了就收下，没到点让它继续跑，暂停的直接作废 */
  async recoverPomo(pomo) {
    const startDay = moment(pomo.start).format('YYYY-MM-DD');
    const pretty = moment(pomo.start).format('M月D日');
    if (pomo.phase === 'break') {
      this.settings.pomo = null;
      await this.saveSettings();
      return;
    }
    if (pomo.paused) {
      this.settings.pomo = null;
      await this.saveSettings();
      new Notice(`跨天了，${pretty}暂停的那个番茄不算了`);
      return;
    }
    if (Date.now() < pomo.end) return; // 跨零点还在跑的那种，让它跑完

    const n = this.countPomo(pomo.totalMs, pomo.task, pomo.start, pomo.end, startDay);
    const run = this.settings.running;
    if (this.settings.pomoStopRiver !== false && run && run.name === pomo.task && run.start <= pomo.end) {
      await this.stopCurrent(pomo.end, { fromPomo: true });
    }
    this.settings.pomo = null;
    await this.saveSettings();
    new Notice(`${pretty}的第 ${n} 个番茄收好了，休息就不补了`);
  }

  /** 超时那段按指定时间收尾 */
  async finishStale(run, endMs) {
    const start = run.start;
    const end = Math.max(start + 1000, Math.min(endMs || Date.now(), Date.now()));
    this.settings.running = null;
    await this.saveSettings();
    const done = finishSegment(run, end, this.settings.minSeconds * 1000);
    if (!done.tooShort) {
      await this.writeLine(start, end, run.name, moment(start).format('YYYY-MM-DD'), run.category, false, done.written.durationMs / 60000, run.task);
    }
    new Notice(`已记 ${run.name} ${fmtHM(start)}–${fmtHM(end)}`);
    this.refreshPanels();
  }

  /* ----- 番茄钟 ----- */

  pomoBreakMs() { return Math.max(1, Number(this.settings.pomoBreak) || 5) * 60000; }
  pomoLongMs() { return Math.max(1, Number(this.settings.pomoLong) || 15) * 60000; }

  /** 这次选中了几分钟：选中的常用时间优先，没了就第一个 */
  pomoPickedMin() {
    const presets = normPomoPresets(this.settings.pomoPresets);
    const pick = normPomoMin(this.settings.pomoPick);
    if (pick && presets.indexOf(pick) !== -1) return pick;
    return presets[0] || 25;
  }

  async setPomoPick(min) {
    const n = normPomoMin(min);
    if (!n) return;
    this.settings.pomoPick = n;
    await this.saveSettings();
  }

  /** 加一个常用时长；已经有了就直接选中它 */
  async addPomoPreset(min) {
    const n = normPomoMin(min);
    if (!n) { new Notice('时长得在 1–180 分钟之间'); return false; }
    const presets = normPomoPresets(this.settings.pomoPresets).slice();
    if (presets.indexOf(n) === -1) {
      if (presets.length >= 8) { new Notice('常用时间最多 8 个'); return false; }
      presets.push(n);
      this.settings.pomoPresets = presets;
    }
    this.settings.pomoPick = n;
    await this.saveSettings();
    this.refreshPanels();
    return true;
  }

  /** 改第几个常用时长 */
  async setPomoPreset(index, min) {
    const n = normPomoMin(min);
    if (!n) { new Notice('时长得在 1–180 分钟之间'); return false; }
    const presets = normPomoPresets(this.settings.pomoPresets).slice();
    if (index < 0 || index >= presets.length) return false;
    const old = presets[index];
    presets[index] = n;
    // 改完去重（比如把 40 改成 25）
    const dedup = [];
    for (const v of presets) if (dedup.indexOf(v) === -1) dedup.push(v);
    this.settings.pomoPresets = dedup;
    if (this.settings.pomoPick === old || dedup.indexOf(this.settings.pomoPick) === -1) {
      this.settings.pomoPick = n;
    }
    await this.saveSettings();
    this.refreshPanels();
    return true;
  }

  /** 删掉第几个常用时长，至少留一个 */
  async removePomoPreset(index) {
    const presets = normPomoPresets(this.settings.pomoPresets).slice();
    if (presets.length <= 1) { new Notice('至少留一个常用时间'); return false; }
    if (index < 0 || index >= presets.length) return false;
    presets.splice(index, 1);
    this.settings.pomoPresets = presets;
    if (presets.indexOf(this.settings.pomoPick) === -1) this.settings.pomoPick = presets[0];
    await this.saveSettings();
    this.refreshPanels();
    return true;
  }

  pomoToday() {
    const map = this.settings.pomoDays || {};
    return map[todayKey()] || { n: 0, ms: 0 };
  }

  /* ---- 番茄和同名河流的联动 ---- */

  /** 结束当前番茄（正计时开始/切换时保持只有一个主计时）。返回是否真的收掉了番茄。 */
  clearPomoForRiverStart() {
    if (!this.settings.pomo) return false;
    this.settings.pomo = null;
    if (this._stopPomoTicker) this._stopPomoTicker();
    return true;
  }

  /** 当前番茄任务对应的那段河流；设置里关掉联动就永远返回 null */
  pomoLinkedRun(task) {
    if (this.settings.pomoStopRiver === false) return null;
    const run = this.settings.running;
    return run && run.name === task ? run : null;
  }

  /** 计时页结束了：同名番茄也别再倒计时 */
  stopLinkedPomo(name) {
    const p = this.settings.pomo;
    if (!p || p.task !== name || this.settings.pomoStopRiver === false) return false;
    this.settings.pomo = null;
    return true;
  }

  /** 计时页暂停了：同名番茄也停表 */
  pauseLinkedPomo(name) {
    const p = this.settings.pomo;
    if (!p || p.task !== name || p.paused || p.phase !== 'focus') return false;
    if (this.settings.pomoStopRiver === false) return false;
    p.remainMs = Math.max(0, p.end - Date.now());
    p.paused = true;
    return true;
  }

  /** 计时页继续了：同名番茄也接着走 */
  resumeLinkedPomo(name) {
    const p = this.settings.pomo;
    if (!p || p.task !== name || !p.paused) return false;
    if (this.settings.pomoStopRiver === false) return false;
    const left = Math.max(0, p.remainMs || 0);
    p.paused = false;
    p.end = Date.now() + left;
    p.start = p.end - (p.totalMs || left);
    return true;
  }

  /** 开一个番茄：名字优先用你打的字，其次用正在跑的那段；minutes 不传就用选中的常用时间 */
  async pomoStart(task, minutes, category = '', bindingTask = null) {
    this.primeAudio(); // 趁这次点击把声音通道打开，到点才响得出来
    const typed = String(task || '').trim();
    const runName = this.settings.running ? this.settings.running.name : '';
    const name = typed || runName || '专注';
    const min = normPomoMin(minutes) || this.pomoPickedMin();
    const ms = min * 60000;

    // 先把番茄状态挂好，再切河流：中间那次重绘已经是「进行中」，不会先闪一下空闲页
    const now = Date.now();
    this.settings.pomo = {
      phase: 'focus', task: name, lengthMin: min, start: now, end: now + ms,
      paused: false, remainMs: ms, totalMs: ms
    };
    this._startPomoTicker();

    if (typed && typed !== runName) await this.startWith(typed, category, bindingTask, { keepPomo: true });
    else if (!runName) await this.startWith(name, category, bindingTask, { keepPomo: true });

    await this.saveSettings();
    this.refreshPanels();
  }

  async pomoPause() {
    const p = this.settings.pomo;
    if (!p || p.paused) return;
    // 番茄暂停，河流也停：不然计时页还在偷偷记
    if (p.phase === 'focus' && this.pomoLinkedRun(p.task)) {
      await this.pauseCurrent({ fromPomo: true });
    }
    p.remainMs = Math.max(0, p.end - Date.now());
    p.paused = true;
    this._stopPomoTicker();
    await this.saveSettings();
    this.refreshPanels();
  }

  async pomoResume() {
    const p = this.settings.pomo;
    if (!p || !p.paused) return;
    const left = Math.max(0, p.remainMs || 0);
    p.paused = false;
    p.end = Date.now() + left;
    p.start = p.end - (p.totalMs || left);
    this._startPomoTicker();
    await this.saveSettings();
    // 同名河流继续原段；也兼容旧版已经结算的暂停快照。
    if (p.phase === 'focus' && this.settings.pomoStopRiver !== false &&
        (this.pomoLinkedRun(p.task)?.pausedAt || this.settings.paused?.name === p.task)) {
      await this.resumePaused({ fromPomo: true });
    }
    this.refreshPanels();
  }

  /** 直接放弃，这个番茄不算数；已经做完的那段河流照样记上 */
  async pomoStop() {
    const p = this.settings.pomo;
    if (!p) return;
    this.settings.pomo = null;
    this._stopPomoTicker();
    await this.saveSettings();
    if (p.phase === 'focus' && this.pomoLinkedRun(p.task)) {
      await this.stopCurrent(undefined, { fromPomo: true });
    }
    this.refreshPanels();
  }

  /** 跳过：专注中 → 先收掉这段河流，再进休息；休息中 → 收起 */
  async pomoSkip() {
    const p = this.settings.pomo;
    if (!p) return;
    const now = Date.now();
    if (p.phase === 'focus') {
      const ms = pomoIsLongBreak(this.pomoToday().n + 1, this.settings.pomoEvery)
        ? this.pomoLongMs() : this.pomoBreakMs();
      this.settings.pomo = {
        phase: 'break', task: p.task, start: now, end: now + ms,
        paused: false, remainMs: ms, totalMs: ms
      };
      this._startPomoTicker();
      await this.saveSettings();
      if (this.pomoLinkedRun(p.task)) {
        await this.stopCurrent(undefined, { fromPomo: true });
      }
      this.refreshPanels();
      return;
    }
    this.settings.pomo = null;
    this._stopPomoTicker();
    await this.saveSettings();
    this.refreshPanels();
  }

  /** 每秒钟看一眼：到点了就把这一阶段收掉 */
  pomoTick() {
    if (!this._layoutReady) return;
    const p = this.settings.pomo;
    if (!p || p.paused) return;
    if (Date.now() < p.end) return;
    this.finishPomoPhase();
  }

  async finishPomoPhase() {
    if (this._pomoBusy) return;
    this._pomoBusy = true;
    try {
      const p = this.settings.pomo;
      if (!p || Date.now() < p.end) return;
      const now = Date.now();
      const late = now - p.end;

      if (p.phase === 'focus') {
        const day = moment(p.start).format('YYYY-MM-DD');
        const n = this.countPomo(p.totalMs, p.task, p.start, p.end, day);
        const long = pomoIsLongBreak(n, this.settings.pomoEvery);
        const brkMs = long ? this.pomoLongMs() : this.pomoBreakMs();
        this.chime();
        new Notice(`第 ${n} 个番茄完成，${long ? '长休息' : '休息'} ${Math.round(brkMs / 60000)} 分钟`);

        // 到点时人可能还没回来：那一段按到点时间收，别把空隙写进日记
        const run = this.settings.running;
        if (this.settings.pomoStopRiver !== false && run && run.name === p.task && run.start <= p.end) {
          await this.stopCurrent(p.end, { fromPomo: true });
          if (late > 60000) new Notice(`这段按到点时间收的（${Math.round(p.totalMs / 60000)} 分钟）`);
        }

        if (late > 10 * 60000) {
          // 过了很久才回来，休息就别补了
          this.settings.pomo = null;
          this._stopPomoTicker();
          new Notice('这个番茄早就走完了，休息就不补了');
        } else {
          this.settings.pomo = {
            phase: 'break', task: p.task, start: now, end: now + brkMs,
            paused: false, remainMs: brkMs, totalMs: brkMs
          };
        }
      } else {
        this.chime();
        new Notice('休息结束，回来吧');
        this.settings.pomo = null;
        this._stopPomoTicker();
      }
      await this.saveSettings();
    } catch (e) {
      console.error('[time-river] pomo finish failed', e);
    } finally {
      this._pomoBusy = false;
      this.refreshPanels();
    }
  }

  countPomo(ms, task, startMs, endMs, dateStr) {
    const day = dateStr || todayKey();
    const map = this.settings.pomoDays || (this.settings.pomoDays = {});
    const cur = map[day] || { n: 0, ms: 0 };
    cur.n += 1;
    cur.ms += Math.max(0, Number(ms) || 0);
    map[day] = cur;
    // Retain all daily aggregates; UI pagination must never delete history.

    // 每个番茄留一条记录，好让「专注」页下面有东西可看
    const log = Array.isArray(this.settings.pomoLog) ? this.settings.pomoLog : (this.settings.pomoLog = []);
    log.push({
      date: day,
      task: String(task || '').trim(),
      min: Math.max(1, Math.round((Number(ms) || 0) / 60000)),
      start: Number(startMs) || Date.now(),
      end: Number(endMs) || Date.now()
    });
    // 流水只留最近 2000 条，避免数据文件无限变大；更早的记录按天汇总在 pomoDays 里（上面已累加）。
    if (log.length > 2000) log.splice(0, log.length - 2000);
    return cur.n;
  }

  pomoLogToday() {
    const log = Array.isArray(this.settings.pomoLog) ? this.settings.pomoLog : [];
    const day = todayKey();
    return log.filter((x) => x && x.date === day).slice(-30);
  }

  /** 音频通道要在点击时建；到点再建，手机浏览器会拦着不让响 */
  primeAudio() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!this._audio) this._audio = new Ctx();
      if (this._audio.state === 'suspended' && this._audio.resume) this._audio.resume();
    } catch (e) { /* 没声音也能用 */ }
  }

  /** 一声提示音，外加手机震一下；静音失败就算了 */
  chime() {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([120, 80, 120]);
    } catch (e) { /* 没有震动就算了 */ }
    try {
      this.primeAudio();
      const ac = this._audio;
      if (!ac) return;
      const t0 = ac.currentTime;
      [660, 880].forEach((freq, i) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        const at = t0 + i * 0.22;
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(at);
        osc.stop(at + 0.2);
      });
    } catch (e) { /* 没声音也能用 */ }
  }

  /* ----- 撤销 ----- */

  pushUndo(label, fn) {
    if (!Array.isArray(this.undoStack)) this.undoStack = [];
    this.undoStack.unshift({ label, fn });
    if (this.undoStack.length > 10) this.undoStack.length = 10;
    this.refreshPanels();
  }

  async undo() {
    if (!this.undoStack || !this.undoStack.length) { new Notice('没有可撤销的'); return; }
    const u = this.undoStack.shift();
    try {
      await u.fn();
      new Notice(`撤销：${u.label}`);
    } catch (e) {
      console.error('[time-river] undo failed', e);
      new Notice('撤销没成');
    }
    this.refreshPanels();
  }

  /* ----- 文件读写 ----- */

  /** 新的独立河流记录路径；日记路径只用于打开原日记和兼容读取。 */
  riverPath(dateStr) {
    const m = moment(dateStr, 'YYYY-MM-DD');
    const folder = String(this.settings.recordFolder || '记录/河流').replace(/^\/+|\/+$/g, '');
    return normalizePath(`${folder}/${m.format('YYYY')}/${m.format('YYYY-MM')}.md`);
  }
  datePath(dateStr) {
    const m = moment(dateStr, 'YYYY-MM-DD');
    let fmt = String(this.settings.dailyFormat || 'YYYY/MM/YYYY-MM-DD').trim().replace(/\.md$/i, '');
    const folder = String(this.settings.dailyFolder || '日记').replace(/^\/+|\/+$/g, '');
    return normalizePath(`${folder}/${m.format(fmt)}.md`);
  }

  async ensureFolder(dir) {
    if (!dir) return;
    const parts = dir.split('/');
    let cur = '';
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      if (!this.app.vault.getAbstractFileByPath(cur)) {
        try { await this.app.vault.createFolder(cur); } catch (e) { /* 并发建过就算了 */ }
      }
    }
  }

  templaterPlugin() {
    const plugins = this.app.plugins && this.app.plugins.plugins;
    return plugins ? plugins['templater-obsidian'] : null;
  }

  /** 用哪份模板建新日记：设置里写死的优先，其次读 Templater 的文件夹模板 */
  resolveTemplatePath() {
    const set = String(this.settings.templatePath || '').trim();
    if (set) {
      const p = normalizePath(set);
      const f = this.app.vault.getAbstractFileByPath(p);
      if (f && f.extension === 'md') return p;
    }
    const tp = this.templaterPlugin();
    const list = tp && tp.settings && Array.isArray(tp.settings.folder_templates)
      ? tp.settings.folder_templates : [];
    const folder = String(this.settings.dailyFolder || '').replace(/^\/+|\/+$/g, '');
    for (const it of list) {
      const f = String((it && it.folder) || '').replace(/^\/+|\/+$/g, '');
      if (!f || !it.template) continue;
      if (folder !== f && !folder.startsWith(`${f}/`)) continue;
      const p = normalizePath(String(it.template));
      const t = this.app.vault.getAbstractFileByPath(p);
      if (t && t.extension === 'md') return p;
    }
    return null;
  }

  /** 交给 Templater 按模板建，模板里的 JS（农历、节日）才会真的跑一遍 */
  async createFromTemplate(path) {
    const tplPath = this.resolveTemplatePath();
    if (!tplPath) return null;
    const tp = this.templaterPlugin();
    if (!tp || !tp.templater || typeof tp.templater.create_new_note_from_template !== 'function') return null;
    const tpl = this.app.vault.getAbstractFileByPath(tplPath);
    if (!tpl) return null;
    const dir = path.split('/').slice(0, -1).join('/');
    const base = path.split('/').pop().replace(/\.md$/i, '');
    try {
      const file = await tp.templater.create_new_note_from_template(tpl, dir, base, false);
      if (file && file.path) return file;
    } catch (e) {
      console.error('[time-river] templater create failed', e);
    }
    return null;
  }

  async ensureDailyFile(dateStr) {
    const path = this.riverPath(dateStr);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing && existing.extension === 'md') return { file: existing, fresh: false };
    await this.ensureFolder(path.split('/').slice(0, -1).join('/'));
    const f = await this.app.vault.create(path, `# ${dateStr} 河流🌊\n`);
    return { file: f, fresh: true };
  }

  riverFileForDay(day) {
    return this.app.vault.getAbstractFileByPath(this.riverPath(day));
  }

  async processFile(file, fn) {
    if (this.app.vault.process) return this.app.vault.process(file, fn);
    const content = await this.app.vault.read(file);
    const out = fn(content);
    if (out !== content) await this.app.vault.modify(file, out);
    return out;
  }

  async appendToSection(file, line, fresh, dateStr) {
    if (fresh) await sleep(900);
    const apply = (content) => {
      const dayHead = `## ${dateStr}`;
      const lines = content.split('\n');
      let start = lines.findIndex(x => x.trim() === dayHead);
      if (start < 0) return `${content.replace(/\s+$/, '')}\n\n${dayHead}\n#### 🌊\n${line}\n`;
      let end = lines.length;
      for (let i = start + 1; i < lines.length; i++) if (/^##\s+/.test(lines[i])) { end = i; break; }
      let sec = lines.slice(start, end);
      let pos = sec.findIndex(x => /^####\s+/.test(x));
      if (pos < 0) sec.push(`#### 🌊`, line); else sec.splice(sec.length, 0, line);
      lines.splice(start, end - start, ...sec);
      return lines.join('\n');
    };
    await this.processFile(file, apply);
    const check = await this.app.vault.read(file);
    if (!check.includes(line)) {
      await sleep(700);
      await this.processFile(file, apply);
    }
  }

  async writeLine(startMs, endMs, text, dateStr, category, approximate = false, durMin, task = null) {
    if (endMs <= startMs) return;
    // 行属于「它开始的那一天」：23:50 开始、00:30 结束，要写进昨天
    const date = dateStr || moment(startMs).format('YYYY-MM-DD');
    const line = entryLine(startMs, endMs, text, durMin, category, approximate, task);
    try {
      const { file, fresh } = await this.ensureDailyFile(date);
      await this.appendToSection(file, line, fresh, date);
      const back = await this.app.vault.read(file);
      if (!back.includes(line)) throw new Error('写进去了但读回来没这行');
      this.lastWriteError = null;
      this._dayCache?.clear(); this._monthCache?.clear();
      return true;
    } catch (e) {
      console.error('[time-river] write failed', e);
      this.lastWriteError = e && e.message ? e.message : String(e);
      new Notice(`写河流失败：${this.lastWriteError}`);
      this.refreshPanels();
      return false;
    }
  }

  /** 按原始整行替换，找不到就放弃（不瞎改） */
  async replaceLineIn(file, oldRaw, newRaw) {
    if (!file) return false;
    let ok = false;
    await this.processFile(file, (content) => {
      const lines = content.split('\n');
      const idx = lines.indexOf(oldRaw);
      if (idx === -1) return content;
      lines[idx] = newRaw;
      ok = true;
      return lines.join('\n');
    });
    return ok;
  }

  async replaceLine(oldRaw, newRaw) {
    const file = this.riverFileForDay(todayKey());
    return this.replaceLineIn(file, oldRaw, newRaw);
  }

  async removeLine(raw, dateStr) {
    const file = this.riverFileForDay(dateStr || todayKey());
    if (!file) return false;
    let ok = false;
    await this.processFile(file, (content) => {
      const lines = content.split('\n');
      const idx = lines.indexOf(raw);
      if (idx === -1) return content;
      lines.splice(idx, 1);
      // 只在删出来的位置收掉多余空行，别动文件其他地方
      if (lines[idx] !== undefined && lines[idx].trim() === ''
        && lines[idx - 1] !== undefined && lines[idx - 1].trim() === '') {
        lines.splice(idx, 1);
      }
      ok = true;
      return lines.join('\n');
    });
    return ok;
  }

  async editEntry(oldRaw, newText) {
    const m = oldRaw.match(ENTRY_RE);
    if (!m) return false;
    // 行尾要是有时长字段，改文字时留着它
    const meta = splitCategory(m[7]);
    const dur = splitDurSuffix(meta.text);
    const oldTask = splitTaskLink(dur.text).task;
    const tail = dur.durMin ? `  ${fmtDurSuffix(dur.durMin)}` : '';
    const newRaw = `${m[1]}- ${m[2] ? '~' : ''}@${m[3]}:${m[4]}-${m[5]}:${m[6]}  ${withTaskLink(newText.trim(), oldTask)}${tail}${categorySuffix(meta.category)}`;
    if (newRaw === oldRaw) return true;
    const ok = await this.replaceLine(oldRaw, newRaw);
    if (ok) {
      this.pushUndo('改一条河流', async () => {
        await this.replaceLine(newRaw, oldRaw);
        this.refreshPanels();
      });
    }
    this.refreshPanels();
    return ok;
  }

  async updateEntry(oldRaw, startMs, endMs, text, category, task) {
    const t = (text || '').trim();
    if (!t) return false;
    if (endMs <= startMs) { new Notice('结束时间得在开始之后'); return false; }
    // 原来那行的时长是「真实专注时间」（和跨度不一样）才留着；只是复述跨度就跟着新时间重算
    const old = oldRaw.match(ENTRY_RE);
    let keepMin = null;
    if (old) {
      const dm = splitDurSuffix(splitCategory(old[7]).text).durMin;
      const sm0 = Number(old[3]) * 60 + Number(old[4]);
      let em0 = Number(old[5]) * 60 + Number(old[6]);
      if (em0 < sm0) em0 += 1440;
      if (dm != null && Math.abs(dm - (em0 - sm0)) >= 0.5) keepMin = dm;
    }
    category = this.rememberCategory(category === undefined && old ? splitCategory(old[7]).category : category);
    const oldTask = old ? splitTaskLink(splitDurSuffix(splitCategory(old[7]).text).text).task : null;
    const nextTask = task === undefined ? oldTask : normalizeTask(task);
    const newRaw = entryLine(startMs, endMs, t, keepMin, category, !!old?.[2], nextTask);
    if (newRaw === oldRaw) return true;
    const ok = await this.replaceLine(oldRaw, newRaw);
    if (ok) {
      this.pushUndo('改一段', async () => {
        await this.replaceLine(newRaw, oldRaw);
        this.refreshPanels();
      });
    } else {
      new Notice('没找到那一行，日记可能被改过了');
    }
    this.refreshPanels();
    return ok;
  }

  /** 写一行再删掉，验证"插件 → 日记"这条路通不通 */
  async testWrite() {
    this.lastWriteError = null;
    const now = Date.now();
    const line = entryLine(now, now + 60000, '写入测试');
    try {
      const { file, fresh } = await this.ensureDailyFile(todayKey());
      await this.appendToSection(file, line, fresh, todayKey());
      const content = await this.app.vault.read(file);
      if (!content.includes(line)) throw new Error('写进去了但读回来没有这行');
      await this.removeLine(line);
      new Notice('写入链路正常，测试行已删掉');
    } catch (e) {
      this.lastWriteError = e && e.message ? e.message : String(e);
      console.error('[time-river] testWrite failed', e);
      this.refreshPanels();
      new Notice(`写入失败：${this.lastWriteError}`);
    }
  }

  async deleteEntry(raw) {
    const ok = await this.removeLine(raw);
    if (ok) {
      this.pushUndo('删一条河流', async () => {
        const { file } = await this.ensureDailyFile(todayKey());
        await this.appendToSection(file, raw, false);
        this.refreshPanels();
      });
    }
    this.refreshPanels();
    return ok;
  }

  async addPlan(day, start, end, text, category) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || moment(day,'YYYY-MM-DD').format('YYYY-MM-DD') !== day) throw Error('计划日期无效');
    const valid = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    if (!valid(start) || !valid(end) || start === end) throw Error('请填写不同的有效起止时刻；结束早于开始表示跨午夜');
    const value = String(text || '').replace(/[\r\n]+/g,' ').trim();
    if (!value) throw Error('请填写计划内容');
    const line = `- ${start}-${end}  ${value}${categorySuffix(category)}`;
    const {file,fresh} = await this.ensureDailyFile(day);
    await this.appendToSection(file,line,fresh,day);
    if (!(await this.app.vault.read(file)).includes(line)) throw Error('计划未成功写入');
    this._dayCache?.clear(); this._monthCache?.clear();
    this.pushUndo('添加计划',async()=>{await this.removeLine(line,day);this._dayCache?.clear();this.refreshPanels();});
    this.refreshPanels();
  }

  async savePoint(at, text, category, oldRaw, task) {
    const t = String(text || '').replace(/[\r\n]+/g, ' ').trim();
    if (!t || !Number.isFinite(at)) return false;
    category = this.rememberCategory(category);
    let oldTask = null;
    if (oldRaw) {
      const pm = String(oldRaw).match(POINT_RE);
      if (pm) oldTask = splitTaskLink(splitCategory(pm[4]).text).task;
    }
    const nextTask = task === undefined ? oldTask : normalizeTask(task);
    const line = pointLine(at, t, category, nextTask), day = moment(at).format('YYYY-MM-DD');
    try {
      if (oldRaw) {
        if (!await this.replaceLine(oldRaw, line)) throw Error('没找到原记录，日记可能被改过了');
      } else {
        const { file, fresh } = await this.ensureDailyFile(day);
        await this.appendToSection(file, line, fresh, day);
        if (!(await this.app.vault.read(file)).includes(line)) throw Error('写入后未找到记录');
      }
      this.pushUndo(oldRaw ? '修改时间点' : '记录时间点', async () => {
        if (oldRaw) await this.replaceLine(line, oldRaw); else await this.removeLine(line, day);
        this._dayCache?.clear(); this._monthCache?.clear(); this.refreshPanels();
      });
      this._dayCache?.clear(); this._monthCache?.clear();
      this.lastWriteError = null;
      await this.saveSettings(); this.refreshPanels();
      return true;
    } catch (e) { this.lastWriteError = e.message || String(e); new Notice(`记录失败：${this.lastWriteError}`); return false; }
  }

  /* ----- 补记 ----- */

  async openAddModal(prefill) {
    const { lastEnd } = await this.readToday();
    const now = Date.now();
    const start = lastEnd && lastEnd < now ? lastEnd : now - 30 * 60000;
    new EntryModal(this.app, this, { startMs: start, endMs: now, text: prefill || '' }).open();
  }

  async addEntry(startMs, endMs, text, category, approximate = false, task = null) {
    const t = (text || '').trim();
    if (!t) return false;
    if (endMs <= startMs) { new Notice('结束时间得在开始之后'); return false; }
    category = this.rememberCategory(category);
    task = normalizeTask(task);
    if (!await this.writeLine(startMs, endMs, t, todayKey(), category, approximate, undefined, task)) return false;
    await this.saveSettings();
    const line = entryLine(startMs, endMs, t, undefined, category, approximate, task);
    this.pushUndo('补记一段', async () => {
      await this.removeLine(line);
      this.refreshPanels();
    });
    this.refreshPanels();
    return true;
  }

  /* ----- 读今天 ----- */

  /** 读某一天的河流（只读，不建文件） */
  async readDay(day) {
    if (!this._dayReads) this._dayReads = new Map();
    const file = this.app.vault.getAbstractFileByPath(this.riverPath(day));
    const key = `${day}:${file?.path || 'none'}:${this.settings.sectionWord}:${file?.stat?.mtime}:${file?.stat?.size}`;
    if (this._dayReads.has(key)) return this._dayReads.get(key);
    const pending = this._readDay(day).finally(() => { if (this._dayReads.get(key) === pending) this._dayReads.delete(key); });
    this._dayReads.set(key, pending);
    return pending;
  }

  async _readDay(day) {
    const file = this.app.vault.getAbstractFileByPath(this.riverPath(day));
    if (!file) { if (!this._emptyDay) this._emptyDay = { entries: [], lastEnd: null }; return this._emptyDay; }

    const cache = this._dayCache || (this._dayCache = new Map());
    const st = file.stat ? {mtime:file.stat.mtime,size:file.stat.size} : null;
    const sectionWord = this.settings.sectionWord;
    const hasStat = !!(st && typeof st.mtime === 'number');
    if (hasStat) {
      const hit = cache.get(day);
      if (hit && hit.mtime === st.mtime && hit.size === (st.size || 0) && hit.file === file && hit.sectionWord === sectionWord) return hit.data;
    }

    let content = '';
    try { content = await this.app.vault.read(file); } catch (e) { return { entries: [], lastEnd: null }; }
    const data = parseDayFromContent(day, content, sectionWord);

    if (hasStat && file.stat.mtime === st.mtime && file.stat.size === st.size && this.settings.sectionWord === sectionWord) {
      cache.set(day, { mtime: st.mtime, size: st.size || 0, file, sectionWord, data });
      while (cache.size > 40) cache.delete(cache.keys().next().value);
    }
    return data;
  }

  async readToday() { return this.readDay(todayKey()); }

  async buildStatus() {
    const run = this.settings.running;
    const { entries, lastEnd } = await this.readToday();
    const now = Date.now();
    const gapEnd = run ? run.start : now;
    let gap = null;
    if (lastEnd && gapEnd > lastEnd) {
      const minutes = Math.round((gapEnd - lastEnd) / 60000);
      if (minutes >= this.settings.gapMinutes) gap = { start: lastEnd, end: gapEnd, minutes };
    }
    const timed = entries.filter((e) => e.kind === 'time');
    const totalMs = timed.reduce((a, e) => a + entryMin(e) * 60000, 0);
    let firstMin = null;
    if (timed.length) firstMin = timed.reduce((a, e) => Math.min(a, e.startMin), 1440);
    return { run, paused: this.settings.paused || null, entries, gap, now, totalMs, firstMin };
  }

  /** 打开某一天的日记；那天没有文件就提示，不新建 */
  async openDayNote(day, app) {
    const target = day || todayKey();
    const file = app.vault.getAbstractFileByPath(this.datePath(target));
    if (!file) {
      new Notice(`找不到 ${moment(target, 'YYYY-MM-DD').format('M月D日')} 的日记`);
      return;
    }
    try {
      const open = app.workspace.getLeavesOfType('markdown')
        .find((l) => l.view && l.view.file && l.view.file.path === file.path);
      if (open) { app.workspace.revealLeaf(open); return; }
      let leaf;
      try { leaf = app.workspace.getLeaf('tab'); } catch (e) { leaf = app.workspace.getLeaf(true); }
      await leaf.openFile(file);
    } catch (e) {
      console.error('[time-river] openDayNote failed', e);
      new Notice('打不开那天的日记');
    }
  }

  /* ----- 回顾：翻日子 ----- */

  historyDay() {
    const v = String(this.settings.historyDay || '');
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : todayKey();
  }

  async historyStep(delta) {
    const base = new Date(`${this.historyDay()}T00:00:00`);
    base.setDate(base.getDate() + (Number(delta) || 0));
    let day = moment(base).format('YYYY-MM-DD');
    const today = todayKey();
    if (day > today) day = today;
    this.settings.historyDay = day;
    await this.saveSettings();
    this.refreshPanels();
  }

  async historyToday() {
    this.settings.historyDay = todayKey();
    await this.saveSettings();
    this.refreshPanels();
  }

  /* ----- 报表：日 / 月 ----- */

  historyMonth() {
    const v = String(this.settings.historyMonth || '');
    return /^\d{4}-\d{2}$/.test(v) ? v : moment().format('YYYY-MM');
  }

  async historyMonthStep(delta) {
    const cur = this.historyMonth();
    const y = Number(cur.slice(0, 4));
    const mo = Number(cur.slice(5, 7));
    const d = new Date(y, mo - 1 + (Number(delta) || 0), 1);
    let key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    const nowKey = moment().format('YYYY-MM');
    if (key > nowKey) key = nowKey;
    this.settings.historyMonth = key;
    await this.saveSettings();
    this.refreshPanels();
  }

  async setReportMode(mode) {
    this.settings.reportMode = mode === 'month' ? 'month' : 'day';
    await this.saveSettings();
    this.refreshPanels();
  }

  async openReportDay(day) {
    this.settings.historyDay = day;
    this.settings.reportMode = 'day';
    await this.saveSettings();
    this.refreshPanels();
  }

  /** 这个月文件的版本戳：同一个月所有天共用一个文件，只查一次。 */
  monthStamp(monthKey) {
    const grid = monthGrid(monthKey);
    if (!grid.days.length) return '';
    const file = this.app && this.app.vault ? this.app.vault.getAbstractFileByPath(this.riverPath(grid.days[0].day)) : null;
    if (!file || !file.stat) return `${monthKey}:0:0`;
    return `${monthKey}:${file.stat.mtime || 0}:${file.stat.size || 0}`;
  }

  /** 一个月的每日聚合；缓存按版本戳命中 */
  async readMonthStats(monthKey) {
    const stamp = this.monthStamp(monthKey);
    const cache = this._monthCache || (this._monthCache = new Map());
    const hit = cache.get(monthKey);
    if (hit && hit.stamp === stamp) return hit.data;

    const grid = monthGrid(monthKey);
    const data = [];
    const canReadFile = !!(this.app && this.app.vault && grid.days.length);
    if (!canReadFile) {
      for (const cell of grid.days) {
        const { entries } = await this.readDay(cell.day);
        const totals = dayTotals(entries);
        data.push({
          day: cell.day,
          num: cell.num,
          totals,
          pointCount: entries.filter(e => e.kind === 'point').length,
          totalMin: totals.reduce((a, x) => a + x.min, 0)
        });
      }
    } else {
      // 一个月只有一个文件：读一次、解析一次，避免 30 多天各读一遍同一个文件。
      const file = this.app.vault.getAbstractFileByPath(this.riverPath(grid.days[0].day));
      let content = null;
      if (file) {
        try { content = await this.app.vault.read(file); } catch (e) { content = null; }
      }
      const sectionWord = this.settings.sectionWord;
      const st = file && file.stat && typeof file.stat.mtime === 'number'
        ? { mtime: file.stat.mtime, size: file.stat.size || 0 }
        : null;
      const dayCache = this._dayCache || (this._dayCache = new Map());
      const parsedByDay = content != null
        ? parseMonthDaysFromContent(content, grid.days, sectionWord)
        : null;
      for (const cell of grid.days) {
        const parsed = parsedByDay ? parsedByDay.get(cell.day) : { entries: [], lastEnd: null };
        const entries = parsed.entries;
        if (st && parsedByDay) {
          dayCache.set(cell.day, { mtime: st.mtime, size: st.size, file, sectionWord, data: parsed });
          while (dayCache.size > 40) dayCache.delete(dayCache.keys().next().value);
        }
        const totals = dayTotals(entries);
        data.push({
          day: cell.day,
          num: cell.num,
          totals,
          pointCount: entries.filter(e => e.kind === 'point').length,
          totalMin: totals.reduce((a, x) => a + x.min, 0)
        });
      }
    }
    cache.set(monthKey, { stamp, data });
    while (cache.size > 6) cache.delete(cache.keys().next().value);
    return data;
  }

  async openTodayNote(app) {
    try {
      const { file } = await this.ensureDailyFile(todayKey());
      if (!file) { new Notice('找不到今天的日记'); return; }
      const open = app.workspace.getLeavesOfType('markdown')
        .find((l) => l.view && l.view.file && l.view.file.path === file.path);
      if (open) { app.workspace.revealLeaf(open); return; }
      let leaf;
      try { leaf = app.workspace.getLeaf('tab'); } catch (e) { leaf = app.workspace.getLeaf(true); }
      await leaf.openFile(file);
    } catch (e) {
      console.error('[time-river] openTodayNote failed', e);
      new Notice('打不开今天的日记');
    }
  }
}

/* ---------------- 颜色 / 时间小工具 ---------------- */

function hexToRgb(hex) {
  let h = String(hex || '#94a3b8').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length !== 6) h = '94a3b8';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 色块上的文字前景色：WCAG 相对亮度 < 0.18 用白字，否则用深字。 */
function fgForBg(hex) {
  return luminance(hex) < 0.18 ? '#ffffff' : '#141414';
}

/** 深色块用白字，浅色块用深字 */
function inkOn(hex) {
  return fgForBg(hex);
}

function darken(hex, amount) {
  const [r, g, b] = hexToRgb(hex).map((v) => Math.max(0, Math.round(v * (1 - amount))));
  return `rgb(${r},${g},${b})`;
}

/* ---------------- 上色 ----------------
 * 中国传统色 28 色板（顺序与《OpenFlow-河流-App协作规范》§3.8 逐位一致，追加只能放末尾）。
 * 颜色由文字本身哈希取模得到：同一句话/分类永远同色，不用时间或随机数做种子。
 */
const ZH_COLORS = [
  '#9D2933', '#BF242A', '#ED5736', '#C93756', '#FF7500', '#CA6924', '#9C5333', '#A88462',
  '#AE7000', '#D9B611', '#FFB61E', '#16A951', '#057748', '#789262', '#549688', '#1BD1A5',
  '#1685A9', '#177CB0', '#4C8DAE', '#4B5CC4', '#2E4E7E', '#801DAE', '#8D4BBB', '#815476',
  '#574266', '#4A4266', '#50616D', '#75878A'
];

function colorForEntry(text) {
  const t = String(text || '').trim();
  if (!t) return '#94a3b8';
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return ZH_COLORS[h % ZH_COLORS.length];
}

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
}

function fmtDurMin(min) {
  const m = Math.round(Math.max(0, min));
  if (m < 1) return '不到 1 分';
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} 分`;
  return r ? `${h} 小时 ${r} 分` : `${h} 小时`;
}

function fmtDurCompact(min) {
  return fmtDurMin(min).replace(/\s+/g, '');
}

/* ---------------- 番茄钟小工具 ---------------- */

/** 倒计时显示：分:秒（只在番茄这个尺度用，不用小时） */
function pomoClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}

function pomoRemainMs(p, now) {
  if (!p) return 0;
  if (p.paused) return Math.max(0, p.remainMs || 0);
  return Math.max(0, p.end - now);
}

/** 第 n 个番茄之后要不要长休息（n 从 1 开始） */
function pomoIsLongBreak(n, every) {
  const e = Math.max(0, Number(every) || 0);
  return e > 0 && n > 0 && n % e === 0;
}

/** 番茄规则说明：明确「每 N 个番茄后长休」，避免读成每 N 个长休。 */
function pomoRuleText(focusMin, breakMin, longMin, every) {
  return `${focusMin} 分专注 · ${breakMin} 分短休 · 每 ${every} 个番茄后长休 ${longMin} 分`;
}

/** 分钟数：1–180 的整数，其他一律作废 */
function normPomoMin(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1 || n > 180) return null;
  return n;
}

/** 常用时间的兜底：去重、限量、坏了就回默认 */
function normPomoPresets(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const n = normPomoMin(item);
    if (n !== null && out.indexOf(n) === -1) out.push(n);
    if (out.length >= 8) break;
  }
  return out.length ? out : [15, 25, 40, 60];
}

function dayStartMs() { return moment().startOf('day').valueOf(); }

/** 今天的彩色分段：条目 + 正在跑的那一段 */
function collectSegments(status) {
  const segs = [];
  for (const e of status.entries) {
    if (e.kind !== 'time') continue;
    segs.push({
      start: e.startMin,
      end: Math.min(e.endMin, 1440),
      min: entryMin(e),
      text: e.text,
      category: e.category || '',
      color: colorForEntry(entryGroupName(e)),
      entry: e
    });
  }
  if (status.run) {
    const base = dayStartMs();
    const start = (status.run.start - base) / 60000;
    const end = (Math.min(status.run.pausedAt || status.now, status.now) - base) / 60000;
    if (end > start) {
      segs.push({
        start: Math.max(0, start),
        end: Math.min(end, 1440),
        min: activeRunMs(status.run, status.now) / 60000,
        text: status.run.name,
        category: status.run.category || '',
        color: colorForEntry(categoryGroupName(status.run.category)),
        running: true
      });
    }
  }
  return segs.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
}

/** 按分类聚合，给环形图用；未选分类的归入「未分类」。 */
function statsOf(segs) {
  const map = new Map();
  for (const s of segs) {
    const key = categoryGroupName(s.category);
    const cur = map.get(key) || { color: colorForEntry(key), name: key, min: 0 };
    cur.min += (s.min != null ? s.min : s.end - s.start);
    map.set(key, cur);
  }
  const arr = [...map.values()].sort((a, b) => b.min - a.min);
  const total = arr.reduce((a, b) => a + b.min, 0) || 1;
  return arr.map((x) => ({ ...x, pct: x.min / total }));
}

/* ---------------- 渲染 ---------------- */

/* 河流界面的图标统一用内联 SVG，避免 emoji 在部分字体环境里显示成空方框。 */
const RIVER_ICON_PATHS = {
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M9 2h6"/><path d="M12 2v3"/>',
  pause: '<rect x="14" y="5" width="4" height="14" rx="1"/><rect x="6" y="5" width="4" height="14" rx="1"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  coffee: '<path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};
function riverIconSvg(name) {
  return `<svg class="river-ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RIVER_ICON_PATHS[name] || ''}</svg>`;
}
function riverIconSpan(parent, cls, name) {
  const el = parent.createSpan({ cls });
  el.innerHTML = riverIconSvg(name);
  return el;
}

function isRiverTextEntry(el) {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  return !/^(radio|checkbox|button|submit|reset|file|range|color|hidden|image)$/i.test(el.type || '');
}

let riverTabsSeq = 0;

async function renderRiverUI(container, plugin, opts) {
  const o = opts || {};
  const compact = !!o.compact;
  let tab = compact ? 'timer' : (o.tab || plugin.settings.uiTab || 'timer');
  // 兼容旧设置：专注不再是顶层页签，合并到计时页的番茄模式
  if (!compact && tab === 'pomo') {
    tab = 'timer';
    plugin.settings.uiTab = 'timer';
    plugin.settings.timerMode = 'pomo';
  }

  // 正在打字就别重建；点完切换控件后 radio 获得焦点不算打字，仍需重绘
  const active = document.activeElement;
  if (active && container.contains(active) && isRiverTextEntry(active)) return;

  // 报表页先把数据读到再清空旧界面：读文件期间保留上一帧，不会先空白再等。
  if (tab === 'reports' && !compact) {
    const reportMode = plugin.settings.reportMode === 'month' ? 'month' : 'day';
    if (reportMode === 'month') await plugin.readMonthStats(plugin.historyMonth());
    else await plugin.readDay(plugin.historyDay());
  }
  const status = o.status || await plugin.buildStatus();
  const prevScroll = container.scrollTop || 0;
  container.empty();
  container.addClass('river-view');
  if (compact) container.addClass('is-compact');


  /* 写入失败红条 */
  if (plugin.lastWriteError) {
    const err = container.createDiv({ cls: 'river-err' });
    err.createSpan({ text: `写不进河流记录：${plugin.lastWriteError}` });
    const close = err.createEl('button', { text: '✕' });
    close.onclick = () => { plugin.lastWriteError = null; plugin.refreshPanels(); };
  }

  /* 当前活动大卡：同一时间只展示一个主计时（番茄优先，其次正计时/暂停/空闲） */
  const run = status.run;
  const paused = status.paused;
  const pm = plugin.settings.pomo || null;
  const busy = !!(pm || run || paused);
  let mode = pm ? 'pomo' : ((run || paused) ? 'timer' : (plugin.settings.timerMode === 'pomo' ? 'pomo' : 'timer'));

  /* 顶层切换：计时 / 报表；专注并入计时，在计时里展开「正计时 / 番茄」 */
  let tabs = null;
  if (!compact) {
    const wrap = container.createDiv({ cls: 'river-tabs' + (busy ? ' is-mode-locked' : '') });
    const uid = `river-tabs-${++riverTabsSeq}`;
    const mkRadio = (kind, value, checked, disabled) => {
      const r = wrap.createEl('input', {
        type: 'radio',
        cls: `river-tabs-radio river-tabs-radio--${kind} river-tabs-radio--${kind}-${value}`,
        attr: { name: `${uid}-${kind}`, id: `${uid}-${kind}-${value}`, value }
      });
      r.checked = !!checked;
      r.disabled = !!disabled;
      return r;
    };
    const rTabTimer = mkRadio('tab', 'timer', tab !== 'reports', false);
    const rTabReports = mkRadio('tab', 'reports', tab === 'reports', false);
    const rModeTimer = mkRadio('mode', 'timer', mode === 'timer', busy || tab === 'reports');
    const rModePomo = mkRadio('mode', 'pomo', mode === 'pomo', busy || tab === 'reports');

    const track = wrap.createDiv({ cls: 'river-tabs-track' });
    const main = track.createDiv({ cls: 'river-tabs-main' });
    const timerPane = main.createDiv({ cls: 'river-tabs-timer' });
    timerPane.createEl('label', {
      cls: 'river-tabs-title river-tabs-timer-title',
      attr: { for: `${uid}-tab-timer` }
    }).createSpan({ text: '计时' });
    const sub = timerPane.createDiv({ cls: 'river-tabs-sub' });
    sub.createEl('label', {
      cls: 'river-tabs-sub-option river-tabs-sub-option--timer',
      attr: { for: `${uid}-mode-timer` }
    }).createSpan({ text: '正计时' });
    sub.createSpan({ cls: 'river-tabs-dot', text: '·', attr: { 'aria-hidden': 'true' } });
    sub.createEl('label', {
      cls: 'river-tabs-sub-option river-tabs-sub-option--pomo',
      attr: { for: `${uid}-mode-pomo` }
    }).createSpan({ text: '番茄' });
    sub.createDiv({ cls: 'river-tabs-sub-slider', attr: { 'aria-hidden': 'true' } });
    const reportPane = main.createDiv({ cls: 'river-tabs-reports' });
    reportPane.createEl('label', {
      cls: 'river-tabs-title river-tabs-reports-title',
      attr: { for: `${uid}-tab-reports` }
    }).createSpan({ text: '报表' });
    track.createDiv({ cls: 'river-tabs-slider', attr: { 'aria-hidden': 'true' } });

    if (busy && tab !== 'reports') {
      const lock = wrap.createDiv({ cls: 'river-tabs-lock' });
      lock.innerHTML = `${riverIconSvg('lock')}<span>先结束当前计时再切换</span>`;
    }

    tabs = { rTabTimer, rTabReports, rModeTimer, rModePomo };
    let tabSwitchTimer = null;
    const goTab = (target) => {
      if (plugin.settings.uiTab === target) return;
      plugin.settings.uiTab = target;
      if (plugin.saveSettings) void plugin.saveSettings();
      let reduce = false;
      try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { /* ignore */ }
      const finish = () => {
        tabSwitchTimer = null;
        if (o.refresh) o.refresh();
        else if (plugin.refreshPanels) plugin.refreshPanels(true);
      };
      if (tabSwitchTimer) window.clearTimeout(tabSwitchTimer);
      if (reduce) finish();
      else tabSwitchTimer = window.setTimeout(finish, 300);
    };
    rTabTimer.addEventListener('change', () => { if (rTabTimer.checked) goTab('timer'); });
    rTabReports.addEventListener('change', () => { if (rTabReports.checked) goTab('reports'); });
  }

  const segs = collectSegments(status);
  const totalMin = segs.reduce((a, s) => a + (s.min != null ? s.min : s.end - s.start), 0);
  // 已结束部分的分钟数：每秒 tick 拿着它加运行中那段，不用重建整页
  const runMin = activeRunMs(status.run, status.now) / 60000;
  container._riverBaseMin = Math.max(0, totalMin - runMin);

  if (tab === 'reports' && !compact) {
    await renderReportPane(container, plugin);
    return;
  }

  /* 日期行 */
  if (!compact) {
    const bar = container.createDiv({ cls: 'river-datebar' });
    const d = moment();
    const left = bar.createDiv({ cls: 'river-date' });
    left.createSpan({ text: d.format('M月D日') });
    left.createSpan({ cls: 'river-wd', text: d.format('dddd') });
    const right = bar.createDiv({ cls: 'river-total' });
    right.createSpan({ text: '今日 ' });
    right.createEl('b', { cls: 'river-total-live', text: fmtDurMin(totalMin) });
    container.createDiv({ cls: 'river-quote', text: '时间带走了我的洪水，但我亦为河流' });
  }

  const cur = container.createDiv({ cls: 'river-cur' + (run || paused || pm ? '' : ' is-idle') + (pm ? ' is-pomo' : '') });
  let repaintIdle = null;
  if (pm) {
    const isBreak = pm.phase === 'break';
    const pTask = pm.task || '专注';
    if (isBreak) cur.addClass('is-break');
    const color = isBreak ? '#14b8a6' : ((run && run.color) || colorForEntry(pTask || '专注'));
    cur.style.background = `linear-gradient(135deg, ${color}, ${darken(color, 0.34)})`;
    const top = cur.createDiv({ cls: 'river-cur-top' });
    riverIconSpan(top, 'river-cur-ic', isBreak ? 'coffee' : 'timer');
    top.createSpan({ cls: 'river-cur-mode', text: isBreak ? '番茄休息' : '番茄专注' });
    top.createSpan({ cls: 'river-cur-name', text: pTask });
    const totalMinP = Math.max(1, Math.round((pm.totalMs || 0) / 60000));
    cur.createDiv({ cls: 'river-timer river-card-clock', text: pomoClock(pomoRemainMs(pm, status.now)) });
    const bot = cur.createDiv({ cls: 'river-cur-bot' });
    bot.createSpan({
      text: isBreak
        ? `${pm.paused ? '已暂停' : '休息中'} · ${totalMinP} 分钟`
        : `${pm.paused ? '已暂停' : '专注中'} · ${totalMinP} 分钟${pm.start ? ` · ${fmtHM(pm.start)} 开始` : ''}`
    });
    const btns = bot.createDiv({ cls: 'river-cur-btns' });
    const pausePomo = btns.createEl('button', { cls: 'river-stop', text: pm.paused ? '继续' : '暂停' });
    pausePomo.onclick = async (e) => { e.stopPropagation(); await (pm.paused ? plugin.pomoResume() : plugin.pomoPause()); };
    if (isBreak) {
      const endBreak = btns.createEl('button', { cls: 'river-stop is-ghost', text: '结束休息' });
      endBreak.onclick = async (e) => { e.stopPropagation(); await plugin.pomoSkip(); };
    } else {
      const skipPomo = btns.createEl('button', { cls: 'river-stop is-ghost', text: '跳过专注' });
      skipPomo.onclick = async (e) => { e.stopPropagation(); await plugin.pomoSkip(); };
      const dropPomo = btns.createEl('button', { cls: 'river-stop is-danger', text: '放弃番茄' });
      dropPomo.onclick = async (e) => { e.stopPropagation(); await plugin.pomoStop(); };
    }
  } else if (run) {
    const color = run.color || '#64748b';
    cur.style.background = `linear-gradient(135deg, ${color}, ${darken(color, 0.34)})`;
    const top = cur.createDiv({ cls: 'river-cur-top' });
    riverIconSpan(top, 'river-cur-ic', 'timer');
    top.createSpan({ cls: 'river-cur-mode', text: '正计时' });
    top.createSpan({ cls: 'river-cur-name', text: run.pausedAt ? `${run.name} · 已暂停` : run.name });
    cur.createDiv({ cls: 'river-timer', text: fmtClock(activeRunMs(run, status.now)) });
    const bot = cur.createDiv({ cls: 'river-cur-bot' });
    bot.createSpan({ text: `${fmtHM(run.start)} 开始${run.category ? ` · ${run.category}` : ''}` });
    const btns = bot.createDiv({ cls: 'river-cur-btns' });
    const pauseBtn = btns.createEl('button', { cls: 'river-stop is-ghost', text: run.pausedAt ? '继续' : '暂停' });
    pauseBtn.onclick = async (e) => { e.stopPropagation(); await (run.pausedAt ? plugin.resumePaused() : plugin.pauseCurrent()); };
    const stop = btns.createEl('button', { cls: 'river-stop', text: '停止' });
    stop.onclick = async (e) => { e.stopPropagation(); await plugin.stopCurrent(); };
    if (!run.pausedAt && activeRunMs(run, status.now) > STALE_MS) {
      cur.createDiv({ cls: 'river-cur-warn', text: '跑了半天，是不是忘了点下一件事' });
    }
  } else if (paused) {
    const color = paused.color || '#64748b';
    cur.style.background = `linear-gradient(135deg, ${color}, ${darken(color, 0.34)})`;
    const top = cur.createDiv({ cls: 'river-cur-top' });
    riverIconSpan(top, 'river-cur-ic', 'pause');
    top.createSpan({ cls: 'river-cur-mode', text: '已暂停' });
    top.createSpan({ cls: 'river-cur-name', text: paused.name });
    cur.createDiv({ cls: 'river-timer', text: '还要继续吗' });
    const bot = cur.createDiv({ cls: 'river-cur-bot' });
    bot.createSpan({ text: '暂停前那段已经记上了' });
    const btns = bot.createDiv({ cls: 'river-cur-btns' });
    const resume = btns.createEl('button', { cls: 'river-stop', text: '继续' });
    resume.onclick = async (e) => { e.stopPropagation(); await plugin.resumePaused(); };
    const drop = btns.createEl('button', { cls: 'river-stop', text: '算了' });
    drop.onclick = async (e) => { e.stopPropagation(); await plugin.stopCurrent(); };
  } else {
    repaintIdle = () => {
      cur.empty();
      cur.className = 'river-cur is-idle is-preview';
      cur.style.background = mode === 'pomo'
        ? `linear-gradient(135deg, #1685A9, ${darken('#1685A9', 0.34)})`
        : `linear-gradient(135deg, #CA6924, ${darken('#CA6924', 0.34)})`;
      const top = cur.createDiv({ cls: 'river-cur-top' });
      riverIconSpan(top, 'river-cur-ic', 'timer');
      top.createSpan({ cls: 'river-cur-mode', text: mode === 'pomo' ? '番茄专注' : '正计时' });
      top.createSpan({ cls: 'river-cur-name', text: '准备开始' });
      if (mode === 'pomo') {
        const pick = plugin.pomoPickedMin ? plugin.pomoPickedMin() : (plugin.settings.pomoPick || 25);
        const breakMin = Math.max(1, Number(plugin.settings.pomoBreak) || 5);
        cur.createDiv({ cls: 'river-timer', text: pomoClock(pick * 60000) });
        cur.createDiv({ cls: 'river-cur-bot', text: `${pick} 分钟专注 · ${breakMin} 分钟短休` });
      } else {
        cur.createDiv({ cls: 'river-timer', text: '打字开始' });
        cur.createDiv({ cls: 'river-cur-bot', text: '自由计时，不计番茄' });
      }
    };
    repaintIdle();
  }

  /* 番茄模式空闲时：常用时长快捷胶囊 */
  let paintPomoExtras = null;
  const presetRow = !compact ? container.createDiv({ cls: 'river-timer-presets' }) : null;
  const paintPresets = () => {
    if (!presetRow) return;
    const show = mode === 'pomo' && !busy;
    presetRow.style.display = show ? '' : 'none';
    presetRow.empty();
    if (paintPomoExtras) paintPomoExtras();
    if (!show) return;
    const presets = normPomoPresets(plugin.settings.pomoPresets);
    const pick = plugin.pomoPickedMin ? plugin.pomoPickedMin() : (plugin.settings.pomoPick || 25);
    presetRow.createSpan({ cls: 'river-presets-label', text: '常用时长' });
    presets.forEach((min, i) => {
      const chip = presetRow.createEl('button', {
        cls: 'river-preset-chip' + (min === pick ? ' is-on' : ''), text: `${min} 分钟`
      });
      bindTapAndHold(chip,
        async (ev) => {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          if (plugin.setPomoPick) await plugin.setPomoPick(min);
          else plugin.settings.pomoPick = min;
          if (repaintIdle) repaintIdle();
          paintPresets();
        },
        () => new PomoPresetModal(plugin.app, plugin, { index: i, minutes: min }).open()
      );
    });
    const add = presetRow.createEl('button', {
      cls: 'river-preset-add', text: '＋', attr: { title: '添加常用时长' }
    });
    add.onclick = (ev) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      new PomoPresetModal(plugin.app, plugin, { minutes: 30 }).open();
    };
  };
  paintPresets();

  if (prevScroll) container.scrollTop = prevScroll;

  /* 输入框：直接打字，回车就开始；正在计时时先结束当前计时 */
  const entryRow = container.createDiv({ cls: 'river-entry' });
  const idlePlaceholder = () => mode === 'pomo'
    ? `这 ${plugin.pomoPickedMin ? plugin.pomoPickedMin() : (plugin.settings.pomoPick || 25)} 分钟做什么？`
    : '在干嘛？打完回车就开始';
  const busyPlaceholder = pm
    ? (pm.phase === 'break' ? '番茄休息中，先结束休息再开始' : '正在番茄专注中，先结束当前计时')
    : (run ? '正在正计时，先结束当前计时' : '先继续或结束当前暂停的计时');
  const input = entryRow.createEl('input', {
    type: 'text',
    cls: 'river-input' + (busy ? ' is-disabled' : ''),
    attr: { placeholder: busy ? busyPlaceholder : idlePlaceholder() }
  });
  input.disabled = busy;
  const go = entryRow.createEl('button', {
    cls: 'river-go', text: busy ? '切换' : (mode === 'pomo' ? '开始番茄' : '开始')
  });
  go.disabled = busy;
  const binding = riverBindingControls(container, plugin, {});
  const pointButton = entryRow.createEl('button', { cls: 'river-point-go', text: '记此刻', attr: { title: '只记录时间点，不中断计时' } });
  pointButton.onclick = () => {
    plugin.openPointModal(input.value.trim(), { category: binding.getCategory(), task: binding.getTask() });
  };
  let backdateInput = null;
  const submit = async () => {
    if (busy) return;
    const v = input.value.trim();
    if (!v) { input.focus(); return; }
    const category = binding.getCategory();
    const task = binding.getTask();
    if (mode === 'timer' && plugin.backdateOn) {
      // 直接从时间框读，不依赖 change 事件什么时候来
      const at = (backdateInput && timeStrToMs(backdateInput.value, todayKey())) || plugin.backdateAt;
      if (!at) { new Notice('先选一个开始时间'); return; }
      input.value = '';
      plugin.backdateOn = false;
      plugin.backdateAt = null;
      await plugin.startBackdatedAt(v, at, category, task);
      return;
    }
    input.value = '';
    if (mode === 'pomo') {
      await plugin.pomoStart(v, plugin.pomoPickedMin ? plugin.pomoPickedMin() : (plugin.settings.pomoPick || 25), category, task);
      return;
    }
    await plugin.startWith(v, category, task);
  };
  go.onclick = submit;
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229 && !ev.repeat) { ev.preventDefault(); submit(); }
  });

  /* 忘了点开始：一个状态按钮，切到「从更早开始」再选时间（仅正计时空闲） */
  let backdateEl = null;
  if (!compact && !busy) {
    const back = container.createDiv({ cls: 'river-backdate' });
    backdateEl = back;
    const on = !!plugin.backdateOn;
    const toggle = back.createEl('button', {
      cls: 'river-backdate-toggle' + (on ? ' is-on' : '')
    });
    toggle.innerHTML = `${riverIconSvg('history')}<span>从更早开始</span>`;
    const timeWrap = back.createDiv({ cls: 'river-backdate-time' + (on ? '' : ' is-off') });
    timeWrap.createSpan({ cls: 'river-backdate-label', text: '开始于' });
    const timeInput = timeWrap.createEl('input', {
      type: 'time', cls: 'river-time-input river-backdate-input'
    });
    if (on && plugin.backdateAt) timeInput.value = msToTimeStr(plugin.backdateAt);
    backdateInput = timeInput;
    const syncTime = () => { plugin.backdateAt = timeStrToMs(timeInput.value, todayKey()); };
    timeInput.addEventListener('input', syncTime);
    timeInput.addEventListener('change', syncTime);
    toggle.onclick = () => {
      plugin.backdateOn = !plugin.backdateOn;
      if (!plugin.backdateOn) plugin.backdateAt = null;
      if (plugin.backdateOn) toggle.addClass('is-on');
      else toggle.removeClass('is-on');
      if (plugin.backdateOn) timeWrap.removeClass('is-off');
      else timeWrap.addClass('is-off');
    };
    back.style.display = mode === 'timer' ? '' : 'none';
  }

  /* 番茄模式附加区：今天的番茄、规则提示；随模式切换显隐，不重建整页 */
  let pomoLogSlot = null;
  let pomoHintEl = null;
  if (!compact) {
    pomoLogSlot = container.createDiv({ cls: 'river-pomo-log-slot' });
    pomoHintEl = container.createDiv({ cls: 'river-pomo-hint' });
    pomoHintEl.onclick = () => {
      try {
        plugin.app.setting.open();
        plugin.app.setting.openTabById('time-river');
      } catch (e) { /* 老版本没有这个入口就算了 */ }
    };
    paintPomoExtras = () => {
      const show = mode === 'pomo';
      pomoLogSlot.style.display = show ? '' : 'none';
      pomoLogSlot.empty();
      if (show) renderPomoLog(pomoLogSlot, plugin);
      pomoHintEl.style.display = show ? '' : 'none';
      if (!show) return;
      const pickMin = plugin.pomoPickedMin ? plugin.pomoPickedMin() : (plugin.settings.pomoPick || 25);
      const breakMin = Math.max(1, Number(plugin.settings.pomoBreak) || 5);
      const longMin = Math.max(1, Number(plugin.settings.pomoLong) || 15);
      const every = Math.max(1, Number(plugin.settings.pomoEvery) || 4);
      pomoHintEl.setText(pomoRuleText(pickMin, breakMin, longMin, every));
    };
    paintPomoExtras();
  }

  if (tabs && !busy) {
    const applyMode = (next) => {
      if (next === mode) return;
      if (tabs.rTabReports && tabs.rTabReports.checked) return;
      mode = next;
      plugin.settings.timerMode = next;
      if (repaintIdle) repaintIdle();
      input.setAttribute('placeholder', idlePlaceholder());
      go.textContent = mode === 'pomo' ? '开始番茄' : '开始';
      paintPresets();
      if (backdateEl) backdateEl.style.display = mode === 'timer' ? '' : 'none';
      if (plugin.saveSettings) plugin.saveSettings();
    };
    tabs.rModeTimer.addEventListener('change', () => { if (tabs.rModeTimer.checked) applyMode('timer'); });
    tabs.rModePomo.addEventListener('change', () => { if (tabs.rModePomo.checked) applyMode('pomo'); });
  }

  /* 空档 */
  if (status.gap) {
    const gap = container.createDiv({ cls: 'river-gap' });
    gap.createDiv({
      cls: 'river-gap-text',
      text: ''
    }).innerHTML = `<b>${hmFromMin(Math.floor((status.gap.start - dayStartMs()) / 60000))}–${hmFromMin(Math.floor((status.gap.end - dayStartMs()) / 60000))}</b> 空了 ${fmtDurMin(status.gap.minutes)}`;
    const btn = gap.createEl('button', { cls: 'river-gap-btn', text: '补上' });
    btn.onclick = () => new EntryModal(plugin.app, plugin, { startMs: status.gap.start, endMs: status.gap.end }).open();
  }

  /* 今天：点一下改，能删；正在进行的只由上方主卡展示，不在列表里再重复一遍 */
  container.createDiv({ cls: 'river-sec-title', text: '今天' });
  const list = container.createDiv({ cls: 'river-log-list' });
  if (!status.entries.length) {
    const activeFocus = run || (pm && pm.phase === 'focus');
    list.createDiv({ cls: 'river-empty', text: activeFocus ? '当前这段结束后会记在这里' : '今天的河流还空着' });
  } else {
    status.entries.slice().reverse().forEach((e) => {
      if (e.kind !== 'time' && e.kind !== 'point') {
        // 手写的、没有时间的行：只显示，不动它
        const prow = list.createDiv({ cls: 'river-log is-plain' });
        const pbar = prow.createDiv({ cls: 'river-log-bar' });
        pbar.style.background = 'var(--background-modifier-border)';
        const pmain = prow.createDiv({ cls: 'river-log-main' });
        pmain.createDiv({ cls: 'river-log-name', text: e.text });
        return;
      }
      const row = list.createDiv({ cls: 'river-log' });
      const bar = row.createDiv({ cls: 'river-log-bar' });
      bar.style.background = colorForEntry(entryGroupName(e));
      const main = row.createDiv({ cls: 'river-log-main' });
      main.createDiv({ cls: 'river-log-name', text: e.text });
      main.createDiv({ cls: 'river-log-time', text: `${e.approximate ? '约 ' : ''}${hmFromMin(e.startMin)}${e.kind === 'point' ? ' · 时间点' : `–${hmFromMin(e.endMin % 1440)}`}${e.category ? ` · ${e.category}` : ''}` });
      row.createDiv({ cls: 'river-log-dur', text: e.kind === 'point' ? '◆' : fmtDurMin(entryMin(e)) });
      row.onclick = () => new EntryModal(plugin.app, plugin, { entry: e }).open();
    });
  }

  /* 底部 */
  const foot = container.createDiv({ cls: 'river-foot' });
  const bAdd = foot.createEl('button', { cls: 'is-primary', text: '＋ 补一段' });
  bAdd.onclick = () => plugin.openAddModal('');
  if (plugin.undoStack && plugin.undoStack.length) {
    const bUndo = foot.createEl('button', { text: `撤销（还剩 ${plugin.undoStack.length} 步）` });
    bUndo.onclick = () => plugin.undo();
  }
  const bTimeline = foot.createEl('button', { text: '时间轴' });
  bTimeline.onclick = () => Timeline.openTimeline(plugin);
  const bNote = foot.createEl('button', { text: '打开日记' });
  bNote.onclick = () => plugin.openTodayNote(plugin.app);

}

/* ---------------- 图表零件（报表 / 回顾共用） ---------------- */

function renderTimeline(container, segs, onGapClick) {
  const W = 340, H = 34, TOP = 4, HH = H - 8;
  let rects = '';
  let cursor = 0;
  const gaps = [];
  for (const s of segs) {
    if (s.start > cursor) gaps.push([cursor, s.start]);
    const x = (s.start / 1440) * W;
    const w = Math.max(1.5, ((s.end - s.start) / 1440) * W);
    rects += `<rect x="${x.toFixed(2)}" y="${TOP}" width="${w.toFixed(2)}" height="${HH}" rx="3" fill="${escapeXml(s.color)}">`
      + `<title>${escapeXml(s.text)} ${hmFromMin(Math.floor(s.start))}–${hmFromMin(Math.floor(s.end))}`
      + `${s.min != null && Math.abs(s.min - (s.end - s.start)) >= 0.5 ? ` · ${fmtDurMin(s.min)}` : ''}</title></rect>`;
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < 1440) gaps.push([cursor, 1440]);
  let gapRects = '';
  for (const [a, b] of gaps) {
    const x = (a / 1440) * W;
    const w = Math.max(1, ((b - a) / 1440) * W);
    gapRects += `<rect class="river-timeline-gap" x="${x.toFixed(2)}" y="${TOP}" width="${w.toFixed(2)}" height="${HH}" rx="3" fill="rgba(148,163,184,.10)" stroke="rgba(148,148,155,.55)" stroke-width="1" stroke-dasharray="3 3"><title>未记录时间 · 点击补记</title></rect>`;
  }
  const svg = `<svg class="river-timeline" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`
    + `<rect x="0" y="${TOP}" width="${W}" height="${HH}" rx="5" fill="rgba(148,163,184,.10)"/>`
    + gapRects + rects + '</svg>';

  const wrap = container.createDiv({ cls: 'river-timeline-wrap' });
  wrap.innerHTML = svg;
  if (onGapClick) {
    wrap.querySelectorAll('.river-timeline-gap').forEach((el, i) => {
      const [a, b] = gaps[i];
      el.addEventListener('click', () => onGapClick(a, b));
    });
  }
  const axis = container.createDiv({ cls: 'river-axis' });
  ['0', '6', '12', '18', '24'].forEach((t) => axis.createSpan({ text: t }));
  wrap.appendChild(axis);
}

function renderDonut(container, segs, totalMin) {
  const stats = statsOf(segs);
  const cx = 56, cy = 56, r = 42, sw = 15;
  const C = 2 * Math.PI * r;
  let off = 0;
  let parts = '';
  for (const s of stats) {
    const len = s.pct * C;
    parts += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${escapeXml(s.color)}" stroke-width="${sw}" `
      + `stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" `
      + `transform="rotate(-90 ${cx} ${cy})"><title>${escapeXml(s.name)}</title></circle>`;
    off += len;
  }
  const donutWrap = container.createDiv({ cls: 'river-donut-wrap' });
  const donut = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  donut.setAttribute('class', 'river-donut');
  donut.setAttribute('width', '112');
  donut.setAttribute('height', '112');
  donut.setAttribute('viewBox', '0 0 112 112');
  donut.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(148,163,184,.16)" stroke-width="${sw}"/>`
    + parts
    + `<text x="${cx}" y="${cy - 1}" text-anchor="middle" class="river-donut-num">${escapeXml(fmtDurCompact(totalMin))}</text>`
    + `<text x="${cx}" y="${cy + 13}" text-anchor="middle" class="river-donut-cap">已记录</text>`;
  donutWrap.appendChild(donut);

  const legend = donutWrap.createDiv({ cls: 'river-legend' });
  stats.slice(0, 8).forEach((s) => {
    const row = legend.createDiv({ cls: 'river-leg' });
    const dot = row.createEl('i');
    dot.style.background = s.color;
    row.createSpan({ cls: 'river-leg-nm', text: s.name });
    row.createSpan({ cls: 'river-leg-vl', text: fmtDurMin(s.min) });
  });
}

/* 报表：今天和往日是同一页，用 ‹ › 翻 */
async function renderReportPane(container, plugin) {
  /* 日 / 月 切换 */
  const mode = plugin.settings.reportMode === 'month' ? 'month' : 'day';
  const toggle = container.createDiv({ cls: 'river-viewtoggle' });
  [['day', '日'], ['month', '月']].forEach(([key, label]) => {
    const b = toggle.createEl('button', { text: label, cls: key === mode ? 'is-on' : '' });
    b.onclick = () => plugin.setReportMode(key);
  });
  if (mode === 'month') {
    await renderMonthPane(container, plugin);
    return;
  }

  const today = todayKey();
  const day = plugin.historyDay();
  const isToday = day === today;
  const d = moment(day, 'YYYY-MM-DD');

  const { entries } = await plugin.readDay(day);
  const status = { entries, run: isToday ? plugin.settings.running : null, now: Date.now() };
  const segs = collectSegments(status);
  const totalMin = segs.reduce((a, x) => a + (x.min != null ? x.min : x.end - x.start), 0);
  const runMin = activeRunMs(status.run, status.now) / 60000;
  container._riverBaseMin = Math.max(0, totalMin - runMin);

  /* 日期 + 翻页 */
  const bar = container.createDiv({ cls: 'river-hist-bar' });
  const prev = bar.createEl('button', { cls: 'river-hist-arrow', text: '‹' });
  prev.onclick = () => plugin.historyStep(-1);
  const mid = bar.createDiv({ cls: 'river-hist-day' });
  mid.createSpan({ text: isToday ? '今天' : d.format('M月D日') });
  mid.createSpan({ cls: 'river-wd', text: d.format('dddd') });
  const next = bar.createEl('button', { cls: 'river-hist-arrow', text: '›' });
  if (isToday) next.addClass('is-off');
  else next.onclick = () => plugin.historyStep(1);

  const sub = container.createDiv({ cls: 'river-hist-sub' });
  sub.createSpan({ text: entries.length || status.run ? `共 ${fmtDurCompact(totalMin)} · ${segs.length} 段 · ${entries.filter(e => e.kind === 'point').length} 个时间点` : '这天的河流是空的' });
  if (isToday) sub.querySelector('span').addClass('river-total-live');
  if (!isToday) {
    const back = sub.createEl('button', { cls: 'river-hist-today', text: '回到今天' });
    back.onclick = () => plugin.historyToday();
  }

  const pomoDay = (plugin.settings.pomoDays || {})[day];
  if (pomoDay && pomoDay.n) {
    const pstat = container.createDiv({ cls: 'river-pomo-stat' });
    riverIconSpan(pstat, 'river-pomo-ic', 'timer');
    pstat.createSpan({ text: `${isToday ? '今天' : '那天'} ${pomoDay.n} 个番茄 · 专注 ${fmtDurMin((pomoDay.ms || 0) / 60000)}` });
  }

  if (!entries.length && !status.run) {
    container.createDiv({ cls: 'river-empty', text: '这天的河流是空的' });
    return;
  }

  container.createDiv({ cls: 'river-sec-title', text: '一条河' });
  const dayBase = d.clone().startOf('day').valueOf();
  const maxMin = isToday ? Math.min(1440, (status.now - dayBase) / 60000) : 1440;
  renderTimeline(container, segs, (a, b) => {
    if (a >= maxMin) return;
    const end = Math.min(b, maxMin);
    if (end <= a) return;
    new EntryModal(plugin.app, plugin, { startMs: dayBase + a * 60000, endMs: dayBase + end * 60000 }).open();
  });

  container.createDiv({ cls: 'river-sec-title', text: '都花在哪' });
  renderDonut(container, segs, totalMin);

  /* 这段是「回顾」带来的那部分：那天的每一段都能点 */
  container.createDiv({ cls: 'river-sec-title', text: '这段做了什么' });
  const list = container.createDiv({ cls: 'river-log-list' });
  entries.slice().reverse().forEach((e) => {
    if (e.kind !== 'time' && e.kind !== 'point') {
      const prow = list.createDiv({ cls: 'river-log is-plain' });
      const pbar = prow.createDiv({ cls: 'river-log-bar' });
      pbar.style.background = 'var(--background-modifier-border)';
      const pmain = prow.createDiv({ cls: 'river-log-main' });
      pmain.createDiv({ cls: 'river-log-name', text: e.text });
      return;
    }
    const row = list.createDiv({ cls: 'river-log' });
    const cbar = row.createDiv({ cls: 'river-log-bar' });
    cbar.style.background = colorForEntry(entryGroupName(e));
    const main = row.createDiv({ cls: 'river-log-main' });
    main.createDiv({ cls: 'river-log-name', text: e.text });
    main.createDiv({ cls: 'river-log-time', text: `${e.approximate ? '约 ' : ''}${hmFromMin(e.startMin)}${e.kind === 'point' ? ' · 时间点' : `–${hmFromMin(e.endMin % 1440)}`}${e.category ? ` · ${e.category}` : ''}` });
    row.createDiv({ cls: 'river-log-dur', text: e.kind === 'point' ? '◆' : fmtDurMin(entryMin(e)) });
    row.onclick = () => (isToday
      ? new EntryModal(plugin.app, plugin, { entry: e }).open()
      : plugin.openDayNote(day, plugin.app));
  });
}

/* 月视图：一个月一条河 */
async function renderMonthPane(container, plugin) {
  const monthKey = plugin.historyMonth();
  const monthLabel = moment(`${monthKey}-01`, 'YYYY-MM-DD').format('YYYY年M月');
  const nowMonth = moment().format('YYYY-MM');
  const today = todayKey();
  const data = await plugin.readMonthStats(monthKey);
  const totalMin = data.reduce((a, x) => a + x.totalMin, 0);
  const maxMin = data.reduce((a, x) => Math.max(a, x.totalMin), 0) || 1;
  const activeDays = data.filter((x) => x.totalMin > 0 || x.pointCount > 0).length;
  const pointCount = data.reduce((sum, x) => sum + (x.pointCount || 0), 0);

  /* 月份条 */
  const bar = container.createDiv({ cls: 'river-hist-bar' });
  const prev = bar.createEl('button', { cls: 'river-hist-arrow', text: '‹' });
  prev.onclick = () => plugin.historyMonthStep(-1);
  const mid = bar.createDiv({ cls: 'river-hist-day' });
  mid.createSpan({ text: monthLabel });
  const next = bar.createEl('button', { cls: 'river-hist-arrow', text: '›' });
  if (monthKey >= nowMonth) next.addClass('is-off');
  else next.onclick = () => plugin.historyMonthStep(1);

  const sub = container.createDiv({ cls: 'river-hist-sub' });
  sub.createSpan({
    text: activeDays > 0 ? `共 ${fmtDurMin(totalMin)} · ${pointCount} 个时间点 · 记了 ${activeDays} 天` : '这个月还没有记录'
  });

  /* 星期表头 + 网格 */
  const grid = monthGrid(monthKey);
  const byDay = new Map(data.map((x) => [x.day, x]));
  const head = container.createDiv({ cls: 'river-month-head' });
  ['一', '二', '三', '四', '五', '六', '日'].forEach((t) => head.createSpan({ text: t }));

  const body = container.createDiv({ cls: 'river-month-grid' });
  for (const row of grid.weeks) {
    for (const cell of row) {
      if (!cell) {
        body.createDiv({ cls: 'river-mcell is-empty' });
        continue;
      }
      const info = byDay.get(cell.day) || { totals: [], totalMin: 0 };
      const btn = body.createEl('button', { cls: 'river-mcell' });
      btn.createDiv({ cls: 'river-mnum' + (cell.day === today ? ' is-today' : ''), text: String(cell.num) });
      if (info.pointCount) btn.createDiv({ cls: 'river-point-count', text: `◆ ${info.pointCount}` });
      const barEl = btn.createDiv({ cls: 'river-mbar' });
      if (info.totalMin > 0) {
        const h = Math.max(3, Math.round((info.totalMin / maxMin) * 46));
        const stack = barEl.createDiv({ cls: 'river-mstack' });
        stack.style.height = `${h}px`;
        for (const t of info.totals) {
          const seg = stack.createDiv({ cls: 'river-mseg' });
          seg.style.height = `${Math.max(2, Math.round((t.min / info.totalMin) * 100))}%`;
          seg.style.background = t.color;
          seg.setAttr('title', `${t.name} · ${fmtDurMin(t.min)}`);
        }
      }
      btn.onclick = () => plugin.openReportDay(cell.day);
    }
  }

  /* 这个月都花在哪 */
  const legendMap = new Map();
  for (const d of data) {
    for (const t of d.totals) {
      const cur = legendMap.get(t.name) || { name: t.name, color: t.color, min: 0 };
      cur.min += t.min;
      legendMap.set(t.name, cur);
    }
  }
  const legendArr = [...legendMap.values()].sort((a, b) => b.min - a.min).slice(0, 6);
  if (legendArr.length) {
    container.createDiv({ cls: 'river-sec-title', text: '这个月都花在哪' });
    const legend = container.createDiv({ cls: 'river-month-legend' });
    legendArr.forEach((t) => {
      const chip = legend.createDiv({ cls: 'river-mlegend' });
      const dot = chip.createEl('i');
      dot.style.background = t.color;
      chip.createSpan({ cls: 'river-mlegend-nm', text: t.name });
      chip.createSpan({ cls: 'river-mlegend-vl', text: fmtDurMin(t.min) });
    });
  }
}

/** 今天收掉的番茄，排成和「计时」页一样的行 */
function renderPomoLog(container, plugin) {
  const rows = plugin.pomoLogToday();
  if (!rows.length && !plugin.settings.pomo) return;
  container.createDiv({ cls: 'river-sec-title', text: '今天的番茄' });
  const list = container.createDiv({ cls: 'river-log-list' });
  if (!rows.length) {
    list.createDiv({ cls: 'river-empty', text: '这一颗收完，这里就有记录了' });
    return;
  }
  rows.slice().reverse().forEach((r) => {
    const row = list.createDiv({ cls: 'river-log is-pomo' });
    const bar = row.createDiv({ cls: 'river-log-bar' });
    bar.style.background = '#ef4444';
    const main = row.createDiv({ cls: 'river-log-main' });
    const nm = main.createDiv({ cls: 'river-log-name is-with-icon' });
    riverIconSpan(nm, 'river-inline-ic', 'timer');
    nm.createSpan({ text: r.task || '专注' });
    main.createDiv({ cls: 'river-log-time', text: `${fmtHM(r.start)}–${fmtHM(r.end)}` });
    row.createDiv({ cls: 'river-log-dur', text: `${r.min} 分` });
  });
}

/** 短按 = 选中，长按 = 编辑；同一个按钮两种手势 */
function bindTapAndHold(el, onTap, onHold) {
  let timer = null;
  let held = false;
  const stop = () => { if (timer) { clearTimeout(timer); timer = null; } };
  el.addEventListener('pointerdown', () => {
    held = false;
    stop();
    timer = setTimeout(() => { timer = null; held = true; onHold(); }, 550);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((name) => el.addEventListener(name, stop));
  el.onclick = (ev) => {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (held) { held = false; return; }
    stop();
    onTap();
  };
}

/* ---------------- 番茄钟面板 ---------------- */

function renderPomoPane(container, plugin) {
  const s = plugin.settings;
  const p = s.pomo || null;
  const now = Date.now();
  const breakMin = Math.max(1, Number(s.pomoBreak) || 5);
  const longMin = Math.max(1, Number(s.pomoLong) || 15);
  const every = Math.max(1, Number(s.pomoEvery) || 4);
  const presets = normPomoPresets(s.pomoPresets);
  let pickMin = plugin.pomoPickedMin();
  const today = plugin.pomoToday();

  const bar = container.createDiv({ cls: 'river-datebar' });
  const left = bar.createDiv({ cls: 'river-date' });
  left.createSpan({ text: moment().format('M月D日') });
  left.createSpan({ cls: 'river-wd', text: moment().format('dddd') });
  const right = bar.createDiv({ cls: 'river-total' });
  right.createSpan({ text: '今天 ' });
  riverIconSpan(right, 'river-pomo-ic', 'timer');
  right.createEl('b', { text: String(today.n) });
  right.createSpan({ text: ' 个' });

  const isBreak = !!p && p.phase === 'break';
  const name = p ? p.task : '';
  const color = isBreak ? '#14b8a6' : colorForEntry(name || '专注');

  const card = container.createDiv({ cls: 'river-pomo' + (isBreak ? ' is-break' : '') });
  card.style.background = `linear-gradient(150deg, ${color}, ${darken(color, 0.4)})`;

  const top = card.createDiv({ cls: 'river-pomo-top' });
  riverIconSpan(top, 'river-pomo-ic', isBreak ? 'coffee' : 'timer');
  top.createSpan({ cls: 'river-pomo-mode', text: p ? (isBreak ? '休息中' : (p.paused ? '专注 · 已暂停' : '专注中')) : '番茄钟' });
  if (p) top.createSpan({ cls: 'river-pomo-task', text: p.task });

  const focusMs = pickMin * 60000;
  const remain = p ? pomoRemainMs(p, now) : focusMs;
  const totalMs = p ? (p.totalMs || focusMs) : focusMs;
  const frac = totalMs > 0 ? Math.max(0, Math.min(1, remain / totalMs)) : 0;

  const ringWrap = card.createDiv({ cls: 'river-pomo-ring' });
  const R = 70;
  const C = 2 * Math.PI * R;
  ringWrap.innerHTML = '<svg viewBox="0 0 160 160" class="river-pomo-svg">'
    + `<circle cx="80" cy="80" r="${R}" class="river-pomo-track"/>`
    + `<circle cx="80" cy="80" r="${R}" class="river-pomo-arc" `
    + `stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(2)}" `
    + 'transform="rotate(-90 80 80)"/></svg>';
  ringWrap.createDiv({ cls: 'river-pomo-clock', text: pomoClock(remain) });
  ringWrap.createDiv({
    cls: 'river-pomo-cap',
    text: !p ? `专注 ${pickMin} 分钟` : (p.paused ? '已暂停' : (isBreak ? '休息一下' : `专注 ${Math.round((p.totalMs || focusMs) / 60000)} 分钟`))
  });

  if (p) {
    const btns = card.createDiv({ cls: 'river-pomo-btns' });
    const mk = (text, cls, fn) => {
      const b = btns.createEl('button', { cls: `river-stop ${cls || ''}`.trim(), text });
      b.onclick = (e) => { e.stopPropagation(); fn(); };
      return b;
    };
    if (p.paused) mk('继续', '', () => plugin.pomoResume());
    else mk('暂停', '', () => plugin.pomoPause());
    if (isBreak) {
      mk('结束休息', 'is-ghost', () => plugin.pomoSkip());
    } else {
      mk('跳过专注', 'is-ghost', () => plugin.pomoSkip());
      mk('放弃番茄', 'is-danger', () => plugin.pomoStop());
    }
  } else {
    // 占住按钮那一行的高度：开始前后卡片一样大，不跳
    card.createDiv({ cls: 'river-pomo-btns is-placeholder' });
  }

  /* 空闲时：这里只管理常用时间和记录；开始番茄统一在计时页的模式条里 */
  if (!p) {
    container.createDiv({ cls: 'river-sec-title', text: '常用番茄时间' });

    const grid = container.createDiv({ cls: 'river-pomo-presets' });
    container.createDiv({ cls: 'river-pomo-note', text: '长按可修改常用时间，点一下选中' });

    const paintPick = (min) => {
      pickMin = min;
      grid.querySelectorAll('.river-pomo-chip').forEach((c) => {
        if (!c.dataset || !c.dataset.min) return;
        if (c.dataset.min === String(min)) c.addClass('is-on');
        else c.removeClass('is-on');
      });
      const clockEl = container.querySelector('.river-pomo-clock');
      if (clockEl) clockEl.setText(pomoClock(min * 60000));
      const capEl = container.querySelector('.river-pomo-cap');
      if (capEl) capEl.setText(`专注 ${min} 分钟`);
      const hintEl = container.querySelector('.river-pomo-hint');
      if (hintEl) hintEl.setText(pomoRuleText(min, breakMin, longMin, every));
    };

    presets.forEach((min, i) => {
      const chip = grid.createEl('button', {
        cls: 'river-pomo-chip' + (min === pickMin ? ' is-on' : ''),
        text: pomoClock(min * 60000)
      });
      chip.dataset.min = String(min);
      bindTapAndHold(
        chip,
        async () => { paintPick(min); await plugin.setPomoPick(min); },
        () => new PomoPresetModal(plugin.app, plugin, { index: i, minutes: min }).open()
      );
    });

    const plus = grid.createEl('button', { cls: 'river-pomo-chip is-add', text: '＋' });
    plus.onclick = () => new PomoPresetModal(plugin.app, plugin, { minutes: 30 }).open();

    container.createDiv({ cls: 'river-pomo-redirect', text: '开始番茄请切到「计时」页顶部选择「番茄」模式；这里只保留记录和常用时长设置。' });
  }

  renderPomoLog(container, plugin);

  const hint = container.createDiv({ cls: 'river-pomo-hint' });
  hint.setText(pomoRuleText(pickMin, breakMin, longMin, every));
  hint.onclick = () => {
    try {
      plugin.app.setting.open();
      plugin.app.setting.openTabById('time-river');
    } catch (e) { /* 老版本没有这个入口就算了 */ }
  };
}

/* ---------------- 面板视图 ---------------- */

/** 手机端的河流面板：全屏 Modal，关闭后回到打开前的笔记，不占用主视图 */
function themeRiverModal(modal, river) { try { require('../theme').themeModal(modal, river && river.p ? river.p : river); } catch (_) { /* ignore */ } }
class RiverPanelModal extends Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this._seq = 0;
    this._lastKey = '';
    this._hostEl = null;
    this._tickTimer = null;
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    this.modalEl.addClass('river-panel-modal');
    this.titleEl.setText('Time River');
    this._hostEl = this.contentEl.createDiv({ cls: 'river-panel-modal-host' });
    this.plugin._openViews = (this.plugin._openViews || 0) + 1;
    if (this.plugin._startUiTicker) this.plugin._startUiTicker();
    this._tickTimer = window.setInterval(() => this.tick(), 1000);
    void this.refresh();
  }

  onClose() {
    if (this._tickTimer) window.clearInterval(this._tickTimer);
    this._tickTimer = null;
    if (this.plugin._panelModal === this) this.plugin._panelModal = null;
    this.plugin._openViews = Math.max(0, (this.plugin._openViews || 1) - 1);
    if (!this.plugin._openViews && this.plugin._stopUiTicker) this.plugin._stopUiTicker();
    this.contentEl.empty();
  }

  tick() {
    if (!this._hostEl) return;
    RiverPanelView.prototype.tick.call({ contentEl: this._hostEl, plugin: this.plugin });
  }

  refresh() {
    if (!this._hostEl) return Promise.resolve();
    const modal = this;
    // 让视图的刷新指纹和序号真正存在弹窗实例上：否则每次都是新对象，
    // 数据没变也会整块重绘，异步刷新也没法丢弃过期结果。
    const host = {
      contentEl: this._hostEl,
      plugin: this.plugin,
      tick: () => modal.tick(),
      refresh: () => modal.refresh(),
      get _seq() { return modal._seq; },
      set _seq(v) { modal._seq = v; },
      get _lastKey() { return modal._lastKey; },
      set _lastKey(v) { modal._lastKey = v; }
    };
    return RiverPanelView.prototype.refresh.call(host);
  }
}

class RiverPanelView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this._seq = 0;
    this._lastKey = '';
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return 'Time River'; }
  getIcon() { return 'activity'; }

  async onOpen() {
    this.plugin._openViews = (this.plugin._openViews || 0) + 1;
    if (this.plugin._startUiTicker) this.plugin._startUiTicker();
    // 主页面的整体刷新间隔较长，只负责数据变化；计时数字单独每秒轻量更新。
    this._tickTimer = window.setInterval(() => this.tick(), 1000);
    this.registerInterval(this._tickTimer);
    await this.refresh();
  }

  async onClose() {
    if (this._tickTimer) window.clearInterval(this._tickTimer);
    this._tickTimer = null;
    this.plugin._openViews = Math.max(0, (this.plugin._openViews || 1) - 1);
    if (!this.plugin._openViews && this.plugin._stopUiTicker) this.plugin._stopUiTicker();
  }

  /** 只改计时器文字，不重绘整块，避免闪烁 */
  tick() {
    const now = Date.now();
    const run = this.plugin.settings.running;
    const p = this.plugin.settings.pomo;
    const el = this.contentEl.querySelector('.river-timer');
    if (el && run && !p) el.setText(fmtClock(activeRunMs(run, now)));

    const totalEl = this.contentEl.querySelector('.river-total-live');
    if (totalEl && typeof this.contentEl._riverBaseMin === 'number') {
      const extra = activeRunMs(run, now) / 60000;
      totalEl.setText(fmtDurMin(this.contentEl._riverBaseMin + extra));
    }
    if (run) {
      const dur = this.contentEl.querySelector('.river-log.is-running .river-log-dur');
      if (dur) dur.setText(fmtDurMin(activeRunMs(run, now) / 60000));
    }

    if (p && !p.paused) {
      const t = pomoClock(pomoRemainMs(p, now));
      this.contentEl.querySelectorAll('.river-pomo-clock, .river-card-clock').forEach((n) => n.setText(t));
    }
  }

  async refresh() {
    // 正在输入就什么都别动，下次刷新再重建（否则指纹会被提前记下，界面永远不更新）
    const active = document.activeElement;
    if (active && this.contentEl.contains(active) && isRiverTextEntry(active)) {
      this._lastKey = '';
      return;
    }
    const seq = ++this._seq;
    const tab = this.plugin.settings.uiTab || 'timer';
    const mode = tab === 'reports'
      ? (this.plugin.settings.reportMode === 'month' ? 'month' : 'day')
      : '';
    const day = tab === 'reports'
      ? (mode === 'month' ? this.plugin.historyMonth() : this.plugin.historyDay())
      : todayKey();
    if (mode === 'month') {
      // 先把整月数据读一次并填好每天缓存，下面 buildStatus / 渲染都会命中缓存，避免再读同一文件。
      await this.plugin.readMonthStats(this.plugin.historyMonth());
      if (seq !== this._seq) return;
    }
    const status = await this.plugin.buildStatus();
    if (seq !== this._seq) return;
    const pomo = this.plugin.settings.pomo;
    const stamp = mode === 'month'
      ? this.plugin.monthStamp(this.plugin.historyMonth())
      : (this.plugin.dayStamp ? this.plugin.dayStamp(day) : '');
    const extra = {
      tab,
      mode,
      day,
      stamp,
      pomo: pomo ? `${pomo.phase}:${pomo.start}:${pomo.paused ? 1 : 0}` : '-',
      err: this.plugin.lastWriteError ? 1 : 0,
      undo: (this.plugin.undoStack || []).length
    };

    const key = statusKey(status, extra);
    if (key === this._lastKey && this.contentEl.firstChild) {
      this.tick(); // 数据没变，只把秒数推一下
      return;
    }
    this._lastKey = key;

    await renderRiverUI(this.contentEl, this.plugin, {
      tab,
      status,
      refresh: () => this.refresh()
    });
    if (seq !== this._seq) return;
  }
}

/* ---------------- 日记内嵌块 ---------------- */

class RiverBlock extends MarkdownRenderChild {
  constructor(el, plugin, source) {
    super(el);
    this.plugin = plugin;
    this.source = source || '';
  }

  async onload() {
    this.containerEl.addClass('river-block');
    this.registerInterval(window.setInterval(() => this.tick(), 1000));
    await this.renderAgain();
  }

  tick() {
    const now = Date.now();
    const run = this.plugin.settings.running;
    const p = this.plugin.settings.pomo;
    const el = this.containerEl.querySelector('.river-timer');
    if (el && run && !p) el.setText(fmtClock(activeRunMs(run, now)));
    if (p && !p.paused) {
      const t = pomoClock(pomoRemainMs(p, now));
      this.containerEl.querySelectorAll('.river-pomo-clock, .river-card-clock').forEach((n) => n.setText(t));
    }
  }

  async renderAgain() {
    await renderRiverUI(this.containerEl, this.plugin, { compact: true });
  }
}

/* ---------------- 弹窗：补一段 ---------------- */

class EntryModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts || {};
    this.entry = this.opts.entry || null;
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    const { contentEl } = this;
    contentEl.addClass('river-entry-modal');
    const editing = !!this.entry;
    const point = this.entry ? this.entry.kind === 'point' : !!this.opts.point;
    contentEl.createEl('h3', { text: point ? (editing ? '修改时间点' : '记一个时间点') : (editing ? '改这一段' : '补一段') });

    const base = dayStartMs();
    const toInput = (min) => `${pad2(Math.floor((min % 1440) / 60))}:${pad2(min % 60)}`;

    const times = contentEl.createDiv({ cls: 'river-times' });
    const startInput = times.createEl('input', { type: 'time', cls: 'river-time-input' });
    const endInput = times.createEl('input', { type: 'time', cls: 'river-time-input' });
    const separator = times.createSpan({ cls: 'river-times-sep', text: '→' });
    if (point) { endInput.hidden = true; separator.hidden = true; }

    if (editing) {
      startInput.value = toInput(this.entry.startMin);
      endInput.value = toInput(this.entry.endMin);
    } else {
      startInput.value = msToTimeStr(this.opts.startMs || Date.now() - 1800000);
      endInput.value = msToTimeStr(this.opts.endMs || Date.now());
    }

    const durHint = contentEl.createDiv({ cls: 'river-times-sep' });
    durHint.style.fontSize = '12px';
    durHint.style.marginBottom = '8px';

    const input = contentEl.createEl('input', {
      type: 'text', cls: 'river-modal-input', attr: { placeholder: '这段时间在干嘛' }
    });
    if (editing) input.value = this.entry.text;
    else if (this.opts.text) input.value = this.opts.text;

    const binding = riverBindingControls(contentEl, this.plugin, {
      category: editing ? this.entry.category : (this.opts.category || ''),
      task: editing ? this.entry.task : (this.opts.task || null)
    });
    let approximate = !!this.entry?.approximate;
    if (!point) {
      const approxRow = contentEl.createDiv({ cls: 'river-approx-row' });
      const approxToggle = approxRow.createEl('input', { type: 'checkbox' });
      approxToggle.checked = approximate;
      approxToggle.setAttribute('aria-label', '模糊时间');
      approxRow.createSpan({ text: '这是大概时间（模糊记录）' });
      approxToggle.onchange = () => { approximate = approxToggle.checked; };
    }
    const recMin = editing ? this.entry.durMin : null;
    const updateHint = () => {
      if (point) { durHint.setText('只记这一刻，不计入时长，也不打断正在进行的活动'); return; }
      const s = timeStrToMs(startInput.value, todayKey());
      const e = timeStrToMs(endInput.value, todayKey());
      if (s === null || e === null) { durHint.setText(''); return; }
      const span = e > s ? e - s : e + 24 * 3600 * 1000 - s;
      durHint.setText(recMin != null ? `跨度 ${fmtDuration(span)} · 记为 ${fmtDurMin(recMin)}` : fmtDuration(span));
    };
    startInput.addEventListener('input', updateHint);
    endInput.addEventListener('input', updateHint);
    updateHint();

    const row = contentEl.createDiv({ cls: 'river-modal-actions' });
    if (editing) {
      const del = row.createEl('button', { cls: 'river-modal-del', text: '删掉' });
      del.onclick = async () => {
        this.close();
        await this.plugin.deleteEntry(this.entry.raw);
      };
    }
    const cancel = row.createEl('button', { text: '算了' });
    const ok = row.createEl('button', { cls: 'mod-cta', text: editing ? '改好' : '写进去' });

    const submit = async () => {
      const day = todayKey();
      const s = timeStrToMs(startInput.value, day);
      let e = timeStrToMs(endInput.value, day);
      if (s === null || (!point && e === null)) { new Notice('时间没填对'); return; }
      if (!point && e <= s) e += 24 * 3600 * 1000;
      const text = input.value.trim();
      if (!text) { new Notice('写点什么再存'); return; }
      if (ok.disabled) return;
      ok.disabled = true;
      let okSave;
      const category = binding.getCategory();
      const task = binding.getTask();
      try {
        okSave = point ? await this.plugin.savePoint(s, text, category, this.entry?.raw, task)
          : editing ? await this.plugin.updateEntry(this.entry.raw, s, e, text, category, task)
          : await this.plugin.addEntry(s, e, text, category, approximate, task);
      } finally { ok.disabled = false; }
      if (okSave) await this.plugin.saveSettings();
      if (okSave) this.close();
    };
    ok.onclick = submit;
    cancel.onclick = () => this.close();
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229 && !ev.repeat) { ev.preventDefault(); submit(); }
    });
    input.focus();
    void base;
  }

  onClose() { this.contentEl.empty(); }
}

/* ---------------- 弹窗：选活动 ---------------- */

class QuickStartModal extends Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    const { contentEl } = this;
    contentEl.addClass('river-entry-modal');
    contentEl.createEl('h3', { text: '现在在干嘛' });

    const input = contentEl.createEl('input', {
      type: 'text', cls: 'river-modal-input', attr: { placeholder: '打完回车就开始' }
    });
    const binding = riverBindingControls(contentEl, this.plugin, {});
    const row = contentEl.createDiv({ cls: 'river-modal-actions' });
    const stopBtn = row.createEl('button', { text: '停止当前' });
    const ok = row.createEl('button', { cls: 'mod-cta', text: '开始' });

    const submit = async () => {
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      const category = binding.getCategory();
      const task = binding.getTask();
      this.close();
      await this.plugin.startWith(v, category, task);
    };
    ok.onclick = submit;
    stopBtn.onclick = async () => { this.close(); await this.plugin.stopCurrent(); };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229 && !ev.repeat) { ev.preventDefault(); submit(); }
    });
    input.focus();
  }

  onClose() { this.contentEl.empty(); }
}

/* ---------------- 弹窗：跑了半天的还在跑 ---------------- */

class StaleSessionModal extends Modal {
  constructor(app, plugin, run) {
    super(app);
    this.plugin = plugin;
    this.run = run;
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    const { contentEl } = this;
    contentEl.addClass('river-entry-modal');
    contentEl.createEl('h3', { text: '这段还在跑' });
    contentEl.createDiv({
      cls: 'river-modal-range',
      text: `「${this.run.name}」从 ${fmtHM(this.run.start)} 跑到刚才，已经 ${fmtDuration(activeRunMs(this.run, Date.now()))}`
    });
    contentEl.createDiv({ cls: 'river-times-sep', text: '是忘了切下一件事吗？' });

    const row = contentEl.createDiv({ cls: 'river-times' });
    row.createSpan({ cls: 'river-times-sep', text: '停止在' });
    const input = row.createEl('input', { type: 'time', cls: 'river-time-input' });
    input.value = msToTimeStr(Date.now());

    const actions = contentEl.createDiv({ cls: 'river-modal-actions' });
    const keep = actions.createEl('button', { text: '继续跑' });
    const stopAt = actions.createEl('button', { text: '按上面的时间' });
    const stopNow = actions.createEl('button', { cls: 'mod-cta', text: '停止在现在' });

    keep.onclick = () => this.close();
    stopNow.onclick = async () => { this.close(); await this.plugin.finishStale(this.run, Date.now()); };
    stopAt.onclick = async () => {
      const t = timeStrToMs(input.value, todayKey());
      this.close();
      await this.plugin.finishStale(this.run, t == null ? Date.now() : t);
    };
  }

  onClose() { this.contentEl.empty(); }
}

/* ---------------- 弹窗：改常用番茄时间 ---------------- */

class PomoPresetModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts || {};
  }

  onOpen() {
    themeRiverModal(this, this.plugin);
    const { contentEl } = this;
    contentEl.addClass('river-entry-modal');
    const editing = typeof this.opts.index === 'number';
    contentEl.createEl('h3', { text: editing ? '改这个常用时间' : '加一个常用时间' });

    const row = contentEl.createDiv({ cls: 'river-times' });
    const input = row.createEl('input', {
      type: 'number', cls: 'river-time-input river-pomo-input',
      attr: { min: '1', max: '180', inputmode: 'numeric' }
    });
    input.value = String(normPomoMin(this.opts.minutes) || 25);
    row.createSpan({ cls: 'river-times-sep', text: '分钟' });

    const actions = contentEl.createDiv({ cls: 'river-modal-actions' });
    if (editing) {
      const del = actions.createEl('button', { cls: 'river-modal-del', text: '删掉' });
      del.onclick = async () => {
        this.close();
        await this.plugin.removePomoPreset(this.opts.index);
      };
    }
    const cancel = actions.createEl('button', { text: '算了' });
    const ok = actions.createEl('button', { cls: 'mod-cta', text: '存下' });

    const submit = async () => {
      const min = normPomoMin(input.value);
      if (!min) { new Notice('时长得在 1–180 分钟之间'); return; }
      const done = editing
        ? await this.plugin.setPomoPreset(this.opts.index, min)
        : await this.plugin.addPomoPreset(min);
      if (done) this.close();
    };
    ok.onclick = submit;
    cancel.onclick = () => this.close();
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229 && !ev.repeat) { ev.preventDefault(); submit(); }
    });
    input.focus();
    if (input.select) input.select();
  }

  onClose() { this.contentEl.empty(); }
}

/* ---------------- 设置 ---------------- */

class RiverSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName('日记文件夹')
      .setDesc('跟核心「日记」设置里的文件夹一致')
      .addText((t) => t.setValue(this.plugin.settings.dailyFolder)
        .onChange(async (v) => {
          this.plugin.settings.dailyFolder = v.trim() || '日记';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('日记路径格式')
      .setDesc('moment 格式，跟核心日记设置一致')
      .addText((t) => t.setValue(this.plugin.settings.dailyFormat)
        .onChange(async (v) => {
          this.plugin.settings.dailyFormat = v.trim() || 'YYYY/MM/YYYY-MM-DD';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('河流小节关键词')
      .setDesc('标题里含这个词就算河流小节')
      .addText((t) => t.setValue(this.plugin.settings.sectionWord)
        .onChange(async (v) => {
          this.plugin.settings.sectionWord = v.trim() || '河流';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('新日记用哪份模板')
      .setDesc('填模板文件的路径，比如 模板/日记.md。留空就用 Templater 里配的文件夹模板')
      .addText((t) => t.setValue(this.plugin.settings.templatePath || '')
        .onChange(async (v) => {
          this.plugin.settings.templatePath = v.trim();
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('少于多少秒不记')
      .setDesc('点错了没超过这个时长，就不写行，直接并进下一段')
      .addText((t) => t.setValue(String(this.plugin.settings.minSeconds))
        .onChange(async (v) => {
          const n = parseInt(v, 10);
          if (Number.isFinite(n) && n >= 0) {
            this.plugin.settings.minSeconds = n;
            await this.plugin.saveSettings();
          }
        }));

    new Setting(containerEl)
      .setName('空档提示（分钟）')
      .setDesc('上一段结束到现在超过这么多分钟就提醒补记')
      .addText((t) => t.setValue(String(this.plugin.settings.gapMinutes))
        .onChange(async (v) => {
          const n = parseInt(v, 10);
          if (Number.isFinite(n) && n >= 0) {
            this.plugin.settings.gapMinutes = n;
            await this.plugin.saveSettings();
          }
        }));

    containerEl.createEl('h3', { text: '番茄钟' });

    const numSetting = (name, desc, key, min) => {
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addText((t) => t.setValue(String(this.plugin.settings[key]))
          .onChange(async (v) => {
            const n = parseInt(v, 10);
            if (Number.isFinite(n) && n >= (min == null ? 1 : min)) {
              this.plugin.settings[key] = n;
              await this.plugin.saveSettings();
            }
          }));
    };

    new Setting(containerEl)
      .setName('常用番茄时间')
      .setDesc('「专注」页那排按钮，用逗号隔开（分钟）；面板里长按也能改')
      .addText((t) => t.setValue(normPomoPresets(this.plugin.settings.pomoPresets).join(', '))
        .onChange(async (v) => {
          const list = String(v).split(/[,，\s]+/).map((x) => normPomoMin(x)).filter((x) => x !== null);
          if (!list.length) return;
          this.plugin.settings.pomoPresets = list.slice(0, 8);
          if (list.indexOf(this.plugin.settings.pomoPick) === -1) this.plugin.settings.pomoPick = list[0];
          await this.plugin.saveSettings();
          this.plugin.refreshPanels();
        }));
    numSetting('短休息（分钟）', '一个番茄之后歇多久，默认 5', 'pomoBreak', 1);
    numSetting('长休息（分钟）', '几个番茄之后歇久一点，默认 15', 'pomoLong', 1);
    numSetting('几个番茄一次长休息', '默认 4 个', 'pomoEvery', 1);

    new Setting(containerEl)
      .setName('番茄和这段时间联动')
      .setDesc('开着：番茄页的暂停、跳过、放弃、到点都同步到计时页，日记里刚好落一行；关掉就两边各管各的')
      .addToggle((t) => t.setValue(this.plugin.settings.pomoStopRiver !== false)
        .onChange(async (v) => {
          this.plugin.settings.pomoStopRiver = v;
          await this.plugin.saveSettings();
        }));


    const hint = containerEl.createDiv({ cls: 'river-setting-hint' });
    hint.createEl('p', { text: '没有固定选项：面板里直接打字，回车就开始，打新的就切换。' });
    hint.createEl('p', { text: '在日记里写一行 ```river 就能直接内嵌这个面板。' });
    hint.createEl('p', { text: '外部一步打点：obsidian://time-river?do=start&name=健身' });
    hint.createEl('p', { text: '补一段过去的时间：obsidian://time-river?do=start&name=健身&minutes=20' });
    hint.createEl('p', { text: '直接开番茄：obsidian://time-river?do=pomo&name=写作业&minutes=40' });
  }
}

/* 给测试用的内部函数；插件本身不依赖它 */
RiverLogPlugin.__internals = {
  ENTRY_RE,
  POINT_RE,
  pointLine,
  normalizeTask,
  taskLinkText,
  splitTaskLink,
  splitCategory,
  categorySuffix,
  cleanCategory,
  splitDurSuffix,
  entryMin,
  fmtDurSuffix,
  entryLine,
  normalizeWidths,
  parseSection,
  insertIntoSection,
  finishSegment,
  ZH_COLORS,
  colorForEntry,
  fgForBg,
  categoryGroupName,
  entryGroupName,
  collectSegments,
  statsOf,
  fmtDuration,
  fmtClock,
  fmtDurMin,
  fmtDurCompact,
  renderTimeline,
  renderDonut,
  pomoClock,
  pomoRemainMs,
  pomoIsLongBreak,
  normPomoMin,
  normPomoPresets,
  statusKey,
  parseDayContent,
  monthGrid,
  dayTotals,
  renderRiverUI,
  renderPomoPane,
  EntryModal,
  QuickStartModal
};

module.exports = RiverLogPlugin;
module.exports.renderRiverUI = renderRiverUI;
module.exports.RiverPanelView = RiverPanelView;
