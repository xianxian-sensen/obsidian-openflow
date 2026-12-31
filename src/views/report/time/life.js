'use strict';
/* 时间 · 人生余额：今天/本周/本月/今年 + 人生时间线 + 年度跑道 + 6 张生活度量卡。 */
const { h, fmtNum, shortMD } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');

const LIFE_DEFAULT_YEARS = 90;

function safeDate(value) {
  if (!value) return null;
  const d = new Date(String(value) + (String(value).length === 10 ? 'T12:00:00' : ''));
  return Number.isNaN(d.getTime()) ? null : d;
}
function addYears(date, years) { const d = new Date(date); d.setFullYear(d.getFullYear() + years); return d; }

function render(ctx) {
  track('view:report:time:life');
  const now = u.nowDate(ctx);
  const settings = ctx.settings || {};
  const birthday = safeDate(settings.birthday);
  const lifeExpectancy = Number(settings.lifeExpectancy) || LIFE_DEFAULT_YEARS;
  const retirementAge = Math.min(lifeExpectancy, Number(settings.retirementAge) || 65);
  const ageDays = birthday ? Math.max(0, (now - birthday) / u.DAY) : null;
  const ageYears = ageDays === null ? null : ageDays / 365.25;
  const ageMonths = ageYears === null ? null : Math.floor(ageYears * 12);
  const ageText = birthday
    ? `现在 ${Math.floor(ageMonths / 12)} 岁 ${ageMonths % 12} 个月 · 预计 ${lifeExpectancy} 岁`
    : `还没有填写生日 · 预计 ${lifeExpectancy} 岁（可在设置里填写）`;

  const dayStart = u.startOfDay(now);
  const weekStart = u.addDays(dayStart, -((dayStart.getDay() + 6) % 7));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthDays = u.daysInMonth(now.getFullYear(), now.getMonth());
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const yearDays = u.daysInYear(now.getFullYear());
  const dayRatio = Math.max(0, Math.min(1, (now - dayStart) / u.DAY));
  const weekRatio = Math.max(0, Math.min(1, (now - weekStart) / (7 * u.DAY)));
  const monthRatio = Math.max(0, Math.min(1, (now - monthStart) / (monthDays * u.DAY)));
  const yearRatio = Math.max(0, Math.min(1, (now - yearStart) / (yearDays * u.DAY)));
  const rings = [
    { label: '今天还剩', icon: u.ICONS.sun, value: Math.max(0, Math.floor((u.DAY - (now - dayStart)) / 3600000)), unit: ' 小时', ratio: dayRatio },
    { label: '本周还剩', icon: u.ICONS.calendar, value: Math.max(0, 7 - Math.ceil(weekRatio * 7)), unit: ' 天', ratio: weekRatio },
    { label: '本月还剩', icon: u.ICONS.calendar, value: Math.max(0, monthDays - now.getDate()), unit: ' 天', ratio: monthRatio },
    { label: '今年还剩', icon: u.ICONS.bars, value: Math.max(0, yearDays - u.dayOfYear(now)), unit: ' 天', ratio: yearRatio },
  ];
  const ringCards = h('div', { class: 'flow-dash-metrics flow-life-rings' },
    rings.map(item => u.metricCard(ctx, {
      label: item.label, icon: item.icon,
      desc: '按日历计算：' + item.label.replace('还剩', '') + '已经过去 ' + Math.round(item.ratio * 100) + '%。',
      value: item.value, unit: item.unit,
      foot: [h('span', { text: '已经过去' }), h('span', { text: `${Math.round(item.ratio * 100)}%` })],
      tail: u.tickBar(item.ratio),
    })));

  const agePct = ageYears === null ? 0 : Math.min(1, ageYears / lifeExpectancy);
  const retirePct = Math.min(1, retirementAge / lifeExpectancy);
  const ticks = [];
  for (let age = 0; age <= lifeExpectancy; age += 10) ticks.push(h('span', { text: String(age) }));
  const timeline = u.sectionCard(ctx, {
    title: '人生时间线',
    subtitle: `0 – ${lifeExpectancy} 岁 · 退休 ${retirementAge} 岁`,
    icon: u.ICONS.clock,
    desc: '按生日与预设寿命计算的日历时间线；「你在这里」只表示年龄位置，不代表人生质量。',
    className: 'flow-life-timeline',
    body: h('div', {},
      h('div', { class: 'flow-life-timeline-axis', style: { '--life-now': `${(agePct * 100).toFixed(2)}%`, '--life-retirement': `${(retirePct * 100).toFixed(2)}%` } },
        h('div', { class: 'flow-life-timeline-fill', style: { width: `${(agePct * 100).toFixed(2)}%` } }),
        ageYears !== null ? h('span', { class: 'flow-life-now-label', text: '你在这里' }) : null,
        ageYears !== null ? h('span', { class: 'flow-life-now-marker', 'aria-hidden': 'true' }) : null,
        h('span', { class: 'flow-life-retirement-marker' }, h('span', { text: `退休 ${retirementAge} 岁` }))),
      h('div', { class: 'flow-life-timeline-ticks' }, ticks),
      h('div', { class: 'flow-dash-summary has-divider' },
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '已走过' }),
          h('div', { class: 'flow-dash-summary-value' },
            h('span', { text: ageYears === null ? '—' : String(Math.round(agePct * 100)) }),
            h('span', { class: 'flow-unit is-tight', text: ageYears === null ? '' : '%' }))),
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '已过' }),
          h('div', { class: 'flow-dash-summary-value' },
            h('span', { text: ageDays === null ? '—' : fmtNum(Math.floor(ageDays)) }),
            h('span', { class: 'flow-unit', text: ageDays === null ? '' : '天' }))),
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '还剩' }),
          h('div', { class: 'flow-dash-summary-value' },
            h('span', { text: ageDays === null ? '—' : fmtNum(Math.floor(Math.max(0, lifeExpectancy * 365.25 - ageDays))) }),
            h('span', { class: 'flow-unit', text: ageDays === null ? '' : '天' }))))),
  });

  const months = Array.from({ length: 12 }, (_, m) => {
    const dim = u.daysInMonth(now.getFullYear(), m);
    const done = m < now.getMonth();
    const current = m === now.getMonth();
    const pct = current ? Math.round((now.getDate() / dim) * 100) : done ? 100 : 0;
    return { m, dim, done, current, pct };
  });
  const runwayPct = Math.max(0, Math.min(100, (u.dayOfYear(now) / yearDays) * 100));
  const runway = u.sectionCard(ctx, {
    title: '年度跑道',
    subtitle: `${now.getFullYear()} 年 · 第 ${u.dayOfYear(now)} / ${yearDays} 天`,
    icon: u.ICONS.calendarClock,
    desc: '按月份天数划分的全年跑道；当前月显示本月已过进度。',
    className: 'flow-life-year-runway',
    body: h('div', { class: 'flow-time-runway-track flow-time-year-months', style: { '--runway-marker': `${runwayPct.toFixed(2)}%` } },
      months.map(({ m, dim, done, current, pct }) => h('div', {
        class: 'flow-time-runway-segment ' + (done ? 'past' : current ? 'current' : 'future'),
        style: { flex: `${dim} 1 0%` },
      },
        current ? h('div', { class: 'flow-time-runway-month-progress', 'aria-hidden': 'true', style: { width: `${pct}%` } }) : null,
        h('span', { class: 'flow-time-runway-label', text: `${m + 1}月` }))),
      h('span', { class: 'flow-time-runway-marker', 'aria-hidden': 'true' })),
  });

  /* 6 张生活度量卡（TM-LB-01）：生日缺失时显示占位，不伪造 0。 */
  const lifeEnd = birthday ? addYears(birthday, lifeExpectancy) : null;
  const retireDate = birthday ? addYears(birthday, retirementAge) : null;
  let weekends = 0, workdays = 0;
  if (lifeEnd) {
    for (let d = u.addDays(u.startOfDay(now), 1); d <= lifeEnd; d = u.addDays(d, 1)) {
      const wd = d.getDay();
      if (wd === 6) weekends++;
      if (retireDate && d <= retireDate && wd >= 1 && wd <= 5) workdays++;
    }
  }
  let nextSpring = new Date(now.getFullYear(), 2, 1);
  if (nextSpring <= now) nextSpring = new Date(now.getFullYear() + 1, 2, 1);
  let springs = 0;
  if (lifeEnd) {
    for (let d = new Date(nextSpring); d <= lifeEnd; d = addYears(d, 1)) springs++;
  }
  const halley = new Date(2061, 6, 28);
  const halleyYears = Math.max(0, (halley - now) / (365.25 * u.DAY));
  const vaultDays = u.diffDays(now, u.vaultStart(ctx)) + 1;
  const vaultPct = ageDays ? (vaultDays / ageDays) * 100 : null;
  const sleepYears = ageYears === null ? null : ageYears / 3;
  const metric = (label, icon, desc, value, unit, foot) => u.metricCard(ctx, {
    label, icon, desc, value, unit,
    foot: [h('span', { text: foot })],
    className: 'flow-life-metric',
  });
  const lifeMetrics = h('div', { class: 'flow-dash-metrics is-6 flow-life-balance' },
    metric('剩余周末', u.ICONS.coffee, '从现在到预计寿命为止还剩多少个周六。', lifeEnd ? fmtNum(weekends) : '—', ' 个', '到预计寿命为止的周六'),
    metric('距退休', u.ICONS.briefcase, '从现在到退休年龄还剩多少个工作日（周一至周五）。', lifeEnd ? fmtNum(workdays) : '—', ' 个工作日',
      birthday ? `约 ${((retireDate - now) / (365.25 * u.DAY)).toFixed(1)} 年` : '填写生日后计算'),
    metric('剩余春天', u.ICONS.flower, '从现在到预计寿命为止还会经历多少个春天（按每年 3 月 1 日计）。', lifeEnd ? fmtNum(springs) : '—', ' 个',
      `下一个春天还有 ${u.diffDays(nextSpring, now)} 天`),
    metric('下一次哈雷彗星', u.ICONS.comet, '哈雷彗星下一次回归 2061 年 7 月 28 日，按当前日期换算剩余年数。', halleyYears.toFixed(1), ' 年', '回归时间 2061 年 7 月 28 日'),
    metric('Vault 陪伴', u.ICONS.book, '从库中最早一条记录开始，到今天陪伴你的天数。', fmtNum(vaultDays), ' 天',
      vaultPct === null ? `自 ${dateText(u.vaultStart(ctx))} 开始记录` : `相当于已过人生的 ${vaultPct.toFixed(1)}%`),
    metric('已睡掉的人生', u.ICONS.moon, '按已过人生约三分之一用于睡眠估算。', sleepYears === null ? '—' : sleepYears.toFixed(1), ' 年',
      sleepYears === null ? '填写生日后计算' : '占已过人生的 33%'));

  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-dash-head' }, h('div', { class: 'flow-dash-card-subtitle', text: ageText })),
    ringCards, timeline, runway, lifeMetrics);
}

function dateText(d) { return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`; }

module.exports = { render };
