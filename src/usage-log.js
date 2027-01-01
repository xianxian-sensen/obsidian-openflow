'use strict';
/*
 * src/usage-log.js — 临时的功能入口使用计数（埋点）。
 *
 * 约束：
 *   - 只记录「入口 id + 时间戳」，不记录笔记标题、正文、路径、标签等内容；
 *   - 不联网、不注册、不上传；
 *   - 数据存在插件目录自己的 log.json（一行一条 JSON 数组），不写库内任何文件；
 *   - 不限制天数与条数；文件变大时提醒清理，可在设置里一键清空；
 *   - 写入按 5 秒合并批量追加，不在每次点击时落盘；
 *   - 设置开关关闭后不再记录、不再写入；
 *   - 所有埋点逻辑都在本文件，入口处只调用 track(id)；删除本文件与 track 调用即可移除。
 */
const { Modal, Notice } = require('obsidian');

const CONFIG = {
  flushMs: 5000,
  warnBytes: 200 * 1024, // 约 200KB 时提醒清理，之后每增长这一量级再提醒一次
};

const KNOWN = [
  ['报表页签', [
    ['view:report:overview', '报表 · 总览'],
    ['view:report:tasks', '报表 · 任务'],
    ['view:report:projects', '报表 · 项目'],
    ['view:report:notes', '报表 · 笔记'],
    ['view:report:clippings', '报表 · 剪藏'],
    ['view:report:areas', '报表 · 领域'],
    ['view:report:time', '报表 · 时间'],
  ]],
  ['时间子视图', [
    ['view:report:time:checkin', '时间 · 打卡统计'],
    ['view:report:time:river', '时间 · 河流'],
    ['view:report:time:countdown', '时间 · 倒数纪念'],
    ['view:report:time:life', '时间 · 人生余额'],
    ['view:report:time:curve', '时间 · 人生曲线'],
    ['view:report:time:words', '时间 · 字数统计'],
    ['view:report:time:activity', '时间 · 活跃时段'],
  ]],
  ['面板页签', [
    ['view:panel:dock', '面板 · 动作'],
    ['view:panel:capture', '面板 · 速记'],
    ['view:panel:recent', '面板 · 收藏'],
    ['view:panel:creation', '面板 · 创作'],
    ['view:panel:river', '面板 · 河流'],
    ['view:panel:checkin', '面板 · 打卡'],
  ]],
  ['行动页签', [
    ['view:action:overview', '行动 · 总览'],
    ['view:action:list', '行动 · 今日行动'],
    ['view:action:calendar', '行动 · 未来规划'],
    ['view:action:reading', '行动 · 未读剪藏'],
  ]],
  ['独立视图与界面', [
    ['view:shop', '商店'],
    ['ui:island', '当日灵动岛'],
  ]],
  ['命令面板', [
    ['cmd:manage', '命令 · 管理任务、项目与领域'],
    ['cmd:quick-task', '命令 · 快速新建任务'],
    ['cmd:quick-record', '命令 · 记录一行'],
    ['cmd:new-task', '命令 · 新建任务'],
    ['cmd:task-setup', '命令 · 建立任务仪表盘与模板'],
    ['cmd:dashboard-task', '命令 · 打开任务总览'],
    ['cmd:dashboard-project', '命令 · 打开项目总览'],
    ['cmd:dashboard-calendar', '命令 · 打开项目日历'],
    ['cmd:panel', '命令 · 打开面板'],
    ['cmd:capture', '命令 · 快速捕捉'],
    ['cmd:report', '命令 · 打开报表'],
    ['cmd:action', '命令 · 打开行动清单'],
    ['cmd:shop', '命令 · 打开商店'],
    ['cmd:settings', '命令 · 打开设置'],
    ['cmd:initialize', '命令 · 系统自检'],
    ['cmd:today', '命令 · 打开今天日笔记'],
    ['cmd:complete', '命令 · 完成当前任务或项目'],
    ['cmd:migrate-diary', '命令 · 迁移旧日笔记到日记'],
    ['cmd:import-tasks', '命令 · 把当前笔记的行内待办转成任务'],
    ['cmd:import-tasks-all', '命令 · 把全库的行内待办转成任务'],
  ]],
  ['管理类弹窗', [
    ['modal:management', '任务与项目管理'],
    ['modal:quick-capture', '速记小窗'],
  ]],
];

const LABELS = new Map();
for (const [, items] of KNOWN) for (const [id, label] of items) LABELS.set(id, label);

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,99}$/;

let pluginRef = null;
let filePath = '';
let pending = [];
let timer = null;
let readyPromise = Promise.resolve();
let writeChain = Promise.resolve();
let fileExists = false;
let totalBytes = 0;
let nextWarnBytes = CONFIG.warnBytes;

function pad2(n) { return String(n).padStart(2, '0'); }
function formatTime(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '从未';
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return '从未';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function resolveFilePath(plugin) {
  const vault = plugin && plugin.app && plugin.app.vault;
  const manifest = (plugin && plugin.manifest) || {};
  if (manifest.dir) return String(manifest.dir).replace(/\/+$/, '') + '/log.json';
  const configDir = (vault && vault.configDir) || '.obsidian';
  const id = manifest.id || 'openflow';
  return `${configDir}/plugins/${id}/log.json`;
}

function getAdapter(plugin) {
  try { return plugin && plugin.app && plugin.app.vault && plugin.app.vault.adapter || null; }
  catch (_) { return null; }
}

function isEnabled(plugin) {
  return !(plugin && plugin.settings && plugin.settings.usageLogEnabled === false);
}

function clearTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function scheduleFlush() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    flush().catch(() => {});
  }, CONFIG.flushMs);
  if (timer && typeof timer.unref === 'function') timer.unref();
}

function validEntry(entry) {
  return Array.isArray(entry) && entry.length >= 2
    && typeof entry[0] === 'string' && ID_PATTERN.test(entry[0])
    && Number.isFinite(Number(entry[1])) && Number(entry[1]) > 0;
}

function parseLines(text) {
  const out = [];
  if (!text) return out;
  for (const line of String(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const entry = JSON.parse(trimmed);
      if (validEntry(entry)) out.push([entry[0], Number(entry[1])]);
    } catch (_) { /* 跳过损坏行，不影响其他记录 */ }
  }
  return out;
}

/** 绑定插件实例；读取 log.json 的现有大小用于判断提醒阈值。 */
function attach(plugin) {
  clearTimer();
  pluginRef = plugin || null;
  pending = [];
  filePath = plugin ? resolveFilePath(plugin) : '';
  fileExists = false;
  totalBytes = 0;
  nextWarnBytes = CONFIG.warnBytes;
  writeChain = Promise.resolve();
  readyPromise = (async () => {
    const adapter = getAdapter(plugin);
    if (!adapter || !filePath) return;
    try {
      if (typeof adapter.exists === 'function' && await adapter.exists(filePath)) {
        fileExists = true;
        const st = typeof adapter.stat === 'function' ? await adapter.stat(filePath) : null;
        totalBytes = st && Number.isFinite(st.size) ? st.size : 0;
        nextWarnBytes = (Math.floor(totalBytes / CONFIG.warnBytes) + 1) * CONFIG.warnBytes;
      }
    } catch (_) { /* 读不到就当空文件 */ }
  })();
  return readyPromise;
}

function maybeWarn(plugin, bytes) {
  if (bytes < nextWarnBytes) return;
  nextWarnBytes = (Math.floor(bytes / CONFIG.warnBytes) + 1) * CONFIG.warnBytes;
  try {
    new Notice('OpenFlow：功能入口使用记录已较多，可在 设置 → 高级自定义 中清空。', 8000);
  } catch (_) { /* ignore */ }
}

async function writeBatch(plugin, batch) {
  const adapter = getAdapter(plugin);
  if (!adapter || !filePath) return false;
  const text = batch.map(e => JSON.stringify([e[0], e[1]])).join('\n') + '\n';
  const bytes = text.length;
  try {
    if (fileExists) {
      await adapter.append(filePath, text);
    } else {
      await adapter.write(filePath, text);
      fileExists = true;
    }
    totalBytes += bytes;
    maybeWarn(plugin, totalBytes);
    return true;
  } catch (_) {
    // append 失败时若文件确实不在，退回到新建写入；否则交给下一次 flush 重试
    try {
      if (!fileExists || (typeof adapter.exists === 'function' && !(await adapter.exists(filePath)))) {
        await adapter.write(filePath, text);
        fileExists = true;
        totalBytes = bytes;
        maybeWarn(plugin, totalBytes);
        return true;
      }
    } catch (_) { /* ignore */ }
    return false;
  }
}

/** 把内存里待写批次合并追加到 log.json。 */
function flush() {
  clearTimer();
  const run = async () => {
    await readyPromise;
    const plugin = pluginRef;
    if (!plugin) return false;
    if (!isEnabled(plugin)) { pending = []; return false; }
    if (!pending.length) return false;
    const batch = pending;
    pending = [];
    const ok = await writeBatch(plugin, batch);
    if (!ok) pending = batch.concat(pending);
    return ok;
  };
  writeChain = writeChain.catch(() => {}).then(run, run);
  return writeChain;
}

/** 薄接口：入口处只调用 track('view:report:overview')。 */
function track(id) {
  const plugin = pluginRef;
  if (!plugin || !isEnabled(plugin)) return false;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return false;
  pending.push([id, Date.now()]);
  scheduleFlush();
  return true;
}

/** 读取 log.json 里已有的记录（附带尚未落盘的内存记录）。 */
async function readEntries(plugin) {
  const p = plugin || pluginRef;
  if (!p) return [];
  if (p === pluginRef) await readyPromise;
  let entries = [];
  const adapter = getAdapter(p);
  const path = p === pluginRef ? filePath : resolveFilePath(p);
  if (adapter && typeof adapter.read === 'function') {
    try {
      const text = await adapter.read(path);
      entries = parseLines(text);
    } catch (_) { entries = []; }
  }
  if (p === pluginRef && pending.length) entries = entries.concat(pending);
  return entries;
}

function aggregate(entries) {
  const stats = new Map();
  for (const entry of entries) {
    if (!validEntry(entry)) continue;
    const id = entry[0];
    const ts = Number(entry[1]);
    const row = stats.get(id) || { count: 0, last: 0 };
    row.count += 1;
    if (ts > row.last) row.last = ts;
    stats.set(id, row);
  }
  return stats;
}

function formatReport(entries) {
  const stats = aggregate(entries || []);
  const seen = new Set();
  const lines = [
    'OpenFlow 功能入口使用报告',
    '仅统计入口 id 与时间，不含任何笔记内容。',
    '',
  ];
  for (const [group, items] of KNOWN) {
    lines.push(`【${group}】`);
    for (const [id, label] of items) {
      seen.add(id);
      const row = stats.get(id) || { count: 0, last: 0 };
      const countText = row.count ? `${row.count} 次` : '0 次';
      const lastText = row.last ? `最近：${formatTime(row.last)}` : '从未';
      lines.push(`  ${id.padEnd(30)} ${label} —— ${countText}，${lastText}`);
    }
    lines.push('');
  }
  const others = [...stats.keys()].filter(id => !seen.has(id)).sort();
  if (others.length) {
    lines.push('【其他已记录入口】');
    for (const id of others) {
      const row = stats.get(id);
      lines.push(`  ${id.padEnd(30)} —— ${row.count} 次，最近：${formatTime(row.last)}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

async function reportText(plugin) {
  const p = plugin || pluginRef;
  return formatReport(await readEntries(p));
}

class UsageReportModal extends Modal {
  constructor(app, text, plugin) {
    super(app);
    this.text = text;
    this.plugin = plugin;
  }
  onOpen() {
    try { require('./theme').themeModal(this, this.plugin); } catch (_) { /* ignore */ }
    const { contentEl } = this;
    try { this.titleEl.setText('OpenFlow：使用报告'); } catch (_) { /* ignore */ }
    contentEl.empty();
    contentEl.addClass('flow-settings');
    const pre = document.createElement('pre');
    pre.style.whiteSpace = 'pre-wrap';
    pre.style.wordBreak = 'break-word';
    pre.style.fontSize = '12px';
    pre.style.lineHeight = '1.7';
    pre.textContent = this.text;
    contentEl.appendChild(pre);
  }
  onClose() { this.contentEl.empty(); }
}

async function openReport(plugin) {
  const p = plugin || pluginRef;
  const text = await reportText(p);
  new UsageReportModal(p.app, text, p).open();
  return text;
}

/** 清空全部入口使用记录（设置里的清理按钮调用）。 */
async function clear(plugin) {
  const p = plugin || pluginRef;
  if (!p) return false;
  if (p === pluginRef) await readyPromise;
  if (p === pluginRef) { clearTimer(); pending = []; }
  const adapter = getAdapter(p);
  const path = p === pluginRef ? filePath : resolveFilePath(p);
  if (!adapter || typeof adapter.write !== 'function') return false;
  try {
    await adapter.write(path, '');
    if (p === pluginRef) {
      fileExists = true;
      totalBytes = 0;
      nextWarnBytes = CONFIG.warnBytes;
    }
    return true;
  } catch (_) { return false; }
}

/** 插件卸载：取消定时器并把未写记录尝试落盘（关闭开关时不写）。 */
async function detach(plugin) {
  if (plugin && pluginRef && plugin !== pluginRef) return;
  if (pluginRef && isEnabled(pluginRef) && pending.length) {
    try { await flush(); } catch (_) { /* ignore */ }
  }
  clearTimer();
  pending = [];
  pluginRef = null;
  filePath = '';
  fileExists = false;
  totalBytes = 0;
}

module.exports = {
  CONFIG,
  KNOWN,
  track,
  attach,
  detach,
  flush,
  clear,
  readEntries,
  formatReport,
  reportText,
  openReport,
  UsageReportModal,
};
