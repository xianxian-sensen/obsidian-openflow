'use strict';
/* 时间 · 倒数纪念：将要 / 已经两栏 + 正序倒序 + 快速添加（TM-CD-*）。 */
const { h } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');

function countdownDays(item, now) {
  const target = new Date(String(item.date) + 'T12:00:00');
  if (Number.isNaN(target.getTime())) return 0;
  const today = u.startOfDay(now);
  if (item.yearly) {
    target.setFullYear(today.getFullYear());
    if (target < today) target.setFullYear(today.getFullYear() + 1);
  }
  return u.diffDays(u.startOfDay(target), today);
}

function render(ctx) {
  track('view:report:time:countdown');
  const state = ctx.state || (ctx.state = {});
  const sort = state.countdownSort || 'asc';
  const now = u.nowDate(ctx);
  const items = (ctx.app && ctx.app.countdowns ? ctx.app.countdowns : [])
    .filter(c => !c.archived)
    .map(c => ({ ...c, days: countdownDays(c, now) }));
  const upcoming = items.filter(c => c.days >= 0).sort((a, b) => (sort === 'asc' ? a.days - b.days : b.days - a.days));
  const elapsed = items.filter(c => c.days < 0).sort((a, b) => (sort === 'asc' ? b.days - a.days : a.days - b.days));

  const toolbar = h('div', { class: 'flow-dash-card-side' },
    h('div', { class: 'flow-report-range-switch flow-countdown-sort-switch', role: 'group', 'aria-label': '倒数排序' },
      [['正序', 'asc'], ['倒序', 'desc']].map(([label, value]) => h('button', {
        class: ['flow-report-range-button', sort === value ? 'is-active' : ''], type: 'button',
        'aria-pressed': sort === value ? 'true' : 'false', text: label,
        onClick: () => { state.countdownSort = value; if (ctx.rerender) ctx.rerender(); },
      }))),
    h('button', {
      class: 'flow-core-text-button flow-countdown-manage-button', type: 'button',
      text: state.countdownManage ? '完成' : '管理',
      'aria-expanded': state.countdownManage ? 'true' : 'false',
      onClick: () => { state.countdownManage = !state.countdownManage; if (ctx.rerender) ctx.rerender(); },
    }));

  const row = (c, isUpcoming) => h('div', {
    class: ['flow-countdown-row', isUpcoming ? 'is-clickable' : ''].filter(Boolean).join(' '),
    role: isUpcoming ? 'button' : undefined, tabindex: isUpcoming ? '0' : undefined, title: c.name,
    onClick: isUpcoming ? () => {
      if (c.path && ctx.actions && ctx.actions.openPath) ctx.actions.openPath(c.path);
      else if (ctx.actions && ctx.actions.notify) ctx.actions.notify(`${c.name} · ${c.date}`);
    } : undefined,
  },
    h('div', { class: 'flow-countdown-copy' },
      h('div', { class: 'flow-countdown-title', text: c.name }),
      h('div', { class: 'flow-countdown-date', text: c.date + (c.yearly ? ' · 每年' : '') })),
    h('div', { class: 'flow-countdown-value' },
      h('span', { text: String(Math.abs(c.days)) }),
      h('span', { class: 'flow-unit flow-countdown-value-unit', text: isUpcoming ? '天后' : '天' })));

  const group = (title, list, isUpcoming) => u.sectionCard(ctx, {
    title,
    subtitle: `${list.length} 个 · 天数从${sort === 'asc' ? '少到多' : '多到少'}`,
    icon: isUpcoming ? u.ICONS.hourglass : u.ICONS.history,
    desc: isUpcoming ? '还没有到来的纪念日，按剩余天数排列。' : '已经过去的纪念日，按已过天数排列。',
    className: 'flow-countdown-group ' + (isUpcoming ? 'is-upcoming' : 'is-elapsed'),
    body: h('div', { class: 'flow-countdown-list' },
      list.length ? list.map(c => row(c, isUpcoming)) : h('div', { class: 'flow-countdown-list-empty', text: isUpcoming ? '没有将要到来的纪念日，可以在下方快速添加。' : '还没有已经过去的纪念日。' })),
  });

  const presets = ['圣诞节', '元旦', '除夕', '春节', '清明节', '劳动节', '国庆节'];
  const SOLAR = { '元旦': [1, 1], '情人节': [2, 14], '劳动节': [5, 1], '儿童节': [6, 1], '国庆节': [10, 1], '圣诞节': [12, 25] };
  const LUNAR = {
    '除夕': ['2027-02-05', '2028-01-25', '2029-02-12'],
    '春节': ['2027-02-06', '2028-01-26', '2029-02-13'],
    '清明节': ['2027-04-05', '2028-04-04', '2029-04-04'],
  };
  const nextPresetDate = name => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const solar = SOLAR[name];
    if (solar) {
      const [m, d] = solar;
      let year = today.getFullYear();
      let when = new Date(year, m - 1, d, 12);
      if (when < today) { year += 1; when = new Date(year, m - 1, d, 12); }
      return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    const list = LUNAR[name] || [];
    const hit = list.find(d => new Date(d + 'T12:00:00') >= today);
    return hit || list[list.length - 1] || `${today.getFullYear()}-12-31`;
  };
  const presetCard = u.sectionCard(ctx, {
    title: '快速添加', subtitle: '', icon: u.ICONS.calendarPlus,
    desc: '选择常用节日，按每年重复的倒数纪念保存（写入本地数据）。',
    className: 'flow-countdown-preset-section',
    body: h('div', { class: 'flow-countdown-preset-buttons' },
      presets.map(name => h('button', {
        class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini', type: 'button', text: name,
        onClick: () => {
          if (ctx.actions && ctx.actions.addCountdown) ctx.actions.addCountdown(name, nextPresetDate(name));
          else if (ctx.actions && ctx.actions.notify) ctx.actions.notify('添加倒数：' + name);
        },
      }))),
  });

  const manageCard = state.countdownManage ? u.sectionCard(ctx, {
    title: '管理倒数纪念',
    subtitle: `${(ctx.app.countdowns || []).length} 个`,
    icon: u.ICONS.calendarPlus,
    desc: '改日期、切换每年重复、删除。改动立即写入插件数据。',
    className: 'flow-countdown-manage-section',
    body: h('div', { class: 'flow-countdown-list' },
      (ctx.app.countdowns || []).length
        ? (ctx.app.countdowns || []).map(c => h('div', { class: 'flow-countdown-row is-manage' },
          h('div', { class: 'flow-countdown-copy' },
            h('div', { class: 'flow-countdown-title', text: c.name }),
            h('div', { class: 'flow-countdown-date' },
              h('input', {
                class: 'flow-input flow-countdown-date-input', type: 'date', value: c.date,
                'aria-label': c.name + ' 日期',
                onChange: e => { if (ctx.actions && ctx.actions.updateCountdown) ctx.actions.updateCountdown(c.id, { date: e.currentTarget.value }); },
              }),
              h('label', { class: 'flow-countdown-yearly' },
                h('input', {
                  type: 'checkbox', checked: c.yearly ? '' : null,
                  onChange: e => { if (ctx.actions && ctx.actions.updateCountdown) ctx.actions.updateCountdown(c.id, { yearly: !!e.currentTarget.checked }); },
                }),
                h('span', { text: '每年' })))),
          h('div', { class: 'flow-countdown-value' },
            h('span', { text: String(Math.abs(c.days || 0)) }),
            h('span', { class: 'flow-unit flow-countdown-value-unit', text: c.days >= 0 ? '天后' : '天' }),
            h('button', {
              class: 'flow-core-text-button flow-core-text-button-danger flow-countdown-delete', type: 'button', text: '删除',
              onClick: () => { if (ctx.actions && ctx.actions.deleteCountdown) ctx.actions.deleteCountdown(c.id); },
            }))))
        : h('div', { class: 'flow-countdown-list-empty', text: '还没有倒数纪念，用下方「快速添加」加一个。' })),
  }) : null;

  return h('div', { class: 'flow-countdown-dash flow-dash-page' },
    h('div', { class: 'flow-dash-head' },
      h('div', { class: 'flow-dash-card-subtitle', text: `将要 ${upcoming.length} 个 · 已经 ${elapsed.length} 个` }),
      toolbar),
    h('div', { class: 'flow-dash-row' },
      group('将要', upcoming, true),
      group('已经', elapsed, false)),
    presetCard,
    manageCard);
}

module.exports = { render };
