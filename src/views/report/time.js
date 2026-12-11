'use strict';
/* 报表 · 时间（demo：flow-life-dash） */
const { h, surface, svg, fmtNum, dateCN } = require('../../ui/dom');
const vm = require('../../ui/vm');

const HELP = '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const DAY = 86400000;

function ring(percent, label, value, foot) {
  const r = 42, c = 2 * Math.PI * r;
  return h('article', { class: 'flow-card is-section is-compact flow-dash-metric flow-life-ring-metric' },
    h('div', { class: 'flow-dash-metric-head' },
      h('div', { class: 'flow-dash-metric-label', text: label }),
      h('span', { class: 'flow-dash-icon is-help', 'aria-label': label + '说明', html: HELP })),
    h('div', { style: 'position:relative;display:flex;justify-content:center;align-items:center;padding:6px 0' },
      svg(`<svg viewBox="0 0 100 100" style="width:88px;height:88px;display:block"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--flow-bar-track,var(--flow-fill))" stroke-width="9"></circle><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--flow-accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.max(0, Math.min(1, percent)))}" transform="rotate(-90 50 50)"></circle></svg>`),
      h('div', { style: 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-weight:700;font-size:17px;white-space:nowrap', text: value })),
    h('div', { class: 'flow-dash-metric-foot flow-dash-muted' }, h('span', { text: foot })));
}

function render(root, ctx) {
  root.textContent = '';
  const leaf = surface(root, ctx, 'flow-core-report');
  const view = h('div', { class: 'view-content flow-core-report-root is-report-header-v2 obs-view-content' });
  leaf.appendChild(view);
  const page = h('div', { class: 'flow-life-dash flow-dash-page' });
  const birthday = ctx.settings && ctx.settings.birthday ? new Date(ctx.settings.birthday + 'T12:00:00') : null;
  const lifeExpectancy = Number(ctx.settings && ctx.settings.lifeExpectancy) || 90;
  const now = ctx.now;
  const daysAlive = birthday ? Math.floor((now - birthday) / DAY) : null;
  const yearsAlive = birthday ? (daysAlive / 365.25) : null;
  const ageYears = yearsAlive !== null ? Math.floor(yearsAlive) : null;
  const ageMonths = yearsAlive !== null ? Math.floor((yearsAlive - ageYears) * 12) : null;
  const lifeDays = lifeExpectancy * 365.25;
  const progress = birthday ? daysAlive / lifeDays : 0;
  const sub = birthday ? `现在 ${ageYears} 岁 ${ageMonths} 个月 · 预计 ${lifeExpectancy} 岁` : `还没有填写生日 · 预计 ${lifeExpectancy} 岁（可在设置里填写）`;
  page.appendChild(h('div', { class: 'flow-dash-head' }, h('div', { class: 'flow-dash-card-subtitle', text: sub })));
  page.appendChild(h('div', { class: 'flow-dash-metrics flow-life-rings' },
    ring(progress, '人生进度', `${Math.round(progress * 100)}%`, birthday ? `已走过 ${fmtNum(daysAlive)} 天` : '—'),
    ring(birthday ? 1 - progress : 0, '剩余比例', `${Math.round((1 - progress) * 100)}%`, birthday ? `还剩 ${fmtNum(Math.max(0, Math.round(lifeDays - daysAlive)))} 天` : '—'),
    ring(birthday ? (ageYears % 10) / 10 : 0, '这个十年', birthday ? `${ageYears % 10} / 10 年` : '—', '十年为一个刻度'),
    ring(ctx.records.length ? Math.min(1, ctx.records.filter(r => r.type === 'Note' && r.noteType === 'Log').length / 365) : 0, '日笔记覆盖', `${ctx.records.filter(r => r.type === 'Note' && r.noteType === 'Log').length} 篇`, '按一年 365 篇计')));
  // 人生时间线
  const dec = Math.ceil(lifeExpectancy / 10);
  const timeline = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-timeline' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: '人生时间线' }),
    h('div', { class: 'flow-dash-card-subtitle', text: `0 – ${lifeExpectancy} 岁 · 退休 ${ctx.settings.retirementAge || 65} 岁` }),
    h('div', { class: 'flow-dash-card-side' }, h('span', { class: 'flow-dash-icon is-help', 'aria-label': '人生时间线说明', html: HELP })),
    h('div', { class: 'flow-life-timeline-bars', style: 'display:flex;gap:2px;margin-top:10px' },
      Array.from({ length: dec }, (_, i) => {
        const done = ageYears !== null && ageYears >= (i + 1) * 10;
        const current = ageYears !== null && ageYears >= i * 10 && ageYears < (i + 1) * 10;
        return h('div', {
          class: 'flow-life-timeline-decade' + (done ? ' is-done' : current ? ' is-current' : ''),
          style: 'flex:1;height:26px;border-radius:4px;background:var(--flow-bar-track,var(--flow-fill));display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--flow-muted)',
          title: `${i * 10}–${(i + 1) * 10} 岁`,
          text: String(i * 10),
        });
      })));
  page.appendChild(timeline);
  // 年度跑道
  const runway = h('section', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-life-year-runway' },
    h('h3', { class: 'flow-title-3 flow-core-report-section-title flow-dash-card-title', text: `${now.getFullYear()} 年跑道` }),
    h('div', { class: 'flow-dash-card-subtitle', text: '一年 52 周，已过 / 剩余' }),
    h('div', { class: 'flow-life-runway-grid', style: 'display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:4px;margin-top:10px' },
      Array.from({ length: 52 }, (_, i) => {
        const weekStart = new Date(now.getFullYear(), 0, 1 + i * 7);
        const passed = weekStart <= now;
        return h('div', { class: 'flow-life-runway-cell' + (passed ? ' is-passed' : ''), title: `${weekStart.getMonth() + 1} 月 ${weekStart.getDate()} 日那周`, style: 'height:14px;border-radius:2px;background:var(--flow-bar-track,var(--flow-fill))' });
      })));
  page.appendChild(runway);
  view.appendChild(page);
}

module.exports = { render };
