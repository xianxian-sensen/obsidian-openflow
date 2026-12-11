'use strict';
/*
 * src/diary.js — 日记：属性、路径、原知识库格式与 📖 日记 段落的纯函数实现。
 *
 * 原库格式（测试库 日记/2025/07/2025-07-05.md）：
 *   ---
 *   FLO.W: [Note]
 *   笔记类型: Diary
 *   日记: true            ← 本次新增的独立属性
 *   创建时间: 2025-07-05T21:00
 *   ---
 *
 *   #### 周六 六月十一
 *
 *   #### 📖 日记
 *
 *   #### ✅ 待办
 *
 *   #### 🌊 河流
 *   - @7:49-7:55  腾远高一英语阅读 6m
 */
const M = require('./model');

const DIARY_SECTION = '📖 日记';
const TODO_SECTION = '✅ 待办';
const RIVER_SECTION = '🌊 河流';
const SECTIONS = [DIARY_SECTION, TODO_SECTION, RIVER_SECTION];

const WEEK_CN = ['日', '一', '二', '三', '四', '五', '六'];

function CN_DAY(n) {
  if (!Number.isFinite(n) || n < 1 || n > 30) return '';
  if (n <= 10) return ['', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十'][n];
  if (n === 20) return '二十';
  if (n === 30) return '三十';
  if (n < 20) return '十' + ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'][n - 10];
  return '廿' + ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'][n - 20];
}

function CN_MONTH(n) {
  if (!Number.isFinite(n) || n < 1 || n > 12) return '';
  return ['', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'][n];
}

/** 农历月日，例如「六月十一」；设备不支持农历时返回空字符串。 */
function lunarCN(date) {
  try {
    const fmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' });
    const parts = fmt.formatToParts(date);
    const month = (parts.find(p => p.type === 'month') || {}).value || '';
    const day = Number((parts.find(p => p.type === 'day') || {}).value);
    if (!month || !Number.isFinite(day)) return '';
    const leap = /^闰/.test(month);
    const base = month.replace(/^闰/, '').replace(/^十一月$/, '冬月').replace(/^十二月$/, '腊月');
    const cnMonth = /[正二三四五六七八九十冬腊]/.test(base) ? base : CN_MONTH(Number(base));
    const cnDay = CN_DAY(day);
    if (!cnMonth || !cnDay) return '';
    return (leap ? '闰' : '') + cnMonth + cnDay;
  } catch (_) { return ''; }
}

/* 二十四节气（1900 起算的常用近似，误差不超过一天，测试库 297 篇日记标题可对上） */
const S_TERM_INFO = [0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551, 218072, 240693, 263343, 285989, 308563, 331033, 353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758];
const S_TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];

/** 当天是节气就返回节气名（匹配原库标题「周日 冬月初二 冬至」）。 */
function solarTermCN(date) {
  try {
    const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
    for (const idx of [2 * (m - 1), 2 * (m - 1) + 1]) {
      const at = new Date(31556925974.7 * (y - 1900) + S_TERM_INFO[idx] * 60000 + Date.UTC(1900, 0, 6, 2, 5));
      if (at.getUTCDate() === d) return S_TERM_NAMES[idx];
    }
  } catch (_) { /* 算不出来就算了 */ }
  return '';
}

/** 「周六 六月十一」「周日 冬月初二 冬至」——日记第一行标题。 */
function titleLine(key) {
  const d = new Date(key + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return '';
  const parts = [`周${WEEK_CN[d.getDay()]}`];
  const lunar = lunarCN(d);
  if (lunar) parts.push(lunar);
  const term = solarTermCN(d);
  if (term) parts.push(term);
  return parts.join(' ');
}

function folderOf(settings) {
  return String((settings && settings.diaryFolder) || '日记').replace(/^\/+|\/+$/g, '');
}
function formatOf(settings) {
  return String((settings && settings.diaryFormat) || 'YYYY/MM/YYYY-MM-DD').replace(/\.md$/i, '').replace(/^\/+|\/+$/g, '');
}

/** 日记文件路径：日记/2026/12/2026-12-12.md */
function pathFor(key, settings) {
  if (!M.isDayKey(key)) throw Error('日期无效');
  const [y, m, d] = key.split('-');
  const tokens = { YYYY: y, MM: m, DD: d, M: String(Number(m)), D: String(Number(d)) };
  const rel = formatOf(settings).split('/').map(part => part.replace(/YYYY|MM|DD|M|D/g, t => tokens[t]));
  return folderOf(settings) + '/' + rel.join('/') + '.md';
}

/** 新日记的完整内容（原库格式）。 */
function template(key, created) {
  const stamp = created || (M.isDayKey(key) ? `${key}T${M.localStamp().slice(11)}` : M.localStamp());
  const head = titleLine(key);
  return `---\nFLO.W: [Note]\n笔记类型: Diary\n日记: true\n创建时间: ${stamp}\n---\n\n` +
    (head ? `#### ${head}\n\n` : '') +
    `#### ${DIARY_SECTION}\n\n#### ${TODO_SECTION}\n\n#### ${RIVER_SECTION}\n`;
}

const DIARY_TEMPLATE = `---
FLO.W: [Note]
笔记类型: Diary
日记: true
创建时间: "{{created}}"
---

#### {{title}}

#### 📖 日记

#### ✅ 待办

#### 🌊 河流
`;

/* ------------------------------------------------ 📖 日记 段落读写 */

function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** 段落边界：[contentStart, contentEnd)；找不到返回 null。 */
function sectionRange(text, title) {
  const re = new RegExp('^####[ \\t]*' + escapeRe(title) + '[ \\t]*$', 'm');
  const m = re.exec(text);
  if (!m) return null;
  const contentStart = Math.min(text.length, m.index + m[0].length + (text[m.index + m[0].length] === '\n' ? 1 : 0));
  const rest = text.slice(contentStart);
  const next = rest.search(/^####[ \t]/m);
  const contentEnd = next < 0 ? text.length : contentStart + next;
  return { headingStart: m.index, contentStart, contentEnd };
}

function hasSection(text, title) { return !!sectionRange(text, title); }

/** 解析 📖 日记 里的条目（`- ` 开头，续行缩进）。返回 [{text, raw}]。 */
function parseEntries(text, title = DIARY_SECTION) {
  const range = sectionRange(text, title);
  if (!range) return [];
  const body = text.slice(range.contentStart, range.contentEnd);
  const out = [];
  let cur = null;
  for (const line of body.split('\n')) {
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      cur = { text: bullet[1].trim(), raw: [line] };
      out.push(cur);
      continue;
    }
    if (cur && /^\s{2,}\S/.test(line)) {
      // 续行：并回上一条
      const extra = line.trim();
      cur.text = cur.text ? cur.text + '\n' + extra : extra;
      cur.raw.push(line);
      continue;
    }
    if (/^\s*$/.test(line)) continue;
    cur = null;
  }
  return out;
}

function bulletOf(entry) {
  const lines = String(entry).replace(/\r/g, '').trim().split('\n');
  if (!lines[0]) lines.shift();
  return '- ' + lines[0].replace(/^[-*]\s+/, '') + lines.slice(1).map(l => '\n  ' + l.trim()).join('');
}

/** 把一条速记追加到 📖 日记 段落末尾；段落不存在时补上（优先放在 🌊 河流 前）。 */
function appendEntry(text, entry, title = DIARY_SECTION) {
  const bullet = bulletOf(entry);
  const range = sectionRange(text, title);
  if (range) {
    const before = text.slice(range.contentStart, range.contentEnd);
    const kept = before.replace(/\s+$/, '');
    const next = kept.trim() ? kept + '\n' + bullet + '\n' : '\n' + bullet + '\n';
    return text.slice(0, range.contentStart) + next + text.slice(range.contentEnd);
  }
  const river = sectionRange(text, RIVER_SECTION);
  const block = `#### ${title}\n\n${bullet}\n`;
  if (river) return text.slice(0, river.headingStart) + block + '\n' + text.slice(river.headingStart);
  return text.replace(/\s+$/, '') + '\n\n' + block;
}

/** 删除 📖 日记 里文本等于 entryText 的那一条；原文没变就返回 null。 */
function removeEntry(text, entryText, title = DIARY_SECTION) {
  const range = sectionRange(text, title);
  if (!range) return null;
  const body = text.slice(range.contentStart, range.contentEnd);
  const lines = body.split('\n');
  const want = String(entryText || '').trim();
  if (!want) return null;
  let start = -1;
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      cur = i;
      if (bullet[1].trim() === want) { start = i; break; }
      continue;
    }
    if (cur !== null && /^\s{2,}\S/.test(line)) continue;
    if (/^\s*$/.test(line)) continue;
  }
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && /^\s{2,}\S/.test(lines[end])) end++;
  // 前一条留一个空行，避免段落变空
  lines.splice(start, end - start);
  let rebuilt = lines.join('\n');
  if (!rebuilt.trim()) rebuilt = '\n';
  return text.slice(0, range.contentStart) + rebuilt + text.slice(range.contentEnd);
}

/** 补 `日记: true` 属性（旧日记迁移用）。返回新文本或 null。 */
function withDiaryProp(text) {
  const { fm } = splitFrontmatter(text);
  if (!fm) return null;
  if (M.isDiary(fm)) return null;
  if (String(fm['笔记类型'] || '').trim() !== 'Diary') return null;
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  return text.slice(0, m.index + m[0].length - 3) + '\n日记: true\n---' + text.slice(m.index + m[0].length);
}

function splitFrontmatter(text) {
  const m = String(text || '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return { fm: null, body: String(text || '') };
  const { parseYaml } = require('obsidian');
  let fm = {};
  try { fm = parseYaml(m[1]) || {}; } catch (_) { fm = {}; }
  return { fm, body: text.slice(m[0].length) };
}

module.exports = {
  DIARY_SECTION, TODO_SECTION, RIVER_SECTION, SECTIONS,
  titleLine, lunarCN, solarTermCN, pathFor, template, DIARY_TEMPLATE, folderOf, formatOf,
  sectionRange, hasSection, parseEntries, appendEntry, removeEntry, withDiaryProp, splitFrontmatter,
};
