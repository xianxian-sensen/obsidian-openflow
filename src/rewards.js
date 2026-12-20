'use strict';
const POINTS = 'reward';
const LEGACY_POINTS = 'openflow_reward_points';
const rewardOf = fm => fm?.[POINTS] ?? fm?.[LEGACY_POINTS];
const RECEIPT = 'openflow_reward_receipt';
const TASK_ID = 'task_id';
const GRANTED = 'reward_granted';
const MAX = 999999;
const validPoints = n => Number.isInteger(n) && n > 0 && n <= MAX;
function points(value, required = false) {
  const raw = String(value ?? '').trim();
  if (!required && (!raw || raw === '0')) return null;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || !validPoints(n)) throw Error('积分须为 1–999999 的整数');
  return n;
}
const id = () => globalThis.crypto.randomUUID();
const validId = value => typeof value === 'string' && !!value.trim();
function legacyReceipt(fm) {
  const r = fm?.[RECEIPT];
  return r && validId(r.id) && validPoints(r.points) && Number.isSafeInteger(r.at) && r.at > 0 ? r : null;
}
function taskId(fm) { return validId(fm?.[TASK_ID]) ? fm[TASK_ID] : legacyReceipt(fm)?.id; }
function receiptOf(fm, at = Date.now()) {
  const old = legacyReceipt(fm);
  const key = taskId(fm);
  if (old) return { ...old, taskId: key };
  return key && validPoints(fm?.[GRANTED]) ? { id: key, taskId: key, points: fm[GRANTED], at } : null;
}
class Rewards {
  constructor(plugin) { this.p = plugin; this.queue = Promise.resolve(); }
  state() { return this.p.data.rewards ?? { version: 2, prizes: [], pools: [], ledger: [] }; }
  normalizeState(state) { state.prizes ??= []; state.pools ??= []; state.ledger ??= []; state.version ??= 2; return state; }
  poolCards(input) {
    const cards = Array.isArray(input) ? input : [];
    if (!cards.length || cards.length > 50) throw Error('卡池须有 1–50 张卡');
    const seen = new Set(), ids = new Set(); let total = 0;
    const result = cards.map(card => {
      const name = String(card.name ?? '').trim();
      const description = String(card.description ?? '').trim();
      if (description.length > 200) throw Error('卡片说明不能超过 200 字');
      const raw = String(card.probability ?? '').trim();
      if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw Error('卡片概率最多两位小数');
      const probability = Number(raw);
      const cardId = card.id || id();
      if (ids.has(cardId)) throw Error('卡片 ID 不能重复');
      ids.add(cardId);
      if (!name || name.length > 80 || seen.has(name)) throw Error('卡片名称不能为空且不能重复');
      if (!Number.isFinite(probability) || probability <= 0) throw Error('卡片概率必须大于 0');
      const scaled = Math.round(probability * 100);
      if (scaled > 10000) throw Error('概率最多两位小数');
      seen.add(name); total += scaled;
      return { id: cardId, name, description, weight: scaled };
    });
    if (total !== 10000) throw Error('所有卡片概率合计必须为 100%');
    return result;
  }
  pityRemaining(pool) { return pool.pityEnabled ? Math.max(1, pool.pityCount - (pool.misses || 0)) : null; }
  balance(state = this.state()) { return state.ledger.reduce((sum, row) => sum + row.delta, 0); }
  change(fn) {
    const job = this.queue.then(async () => {
      const next = structuredClone(this.state());
      this.normalizeState(next);
      if (![1, 2].includes(next.version)) throw Error('积分数据版本不受支持');
      next.version = 2;
      const result = fn(next);
      if (result === undefined) return;
      await this.p.persistRewards(next);
      return result;
    });
    this.queue = job.catch(() => {});
    return job;
  }
  credit(entries) {
    return this.change(state => {
      const seen = new Set(state.ledger.map(row => row.id));
      const taskIds = new Set(state.ledger.filter(row => row.kind === 'task').map(row => row.taskId || row.id));
      let added = 0, changed = false;
      for (const { receipt, name } of entries) {
        if (!receipt) continue;
        const key = receipt.taskId || receipt.id;
        if (seen.has(receipt.id)) {
          const existing = key !== receipt.id && state.ledger.find(row => row.kind === 'task' && row.id === receipt.id);
          if (existing && !existing.taskId && !taskIds.has(key)) { existing.taskId = key; taskIds.add(key); changed = true; }
          continue;
        }
        if (taskIds.has(key)) continue;
        state.ledger.push({ id: receipt.id, taskId: key, kind: 'task', name, at: receipt.at, delta: receipt.points });
        seen.add(receipt.id); taskIds.add(key); added += receipt.points; changed = true;
      }
      return changed ? added : undefined;
    });
  }
  recover(records) { return this.credit(records.map(r => ({ name: r.name, receipt: receiptOf(r.rawFm, r.modified || Date.now()) }))); }
  savePool(input, previous, expectedRevision) {
    return this.change(state => {
      const name = String(input.name ?? '').trim();
      if (!name || name.length > 80) throw Error('请输入 1–80 字的卡池名称');
      const price = points(input.price, true);
      const cards = this.poolCards(input.cards);
      const current = previous ? state.pools.find(pool => pool.id === previous) : null;
      if (previous && !current) throw Error('卡池已不存在');
      if (current && current.revision !== expectedRevision) throw Error('卡池已变化，请重新打开编辑');
      const pityEnabled = !!input.pityEnabled;
      const pityCount = pityEnabled ? Number(input.pityCount) : null;
      if (pityEnabled && (!Number.isInteger(pityCount) || pityCount < 2 || pityCount > 999)) throw Error('保底次数须为 2–999 的整数');
      const pityCardId = pityEnabled ? cards.some(card => card.id === input.pityCardId) && input.pityCardId : null;
      if (pityEnabled && !pityCardId) throw Error('请选择保底卡片');
      const changedRule = current && (current.pityEnabled !== pityEnabled || current.pityCount !== pityCount || current.pityCardId !== pityCardId);
      const pool = { id: current?.id || id(), name, price, cards, pityEnabled, pityCount, pityCardId, archived: current?.archived ?? false, misses: changedRule ? 0 : (current?.misses || 0), revision: (current?.revision || 0) + 1 };
      if (current) Object.assign(current, pool);
      else state.pools.push(pool);
      return pool;
    });
  }
  archivePool(poolId, archived) {
    return this.change(state => { const pool = state.pools.find(item => item.id === poolId); if (!pool) throw Error('卡池已不存在'); pool.archived = archived; pool.revision++; return pool; });
  }
  draw(poolId, expectedRevision, requestId, options = {}) {
    const count = Number(options.count ?? 1);
    if (!Number.isInteger(count) || count < 1 || count > 100) return Promise.reject(Error('批量抽取次数须为 1–100'));
    const random = options.random || Math.random;
    return this.change(state => {
      if (state.ledger.some(row => row.id === requestId || row.batchId === requestId)) return;
      const pool = state.pools.find(item => item.id === poolId);
      if (!pool || pool.archived) throw Error('卡池已下架');
      if (pool.revision !== expectedRevision) throw Error('卡池规则已变化，请关闭窗口重新确认');
      const price = pool.price * count;
      if (this.balance(state) < price) throw Error('积分不足');
      const rows = [];
      for (let index = 0; index < count; index++) {
        const remaining = this.pityRemaining(pool);
        if (index === 0 && options.expectedRemaining !== undefined && remaining !== options.expectedRemaining) throw Error('保底进度已变化，请重新确认');
        const pity = remaining === 1;
        let card;
        if (pity) card = pool.cards.find(item => item.id === pool.pityCardId);
        else {
          const roll = random();
          if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw Error('随机值无效');
          const target = Math.floor(roll * 10000); let cursor = 0;
          card = pool.cards.find(item => { cursor += item.weight; return target < cursor; }) || pool.cards[pool.cards.length - 1];
        }
        if (!card) throw Error('保底卡片不存在');
        const row = { id: count === 1 ? requestId : `${requestId}-${index + 1}`, batchId: count === 1 ? undefined : requestId, kind: 'draw', poolId, poolName: pool.name, cardId: card.id, cardName: card.name, at: Date.now(), delta: -pool.price, pity: !!pity };
        pool.misses = pool.pityEnabled && card.id !== pool.pityCardId ? (pool.misses || 0) + 1 : 0;
        state.ledger.push(row); rows.push(row);
      }
      return count === 1 ? rows[0] : rows;
    });
  }
  deduct(amount, reason, requestId) {
    return this.change(state => {
      if (state.ledger.some(row => row.id === requestId)) return;
      const price = points(amount, true);
      const note = String(reason ?? '').trim();
      if (note.length > 200) throw Error('扣分原因不能超过 200 字');
      if (this.balance(state) < price) throw Error('积分不足，不能扣成负数');
      const row = { id: requestId, kind: 'deduct', name: note || '手动扣分', at: Date.now(), delta: -price };
      state.ledger.push(row);
      return row;
    });
  }
  deleteLedgerRow(rowId) {
    return this.change(state => {
      const row = state.ledger.find(item => item.id === rowId && !item.hidden);
      if (!row) return;
      row.hidden = true;
      return row;
    });
  }
  savePrize(input, previous) {
    return this.change(state => {
      const name = String(input.name ?? '').trim();
      if (!name || name.length > 80) throw Error('请输入 1–80 字的奖品名称');
      const description = String(input.description ?? '').trim();
      if (description.length > 500) throw Error('说明不能超过 500 字');
      const current = previous ? state.prizes.find(p => p.id === previous) : null;
      if (previous && !current) throw Error('奖品已不存在');
      const prize = { id: current?.id || id(), name, description, price: points(input.price, true), archived: current?.archived ?? false };
      if (current) Object.assign(current, prize); else state.prizes.push(prize);
      return prize;
    });
  }
  archive(prizeId, archived) {
    return this.change(state => {
      const prize = state.prizes.find(p => p.id === prizeId);
      if (!prize) throw Error('奖品已不存在');
      prize.archived = archived;
      return prize;
    });
  }
  redeem(prizeId, price, requestId) {
    return this.change(state => {
      if (state.ledger.some(r => r.id === requestId)) return;
      if (state.ledger.some(r => r.kind === 'redeem' && r.prizeId === prizeId)) throw Error('这个奖品已兑换，每件奖品仅可兑换一次');
      const prize = state.prizes.find(p => p.id === prizeId);
      if (!prize || prize.archived) throw Error('奖品已下架');
      if (!validPoints(prize.price) || prize.price !== price) throw Error('价格已变化，请关闭窗口后重新确认');
      if (this.balance(state) < price) throw Error('积分不足');
      const row = { id: requestId, kind: 'redeem', prizeId, name: prize.name, at: Date.now(), delta: -price };
      state.ledger.push(row);
      return row;
    });
  }
}
module.exports = { POINTS, LEGACY_POINTS, rewardOf, RECEIPT, MAX, points, validPoints, TASK_ID, GRANTED, taskId, receiptOf, id, Rewards };
