'use strict';
/* 报表 · 时间（demo：7 个子视图，默认「人生余额」） */
const { h, svg, fmtNum, shortMD, dayKey } = require('../../ui/dom');
const vm = require('../../ui/vm');
const { barsChart } = require('./charts');

const HELP = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const DAY = 86400000;
const SUBVIEWS = ['打卡统计', '番茄时钟', '倒数纪念', '人生余额', '人生曲线', '字数统计', '活跃时段'];

const tick = (ratio, small) => h('div', { class: 'flow-tick-bar' + (small ? ' is-sm' : ''), 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(ratio) } },
  h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(ratio) } }));

function ringCard(label, headline, footLeft, footRight, ratio) {
  return h('article', { class: 'flow-card is-section is-compact flow-dash-metric flow-life-ring-metric' },
    h('div', { class: 'flow-dash-metric-head' },
      h('span', { class: 'flow-dash-muted', text: label }),
      h('span', { class: 'flow-dash-icon is-help', 'aria-label': label + '说明', html: HELP })),
    h('div', { class: 'flow-dash-metric-line' }, h('div', { class: 'flow-dash-metric-value is-text', text: headline })),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted' },
      h('span', { text: footLeft }), h('span', { text: footRight })),
    tick(ratio, true));
}

function lifeBalance(ctx) {
  const now = ctx.now;
  const birthday = ctx.settings && ctx.settings.birthday ? new Date(ctx.settings.birthday + 'T12:00:00') : null;
  const lifeExpectancy = Number(ctx.settings && ctx.settings.lifeExpectancy) || 90;
  const ageYears = birthday ? (now - birthday) / (365.25 * DAY) : null;
  const ageText = birthday ? `现在 ${Math.floor(ageYears)} 岁 ${Math.floor((ageYears % 1) * 12)} 个月 · 预计 ${lifeExpectancy} 岁` : `还没有填写生日 · 预计 ${lifeExpectancy} 岁（可在设置里填写）`;
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayRatio = (now - startOfDay) / DAY;
  const weekStart = new Date(startOfDay); weekStart.setDate(startOfDay.getDate() - ((startOfDay.getDay() + 6) % 7));
  const weekRatio = (now - weekStart) / (7 * DAY);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthRatio = (now - monthStart) / (monthDays * DAY);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const yearDays = (now.getFullYear() % 4 === 0 && now.getFullYear() % 100 !== 0) || now.getFullYear() % 400 === 0 ? 366 : 365;
  const yearRatio = (now - yearStart) / (yearDays * DAY);
  const cards = [
    ringCard('今天还剩', `${Math.max(0, Math.ceil(24 * (1 - todayRatio)))} 小时`, '已经过去', `${Math.round(todayRatio * 100)}%`, todayRatio),
    ringCard('本周还剩', `${Math.max(0, 7 - Math.ceil(weekRatio * 7))} 天`, '已经过去', `${Math.round(weekRatio * 100)}%`, weekRatio),
    ringCard('本月还剩', `${Math.max(0, monthDays - now.getDate())} 天`, '已经过去', `${Math.round(monthRatio * 100)}%`, monthRatio),
    ringCard('今年还剩', `${Math.max(0, yearDays - Math.floor((now - yearStart) / DAY))} 天`, '已经过去', `${Math.round(yearRatio * 100)}%`, yearRatio),
  ];
  const scale = 100;
  const agePct = ageYears !== null ? Math.min(1, ageYears / lifeExpectancy) : 0;
  const timeline = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-timeline' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '人生时间线' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `0 – ${lifeExpectancy} 岁 · 退休 ${ctx.settings.retirementAge || 65} 岁` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '人生时间线说明', html: HELP })),
    h('div', { style: 'margin-top:10px' },
      h('div', { style: 'position:relative;height:40px;' },
        h('div', { style: 'position:absolute;left:0;right:0;top:22px;height:2px;background:var(--flow-bar-track,var(--flow-fill))' }),
        h('div', { style: `position:absolute;left:0;top:22px;height:2px;width:calc(${Math.round(agePct * 100)}% - 2px);background:var(--flow-accent)` }),
        ageYears !== null ? h('div', { style: 'position:absolute;left:calc(' + Math.round(agePct * 100) + '% - 1px);top:6px;bottom:4px;border-left:2px solid var(--flow-text);font-size:11px;color:var(--flow-text)' },
          h('span', { style: 'position:absolute;left:6px;top:-2px;white-space:nowrap', text: '你在这里' })) : null,
        h('div', { style: 'position:absolute;left:calc(' + Math.round(((ctx.settings.retirementAge || 65) / lifeExpectancy) * 100) + '% - 1px);top:6px;bottom:4px;border-left:2px solid var(--flow-muted)' }),
        h('div', { style: 'position:absolute;left:calc(' + Math.round(((ctx.settings.retirementAge || 65) / lifeExpectancy) * 100) + '% + 4px);top:-4px;font-size:11px;white-space:nowrap;padding:1px 6px;border:1px solid var(--flow-hairline);border-radius:4px', text: `退休 ${ctx.settings.retirementAge || 65} 岁` })),
      h('div', { class: 'flow-life-timeline-ticks', style: 'display:flex;justify-content:space-between;font-size:10px;color:var(--flow-muted);margin-top:6px' },
        Array.from({ length: Math.floor(lifeExpectancy / 10) + 1 }, (_, i) => h('span', { text: String(i * 10) }))),
      h('div', { style: 'display:flex;gap:20px;margin-top:10px;font-size:12px;color:var(--flow-muted)' },
        ageYears !== null ? h('span', { text: `已走过 ${fmtNum(Math.floor((now - birthday) / DAY))} 天` }) : h('span', { text: '未填写生日' }),
        h('span', { text: `已过 ${Math.round(agePct * 100)}%` }),
        h('span', { text: `还剩 ${Math.round((1 - agePct) * 100)}%` }))));
  const yearRunway = (() => {
    const months = Array.from({ length: 12 }, (_, m) => ({ m, start: new Date(now.getFullYear(), m, 1), end: new Date(now.getFullYear(), m + 1, 0) }));
    return h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-year-runway' },
      h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '年度跑道' }),
      h('div', { class: 'flow-dash-card-subtitle', text: `${now.getFullYear()} 年 · 第 ${Math.floor((now - yearStart) / DAY) + 1} / ${yearDays} 天` }),
      h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '年度跑道说明', html: HELP })),
      h('div', { class: 'flow-time-runway-track flow-time-year-months', style: 'display:flex;gap:2px;margin-top:10px' },
        months.map(({ m }) => {
          const done = m < now.getMonth();
          const current = m === now.getMonth();
          return h('div', { class: 'flow-time-runway-segment ' + (done ? 'past' : current ? 'current' : 'future'), title: `${m + 1} 月`, style: `flex:1;height:22px;border-radius:3px;background:${done ? 'var(--flow-accent)' : current ? 'var(--flow-accent-tint,var(--flow-fill))' : 'var(--flow-bar-track,var(--flow-fill))'}` });
        })));
  })();
  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-dash-head' }, h('div', { class: 'flow-dash-card-subtitle', text: ageText })),
    h('div', { class: 'flow-dash-metrics flow-life-rings' }, cards),
    timeline, yearRunway);
}

const statCard = (label, value, unit) => h('div', { class: 'flow-stat-cell flow-card is-fill is-compact' },
  h('div', { class: 'flow-stat-label', text: label }),
  h('div', { class: 'flow-stat-value' }, h('span', { text: String(value) }), unit ? h('span', { class: 'flow-stat-unit flow-unit', text: unit }) : null));

const ICONS = {
  target: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>',
  calendar: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path></svg>',
  flame: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>',
  clock: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 6v6l4 2"></path><circle cx="12" cy="12" r="10"></circle></svg>',
  hourglass: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M5 22h14"></path><path d="M5 2h14"></path><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"></path><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path></svg>',
  pen: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path></svg>',
  bars: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M7 16h8"></path><path d="M7 11h12"></path><path d="M7 6h3"></path></svg>',
};

function metric(label, icon, valueHtml, footHtml, tickHtml) {
  const el = h('article', { class: 'flow-card is-section is-compact flow-dash-metric' },
    h('div', { class: 'flow-dash-metric-head' },
      h('span', { class: 'flow-dash-muted', text: label }),
      h('span', { class: 'flow-dash-icon is-help', 'aria-label': label + '说明', html: icon })),
    h('div', { class: 'flow-dash-metric-line' }, h('div', { class: 'flow-dash-metric-value is-text' }, ...valueHtml)),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted' }, ...footHtml));
  if (tickHtml) el.appendChild(tickHtml);
  return el;
}
const bigValue = (v, unit) => [h('span', { text: String(v) }), unit ? h('span', { class: 'flow-dash-unit', text: unit }) : null];

function checkinStats(ctx) {
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const checks = ctx.app.checks || {};
  const days = 30;
  const dayKeys = Array.from({ length: days }, (_, i) => dayKey(new Date(ctx.now.getTime() - i * 86400000)));
  const total = habits.length * days;
  const done = habits.reduce((a, hb) => a + dayKeys.filter(k => checks[hb.id + '|' + k] && checks[hb.id + '|' + k].checked).length, 0);
  const rate = total ? Math.round((done / total) * 100) : 0;
  const fullDays = dayKeys.filter(k => habits.length && habits.every(hb => checks[hb.id + '|' + k] && checks[hb.id + '|' + k].checked)).length;
  const streakOf = hb => { let n = 0; const d = new Date(ctx.now); if (!(checks[hb.id + '|' + dayKey(d)] && checks[hb.id + '|' + dayKey(d)].checked)) d.setDate(d.getDate() - 1); while (checks[hb.id + '|' + dayKey(d)] && checks[hb.id + '|' + dayKey(d)].checked) { n++; d.setDate(d.getDate() - 1); } return n; };
  const current = habits.length ? Math.max(...habits.map(streakOf)) : 0;
  const longest = Math.max(current, ...habits.map(hb => { let best = 0, n = 0; for (const k of [...dayKeys].reverse()) { if (checks[hb.id + '|' + k] && checks[hb.id + '|' + k].checked) { n++; best = Math.max(best, n); } else n = 0; } return best; }));
  const lagging = [...habits].map(hb => ({ hb, gap: (() => { let n = 0; const d = new Date(ctx.now); while (n < 60 && !(checks[hb.id + '|' + dayKey(d)] && checks[hb.id + '|' + dayKey(d)].checked)) { n++; d.setDate(d.getDate() - 1); } return n; })() })).sort((a, b) => b.gap - a.gap)[0];
  const tick = ratio => h('div', { class: 'flow-tick-bar is-sm', 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(ratio) } }, h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(ratio) } }));
  const daysWithCheckin = dayKeys.filter(k => habits.some(hb => checks[hb.id + '|' + k] && checks[hb.id + '|' + k].checked)).length;
  const cards = h('div', { class: 'flow-dash-metrics' },
    metric('打卡完成率', ICONS.target, bigValue(rate, '%'), [h('span', { text: `${done} / ${total} 次` })], tick(rate / 100)),
    metric('全勤天数', ICONS.calendar, bigValue(fullDays, ' 天'), [h('span', { text: `有打卡 ${daysWithCheckin} 天` }), h('span', { text: `${Math.round((daysWithCheckin / days) * 100)}%` })], tick(fullDays / days)),
    metric('当前连续', ICONS.flame, bigValue(current, ' 天'), [h('span', { text: `最长 ${longest} 天` })], tick(Math.min(1, current / Math.max(1, longest)))),
    metric('掉队的目标', ICONS.hourglass, [h('span', { text: lagging ? lagging.hb.name : '—' })], [h('span', { text: lagging ? `距上次打卡已有 ${lagging.gap} 天` : '暂无' })]));
  const trend = [];
  for (let i = 0; i < 30; i += 3) {
    const start = new Date(ctx.now.getTime() - (29 - i) * 86400000);
    const end = new Date(ctx.now.getTime() - (29 - Math.min(29, i + 2)) * 86400000);
    const cnt = habits.reduce((a, hb) => a + dayKeys.filter(k => (new Date(k) - start) / 86400000 >= -0.5 && (new Date(k) - start) / 86400000 <= 2.5 && checks[hb.id + '|' + k] && checks[hb.id + '|' + k].checked).length, 0);
    trend.push({ start: dayKey(start), end: dayKey(end), value: cnt });
  }
  const chartCard = h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '打卡趋势' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `每格约 3 天 · ${shortMD(new Date(ctx.now.getTime() - 29 * 86400000))} – ${shortMD(ctx.now)}` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '打卡趋势说明', html: ICONS.bars })),
    barsChart(trend, { unit: '次' }));
  return h('div', { class: 'flow-life-dash flow-dash-page' }, cards, chartCard);
}

function focusStats(ctx) {
  const sessions = ctx.app.focusSessions || [];
  const since = ctx.now.getTime() - 30 * 86400000;
  const recent = sessions.filter(s0 => new Date(s0.start) >= new Date(since));
  const completed = recent.filter(s0 => s0.status === 'completed');
  const minutes = Math.round(recent.reduce((a, s0) => a + (s0.seconds || 0), 0) / 60);
  const activeDays = new Set(recent.map(s0 => dayKey(new Date(s0.start)))).size;
  const tick = ratio => h('div', { class: 'flow-tick-bar is-sm', 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(ratio) } }, h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(ratio) } }));
  const rate = recent.length ? Math.round((completed.length / recent.length) * 100) : 0;
  const cards = h('div', { class: 'flow-dash-metrics' },
    metric('完成番茄', ICONS.clock, bigValue(completed.length, ' 个'), [h('span', { text: `日均 ${(completed.length / 30).toFixed(1)} 个` })], tick(Math.min(1, completed.length / 60))),
    metric('专注时长', ICONS.hourglass, bigValue((minutes / 60).toFixed(1), ' 小时'), [h('span', { text: `日均 ${(minutes / 30).toFixed(1)} 分钟` })], tick(Math.min(1, minutes / 1800))),
    metric('活跃天数', ICONS.calendar, bigValue(activeDays, ' 天'), [h('span', { text: `活跃占比 ${Math.round((activeDays / 30) * 100)}%` })], tick(activeDays / 30)),
    metric('完成率', ICONS.target, bigValue(rate, '%'), [h('span', { text: `共开始 ${recent.length} 个` }), h('span', { text: `完成 ${completed.length}　停下 ${recent.length - completed.length}` })], tick(rate / 100)));
  const trend = [];
  for (let i = 0; i < 30; i += 3) {
    const start = new Date(ctx.now.getTime() - (29 - i) * 86400000);
    const cnt = recent.filter(s0 => new Date(s0.start) >= start && new Date(s0.start) < new Date(start.getTime() + 3 * 86400000)).length;
    trend.push({ start: dayKey(start), end: dayKey(new Date(start.getTime() + 2 * 86400000)), value: cnt });
  }
  const chartCard = h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '专注趋势' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `每格约 3 天 · ${shortMD(new Date(ctx.now.getTime() - 29 * 86400000))} – ${shortMD(ctx.now)}` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '专注趋势说明', html: ICONS.bars })),
    barsChart(trend, { unit: '个' }));
  return h('div', { class: 'flow-life-dash flow-dash-page' }, cards, chartCard);
}

function wordsStats(ctx) {
  const wordDaily = ctx.app.wordDaily || {};
  const today = wordDaily[dayKey(ctx.now)] || 0;
  const sumFrom = n => { let total = 0; for (let i = 0; i < n; i++) total += wordDaily[dayKey(new Date(ctx.now.getTime() - i * 86400000))] || 0; return total; };
  const weekWords = sumFrom(7), monthWords = sumFrom(30), yearWords = sumFrom(365);
  const writtenDays = n => { let c = 0; for (let i = 0; i < n; i++) if ((wordDaily[dayKey(new Date(ctx.now.getTime() - i * 86400000))] || 0) > 0) c++; return c; };
  const tick = (ratio, marker) => h('div', { class: 'flow-tick-bar is-sm', 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(ratio) } }, h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(ratio) } }));
  const notes = ctx.records.filter(vm.isNote);
  const first = notes.length ? new Date(Math.min(...notes.map(r => r.created))) : null;
  const cards = h('div', { class: 'flow-dash-metrics' },
    metric('今日净增', ICONS.pen, bigValue(today, ' 字'), [h('span', { text: `累计 ${fmtNum(notes.reduce((a, r) => a + (r.words || 0), 0))} 字` })], tick(Math.min(1, today / 500))),
    metric('本周净增', ICONS.calendar, bigValue(weekWords, ' 字'), [h('span', { text: `写字 ${writtenDays(7)} / 7 天` })], tick(writtenDays(7) / 7)),
    metric('本月净增', ICONS.calendar, bigValue(monthWords, ' 字'), [h('span', { text: `写字 ${writtenDays(30)} / 30 天` })], tick(writtenDays(30) / 30)),
    metric('今年净增', ICONS.bars, bigValue(yearWords, ' 字'), [h('span', { text: `写字 ${writtenDays(365)} / 365 天` })], tick(writtenDays(365) / 365)));
  const months = [];
  for (let m = 11; m >= 0; m--) {
    const d = new Date(ctx.now.getFullYear(), ctx.now.getMonth() - m, 1);
    const start = d.getTime(), end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    let val = 0;
    for (const [k, v] of Object.entries(wordDaily)) { const t = new Date(k + 'T12:00:00').getTime(); if (t >= start && t < end) val += v; }
    months.push({ start: dayKey(new Date(start + 86400000)), end: dayKey(new Date(end - 86400000)), value: val });
  }
  const chartCard = h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '每月净增' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `${ctx.now.getFullYear()} 年` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '每月净增说明', html: ICONS.bars })),
    barsChart(months, { unit: '字' }));
  const head = h('div', { class: 'flow-dash-head' }, h('div', { class: 'flow-dash-card-subtitle', text: first ? `从 ${first.getFullYear()} 年 ${first.getMonth() + 1} 月 ${first.getDate()} 日开始记录` : '还没有字数记录' }));
  return h('div', { class: 'flow-life-dash flow-dash-page' }, head, cards, chartCard);
}

function hoursStats(ctx) {
  const activity = ctx.app.activity || {};
  const dayTotal = key => Object.values(activity[key] || {}).reduce((a, b) => a + Number(b || 0), 0);
  const days = Array.from({ length: 30 }, (_, i) => dayKey(new Date(ctx.now.getTime() - i * 86400000)));
  const today = dayTotal(dayKey(ctx.now));
  const yesterday = dayTotal(dayKey(new Date(ctx.now.getTime() - 86400000)));
  const weekMinutes = days.slice(0, 7).reduce((a, k) => a + dayTotal(k), 0);
  const monthMinutes = days.reduce((a, k) => a + dayTotal(k), 0);
  const activeDays = days.filter(k => dayTotal(k) > 0).length;
  const avg = activeDays ? Math.round(monthMinutes / activeDays) : 0;
  const tick = ratio => h('div', { class: 'flow-tick-bar is-sm', 'aria-hidden': 'true', style: { '--flow-tick-ratio': String(ratio) } }, h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(ratio) } }));
  const delta = today - yesterday;
  const cards = h('div', { class: 'flow-dash-metrics is-4' },
    metric('今天', ICONS.clock, bigValue(today, ' 分钟'), [h('span', { text: delta >= 0 ? `比昨天 +${delta}` : `比昨天 ${delta}` })], tick(Math.min(1, today / 240))),
    metric('本周', ICONS.calendar, bigValue(weekMinutes, ' 分钟'), [h('span', { text: `活跃 ${Math.min(7, days.slice(0, 7).filter(k => dayTotal(k) > 0).length)} / 7 天` })], tick(Math.min(1, weekMinutes / 1680))),
    metric('本月', ICONS.bars, bigValue(monthMinutes, ' 分钟'), [h('span', { text: `日均 ${avg} 分钟` })], tick(Math.min(1, monthMinutes / 7200))),
    metric('活跃天数', ICONS.flame, bigValue(activeDays, ' 天'), [h('span', { text: `覆盖率 ${Math.round((activeDays / 30) * 100)}%` })], tick(activeDays / 30)));
  const months = [];
  for (let m = 11; m >= 0; m--) {
    const d = new Date(ctx.now.getFullYear(), ctx.now.getMonth() - m, 1);
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    let total = 0;
    for (const [k, hours] of Object.entries(activity)) {
      const t = new Date(k + 'T12:00:00');
      if (t >= start && t <= end) total += Object.values(hours || {}).reduce((a, b) => a + Number(b || 0), 0);
    }
    months.push({ start: dayKey(start), end: dayKey(end), value: total });
  }
  const monthsCard = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-activity-time-months' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '每月活跃分钟' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `${ctx.now.getFullYear()} 年 · 共 ${fmtNum(months.reduce((a, b) => a + b.value, 0))} 分钟` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '每月活跃分钟说明', html: ICONS.bars })),
    barsChart(months, { unit: '分' }));
  // 最活跃时段表盘
  const buckets = vm.hourBuckets(activity);
  const maxHour = Math.max(1, ...buckets);
  const totalAll = buckets.reduce((a, b) => a + b, 0);
  const top = vm.topHours(buckets, 3).filter(x => x.value > 0);
  const bandStart = top.length ? Math.min(...top.map(t => t.hour)) : 0;
  const cx = 70, cy = 70, inner = 24, segs = [];
  for (let hour = 0; hour < 24; hour++) {
    const value = buckets[hour];
    const isPeak = top.some(t => t.hour === hour);
    const outer = value ? 32 + 22 * (value / maxHour) : 32;
    const a0 = (-90 + hour * 15) * Math.PI / 180;
    const a1 = (-90 + (hour + 1) * 15) * Math.PI / 180 - 0.012;
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const [x0, y0] = p(inner, a0), [x1, y1] = p(outer, a0), [x2, y2] = p(outer, a1), [x3, y3] = p(inner, a1);
    const cls = 'flow-hour-dial-seg ' + (value ? (isPeak ? 'is-peak' : 'is-high') : 'is-low');
    segs.push(`<path d="M ${x0.toFixed(2)} ${y0.toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${outer.toFixed(2)} ${outer.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x3.toFixed(2)} ${y3.toFixed(2)} A ${inner} ${inner} 0 0 0 ${x0.toFixed(2)} ${y0.toFixed(2)} Z" class="${cls}"><title>${String(hour).padStart(2, '0')}:00：${value} 分钟</title></path>`);
  }
  const dialCard = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card is-stretch' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '最活跃时段' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '全部记录里最活跃的三个小时' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '最活跃时段说明', html: HELP })),
    h('div', { class: 'flow-hour-dial-panel is-large' },
      h('div', { class: 'flow-hour-dial-body' },
        h('div', { class: 'flow-hour-dial-figure' }, svg(`<svg class="flow-hour-dial" viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="24 小时活跃分布">${segs.join('')}<text x="70" y="8" text-anchor="middle" class="flow-hour-dial-label">0</text><text x="132" y="70" text-anchor="middle" class="flow-hour-dial-label">6</text><text x="70" y="132" text-anchor="middle" class="flow-hour-dial-label">12</text><text x="8" y="70" text-anchor="middle" class="flow-hour-dial-label">18</text></svg>`)),
        h('div', { class: 'flow-hour-dial-stats' },
          h('div', { class: 'flow-hour-dial-stat' },
            h('span', { class: 'flow-hour-dial-key' }, h('i', { class: 'is-peak' }), h('span', { text: '最活跃' })),
            h('div', { class: 'flow-hour-dial-value', text: `${String(bandStart).padStart(2, '0')}:00–${String(bandStart + 3).padStart(2, '0')}:00` })),
          h('div', { class: 'flow-hour-dial-stat' },
            h('span', { class: 'flow-hour-dial-key' }, h('i', { class: 'is-high' }), h('span', { text: '占全部' })),
            h('div', { class: 'flow-hour-dial-value', text: `${totalAll ? Math.round((top.reduce((a, t) => a + t.value, 0) / totalAll) * 100) : 0}%` }))))));
  // 最近 7 天
  const recentDays = days.slice(0, 7).reverse().map(k => ({ start: k, end: k, value: dayTotal(k) }));
  const recentCard = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-activity-time-recent' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '最近 7 天' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '每天活跃分钟' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '最近 7 天说明', html: ICONS.bars })),
    barsChart(recentDays, { unit: '分' }));
  const head = h('div', { class: 'flow-dash-head' }, h('div', { class: 'flow-dash-card-subtitle', text: `统计范围：最近 365 天 · 活跃 ${activeDays} 天` }));
  return h('div', { class: 'flow-activity-time flow-dash-page' }, head, cards,
    h('div', { class: 'flow-dash-row is-wide' }, monthsCard, dialCard),
    recentCard);
}

function lifeCurve(ctx) {
  const now = ctx.now;
  const birthday = ctx.settings && ctx.settings.birthday ? new Date(ctx.settings.birthday + 'T12:00:00') : null;
  const lifeExpectancy = Number(ctx.settings && ctx.settings.lifeExpectancy) || 90;
  const age = birthday ? Math.floor((now - birthday) / (365.25 * 86400000)) : 0;
  const calendarPct = birthday ? Math.min(1, (now - birthday) / (lifeExpectancy * 365.25 * 86400000)) : 0;
  const perceptionPct = birthday ? Math.min(1, Math.log(age + 1) / Math.log(lifeExpectancy + 1)) : 0;
  const pct = v => Math.round(v * 100);
  const W = 304, H = 204, padL = 38, padR = 20, padT = 12, padB = 32;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const xOf = pctValue => padL + pctValue * plotW;
  const yOf = pctValue => padT + plotH - pctValue * plotH;
  const curvePts = [];
  for (let i = 0; i <= 100; i++) {
    const a = (i / 100) * lifeExpectancy;
    curvePts.push([xOf(i / 100), yOf(Math.log(a + 1) / Math.log(lifeExpectancy + 1))]);
  }
  const curveD = curvePts.map((p, i) => (i === 0 ? `M ${p[0].toFixed(1)} ${p[1].toFixed(1)}` : `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`)).join(' ');
  const nowX = xOf(calendarPct);
  const curveBlock = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-perception-block' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '01 感知曲线' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '感知进度先陡后缓，虚线是日历进度' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '01 感知曲线说明', html: HELP })),
    svg(`<svg class="flow-life-perception-curve" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="感知进度 ${pct(perceptionPct)}%，日历进度 ${pct(calendarPct)}%">
      <g><text class="flow-life-perception-tick-label" text-anchor="end" x="${padL - 6}" y="${H - padB + 4}">0</text></g>
      <g><line class="flow-life-perception-grid" x1="${padL}" x2="${W - padR}" y1="${yOf(0.5)}" y2="${yOf(0.5)}"></line><line class="flow-life-perception-grid" x1="${padL}" x2="${W - padR}" y1="${yOf(1)}" y2="${yOf(1)}"></line></g>
      <line class="flow-life-perception-calendar-line" x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${padT}" stroke-dasharray="4 4"></line>
      <path class="flow-life-perception-curve-line" d="${curveD}" fill="none"></path>
      <line class="flow-life-perception-now-line" x1="${nowX.toFixed(1)}" y1="${padT}" x2="${nowX.toFixed(1)}" y2="${H - padB}"></line>
      <circle class="flow-life-perception-dot" cx="${nowX.toFixed(1)}" cy="${yOf(perceptionPct).toFixed(1)}" r="4"></circle>
      <text class="flow-life-perception-axis-label" x="${padL}" y="${H - 8}">0 岁</text>
      <text class="flow-life-perception-axis-label" x="${W - padR}" y="${H - 8}" text-anchor="end">${lifeExpectancy} 岁</text>
      <text class="flow-life-perception-svg-label" x="${Math.min(W - padR, nowX + 6).toFixed(1)}" y="${padT + 12}">现在 ${age} 岁</text>
    </svg>`));
  const bar = (label, value, isPerception) => h('div', { class: 'flow-life-perception-bar', style: 'margin:10px 0' },
    h('div', { style: 'display:flex;justify-content:space-between;font-size:12px;color:var(--flow-muted);margin-bottom:4px' },
      h('span', { text: label }), h('span', { text: pct(value) + '%' })),
    h('div', { style: 'height:8px;border-radius:4px;background:var(--flow-bar-track,var(--flow-fill));overflow:hidden' },
      h('div', { style: `height:100%;width:${pct(value)}%;background:${isPerception ? 'var(--flow-accent)' : 'var(--flow-muted)'};border-radius:4px` })));
  const doubleBlock = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-perception-block' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '02 双进度条' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '感知进度 vs 日历进度' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '02 双进度条说明', html: HELP })),
    h('div', { class: 'flow-life-perception-bar-span' },
      bar('感知', perceptionPct, true),
      bar('日历', calendarPct, false)));
  const rulerBlock = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-perception-block' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '03 感知刻度尺' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `0 – ${lifeExpectancy} 岁，刻度越往后一年越“短”` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '03 感知刻度尺说明', html: HELP })),
    h('div', { class: 'flow-life-perception-ruler' },
      [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].filter(v => v <= lifeExpectancy + 5).map(v => h('div', { class: 'flow-life-perception-ruler-axis' },
        h('span', { class: 'flow-life-perception-axis-tick', text: String(Math.round(v / 100 * lifeExpectancy)) }))),
      h('div', { class: 'flow-life-perception-ruler-now-line', style: { left: pct(calendarPct) + '%' } })));
  const theory = h('div', { class: 'flow-life-perception-theory', text: '为什么越长大越觉得时间过得快？年少时一年占据漫长记忆，往后每一年在人生总长度里的比重不断缩小；日历匀速前行，新鲜体验却越来越稀缺。让日子重新变慢、变厚重的方法，就是把值得记住的片刻留存下来。' });
  return h('section', { class: 'flow-life-perception-section flow-dash-page' },
    h('div', { class: 'flow-dash-head' }, h('div', { class: 'flow-dash-card-subtitle', text: `现在 ${age} 岁 · 感知 ${pct(perceptionPct)}% · 日历 ${pct(calendarPct)}%` })),
    h('div', { class: 'flow-life-perception-content' }, curveBlock, doubleBlock, rulerBlock),
    theory);
}

function render(root, ctx) {
  const state = ctx.state || (ctx.state = {});
  const view = state.timeView || '人生余额';
  root.textContent = '';
  const tabs = h('div', { class: 'flow-report-time-switch' },
    h('div', { class: 'flow-panel-tabs flow-report-time-view-switch is-wrapped', role: 'tablist', 'aria-label': '时间报表子视图' },
      SUBVIEWS.map(name => h('button', {
        class: ['flow-panel-tab', name === view ? 'is-active' : ''], role: 'tab', type: 'button', 'aria-selected': name === view ? 'true' : 'false', text: name,
        onClick: () => { state.timeView = name; if (ctx.rerender) ctx.rerender(); },
      }))));
  root.appendChild(tabs);
  const body = view === '打卡统计' ? checkinStats(ctx)
    : view === '番茄时钟' ? focusStats(ctx)
      : view === '倒数纪念' ? countdowns(ctx)
        : view === '字数统计' ? wordsStats(ctx)
          : view === '活跃时段' ? hoursStats(ctx)
            : view === '人生曲线' ? lifeCurve(ctx)
            : lifeBalance(ctx);
  root.appendChild(body);
}

module.exports = { render };function countdowns(ctx) {
  const state = ctx.state || (ctx.state = {});
  const sort = state.countdownSort || 'asc';
  const list = (ctx.app.countdowns || []).filter(c => !c.archived).map(c => {
    const days = vm.daysBetween(new Date(), new Date(c.date + 'T12:00:00'));
    return { ...c, days };
  });
  const upcoming = list.filter(c => c.days >= 0).sort((a, b) => sort === 'asc' ? a.days - b.days : b.days - a.days);
  const elapsed = list.filter(c => c.days < 0).sort((a, b) => sort === 'asc' ? b.days - a.days : a.days - b.days);
  const toolbar = h('div', { class: 'flow-countdown-toolbar' },
    h('fieldset', { class: 'flow-report-range-switch' },
      [['正序', 'asc'], ['倒序', 'desc']].map(([label, v]) => h('button', { class: ['flow-report-range-button', sort === v ? 'is-active' : ''], type: 'button', text: label, onClick: () => { state.countdownSort = v; if (ctx.rerender) ctx.rerender(); } }))),
    h('button', { class: 'flow-core-text-button flow-countdown-manage', type: 'button', text: '管理', onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('管理倒数纪念') }));
  const group = (title, items, isUpcoming) => h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-countdown-group ' + (isUpcoming ? 'is-upcoming' : 'is-elapsed') },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: title }),
    h('div', { class: 'flow-dash-card-subtitle', text: `${items.length} 个 · 天数从少到多` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': title + '说明', html: HELP })),
    h('div', { class: 'flow-countdown-list' },
      items.map(c => h('div', { class: 'flow-countdown-row ' + (isUpcoming ? 'is-upcoming' : 'is-elapsed') + ' is-clickable', role: 'button', tabindex: '0', title: c.name },
        h('div', { class: 'flow-countdown-copy' },
          h('div', { class: 'flow-countdown-title', text: c.name }),
          h('div', { class: 'flow-countdown-date', text: c.date + (c.yearly ? ' · 每年' : '') })),
        h('div', { class: 'flow-countdown-value' },
          h('span', { text: String(Math.abs(c.days)) }),
          h('span', { class: 'flow-unit flow-countdown-value-unit', text: isUpcoming ? '天后' : '天' }))))));
  const presets = ['圣诞节', '元旦', '除夕', '春节', '清明节', '劳动节', '国庆节'];
  const presetCard = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-countdown-preset-section' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '快速添加' }),
    h('div', { class: 'flow-dash-card-subtitle', text: '选一个节日，明年自动倒数' }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '快速添加说明', html: HELP })),
    h('div', { class: 'flow-countdown-preset-buttons' },
      presets.map(name => h('button', { class: 'flow-core-button-neutral flow-core-button-compact flow-action-mini', type: 'button', text: name, onClick: () => ctx.actions && ctx.actions.notify && ctx.actions.notify('添加倒数：' + name) }))));
  return h('div', { class: 'flow-countdown-dash flow-dash-page' },
    h('div', { class: 'flow-dash-head' },
      h('div', { class: 'flow-dash-card-subtitle', text: `将要 ${upcoming.length} 个 · 已经 ${elapsed.length} 个` }),
      h('div', { class: 'flow-dash-card-side' }, toolbar)),
    h('div', { class: 'flow-dash-row is-halves' },
      group('将要', upcoming, true),
      group('已经', elapsed, false)),
    presetCard);
}
