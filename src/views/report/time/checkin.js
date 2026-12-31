'use strict';
/* 时间 · 打卡统计：范围条驱动卡片数值与趋势桶粒度（TM-00 / TM-CK-*）。 */
const { h, fmtNum, shortMD } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');

function render(ctx) {
  track('view:report:time:checkin');
  const now = u.nowDate(ctx);
  const allChecks = u.checksIn(ctx, null);
  const win = u.rangeWindow(ctx, allChecks, entry => entry.day);
  const habits = (ctx.app && ctx.app.habits ? ctx.app.habits : []).filter(hb => !hb.archived);
  const habitIds = new Map(habits.map(hb => [hb.id,hb]));
  const checks = allChecks.filter(c => habitIds.has(c.id) && u.inWindow(c.day,win) && u.habitEligible(habitIds.get(c.id),c.day));
  let total=0;
  for(let d=new Date(win.start);d<=win.end;d=u.addDays(d,1))total+=habits.filter(h=>u.habitEligible(h,d)).length;
  const rate = u.pct(checks.length, total);
  const byDay = new Map();
  for (const c of checks) {
    const set = byDay.get(c.date) || new Set();
    set.add(c.id);
    byDay.set(c.date, set);
  }
  const fullDays = [...byDay.entries()].filter(([key,set]) => {const eligible=habits.filter(h=>u.habitEligible(h,u.parseDay(key)));return eligible.length && eligible.every(h=>set.has(h.id));}).length;
  const daysWithCheckin = byDay.size;
  const current = habits.length ? Math.max(...habits.map(hb => u.habitCurrentStreak(ctx, hb.id))) : 0;
  const longest = habits.length ? Math.max(...habits.map(hb => u.habitLongestStreak(u.habitChecks(ctx, hb.id)))) : 0;
  const lagging = habits.map(hb => {
    const last = u.habitLastCheck(ctx, hb.id);
    const gap = last ? u.diffDays(now, last.day) : 999;
    return { hb, last, gap };
  }).sort((a, b) => b.gap - a.gap)[0];

  const cards = h('div', { class: 'flow-dash-metrics' },
    u.metricCard(ctx, {
      label: '打卡完成率', icon: u.ICONS.target,
      desc: '所选范围内所有未归档习惯的已打卡次数 ÷ 应打卡次数。',
      value: rate, unit: '%', foot: [h('span', { text: `${fmtNum(checks.length)} / ${fmtNum(total)} 次` })],
      tail: u.tickBar(rate / 100),
    }),
    u.metricCard(ctx, {
      label: '全勤天数', icon: u.ICONS.calendar,
      desc: '所选范围内，所有未归档习惯都完成打卡的天数。',
      value: fullDays, unit: ' 天',
      foot: [h('span', { text: `有打卡 ${daysWithCheckin} 天` }), h('span', { text: `${u.pct(fullDays, daysWithCheckin)}%` })],
      tail: u.tickBar(u.ratio(fullDays, win.span)),
    }),
    u.metricCard(ctx, {
      label: '当前连续', icon: u.ICONS.flame,
      desc: '截至今天，连续打卡天数最长的习惯坚持了多久。',
      value: current, unit: ' 天', foot: [h('span', { text: `最长 ${longest} 天` })],
      tail: u.tickBar(u.ratio(current, longest || 1)),
    }),
    u.metricCard(ctx, {
      label: '掉队的目标', icon: u.ICONS.hourglass,
      desc: '距上次打卡时间最久的未归档习惯，以及它已经停下的天数。',
      value: lagging ? lagging.hb.name : '—',
      foot: [h('span', { text: lagging && lagging.last ? `距上次打卡已有 ${lagging.gap} 天` : '暂无打卡记录' })],
      tail: (() => {
        const n = Math.min(win.span, 30);
        const days = [];
        const vals = [];
        const checkSet = new Set(checks.filter(c => lagging && c.id === lagging.hb.id).map(c => c.date));
        for (let i = n - 1; i >= 0; i--) {
          const d = u.addDays(win.end, -i);
          days.push(d);
          vals.push(checkSet.has(u.dayKeyOf(d)) ? 1 : 0);
        }
        return u.cellsMini(vals, {
          dates: days, onLabel: '有打卡', offLabel: '未打卡',
          start: shortMD(days[0]), end: shortMD(days[days.length - 1]),
        });
      })(),
    }));

  const plan = u.bucketPlan(win, 10);
  const series = u.bucketSeries(win, plan.size, checks, entry => entry.day, () => 1);
  const perLabel = series.size === 1 ? '每格 1 天' : `每格约 ${series.size} 天`;
  const trend = u.sectionCard(ctx, {
    title: '打卡趋势',
    subtitle: `${perLabel} · ${shortMD(win.start)} – ${shortMD(win.end)}`,
    icon: u.ICONS.bars,
    desc: '按所选范围自动分桶统计打卡次数；范围越短，每格天数越少。',
    className: 'flow-checkin-dash-trend',
    body: u.trendBars(series, { unit: '次', title: '打卡趋势' }),
  });
  const ranks = habits.map(hb => ({ name: hb.name, value: checks.filter(c => c.id === hb.id).length }))
    .sort((a, b) => b.value - a.value);
  const goals = u.sectionCard(ctx, {
    title: '目标分布',
    subtitle: '按打卡次数',
    icon: u.ICONS.list,
    desc: '所选范围内每个习惯的实际打卡次数，按次数从多到少排列。',
    className: 'flow-checkin-dash-habits',
    body: u.rankRows(ranks.length ? ranks : [{ name: '暂无习惯', value: 0, valueHtml: [h('span', { class: 'flow-dash-muted', text: '去设置添加' })] }], { unit: '次' }),
  });

  return h('div', { class: 'flow-time-dash flow-checkin-dash flow-dash-page' },
    cards,
    h('div', { class: 'flow-dash-row flow-checkin-dash-wide' }, trend, goals));
}

module.exports = { render };
