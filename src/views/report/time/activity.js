'use strict';
/* 时间 · 活跃时段：4 指标 / 每月分钟 / 最活跃时段 / 类型占比 / 连续活跃 / 最近 7 天 / 月历 / 两张热力图。 */
const { h, fmtNum, shortMD } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');
const { heatBreakpoints, heatLevel } = require('../charts');

const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

function sumRange(dayMap, from, to) {
  const startKey = u.dayKeyOf(from), endKey = u.dayKeyOf(to);
  let total = 0;
  for (const [key, value] of dayMap) {
    const k = String(key);
    if (k >= startKey && k <= endKey) total += value;
  }
  return total;
}
function activeDays(dayMap, from, to) {
  const startKey = u.dayKeyOf(from), endKey = u.dayKeyOf(to);
  let n = 0;
  for (const [key, value] of dayMap) {
    const k = String(key);
    if (value > 0 && k >= startKey && k <= endKey) n++;
  }
  return n;
}
function deltaPct(current, previous) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}
function navBtn(aria, text, onClick, disabled) {
  return h('button', { class: 'flow-word-nav', type: 'button', 'aria-label': aria, text, disabled: disabled ? '' : undefined, onClick });
}
function axisRow(cols, axisClass) {
  const step = 6;
  const labels = [];
  for (let hour = 0; hour < 24; hour += step) labels.push({ hour, span: cols === 24 ? 6 : 2 });
  return h('div', { class: 'flow-activity-time-axis ' + axisClass },
    labels.map(({ hour, span }) => h('span', { style: { 'grid-column': `${(hour / 24) * cols + 1} / span ${span}` }, text: `${String(hour).padStart(2, '0')}:00` })));
}
function summaryRow(items) {
  return h('div', { class: 'flow-dash-summary has-divider' },
    items.map(([label, value, unit]) => h('div', { class: 'flow-dash-summary-cell' },
      h('div', { class: 'flow-dash-muted', text: label }),
      h('div', { class: 'flow-dash-summary-value' },
        h('span', { text: String(value) }),
        unit ? h('span', { class: 'flow-unit', text: unit }) : null))));
}
function matrixCell(aria, value, breakpoints, cls) {
  const level = heatLevel(value, breakpoints);
  return h('div', {
    class: `flow-heat-cell ${cls} is-heat-${level}`, role: 'img', 'aria-label': aria, title: aria,
  });
}

function render(ctx) {
  track('view:report:time:activity');
  const state = ctx.state || (ctx.state = {});
  const now = u.nowDate(ctx);
  const dayMap = u.activityDayMap(ctx);
  const todayKey = u.dayKeyOf(now);
  const today = dayMap.get(todayKey) || 0;
  const yesterday = dayMap.get(u.dayKeyOf(u.addDays(now, -1))) || 0;
  const todayDiff = today - yesterday;
  const todayDelta = u.deltaBlock(
    todayDiff > 0 ? '比昨天多' : todayDiff < 0 ? '比昨天少' : '比昨天',
    todayDiff === 0 ? '持平' : fmtNum(Math.abs(todayDiff)),
    todayDiff === 0 ? '' : '分钟'
  );
  const last7Start = u.addDays(now, -6);
  const prev7Start = u.addDays(now, -13);
  const week = sumRange(dayMap, last7Start, now);
  const prevWeek = sumRange(dayMap, prev7Start, u.addDays(now, -7));
  const weekActive = activeDays(dayMap, last7Start, now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthSameEnd = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
  const month = sumRange(dayMap, monthStart, now);
  const prevMonth = sumRange(dayMap, prevMonthStart, prevMonthSameEnd);
  const monthActive = activeDays(dayMap, monthStart, now);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const year = sumRange(dayMap, yearStart, now);
  const yearActive = activeDays(dayMap, yearStart, now);
  const maxDay = Math.max(0, ...dayMap.values());
  const maxDayKey = [...dayMap.entries()].find(([, v]) => v === maxDay);

  const cards = h('div', { class: 'flow-dash-metrics' },
    u.metricCard(ctx, {
      label: '今天', icon: u.ICONS.sun,
      desc: '今天有编辑的分钟数：一分钟里有过编辑就算 1 分钟，每小时最多 60 分钟。',
      value: today, unit: ' 分钟',
      delta: todayDelta,
      foot: [h('span', { text: `最多的一天 ${fmtNum(maxDay)} 分钟` })],
      tail: u.tickBar(maxDay ? today / maxDay : 0),
    }),
    u.metricCard(ctx, {
      label: '最近 7 天', icon: u.ICONS.calendar,
      desc: '最近 7 天（含今天）的活跃分钟合计，并与前一个 7 天比较。',
      value: week, unit: ' 分钟',
      delta: u.deltaBlock('比前 7 天', u.fmtSigned(deltaPct(week, prevWeek)), '%'),
      foot: [h('span', { text: `活跃 ${weekActive} / 7 天` })],
      tail: u.tickBar(weekActive / 7),
    }),
    u.metricCard(ctx, {
      label: '本月', icon: u.ICONS.calendarClock,
      desc: '本月 1 日到今天的活跃分钟合计，并与上月同期比较。',
      value: month, unit: ' 分钟',
      delta: u.deltaBlock('比上月同期', u.fmtSigned(deltaPct(month, prevMonth)), '%'),
      foot: [h('span', { text: `活跃 ${monthActive} / ${now.getDate()} 天` })],
      tail: u.tickBar(now.getDate() ? monthActive / now.getDate() : 0),
    }),
    u.metricCard(ctx, {
      label: '今年', icon: u.ICONS.bars,
      desc: '今年 1 月 1 日到今天的活跃分钟合计，并换算成小时。',
      value: year, unit: ' 分钟',
      delta: u.deltaBlock('约', fmtNum(Math.round(year / 60)), '小时'),
      foot: [h('span', { text: `活跃 ${yearActive} / ${u.dayOfYear(now)} 天` })],
      tail: u.tickBar(u.dayOfYear(now) ? yearActive / u.dayOfYear(now) : 0),
    }));

  /* 每月活跃分钟：年份导航 + 自适应轴（TM-AC-05/06） */
  const yearOffset = Number(state.activityYearOffset) || 0;
  const chartYear = now.getFullYear() + yearOffset;
  const months = [];
  for (let m = 0; m < 12; m++) {
    const start = new Date(chartYear, m, 1);
    const end = new Date(chartYear, m, u.daysInMonth(chartYear, m));
    const total = m === now.getMonth() && chartYear === now.getFullYear()
      ? sumRange(dayMap, start, now)
      : sumRange(dayMap, start, end);
    const hasData = [...dayMap.keys()].some(key => {
      const d = u.parseDay(key);
      return d.getFullYear() === chartYear && d.getMonth() === m && dayMap.get(key) > 0;
    });
    months.push({ label: `${m + 1}月`, title: `${chartYear} 年 ${m + 1} 月`, value: total, hasData });
  }
  const monthsTotal = months.reduce((a, b) => a + b.value, 0);
  const monthsCard = u.sectionCard(ctx, {
    title: '每月活跃分钟', subtitle: `${chartYear} 年 · 共 ${fmtNum(monthsTotal)} 分钟`,
    icon: u.ICONS.bars, desc: '按自然月汇总活跃分钟；柱图按当月最大值自适应轴高，不会溢出卡片。',
    className: 'flow-activity-time-months',
    side: h('div', { class: 'flow-word-navigation' },
      navBtn('上一年', '‹', () => { state.activityYearOffset = yearOffset - 1; if (ctx.rerender) ctx.rerender(); }),
      navBtn('回到今年', '今年', () => { state.activityYearOffset = 0; if (ctx.rerender) ctx.rerender(); }),
      navBtn('下一年', '›', () => { if (yearOffset < 0) { state.activityYearOffset = Math.min(0, yearOffset + 1); if (ctx.rerender) ctx.rerender(); } }, yearOffset >= 0)),
    body: u.signedBarsChart(months, { unit: '分钟', ariaLabel: `${chartYear} 年每月活跃分钟` }),
  });

  /* 最活跃时段：24h 表盘 + 三行读数 */
  const allHours = u.activityHourBuckets(ctx, null);
  const totalAll = allHours.reduce((a, b) => a + b, 0);
  let bestStart = 0, bestSum = -1;
  for (let hour = 0; hour < 24; hour++) {
    const sum = allHours[hour] + allHours[(hour + 1) % 24] + allHours[(hour + 2) % 24];
    if (sum > bestSum) { bestSum = sum; bestStart = hour; }
  }
  const top3 = allHours.map((value, hour) => ({ hour, value })).sort((a, b) => b.value - a.value).slice(0, 3);
  const top3Sum = top3.reduce((a, b) => a + b.value, 0);
  const dialCard = u.sectionCard(ctx, {
    title: '最活跃时段', subtitle: '全部记录里最活跃的三个小时',
    icon: u.ICONS.clock, desc: '把全部记录按小时汇总后，取合计最高的连续三个小时。',
    body: h('div', { class: 'flow-hour-dial-panel' },
      h('div', { class: 'flow-hour-dial-body' },
        h('div', { class: 'flow-hour-dial-figure' }, u.hourDial(allHours, '分钟')),
        h('div', { class: 'flow-hour-dial-stats' },
          h('div', { class: 'flow-hour-dial-stat' },
            h('div', { class: 'flow-hour-dial-key' }, h('i', { class: 'is-peak' }), h('span', { text: '最活跃' })),
            h('div', { class: 'flow-hour-dial-value' },
              h('span', { text: `${String(bestStart).padStart(2, '0')}:00` }),
              h('span', { class: 'flow-unit', text: '–' }),
              h('span', { text: `${String((bestStart + 3) % 24).padStart(2, '0')}:00` }))),
          h('div', { class: 'flow-hour-dial-stat' },
            h('div', { class: 'flow-hour-dial-key' }, h('i', { class: 'is-high' }), h('span', { text: '占全部' })),
            h('div', { class: 'flow-hour-dial-value' }, h('span', { text: String(totalAll ? Math.round((top3Sum / totalAll) * 100) : 0) }), h('span', { class: 'flow-unit', text: '%' }))),
          h('div', { class: 'flow-hour-dial-stat' },
            h('div', { class: 'flow-hour-dial-key' }, h('i'), h('span', { text: '这段合计' })),
            h('div', { class: 'flow-hour-dial-value' }, h('span', { text: fmtNum(top3Sum) }), h('span', { class: 'flow-hour-dial-unit', text: '分钟' })))))),
  });

  /* 类型占比：优先真实来源类型，缺失时按文档数量近似（见帮助口径） */
  const shareMode = state.activityShare || 'month';
  const shareWindow = shareMode === 'week'
    ? { start: last7Start, end: now }
    : { start: monthStart, end: now };
  const shares = u.activityTypeShares(ctx, shareWindow);
  const shareTotal = shares.totalMinutes;
  const shareCard = u.sectionCard(ctx, {
    title: '类型占比',
    subtitle: `${shareMode === 'week' ? '本周' : '本月'} · 共 ${fmtNum(shareTotal)} 分钟`,
    icon: u.ICONS.clock,
    desc: '按文档来源拆分活跃分钟。当前没有来源类型记录时，暂按各类型文档数量占比近似，接入记录后会显示真实值。',
    side: h('div', { class: 'flow-report-range-switch', role: 'group', 'aria-label': '类型占比范围' },
      [['本周', 'week'], ['本月', 'month']].map(([label, value]) => h('button', {
        class: ['flow-report-range-button', shareMode === value ? 'is-active' : ''], type: 'button',
        'aria-pressed': shareMode === value ? 'true' : 'false', text: label,
        onClick: () => { state.activityShare = value; if (ctx.rerender) ctx.rerender(); },
      }))),
    body: u.rankRows(shares.rows.length ? shares.rows.map(row => ({
      name: row.name, value: row.value,
      valueHtml: [h('span', { class: 'flow-dash-rank-strong', text: `${row.pct}%` }), h('span', { class: 'flow-dash-muted', text: `${fmtNum(row.value)} 分钟` })],
    })) : [{ name: '暂无活跃记录', value: 0, valueHtml: [h('span', { class: 'flow-dash-muted', text: '—' })] }]),
  });

  /* 连续活跃天数 */
  const activeKeys = [...dayMap.entries()].filter(([, v]) => v > 0).map(([key]) => key).sort();
  let current = 0, cursor = new Date(u.startOfDay(now));
  if (!(dayMap.get(u.dayKeyOf(cursor)) > 0)) cursor = u.addDays(cursor, -1);
  while (dayMap.get(u.dayKeyOf(cursor)) > 0) { current++; cursor = u.addDays(cursor, -1); }
  let longest = 0, run = 0, prev = null;
  for (const key of activeKeys) {
    const d = u.parseDay(key);
    run = prev && u.diffDays(d, prev) === 1 ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }
  const streakEnd = dayMap.get(todayKey) > 0 ? u.startOfDay(now) : u.addDays(u.startOfDay(now), -1);
  const streakStart = u.addDays(streakEnd, -(current - 1));
  const streakCard = u.sectionCard(ctx, {
    title: '连续活跃天数', subtitle: '到今天已连续活跃',
    icon: u.ICONS.flame, desc: '按天统计：当天有任意编辑分钟即算活跃；最长连续取自全部记录。',
    className: 'flow-activity-time-streak',
    body: h('div', { class: 'flow-activity-time-gauge' },
      u.gauge(longest ? current / longest : 0, current, '天', '当前连续'),
      h('div', { class: 'flow-dash-summary' },
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '起始日' }),
          h('div', { class: 'flow-dash-summary-value' },
            current ? h('span', { text: `${streakStart.getMonth() + 1}` }) : h('span', { text: '—' }),
            current ? h('span', { class: 'flow-unit', text: '月' }) : null,
            current ? h('span', { text: `${streakStart.getDate()}` }) : null,
            current ? h('span', { class: 'flow-unit', text: '日' }) : null)),
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '最长连续' }),
          h('div', { class: 'flow-dash-summary-value' }, h('span', { text: String(longest) }), h('span', { class: 'flow-unit', text: '天' }))),
        h('div', { class: 'flow-dash-summary-cell' },
          h('div', { class: 'flow-dash-muted', text: '还差' }),
          h('div', { class: 'flow-dash-summary-value' }, h('span', { text: String(Math.max(0, longest - current)) }), h('span', { class: 'flow-unit', text: '天' }))))),
  });

  /* 最近 7 天：柱顶数值 + 日均/最多/最少 */
  const recentDays = [];
  for (let i = 6; i >= 0; i--) {
    const d = u.addDays(u.startOfDay(now), -i);
    recentDays.push({ date: d, key: u.dayKeyOf(d), value: dayMap.get(u.dayKeyOf(d)) || 0 });
  }
  const recentMax = Math.max(1, ...recentDays.map(d => d.value));
  const recentBest = recentDays.reduce((best, d) => (d.value > best.value ? d : best), recentDays[0]);
  const recentWorst = recentDays.reduce((worst, d) => (d.value < worst.value ? d : worst), recentDays[0]);
  const recentCells = recentDays.map(d => {
    const cls = ['flow-activity-time-recent-day', d.value === recentBest.value ? 'is-best' : '', d.key === todayKey ? 'is-today' : ''].filter(Boolean).join(' ');
    const title = `${u.dateCN(d.date)} · ${fmtNum(d.value)} 分钟`;
    return h('div', { class: cls, title },
      h('div', { class: 'flow-activity-time-recent-plot' },
        h('span', { class: 'flow-activity-time-recent-amount', text: fmtNum(d.value) }),
        h('div', {
          class: 'flow-activity-time-recent-bar flow-bar-col ' + (d.value === 0 ? 'is-zero' : d.value === recentBest.value ? 'is-strong' : 'is-muted'),
          style: { height: `${d.value ? Math.max(4, (d.value / recentMax) * 100) : 0}%` },
        })),
      h('div', { class: 'flow-activity-time-recent-date', text: d.key === todayKey ? '今天' : '周' + WEEK_LABELS[(d.date.getDay() + 6) % 7] }));
  });
  const recentCard = u.sectionCard(ctx, {
    title: '最近 7 天', subtitle: '每天活跃分钟',
    icon: u.ICONS.calendar, desc: '最近 7 天每天的活跃分钟；柱顶数字与底部汇总都来自真实记录。',
    className: 'flow-activity-time-recent',
    body: [
      h('div', { class: 'flow-activity-time-recent-chart' }, ...recentCells),
      summaryRow([
        ['日均', fmtNum(Math.round(week / 7)), '分钟'],
        ['最多', `周${WEEK_LABELS[(recentBest.date.getDay() + 6) % 7]} · ${fmtNum(recentBest.value)}`, '分钟'],
        ['最少', `周${WEEK_LABELS[(recentWorst.date.getDay() + 6) % 7]} · ${fmtNum(recentWorst.value)}`, '分钟'],
      ]),
    ],
  });

  /* 每日活跃时长月历 */
  const monthOffset = Number(state.activityMonthOffset) || 0;
  const calDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const calYear = calDate.getFullYear(), calMonth = calDate.getMonth();
  const cal = u.calendarGrid(ctx, calYear, calMonth, (date, day) => {
    const key = u.dayKeyOf(date);
    return { value: dayMap.get(key) || 0, has: dayMap.has(key) };
  });
  const calValues = cal.cells.filter(c => !c.placeholder).map(c => c.value || 0);
  const calMax = Math.max(1, ...calValues);
  const calTotal = calValues.reduce((a, b) => a + b, 0);
  const calBest = cal.cells.filter(c => !c.placeholder).reduce((best, c) => (!best || (c.value || 0) > (best.value || 0) ? c : best), null);
  const calDays = h('div', { class: 'flow-word-days' },
    cal.cells.map(cell => {
      if (cell.placeholder) return h('div', { class: 'flow-word-day-placeholder' });
      const value = cell.value || 0;
      const level = cell.future ? 0 : value > 0 ? Math.min(4, Math.max(1, Math.ceil((value / calMax) * 4))) : 0;
      const cls = ['flow-word-day', !cell.future && value > 0 ? `word-heat-${level}` : '', cell.isToday ? 'is-today' : ''].filter(Boolean).join(' ');
      const label = `${calMonth + 1} 月 ${cell.day} 日 · ${cell.future ? '未到' : '活跃 ' + fmtNum(value) + ' 分钟'}`;
      const content = [h('div', { class: 'flow-word-date' }, h('span', { text: String(cell.day) }), cell.isToday ? h('span', { text: '今天' }) : null)];
      if (cell.future) return h('div', { class: cls, role: 'img', 'aria-label': label, title: label }, ...content);
      return h('button', { class: cls, type: 'button', 'aria-label': label, title: label }, ...content);
    }));
  const calendarCard = u.sectionCard(ctx, {
    title: '每日活跃时长月历', subtitle: '',
    icon: u.ICONS.calendar, desc: '每天活跃分钟的月历热力：颜色越深分钟越多；圆点标记今天。',
    className: 'flow-activity-time-calendar',
    body: h('div', {},
      h('div', { class: 'flow-word-section-head' },
        h('h4', {},
          h('span', { class: 'flow-activity-time-month-part', text: `${calYear} 年 ${calMonth + 1} 月 ·` }),
          h('span', { class: 'flow-activity-time-month-part', text: `共 ${fmtNum(calTotal)} 分钟` })),
        h('div', { class: 'flow-word-navigation' },
          navBtn('上一个月', '‹', () => { state.activityMonthOffset = monthOffset - 1; if (ctx.rerender) ctx.rerender(); }),
          navBtn('回到本月', '本月', () => { state.activityMonthOffset = 0; if (ctx.rerender) ctx.rerender(); }),
          navBtn('下一个月', '›', () => { if (monthOffset < 0) { state.activityMonthOffset = Math.min(0, monthOffset + 1); if (ctx.rerender) ctx.rerender(); } }, monthOffset >= 0))),
      h('div', { class: 'flow-activity-time-cal-readout flow-dash-muted', text: calBest && calBest.value ? `最多 ${calBest.day} 日 周${WEEK_LABELS[(calBest.date.getDay() + 6) % 7]} · ${fmtNum(calBest.value)} 分钟` : '本月还没有活跃记录' }),
      u.weekdaysHeader(), calDays),
  });

  /* 周几 × 小时热力（7×24） */
  const matrix = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const [key, hours] of Object.entries((ctx.app && ctx.app.activity) || {})) {
    const wd = (u.parseDay(key).getDay() + 6) % 7;
    if (!hours || typeof hours !== 'object') continue;
    for (const [hour, value] of Object.entries(hours)) {
      const i = Number(hour);
      if (i >= 0 && i < 24) matrix[wd][i] += Number(value) || 0;
    }
  }
  const matrixVals = matrix.flat();
  const matrixMax = Math.max(0, ...matrixVals);
  const matrixMaxPos = matrixVals.indexOf(matrixMax);
  const matrixMaxWd = Math.floor(matrixMaxPos / 24), matrixMaxHour = matrixMaxPos % 24;
  const matrixBp = heatBreakpoints(new Map(matrixVals.map((v, i) => [i, v])));
  const buildMatrixRows = cols => {
    const rows = [];
    for (let wd = 0; wd < 7; wd++) {
      const cells = [];
      for (let c = 0; c < cols; c++) {
        const startHour = cols === 24 ? c : c * 3;
        const span = cols === 24 ? 1 : 3;
        const value = matrix[wd].slice(startHour, startHour + span).reduce((a, b) => a + b, 0);
        const label = `周${WEEK_LABELS[wd]} ${String(startHour).padStart(2, '0')}:00${cols === 24 ? '' : '–' + String(startHour + 3).padStart(2, '0') + ':00'} · ${fmtNum(value)} 分钟`;
        cells.push(matrixCell(label, value, matrixBp, 'flow-activity-time-cell'));
      }
      rows.push(h('div', { style: { display: 'contents' } }, h('span', { class: 'flow-activity-time-matrix-label', text: WEEK_LABELS[wd] }), ...cells));
    }
    return h('div', { class: 'flow-activity-time-matrix' + (cols === 24 ? '' : ' is-8') }, ...rows, axisRow(cols, cols === 24 ? 'is-24' : 'is-8'));
  };
  const matrixLegend = h('div', { class: 'flow-activity-time-legend', 'aria-hidden': 'true' },
    h('span', { text: '少' }), ...[1, 2, 3, 4].map(n => h('i', { class: `flow-heat-cell is-heat-${n}` })), h('span', { text: '多' }));
  const weekHeat = u.sectionCard(ctx, {
    title: '周几 × 小时', subtitle: matrixMax ? `最常写的一格：周${WEEK_LABELS[matrixMaxWd]} ${String(matrixMaxHour).padStart(2, '0')}:00，累计 ${fmtNum(matrixMax)} 分钟` : '还没有活跃记录',
    icon: u.ICONS.grid, desc: '把全部记录按星期与小时汇总；颜色越深代表该格子累计的活跃分钟越多。',
    side: matrixLegend,
    body: h('div', {}, h('div', { class: 'flow-activity-time-fine' }, buildMatrixRows(24)), h('div', { class: 'flow-activity-time-coarse' }, buildMatrixRows(8))),
  });

  /* 各类型活跃时段（6×24；无来源类型时按类型占比分配全局小时形状） */
  const shareByKey = new Map(shares.rows.map(row => [row.key, row]));
  const typeRows = u.TYPE_LABELS.map(([key, name]) => shareByKey.get(key) || { key, name, value: 0, pct: 0 })
    .sort((a, b) => b.value - a.value);
  const byType = (ctx.app && ctx.app.activityByType) || null;
  const typeMatrix = key => {
    if (byType && byType[key]) {
      const rows = Array.from({ length: 7 }, () => new Array(24).fill(0));
      for (const [date, hours] of Object.entries(byType[key])) {
        const wd = (u.parseDay(date).getDay() + 6) % 7;
        if (!hours || typeof hours !== 'object') continue;
        for (const [hour, value] of Object.entries(hours)) {
          const i = Number(hour);
          if (i >= 0 && i < 24) rows[wd][i] += Number(value) || 0;
        }
      }
      return rows.flat();
    }
    const share = shareTotal ? (shares.rows.find(r => r.key === key)?.value || 0) / shareTotal : 0;
    return allHours.map(v => v * share);
  };
  const typeMax = Math.max(1, ...typeRows.flatMap(row => typeMatrix(row.key)));
  const typeBp = [typeMax * 0.25, typeMax * 0.5, typeMax * 0.75];
  const buildTypeRows = cols => h('div', { class: 'flow-activity-time-types ' + (cols === 24 ? 'is-24' : 'is-8') },
    typeRows.map(row => {
      const values = typeMatrix(row.key);
      const cells = [];
      for (let c = 0; c < cols; c++) {
        const startHour = cols === 24 ? c : c * 3;
        const span = cols === 24 ? 1 : 3;
        const value = values.slice(startHour, startHour + span).reduce((a, b) => a + b, 0);
        const label = `${row.name} ${String(startHour).padStart(2, '0')}:00${cols === 24 ? '' : '–' + String(startHour + 3).padStart(2, '0') + ':00'} · ${fmtNum(value)} 分钟`;
        cells.push(matrixCell(label, value, typeBp, 'flow-activity-time-type-cell'));
      }
      return h('div', { style: { display: 'contents' } }, h('span', { class: 'flow-activity-time-share-name', text: row.name }), h('div', { class: 'flow-activity-time-type-chart' }, ...cells));
    }),
    h('span', { 'aria-hidden': 'true' }), axisRow(cols, cols === 24 ? 'is-24' : 'is-8'));
  const typeHeat = u.sectionCard(ctx, {
    title: '各类型的活跃时段', subtitle: '按类型分布到 24 小时',
    icon: u.ICONS.grid, desc: '按文档类型拆分的活跃小时分布；没有来源类型记录时按类型占比近似。',
    body: h('div', {}, h('div', { class: 'flow-activity-time-fine' }, buildTypeRows(24)), h('div', { class: 'flow-activity-time-coarse' }, buildTypeRows(8))),
  });

  const earliest = u.earliestDate([...dayMap.keys()].map(key => u.parseDay(key)));
  const head = h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle', text: earliest ? `从 ${earliest.getFullYear()} 年 ${earliest.getMonth() + 1} 月 ${earliest.getDate()} 日开始记录` : '还没有活跃记录' }));
  const footer = h('footer', { class: 'flow-word-footer flow-activity-time-footer' },
    h('div', { text: '统计的是有编辑的分钟：一分钟里有过编辑就算 1 分钟，每小时最多 60 分钟。从开始记录的那天起才有数据，无法补算之前的编辑。' }),
    earliest ? h('div', { class: 'flow-word-footer-times' }, h('span', { text: `自 ${u.dayKeyOf(earliest)} 开始记录` })) : null);

  return h('div', { class: 'flow-activity-time flow-dash-page' },
    head, cards,
    h('div', { class: 'flow-dash-row' }, monthsCard, dialCard),
    h('div', { class: 'flow-dash-row' }, shareCard, streakCard),
    recentCard,
    h('div', { class: 'flow-dash-row' }, h('div', { class: 'flow-dash-slot' }, calendarCard), h('div', { class: 'flow-dash-slot' }, weekHeat)),
    typeHeat,
    footer);
}

module.exports = { render };
