'use strict';
/* 时间 · 人生曲线：感知曲线 / 双进度条 / 感知刻度尺（TM-LC-*）。 */
const { h, svg } = require('../../../ui/dom');
const u = require('./helpers');
const { track } = require('../../../usage-log');

function birthdayDate(value) {
  if (!value) return null;
  const d = new Date(String(value) + (String(value).length === 10 ? 'T12:00:00' : ''));
  return Number.isNaN(d.getTime()) ? null : d;
}

function render(ctx) {
  track('view:report:time:curve');
  const now = u.nowDate(ctx);
  const settings = ctx.settings || {};
  const birthday = birthdayDate(settings.birthday);
  const lifeExpectancy = Number(settings.lifeExpectancy) || 90;
  const ageExact = birthday ? Math.max(0, (now - birthday) / (365.25 * u.DAY)) : 0;
  const age = Math.floor(ageExact);
  const calendarPct = Math.min(1, ageExact / lifeExpectancy);
  const perceptionPct = lifeExpectancy > 1 ? Math.min(1, Math.max(0, Math.log(Math.max(1, ageExact)) / Math.log(lifeExpectancy))) : 0;
  const pct = v => Math.round(v * 100);

  /* 01 感知曲线：demo SVG 304x204，x=年龄 0..E，y=感知百分比。 */
  const W = 304, H = 204, padL = 38, padR = 20, padT = 20, padB = 34;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const xOfAge = a => padL + (a / lifeExpectancy) * plotW;
  const yOfPct = p => padT + plotH - Math.max(0, Math.min(1, p)) * plotH;
  const points = [];
  const samples = 64;
  for (let i = 0; i <= samples; i++) {
    const a = (i / samples) * lifeExpectancy;
    const p = a <= 1 ? 0 : Math.min(1, Math.log(a) / Math.log(lifeExpectancy));
    points.push(`${xOfAge(a).toFixed(1)},${yOfPct(p).toFixed(1)}`);
  }
  const grid = [0.25, 0.5, 0.75, 1].map(p => `<g><line class="flow-life-perception-grid" x1="${padL}" x2="${W - padR}" y1="${yOfPct(p)}" y2="${yOfPct(p)}"></line><text class="flow-life-perception-tick-label" text-anchor="end" x="${padL - 6}" y="${yOfPct(p) + 3.5}">${pct(p)}%</text></g>`).join('');
  const xTicks = [0, 20, 40, 60, 80].filter(a => a <= lifeExpectancy).map(a => `<g><line class="flow-life-perception-axis" x1="${xOfAge(a).toFixed(2)}" x2="${xOfAge(a).toFixed(2)}" y1="${padT + plotH}" y2="${padT + plotH + 4}"></line><text class="flow-life-perception-tick-label" text-anchor="middle" x="${xOfAge(a).toFixed(2)}" y="${padT + plotH + 17}">${a}${a === lifeExpectancy ? ' 岁' : ''}</text></g>`).join('');
  const nowX = xOfAge(ageExact).toFixed(2);
  const perceivedY = yOfPct(perceptionPct).toFixed(2);
  const calendarY = yOfPct(calendarPct).toFixed(2);
  const curveSvg = svg(`<svg aria-label="感知进度 ${pct(perceptionPct)}%，日历进度 ${pct(calendarPct)}%" class="flow-life-perception-curve" height="${H}" viewBox="0 0 ${W} ${H}" width="${W}" role="img">
    <g><text class="flow-life-perception-tick-label" text-anchor="end" x="${padL - 6}" y="${yOfPct(0) + 3.5}">0</text></g>
    ${grid}
    <line class="flow-life-perception-axis" x1="${padL}" x2="${W - padR}" y1="${padT + plotH}" y2="${padT + plotH}"></line>
    ${xTicks}
    <line class="flow-life-perception-calendar-line" x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT}"></line>
    <polyline class="flow-life-perception-curve-line" points="${points.join(' ')}"></polyline>
    <line class="flow-life-perception-now-line" x1="${nowX}" x2="${nowX}" y1="${padT}" y2="${padT + plotH}"></line>
    <circle class="flow-life-perception-dot is-perceived" cx="${nowX}" cy="${perceivedY}" r="3.5"></circle>
    <circle class="flow-life-perception-dot is-calendar" cx="${nowX}" cy="${calendarY}" r="3"></circle>
    <text class="flow-life-perception-svg-label is-perceived" text-anchor="start" x="${Number(nowX) + 8}" y="${Number(perceivedY) - 7}">感知 ${pct(perceptionPct)}%</text>
    <text class="flow-life-perception-svg-label" text-anchor="start" x="${Number(nowX) + 8}" y="${Number(calendarY) + 14}">日历 ${pct(calendarPct)}%</text>
    <text class="flow-life-perception-svg-label is-perceived" text-anchor="middle" x="${nowX}" y="12">现在 ${age} 岁</text>
  </svg>`);
  const curveCard = u.sectionCard(ctx, {
    title: '01 感知曲线',
    subtitle: '感知进度先陡后缓，虚线是日历进度',
    icon: u.ICONS.bars,
    desc: '感知曲线 = ln(年龄) ÷ ln(预设寿命)：年幼时一年占比大，之后每一年在人生总长度里的比重变小。虚线是日历进度，仅作对照。',
    className: 'flow-life-perception-block',
    body: curveSvg,
  });

  /* 02 双进度条：先日历、后感知，底部 0/25/50/75/100% 刻度。 */
  const barHead = (label, value, meta) => h('div', { class: 'flow-life-perception-bar-head' },
    h('span', { text: label }),
    h('span', { class: 'flow-life-perception-bar-value' },
      h('span', { class: 'flow-life-perception-bar-percent', text: `${value}%` }),
      meta ? h('span', { class: 'flow-life-perception-bar-meta', text: meta }) : null));
  const scale = h('div', { class: 'flow-life-perception-bar-scale', 'aria-hidden': 'true' },
    [0, 25, 50, 75, 100].map(v => h('div', {},
      h('div', { class: 'flow-life-perception-axis-tick', style: { left: `${v}%` } }),
      h('span', { class: 'flow-life-perception-axis-label' + (v === 0 ? ' is-start' : v === 100 ? ' is-end' : ''), style: v === 0 || v === 100 ? undefined : { left: `${v}%` }, text: `${v}%` }))));
  const doubleCard = u.sectionCard(ctx, {
    title: '02 双进度条',
    subtitle: '同一段人生，日历和感知两条进度对照',
    icon: u.ICONS.list,
    desc: '日历人生进度 = 年龄 ÷ 预设寿命；感知人生进度 = ln(年龄) ÷ ln(预设寿命)。虚线标记日历进度的位置。',
    className: 'flow-life-perception-block',
    body: [
      barHead('日历人生进度', pct(calendarPct), `（${age} 年 / ${lifeExpectancy} 年）`),
      h('div', { class: 'flow-life-perception-bar-span' },
        h('div', { class: 'flow-bar-track flow-life-perception-bar-track' },
          h('div', { class: 'flow-bar-fill flow-life-perception-bar-fill', style: { width: `${pct(calendarPct)}%` } })),
        barHead('感知人生进度', pct(perceptionPct), '（对数模型）'),
        h('div', { class: 'flow-bar-track flow-life-perception-bar-track' },
          h('div', { class: 'flow-bar-fill flow-life-perception-bar-fill is-perceived', style: { width: `${pct(perceptionPct)}%` } })),
        h('div', { class: 'flow-life-perception-bar-marker', style: { left: `${pct(calendarPct)}%` } })),
      scale,
    ],
  });

  /* 03 感知刻度尺：按十年分段，宽度 ∝ ln((a+10)/a)，累计感知宽度定位「现在」。 */
  const bands = [];
  for (let a1 = 0; a1 < lifeExpectancy; a1 += 10) {
    const a2 = Math.min(lifeExpectancy, a1 + 10);
    const width = (Math.log(a2 / Math.max(1, a1)) / Math.log(lifeExpectancy)) * 100;
    const consumed = ageExact <= a1 ? 0 : ageExact >= a2 ? 1 : Math.log(ageExact / a1) / Math.log(a2 / Math.max(1, a1));
    bands.push({ a1, a2, width, consumed: Math.max(0, Math.min(1, consumed)) });
  }
  const totalWidth = bands.reduce((sum, b) => sum + b.width, 0) || 1;
  const rulerBands = bands.map((band, i) => h('div', {
    class: 'flow-life-perception-ruler-band',
    title: `${band.a1}–${band.a2} 岁 · 主观占比 ${Math.round((band.width / totalWidth) * 100)}%`,
    style: { width: `${(band.width / totalWidth) * 100}%` },
  },
    h('div', { class: 'flow-life-perception-ruler-fill', style: { width: `${Math.round(band.consumed * 100)}%` } }),
    (i === 0 || (band.width / totalWidth) * 100 >= 10) ? h('div', { class: 'flow-life-perception-ruler-band-label' },
      i === 0 ? h('span', { class: 'flow-life-perception-ruler-range', text: `${band.a1}–${band.a2} 岁` }) : null,
      h('span', { class: 'flow-life-perception-ruler-pct', text: `${Math.round((band.width / totalWidth) * 100)}%` })) : null));
  const rulerAxisAges = [0, 10, 20, 40, lifeExpectancy].filter((a, i, arr) => a <= lifeExpectancy && arr.indexOf(a) === i);
  const rulerAxis = h('div', { class: 'flow-life-perception-ruler-axis', 'aria-hidden': 'true' },
    rulerAxisAges.map(a => {
      const left = a === 0 ? 0 : Math.min(100, (Math.log(a) / Math.log(lifeExpectancy)) * 100);
      return h('div', {},
        h('div', { class: 'flow-life-perception-axis-tick', style: { left: `${left}%` } }),
        h('span', { class: 'flow-life-perception-axis-label' + (a === 0 ? ' is-start' : a === lifeExpectancy ? ' is-end' : ''), style: a === 0 || a === lifeExpectancy ? undefined : { left: `${left}%` }, text: a === lifeExpectancy ? `${a} 岁` : String(a) }));
    }));
  const nowLineLeft = perceptionPct * 100;
  const rulerCard = u.sectionCard(ctx, {
    title: '03 感知刻度尺',
    subtitle: '每格十年，按主观长度越走越窄',
    icon: u.ICONS.pen,
    desc: '每一段十年按 ln(本段终点 ÷ 起点) 分配宽度：年幼时的十年在感知里更长。绿色为已经历部分，「现在」线按感知位置标记。',
    className: 'flow-life-perception-block',
    body: [
      h('div', { class: 'flow-life-perception-ruler-now-row' },
        h('span', { class: 'flow-life-perception-ruler-now-label', style: { left: `${nowLineLeft.toFixed(2)}%` }, text: `现在 · ${age} 岁` })),
      h('div', { class: 'flow-life-perception-ruler' }, rulerBands,
        h('div', { class: 'flow-life-perception-ruler-now-line', style: { left: `${nowLineLeft.toFixed(2)}%` } })),
      rulerAxis,
      h('div', { class: 'flow-life-perception-ruler-legend' },
        h('div', { class: 'flow-life-perception-legend-item' }, h('span', { class: 'flow-life-perception-legend-swatch is-lived' }), h('span', { text: '已经历' })),
        h('div', { class: 'flow-life-perception-legend-item' }, h('span', { class: 'flow-life-perception-legend-swatch' }), h('span', { text: '尚未经历' }))),
    ],
  });

  const theory = h('div', { class: 'flow-life-perception-theory', text: '为什么越长大越觉得时间过得快？年少时一年占据漫长记忆，往后每一年在人生总长度里的比重不断缩小，日历匀速前行，新鲜体验却越来越稀缺。让日子重新变慢、变厚重的方法，就是把值得记住的片刻留存下来，这也正是个人记录与回顾系统存在的意义。' });
  return h('section', { class: 'flow-life-perception-section flow-dash-page' },
    h('div', { class: 'flow-dash-head' },
      h('div', { class: 'flow-dash-card-subtitle', text: birthday ? `现在 ${age} 岁 · 感知 ${pct(perceptionPct)}% · 日历 ${pct(calendarPct)}%` : '还没有填写生日：曲线暂时为零，请在设置中填写生日后查看真实进度' })),
    h('div', { class: 'flow-life-perception-content' }, curveCard, doubleCard, rulerCard),
    theory);
}

module.exports = { render };
