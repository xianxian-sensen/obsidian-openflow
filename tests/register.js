'use strict';
/*
 * tests/register.js
 *
 * Test-bench bootstrap.  Must be required *before* main.js / src/*.js:
 *
 *   const env = require('./register');
 *   const FlowReborn = require('../main.js');
 *
 * Responsibilities:
 *  1. create a jsdom document/window and publish it on globalThis;
 *  2. add the Obsidian DOM extensions (createEl/empty/setText/setAttr/...)
 *     that the host normally patches onto Element.prototype;
 *  3. intercept require('obsidian') and return tests/mock-obsidian.js;
 *  4. install deterministic timers (setInterval is recorded, not scheduled,
 *     so tests never hang on panel/plugin intervals).
 */

const { JSDOM } = require('jsdom');
const Module = require('module');

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'app://obsidian.md/index.html',
  pretendToBeVisual: true,
});
const window = dom.window;
const document = window.document;

// ---------------------------------------------------------------------------
// Globals expected by the bundled plugin
// ---------------------------------------------------------------------------
global.window = window;
global.document = document;
for (const name of [
  'HTMLElement', 'Element', 'Node', 'DocumentFragment', 'Event', 'CustomEvent',
  'MouseEvent', 'KeyboardEvent', 'InputEvent', 'FocusEvent', 'DOMParser',
  'XMLSerializer', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'URL', 'Blob', 'File', 'FormData',
]) {
  if (name in window) global[name] = window[name];
}
global.self = window;

function defineGlobal(name, value) {
  try {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  } catch (_) {
    global[name] = value;
  }
}

const clipboardState = { text: null };
const mockNavigator = {
  userAgent: 'jsdom-openflow-test',
  platform: 'Linux',
  language: 'zh-CN',
  clipboard: {
    async writeText(text) { clipboardState.text = String(text); },
    async readText() { return clipboardState.text; },
  },
};
defineGlobal('navigator', mockNavigator);
try {
  Object.defineProperty(window, 'navigator', { value: mockNavigator, configurable: true });
} catch (_) { /* window.navigator is read-only in some jsdom versions */ }

class MockNotification {
  constructor(title, options) { this.title = title; this.options = options; }
}
MockNotification.permission = 'denied';
MockNotification.requestPermission = async () => 'denied';
defineGlobal('Notification', MockNotification);
try { window.Notification = MockNotification; } catch (_) { /* ignore */ }

// jsdom reports 'prerender' unless visual; keep visibility deterministic.
try {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
} catch (_) { /* ignore */ }

// ---------------------------------------------------------------------------
// Deterministic timers
// ---------------------------------------------------------------------------
const intervalRegistry = new Map();
let intervalSeq = 0;

window.setInterval = (fn, ms) => {
  const id = ++intervalSeq;
  intervalRegistry.set(id, { fn, ms });
  return id;
};
window.clearInterval = (id) => { intervalRegistry.delete(id); };
window.setTimeout = (fn, ms, ...args) => {
  const handle = setTimeout(fn, ms, ...args);
  if (handle && typeof handle.unref === 'function') handle.unref();
  return handle;
};
window.clearTimeout = (handle) => clearTimeout(handle);

function runIntervalsOnce() {
  for (const [id, timer] of [...intervalRegistry]) {
    try {
      timer.fn();
    } catch (err) {
      err.message = '定时器回调抛错 (' + id + '): ' + err.message;
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// Obsidian DOM extensions (normally patched by the host onto Element)
// ---------------------------------------------------------------------------
function applyDomInfo(el, o) {
  if (!o) return el;
  if (typeof o === 'string') { el.className = o; return el; }
  if (o.cls) {
    const cls = Array.isArray(o.cls) ? o.cls.join(' ') : String(o.cls);
    if (cls) el.className = cls;
  }
  if (o.text !== undefined && o.text !== null) el.textContent = String(o.text);
  if (o.attr) {
    for (const [key, value] of Object.entries(o.attr)) {
      if (value === undefined || value === null) continue;
      el.setAttribute(key, String(value));
    }
  }
  const simple = ['type', 'value', 'placeholder', 'href', 'title', 'id', 'name', 'role'];
  for (const key of simple) {
    if (o[key] === undefined) continue;
    try { el[key] = o[key]; } catch (_) { el.setAttribute(key, String(o[key])); }
  }
  if (o.prepend) {
    // not supported by the plugin; fail loudly rather than silently ignore
    throw Error('MOCK_MISSING: createEl({prepend}) 未实现');
  }
  return el;
}

const elementProto = window.Element.prototype;

elementProto.createEl = function createEl(tag, o, callback) {
  if (typeof o === 'function') { callback = o; o = undefined; }
  const el = document.createElement(tag);
  applyDomInfo(el, o);
  // Obsidian's createEl appends the new element to the receiver (unless an
  // explicit parent is supplied in the DomElementInfo object).
  const parent = o && o.parent
    ? (o.parent instanceof window.Node ? o.parent : document.querySelector(o.parent))
    : this;
  parent.appendChild(el);
  if (callback) callback(el);
  return el;
};
elementProto.createDiv = function createDiv(o, callback) {
  if (typeof o === 'function') { callback = o; o = undefined; }
  return this.createEl('div', o, callback);
};
elementProto.createSpan = function createSpan(o, callback) {
  if (typeof o === 'function') { callback = o; o = undefined; }
  return this.createEl('span', o, callback);
};
elementProto.createSvg = function createSvg(tag, o, callback) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  applyDomInfo(el, o);
  this.appendChild(el);
  if (callback) callback(el);
  return el;
};
elementProto.empty = function empty() {
  while (this.firstChild) this.removeChild(this.firstChild);
  return this;
};
elementProto.detach = function detach() { this.remove(); return this; };
elementProto.setText = function setText(text) {
  this.textContent = text === undefined || text === null ? '' : String(text);
  return this;
};
elementProto.appendText = function appendText(text) {
  this.appendChild(document.createTextNode(String(text)));
  return this;
};
elementProto.getText = function getText() { return this.textContent || ''; };
elementProto.setAttr = function setAttr(name, value) {
  if (value === null || value === undefined) this.removeAttribute(name);
  else this.setAttribute(name, String(value));
  return this;
};
elementProto.getAttr = function getAttr(name) { return this.getAttribute(name); };
elementProto.addClass = function addClass(...classes) {
  for (const cls of classes.flat().filter(Boolean)) this.classList.add(String(cls));
  return this;
};
elementProto.removeClass = function removeClass(...classes) {
  for (const cls of classes.flat().filter(Boolean)) this.classList.remove(String(cls));
  return this;
};
elementProto.toggleClass = function toggleClass(cls, value) {
  if (value === undefined) this.classList.toggle(cls);
  else this.classList.toggle(cls, !!value);
  return this;
};
elementProto.hasClass = function hasClass(cls) { return this.classList.contains(cls); };
elementProto.setCssStyles = function setCssStyles(styles) {
  for (const [key, value] of Object.entries(styles || {})) {
    if (value === null || value === undefined) this.style.removeProperty(key);
    else this.style.setProperty(key, String(value));
  }
  return this;
};
elementProto.setCssProps = function setCssProps(props) {
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined) this.style.removeProperty(key);
    else this.style.setProperty(key, String(value));
  }
  return this;
};
elementProto.find = function find(selector) { return this.querySelector(selector); };
elementProto.findAll = function findAll(selector) { return [...this.querySelectorAll(selector)]; };
elementProto.insertAfter = function insertAfter(node) {
  if (!this.parentNode) return this;
  this.parentNode.insertBefore(node, this.nextSibling);
  return this;
};
elementProto.on = function on(eventName, selector, callback) {
  // only the simple "on(type, handler)" form is provided; selector form is not
  // used by the plugin
  if (typeof selector === 'function') this.addEventListener(eventName, selector);
  else throw Error('MOCK_MISSING: Element.on(event, selector, callback) 未实现');
  return this;
};
elementProto.off = function off(eventName, callback) { this.removeEventListener(eventName, callback); return this; };

// ---------------------------------------------------------------------------
// require('obsidian') interception
// ---------------------------------------------------------------------------
const MOCK_OBSIDIAN_PATH = require.resolve('./mock-obsidian.js');
const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'obsidian') return origLoad.call(this, MOCK_OBSIDIAN_PATH, parent, isMain);
  return origLoad.apply(this, arguments);
};

const obsidian = require('./mock-obsidian.js');

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------
function createApp() {
  return obsidian.__mock.createMockApp();
}

function createLeaf(app) {
  return obsidian.__mock.createMockLeaf(app);
}

/** Flush pending microtasks / async chains (setImmediate rounds). */
async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) await new Promise((resolve) => setImmediate(resolve));
}

/** Wait until predicate returns truthy, or fail with a clear message. */
async function waitFor(predicate, label = 'condition', timeout = 2000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await predicate();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('等待超时: ' + label);
}

/** Reset per-test DOM / event / timer state. */
function reset() {
  intervalRegistry.clear();
  obsidian.__mock.Notices.length = 0;
  for (const modal of [...obsidian.__mock.openModals]) {
    try { modal.close(); } catch (_) { /* ignore */ }
  }
  obsidian.__mock.openModals.length = 0;
  obsidian.__mock.MISSING.length = 0;
  document.body.replaceChildren();
  document.body.removeAttribute('style');
  document.body.className = '';
}

const env = {
  window,
  document,
  dom,
  obsidian,
  createApp,
  createLeaf,
  flush,
  waitFor,
  reset,
  runIntervalsOnce,
  clipboard: clipboardState,
  notices: obsidian.__mock.Notices,
  missingLog: obsidian.__mock.MISSING,
};

module.exports = env;
