'use strict';
/*
 * tests/spool.test.js — 伴生安卓 App 的 spool 批次在插件端的解析与回执。
 *
 * 批次格式与文件名必须和 android/.../core/RiverStore.java 里 enqueue() 写出的完全一致：
 *   { v: 1, created: ISO 时间, ops: [{ op, at, rid, expectedStart, expectedPausedAt }], records: [] }
 *   文件名：yyyyMMddTHHmmss-<32 位十六进制>.json（UTC）
 */
require('./register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const M = require('../src/model');
const FlowReborn = require('../main.js');

const SPOOL = '.obsidian/plugins/openflow/spool';

function batch(op, at, expectedStart, expectedPausedAt) {
  const rid = '11111111-2222-4333-8444-555555555555';
  return JSON.stringify({
    v: 1,
    created: new Date().toISOString(),
    ops: [{ op, at, rid, expectedStart, expectedPausedAt: expectedPausedAt || null }],
    records: [],
  });
}

function batchName(ms) {
  const d = new Date(ms);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}-11111111222243338444555555555555.json`;
}

async function setup(river) {
  env.reset();
  const app = env.createApp();
  const { running, ...riverSettings } = river || {};
  app.__pluginData = {
    settings: { vaultMode: 'full', autoRoute: false, startupPanel: false, remindersEnabled: false },
    data: { ...structuredClone(M.DEFAULT_DATA), river: { categories: ['学习'], minSeconds: 60, ...riverSettings } },
  };
  const plugin = new FlowReborn(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  // 等 onLayoutReady 里的 recover/监听注册都完成，再装入测试需要的当前计时
  await env.waitFor(() => plugin.river._layoutReady, '河流布局就绪');
  for (const p of ['.obsidian', '.obsidian/plugins', '.obsidian/plugins/openflow', SPOOL]) {
    if (!app.vault.getAbstractFileByPath(p)) await app.vault.createFolder(p);
  }
  if (running) plugin.river.settings.running = running;
  return { app, plugin };
}

async function putBatch(app, name, content) {
  return app.vault.create(`${SPOOL}/${name}`, content);
}

test('安卓批次：暂停 → 继续 → 停止，插件端逐条解析并写回日记', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 240 * minute;
  const p1 = now - 180 * minute;
  const p2 = now - 120 * minute;
  const p3 = now - 30 * minute;
  const { app, plugin } = await setup({ categories: ['学习'], minSeconds: 60 });
  // 等 onLayoutReady 里的 recover/监听注册都完成，再装入要模拟的当前计时
  await env.waitFor(() => plugin.river._layoutReady, '河流布局就绪');
  plugin.river.settings.running = { name: '深度阅读 · 设计系统', color: '#177CB0', category: '学习', start, date: M.dayKey(new Date(start)) };

  // 1) 暂停：expectedPausedAt 为 null
  await putBatch(app, batchName(p1), batch('pause', p1, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, p1);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${batchName(p1)}`), null, '已消费批次应被删除');
  assert.equal(app.__savedData.data.river.running.pausedAt, p1, '落盘形状应为 data.river.running.pausedAt');

  // 2) 继续：expectedPausedAt 是同一个暂停时间
  await putBatch(app, batchName(p2), batch('resume', p2, start, p1));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, undefined);
  assert.deepEqual(plugin.river.settings.running.pauses, [[p1, p2]]);

  // 3) 停止：expectedPausedAt 为 null，结束时间按安卓给的 p3 裁剪
  await putBatch(app, batchName(p3), batch('stop', p3, start, null));
  await env.flush(12);
  await plugin.river.importSpool(); // 串行队列：等自动导入把日记行写完（新文件有 900ms 延迟）
  assert.equal(plugin.river.settings.running, null);

  const day = M.dayKey(new Date(start));
  const file = app.vault.getAbstractFileByPath(`记录/河流/${day.slice(0, 4)}/${day.slice(0, 7)}.md`);
  assert.ok(file, '停止后应写入当天的河流记录');
  const text = await app.vault.read(file);
  assert.match(text, /深度阅读 · 设计系统 2h30m/, '有效时长应扣除 60 分钟暂停：4h 跨度 - 1h 暂停 = 2h30m；实际：' + text);
});

test('快照不匹配的批次不误改当前计时，并被消费清理而不是长期占着 spool', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 100 * minute;
  const { app, plugin } = await setup({ running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) } });

  // expectedStart 不一致（桌面端已换了一段）
  const stale = batchName(now - 90 * minute);
  await putBatch(app, stale, batch('pause', now - 90 * minute, start + 12345, null));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, undefined);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${stale}`), null, '过期批次应被消费掉');
  const staleAck = plugin.river.settings.spoolAcks.find((item) => item.file === stale);
  assert.equal(staleAck.status, 'skipped', '快照不符应回执 skipped 而不是已生效');
  assert.equal(staleAck.reason, 'stale_snapshot');

  // 状态不符：当前还在跑，却要求「继续」
  const wrong = batchName(now - 80 * minute);
  await putBatch(app, wrong, batch('resume', now - 80 * minute, start, now - 70 * minute));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, undefined);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${wrong}`), null);

  // 暂停后重复的暂停批次
  plugin.river.settings.running.pausedAt = now - 60 * minute;
  const dup = batchName(now - 50 * minute);
  await putBatch(app, dup, batch('pause', now - 50 * minute, start, null));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, now - 60 * minute);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${dup}`), null, '重复暂停批次应被消费');
});

test('被拒绝的停止批次（旧一段计时的 stop）被消费清理，不阻塞后续操作', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 100 * minute;
  const { app, plugin } = await setup({ running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) } });

  // 桌面端早已换了一段：这条 stop 指向旧 start，永远不可能再生效
  const staleStop = batchName(now - 90 * minute);
  await putBatch(app, staleStop, batch('stop', now - 90 * minute, start + 999999, null));
  // 同一时刻正常发来的暂停应照常生效
  const goodPause = batchName(now - 80 * minute);
  await putBatch(app, goodPause, batch('pause', now - 80 * minute, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.start, start, '当前计时不能被旧 stop 改掉');
  assert.equal(plugin.river.settings.running.pausedAt, now - 80 * minute, '后续暂停批次应正常生效');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${staleStop}`), null, '旧 stop 批次应被消费，不再滞留 spool');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${goodPause}`), null);
});

test('无效批次不阻塞有效批次；.part 临时文件被忽略', async () => {
  const minute = 60000;
  const now = Date.now();
  const start = now - 100 * minute;
  const { app, plugin } = await setup({ running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) } });

  await putBatch(app, batchName(now - 95 * minute), '{ 这不是 JSON');
  await putBatch(app, batchName(now - 94 * minute), JSON.stringify({ v: 2, ops: [], records: [] }));
  await putBatch(app, batchName(now - 93 * minute).replace('.json', '.part'), batch('pause', now - 93 * minute, start, null));

  const goodAt = now - 90 * minute;
  await putBatch(app, batchName(goodAt), batch('pause', goodAt, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, goodAt, '有效批次应生效');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${batchName(goodAt)}`), null);
  assert.ok(app.vault.getAbstractFileByPath(`${SPOOL}/${batchName(now - 95 * minute)}`), '损坏批次保留待人工处理');
  assert.ok(app.vault.getAbstractFileByPath(`${SPOOL}/${batchName(now - 93 * minute).replace('.json', '.part')}`), '临时文件不应被消费');
});

test('批次落到 spool 后立即导入，不用等 5 分钟轮询', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 100 * minute;
  const { app, plugin } = await setup({ running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) } });
  const at = now - 90 * minute;
  await putBatch(app, batchName(at), batch('pause', at, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, at);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${batchName(at)}`), null);
});

test('并发触发导入时同一批次只应用一次', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 100 * minute;
  const at = now - 90 * minute;
  const { app, plugin } = await setup({ running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) } });
  // 直接写文件内容，避开 create 监听，确保两次 importSpool 同时抢同一批
  await app.vault.createFolder('.obsidian/plugins/openflow/tmp'); // 占位无影响
  const f = await app.vault.create(`${SPOOL}/${batchName(at)}`, batch('pause', at, start, null));
  const results = await Promise.all([plugin.river.importSpool(), plugin.river.importSpool()]);
  await env.flush(12);
  assert.equal(plugin.river.settings.running.pausedAt, at);
  assert.ok(results.reduce((a, b) => a + b, 0) <= 1, '同一批次最多消费一次');
  assert.ok(!app.vault.getAbstractFileByPath(f.path));
});

test('带 records 的批次不会被静默消费', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 100 * minute;
  const { app, plugin } = await setup({ running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) } });
  const name = batchName(now - 90 * minute);
  await app.vault.create(`${SPOOL}/${name}`, JSON.stringify({
    v: 1, created: new Date().toISOString(), ops: [], records: [{ start: start, end: start + 600000, text: '旧记录' }],
  }));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.ok(app.vault.getAbstractFileByPath(`${SPOOL}/${name}`), '未支持的 records 批次应保留原样');
});

test('同一天第二次写入不再重复追加 #### 小节标题', async () => {
  const minute = 60000;
  const { app, plugin } = await setup({});
  // 固定取昨天本地中午，保证两次开始与结束都落在同一个本地自然日且早于当前时间
  const anchor = new Date();
  anchor.setDate(anchor.getDate() - 1);
  anchor.setHours(12, 0, 0, 0);
  const base = anchor.getTime();
  const day = M.dayKey(anchor);
  for (const [label, start] of [['上午阅读', base], ['下午写作', base + 60 * minute]]) {
    plugin.river.settings.running = { name: label, color: '#177CB0', start, date: day };
    await putBatch(app, batchName(start + 60 * minute), batch('stop', start + 60 * minute, start, null));
    await env.flush(12);
    await plugin.river.importSpool();
  }
  const file = app.vault.getAbstractFileByPath(`记录/河流/${day.slice(0, 4)}/${day.slice(0, 7)}.md`);
  const text = await app.vault.read(file);
  assert.equal((text.match(/^#### /gm) || []).length, 1, '小节标题只应出现一次：\n' + text);
  assert.match(text, /上午阅读/);
  assert.match(text, /下午写作/);
});

function startBatch(at, name, category) {
  const rid = '22222222-3333-4444-8555-666666666666';
  return JSON.stringify({
    v: 1,
    created: new Date(at).toISOString(),
    ops: [{ op: 'start', at, rid, name, category }],
    records: [],
  });
}

test('安卓批次：空闲时 start 由 App 独立开始一段河流，并立即落盘到 data.river.running', async () => {
  const now = Date.now();
  const { app, plugin } = await setup();
  const name = `${SPOOL}/start.json`;
  await putBatch(app, 'start.json', startBatch(now, '徒步 · 西湖', '生活'));
  await env.flush(12);
  await plugin.river.importSpool(); // 不依赖文件监听是否已注册完成，兜底导入一次
  assert.equal(plugin.river.settings.running.name, '徒步 · 西湖');
  assert.equal(plugin.river.settings.running.category, '生活');
  assert.equal(plugin.river.settings.running.start, now, '开始时间采用批次里的 at，避免同步延迟');
  assert.ok(plugin.river.settings.running.color, '应按分类生成颜色');
  assert.equal(app.vault.getAbstractFileByPath(name), null, '已消费的 start 批次应删除');
  assert.equal(app.__savedData.data.river.running.name, '徒步 · 西湖');
  assert.ok(plugin.river.settings.categories.includes('生活'), '新分类应记入分类列表');
});

test('安卓批次：已有计时时 start 被拒绝并立即消费，回执写明 busy，不覆盖当前计时', async () => {
  const now = Date.now();
  const start = now - 30 * 60000;
  const { app, plugin } = await setup({
    running: { name: '写方案', color: '#177CB0', category: '学习', start, date: M.dayKey(new Date(start)) },
  });
  await putBatch(app, 'start.json', startBatch(now, '徒步 · 西湖', '生活'));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.name, '写方案');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/start.json`), null, '被拒绝的 start 批次应立即消费，不再滞留 spool');
  const ack = plugin.river.settings.spoolAcks.find((item) => item.file === 'start.json');
  assert.ok(ack, '应写入回执');
  assert.equal(ack.status, 'rejected');
  assert.equal(ack.reason, 'busy');
  assert.equal(app.__savedData.data.river.spoolAcks.find((item) => item.file === 'start.json').status, 'rejected');
});

test('安卓批次：start 缺少名称时被拒绝并立即消费，回执写明 invalid_name', async () => {
  const now = Date.now();
  const { app, plugin } = await setup();
  await putBatch(app, 'start.json', startBatch(now, '   ', '生活'));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running, null);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/start.json`), null);
  const ack = plugin.river.settings.spoolAcks.find((item) => item.file === 'start.json');
  assert.equal(ack.status, 'rejected');
  assert.equal(ack.reason, 'invalid_name');
});

test('安卓批次：手机时钟快 20 分钟的 start 被拒绝并回执，不会创建未来计时', async () => {
  const now = Date.now();
  const future = now + 20 * 60000;
  const { app, plugin } = await setup();
  await putBatch(app, 'start-future.json', startBatch(future, '未来的一段', '学习'));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running, null);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/start-future.json`), null);
  const ack = plugin.river.settings.spoolAcks.find((item) => item.file === 'start-future.json');
  assert.equal(ack.status, 'rejected');
  assert.equal(ack.reason, 'clock_ahead');
});

test('生效的暂停批次写入 applied 回执并随 data.json 落盘', async () => {
  const now = Date.now();
  const start = now - 10 * 60000;
  const pauseAt = now - 2 * 60000;
  const { app, plugin } = await setup({
    running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) },
  });
  const name = batchName(pauseAt);
  await putBatch(app, name, batch('pause', pauseAt, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  const ack = plugin.river.settings.spoolAcks.find((item) => item.file === name);
  assert.equal(ack.status, 'applied');
  assert.equal(ack.reason, '');
  assert.equal(app.__savedData.data.river.spoolAcks.find((item) => item.file === name).status, 'applied');
});

test('手机时钟略快时 stop 不被截断到 start 之前，仍能写入记录', async () => {
  const now = Date.now();
  const start = now - 30 * 1000;
  const stopAt = now + 60 * 1000; // 比插件时钟快 1 分钟，仍在 2 分钟容差内
  const { app, plugin } = await setup({
    running: { name: '午后散步', color: '#177CB0', start, date: M.dayKey(new Date(start)) },
  });
  const name = batchName(now);
  await putBatch(app, name, batch('stop', stopAt, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running, null);
  const day = M.dayKey(new Date(start));
  const file = app.vault.getAbstractFileByPath(`记录/河流/${day.slice(0, 4)}/${day.slice(0, 7)}.md`);
  assert.ok(file, '停止后应写入当天河流记录（旧逻辑会把 stop 截到 now 导致 tooShort）');
  const text = await app.vault.read(file);
  assert.match(text, /午后散步/);
  const ack = plugin.river.settings.spoolAcks.find((item) => item.file === name);
  assert.equal(ack.status, 'applied');
});

test('spool 中 .part 被 rename 成 .json 也会立即触发导入，不用等轮询', async () => {
  const now = Date.now();
  const { app, plugin } = await setup();
  const part = await putBatch(app, 'start.part', startBatch(now, '重命名开始', '学习'));
  await env.flush(12);
  assert.equal(plugin.river.settings.running, null, '.part 文件不应被当作批次读取');
  const name = batchName(now);
  await app.vault.rename(part, `${SPOOL}/${name}`);
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running?.name, '重命名开始');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${name}`), null);
});

test('安卓批次：超过 15 分钟的过期 start 请求被丢弃，不会在之后意外开始', async () => {
  const old = Date.now() - 20 * 60000;
  const { app, plugin } = await setup();
  await putBatch(app, 'start-old.json', startBatch(old, '昨天的事', '学习'));
  // 文件创建监听会自动触发一次导入；这里等它跑完，再兜底轮询一次，不依赖「恰好由本次调用消费」
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running, null, '过期 start 不应创建计时');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/start-old.json`), null, '过期批次应被消费清理');
});

test('同一秒写入的多个批次按操作时间生效，而不是按文件名', async () => {
  const now = Date.now();
  const startAt = now - 60000;
  const pauseAt = now - 30000;
  const { app, plugin } = await setup();
  const stamp = '20261231T235959';
  // start 的随机后缀按字典序排在 pause 之后；若按文件名排序，pause 会先被处理而失败
  const namePause = `${stamp}-00000000000000000000000000000000.json`;
  const nameStart = `${stamp}-ffffffffffffffffffffffffffffffff.json`;
  const bStart = JSON.stringify({
    v: 1, created: new Date().toISOString(),
    ops: [{ op: 'start', at: startAt, rid: 'r-start', name: '徒步 · 西湖', category: '学习' }],
    records: [],
  });
  const bPause = JSON.stringify({
    v: 1, created: new Date().toISOString(),
    ops: [{ op: 'pause', at: pauseAt, rid: 'r-pause', expectedStart: startAt, expectedPausedAt: null }],
    records: [],
  });
  const p1 = putBatch(app, namePause, bPause);
  const p2 = putBatch(app, nameStart, bStart);
  await Promise.all([p1, p2]);
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running?.start, startAt);
  assert.equal(plugin.river.settings.running.pausedAt, pauseAt);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${namePause}`), null);
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${nameStart}`), null);
});

test('恢复后迟到的重复暂停批次被跳过，不会把计时再次暂停', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 100 * minute;
  const p1 = now - 60 * minute;
  const r1 = now - 50 * minute;
  const { app, plugin } = await setup({
    running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) },
  });
  // 暂停 → 继续
  await putBatch(app, batchName(p1), batch('pause', p1, start, null));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, p1);
  await putBatch(app, batchName(r1), batch('resume', r1, start, p1));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, undefined);
  assert.deepEqual(plugin.river.settings.running.pauses, [[p1, r1]]);
  await plugin.river.importSpool();
  // 同一时刻的重复暂停（例如通知被点了两次）此时才重试：应被消费掉而不是再次暂停
  const dupName = batchName(now - 40 * minute);
  await putBatch(app, dupName, batch('pause', p1, start, null));
  await env.flush(12);
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, undefined, '过期重复暂停不应生效');
  assert.equal(app.vault.getAbstractFileByPath(`${SPOOL}/${dupName}`), null, '重复批次应被消费');
});

test('手机时钟比插件快时暂停/继续的快照仍能对上（不截断外部时刻）', async () => {
  const now = Date.now();
  const minute = 60000;
  const start = now - 30 * minute;
  const { app, plugin } = await setup({
    running: { name: '写方案', color: '#177CB0', start, date: M.dayKey(new Date(start)) },
  });
  const pauseAt = now + 5000;
  const resumeAt = now + 8000;
  await putBatch(app, batchName(now - 2 * minute), batch('pause', pauseAt, start, null));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, pauseAt, '暂停时刻应原样保留');
  await putBatch(app, batchName(now - 1 * minute), batch('resume', resumeAt, start, pauseAt));
  await plugin.river.importSpool();
  assert.equal(plugin.river.settings.running.pausedAt, undefined);
  assert.deepEqual(plugin.river.settings.running.pauses, [[pauseAt, resumeAt]]);
});
