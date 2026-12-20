'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Rewards } = require('../src/rewards');
function host() { return { data: {}, async persistRewards(next) { this.data.rewards = structuredClone(next); } }; }
const cards = [{ id: 'normal', name: '普通', probability: 90 }, { id: 'rare', name: '稀有', probability: 10 }];
test('card pool validates exact probabilities and pity settings', async () => {
  const r = new Rewards(host());
  await assert.rejects(r.savePool({ name: '错误', price: 2, cards: [{ name: 'A', probability: 99 }] }), /100%/);
  await assert.rejects(r.savePool({ name: '错误', price: 2, cards: [{ name: 'A', probability: 100.001 }] }), /两位/);
  await assert.rejects(r.savePool({ name: '错误', price: 2, cards, pityEnabled: true, pityCount: 2 }), /保底卡片/);
  const pool = await r.savePool({ name: '测试池', price: 2, cards, pityEnabled: true, pityCount: 2, pityCardId: 'rare' });
  assert.equal(pool.cards.reduce((n, card) => n + card.weight, 0), 10000);
  assert.equal(pool.pityCount, 2);
});
test('draw charges once, respects probability boundaries and hard pity', async () => {
  const h = host(); const r = new Rewards(h);
  await r.credit([{ receipt: { id: 'task', taskId: 'task', points: 20, at: 1 }, name: '完成' }]);
  const pool = await r.savePool({ name: '测试池', price: 3, cards, pityEnabled: true, pityCount: 2, pityCardId: 'missing' }).catch(() => null);
  const good = await r.savePool({ name: '测试池', price: 3, cards, pityEnabled: false });
  const first = await r.draw(good.id, good.revision, 'draw1', { random: () => 0.8999 });
  assert.equal(first.cardName, '普通');
  const duplicate = await r.draw(good.id, good.revision, 'draw1', { random: () => 0 });
  assert.equal(duplicate, undefined);
  assert.equal(r.balance(), 17);
  const batch = await r.draw(good.id, good.revision, 'batch', { count: 5, random: () => 0.1 });
  assert.equal(batch.length, 5);
  assert.equal(r.balance(), 2);
  assert.equal(r.state().ledger.filter(row => row.batchId === 'batch').length, 5);
  const duplicateBatch = await r.draw(good.id, good.revision, 'batch', { count: 5, random: () => 0.1 });
  assert.equal(duplicateBatch, undefined);
  assert.equal(r.balance(), 2);
});
test('pool revision prevents stale confirmation and pools have separate state', async () => {
  const h = host(); const r = new Rewards(h);
  await r.credit([{ receipt: { id: 'task', taskId: 'task', points: 30, at: 1 }, name: '完成' }]);
  const a = await r.savePool({ name: 'A', price: 2, cards, pityEnabled: true, pityCount: 2, pityCardId: 'x' }).catch(() => null);
  const pool = await r.savePool({ name: 'A', price: 2, cards, pityEnabled: true, pityCount: 2, pityCardId: 'rare' });
  await assert.rejects(r.savePool({ name: 'A2', price: 2, cards, pityEnabled: true, pityCount: 2, pityCardId: pool.cards[1].id }, pool.id, pool.revision - 1), /变化/);
  await r.draw(pool.id, pool.revision, 'a1', { expectedRemaining: 2, random: () => 0 });
  const other = await r.savePool({ name: 'B', price: 2, cards, pityEnabled: true, pityCount: 2, pityCardId: 'rare' });
  assert.equal(r.pityRemaining(other), 2);
});

test('batch advances pity across draws and commits nothing on failure', async () => {
  const h = host();
  const r = new Rewards(h);
  await r.credit([{ receipt: { id: 'credit', points: 20, at: 1 }, name: '完成' }]);
  const pool = await r.savePool({ name: '保底池', price: 3, cards, pityEnabled: true, pityCount: 2, pityCardId: 'rare' });
  await assert.rejects(r.draw(pool.id, pool.revision, 'too-many', { count: 7 }), /积分不足/);
  const snapshot = structuredClone(h.data.rewards);
  const save = h.persistRewards;
  h.persistRewards = async () => { throw Error('disk busy'); };
  await assert.rejects(r.draw(pool.id, pool.revision, 'failed', { count: 4, random: () => 0 }), /disk busy/);
  assert.deepEqual(h.data.rewards, snapshot);
  h.persistRewards = save;
  const rows = await r.draw(pool.id, pool.revision, 'pity-batch', { count: 3, expectedRemaining: 2, random: () => 0 });
  assert.deepEqual(rows.map(row => [row.cardId, row.pity]), [['normal', false], ['rare', true], ['normal', false]]);
  assert.equal(r.balance(), 11);
  assert.equal(r.pityRemaining(r.state().pools[0]), 1);
});


test('manual deductions validate balance and deletion preserves accounting and deduplication', async () => {
  const r = new Rewards(host());
  await r.credit([{ receipt: { id: 'task', points: 10, at: 1 }, name: '完成' }]);
  await assert.rejects(r.deduct('11', '', 'large'), /积分不足/);
  await assert.rejects(r.deduct('1.5', '', 'fraction'), /整数/);
  const row = await r.deduct('3', ' 测试原因 ', 'penalty');
  assert.equal(row.name, '测试原因');
  assert.equal(r.balance(), 7);
  await r.deleteLedgerRow(row.id);
  assert.equal(r.state().ledger.find(item => item.id === row.id).hidden, true);
  assert.equal(r.balance(), 7);
  assert.equal(await r.deduct('3', '', 'penalty'), undefined);
  const prize = await r.savePrize({ name: '奖品', price: 1 });
  await r.redeem(prize.id, 1, 'redeemed');
  await r.deleteLedgerRow('redeemed');
  await assert.rejects(r.redeem(prize.id, 1, 'again'), /已兑换/);
  assert.equal(r.balance(), 6);
});
