#!/usr/bin/env node
'use strict';
/*
 * Repair / initialize an Obsidian vault from the command line, without running Obsidian.
 * Uses a tiny filesystem-backed adapter and the plugin's real Core implementation,
 * so the result is identical to what the plugin does on startup.
 *
 * Usage: node scripts/ensure-vault.js [vault-path]
 *        default vault: /sdcard/Documents/测试版
 * Safe: only creates missing folders/files (templates, Bases, area relation pages);
 *       never rewrites existing notes.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..');

// ---- minimal 'obsidian' shim so src/*.js can be required under Node ----
class TAbstractFile { constructor(p) { this.path = p; this.name = path.basename(p); } }
class TFile extends TAbstractFile {
  constructor(p, stat) { super(p); this.extension = path.extname(p).slice(1); this.basename = path.basename(p, '.' + this.extension); this.stat = stat; }
}
class TFolder extends TAbstractFile { constructor(p) { super(p); this.children = []; } }
const normalizePath = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '') || '/';
const parseYaml = (text) => {
  const out = {};
  let key = null;
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const list = raw.match(/^\s*-\s+(.*)$/);
    if (list && key) { (out[key] = out[key] || []).push(stripScalar(list[1])); continue; }
    const kv = raw.match(/^([^:#][^:]*):\s*(.*)$/);
    if (kv) { key = kv[1].trim(); const v = kv[2].trim(); if (!v) out[key] = []; else if (v.startsWith('[') && v.endsWith(']')) out[key] = v.slice(1, -1).split(',').map((x) => stripScalar(x)).filter((x) => x !== ''); else out[key] = stripScalar(v); }
  }
  return out;
};
function stripScalar(v) {
  v = v.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}
const stringifyYaml = (obj) => Object.entries(obj).map(([k, v]) => {
  if (Array.isArray(v)) return `${k}:\n${v.map((x) => `  - ${JSON.stringify(String(x))}`).join('\n')}`;
  return `${k}: ${JSON.stringify(String(v))}`;
}).join('\n');
const Notice = class { constructor(msg) { console.log('[notice]', msg); } };
const mock = {
  TFile, TFolder, TAbstractFile, normalizePath, parseYaml, stringifyYaml, Notice,
  Plugin: class {}, ItemView: class {}, Modal: class {}, Setting: class {}, Menu: class {},
  PluginSettingTab: class {}, MarkdownView: class {}, Platform: { isMobile: false },
  setIcon() {}, prepareSimpleSearch() { return () => null; },
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'obsidian') return mock;
  return origLoad.call(this, request, parent, isMain);
};

// ---- filesystem backed vault ----
function makeVault(base) {
  const root = path.resolve(base);
  const files = new Map();
  const scan = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.obsidian' || e.name === '.git' || e.name === '.trash') continue;
      const abs = path.join(dir, e.name);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (e.isDirectory()) { files.set(rel, new TFolder(rel)); scan(abs); }
      else {
        const st = fs.statSync(abs);
        files.set(rel, new TFile(rel, { ctime: st.ctimeMs, mtime: st.mtimeMs, size: st.size }));
      }
    }
  };
  scan(root);
  const ensureParents = () => {
    for (const f of files.values()) {
      if (!f.parent) {
        const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
        if (dir && !files.has(dir)) files.set(dir, new TFolder(dir));
        f.parent = dir ? files.get(dir) : api.root;
      }
    }
  };
  const api = {
    root: new TFolder(''),
    getAbstractFileByPath(p) { p = normalizePath(p); return p === '/' ? api.root : files.get(p) || null; },
    getMarkdownFiles() { return [...files.values()].filter((f) => f instanceof TFile && f.extension === 'md'); },
    getFiles() { return [...files.values()].filter((f) => f instanceof TFile); },
    async read(f) { return fs.readFileSync(path.join(root, f.path), 'utf8'); },
    async cachedRead(f) { return api.read(f); },
    async create(p, content) {
      p = normalizePath(p);
      const abs = path.join(root, p);
      if (fs.existsSync(abs)) throw new Error('File already exists: ' + p);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
      const st = fs.statSync(abs);
      const f = new TFile(p, { ctime: st.ctimeMs, mtime: st.mtimeMs, size: st.size });
      const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
      if (dir && !files.has(dir)) files.set(dir, new TFolder(dir));
      f.parent = dir ? files.get(dir) : api.root;
      files.set(p, f);
      return f;
    },
    async createFolder(p) {
      p = normalizePath(p);
      fs.mkdirSync(path.join(root, p), { recursive: true });
      let cur = '';
      for (const bit of p.split('/')) { cur = cur ? cur + '/' + bit : bit; if (!files.has(cur)) files.set(cur, new TFolder(cur)); }
      return files.get(p);
    },
    async process(f, fn) { const next = fn(await api.read(f)); await api.modify(f, next); },
    async modify(f, content) { fs.writeFileSync(path.join(root, f.path), content); },
    async append(f, content) { fs.appendFileSync(path.join(root, f.path), content); },
    async rename(f, dest) { throw new Error('rename is not supported by ensure-vault (use Obsidian)'); },
    on() {}, offref() {},
    adapter: { getBasePath: () => root, exists: (p) => fs.existsSync(path.join(root, p)) },
  };
  ensureParents();
  return api;
}

(async () => {
  const VAULT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/sdcard/Documents/测试版';
  if (!fs.existsSync(path.join(VAULT, '.obsidian'))) { console.error('不是 Obsidian 库：' + VAULT); process.exit(1); }

  const M = require(path.join(ROOT, 'src', 'model.js'));
  const { Core } = require(path.join(ROOT, 'src', 'core.js'));
  const vault = makeVault(VAULT);
  const app = {
    vault,
    workspace: { getActiveFile: () => null },
    metadataCache: { getFirstLinkpathDest: () => null },
    fileManager: { processFrontMatter: async () => {} },
  };
  const plugin = {
    app,
    settings: { ...M.DEFAULT_SETTINGS, routes: [] },
    data: { ...structuredClone(M.DEFAULT_DATA) },
    async saveData() {},
    refreshViews() {},
    notify: (msg) => console.log('[notify]', msg),
  };
  const core = new Core(plugin);
  await core.initializeVault();
  const areas = core.files('Area');
  for (const a of areas) await core.repairArea(a.path);
  const lines = await core.diagnose(false);
  console.log(lines.join('\n'));
  console.log('areas:', areas.map((a) => a.name).join(', '));
})();
