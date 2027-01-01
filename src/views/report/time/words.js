'use strict';
/* 时间 · 字数统计：4 指标 / 每月净增（含负值）/ 当前总字数 / 每日净增月历 / 每年净增。 */
const { h, fmtNum, shortMD } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');

function startOfWeek(now) { const d = u.startOfDay(now); return u.addDays(d, -((d.getDay() + 6) % 7)); }
function yearStart(now) { return new Date(now.getFullYear(), 0, 1); }

function sumWindow(world, now, from) {
  let total = 0, written = 0;
  for (const [date, value] of Object.entries(world)) {
    const d = u.parseDay(date);
    if (u.startOfDay(d) >= u.startOfDay(from) && u.startOfDay(d) <= u.startOfDay(now)) {
      total += Number(value) || 0;
      if ((Number(value) || 0) > 0) written++;
    }
  }
  return { total, written };
}

function totalVaultWords(ctx) {
  const excludes = (ctx.settings && Array.isArray(ctx.settings.wordExclude) ? ctx.settings.wordExclude : []).filter(Boolean);
  let total = 0;
  for (const r of ctx.records || []) {
    if (excludes.some(prefix => String(r.path || '').startsWith(prefix))) continue;
    total += Number(r.words) || 0;
  }
  return { total, excludes };
}

function render(ctx) {
  track('view:report:time:words');
  const state = ctx.state || (ctx.state = {});
  const now = u.nowDate(ctx);
  const world = (ctx.app && ctx.app.wordDaily) || {};
  const entries = u.wordEntries(ctx);
  const earliest = u.earliestDate(entries.map(e => u.parseDay(e.date)));
  const today = Number(world[u.dayKeyOf(now)] || 0);
  const weekStartDay = startOfWeek(now);
  const monthStartDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStartDay = yearStart(now);
  const week = sumWindow(world, now, weekStartDay);
  const month = sumWindow(world, now, monthStartDay);
  const year = sumWindow(world, now, yearStartDay);
  const weekElapsed = u.diffDays(now, weekStartDay) + 1;
  const monthElapsed = now.getDate();
  const yearElapsed = u.dayOfYear(now);
  const maxDay = Math.max(0, ...entries.map(e => e.value));
  const bestDay = entries.reduce((best, e) => (e.value > (best ? best.value : -Infinity) ? e : best), null);

  const cards = h('div', { class: 'flow-dash-metrics flow-word-metrics' },
    u.metricCard(ctx, {
      label: '今日净增', icon: u.ICONS.pen, className: 'flow-word-metric',
      desc: '插件今天记录下来的字数净变化（新增减删除），不是全库当前字数。',
      value: u.fmtSigned(today), unit: '字',
      foot: [h('span', { text: `最多一天 ${u.fmtSigned(maxDay)} 字` })],
      tail: u.tickBar(maxDay ? Math.max(0, today) / maxDay : 0),
    }),
    u.metricCard(ctx, {
      label: '本周净增', icon: u.ICONS.calendar, className: 'flow-word-metric',
      desc: '从本周一到现在记录的字数净变化；「写字 x / y 天」中的 y 是本段已经过去的天数；绿格是写字天数占已过去天数的比例，黑线是本周已经过去的时间进度。',
      value: u.fmtSigned(week.total), unit: '字',
      foot: [h('span', { text: `写字 ${week.written} / ${weekElapsed} 天` })],
      tail: u.tickRuler(weekElapsed ? week.written / weekElapsed : 0, weekElapsed / 7, { fillLabel: '绿格：写字天数占比', markLabel: '黑线：本周时间进度' }),
    }),
    u.metricCard(ctx, {
      label: '本月净增', icon: u.ICONS.calendarClock, className: 'flow-word-metric',
      desc: '从本月 1 日到现在记录的字数净变化；「写字 x / y 天」中的 y 是本段已经过去的天数；绿格是写字天数占已过去天数的比例，黑线是本月已经过去的时间进度。',
      value: u.fmtSigned(month.total), unit: '字',
      foot: [h('span', { text: `写字 ${month.written} / ${monthElapsed} 天` })],
      tail: u.tickRuler(monthElapsed ? month.written / monthElapsed : 0, monthElapsed / u.daysInMonth(now.getFullYear(), now.getMonth()), { fillLabel: '绿格：写字天数占比', markLabel: '黑线：本月时间进度' }),
    }),
    u.metricCard(ctx, {
      label: '今年净增', icon: u.ICONS.bars, className: 'flow-word-metric',
      desc: '从今年 1 月 1 日到现在记录的字数净变化；只统计插件记录过变化的日期；绿格是写字天数占已过去天数的比例，黑线是今年已经过去的时间进度。',
      value: u.fmtSigned(year.total), unit: '字',
      foot: [h('span', { text: `写字 ${year.written} / ${yearElapsed} 天` })],
      tail: u.tickRuler(yearElapsed ? year.written / yearElapsed : 0, yearElapsed / u.daysInYear(now.getFullYear()), { fillLabel: '绿格：写字天数占比', markLabel: '黑线：今年时间进度' }),
    }));

  /* 每月净增：年份导航 + 负值柱图（TM-WD-04） */
  const yearOffset = Number(state.wordYearOffset) || 0;
  const chartYear = now.getFullYear() + yearOffset;
  const months = [];
  for (let m = 0; m < 12; m++) {
    const startKey = u.dayKeyOf(new Date(chartYear, m, 1));
    const endKey = u.dayKeyOf(new Date(chartYear, m, u.daysInMonth(chartYear, m)));
    let value = 0, hasData = false;
    for (const [date, v] of Object.entries(world)) {
      if (date >= startKey && date <= endKey) { value += Number(v) || 0; hasData = true; }
    }
    months.push({ label: `${m + 1}月`, title: `${chartYear} 年 ${m + 1} 月`, value, hasData });
  }
  const monthsChart = u.signedBarsChart(months, { unit: '字', ariaLabel: `${chartYear} 年每月净增` });
  const nav = (aria, text, handler, disabled) => h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': aria, text, disabled: disabled ? '' : undefined, onClick: handler });
  const monthsCard = u.sectionCard(ctx, {
    title: '每月净增', subtitle: `${chartYear} 年`,
    icon: u.ICONS.bars, desc: '按自然月汇总 wordDaily 记录的字数净增；负值表示当月删除多于新增。',
    className: 'flow-word-months',
    side: h('div', { class: 'flow-word-navigation' },
      nav('上一年', '‹', () => { state.wordYearOffset = yearOffset - 1; if (ctx.rerender) ctx.rerender(); }),
      nav('回到今年', '今年', () => { state.wordYearOffset = 0; if (ctx.rerender) ctx.rerender(); }, false),
      nav('下一年', '›', () => { if (yearOffset < 0) { state.wordYearOffset = Math.min(0, yearOffset + 1); if (ctx.rerender) ctx.rerender(); } }, yearOffset >= 0)),
    body: monthsChart,
  });

  const { total, excludes } = totalVaultWords(ctx);
  const totalCard = u.sectionCard(ctx, {
    title: '当前总字数', subtitle: '统计范围内的全部 Markdown 文档',
    icon: u.ICONS.type, desc: '当前库里所有 Markdown 文档的字数快照（排除设置在下面列出）；不是历史累计。',
    className: 'flow-word-total',
    body: [
      h('div', { class: 'flow-word-total-value' }, h('span', { text: fmtNum(total) }), h('span', { class: 'flow-unit flow-word-unit', text: '字' })),
      h('div', { class: 'flow-word-scope flow-dash-muted' },
        h('div', { text: '当前排除：' + (excludes.length ? excludes.map(x => String(x).replace(/\/$/, '')).join('、') : '无') }),
        h('div', { text: '排除只影响之后的统计，已记录的字数不变' })),
    ],
  });

  /* 每日净增月历（TM-WD-02） */
  const monthOffset = Number(state.wordMonthOffset) || 0;
  const calDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const calYear = calDate.getFullYear(), calMonth = calDate.getMonth();
  const calMonthTotal = Object.entries(world).reduce((sum, [date, v]) => {
    const d = u.parseDay(date);
    return d.getFullYear() === calYear && d.getMonth() === calMonth ? sum + (Number(v) || 0) : sum;
  }, 0);
  const monthKeys = Object.keys(world).filter(date => {
    const d = u.parseDay(date);
    return d.getFullYear() === calYear && d.getMonth() === calMonth && (Number(world[date]) || 0) !== 0;
  });
  const monthMax = Math.max(1, ...monthKeys.map(date => Math.abs(Number(world[date]) || 0)));
  const cal = u.calendarGrid(ctx, calYear, calMonth, date => {
    const key = u.dayKeyOf(date);
    const has = Object.prototype.hasOwnProperty.call(world, key);
    return { has, value: has ? Number(world[key]) || 0 : undefined };
  });
  const calDays = h('div', { class: 'flow-word-days' },
    cal.cells.map(cell => {
      if (cell.placeholder) return h('div', { class: 'flow-word-day-placeholder' });
      const value = cell.value;
      const hasValue = cell.has && value !== undefined;
      const level = hasValue && value !== 0 ? Math.min(4, Math.max(1, Math.ceil((Math.abs(value) / monthMax) * 4))) : 0;
      const cls = ['flow-word-day', level ? `word-heat-${level}` : '', cell.isToday ? 'is-today' : '', hasValue ? '' : (cell.future ? '' : 'is-unrecorded')].filter(Boolean).join(' ');
      const amount = hasValue
        ? h('div', { class: 'flow-word-amount' + (value === 0 ? ' is-zero' : value < 0 ? ' is-negative' : ''), text: u.fmtSigned(value) })
        : null;
      const label = hasValue ? `${calMonth + 1} 月 ${cell.day} 日 · 净增 ${u.fmtSigned(value)} 字` : `${u.dayKeyOf(cell.date)} · 未记录`;
      return h('div', { class: cls, role: 'img', 'aria-label': label, title: label },
        h('div', { class: 'flow-word-date' }, h('span', { text: String(cell.day) }), cell.isToday ? h('span', { text: '今天' }) : null),
        amount);
    }));
  const calendarCard = u.sectionCard(ctx, {
    title: '每日净增',
    subtitle: `${calYear} 年 ${calMonth + 1} 月 · 共 ${u.fmtSigned(calMonthTotal)} 字`,
    icon: u.ICONS.calendarClock,
    desc: '当前月份每一天记录的字数净增；颜色越深代表变化越大，负数用「−」标出。',
    className: 'flow-word-calendar',
    side: h('div', { class: 'flow-word-navigation' },
      nav('上个月', '‹', () => { state.wordMonthOffset = monthOffset - 1; if (ctx.rerender) ctx.rerender(); }),
      nav('回到本月', '本月', () => { state.wordMonthOffset = 0; if (ctx.rerender) ctx.rerender(); }),
      nav('下个月', '›', () => { if (monthOffset < 0) { state.wordMonthOffset = Math.min(0, monthOffset + 1); if (ctx.rerender) ctx.rerender(); } }, monthOffset >= 0)),
    body: h('div', {}, u.weekdaysHeader(), calDays),
  });

  /* 每年净增（TM-WD-03） */
  const yearsSet = new Set(entries.map(e => u.parseDay(e.date).getFullYear()));
  yearsSet.add(now.getFullYear());
  const yearList = [...yearsSet].sort((a, b) => a - b);
  const years = [];
  for (let y = yearList[0]; y <= yearList[yearList.length - 1]; y++) {
    let value = 0, hasData = false;
    for (const [date, v] of Object.entries(world)) {
      if (String(date).startsWith(y + '-')) { value += Number(v) || 0; hasData = true; }
    }
    years.push({ label: String(y), title: `${y} 年`, value, hasData });
  }
  const yearSum = years.reduce((a, b) => a + b.value, 0);
  const recordDays = entries.filter(e => e.value !== 0).length;
  const bestYear = years.filter(y => y.hasData).reduce((best, y) => (!best || y.value > best.value ? y : best), null);
  const yearsCard = u.sectionCard(ctx, {
    title: '每年净增', subtitle: '自开始记录以来',
    icon: u.ICONS.bars, desc: '按年份汇总字数净增；合计、记录天数与最多的一年都来自 wordDaily 真实记录。',
    className: 'flow-word-years',
    body: [
      u.signedBarsChart(years, { unit: '字', ariaLabel: '每年字数净增' }),
      h('div', { class: 'flow-dash-summary has-divider' },
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '合计' }),
          h('div', { class: 'flow-dash-summary-value' }, h('span', { text: u.fmtSigned(yearSum) }), h('span', { class: 'flow-unit', text: '字' }))),
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '记录天数' }),
          h('div', { class: 'flow-dash-summary-value' }, h('span', { text: fmtNum(recordDays) }), h('span', { class: 'flow-unit', text: '天' }))),
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '最多的一年' }),
          h('div', { class: 'flow-dash-summary-value' }, h('span', { text: bestYear ? bestYear.label : '—' }), h('span', { class: 'flow-unit', text: bestYear ? '年' : '' })))),
    ],
  });

  const head = h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle', text: earliest ? `从 ${earliest.getFullYear()} 年 ${earliest.getMonth() + 1} 月 ${earliest.getDate()} 日开始记录` : '还没有字数记录' }));

  const footer = h('footer', { class: 'flow-word-footer' },
    h('div', { text: '字数历史只来自本机插件记录：未记录时期不会补造数据；全库字数是当前快照。' }),
    earliest ? h('div', { class: 'flow-word-footer-times' }, h('span', { text: `自 ${u.dayKeyOf(earliest)} 开始记录` })) : null);

  return h('div', { class: 'flow-word-dashboard flow-dash-page' },
    head, cards,
    h('div', { class: 'flow-dash-row' }, monthsCard, totalCard),
    h('div', { class: 'flow-dash-row' }, calendarCard, yearsCard),
    footer);
}

module.exports = { render };
