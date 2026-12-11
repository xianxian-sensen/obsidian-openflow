'use strict';
/*
 * src/inline-tasks.js — 把原库那种「日记里的行内待办」迁成任务文件。
 *
 * 识别的写法（Tasks 插件 emoji 格式，原库 2026-11 的任务系统）：
 *   - [ ] 周末作业 🛫 2026-11-15 📅 2026-11-16 ⏫ #重要
 *
 * 六状态 → 本插件五状态：
 *   [ ] Todo            → Todo
 *   [/] In Progress     → Doing
 *   [?] On Hold         → Waiting（原状态写进「原状态」属性）
 *   [>] Deferred        → Waiting（同上）
 *   [x] Done            → Done
 *   [-] Cancelled       → Cancel
 *
 * 字段：
 *   🛫 / ⏳ → 计划开始    📅 → 计划结束
 *   ✅ → 完成时间        ➕ → 创建时间
 *   ⏫/🔺 → 优先级 高    🔼 → 中    🔽/⏬ → 低
 *   #重要 → tags: [重要]（保留原标签）
 */
const M = require('./model');

const STATUS_MAP = {
  ' ': { status: 'Todo', name: 'Todo' },
  '/': { status: 'Doing', name: 'In Progress' },
  '?': { status: 'Waiting', name: 'On Hold' },
  '>': { status: 'Waiting', name: 'Deferred' },
  x: { status: 'Done', name: 'Done' },
  X: { status: 'Done', name: 'Done' },
  '-': { status: 'Cancel', name: 'Cancelled' },
  '❌': { status: 'Cancel', name: 'Cancelled' },
  '!': { status: 'Doing', name: 'In Progress' },
  '*': { status: 'Doing', name: 'In Progress' },
  '~': { status: 'Cancel', name: 'Cancelled' },
};

const PRIORITY_MAP = {
  '🔺': '高',
  '⏫': '高',
  '🔼': '中',
  '🔽': '低',
  '⏬': '低',
};

const DATE_FIELDS = [
  ['🛫', 'start'],
  ['⏳', 'start'],
  ['📅', 'due'],
  ['✅', 'done'],
  ['➕', 'created'],
  ['❌', 'cancelled'],
];

const TASK_LINE = /^(\s*)[-*+]\s+\[([^\]]{1,2})\]\s+(.*?)\s*$/;
const DATE_RE = /(\d{4})-(\d{2})-(\d{2})/;
const TAG_RE = /(^|\s)#([^\s#]+)/g;

/** 去掉 Obsidian 注释包裹 %%...%%（原库文档里的示例写法）。 */
function unwrapComment(text) {
  const t = String(text || '').trim();
  if (t.startsWith('%%') && t.endsWith('%%') && t.length > 4) return t.slice(2, -2).trim();
  return t;
}

/** 解析一行任务；不是任务行返回 null。 */
function parseTaskLine(line) {
  const raw = String(line || '');
  const lead = (raw.match(/^\s*/) || [''])[0];
  let candidate = raw;
  const trimmed = raw.trim();
  if (trimmed.startsWith('%%') && trimmed.endsWith('%%') && trimmed.length > 4) candidate = lead + trimmed.slice(2, -2).trim();
  const m = TASK_LINE.exec(candidate);
  if (!m) return null;
  const [, indent, mark, restRaw] = m;
  const markKey = mark.trim() === '' ? ' ' : mark;
  const status = STATUS_MAP[markKey] || STATUS_MAP[mark.trim()] || null;
  if (!status) return null;
  let rest = restRaw;

  const dates = {};
  for (const [emoji, key] of DATE_FIELDS) {
    const at = rest.indexOf(emoji);
    if (at < 0) continue;
    const slice = rest.slice(at + emoji.length);
    const dm = DATE_RE.exec(slice);
    if (!dm) continue;
    dates[key] = `${dm[1]}-${dm[2]}-${dm[3]}`;
    rest = rest.slice(0, at) + rest.slice(at + emoji.length + dm.index + dm[0].length);
  }

  let priority = '';
  for (const [emoji, label] of Object.entries(PRIORITY_MAP)) {
    if (rest.includes(emoji)) {
      priority = label;
      rest = rest.split(emoji).join(' ');
    }
  }

  // 重复任务 🔁 与其它零散表情：只从标题里去掉，具体规则不迁移
  const recurrence = (rest.match(/🔁\s*([^⏫🔼🔽🔺⏬]*)/) || [])[1];
  rest = rest.replace(/🔁[^⏫🔼🔽🔺⏬]*/g, ' ');

  const tags = [];
  rest = rest.replace(TAG_RE, (all, lead, tag) => {
    tags.push(tag.replace(/[，。、；;,]$/, ''));
    return lead;
  });

  const title = rest.replace(/\s+/g, ' ').trim();
  if (!title) return null;

  return {
    indent: indent || '',
    mark: markKey,
    status: status.status,
    statusName: status.name,
    title,
    priority,
    tags,
    recurrence: (recurrence || '').trim(),
    start: dates.start || '',
    due: dates.due || '',
    done: dates.done || '',
    created: dates.created || '',
    cancelled: dates.cancelled || '',
    original: raw,
  };
}

/** 任务文件名：20261113 - 标题.md */
function taskFileName(date, title) {
  return `${String(date).replace(/-/g, '')} - ${M.safeTitle(title)}`;
}

/** YAML 标量：能用裸字符串就用，含特殊字符再引号包起来。 */
function yamlScalar(v) {
  const s = String(v);
  const plain = /^[^\s\x00-\x1f"'#&*!|>%@`\[\]{},:?\-]/.test(s)
    && !/\s#|: |[\n\r\t"']|\s$|^$/.test(s)
    && !/^(true|false|null|yes|no|on|off|~)$/i.test(s)
    && !/^-?\d+(\.\d+)?$/.test(s);
  return plain ? s : JSON.stringify(s);
}
function yamlValue(v) {
  return Array.isArray(v) ? `[${v.map(yamlScalar).join(', ')}]` : yamlScalar(v);
}

/** 生成任务文件的 frontmatter + 正文。 */
function buildTaskFile(parsed, meta = {}) {
  const fm = { 'FLO.W': ['Task'], Status: parsed.status };
  const created = parsed.created || meta.date || M.dayKey();
  fm['创建时间'] = created;
  if (parsed.status === 'Done') fm['完成时间'] = parsed.done || meta.date || created;
  if (parsed.status === 'Cancel' && parsed.cancelled) fm['完成时间'] = parsed.cancelled;
  if (parsed.start) fm['计划开始'] = parsed.start;
  if (parsed.due) fm['计划结束'] = parsed.due;
  if (parsed.priority) fm['优先级'] = parsed.priority;
  if (parsed.statusName !== parsed.status) fm['原状态'] = parsed.statusName;
  if (parsed.tags.length) fm.tags = parsed.tags;
  if (meta.sourcePath) fm['关联笔记'] = [`[[${meta.sourcePath.replace(/\.md$/, '')}]]`];

  const body = (meta.template || `# ${parsed.title}\n\n## 下一步\n\n- [ ] `)
    .replace(/\{\{title\}\}/g, parsed.title)
    .replace(/\{\{date\}\}/g, meta.date || created);

  const yaml = Object.entries(fm).map(([k, v]) => `${k}: ${yamlValue(v)}`).join('\n');
  return `---\n${yaml}\n---\n\n${body}\n`;
}

/** 日记里的那行替换成纯链接。 */
function linkLine(parsed, fileName) {
  return `${parsed.indent}- [[${fileName}]]`;
}

module.exports = { STATUS_MAP, PRIORITY_MAP, parseTaskLine, taskFileName, buildTaskFile, linkLine, unwrapComment };
