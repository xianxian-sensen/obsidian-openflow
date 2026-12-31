'use strict';
const moment = require('./mock-moment');
/*
 * tests/mock-obsidian.js
 *
 * Minimal, in-memory mock of the Obsidian host API, used by the offline test
 * bench for the OpenFlow plugin (main.js).  It intentionally implements only
 * the surface that the plugin (and the tests) touch.  Anything that we know the
 * plugin *may* call but that is not implemented here throws
 * `MOCK_MISSING: ...` instead of silently returning undefined, so a missing
 * host API is never mistaken for a plugin result.
 *
 * This module is plugged in for `require('obsidian')` by tests/register.js.
 * The `__mock` export is test-bench plumbing (App/Leaf factory, MISSING log) and
 * is not part of the real Obsidian API.
 */

// ---------------------------------------------------------------------------
// Mock gap tracking
// ---------------------------------------------------------------------------
const MISSING = [];

function missing(api) {
  const msg = 'MOCK_MISSING: obsidian.' + api + ' 未实现（测试台缺口，不是插件 bug）';
  MISSING.push(api);
  const err = new Error(msg);
  err.code = 'MOCK_MISSING';
  return err;
}

function clone(v) {
  if (v === undefined) return undefined;
  if (typeof structuredClone === 'function') {
    try { return structuredClone(v); } catch (_) { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(v));
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
function normalizePath(path) {
  let p = String(path == null ? '' : path).replace(/\\/g, '/').replace(/\/+/g, '/');
  if (p === '' || p === '/') return '/';
  p = p.replace(/^\/+/, '').replace(/\/+$/, '');
  return p || '/';
}

function parentPath(path) {
  path = normalizePath(path);
  const i = path.lastIndexOf('/');
  if (i < 0) return '/';
  return path.slice(0, i) || '/';
}

function basenameOf(path) {
  path = normalizePath(path);
  return path.slice(path.lastIndexOf('/') + 1);
}

// ---------------------------------------------------------------------------
// Tiny YAML subset (frontmatter only)
//
// Obsidian exposes js-yaml's parseYaml/stringifyYaml.  js-yaml is not part of
// this checkout, so the mock implements the block/flow subset that OpenFlow
// writes or reads: flat mappings, block sequences of scalars, flow sequences,
// nested mappings and "key: value" entries inside sequences.  Anything outside
// that subset (block scalars |, anchors, tags, multi-doc) throws a clearly
// marked MOCK_YAML_UNSUPPORTED error.  Scalar timestamps are kept as strings
// (documented assumption, see REPORT.md).
// ---------------------------------------------------------------------------
function parseScalar(raw) {
  let s = String(raw == null ? '' : raw).trim();
  if (s === '') return null;
  if (/^(null|Null|NULL|~)$/.test(s)) return null;
  if (/^(true|True|TRUE)$/.test(s)) return true;
  if (/^(false|False|FALSE)$/.test(s)) return false;
  if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
      (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
    const quote = s[0];
    const inner = s.slice(1, -1);
    if (quote === '"') {
      return inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
    }
    return inner.replace(/''/g, "'");
  }
  if (s.startsWith('[') && s.endsWith(']')) {
    const body = s.slice(1, -1).trim();
    if (!body) return [];
    return splitFlow(body).map((part) => parseScalar(part));
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    const body = s.slice(1, -1).trim();
    const out = {};
    if (body) for (const part of splitFlow(body)) {
      const m = part.match(/^\s*([^:]+):\s*([\s\S]*)$/);
      if (!m) throw Error('MOCK_YAML_UNSUPPORTED: flow map entry "' + part + '"');
      out[m[1].trim()] = parseScalar(m[2]);
    }
    return out;
  }
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return Number(s);
  return s;
}

function splitFlow(body) {
  const out = [];
  let depth = 0, current = '', quote = '';
  for (const ch of body) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === '[' || ch === '{') depth++;
    if (ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) { out.push(current); current = ''; continue; }
    current += ch;
  }
  if (current.trim() !== '') out.push(current);
  return out;
}

function parseYaml(text) {
  if (text == null) return null;
  text = String(text);
  if (!text.trim()) return null;
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let i = 0;

  const indentOf = (line) => line.match(/^ */)[0].length;

  function skipBlank() {
    while (i < lines.length && (/^\s*$/.test(lines[i]) || /^\s*#/.test(lines[i]))) i++;
  }

  function parseBlock(minIndent) {
    skipBlank();
    if (i >= lines.length) return null;
    const line = lines[i];
    const ind = indentOf(line);
    if (ind < minIndent) return null;
    const body = line.slice(ind);
    if (/^-(\s|$)/.test(body)) return parseSeq(ind);
    return parseMap(ind);
  }

  function parseSeq(ind) {
    const arr = [];
    while (i < lines.length) {
      skipBlank();
      if (i >= lines.length) break;
      const line = lines[i];
      const li = indentOf(line);
      const body = line.slice(li);
      if (li !== ind || !/^-(\s|$)/.test(body)) break;
      const rest = body.slice(1).trim();
      if (rest === '') {
        i++;
        arr.push(parseBlock(ind + 1));
      } else if (/^[^:'"[\]{}]+:(\s|$)/.test(rest)) {
        // "- key: value" (and possibly following deeper keys): rewrite into a
        // mapping block at ind+2 and parse it.
        lines[i] = ' '.repeat(ind + 2) + rest;
        arr.push(parseMap(ind + 2));
      } else {
        arr.push(parseScalar(rest));
        i++;
      }
    }
    return arr;
  }

  function parseMap(ind) {
    const obj = {};
    while (i < lines.length) {
      skipBlank();
      if (i >= lines.length) break;
      const line = lines[i];
      const li = indentOf(line);
      const body = line.slice(li);
      if (li !== ind || /^-(\s|$)/.test(body)) break;
      const m = body.match(/^([^:]+):(?:\s*(.*))?$/);
      if (!m) throw Error('MOCK_YAML_UNSUPPORTED: 无法解析的 YAML 行 "' + line + '"');
      const key = m[1].trim();
      const raw = (m[2] || '').trim();
      i++;
      if (raw === '' || raw === '|' || raw === '>') {
        if (raw === '|' || raw === '>') throw Error('MOCK_YAML_UNSUPPORTED: 不支持 block scalar');
        const child = parseBlock(ind + 1);
        obj[key] = child === null || child === undefined ? null : child;
      } else {
        obj[key] = parseScalar(raw);
      }
    }
    return obj;
  }

  return parseBlock(0);
}

function yamlNeedsQuote(s) {
  if (s === '') return true;
  if (/^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(s)) return true;
  if (/\s$/.test(s)) return true;
  if (/[:#]\s/.test(s) || /:$/.test(s)) return true;
  if (/^(null|~|true|false)$/i.test(s)) return true;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return true;
  return false;
}

function yamlScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw Error('MOCK_YAML_UNSUPPORTED: 非有限数字无法序列化');
    return String(v);
  }
  const s = String(v);
  if (yamlNeedsQuote(s)) return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
  return s;
}

function emitValue(v, indent, lines) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(v)) {
    for (const item of v) {
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
        const sub = [];
        emitValue(item, indent + 2, sub);
        if (sub.length) {
          const first = sub[0].slice(indent + 2);
          lines.push(pad + '- ' + first);
          for (const extra of sub.slice(1)) lines.push(extra);
        } else {
          lines.push(pad + '- {}');
        }
      } else if (Array.isArray(item)) {
        lines.push(pad + '- ' + JSON.stringify(item));
      } else {
        lines.push(pad + '- ' + yamlScalar(item));
      }
    }
    return;
  }
  if (v !== null && typeof v === 'object') {
    for (const [k, val] of Object.entries(v)) {
      if (Array.isArray(val)) {
        if (!val.length) { lines.push(pad + k + ': []'); continue; }
        lines.push(pad + k + ':');
        emitValue(val, indent + 2, lines);
      } else if (val !== null && typeof val === 'object') {
        lines.push(pad + k + ':');
        emitValue(val, indent + 2, lines);
      } else {
        lines.push(pad + k + ': ' + yamlScalar(val));
      }
    }
    return;
  }
  lines.push(pad + yamlScalar(v));
}

function stringifyYaml(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return yamlScalar(value) + '\n';
  const lines = [];
  emitValue(value, 0, lines);
  return lines.join('\n') + '\n';
}

function splitFrontmatter(text) {
  const src = String(text == null ? '' : text);
  const match = src.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return { fm: {}, body: src, raw: '' };
  let fm;
  try { fm = parseYaml(match[1]) || {}; } catch (err) { throw err; }
  return { fm, body: src.slice(match[0].length), raw: match[1] };
}

// ---------------------------------------------------------------------------
// Event bus
// ---------------------------------------------------------------------------
class EventBus {
  constructor(name) { this.name = name; this.handlers = new Map(); }

  on(eventName, callback) {
    if (typeof callback !== 'function') throw Error('MOCK: event callback 必须是函数');
    if (!this.handlers.has(eventName)) this.handlers.set(eventName, []);
    const ref = {
      name: eventName,
      callback,
      off: () => this.offref(ref),
    };
    this.handlers.get(eventName).push(ref);
    return ref;
  }

  offref(ref) {
    if (!ref) return;
    const list = this.handlers.get(ref.name);
    if (!list) return;
    const i = list.indexOf(ref);
    if (i >= 0) list.splice(i, 1);
  }

  off(eventName, callback) {
    const list = this.handlers.get(eventName);
    if (!list) return;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].callback === callback) list.splice(i, 1);
  }

  trigger(eventName, ...args) {
    const list = (this.handlers.get(eventName) || []).slice();
    for (const ref of list) {
      try { ref.callback(...args); } catch (err) { console.error('[mock-obsidian] event handler error', eventName, err); }
    }
  }
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
class TAbstractFile {
  constructor(path, vault) {
    this.path = normalizePath(path);
    this.vault = vault || null;
    this.parent = null;
  }
}

class TFile extends TAbstractFile {
  constructor(path, vault) {
    super(path, vault);
    this.stat = { ctime: Date.now(), mtime: Date.now(), size: 0 };
    this._content = '';
    this._binary = null;
    this._syncName();
  }

  _syncName() {
    const name = basenameOf(this.path);
    this.name = name;
    const dot = name.lastIndexOf('.');
    this.extension = dot >= 0 ? name.slice(dot + 1) : '';
    this.basename = dot >= 0 ? name.slice(0, dot) : name;
  }
}

class TFolder extends TAbstractFile {
  constructor(path, vault) {
    super(path === '/' ? '/' : path, vault);
    this.children = [];
    if (this.path === '/') this.name = '/';
    else this.name = basenameOf(this.path);
  }

  isRoot() { return this.path === '/'; }
}

// ---------------------------------------------------------------------------
// Vault
// ---------------------------------------------------------------------------
class VaultAdapter {
  constructor(vault) { this.vault = vault; this.basePath = '/mock-vault'; }

  async exists(path) { return !!this.vault.getAbstractFileByPath(normalizePath(path)); }

  async stat(path) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (!f) return null;
    if (f instanceof TFile) return { type: 'file', ctime: f.stat.ctime, mtime: f.stat.mtime, size: f.stat.size };
    return { type: 'folder', ctime: 0, mtime: 0, size: 0 };
  }

  async read(path) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (!(f instanceof TFile)) throw Error('File not found: ' + path);
    return f._content;
  }

  async write(path, data) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (f instanceof TFile) { await this.vault.modify(f, data); return; }
    await this.vault.create(normalizePath(path), data);
  }

  async append(path, data) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (!(f instanceof TFile)) throw Error('File not found: ' + path);
    await this.vault.append(f, data);
  }

  async mkdir(path) { await this.vault.createFolder(normalizePath(path)); }

  async remove(path) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (!f) throw Error('File not found: ' + path);
    await this.vault.delete(f);
  }

  async rmdir(path, recursive) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (!(f instanceof TFolder)) throw Error('Folder not found: ' + path);
    if (f.children.length && !recursive) throw Error('Folder not empty');
    await this.vault.delete(f);
  }

  async list(path) {
    const f = this.vault.getAbstractFileByPath(normalizePath(path));
    if (!(f instanceof TFolder)) return { files: [], folders: [] };
    return {
      files: f.children.filter((c) => c instanceof TFile).map((c) => normalizePath(path) + '/' + c.name),
      folders: f.children.filter((c) => c instanceof TFolder).map((c) => normalizePath(path) + '/' + c.name),
    };
  }
}

class Vault {
  constructor() {
    this._map = new Map();
    this.events = new EventBus('vault');
    this.adapter = new VaultAdapter(this);
    this.configDir = '.obsidian';
    this.root = new TFolder('/', this);
    this._map.set('/', this.root);
    this.app = null;
  }

  _assertFile(file) {
    if (!(file instanceof TFile)) throw Error('Expected a TFile');
    if (!this._map.has(file.path)) throw Error('File no longer exists: ' + file.path);
  }

  _register(file) {
    const parent = this.getAbstractFileByPath(parentPath(file.path));
    if (!(parent instanceof TFolder)) throw Error('Parent folder not found: ' + file.path);
    file.parent = parent;
    parent.children.push(file);
    this._map.set(file.path, file);
    return file;
  }

  _unregister(file) {
    const parent = this.getAbstractFileByPath(parentPath(file.path));
    if (parent instanceof TFolder) {
      const i = parent.children.indexOf(file);
      if (i >= 0) parent.children.splice(i, 1);
    }
    this._map.delete(file.path);
    file.parent = null;
  }

  getAbstractFileByPath(path) {
    const p = normalizePath(path);
    return this._map.get(p) || null;
  }

  get rootFile() { return this.root; }

  getMarkdownFiles() {
    return this._allFiles().filter((f) => f.extension === 'md');
  }

  getFiles() { return this._allFiles(); }

  _allFiles() {
    return [...this._map.values()].filter((f) => f instanceof TFile);
  }

  getAllLoadedFiles() {
    return [...this._map.values()].filter((f) => f.path !== '/');
  }

  async create(path, data = '') {
    path = normalizePath(path);
    if (path === '/') throw Error('Cannot create root as file');
    if (this._map.has(path)) throw Error('File already exists: ' + path);
    const file = new TFile(path, this);
    file._content = String(data == null ? '' : data);
    file.stat = { ctime: Date.now(), mtime: Date.now(), size: file._content.length };
    this._register(file);
    this.events.trigger('create', file);
    return file;
  }

  async createFolder(path) {
    path = normalizePath(path);
    if (path === '/') return this.root;
    if (this._map.has(path)) throw Error('Folder already exists: ' + path);
    const parent = this.getAbstractFileByPath(parentPath(path));
    if (!(parent instanceof TFolder)) throw Error('Parent folder not found: ' + path);
    const folder = new TFolder(path, this);
    this._register(folder);
    this.events.trigger('create', folder);
    return folder;
  }

  async read(file) {
    if (typeof file === 'string') file = this.getAbstractFileByPath(file);
    this._assertFile(file);
    return file._content;
  }

  async cachedRead(file) { return this.read(file); }

  async readBinary(file) {
    if (typeof file === 'string') file = this.getAbstractFileByPath(file);
    this._assertFile(file);
    return file._binary || Buffer.from(file._content, 'utf8');
  }

  async createBinary(path, data) {
    const file = await this.create(path, '');
    file._binary = data;
    return file;
  }

  async process(file, fn) {
    if (typeof file === 'string') file = this.getAbstractFileByPath(file);
    this._assertFile(file);
    const before = file._content;
    const after = await fn(before);
    if (after === undefined || after === null) return before;
    if (after !== before) await this.modify(file, after);
    return after;
  }

  async modify(file, data) {
    if (typeof file === 'string') file = this.getAbstractFileByPath(file);
    this._assertFile(file);
    file._content = String(data == null ? '' : data);
    file.stat.mtime = Date.now();
    file.stat.size = file._content.length;
    this.events.trigger('modify', file);
    return file;
  }

  async append(file, data) {
    this._assertFile(file);
    return this.modify(file, file._content + String(data == null ? '' : data));
  }

  async rename(file, newPath) {
    newPath = normalizePath(newPath);
    if (!file || !(file instanceof TAbstractFile) || !this._map.has(file.path)) {
      throw Error('Expected a file or folder: ' + (file && file.path));
    }
    if (this._map.has(newPath) && this._map.get(newPath) !== file) throw Error('Destination already exists: ' + newPath);
    const parent = this.getAbstractFileByPath(parentPath(newPath));
    if (!(parent instanceof TFolder)) throw Error('Destination folder not found: ' + newPath);
    const oldPath = file.path;

    if (file instanceof TFile) {
      this._unregister(file);
      file.path = newPath;
      file._syncName();
      this._register(file);
      this.events.trigger('rename', file, oldPath);
      return file;
    }

    // TFolder rename: Obsidian moves the whole subtree, so child paths change.
    const prefix = oldPath + '/';
    const descendants = [...this._map.values()]
      .filter((node) => node !== file && node.path.startsWith(prefix))
      .map((node) => ({ node, oldChildPath: node.path }));
    this._unregister(file);
    file.path = newPath;
    file.name = basenameOf(newPath);
    this._register(file);
    for (const { node, oldChildPath } of descendants) {
      this._map.delete(oldChildPath);
      node.path = newPath + oldChildPath.slice(oldPath.length);
      if (node instanceof TFile) node._syncName();
      else node.name = basenameOf(node.path);
      this._map.set(node.path, node);
    }
    this.events.trigger('rename', file, oldPath);
    for (const { node, oldChildPath } of descendants) {
      if (node instanceof TFile) this.events.trigger('rename', node, oldChildPath);
    }
    return file;
  }

  async delete(file) {
    if (typeof file === 'string') file = this.getAbstractFileByPath(file);
    if (!file) throw Error('File not found');
    if (file instanceof TFolder && file.children.length) {
      for (const child of [...file.children]) await this.delete(child);
    }
    this._unregister(file);
    this.events.trigger('delete', file);
  }

  async trash(file) { return this.delete(file); }

  on(eventName, callback) { return this.events.on(eventName, callback); }
  offref(ref) { this.events.offref(ref); }
  off(eventName, callback) { this.events.off(eventName, callback); }
  trigger(eventName, ...args) { this.events.trigger(eventName, ...args); }
}

// ---------------------------------------------------------------------------
// MetadataCache
// ---------------------------------------------------------------------------
class MetadataCache {
  constructor(app) {
    this.app = app;
    this.events = new EventBus('metadataCache');
    this.resolvedLinks = {};
  }

  getFileCache(file) {
    if (!(file instanceof TFile)) return null;
    const vault = this.app.vault;
    if (!vault.getAbstractFileByPath(file.path)) return null;
    const text = file._content || '';
    const { fm } = splitFrontmatter(text);
    const links = [...text.matchAll(/\[\[([^\]|#]+)(?:[^\]]*)\]\]/g)].map((m) => ({ link: m[1], original: m[0] }));
    const tags = [...text.matchAll(/(^|\s)#([^\s#]+)/g)].map((m) => ({ tag: '#' + m[2] }));
    const headings = [...text.matchAll(/^(#{1,6})\s+(.+)$/gm)].map((m) => ({ heading: m[2], level: m[1].length }));
    return { frontmatter: fm, links, tags, headings, sections: [] };
  }

  getCache(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return Promise.resolve(null);
    return Promise.resolve(this.getFileCache(file));
  }

  getFirstLinkpathDest(linkpath, sourcePath) {
    if (!linkpath) return null;
    let link = String(linkpath).trim();
    link = link.replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim();
    if (!link) return null;
    link = link.replace(/^\.\//, '');
    const vault = this.app.vault;
    const candidates = [];
    const withExt = /\.(md|base|canvas)$/i.test(link) ? link : link + '.md';
    candidates.push(normalizePath(withExt), normalizePath(link));
    for (const candidate of candidates) {
      const f = vault.getAbstractFileByPath(candidate);
      if (f instanceof TFile) return f;
    }
    // basename / suffix match
    const wanted = basenameOf(withExt);
    const matches = vault.getMarkdownFiles().filter((f) => f.name === wanted || f.basename === basenameOf(link));
    if (matches.length) return matches[0];
    return null;
  }

  fileToLinktext(file) {
    return file ? file.path.replace(/\.md$/, '') : '';
  }

  on(eventName, callback) { return this.events.on(eventName, callback); }
  offref(ref) { this.events.offref(ref); }
  trigger(eventName, ...args) { this.events.trigger(eventName, ...args); }
}

// ---------------------------------------------------------------------------
// FileManager
// ---------------------------------------------------------------------------
class FileManager {
  constructor(app) { this.app = app; }

  async processFrontMatter(file, fn) {
    const vault = this.app.vault;
    if (!(file instanceof TFile)) throw Error('processFrontMatter 需要 TFile');
    const text = await vault.read(file);
    const { fm, body } = splitFrontmatter(text);
    const frontmatter = fm;
    const ret = await fn(frontmatter);
    if (ret === false) return;
    const next = '---\n' + stringifyYaml(frontmatter) + '---\n' + body;
    if (next !== text) {
      await vault.modify(file, next);
      if (this.app.metadataCache) this.app.metadataCache.trigger('changed', file, next, this.app.metadataCache.getFileCache(file));
    }
  }

  async renameFile(file, newPath) {
    return this.app.vault.rename(file, newPath);
  }

  async createNewMarkdownFile(parent, basename, content = '') {
    const folder = parent instanceof TFolder ? parent : this.app.vault.getAbstractFileByPath(parent || '/');
    const path = normalizePath((folder && folder.path !== '/' ? folder.path + '/' : '') + basename.replace(/\.md$/i, '') + '.md');
    return this.app.vault.create(path, content);
  }

  async trashFile(file) { return this.app.vault.trash(file); }

  async generateMarkdownLink(file, sourcePath = '') {
    return '[[' + (file ? file.path.replace(/\.md$/, '') : '') + ']]';
  }

  getNewFileParent(sourcePath) {
    return this.app.vault.getAbstractFileByPath(parentPath(sourcePath)) || this.app.vault.root;
  }
}

// ---------------------------------------------------------------------------
// Workspace / leaves
// ---------------------------------------------------------------------------
let leafSeq = 0;

function createEditor(initialValue) {
  let value = initialValue || '';
  let selection = '';
  return {
    getValue: () => value,
    setValue: (v) => { value = v; },
    getSelection: () => selection,
    setSelection: (v) => { selection = v; },
    replaceSelection: (v) => { value = value.replace(selection, v); selection = ''; },
    replaceRange: (v) => { value = v; },
    getCursor: () => ({ line: 0, ch: 0 }),
    lineCount: () => value.split('\n').length,
  };
}

class Workspace {
  constructor(app) {
    this.app = app;
    this.events = new EventBus('workspace');
    this._leaves = [];
    this._layoutReady = [];
    this._layoutReadyFired = false;
    this.activeLeaf = null;
    this.activeFile = null;
    this._rightLeaf = null;
    this._viewFactories = new Map();
    this.activeView = null;
  }

  createLeaf() {
    const leaf = new WorkspaceLeaf(this.app);
    this._leaves.push(leaf);
    return leaf;
  }

  getLeavesOfType(type) {
    return this._leaves.filter((leaf) => {
      try { return leaf.view && leaf.view.getViewType && leaf.view.getViewType() === type; } catch (_) { return false; }
    });
  }

  getLeaf(newLeaf) {
    if (newLeaf === false && this.activeLeaf) return this.activeLeaf;
    const leaf = this.createLeaf();
    this.activeLeaf = leaf;
    return leaf;
  }

  getRightLeaf() {
    if (!this._rightLeaf || !this._leaves.includes(this._rightLeaf)) this._rightLeaf = this.createLeaf();
    return this._rightLeaf;
  }

  getLeafById(id) { return this._leaves.find((leaf) => leaf.id === id) || null; }

  registerView(type, factory) { this._viewFactories.set(type, factory); }

  getActiveFile() {
    if (this.activeFile) return this.activeFile;
    const leaf = this.activeLeaf;
    if (leaf && leaf.view && leaf.view.file) return leaf.view.file;
    return null;
  }

  getActiveViewOfType(cls) {
    const view = this.activeView;
    if (view && view instanceof cls) return view;
    const leafView = this.activeLeaf && this.activeLeaf.view;
    if (leafView && leafView instanceof cls) return leafView;
    return null;
  }

  getMostRecentLeaf() { return this.activeLeaf || this._leaves[0] || null; }

  async revealLeaf(leaf) {
    if (!leaf) return;
    this.activeLeaf = leaf;
    leaf.active = true;
    this.events.trigger('active-leaf-change', leaf);
  }

  iterateAllLeaves(callback) { this._leaves.forEach(callback); }

  onLayoutReady(callback) {
    if (typeof callback !== 'function') throw Error('onLayoutReady 需要回调');
    if (this._layoutReadyFired) {
      queueMicrotask(() => callback());
    } else {
      this._layoutReady.push(callback);
    }
  }

  async _triggerLayoutReady() {
    if (this._layoutReadyFired) return;
    this._layoutReadyFired = true;
    const callbacks = this._layoutReady.splice(0);
    for (const cb of callbacks) await cb();
  }

  async openLinkText(linkpath, sourcePath = '', newLeaf = false) {
    const file = this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath);
    if (!file) return null;
    const leaf = this.getLeaf(!!newLeaf);
    await leaf.openFile(file);
    return file;
  }

  openPopoutLeaf() {
    const leaf = this.createLeaf();
    leaf.popout = true;
    return leaf;
  }

  on(eventName, callback) { return this.events.on(eventName, callback); }
  offref(ref) { this.events.offref(ref); }
  trigger(eventName, ...args) { this.events.trigger(eventName, ...args); }
}

class WorkspaceLeaf {
  constructor(app) {
    this.app = app;
    this.id = 'leaf-' + (++leafSeq);
    this.containerEl = document.createElement('div');
    this.containerEl.classList.add('workspace-leaf');
    this.view = null;
    this.active = false;
    this.parent = { type: 'tab', children: [] };
    this.working = false;
  }

  async setViewState(state) {
    if (!state || !state.type) return this;
    const factory = this.app.workspace._viewFactories.get(state.type);
    if (!factory) throw missing('workspace._viewFactories("' + state.type + '")');
    const view = factory(this);
    if (!view) throw Error('视图工厂返回空 ' + state.type);
    view.app = this.app;
    view.leaf = this;
    this.view = view;
    if (this.app.workspace._leaves.includes(this) && typeof view.onOpen === 'function') {
      await view.onOpen();
    }
    return this;
  }

  getViewState() {
    const view = this.view;
    if (!view) return { type: 'empty', state: {} };
    return { type: view.getViewType ? view.getViewType() : 'empty', state: view.getState ? view.getState() : {} };
  }

  async openFile(file) {
    if (!(file instanceof TFile)) throw Error('openFile 需要 TFile');
    const view = new MarkdownView(this);
    view.file = file;
    view.editor = createEditor(file._content || '');
    this.view = view;
    this.active = true;
    this.app.workspace.activeFile = file;
    this.app.workspace.activeLeaf = this;
    this.app.workspace.activeView = view;
    this.app.workspace.trigger('file-open', file);
    return view;
  }

  async reveal() {
    this.active = true;
    this.app.workspace.activeLeaf = this;
  }

  async detach() {
    const i = this.app.workspace._leaves.indexOf(this);
    if (i >= 0) this.app.workspace._leaves.splice(i, 1);
    if (this.view && typeof this.view.onClose === 'function') await this.view.onClose();
    this.view = null;
  }

  setPinned() {}
  getEphemeralState() { return {}; }
  setEphemeralState() {}
}

// ---------------------------------------------------------------------------
// Views / components
// ---------------------------------------------------------------------------
class Component {
  constructor() {
    this._intervals = [];
    this._events = [];
    this._domEvents = [];
  }

  registerInterval(id) {
    this._intervals.push(id);
    return id;
  }

  registerEvent(ref) {
    if (!ref) throw Error('registerEvent 需要 EventRef');
    this._events.push(ref);
    return ref;
  }

  registerDomEvent(el, type, callback, options) {
    el.addEventListener(type, callback, options);
    const ref = { el, type, callback, options, off: () => el.removeEventListener(type, callback, options) };
    this._domEvents.push(ref);
    return ref;
  }

  onload() {}
  onunload() {}
  load() { this.onload(); }
  unload() { this.onunload(); }
}

class MarkdownRenderChild extends Component {
  constructor(containerEl) {
    super();
    this.containerEl = containerEl || document.createElement('div');
  }
}

class ItemView extends Component {
  constructor(leaf) {
    super();
    this.leaf = leaf || null;
    this.app = leaf && leaf.app ? leaf.app : null;
    this.containerEl = document.createElement('div');
    this.containerEl.classList.add('view-content');
    this.contentEl = document.createElement('div');
    this.contentEl.classList.add('view-content-inner');
    this.containerEl.appendChild(this.contentEl);
    this.icon = '';
    this.navigation = false;
    this._actions = [];
  }

  getViewType() { return 'mock-item-view'; }
  getDisplayText() { return 'Mock Item View'; }
  getIcon() { return this.icon || 'file'; }
  getState() { return {}; }
  async setState(state, result) { return; }
  addAction(icon, title, callback) {
    const el = document.createElement('a');
    el.classList.add('view-action');
    el.setAttribute('aria-label', title);
    setIcon(el, icon);
    if (callback) el.addEventListener('click', callback);
    this._actions.push({ icon, title, callback, el });
    return el;
  }
  onOpen() { return Promise.resolve(); }
  onClose() { return Promise.resolve(); }
}

class MarkdownView extends ItemView {
  constructor(leaf) {
    super(leaf);
    this.file = null;
    this.editor = createEditor('');
    this.mode = { source: true, preview: false };
  }
  getViewType() { return 'markdown'; }
  getDisplayText() { return this.file ? this.file.basename : 'Markdown'; }
  getMode() { return this.mode; }
  getState() { return { file: this.file ? this.file.path : '' }; }
}

// ---------------------------------------------------------------------------
// Modals / settings UI primitives
// ---------------------------------------------------------------------------
const openModals = [];

class Modal {
  constructor(app) {
    this.app = app || null;
    this.titleEl = document.createElement('div');
    this.titleEl.classList.add('modal-title');
    this.contentEl = document.createElement('div');
    this.contentEl.classList.add('modal-content');
    this.modalEl = document.createElement('div');
    this.modalEl.classList.add('modal');
    this.modalEl.appendChild(this.titleEl);
    this.modalEl.appendChild(this.contentEl);
    this.containerEl = document.createElement('div');
    this.containerEl.classList.add('modal-container');
    this.containerEl.appendChild(this.modalEl);
    this.isOpen = false;
    this.scope = null;
  }

  open() {
    if (this.isOpen) return this;
    this.isOpen = true;
    document.body.appendChild(this.containerEl);
    openModals.push(this);
    if (typeof this.onOpen === 'function') this.onOpen();
    return this;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    const i = openModals.indexOf(this);
    if (i >= 0) openModals.splice(i, 1);
    if (typeof this.onClose === 'function') this.onClose();
    this.containerEl.remove();
  }

  setTitle(title) { this.titleEl.textContent = String(title); return this; }
  setContent(content) { this.contentEl.textContent = String(content); return this; }
  onOpen() {}
  onClose() {}
}

class Notice {
  constructor(message, timeout) {
    this.message = String(message == null ? '' : message);
    this.timeout = timeout;
    this.noticeEl = document.createElement('div');
    this.noticeEl.classList.add('notice');
    this.noticeEl.textContent = this.message;
    document.body.appendChild(this.noticeEl);
    Notice._all.push(this);
  }
  setMessage(message) { this.message = String(message); this.noticeEl.textContent = this.message; }
  hide() { this.noticeEl.remove(); }
}
Notice._all = [];

class Setting {
  constructor(containerEl) {
    this.settingEl = document.createElement('div');
    this.settingEl.classList.add('setting-item');
    this.infoEl = document.createElement('div');
    this.infoEl.classList.add('setting-item-info');
    this.nameEl = document.createElement('div');
    this.nameEl.classList.add('setting-item-name');
    this.descEl = document.createElement('div');
    this.descEl.classList.add('setting-item-description');
    this.infoEl.appendChild(this.nameEl);
    this.infoEl.appendChild(this.descEl);
    this.controlEl = document.createElement('div');
    this.controlEl.classList.add('setting-item-control');
    this.settingEl.appendChild(this.infoEl);
    this.settingEl.appendChild(this.controlEl);
    (containerEl || document.body).appendChild(this.settingEl);
    this.components = [];
  }

  setName(name) { this.nameEl.textContent = String(name); return this; }
  setDesc(desc) { this.descEl.textContent = String(desc); return this; }
  setHeading() { this.settingEl.classList.add('setting-item-heading'); return this; }
  setClass(cls) { this.settingEl.classList.add(cls); return this; }
  setTooltip(tooltip) { this.settingEl.setAttribute('aria-label', String(tooltip)); return this; }
  setDisabled(disabled) { this.controlEl.classList.toggle('is-disabled', !!disabled); return this; }
  addButton(cb) { const c = new ButtonComponent(this.controlEl); this.components.push(c); if (cb) cb(c); return this; }
  addText(cb) { const c = new TextComponent(this.controlEl); this.components.push(c); if (cb) cb(c); return this; }
  addTextArea(cb) { const c = new TextAreaComponent(this.controlEl); this.components.push(c); if (cb) cb(c); return this; }
  addToggle(cb) { const c = new ToggleComponent(this.controlEl); this.components.push(c); if (cb) cb(c); return this; }
  addDropdown(cb) { const c = new DropdownComponent(this.controlEl); this.components.push(c); if (cb) cb(c); return this; }
  addExtraButton(cb) { const c = new ExtraButtonComponent(this.controlEl); this.components.push(c); if (cb) cb(c); return this; }
  clear() {
    this.settingEl.remove();
    this.components = [];
  }
}

class ButtonComponent {
  constructor(containerEl) {
    this.buttonEl = document.createElement('button');
    this.buttonEl.classList.add('mod-cta');
    this._onClick = null;
    this.buttonEl.addEventListener('click', (e) => { if (this._onClick) this._onClick(e); });
    if (containerEl) containerEl.appendChild(this.buttonEl);
  }
  setButtonText(text) { this.buttonEl.textContent = String(text); this.buttonEl.setAttribute('aria-label', String(text)); return this; }
  setIcon(icon) { setIcon(this.buttonEl, icon); return this; }
  setCta() { this.buttonEl.classList.add('mod-cta'); return this; }
  removeCta() { this.buttonEl.classList.remove('mod-cta'); return this; }
  setWarning() { this.buttonEl.classList.add('mod-warning'); return this; }
  setTooltip(tooltip) { this.buttonEl.setAttribute('aria-label', String(tooltip)); return this; }
  setClass(cls) { this.buttonEl.classList.add(cls); return this; }
  setDisabled(disabled) { this.buttonEl.disabled = !!disabled; return this; }
  onClick(cb) { this._onClick = cb; return this; }
}

class TextComponent {
  constructor(containerEl) {
    this.inputEl = document.createElement('input');
    this.inputEl.type = 'text';
    this._onChange = null;
    this.inputEl.addEventListener('input', (e) => { if (this._onChange) this._onChange(this.inputEl.value); });
    if (containerEl) containerEl.appendChild(this.inputEl);
  }
  getValue() { return this.inputEl.value; }
  setValue(v) { this.inputEl.value = v == null ? '' : String(v); return this; }
  setPlaceholder(p) { this.inputEl.placeholder = String(p); return this; }
  setDisabled(d) { this.inputEl.disabled = !!d; return this; }
  setClass(c) { this.inputEl.classList.add(c); return this; }
  setTooltip(t) { this.inputEl.setAttribute('aria-label', String(t)); return this; }
  onChange(cb) { this._onChange = cb; return this; }
  onChanged() { return this.onChange(...arguments); }
}

class TextAreaComponent extends TextComponent {
  constructor(containerEl) {
    super(containerEl);
    this.inputEl.remove();
    this.inputEl = document.createElement('textarea');
    this.inputEl.addEventListener('input', () => { if (this._onChange) this._onChange(this.inputEl.value); });
    if (containerEl) containerEl.appendChild(this.inputEl);
  }
}

class ToggleComponent {
  constructor(containerEl) {
    this.toggleEl = document.createElement('input');
    this.toggleEl.type = 'checkbox';
    this._onChange = null;
    this.toggleEl.addEventListener('change', () => { if (this._onChange) this._onChange(this.toggleEl.checked); });
    if (containerEl) containerEl.appendChild(this.toggleEl);
  }
  getValue() { return this.toggleEl.checked; }
  setValue(v) { this.toggleEl.checked = !!v; return this; }
  setDisabled(d) { this.toggleEl.disabled = !!d; return this; }
  setTooltip(t) { this.toggleEl.setAttribute('aria-label', String(t)); return this; }
  onChange(cb) { this._onChange = cb; return this; }
}

class DropdownComponent {
  constructor(containerEl) {
    this.selectEl = document.createElement('select');
    this._onChange = null;
    this.selectEl.addEventListener('change', () => { if (this._onChange) this._onChange(this.selectEl.value); });
    if (containerEl) containerEl.appendChild(this.selectEl);
  }
  addOption(value, display) {
    const opt = document.createElement('option');
    opt.value = String(value);
    opt.textContent = String(display == null ? value : display);
    this.selectEl.appendChild(opt);
    return this;
  }
  addOptions(options) { for (const [k, v] of Object.entries(options)) this.addOption(k, v); return this; }
  getValue() { return this.selectEl.value; }
  setValue(v) { this.selectEl.value = String(v); return this; }
  setDisabled(d) { this.selectEl.disabled = !!d; return this; }
  onChange(cb) { this._onChange = cb; return this; }
}

class ExtraButtonComponent {
  constructor(containerEl) {
    this.extraSettingsEl = document.createElement('button');
    this.extraSettingsEl.classList.add('extra-setting-button');
    this._onClick = null;
    this.extraSettingsEl.addEventListener('click', (e) => { if (this._onClick) this._onClick(e); });
    if (containerEl) containerEl.appendChild(this.extraSettingsEl);
  }
  setIcon(icon) { setIcon(this.extraSettingsEl, icon); return this; }
  setTooltip(t) { this.extraSettingsEl.setAttribute('aria-label', String(t)); return this; }
  setDisabled(d) { this.extraSettingsEl.disabled = !!d; return this; }
  onClick(cb) { this._onClick = cb; return this; }
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = document.createElement('div');
    this.containerEl.classList.add('vertical-tab-content');
  }
  display() {}
  hide() {}
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------
class MenuItem {
  constructor(menu) {
    this.menu = menu;
    this.title = '';
    this.icon = '';
    this.callback = null;
    this.checked = false;
    this.disabled = false;
  }
  setTitle(title) { this.title = String(title); return this; }
  setIcon(icon) { this.icon = icon; return this; }
  setChecked(checked) { this.checked = !!checked; return this; }
  setDisabled(disabled) { this.disabled = !!disabled; return this; }
  setSection() { return this; }
  onClick(cb) { this.callback = cb; return this; }
  click() { if (this.callback) this.callback(); }
}

class Menu {
  constructor() {
    this.items = [];
    this.dom = document.createElement('div');
    this.dom.classList.add('menu');
    this.visible = false;
    this.position = null;
  }
  addItem(cb) { const item = new MenuItem(this); this.items.push(item); if (cb) cb(item); return item; }
  addSeparator() { this.items.push({ separator: true }); return this; }
  showAtMouseEvent(evt) { this.visible = true; this.position = { x: (evt && evt.clientX) || 0, y: (evt && evt.clientY) || 0 }; document.body.appendChild(this.dom); return this; }
  showAtPosition(pos) { this.visible = true; this.position = pos; document.body.appendChild(this.dom); return this; }
  hide() { this.visible = false; this.dom.remove(); return this; }
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------
class Plugin extends Component {
  constructor(app, manifest) {
    super();
    this.app = app;
    this.manifest = manifest || { id: 'openflow', name: 'OpenFlow', version: require('../package.json').version, minAppVersion: '1.9.0' };
    this._views = new Map();
    this._commands = [];
    this._ribbon = [];
    this._settingTabs = [];
    this._postProcessors = [];
    this._protocolHandlers = [];
    this._statusBarItems = [];
    this._saved = null;
    if (app) app.plugin = this;
  }

  async loadData() {
    if (!this.app || this.app.__pluginData == null) return null;
    return clone(this.app.__pluginData);
  }

  async saveData(data) {
    this._saved = data;
    if (this.app) this.app.__savedData = clone(data);
  }

  registerView(type, factory) {
    if (typeof factory !== 'function') throw Error('registerView 需要工厂函数');
    this._views.set(type, factory);
    if (this.app && this.app.workspace && this.app.workspace._viewFactories) this.app.workspace._viewFactories.set(type, factory);
  }

  addSettingTab(tab) { this._settingTabs.push(tab); }
  addRibbonIcon(icon, title, callback) {
    const el = document.createElement('div');
    el.classList.add('side-dock-ribbon-action');
    setIcon(el, icon);
    el.setAttribute('aria-label', title);
    if (callback) el.addEventListener('click', callback);
    this._ribbon.push({ icon, title, callback, el });
    return el;
  }
  addCommand(command) { this._commands.push(command); return command; }
  registerMarkdownCodeBlockProcessor(lang, fn) { this._codeBlocks = this._codeBlocks || new Map(); this._codeBlocks.set(lang, fn); return { unload() {} }; }
  registerMarkdownPostProcessor(fn) { this._postProcessors.push(fn); return { unload() {} }; }
  registerObsidianProtocolHandler(action, handler) { this._protocolHandlers.push({ action, handler }); }
  registerHoverLinkSource() {}
  addStatusBarItem() {
    const el = document.createElement('div');
    this._statusBarItems.push(el);
    return el;
  }
}

// ---------------------------------------------------------------------------
// Misc host API
// ---------------------------------------------------------------------------
function setIcon(parent, iconId) {
  if (!parent) throw missing('setIcon(undefined)');
  parent.setAttribute('data-icon', String(iconId));
  parent.classList.add('mock-icon');
}

class PlatformMock {
  constructor() {
    this.isMobile = false;
    this.isDesktop = true;
    this.isPhone = false;
    this.isTablet = false;
    this.isMacOS = false;
    this.isWin = false;
    this.isLinux = true;
    this.isIosApp = false;
    this.isAndroidApp = false;
    this.isLinuxApp = false;
    this.isDesktopApp = true;
    this.isMobileApp = false;
  }
}
const Platform = new PlatformMock();

async function requestUrl(urlOrRequest) {
  const url = typeof urlOrRequest === 'string' ? urlOrRequest : urlOrRequest && urlOrRequest.url;
  throw Error('MOCK_MISSING: obsidian.requestUrl("' + String(url) + '") 离线测试台不联网（插件不应在此环境发起网络请求）');
}

function prepareSimpleSearch(query) {
  const q = String(query || '').toLowerCase();
  return (text) => {
    const hay = String(text || '').toLowerCase();
    const i = hay.indexOf(q);
    if (i < 0) return null;
    return { score: -i, matches: [[i, i + q.length]] };
  };
}

function parseLinktext(linktext) {
  const clean = String(linktext || '').replace(/^\[\[|\]\]$/g, '');
  const [path, subpath] = clean.split('#');
  const [link, display] = path.split('|');
  return { path: link, displayText: display, subpath: subpath };
}

// ---------------------------------------------------------------------------
// Test-bench helpers (not part of the Obsidian API)
// ---------------------------------------------------------------------------
function createMockApp() {
  const app = {
    appId: 'mock-app',
    platform: 'desktop',
    __pluginData: null,
    __savedData: null,
    __executedCommands: [],
    __theme: null,
    isMobile: false,
    vault: null,
    metadataCache: null,
    workspace: null,
    fileManager: null,
    commands: {
      executeCommandById(id) { app.__executedCommands.push(id); if(id==='theme:toggle-light-dark') document.body.classList.toggle('theme-dark'); return true; },
      commands: {},
    },
    keymap: {},
    scope: {},
    setTheme(theme) { app.__theme = theme; document.body.classList.toggle('theme-dark', theme === 'moonstone'); },
    changeTheme(theme) { app.__theme = theme; document.body.classList.toggle('theme-dark', theme === 'moonstone'); },
    loadLocalStorage() { return null; },
    saveLocalStorage() {},
  };
  app.vault = new Vault();
  app.vault.app = app;
  app.metadataCache = new MetadataCache(app);
  app.workspace = new Workspace(app);
  app.fileManager = new FileManager(app);
  return app;
}

function createMockLeaf(app) {
  const leaf = app.workspace.createLeaf();
  app.workspace.activeLeaf = leaf;
  return leaf;
}

const __mock = {
  MISSING,
  createMockApp,
  createMockLeaf,
  createEditor,
  splitFrontmatter,
  openModals,
  Notices: Notice._all,
};

module.exports = {
  // Core API surface used by the plugin
  Plugin,
  ItemView,
  MarkdownView,
  MarkdownRenderChild,
  Modal,
  Setting,
  PluginSettingTab,
  Notice,
  Menu,
  MenuItem,
  TFile,
  TFolder,
  TAbstractFile,
  Vault,
  MetadataCache,
  Workspace,
  WorkspaceLeaf,
  FileManager,
  Component,
  ButtonComponent,
  TextComponent,
  ToggleComponent,
  DropdownComponent,
  TextAreaComponent,
  ExtraButtonComponent,
  Platform,
  requestUrl,
  normalizePath,
  parseYaml,
  stringifyYaml,
  setIcon,
  prepareSimpleSearch,
  parseLinktext,
  moment,
  // Non-Obsidian test-bench extras
  __mock,
};
