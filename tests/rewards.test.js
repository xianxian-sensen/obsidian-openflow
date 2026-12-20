'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const Plugin = require('../main');
const { buildCtx } = require('../src/views/views');
const { POINTS, RECEIPT, TASK_ID, GRANTED, Rewards } = require('../src/rewards');

let plugin;
afterEach(async () => { plugin?.onunload(); await plugin?.saving; plugin = null; env.reset(); });
async function start(app) {
  plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  return plugin;
}
async function setup(vaultMode = 'adapted') {
  env.reset();
  const app = env.createApp();
  app.__pluginData = { settings: { vaultMode, autoRoute: true, startupPanel: false, remindersEnabled: false }, data: {} };
  if (vaultMode === 'full') {
    await app.vault.createFolder('任务');
    await app.vault.create('任务/旧任务.md', '---\nFLO.W: [Task]\nStatus: Done\nopenflow_reward_points: 90\n---\n');
  }
  const p = await start(app);
  return { app, p };
}
const field = (modal, label) => modal.contentEl.querySelector(`[aria-label="${label}"]`);
const click = (root, label) => {
  const btn = [...root.querySelectorAll('button')].find(b => b.textContent === label);
  assert.ok(btn, 'missing button: ' + label);
  return btn.onclick();
};
const fields = async (p, f) => p.core.split(await p.app.vault.read(f)).fm;

for (const mode of ['adapted', 'full']) test(`${mode}: optional YAML reward is set on creation and earned once`, async () => {
  const { app, p } = await setup(mode);
  assert.equal(p.rewards.balance(), 0);
  const quick = p.openQuickTask();
  field(quick, '标题').value = '读一章';
  field(quick, '完成奖励（积分，可选）').value = '12';
  await click(quick.contentEl, '创建任务');
  const task = app.vault.getMarkdownFiles().find(f => f.basename.endsWith(' - 读一章'));
  assert.ok(task, JSON.stringify(app.vault.getMarkdownFiles().map(f=>f.path)));
  const status = mode === 'adapted' ? 'status' : 'Status';
  assert.equal((await fields(p, task))[POINTS], 12);
  assert.equal((await fields(p, task))[status], mode === 'adapted' ? 'inbox' : 'Todo');
  const key = (await fields(p, task))[TASK_ID];
  assert.match(key, /^[0-9a-f-]{36}$/);
  const ctx = await buildCtx(p, null, 'list');
  const details = ctx.actions.changeStatus(task.path);
  field(details, '完成奖励（积分，可选）').value = '18';
  details.contentEl.querySelector('select').value = 'done';
  await click(details.contentEl, '确定');
  assert.equal(p.rewards.balance(), 18);
  const before = await fields(p, task);
  assert.equal(before[RECEIPT], undefined);
  assert.equal(before[GRANTED], 18);
  assert.equal(before[TASK_ID], key);
  assert.match(task.path, /已完成/);
  await app.fileManager.renameFile(task, task.path.replace('读一章', '读两章'));
  await p.core.patch(task.path, { Status: 'Doing', [POINTS]: 20 });
  await Promise.all([p.core.complete(task.path), p.core.complete(task.path)]);
  assert.equal((await fields(p, task))[TASK_ID], key);
  assert.equal((await fields(p, task))[GRANTED], before[GRANTED]);
  assert.equal(p.rewards.balance(), 18);
  const viaCommand = await p.core.createObject('Task', '完成命令', { [POINTS]: 5 });
  await p.openFile(viaCommand);
  await p._commands.find(c => c.id === 'complete').callback();
  assert.equal(p.rewards.balance(), 23);
});

test('zero, missing, project and historical notes do not earn', async () => {
  const { app, p } = await setup();
  await assert.rejects(() => p.core.createObject('Task', '非法积分', { [POINTS]: '1.5' }), /整数/);
  const no = await p.core.createObject('Task', '不奖励', { [POINTS]: 0 });
  const project = await p.core.createObject('Project', '项目', { [POINTS]: 50 });
  const old = await p.core.createObject('Task', '历史完成', { status: 'done', [POINTS]: 9 });
  for (const f of [no, project, old]) await p.core.complete(f.path);
  assert.equal((await fields(p, no))[POINTS], undefined);
  assert.equal((await fields(p, project))[POINTS], undefined);
  assert.equal(p.rewards.balance(), 0);
});

test('direct property completion earns once and renames the legacy reward field', async () => {
  const { app, p } = await setup();
  const task = await p.core.createObject('Task', '属性完成');
  const change = async fn => {
    await app.fileManager.processFrontMatter(task, fn);
    await env.flush();
  };
  await change(fm => { fm.openflow_reward_points = 8; fm.status = 'doing'; });
  assert.equal(p.rewards.balance(), 0);
  await change(fm => { fm.status = 'done'; });
  await env.waitFor(() => p.rewards.balance() === 8, '属性完成发奖');
  assert.equal((await fields(p, task)).reward, 8);
  assert.equal((await fields(p, task)).openflow_reward_points, undefined);
  await change(fm => { fm.status = 'doing'; });
  await change(fm => { fm.status = 'done'; });
  assert.equal(p.rewards.balance(), 8);
});

test('legacy receipt ID becomes the global ID without earning twice', async () => {
  const { app, p } = await setup();
  const task = await p.core.createObject('Task', '旧凭证', { status: 'done', reward: 8 });
  const receipt = { id: 'legacy-task-1', points: 8, at: 123 };
  await app.fileManager.processFrontMatter(task, fm => { delete fm[TASK_ID]; fm[RECEIPT] = receipt; });
  await p.rewards.credit([{ receipt, name: '旧凭证' }]);
  await p.core.patch(task.path, { status: 'doing' });
  await p.core.complete(task.path);
  const fm = await fields(p, task);
  assert.equal(fm[TASK_ID], receipt.id);
  assert.equal(fm[GRANTED], 8);
  assert.equal(fm[RECEIPT], undefined);
  assert.equal(p.rewards.balance(), 8);
  await p.openShop();
  assert.equal(p.rewards.state().ledger[0].at, 123);
  assert.equal(p.rewards.state().ledger.length, 1);
});

test('failed ledger save preserves the task receipt and next startup recovers exactly once', async () => {
  const { app, p } = await setup();
  const task = await p.core.createObject('Task', '凭证', { [POINTS]: 11 });
  const persist = p.persistRewards.bind(p);
  p.persistRewards = async () => { throw Error('disk busy'); };
  await p.core.complete(task.path);
  assert.equal((await fields(p, task))[GRANTED], 11);
  assert.equal(p.rewards.balance(), 0);
  p.persistRewards = persist;
  p.onunload(); await p.saving; p.unload?.();
  app.__pluginData = app.__savedData;
  const restarted = await start(app);
  assert.equal(restarted.rewards.balance(), 11);
  await restarted.openShop(); await restarted.openShop();
  assert.equal(restarted.rewards.state().ledger.length, 1);
});

test('standalone shop reuses its tab; add prize and redeem through the confirmation UI', async () => {
  const { p } = await setup();
  const task = await p.core.createObject('Task', '收集积分', { [POINTS]: 20 });
  await p.core.complete(task.path);
  const opening = await Promise.all([p.openShop(), p.openShop()]);
  assert.equal(opening[0], opening[1]);
  assert.equal(await p.openShop(), opening[0]);
  const shop = opening[0].view;
  assert.equal(shop.getViewType(), 'openflow-shop');
  await click(shop.containerEl, '新增奖品');
  const form = document.querySelector('.flow-shop-modal');
  const [name, price] = form.querySelectorAll('input');
  name.value = '看一集动画'; price.value = '7';
  await click(form, '保存');
  await click(shop.containerEl, '兑换');
  const confirm = document.querySelector('.flow-shop-modal');
  await Promise.all([click(confirm, '确认兑换'), click(confirm, '确认兑换')]);
  assert.equal(p.rewards.balance(), 13);
  assert.ok(shop.containerEl.querySelector('.obsidian-sim.openflow-surface > [data-type="openflow-shop"] .flow-core-report-root .flow-card.is-section'));
  assert.ok(shop.containerEl.querySelector('.flow-shop button.flow-core-button-primary'));
  const redeemedStatus = [...shop.containerEl.querySelectorAll('button')].find(b => b.textContent === '已兑换');
  assert.ok(redeemedStatus?.disabled);
  const archive = redeemedStatus.closest('details.flow-shop-redeemed');
  assert.ok(archive && !archive.open, 'redeemed prizes are collapsed by default');
  assert.equal(shop.containerEl.querySelectorAll('.flow-shop-prize').length, archive.querySelectorAll('.flow-shop-prize').length);
  const ledgerTab = [...shop.containerEl.querySelectorAll('[role="tab"]')].find(tab => tab.textContent === '积分流水');
  assert.ok(ledgerTab);
  ledgerTab.click();
  assert.match(shop.containerEl.textContent, /兑换 · 看一集动画/);
  const panel = shop.containerEl.querySelector('[role="tabpanel"]');
  shop.render();
  assert.equal(shop.containerEl.querySelector('[role="tabpanel"]'), panel, 'layout refresh must not replace unchanged UI');
  assert.deepEqual(p.app.__savedData.data.rewards, p.rewards.state());
  const desk = p.app;
  p.onunload(); await p.saving; p.unload?.();
  desk.__pluginData = desk.__savedData;
  const restarted = await start(desk);
  assert.equal(restarted.rewards.balance(), 13);
  assert.equal(restarted.rewards.state().ledger.length, 2);
});

test('failed reward transaction is never picked up by a queued general save', async () => {
  const { app, p } = await setup();
  const { Plugin: MockPlugin } = require('obsidian');
  const save = MockPlugin.prototype.saveData;
  let rejectWrite, began;
  const started = new Promise(resolve => { began = resolve; });
  MockPlugin.prototype.saveData = function (next) {
    if (next.data.rewards?.prizes.length) return new Promise((_, reject) => { rejectWrite = reject; began(); });
    return save.call(this, next);
  };
  let regular;
  try {
    const failed = p.rewards.savePrize({ name: '未保存', price: 5 });
    await started;
    regular = p.saveData();
    const settled = Promise.allSettled([failed, regular]);
    rejectWrite(Error('disk busy'));
    assert.deepEqual((await settled).map(result => result.status), ['rejected', 'fulfilled']);
    assert.equal(p.rewards.state().prizes.length, 0);
  } finally { MockPlugin.prototype.saveData = save; }
  await p.saveData();
  assert.equal(app.__savedData.data.rewards, undefined);
});

test('redemption revalidates price, availability and balance, and failed saves cannot spend points', async () => {
  const host = { data: {}, fail: false, async persistRewards(next) { if (this.fail) throw Error('disk busy'); this.data.rewards = structuredClone(next); } };
  const rewards = new Rewards(host);
  await rewards.credit([{ receipt: { id: 'task1', points: 10, at: 1 }, name: '完成' }]);
  const prize = await rewards.savePrize({ name: '电影', price: 5 });
  await rewards.savePrize({ name: '电影', price: 6 }, prize.id);
  await assert.rejects(rewards.redeem(prize.id, 5, 'r'), /价格/);
  await rewards.archive(prize.id, true);
  await assert.rejects(rewards.redeem(prize.id, 6, 'r'), /下架/);
  await rewards.archive(prize.id, false);
  host.fail = true;
  await assert.rejects(rewards.redeem(prize.id, 6, 'r'), /disk busy/);
  assert.equal(rewards.balance(), 10);
  host.fail = false;
  await Promise.all([rewards.redeem(prize.id, 6, 'r'), rewards.redeem(prize.id, 6, 'r')]);
  await assert.rejects(rewards.redeem(prize.id, 6, 'other'), /已兑换/);
  const other = await rewards.savePrize({ name: '另一份奖品', price: 6 });
  await assert.rejects(rewards.redeem(other.id, 6, 'other'), /积分不足/);
  await rewards.savePrize({ name: '改名', price: 4 }, prize.id);
  await rewards.archive(prize.id, true);
  await rewards.archive(prize.id, false);
  const reloaded = new Rewards({ data: structuredClone(host.data) });
  await assert.rejects(reloaded.redeem(prize.id, 4, 'after-restart'), /已兑换/);
  assert.equal(reloaded.balance(), 4);
  assert.equal(reloaded.state().ledger[1].name, '电影');
  assert.equal(reloaded.state().ledger[1].delta, -6);
});
