'use strict';
/*
 * 把另一个 Obsidian 库的笔记导入 OpenFlow 库，并按目录补 FLO.W 属性与创建时间。
 * 只读源库，不改源文件；目标库里同名文件会被覆盖。
 *
 * 用法：
 *   node scripts/import-vault.js --from "/path/原库" --to "/path/目标库"
 *   node scripts/import-vault.js --from ... --to ... --dry
 *
 * 目录映射在 MAPPING 里，按需改；没列出的目录（模板、附件、AI 记忆等）不导入。
 */
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const SRC = opt('from');
const DST = opt('to');
const DRY = argv.includes('--dry');
if (!SRC || !DST) {
  console.error('用法：node scripts/import-vault.js --from <原库> --to <目标库> [--dry]');
  process.exit(1);
}

const NOTE = (noteType) => ({ 'FLO.W': ['Note'], 笔记类型: noteType });
const INFO = { 'FLO.W': ['Info'], Status: 'Todo' };

// 原库目录 → 目标目录 + 要补的属性
const MAPPING = [
  { src: '日记', dst: '日记', fm: NOTE('Diary') },
  { src: '笔记/思考笔记', dst: '笔记/思考笔记', fm: NOTE('Exp') },
  { src: '笔记/网络笔记', dst: '笔记/网络笔记', fm: NOTE('Ref') },
  { src: '笔记/读书笔记', dst: '笔记/读书笔记', fm: NOTE('Ref') },
  { src: '笔记/课堂笔记', dst: '笔记/课堂笔记', fm: NOTE('How') },
  { src: '笔记/长青笔记', dst: '笔记/长青笔记', fm: NOTE('How') },
  { src: '记录', dst: '信息/记录', fm: INFO },
  { src: 'copilot', dst: '信息/copilot', fm: INFO },
  { src: '游戏', dst: '信息/游戏', fm: INFO },
  { src: 'AI绘画', dst: '信息/AI绘画', fm: INFO },
  { src: 'vibe coding', dst: '信息/vibe coding', fm: INFO },
];

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const yamlVal = (v) => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v));
const render = (obj) => Object.entries(obj).map(([k, v]) => `${k}: ${yamlVal(v)}`).join('\n');

/** 在已有 frontmatter 里补键，没有就新建；已存在 FLO.W 的原样保留。 */
function withFrontmatter(text, fm) {
  const head = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (head) {
    if (/^FLO\.W:/m.test(head[1])) return text;
    const rest = text.slice(head[0].length);
    return `---\n${head[1]}\n${render(fm)}\n---\n${rest}`;
  }
  return `---\n${render(fm)}\n---\n\n${text}`;
}

const stats = { copied: 0, md: 0, raw: 0, created: 0, skipped: 0 };

function importFile(srcRel, dstRel, fm) {
  const srcAbs = path.join(SRC, srcRel);
  const st = fs.statSync(srcAbs);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(srcAbs)) {
      if (name.startsWith('.')) continue;
      importFile(path.join(srcRel, name), path.join(dstRel, name), fm);
    }
    return;
  }
  const dstAbs = path.join(DST, dstRel);
  stats.copied++;
  if (!/\.md$/i.test(srcRel)) {
    if (!DRY) {
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      fs.copyFileSync(srcAbs, dstAbs);
      fs.utimesSync(dstAbs, st.atime, st.mtime);
    }
    stats.raw++;
    return;
  }

  const text = fs.readFileSync(srcAbs, 'utf8');
  let out = withFrontmatter(text, fm);
  // 创建时间：日记按文件名日期，其他按源文件修改时间
  let created = '';
  const dateInName = dstRel.match(/(\d{4}-\d{2}-\d{2})\.md$/);
  if (dstRel.startsWith('日记/') && dateInName) created = `${dateInName[1]}T21:00`;
  else created = stamp(st.mtime);
  if (created && !/^创建时间:/m.test(out)) {
    const head = out.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    const rest = out.slice(head[0].length);
    out = `---\n${head[1]}\n创建时间: ${created}\n---\n${rest}`;
    stats.created++;
  }
  if (!DRY) {
    fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
    fs.writeFileSync(dstAbs, out);
    const t = (dstRel.startsWith('日记/') && dateInName ? new Date(`${dateInName[1]}T21:00:00`).getTime() : st.mtime.getTime()) / 1000;
    fs.utimesSync(dstAbs, t, t);
  }
  stats.md++;
}

for (const m of MAPPING) {
  if (!fs.existsSync(path.join(SRC, m.src))) {
    stats.skipped++;
    continue;
  }
  importFile(m.src, m.dst, m.fm);
}

console.log(
  (DRY ? '[dry] ' : '') + '导入完成：文件 ' + stats.copied + '（Markdown ' + stats.md + '，原样 ' + stats.raw + '），补创建时间 ' + stats.created + '，跳过缺失目录 ' + stats.skipped
);
console.log('提示：在 Obsidian 里执行「OpenFlow：体检并补建缺失文件」或重启插件，让它重建索引。');
