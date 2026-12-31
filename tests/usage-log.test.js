'use strict';
/*
 * tests/usage-log.test.js — 功能入口使用计数（usage-log）单元测试。
 * 覆盖：记录写入、批量合并落盘、不设天数/条数上限、开关关闭不记录不写入、
 *       变大提醒与清空、使用报告聚合（含 0 次）。
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert');

const env = require('./register.js');
const usageLog = require('../src/usage-log.js');

function makePlugin(options = {}) {
  const files = new Map(Object.entries(options.files || {}));
  const calls = { write: 0, append: 0, read: 0 };
  const adapter = {
    exists: async (p) => files.has(p),
    stat: async (p) => (files.has(p) ? { type: 'file', size: Buffer.byteLength(files.get(p), 'utf8') } : null),
    read: async (p) => { calls.read += 1; if (!files.has(p)) throw Error('File not found: ' + p); return files.get(p); },
    write: async (p, data) => { calls.write += 1; files.set(p, String(data)); },
    append: async (p, data) => {
      calls.append += 1;
      if (!files.has(p)) throw Error('File not found: ' + p);
      files.set(p, files.get(p) + String(data));
    },
  };
  const plugin = {
    app: { vault: { configDir: '.obsidian', adapter } },
    manifest: { id: 'openflow', dir: '.obsidian/plugins/openflow' },
    settings: { usageLogEnabled: options.enabled !== false },
    _files: files,
    _calls: calls,
  };
  return plugin;
}

const LOG_PATH = '.obsidian/plugins/openflow/log.json';

function lines(plugin, path = LOG_PATH) {
  const text = plugin._files.get(path) || '';
  return text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

afterEach(async () => {
  await usageLog.detach();
  env.reset();
  usageLog.CONFIG.warnBytes = 200 * 1024;
  usageLog.CONFIG.flushMs = 5000;
});

test('记录只写入入口 id 与时间戳，保存在插件目录 log.json', async () => {
  const plugin = makePlugin();
  await usageLog.attach(plugin);
  const before = Date.now();
  assert.equal(usageLog.track('view:report:overview'), true);
  assert.equal(usageLog.track('view:panel:dock'), true);
  assert.equal(await usageLog.flush(), true);

  assert.ok(plugin._files.has(LOG_PATH), '应写入插件目录下的 log.json');
  const rows = lines(plugin);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r[0]), ['view:report:overview', 'view:panel:dock']);
  for (const row of rows) {
    assert.equal(row.length, 2, '每条只保留 id 与时间戳两个字段');
    assert.equal(typeof row[1], 'number');
    assert.ok(row[1] >= before && row[1] <= Date.now());
  }
});

test('连续高频点击只在一次 flush 中合并追加，不在每次点击时落盘', async () => {
  const plugin = makePlugin();
  await usageLog.attach(plugin);
  for (let i = 0; i < 20; i++) assert.equal(usageLog.track('view:action:list'), true);
  assert.equal(plugin._calls.write + plugin._calls.append, 0, '点击时不应立即写文件');
  assert.equal(await usageLog.flush(), true);
  assert.equal(plugin._calls.write + plugin._calls.append, 1, '20 次点击合并为一次写入');
  assert.equal(lines(plugin).length, 20);

  // 第二批走追加，不重写已有内容
  for (let i = 0; i < 5; i++) usageLog.track('view:action:list');
  assert.equal(await usageLog.flush(), true);
  assert.equal(plugin._calls.append, 1);
  assert.equal(lines(plugin).length, 25);
});

test('不限制天数与条数：旧记录和超过 2000 条的记录都不会被裁掉', async () => {
  const oldTs = Date.now() - 1000 * 86400000;
  const seeded = [];
  for (let i = 0; i < 2500; i++) seeded.push(JSON.stringify(['view:shop', oldTs + i]));
  const plugin = makePlugin({ files: { [LOG_PATH]: seeded.join('\n') + '\n' } });
  await usageLog.attach(plugin);
  usageLog.track('view:shop');
  assert.equal(await usageLog.flush(), true);

  const rows = lines(plugin);
  assert.equal(rows.length, 2501, '超过 2000 条也不裁剪');
  assert.equal(rows[0][1], oldTs, '1000 天前的旧记录也保留');
  assert.equal(rows[rows.length - 1][0], 'view:shop');
});

test('开关关闭后不记录、不写入；关闭前未落盘的批次也不再写', async () => {
  const plugin = makePlugin();
  await usageLog.attach(plugin);
  plugin.settings.usageLogEnabled = false;
  assert.equal(usageLog.track('view:report:time'), false);
  assert.equal(await usageLog.flush(), false);
  assert.equal(plugin._files.has(LOG_PATH), false, '关闭开关时不应创建 log.json');

  // 打开记录后产生 pending，再关闭开关：flush 不得写入
  plugin.settings.usageLogEnabled = true;
  assert.equal(usageLog.track('view:report:time'), true);
  plugin.settings.usageLogEnabled = false;
  assert.equal(await usageLog.flush(), false);
  assert.equal(plugin._files.has(LOG_PATH), false);

  // detach 在关闭时同样不写
  await usageLog.detach(plugin);
  assert.equal(plugin._files.has(LOG_PATH), false);
});

test('文件达到提醒阈值时提示清理，且不重复刷屏；清空后记录归零', async () => {
  usageLog.CONFIG.warnBytes = 160;
  const plugin = makePlugin();
  await usageLog.attach(plugin);
  for (let i = 0; i < 20; i++) usageLog.track('view:report:overview');
  await usageLog.flush();
  const warnings = env.notices.filter((n) => n.message.includes('清空'));
  assert.equal(warnings.length, 1, '达到阈值提醒一次');
  assert.ok(!/\d/.test(warnings[0].message), '提醒文案不显示计数');

  await usageLog.flush();
  assert.equal(env.notices.filter((n) => n.message.includes('清空')).length, 1, '未继续增长时不重复提醒');

  assert.equal(await usageLog.clear(plugin), true);
  assert.equal(plugin._files.get(LOG_PATH), '');
  usageLog.track('view:report:overview');
  await usageLog.flush();
  assert.equal(lines(plugin).length, 1, '清空后重新开始记录');
});

test('使用报告按入口聚合次数与最近时间，并标出 0 次入口', async () => {
  const t1 = new Date(2026, 11, 30, 9, 5, 0).getTime();
  const t2 = new Date(2026, 11, 31, 20, 15, 30).getTime();
  const seeded = [
    JSON.stringify(['view:report:overview', t1]),
    JSON.stringify(['view:report:overview', t2]),
    JSON.stringify(['view:shop', t1]),
    JSON.stringify(['custom:unknown-entry', t2]),
  ].join('\n') + '\n';
  const plugin = makePlugin({ files: { [LOG_PATH]: seeded } });
  await usageLog.attach(plugin);

  const text = await usageLog.reportText(plugin);
  assert.ok(text.includes('OpenFlow 功能入口使用报告'));
  const overviewLine = text.split('\n').find((l) => l.includes('view:report:overview'));
  assert.ok(overviewLine.includes('2 次'));
  assert.ok(overviewLine.includes('2026-12-31 20:15:30'));
  const shopLine = text.split('\n').find((l) => l.includes('view:shop'));
  assert.ok(shopLine.includes('1 次'));
  const zeroLine = text.split('\n').find((l) => l.includes('view:report:areas'));
  assert.ok(zeroLine.includes('0 次'), '未使用的入口要标出 0 次');
  assert.ok(zeroLine.includes('从未'));
  assert.ok(text.includes('custom:unknown-entry'), '未登记的入口也要出现，不能丢数据');
});

test('openReport 打开可读的使用报告弹窗', async () => {
  const plugin = makePlugin();
  await usageLog.attach(plugin);
  usageLog.track('view:panel:dock');
  await usageLog.flush();
  await usageLog.openReport(plugin);
  const modal = env.obsidian.__mock.openModals[0];
  assert.ok(modal, '应打开报告弹窗');
  assert.equal(modal.titleEl.textContent, 'OpenFlow：使用报告');
  assert.ok(modal.contentEl.textContent.includes('view:panel:dock'));
  assert.ok(modal.contentEl.textContent.includes('1 次'));
});

test('非法入口 id 被忽略', async () => {
  const plugin = makePlugin();
  await usageLog.attach(plugin);
  assert.equal(usageLog.track(''), false);
  assert.equal(usageLog.track('笔记标题'), false);
  assert.equal(usageLog.track('a'.repeat(200)), false);
  assert.equal(await usageLog.flush(), false);
  assert.equal(plugin._files.has(LOG_PATH), false);
});
