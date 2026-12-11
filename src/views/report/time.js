'use strict';
/* 报表 · 时间（demo：7 个子视图，默认「人生余额」） */
const { h, svg, fmtNum, shortMD, dayKey } = require('../../ui/dom');
const vm = require('../../ui/vm');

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

function checkinStats(ctx) {
  const habits = (ctx.app.habits || []).filter(x => !x.archived);
  const checks = ctx.app.checks || {};
  const days = Array.from({ length: 30 }, (_, i) => dayKey(new Date(ctx.now.getTime() - i * DAY)));
  const done = habits.reduce((a, hb) => a + days.filter(k => checks[hb.id + '|' + k] && checks[hb.id + '|' + k].checked).length, 0);
  const total = habits.length * 30;
  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-dash-metrics flow-life-rings' },
      statCard('近 30 天完成率', total ? Math.round((done / total) * 100) : 0, '%'),
      statCard('打卡目标', habits.length, ' 个'),
      statCard('总打卡次数', done, ' 次'),
      statCard('日均打卡', habits.length ? (done / 30).toFixed(1) : '0', ' 次')));
}

function focusStats(ctx) {
  const sessions = ctx.app.focusSessions || [];
  const week = sessions.filter(s0 => new Date(s0.start) >= new Date(ctx.now.getTime() - 7 * DAY));
  const mins = arr => Math.round(arr.reduce((a, s0) => a + (s0.seconds || 0), 0) / 60);
  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-dash-metrics flow-life-rings' },
      statCard('本周番茄', week.length, ' 个'),
      statCard('本周专注', mins(week), ' 分'),
      statCard('累计番茄', sessions.length, ' 个'),
      statCard('累计专注', mins(sessions), ' 分')));
}

function countdowns(ctx) {
  const list = ctx.app.countdowns || [];
  const rows = list.map(c => {
    const days = vm.daysBetween(new Date(), new Date(c.date + 'T12:00:00'));
    return h('div', { class: 'flow-card is-section is-compact flow-dash-metric' },
      h('div', { class: 'flow-dash-metric-head' }, h('span', { class: 'flow-dash-muted', text: c.name })),
      h('div', { class: 'flow-dash-metric-line' }, h('div', { class: 'flow-dash-metric-value is-text', text: days >= 0 ? `还有 ${days} 天` : `已过 ${-days} 天` })));
  });
  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-dash-metrics' }, rows.length ? rows : h('div', { class: 'flow-empty', text: '还没有倒数纪念' })));
}

function wordsStats(ctx) {
  const notes = ctx.records.filter(vm.isNote);
  const total = notes.reduce((a, r) => a + (r.words || 0), 0);
  const daily = vm.wordTotal(ctx.app.wordDaily || {}, 30);
  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-dash-metrics flow-life-rings' },
      statCard('笔记总字数', fmtNum(total), ' 字'),
      statCard('近 30 天净增', fmtNum(daily.total), ' 字'),
      statCard('日均净增', fmtNum(Math.round(daily.total / 30)), ' 字'),
      statCard('笔记总数', notes.length, ' 篇')));
}

function hoursStats(ctx) {
  const buckets = vm.hourBuckets(ctx.app.activity || {});
  const max = Math.max(1, ...buckets);
  const top = vm.topHours(buckets, 3).filter(x => x.value > 0);
  return h('div', { class: 'flow-life-dash flow-dash-page' },
    h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card' },
      h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '活跃时段' }),
      h('div', { class: 'flow-dash-card-subtitle', text: top.length ? `最活跃 ${String(top[0].hour).padStart(2, '0')}:00 起` : '还没有记录' }),
      h('div', { style: 'display:flex;align-items:flex-end;gap:2px;height:90px;margin-top:12px' },
        buckets.map((v, i) => h('div', { title: `${i}:00 · ${v}`, style: `flex:1;height:${Math.max(4, Math.round((v / max) * 100))}%;background:var(--flow-accent);border-radius:2px;opacity:${v ? 1 : .18}` })))));
}

function render(root, ctx) {
  const state = ctx.state || (ctx.state = {});
  const view = state.timeView || '人生余额';
  root.textContent = '';
  const tabs = h('div', { class: 'flow-report-time-switch' },
    h('div', { class: 'flow-panel-tabs flow-report-time-view-switch', role: 'tablist', 'aria-label': '时间报表子视图' },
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
            : lifeBalance(ctx);
  root.appendChild(body);
}

module.exports = { render };
