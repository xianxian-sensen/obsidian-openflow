'use strict';
/*
 * 把库里的行内待办（Tasks emoji 语法）转成 OpenFlow 任务文件。
 * 和插件里的命令「把全库的行内待办转成任务」用同一套解析规则，方便在电脑上批量跑。
 *
 * 用法：
 *   node scripts/migrate-inline-tasks.js "/path/vault" [--dry]
 */
const fs = require('fs');
const path = require('path');
const M = require('../src/model');
const IT = require('../src/inline-tasks');

const VAULT = process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : '/sdcard/Documents/测试版';
const DRY = process.argv.includes('--dry');

const settings = M.DEFAULT_SETTINGS;
const stats = { notes: 0, tasks: 0, skipped: 0 };
const created = new Set();

function allFiles(rel = '') {
  const abs = path.join(VAULT, rel);
  const out = [];
  for (const name of fs.readdirSync(abs)) {
    if (name.startsWith('.')) continue;
    const child = rel ? rel + '/' + name : name;
    const st = fs.statSync(path.join(VAULT, child));
    if (st.isDirectory()) {
      if (child === '工具') continue;
      out.push(...allFiles(child));
    } else if (/\.md$/i.test(name)) {
      out.push({ rel: child, abs: path.join(VAULT, child), mtime: st.mtime });
    }
  }
  return out;
}

function noteDate(file, text) {
  const head = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (head) {
    const d = head[1].match(/^日期:\s*(\d{4}-\d{2}-\d{2})/m);
    if (d) return d[1];
    const c = head[1].match(/^创建时间:\s*(\d{4}-\d{2}-\d{2})/m);
    if (c) return c[1];
  }
  const base = path.basename(file.rel, '.md');
  const m = base.match(/^(\d{4})-(\d{2})-(\d{2})/) || base.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  return M.dayKey(file.mtime);
}

function uniquePath(folder, baseName) {
  for (let i = 0; i < 500; i++) {
    const name = i ? baseName + ' - ' + (i + 1) : baseName;
    const rel = folder + '/' + name + '.md';
    if (!fs.existsSync(path.join(VAULT, rel)) && !created.has(rel)) {
      created.add(rel);
      return { rel, name };
    }
  }
  throw Error('同名任务过多：' + baseName);
}

for (const file of allFiles()) {
  if (file.rel.startsWith('任务/')) { stats.skipped++; continue; }
  const text = fs.readFileSync(file.abs, 'utf8');
  const date = noteDate(file, text);
  const lines = text.split('\n');
  let changed = false;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { inFence = !inFence; continue; }
    if (inFence) continue;
    const parsed = IT.parseTaskLine(lines[i]);
    if (!parsed) continue;
    const folder = M.routeFor({ 'FLO.W': ['Task'], Status: parsed.status }, settings) || '任务';
    const { rel, name } = uniquePath(folder, IT.taskFileName(date, parsed.title));
    const content = IT.buildTaskFile(parsed, { date, sourcePath: file.rel });
    if (!DRY) {
      fs.mkdirSync(path.dirname(path.join(VAULT, rel)), { recursive: true });
      fs.writeFileSync(path.join(VAULT, rel), content);
    }
    lines[i] = IT.linkLine(parsed, name);
    changed = true;
    stats.tasks++;
  }
  if (changed) {
    stats.notes++;
    if (!DRY) fs.writeFileSync(file.abs, lines.join('\n'));
  }
}

console.log((DRY ? '[dry] ' : '') + '转换完成：任务 ' + stats.tasks + ' 条，改动笔记 ' + stats.notes + ' 篇，跳过 ' + stats.skipped + ' 个文件');
