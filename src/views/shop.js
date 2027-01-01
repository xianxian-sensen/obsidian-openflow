'use strict';
const { resolveDark, themeModal } = require('../theme');
const { ItemView, Modal, Platform } = require('obsidian');
const { h, strokeIcon, surface, emptyState, fmtNum } = require('../ui/dom');
const { themeVars } = require('../ui/color');
const { fitInsets, rerenderView } = require('./views');
const { id } = require('../rewards');
const { track } = require('../usage-log');
const SHOP = 'openflow-shop';
const icons = {
  gift: ['M3 8h18v4H3zM5 12v9h14v-9M12 8v13', 'M12 8C5 8 6 2 9 3c2 0 3 5 3 5Zm0 0c7 0 6-6 3-5-2 0-3 5-3 5Z'],
  ledger: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6M9 12h6'],
};
function context(p) {
  return { settings: p.settings, mobile: !!(Platform.isMobile || p.app.isMobile), tablet: !!Platform.isTablet, dark: resolveDark(p) };
}
function icon(name) { return strokeIcon(icons[name].map(d => ({ d })), { aria: true }); }
function section(title) {
  return h('section', { class: 'flow-card is-section flow-core-report-section flow-shop-section' },
    h('div', { class: 'flow-shop-heading' }, h('h3', { class: 'flow-title-3 flow-core-report-section-title', text: title })));
}
function button(root, text, onClick, primary = false) {
  const b = root.createEl('button', { text, cls: primary ? 'flow-core-button-primary mod-cta' : 'flow-core-button-neutral' });
  b.type = 'button';
  b.onclick = onClick;
  return b;
}
class ShopModal extends Modal {
  constructor(view, prize, redeem = false) { super(view.app || view.p.app); this.shop = view; this.prize = prize; this.redeem = redeem; }
  onOpen() {
    themeModal(this, this.shop.p);
    const { contentEl: root, prize } = this;
    const { settings, dark } = context(this.shop.p);
    const { vars } = themeVars(settings.themeId || 'mint', { dark, customColor: settings.accent, document });
    root.addClass('flow-shop-modal', 'obsidian-sim', 'sim-dialog', 'openflow-field-modal');
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
    root.createEl('h3', { text: this.redeem ? '确认兑换' : prize ? '编辑奖品' : '新增奖品' });
    let name, description, price;
    if (this.redeem) root.createEl('p', { text: `使用 ${prize.price} 积分兑换「${prize.name}」？` });
    else {
      const input = (label, tag, value, maxLength) => {
        const row = root.createEl('label', { cls: 'flow-shop-field openflow-field-row', text: label });
        const field = row.createEl(tag, { cls: 'openflow-field-input', attr: { 'aria-label': label } });
        field.value = value; field.maxLength = maxLength;
        return field;
      };
      name = input('奖品名称', 'input', prize?.name || '', 80);
      description = input('说明（可选）', 'textarea', prize?.description || '', 500);
      price = input('兑换价格（积分）', 'input', prize?.price ?? '', 6); price.inputMode = 'numeric';
    }
    const error = root.createDiv({ cls: 'flow-shop-error', attr: { role: 'alert' } });
    const actions = root.createDiv({ cls: 'flow-shop-actions' });
    const cancel = button(actions, '取消', () => this.close());
    const request = this.redeem ? id() : null;
    const submit = button(actions, this.redeem ? '确认兑换' : '保存', async () => {
      if (submit.disabled) return;
      submit.disabled = cancel.disabled = true;
      error.textContent = '';
      try {
        const p = this.shop.p;
        if (this.redeem) {
          const row = await p.rewards.redeem(prize.id, prize.price, request);
          if (row) p.notify('已兑换：' + row.name);
        } else await p.rewards.savePrize({ name: name.value, description: description.value, price: price.value }, prize?.id);
        await rerenderView(this.shop);
        this.close();
      } catch (e) { error.textContent = e.message || String(e); }
      finally { submit.disabled = cancel.disabled = false; }
    }, true);
  }
  onClose() { this.contentEl.empty(); }
}
function poolModalRoot(modal) {
  themeModal(modal, modal.shop.p);
  const root = modal.contentEl;
  const { settings, dark } = context(modal.shop.p);
  const { vars } = themeVars(settings.themeId || 'mint', { dark, customColor: settings.accent, document });
  root.addClass('flow-shop-modal', 'obsidian-sim', 'sim-dialog', 'openflow-field-modal');
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
  return root;
}
class PoolModal extends Modal {
  constructor(view, pool) {
    super(view.p.app); this.shop = view; this.pool = pool;
    this.cards = pool?.cards.map(card => ({ ...card, probability: String(card.weight / 100) })) || [this.blankCard()];
  }
  blankCard() { return { id: id(), name: '', description: '', probability: '' }; }
  onOpen() {
    const root = poolModalRoot(this);
    root.createEl('h3', { text: this.pool ? '编辑卡池' : '新建卡池' });
    const field = (parent, label, value, inputMode, tag = 'input') => {
      const row = parent.createEl('label', { cls: 'flow-shop-field openflow-field-row', text: label });
      const input = row.createEl(tag, { cls: 'openflow-field-input', attr: { 'aria-label': label } });
      input.value = value ?? '';
      if (inputMode) input.inputMode = inputMode;
      return input;
    };
    const name = field(root, '卡池名称', this.pool?.name);
    const price = field(root, '单抽价格（积分）', this.pool?.price, 'numeric');
    const cards = root.createDiv({ cls: 'flow-pool-cards' });
    const total = root.createEl('p', { cls: 'flow-shop-muted', attr: { 'aria-live': 'polite' } });
    button(root, '添加卡片', () => { this.cards.push(this.blankCard()); renderCards(); });
    const pity = root.createDiv({ cls: 'flow-pool-pity' });
    const toggle = pity.createEl('label', { text: '启用保底' });
    const pityEnabled = toggle.createEl('input', { attr: { type: 'checkbox', 'aria-label': '启用保底' } });
    pityEnabled.checked = !!this.pool?.pityEnabled;
    const rule = pity.createDiv();
    const pityCount = field(rule, '第几抽保底', this.pool?.pityCount, 'numeric');
    const pityCard = field(rule, '保底卡片', '', null, 'select');
    const warning = pity.createEl('p', { cls: 'flow-shop-muted', attr: { 'aria-live': 'polite' } });
    let target = this.pool?.pityCardId || '';
    const updateRule = () => {
      rule.hidden = !pityEnabled.checked;
      const changed = this.pool && (this.pool.pityEnabled !== pityEnabled.checked ||
        (pityEnabled.checked && (this.pool.pityCount !== Number(pityCount.value) || this.pool.pityCardId !== target)));
      warning.textContent = changed ? '保存后将重置此卡池的保底进度。' : '';
    };
    const updateTargets = () => {
      pityCard.empty();
      pityCard.createEl('option', { value: '', text: '选择一张卡' });
      this.cards.forEach((card, index) => pityCard.createEl('option', { value: card.id, text: card.name.trim() || `卡片 ${index + 1}` }));
      if (!this.cards.some(card => card.id === target)) target = '';
      pityCard.value = target;
      updateRule();
    };
    const updateTotal = () => {
      const sum = this.cards.reduce((n, card) => n + (Number(card.probability) || 0), 0);
      total.textContent = `概率合计：${sum.toFixed(2)}%${Math.abs(sum - 100) < 0.001 ? ' ✓' : '（需要 100%）'}`;
    };
    const renderCards = () => {
      cards.empty();
      this.cards.forEach((card, index) => {
        const row = cards.createDiv({ cls: 'flow-pool-card-row' });
        const heading = row.createDiv({ cls: 'flow-shop-heading' });
        heading.createEl('strong', { text: `卡片 ${index + 1}` });
        button(heading, '移除', () => { this.cards.splice(index, 1); renderCards(); }).disabled = this.cards.length === 1;
        const title = field(row, '卡片名称', card.name);
        const description = field(row, '说明（可选）', card.description);
        const probability = field(row, '概率（%）', card.probability, 'decimal');
        title.oninput = () => { card.name = title.value; updateTargets(); };
        description.oninput = () => { card.description = description.value; };
        probability.oninput = () => { card.probability = probability.value; updateTotal(); };
      });
      updateTargets(); updateTotal();
    };
    pityEnabled.onchange = pityCount.oninput = updateRule;
    pityCard.onchange = () => { target = pityCard.value; updateRule(); };
    renderCards();
    const error = root.createDiv({ cls: 'flow-shop-error', attr: { role: 'alert' } });
    const actions = root.createDiv({ cls: 'flow-shop-actions' });
    const cancel = button(actions, '取消', () => this.close());
    const save = button(actions, '保存', async () => {
      if (save.disabled) return;
      save.disabled = cancel.disabled = true; error.textContent = '';
      try {
        await this.shop.p.rewards.savePool({ name: name.value, price: price.value, cards: this.cards, pityEnabled: pityEnabled.checked,
          pityCount: pityCount.value, pityCardId: target }, this.pool?.id, this.pool?.revision);
        await rerenderView(this.shop); this.close();
      } catch (e) { error.textContent = e.message || String(e); }
      finally { save.disabled = cancel.disabled = false; }
    }, true);
  }
  onClose() { this.contentEl.empty(); }
}
class DrawModal extends Modal {
  constructor(view, pool) { super(view.p.app); this.shop = view; this.pool = pool; this.count = 1; }
  onOpen() {
    const root = poolModalRoot(this); const rewards = this.shop.p.rewards; const balance = rewards.balance(); const remain = rewards.pityRemaining(this.pool); const target = this.pool.cards.find(item => item.id === this.pool.pityCardId)?.name; const requestId = id();
    root.createEl('h3', { text: '抽取确认' });
    const amount = root.createEl('div', { cls: 'flow-draw-count' });
    const label = root.createEl('p', { cls: 'flow-shop-muted' });
    const update = () => { this.count = custom.value ? Number(custom.value) : Number(select.value); label.textContent = `消耗 ${fmtNum(this.pool.price * this.count)} 积分 · 当前余额 ${fmtNum(balance)} 积分`; confirm.disabled = !Number.isInteger(this.count) || this.count < 1 || this.count > 100 || balance < this.pool.price * this.count; };
    const select = amount.createEl('select', { cls: 'openflow-field-input', attr: { 'aria-label': '抽取次数' } });
    [[1, '抽 1 次'], [10, '抽 10 次'], [50, '抽 50 次']].forEach(([value, text]) => select.createEl('option', { value, text }));
    const custom = root.createEl('input', { cls: 'openflow-field-input', attr: { type: 'number', min: '1', max: '100', placeholder: '或输入 1–100 次', 'aria-label': '自定义抽取次数' } });
    custom.oninput = update; select.onchange = () => { custom.value = ''; update(); };
    root.append(label); if (remain) root.createEl('p', { cls: 'flow-shop-muted', text: remain === 1 ? `本次保底必出「${target}」` : `距保底还差 ${remain} 抽，目标「${target}」` });
    const error = root.createDiv({ cls: 'flow-shop-error', attr: { role: 'alert' } }); const actions = root.createDiv({ cls: 'flow-shop-actions' }); const cancel = button(actions, '取消', () => this.close());
    const confirm = button(actions, '确认抽取', async () => {
      if (confirm.disabled) return;
      confirm.disabled = cancel.disabled = select.disabled = custom.disabled = true;
      error.textContent = '';
      try {
        const result = await rewards.draw(this.pool.id, this.pool.revision, requestId, { count: this.count, expectedRemaining: remain });
        if (result) {
          const rows = Array.isArray(result) ? result : [result];
          const counts = new Map();
          for (const row of rows) counts.set(row.cardName, (counts.get(row.cardName) || 0) + 1);
          const items = [...counts].slice(0, 4).map(([name, n]) => `${name}${n > 1 ? ` ×${n}` : ''}`);
          this.shop.p.notify(`抽取 ${rows.length} 次：${items.join('、')}${counts.size > 4 ? '…（详情见积分流水）' : ''}`);
        }
        await rerenderView(this.shop); this.close();
      } catch (e) { error.textContent = e.message || String(e); }
      finally { select.disabled = custom.disabled = cancel.disabled = false; update(); }
    }, true);
    update();
  }
  onClose() { this.contentEl.empty(); }
}
class DeductModal extends Modal {
  constructor(shop) { super(shop.p.app); this.shop = shop; }
  onOpen() {
    const root = poolModalRoot(this);
    root.createEl('h3', { text: '扣除积分' });
    const field = (label, attrs) => root.createEl('label', { cls: 'flow-shop-field', text: label })
      .createEl('input', { cls: 'openflow-field-input', attr: { 'aria-label': label, ...attrs } });
    const amount = field('扣除积分数量', { inputmode: 'numeric' });
    const reason = field('原因（可选）', { maxlength: '200' });
    const error = root.createDiv({ cls: 'flow-shop-error', attr: { role: 'alert' } });
    const actions = root.createDiv({ cls: 'flow-shop-actions' });
    const cancel = button(actions, '取消', () => this.close());
    const request = id();
    const submit = button(actions, '确认扣除', async () => {
      if (submit.disabled) return;
      submit.disabled = cancel.disabled = true;
      try {
        const row = await this.shop.p.rewards.deduct(amount.value, reason.value, request);
        if (row) this.shop.p.notify('已扣除积分');
        this.close(); await rerenderView(this.shop);
      } catch (e) { error.textContent = e.message; }
      finally { submit.disabled = cancel.disabled = false; }
    }, true);
  }
  onClose() { this.contentEl.empty(); }
}
class ShopView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.p = plugin; }
  getViewType() { return SHOP; }
  getDisplayText() { return '商店'; }
  getIcon() { return 'gift'; }
  async onOpen() { this.render(); }
  render() {
    const host = this.contentEl || this.containerEl.children[1] || this.containerEl;
    const ctx = context(this.p);
    const tab = this.tab || 'prizes';
    const state = this.p.rewards.state();
    const theme = JSON.stringify([ctx.mobile, ctx.tablet, ctx.dark, ctx.settings.themeId, ctx.settings.accent]);
    if (this.renderedState === this.p.data.rewards && this.renderedTab === tab && this.renderedTheme === theme && host.querySelector('.flow-shop')) {
      fitInsets(host);
      return;
    }
    this.renderedState = this.p.data.rewards;
    this.renderedTab = tab;
    this.renderedTheme = theme;
    track('view:shop');
    host.empty();
    host.className = 'view-content openflow-host';
    const leaf = surface(host, ctx, SHOP);
    fitInsets(host);
    const root = h('div', { class: 'view-content flow-core-report-root is-report-header-v2 is-action-page flow-shop' });
    const tabs = h('div', { class: 'flow-core-report-tabs', role: 'tablist', 'aria-label': '商店' },
      [['prizes', '奖品', 'gift'], ['pools', '卡池', 'gift'], ['ledger', '积分流水', 'ledger']].map(([key, label, glyph]) => {
        const control = h('button', { class: ['flow-core-report-tab', tab === key && 'is-active'], role: 'tab', type: 'button',
          'aria-selected': String(tab === key), 'aria-controls': 'flow-shop-' + key,
          onClick: () => { if (tab !== key) { this.tab = key; this.render(); this.contentEl.querySelector('[aria-selected="true"]')?.focus(); } } },
        h('span', { class: 'flow-core-report-tab-icon' }, icon(glyph)), h('span', { class: 'flow-core-report-tab-label', text: label }));
        return control;
      }));
    const body = h('div', { class: 'flow-core-report-body flow-shop-body', role: 'tabpanel', id: 'flow-shop-' + tab,
      'aria-label': { prizes: '奖品', pools: '卡池', ledger: '积分流水' }[tab] });
    root.append(h('div', { class: 'flow-core-report-header' }, tabs), body);
    leaf.append(root);
    const balance = this.p.rewards.balance(state);
    const wallet = section('可用积分');
    wallet.classList.add('flow-shop-wallet');
    wallet.append(h('div', { class: 'flow-shop-balance' },
      h('strong', { text: fmtNum(balance) }), h('span', { text: '积分' })),
      h('p', { class: 'flow-shop-muted', text: '完成设有奖励的任务，即可获得积分。' }));
    const minus = button(wallet, '−', () => new DeductModal(this).open());
    minus.classList.add('flow-shop-minus');
    minus.setAttribute('aria-label', '扣除积分');
    minus.title = '扣除积分';
    body.append(wallet);
    if (tab === 'ledger') { this.renderLedger(body, state); return; }
    if (tab === 'pools') { this.renderPools(body, state); return; }
    const prizes = section('奖品');
    button(prizes.firstElementChild, '新增奖品', () => new ShopModal(this).open(), true);
    const redeemed = new Set(state.ledger.filter(row => row.kind === 'redeem').map(row => row.prizeId));
    const active = state.prizes.filter(p => !p.archived && !redeemed.has(p.id));
    const archived = state.prizes.filter(p => p.archived && !redeemed.has(p.id));
    const claimed = state.prizes.filter(p => redeemed.has(p.id));
    const grid = h('div', { class: 'flow-shop-grid' });
    if (!active.length) grid.append(emptyState('还没有上架奖品'));
    for (const prize of active) this.renderPrize(grid, prize, balance, redeemed.has(prize.id));
    prizes.append(grid);
    if (archived.length) {
      const details = h('details', { class: 'flow-shop-archived' }, h('summary', { text: `已下架（${archived.length}）` }));
      details.open = !!this.archivedOpen;
      details.ontoggle = () => { this.archivedOpen = details.open; };
      const oldGrid = h('div', { class: 'flow-shop-grid' });
      for (const prize of archived) this.renderPrize(oldGrid, prize, balance, redeemed.has(prize.id));
      details.append(oldGrid);
      prizes.append(details);
    }
    if (claimed.length) {
      const details = h('details', { class: 'flow-shop-archived flow-shop-redeemed' }, h('summary', { text: `已兑换归档（${claimed.length}）` }));
      details.open = !!this.redeemedOpen;
      details.ontoggle = () => { this.redeemedOpen = details.open; };
      const claimedGrid = h('div', { class: 'flow-shop-grid' });
      for (const prize of claimed) this.renderPrize(claimedGrid, prize, balance, true);
      details.append(claimedGrid);
      prizes.append(details);
    }
    body.append(prizes);
  }
  async exportLedger(state) {
    const cell = value => String(value ?? '').replace(/\r\n?|\n/g, ' ').replace(/[&<>\\|`*_~!\[\]]/g, char => `&#${char.charCodeAt(0)};`);
    const types = { task: '任务奖励', redeem: '兑换', draw: '抽卡', deduct: '扣分' };
    const rows = state.ledger.filter(row => !row.hidden).reverse();
    const lines = ['# 积分流水', '', '| 时间 | 类型 | 名称 | 积分变动 | 卡池 | 结果 | 保底 |', '| --- | --- | --- | ---: | --- | --- | --- |'];
    for (const row of rows) {
      const values = [new Date(row.at).toLocaleString(), types[row.kind] || row.kind, row.name, row.delta > 0 ? `+${row.delta}` : row.delta, row.poolName, row.cardName, row.pity ? '是' : ''];
      lines.push(`| ${values.map(cell).join(' | ')} |`);
    }
    if (!rows.length) lines.push('', '暂无积分记录。');
    const file = await this.p.core.unique('OpenFlow 导出/积分流水.md', lines.join('\n') + '\n');
    this.p.notify('已导出：' + file.path);
  }
  renderPools(body, state) {
    const sectionEl = section('卡池');
    button(sectionEl.firstElementChild, '新建卡池', () => new PoolModal(this).open(), true);
    const grid = h('div', { class: 'flow-shop-grid' });
    const pools = state.pools || [];
    const active = pools.filter(pool => !pool.archived);
    const archived = pools.filter(pool => pool.archived);
    if (!active.length) grid.append(emptyState('还没有上架卡池'));
    const balance = this.p.rewards.balance(state);
    const renderPool = (parent, pool) => {
      const card = h('article', { class: 'flow-shop-prize' });
      card.append(h('div', { class: 'flow-shop-heading' }, h('h4', { text: pool.name }), h('span', { class: 'flow-shop-price', text: fmtNum(pool.price) + ' 积分/抽' })));
      card.append(h('ul', { class: 'flow-pool-odds', 'aria-label': '普通抽取概率' }, pool.cards.map(item => h('li', {},
        h('div', {}, h('span', { text: item.name }), item.description ? h('small', { text: item.description }) : null),
        h('span', { text: `${item.weight / 100}%` })))));
      const remain = this.p.rewards.pityRemaining(pool);
      if (remain) card.append(h('p', { class: 'flow-shop-muted', text: `保底：${pool.pityCount} 抽必出「${pool.cards.find(item => item.id === pool.pityCardId)?.name}」 · 还差 ${remain} 抽` }));
      const actions = h('div', { class: 'flow-shop-actions' });
      if (!pool.archived) button(actions, balance < pool.price ? '积分不足' : '抽取', () => new DrawModal(this, pool).open(), true).disabled = balance < pool.price;
      button(actions, '编辑', () => new PoolModal(this, pool).open());
      const archive = button(actions, pool.archived ? '重新上架' : '下架', async () => {
        if (archive.disabled) return;
        archive.disabled = true;
        try { await this.p.rewards.archivePool(pool.id, !pool.archived); await rerenderView(this); }
        catch (e) { this.p.notify(e.message); }
        finally { archive.disabled = false; }
      });
      card.append(actions); parent.append(card);
    };
    active.forEach(pool => renderPool(grid, pool));
    sectionEl.append(grid);
    if (archived.length) {
      const details = h('details', { class: 'flow-shop-archived' }, h('summary', { text: `已下架卡池（${archived.length}）` }));
      details.open = !!this.archivedPoolsOpen;
      details.ontoggle = () => { this.archivedPoolsOpen = details.open; };
      const oldGrid = h('div', { class: 'flow-shop-grid' });
      archived.forEach(pool => renderPool(oldGrid, pool));
      details.append(oldGrid); sectionEl.append(details);
    }
    body.append(sectionEl);
  }
  renderLedger(body) {
    const state = this.p.rewards.state();
    const sectionEl = section('积分流水');
    body.append(sectionEl);

    const history = h('ul', { class: 'flow-shop-ledger' });
    sectionEl.append(history);
    const rows = state.ledger.filter(row => !row.hidden).reverse();
    const tools = sectionEl.createDiv({ cls: 'flow-shop-actions' });
    button(tools, '导出 Markdown', () => this.p.guard(() => this.exportLedger(state)), false);
    if (!rows.length) { sectionEl.append(emptyState('暂无积分记录')); return; }
    const append = () => {
      for (const row of rows.splice(0, 30)) {
        const remove = h('button', { class: 'flow-core-button-neutral', type: 'button', text: '删除' });
        remove.onclick = async () => {
          if (!window.confirm('从列表删除这条流水？积分余额、兑换记录和保底不会变动。')) return;
          await this.p.guard(async () => { await this.p.rewards.deleteLedgerRow(row.id); await rerenderView(this); });
        };
        history.append(h('li', {}, h('div', { class: 'flow-shop-ledger-label' },
          h('strong', { text: row.kind === 'draw' ? `抽卡 · ${row.poolName}：${row.cardName}${row.pity ? '（保底）' : ''}` : ({ task: '完成 · ', redeem: '兑换 · ', deduct: '扣分 · ' }[row.kind] || '') + row.name }),
          h('time', { text: new Date(row.at).toLocaleString() })),
          h('span', { class: row.delta > 0 ? 'flow-shop-credit' : '', text: (row.delta > 0 ? '+' : '−') + fmtNum(Math.abs(row.delta)) }), remove));
      }
    };
    append();
    if (rows.length) {
      const more = button(sectionEl, '查看更多流水', () => { append(); if (!rows.length) more.remove(); });
    }
  }
  renderPrize(grid, prize, balance, redeemed) {
    const card = grid.createEl('article', { cls: 'flow-shop-prize' });
    const title = card.createDiv({ cls: 'flow-shop-heading' });
    title.createEl('h4', { text: prize.name });
    title.createEl('span', { cls: 'flow-shop-price', text: fmtNum(prize.price) + ' 积分' });
    if (prize.description) card.createEl('p', { text: prize.description });
    const actions = card.createDiv({ cls: 'flow-shop-actions' });
    if (redeemed) {
      const status = button(actions, '已兑换', null);
      status.disabled = true;
      return;
    } else if (!prize.archived) {
      const redeem = button(actions, balance < prize.price ? '积分不足' : '兑换', () => new ShopModal(this, prize, true).open(), true);
      redeem.disabled = balance < prize.price;
    }
    button(actions, '编辑', () => new ShopModal(this, prize).open());
    const toggle = button(actions, prize.archived ? '重新上架' : '下架', async () => {
      if (toggle.disabled) return;
      toggle.disabled = true;
      try { await this.p.rewards.archive(prize.id, !prize.archived); await rerenderView(this); }
      catch (e) { this.p.notify(e.message); }
      finally { toggle.disabled = false; }
    });
  }
}
module.exports = { SHOP, ShopView };
