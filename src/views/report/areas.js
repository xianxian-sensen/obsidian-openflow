'use strict';
/*
 * 报表 · 领域（demo: .flow-dash-page.flow-area-dash）
 *
 * 结构照抄 design/dom/report-areas.html：
 *   头部（N 个领域 · 共 N 条关联 · 已归档 N 个）
 *   4 张度量卡（关联最多 / 最久闲置 / 活跃领域 / 近期关联）
 *   关联构成（按占比伸缩的堆叠条）
 *   领域四象限（统一轴刻度 + 四象限角标 + 点外名称）
 *   关联占比（顶部堆叠色带 + 每领域一行）
 *   沉睡与归档（n 天未动进度 + 30 天分隔线 + 已归档展开）
 * 样式全部来自 src/styles/imported.css，本文件只负责 DOM 与数据。
 */
const { h, svg, fmtNum, shortMD } = require('../../ui/dom');
const { track } = require('../../usage-log');
const vm = require('../../ui/vm');
const shared = require('./shared');

const DAY = 86400000;
const CHART_LINK_DAYS = 30;
const SLEEP_SCALE_DAYS = 60; // 沉睡进度条：60 天满格，30 天在正中间

const ESC = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const HELP_ICON = '<svg aria-hidden="true" class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>';
const ICONS = {
  trophy: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>',
  hourglass: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M5 22h14"></path><path d="M5 2h14"></path><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"></path><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path></svg>',
  layers: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"></path><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"></path><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"></path></svg>',
  link: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"></path><path d="M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1"></path></svg>',
  stack: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M7 16h8"></path><path d="M7 11h12"></path><path d="M7 6h3"></path></svg>',
  quadrant: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"></circle><circle cx="18.5" cy="5.5" r=".5" fill="currentColor"></circle><circle cx="11.5" cy="11.5" r=".5" fill="currentColor"></circle><circle cx="7.5" cy="16.5" r=".5" fill="currentColor"></circle><circle cx="17.5" cy="14.5" r=".5" fill="currentColor"></circle><path d="M3 3v16a2 2 0 0 0 2 2h16"></path></svg>',
  pie: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"></path><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path></svg>',
  moon: '<svg class="svg-icon" fill="none" focusable="false" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"></path></svg>',
};

const DESCS = {
  top: '突出显示近期关联增长最多、投入最集中的核心领域。',
  idle: '提示已经有一段时间未补充新关联的领域，避免重要方向长期遗忘。',
  coverage: '衡量库中有多少内容已经被清晰归入所属领域，避免资料长期散落。',
  recent: '展示近三十天全库领域关联的日变动趋势，直观看出投入节律。',
  stack: '对比各个领域内部包含的笔记、任务、项目与剪藏构成，看出领域究竟偏重思考还是执行。',
  quadrant: '横轴代表经验与知识沉淀，纵轴代表行动推进密度。四个象限帮你一眼分清：哪些领域既有思考又在扎实落地，哪些需要补足行动或总结。',
  share: '从整体关联比例看出你把注意力真正分配给了哪些领域。',
  sleep: '区分近期保持活跃、暂停更新以及尚未启动的领域状态，方便决定保留或归档。',
};

let HELP_CTX = null;
function helpIcon(label, desc) {
  return h('span', {
    class: 'flow-dash-icon is-help', role: 'button', tabindex: '0',
    'aria-label': label + '说明', 'aria-description': desc,
    'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: '',
    html: HELP_ICON,
    onClick: e => {
      e.stopPropagation();
      if (HELP_CTX && HELP_CTX.actions && HELP_CTX.actions.help) HELP_CTX.actions.help(label + '说明', desc);
    },
  });
}

// ---------------------------------------------------------------------------
// data
// ---------------------------------------------------------------------------
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const timeOf = v => {
  const t = new Date(v == null ? 0 : v).getTime();
  return Number.isFinite(t) ? t : 0;
};
const areaArchived = a => {
  if (!a) return false;
  const status = String(a.status || '');
  const fm = a.fm || {};
  return /^(Archived|归档)$/i.test(status)
    || !!fm['归档'] || !!fm['已归档'] || String(fm['状态'] || '') === '归档'
    || /(^|\/)归档\//.test(String(a.path || ''));
};
const fmtPct = n => {
  const v = Math.round(num(n) * 10) / 10;
  return (Number.isInteger(v) ? String(v) : v.toFixed(1));
};

function daySeries(counts, now, days) {
  const out = [];
  const start = shared.rangeStart(days, now);
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * DAY);
    const key = vm.dayKey(d);
    out.push({ date: key, value: counts.get(key) || 0 });
  }
  return out;
}

function areaStats(ctx) {
  const now = ctx.now instanceof Date ? ctx.now : new Date();
  const areas = ctx.records.filter(vm.isArea);
  const since = shared.rangeStart(CHART_LINK_DAYS, now).getTime();
  const graph = vm.createLinkGraph(ctx.records);
  return areas.map(a => {
    const base = String(a.path || '').replace(/\.md$/, '');
    const linked = graph.incoming(base).filter(r => r.type !== 'Area');
    const byType = { Note: 0, Task: 0, Project: 0, Info: 0 };
    const counts = new Map();
    let recent = 0;
    let lastTouch = timeOf(a.modified) || timeOf(a.created);
    for (const r of linked) {
      if (byType[r.type] !== undefined) byType[r.type] += 1;
      const created = timeOf(r.created);
      if (created >= since) {
        recent += 1;
        const key = vm.dayKey(new Date(created));
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      lastTouch = Math.max(lastTouch, timeOf(r.modified), timeOf(r.created));
    }
    const dormantDays = lastTouch ? Math.max(0, Math.floor((now.getTime() - lastTouch) / DAY)) : 0;
    return {
      area: a,
      name: a.name || base.split('/').filter(Boolean).pop() || '未命名领域',
      path: a.path,
      linked: linked.length,
      recent,
      byType,
      lastTouch,
      dormantDays,
      daily: daySeries(counts, now, CHART_LINK_DAYS),
      archived: areaArchived(a),
    };
  });
}

// ---------------------------------------------------------------------------
// pieces
// ---------------------------------------------------------------------------
function metricValue(value, unit) {
  if (unit == null) return h('div', { class: 'flow-dash-metric-value is-text', text: String(value) });
  return h('div', { class: 'flow-dash-metric-value' },
    h('span', { text: String(value) }),
    h('span', { class: 'flow-dash-unit', text: unit }));
}

function tickBar(ratio) {
  const r = Math.max(0, Math.min(1, num(ratio)));
  return h('div', { class: 'flow-tick-bar', 'aria-hidden': 'true' },
    h('i', { class: 'flow-tick-fill', style: { '--flow-tick-ratio': String(r) } }));
}

function ratioTail(left, right) {
  return h('div', { class: 'flow-dash-ratio-tail' }, h('span', { text: left }), h('span', { text: right }));
}

/** 30 天迷你曲线（复用 demo 的 .flow-dash-curve 结构）。flat=true 时画基准灰线。 */
function miniCurve(days, opts = {}) {
  const W = 240, H = 20, BASE = 17, TOP = 3, PAD = 4;
  const n = Math.max(2, days.length);
  const max = Math.max(0, ...days.map(d => d.value));
  const xOf = i => PAD + (i * (W - PAD * 2)) / (n - 1);
  const yOf = v => BASE - (BASE - TOP) * (max ? v / max : 0);
  let areaD = '';
  let lineD = '';
  let dot = '';
  if (!max) {
    lineD = `M0,${BASE}L${W},${BASE}`;
  } else {
    const pts = days.map((d, i) => [xOf(i), yOf(d.value)]);
    lineD = pts.map((p, i) => {
      if (i === 0) return `M${p[0].toFixed(2)},${p[1].toFixed(2)}`;
      const prev = pts[i - 1];
      const cx = (prev[0] + p[0]) / 2;
      return `C${cx.toFixed(2)},${prev[1].toFixed(2)} ${cx.toFixed(2)},${p[1].toFixed(2)} ${p[0].toFixed(2)},${p[1].toFixed(2)}`;
    }).join('');
    areaD = `${lineD}L${W - PAD},${BASE}L${PAD},${BASE}Z`;
    if (opts.dot) {
      const last = pts[pts.length - 1];
      dot = `<circle class="flow-dash-curve-dot" cx="${last[0].toFixed(2)}" cy="${last[1].toFixed(2)}"></circle>`;
    }
  }
  const plot = h('div', { class: 'flow-dash-curve-plot' },
    h('i', { class: 'flow-dash-curve-guide', 'aria-hidden': 'true' }),
    svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">`
      + `<line class="flow-dash-curve-baseline" x1="0" y1="${BASE}" x2="${W}" y2="${BASE}"></line>`
      + (areaD ? `<path class="flow-dash-curve-area" d="${areaD}"></path>` : '')
      + `<path class="flow-dash-curve-line${max ? '' : ' is-flat'}" d="${lineD}"></path>`
      + dot + '</svg>'));
  const ends = h('div', { class: 'flow-dash-curve-ends' },
    h('span', { text: shortMD(new Date(days[0].date + 'T12:00:00')) }),
    h('span', { text: shortMD(new Date(days[days.length - 1].date + 'T12:00:00')) }));
  return h('div', { class: 'flow-dash-curve is-hoverable' }, plot, ends);
}

function metricCard(opts) {
  const body = opts.body || null;
  const card = h('div', { class: 'flow-card is-section is-compact flow-dash-metric' + (opts.sleep ? ' is-sleep' : ''), 'data-flow-dash-metric': opts.key || '' },
    h('div', { class: 'flow-dash-metric-head' },
      h('div', { class: 'flow-dash-metric-label', text: opts.label }),
      helpIcon(opts.label, opts.desc)),
    h('div', { class: 'flow-dash-metric-line' }, opts.value),
    opts.foot,
    body ? body : null);
  return card;
}

/** 按排名给 4 档热度：前 1/4 → heat-4，依次递减。 */
function rankTone(index, total) {
  const quarter = Math.max(1, Math.ceil(total / 4));
  if (index < quarter) return 4;
  if (index < quarter * 2) return 3;
  if (index < quarter * 3) return 2;
  return 1;
}

const SEGMENTS = [
  ['Note', 4, '笔记'],
  ['Task', 3, '任务'],
  ['Project', 2, '项目'],
  ['Info', 1, '剪藏'],
];

function areaLegend() {
  const items = [['is-notes', '笔记'], ['is-tasks', '任务'], ['is-projects', '项目'], ['is-captures', '剪藏']];
  return h('div', { class: 'flow-area-chart-legend', 'aria-hidden': 'true' },
    items.map(([cls, label]) => h('span', { class: `flow-dash-muted flow-area-chart-legend-item ${cls}` },
      h('i', { 'aria-hidden': 'true' }), h('span', { text: label }))));
}

// ---------------------------------------------------------------------------
// cards
// ---------------------------------------------------------------------------
function stackCard(ctx, stats) {
  const maxLinked = Math.max(1, ...stats.map(s => s.linked));
  const rows = stats.map(s => {
    const segs = SEGMENTS
      .filter(([t]) => s.byType[t] > 0)
      .map(([t, heat, label]) => {
        const count = s.byType[t];
        const len = String(count).length;
        return h('div', {
          class: `flow-bar-seg is-heat-${heat}`,
          title: `${s.name} · ${label} ${count}`,
          style: { '--flow-bar-seg-flex': String(count) },
        }, h('span', { class: `flow-bar-seg-label is-len-${Math.min(4, len)}`, text: String(count) }));
      });
    const w = ((s.linked / maxLinked) * 100).toFixed(1);
    return h('div', {
      class: 'flow-area-stack-row is-clickable', role: 'button', tabindex: '0',
      title: s.name, 'aria-label': `打开领域 ${s.name}`,
      onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(s.path),
    },
      h('div', { class: 'flow-area-stack-name', text: s.name }),
      h('div', {
        class: 'flow-bar-stack is-thick flow-area-stack-bar', role: 'img',
        'aria-label': `${s.name}：笔记 ${s.byType.Note}、任务 ${s.byType.Task}、项目 ${s.byType.Project}、剪藏 ${s.byType.Info}，共 ${s.linked} 条`,
        style: { '--flow-bar-stack-w': w + '%' },
      }, segs),
      h('div', { class: 'flow-area-stack-total', text: String(s.linked) }));
  });
  const side = h('div', { class: 'flow-dash-card-side' }, areaLegend(), helpIcon('关联构成', DESCS.stack));
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-area-card flow-area-stack-card' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '关联构成' }),
    h('div', { class: 'flow-dash-card-subtitle' }),
    side,
    h('div', { class: 'flow-area-stack-list' }, rows));
}

function quadrantCard(ctx, stats) {
  // demo 会按容器实测宽度生成 viewBox：手机 308×320、桌面 640×420。
  const mobile = !!(ctx && ctx.mobile);
  const W = mobile ? 308 : 640;
  const H = mobile ? 320 : 420;
  const padL = 40, padT = 30, padR = 12, padB = 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const points = stats.map(s => ({
    name: s.name,
    path: s.path,
    sed: s.byType.Note + s.byType.Info,
    exe: s.byType.Task + s.byType.Project,
    total: s.linked,
    byType: s.byType,
  }));
  const maxVal = Math.max(1, ...points.map(p => Math.max(p.sed, p.exe)));
  const step = [10, 20, 50, 100, 200, 500, 1000].find(v => v * 3 >= maxVal) || 1000;
  const axisMax = step * 3; // 0 / step / 2step / 3step 统一刻度（如 0/50/100/150）
  const xOf = v => padL + Math.sqrt(Math.max(0, Math.min(axisMax, v)) / axisMax) * plotW;
  const yOf = v => padT + plotH - Math.sqrt(Math.max(0, Math.min(axisMax, v)) / axisMax) * plotH;
  const dividerX = xOf(axisMax / 2);
  const dividerY = yOf(axisMax / 2);
  const maxTotal = Math.max(1, ...points.map(p => p.total));
  const tickValue = i => step * i;

  const ticks = [];
  for (let i = 0; i <= 3; i++) {
    const v = tickValue(i);
    const anchor = i === 0 ? 'end' : i === 3 ? 'end' : 'middle';
    ticks.push(`<text x="${xOf(v).toFixed(2)}" y="${(H - 16).toFixed(2)}" class="flow-area-quadrant-tick" text-anchor="${anchor}">${v}</text>`);
    // y 轴 0 与 x 轴 0 在左下角重合，只留 x 轴那一个（demo 同样不画 y 轴 0）。
    if (v > 0) ticks.push(`<text x="${(padL - 6).toFixed(2)}" y="${(yOf(v) + 4).toFixed(2)}" class="flow-area-quadrant-tick" text-anchor="end">${v}</text>`);
  }

  // 点的半径 ∝ sqrt(关联数)；名字放圆点外侧，同一侧按 y 排序后防重叠。
  const rightEdge = padL + plotW - 6;
  const dots = points.map(p => {
    const hot = p.sed >= axisMax / 2 && p.exe >= axisMax / 2;
    const r = 8 + 6 * Math.sqrt(p.total / maxTotal);
    const cx = xOf(p.sed);
    const cy = yOf(p.exe);
    const side = cx + r + 6 + 100 > rightEdge ? 'left' : 'right';
    return { p, hot, r, cx, cy, side };
  });
  const LABEL_GAP = 13;
  const MAX_PUSH = 18;
  for (const side of ['left', 'right']) {
    const group = dots.filter(d => d.side === side).sort((a, b) => a.cy - b.cy);
    let minY = -Infinity;
    for (const d of group) {
      const wanted = d.cy + 3;
      if (wanted >= minY + LABEL_GAP) {
        d.labelY = wanted;
        minY = wanted;
      } else if (minY + LABEL_GAP - wanted <= MAX_PUSH) {
        d.labelY = minY + LABEL_GAP;
        minY = d.labelY;
      } else {
        d.labelY = null; // 太挤就不画，靠圆点 title/aria 兜底（与 demo 一致）
      }
    }
  }
  const dotsMarkup = dots.map(d => {
    const labelX = d.side === 'left' ? d.cx - d.r - 6 : d.cx + d.r + 6;
    const anchor = d.side === 'left' ? 'end' : 'start';
    const bt = d.p.byType || {};
    const aria = `${d.p.name} · 笔记 ${bt.Note || 0} · 任务 ${bt.Task || 0} · 项目 ${bt.Project || 0}（行动分 ${d.p.exe}）`;
    const circle = `<circle class="flow-area-quadrant-dot${d.hot ? ' is-hot' : ''}" cx="${d.cx.toFixed(2)}" cy="${d.cy.toFixed(2)}" r="${d.r.toFixed(2)}" role="button" tabindex="0" aria-label="${ESC(aria)}"><title>${ESC(aria)}</title></circle>`;
    if (d.labelY == null) return circle;
    return circle + `<text x="${labelX.toFixed(2)}" y="${d.labelY.toFixed(2)}" text-anchor="${anchor}" class="flow-area-quadrant-label" style="pointer-events:none;">${ESC(d.p.name)}</text>`;
  }).join('');

  const corner = (x, y, anchor, text) => `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="${anchor}" class="flow-area-quadrant-name">${text}</text>`;
  const corners = [
    corner(padL + 8, padT + 17, 'start', '沉淀少/执行多'),
    corner(padL + plotW - 8, padT + 17, 'end', '沉淀多/执行多'),
    corner(padL + 8, padT + plotH - 9, 'start', '沉淀少/执行少'),
    corner(padL + plotW - 8, padT + plotH - 9, 'end', '沉淀多/执行少'),
  ].join('');

  const svgMarkup = `<svg class="flow-area-quadrant-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="领域四象限：横轴经验沉淀，纵轴行动执行">`
    + `<rect class="flow-area-quadrant-frame" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"></rect>`
    + `<line class="flow-area-quadrant-divider" x1="${dividerX.toFixed(2)}" y1="${padT}" x2="${dividerX.toFixed(2)}" y2="${padT + plotH}"></line>`
    + `<line class="flow-area-quadrant-divider" x1="${padL}" y1="${dividerY.toFixed(2)}" x2="${padL + plotW}" y2="${dividerY.toFixed(2)}"></line>`
    + ticks.join('')
    + `<text x="${(padL + plotW).toFixed(2)}" y="${(H - 4).toFixed(2)}" class="flow-area-quadrant-axis" text-anchor="end">经验沉淀 →</text>`
    + `<text x="${padL}" y="${(padT - 13).toFixed(2)}" class="flow-area-quadrant-axis">↑ 行动执行</text>`
    + corners + dotsMarkup + '</svg>';

  const legend = h('div', { class: 'flow-area-chart-legend', 'aria-hidden': 'true' },
    h('span', { class: 'flow-dash-muted flow-area-quadrant-legend-item is-hot' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: '沉淀多/执行多' })),
    h('span', { class: 'flow-dash-muted flow-area-quadrant-legend-item is-rest' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: '其他' })));

  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-area-card flow-area-quadrant-card' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '领域四象限' }),
    h('div', { class: 'flow-dash-card-subtitle' }),
    h('div', { class: 'flow-dash-card-side' }, legend, helpIcon('领域四象限', DESCS.quadrant)),
    h('div', { class: 'flow-area-quadrant-plot', style: 'position: relative;' }, svg(svgMarkup)));
}

function shareCard(ctx, stats, totalLinked) {
  const sorted = [...stats].sort((a, b) => b.linked - a.linked || a.name.localeCompare(b.name));
  const total = Math.max(1, totalLinked);
  const strip = h('div', { class: 'flow-bar-stack is-thick flow-area-share-strip', 'aria-hidden': 'true' },
    sorted.map((s, i) => h('div', {
      class: `flow-bar-seg is-heat-${rankTone(i, sorted.length)}`,
      title: `${s.name} ${s.linked}（${fmtPct((s.linked / total) * 100)}%）`,
      style: { '--flow-bar-seg-flex': String(Math.max(1, s.linked)) },
    })));
  const list = h('div', { class: 'flow-area-share-list' },
    sorted.map((s, i) => {
      const pct = (s.linked / total) * 100;
      const value = `${s.linked} · ${fmtPct(pct)}%`;
      return h('div', {
        class: 'flow-area-share-item', title: `${s.name} ${s.linked} · ${fmtPct(pct)}%`,
        onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(s.path),
      },
        h('i', { class: `flow-heat-cell is-heat-${rankTone(i, sorted.length)} flow-area-share-dot`, 'aria-hidden': 'true' }),
        h('span', { class: 'flow-area-share-name', text: s.name }),
        h('span', { class: 'flow-area-share-value', text: value }));
    }));
  const share4 = sorted.slice(0, 4).reduce((a, s) => a + s.linked, 0);
  const top4Pct = totalLinked ? Math.round((share4 / totalLinked) * 100) : 0;
  const desc = `${DESCS.share}\n现在前 4 个领域合计占 ${top4Pct}%。`;
  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-area-card flow-area-share-card' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '关联占比' }),
    h('div', { class: 'flow-dash-card-subtitle' }),
    h('div', { class: 'flow-dash-card-side' }, helpIcon('关联占比', desc)),
    strip, list);
}

function sleepCard(ctx, stats, archivedStats) {
  const sorted = stats.filter(s => !s.archived && s.linked > 0).sort((a, b) => b.dormantDays - a.dormantDays);
  const dormant = sorted.filter(s => s.dormantDays > CHART_LINK_DAYS);
  const positive = sorted.filter(s => s.dormantDays > 0);
  const rows = (dormant.length ? dormant : positive.length ? positive : sorted).slice(0, 2);
  const sleepRows = rows.length ? h('div', { class: 'flow-area-sleep-list' },
    rows.map(s => h('div', {
      class: 'flow-area-sleep-row is-clickable', role: 'button', tabindex: '0',
      title: `打开 ${s.name}`, 'aria-label': `${s.name}，${s.dormantDays} 天未动`,
      onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(s.path),
    },
      h('div', { class: 'flow-area-sleep-name', text: s.name }),
      h('div', { class: 'flow-area-sleep-age', 'aria-hidden': 'true' },
        h('div', { class: 'flow-bar-track is-mid flow-area-sleep-track' },
          h('div', { class: 'flow-bar-fill is-fill flow-area-sleep-fill', style: { '--flow-area-sleep-w': Math.min(100, (s.dormantDays / SLEEP_SCALE_DAYS) * 100).toFixed(1) + '%' } })),
        h('span', { class: 'flow-area-sleep-mark', style: { '--flow-area-sleep-at': '50%' } })),
      h('div', { class: 'flow-area-sleep-days' }, h('b', { text: String(s.dormantDays) }), h('span', { text: s.dormantDays > 0 ? ' 天未动' : ' 今天有更新' })))),
    h('div', { class: 'flow-area-sleep-axis', 'aria-hidden': 'true' },
      h('div'), h('div', { class: 'flow-area-sleep-scale' }, h('span', { style: { '--flow-area-sleep-at': '50%' }, text: '30 天' })), h('div')))
    : h('div', { class: 'flow-dash-muted', style: 'margin-top: var(--flow-space-group, 12px);' }, h('span', { text: '暂无关聯領域' }));

  const toggle = h('span', { class: 'flow-area-archived-toggle', text: '展开' });
  const list = h('div', { class: 'flow-area-archived-list' },
    archivedStats.length
      ? archivedStats.map(s => h('div', { class: 'flow-area-archived-row' },
        h('button', {
          type: 'button', class: 'flow-area-archived-name', 'aria-label': `打开领域 ${s.name}`, text: s.name,
          onClick: () => ctx.actions && ctx.actions.openPath && ctx.actions.openPath(s.path),
        }),
        h('span', { class: 'flow-area-archived-counts', text: `笔记 ${s.byType.Note} · 任务 ${s.byType.Task} · 项目 ${s.byType.Project} · 剪藏 ${s.byType.Info}` })))
      : h('div', { class: 'flow-dash-card-subtitle', text: '暂无已归档领域' }));
  const details = h('details', { class: 'flow-area-archived' },
    h('summary', { class: 'flow-area-archived-summary' }, h('span', { text: '已归档领域' }), toggle),
    list);
  details.addEventListener('toggle', () => { toggle.textContent = details.open ? '收起' : '展开'; });

  return h('div', { class: 'flow-card is-section flow-core-report-section flow-dash-card flow-area-card flow-area-status-card' },
    h('div', { class: 'flow-core-report-section-title flow-dash-card-title flow-title-3', text: '沉睡与归档' }),
    h('div', { class: 'flow-dash-card-subtitle' }),
    h('div', { class: 'flow-dash-card-side' }, helpIcon('沉睡与归档', DESCS.sleep)),
    sleepRows, details);
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------
function render(root, ctx) {
  track('view:report:areas');
  root.textContent = '';
  if (!ctx.state) ctx.state = {};
  HELP_CTX = ctx;

  const stats = areaStats(ctx);
  const archivedStats = stats.filter(s => s.archived);
  const live = stats.filter(s => !s.archived);
  const totalLinked = live.reduce((a, s) => a + s.linked, 0);
  const charts = live.filter(s => s.linked > 0);
  const recentTotal = live.reduce((a, s) => a + s.recent, 0);
  const activeStats = live.filter(s => s.dormantDays <= CHART_LINK_DAYS);
  const activeCount = activeStats.length;
  const inactiveCount = Math.max(0, live.length - activeCount);
  const recentDays = daySeries(
    live.reduce((m, s) => { for (const d of s.daily) if (d.value) m.set(d.date, (m.get(d.date) || 0) + d.value); return m; }, new Map()),
    ctx.now instanceof Date ? ctx.now : new Date(), CHART_LINK_DAYS);

  const page = h('div', { class: 'flow-dash-page flow-area-dash' });
  page.appendChild(h('div', { class: 'flow-dash-head' },
    h('div', { class: 'flow-dash-card-subtitle', text: `${live.length} 个领域 · 共 ${fmtNum(totalLinked)} 条关联 · 已归档 ${archivedStats.length} 个` }),
    h('div', { class: 'flow-dash-card-side' })));

  if (!stats.length) {
    page.appendChild(h('div', { class: 'flow-empty' },
      h('strong', { text: '还没有领域' }),
      h('p', { text: '在「领域」目录下建立领域笔记后，这里会汇总各领域的关联构成与活跃情况。' })));
    root.appendChild(page);
    return;
  }

  // 4 张度量卡 ---------------------------------------------------------------
  const top = [...live].sort((a, b) => b.recent - a.recent || b.linked - a.linked || a.name.localeCompare(b.name))[0];
  const recentAll = Math.max(1, live.reduce((a, s) => a + s.recent, 0));
  const topRecentPct = top ? Math.round((top.recent / recentAll) * 100) : 0;
  const sleepPool = live.filter(s => s.linked > 0);
  const sleep = [...(sleepPool.length ? sleepPool : live)].sort((a, b) => b.dormantDays - a.dormantDays || b.linked - a.linked)[0]
    || [...stats].sort((a, b) => b.dormantDays - a.dormantDays)[0];

  const cards = [
    metricCard({
      key: 'area-top-related', label: '关联最多', desc: DESCS.top, icon: ICONS.trophy,
      value: top
        ? h('div', { class: 'flow-dash-metric-value is-text is-wrap-2', title: top.name, text: top.name })
        : h('div', { class: 'flow-dash-metric-value is-empty', text: '—' }),
      foot: h('div', { class: 'flow-dash-metric-foot' }, h('span', { text: `占近 ${CHART_LINK_DAYS} 天新增的 ${topRecentPct}%` })),
      body: h('div', { class: 'flow-dash-ratio' }, tickBar(top ? top.recent / recentAll : 0),
        ratioTail('本领域 ' + (top ? top.recent : 0), '其他 ' + Math.max(0, recentTotal - (top ? top.recent : 0)))),
    }),
    metricCard({
      key: 'area-idle', label: '最久闲置', desc: DESCS.idle, icon: ICONS.hourglass, sleep: true,
      value: h('div', { class: 'flow-dash-metric-value is-text', title: sleep ? sleep.name : '', text: sleep ? sleep.name : '—' }),
      foot: h('div', { class: 'flow-dash-metric-foot flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest', text: sleep ? (sleep.dormantDays > 0 ? `已闲置 ${sleep.dormantDays} 天` : '今天有更新') : '暂无关联' })),
      body: sleep ? miniCurve(sleep.daily, {}) : null,
    }),
    metricCard({
      key: 'area-coverage', label: '活跃领域', desc: DESCS.coverage, icon: ICONS.layers,
      value: metricValue(activeCount, '个'),
      foot: h('div', { class: 'flow-dash-metric-foot' }, h('span', { text: `活跃占比 ${live.length ? Math.round((activeCount / live.length) * 100) : 0}%` })),
      body: h('div', { class: 'flow-dash-ratio' }, tickBar(live.length ? activeCount / live.length : 0),
        ratioTail('活跃 ' + activeCount, '未活跃 ' + inactiveCount)),
    }),
    metricCard({
      key: 'area-recent', label: '近期关联', desc: DESCS.recent, icon: ICONS.link,
      value: metricValue(recentTotal, '条'),
      foot: h('div', { class: 'flow-dash-metric-foot flow-dash-readout' },
        h('span', { class: 'flow-dash-readout-rest', text: `近 ${CHART_LINK_DAYS} 天每天新增` })),
      body: miniCurve(recentDays, { dot: true }),
    }),
  ];
  page.appendChild(h('div', { class: 'flow-dash-metrics is-4 flow-area-metrics' }, cards));

  if (charts.length) {
    page.appendChild(stackCard(ctx, charts));
    page.appendChild(quadrantCard(ctx, charts));
    page.appendChild(shareCard(ctx, charts, totalLinked));
  } else {
    page.appendChild(h('div', { class: 'flow-card is-section flow-empty' },
      h('strong', { text: '还没有关联数据' }),
      h('p', { text: '给笔记、任务、项目或剪藏填上「关联领域」后，这里会显示各领域的关联构成。' })));
  }
  page.appendChild(sleepCard(ctx, stats, archivedStats));

  root.appendChild(page);
}

module.exports = { render };
