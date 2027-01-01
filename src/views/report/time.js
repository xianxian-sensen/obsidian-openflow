'use strict';
/*
 * src/views/report/time.js — 「时间」报表页：7 个子视图。
 * 范围状态走报表级 ctx.state.reportRange（shared.js），打卡/番茄顶部挂范围条。
 * 各子视图拆分在 ./time/*.js，帮助图标统一走 ctx.actions.help（GL-01）。
 */
const { h } = require('../../ui/dom');
const { track } = require('../../usage-log');
const helpers = require('./time/helpers');
const checkin = require('./time/checkin');
const riverView = require('./time/river');
const countdown = require('./time/countdown');
const life = require('./time/life');
const curve = require('./time/curve');
const words = require('./time/words');
const activity = require('./time/activity');

const VIEWS = {
  '打卡统计': checkin,
  '专注记录分布': riverView,
  '倒数纪念': countdown,
  '人生余额': life,
  '人生曲线': curve,
  '字数统计': words,
  '活跃时段': activity,
};

const RANGE_VIEWS = new Set(['打卡统计', '专注记录分布']);

function render(root, ctx) {
  track('view:report:time');
  const state = ctx.state || (ctx.state = {});
  if (state.timeView === '河流') state.timeView = '专注记录分布';
  const view = VIEWS[state.timeView] ? state.timeView : '人生余额';
  state.timeView = view;
  root.textContent = '';
  const wrap = h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', minWidth: '0', gap: '22px' } });
  wrap.appendChild(helpers.timeSwitch(ctx, view, RANGE_VIEWS.has(view)));
  wrap.appendChild(VIEWS[view].render(ctx));
  root.appendChild(wrap);
}

module.exports = { render, SUBVIEWS: helpers.SUBVIEWS };
