#!/usr/bin/env node
'use strict';
/*
 * npm run check —— 不跑 Obsidian 的自检。
 *
 * 做四件事，任何一项失败都以非零码退出：
 *   1. 版本号：manifest.json / package.json 一致，versions.json 里有这一版；
 *   2. 构建产物：main.js、styles.css 存在，且来源分别是 src/ 与 src/styles/；
 *   3. 样式拼接：src/styles/ 下的文件要么进 STYLE_ORDER，要么在 IGNORED 里写明原因
 *      （漏拼就是「类名缺失、界面裸奔」，2026-12 体检里踩过）；
 *   4. 代码卫生：src/ 里 require 的相对路径都存在，且没有引用不存在的模块。
 *
 * 用法：node scripts/check.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const problems = [];
const notes = [];

function fail(msg) { problems.push(msg); }
function ok(msg) { notes.push(msg); }

// ---------- 1. 版本号 ----------
function readJSON(p) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); }
  catch (err) { fail(`${p} 读取失败：${err.message}`); return null; }
}

const manifest = readJSON('manifest.json');
const pkg = readJSON('package.json');
const versions = readJSON('versions.json');

if (manifest && pkg) {
  if (manifest.version !== pkg.version) {
    fail(`版本号不一致：manifest.json=${manifest.version}，package.json=${pkg.version}`);
  } else {
    ok(`版本 ${manifest.version}`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(String(manifest.version || ''))) {
    fail(`版本号不是 x.y.z：${manifest.version}`);
  }
}
if (versions && manifest && manifest.version && !versions[manifest.version]) {
  fail(`versions.json 缺少 ${manifest.version}（Obsidian 按它判断最低版本）`);
}
if (manifest && !manifest.id) fail('manifest.json 缺 id');
if (manifest && !manifest.minAppVersion) fail('manifest.json 缺 minAppVersion');

// ---------- 2. 构建产物 ----------
for (const f of ['main.js', 'styles.css']) {
  if (!fs.existsSync(path.join(ROOT, f))) fail(`${f} 不存在，先跑 npm run build`);
  else if (fs.statSync(path.join(ROOT, f)).size === 0) fail(`${f} 是空文件`);
}
if (fs.existsSync(path.join(ROOT, 'main.js')) && fs.existsSync(path.join(ROOT, 'src', 'main.js'))) {
  const built = fs.statSync(path.join(ROOT, 'main.js')).mtimeMs;
  const src = Math.max(...walk(path.join(ROOT, 'src')).map(f => fs.statSync(f).mtimeMs), 0);
  if (built < src) fail('main.js 比 src/ 旧，需要重新构建（npm run build）');
  else ok('main.js 是最新的');
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// ---------- 3. 样式拼接 ----------
const buildScript = fs.readFileSync(path.join(ROOT, 'scripts', 'build.js'), 'utf8');
const orderMatch = buildScript.match(/const STYLE_ORDER = \[([\s\S]*?)\];/);
if (!orderMatch) {
  fail('scripts/build.js 里找不到 STYLE_ORDER');
} else {
  const order = [...orderMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const styleDir = path.join(ROOT, 'src', 'styles');
  const onDisk = fs.existsSync(styleDir) ? fs.readdirSync(styleDir).filter(f => f.endsWith('.css')) : [];
  const ignored = new Set();
  // 明确不参与拼接的样式（留档、拆分残留），写明原因后可以放行
  const IGNORED = {};
  for (const f of onDisk) {
    if (!order.includes(f) && !ignored.has(f) && !IGNORED[f]) {
      fail(`src/styles/${f} 没有进 STYLE_ORDER，样式不会出现在产物里`);
    }
  }
  for (const f of order) {
    if (!onDisk.includes(f)) fail(`STYLE_ORDER 里的 ${f} 不存在`);
  }
  ok(`styles.css 拼接 ${order.length} 个文件`);
}

// ---------- 4. require 路径 ----------
const exts = ['.js', '.json'];
function resolveRequire(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const cand of [base, ...exts.map(e => base + e), ...exts.map(e => path.join(base, 'index' + e))]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
}

const srcFiles = walk(path.join(ROOT, 'src')).filter(f => f.endsWith('.js'));
for (const file of srcFiles) {
  const code = fs.readFileSync(file, 'utf8');
  for (const m of code.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue; // obsidian / node 内置
    if (!resolveRequire(file, spec)) {
      fail(`${path.relative(ROOT, file)} 引用了不存在的模块：${spec}`);
    }
  }
}
ok(`检查 ${srcFiles.length} 个源文件的 require 路径`);

// ---------- 输出 ----------
if (problems.length) {
  console.error('\n✖ 自检失败：');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('✔ OpenFlow 自检通过');
for (const n of notes) console.log('  · ' + n);
