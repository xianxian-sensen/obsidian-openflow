'use strict';
/*
 * src/ui/color.js
 *
 * 1:1 port of the demo's theme palette derivation (FLO.W "主题色" system).
 * The demo sets these CSS custom properties inline on the view root; the plugin
 * CSS in src/styles/imported.css consumes them. Keeping the exact same math is
 * what makes the accent/heatmap colours match the demo byte for byte.
 */
const PRESETS = require('./presets.json');

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapHue = h => ((h % 360) + 360) % 360;
const srgbToLin = v => { const t = v / 255; return t <= 0.04045 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4; };
const luminance = rgbStr => { const [r, g, b] = rgbStr.split(',').map(Number).map(srgbToLin); return (r || 0) * 0.2126 + (g || 0) * 0.7152 + (b || 0) * 0.0722; };
const contrast = (a, b) => { const l1 = luminance(a), l2 = luminance(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };

const oklabFromRgb = rgbStr => {
  const [r, g, b] = rgbStr.split(',').map(Number).map(srgbToLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
};
const oklabToLinear = ([L, a, b]) => {
  const l = a * Math.cos(b), s = a * Math.sin(b);
  const l1 = (L + 0.3963377774 * l + 0.2158037573 * s) ** 3;
  const m1 = (L - 0.1055613458 * l - 0.0638541728 * s) ** 3;
  const s1 = (L - 0.0894841775 * l - 1.291485548 * s) ** 3;
  return [
    4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
    -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
    -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614691 * s1,
  ];
};
const hex2 = v => Math.round(255 * clamp(v, 0, 1)).toString(16).padStart(2, '0');
const oklabToHex = lab => {
  const [l, m, s] = oklabToLinear(lab);
  const to = v => hex2(v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
  return `#${to(l)}${to(m)}${to(s)}`;
};
const clampToGamut = ([L, a, b]) => {
  const fits = v => oklabToLinear([L, v, b]).every(x => x >= -1e-4 && x <= 1.0001);
  let chroma = a;
  if (!fits(a)) {
    let lo = 0, hi = a;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    chroma = lo;
  }
  return oklabToHex([L, chroma, b]);
};
const rgbStrToCsv = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');
const normalizeHex = input => {
  if (typeof input !== 'string') return;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return;
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? h.split('').map(c => c + c).join('') : h}`;
};
const parseColor = (value, doc) => {
  const hex = normalizeHex(value);
  if (hex) return hex;
  const raw = String(value || '').trim();
  if (!raw) return;
  try {
    const probe = doc.createElement('span');
    probe.style.color = raw;
    if (!probe.style.color) return;
    const canvas = doc.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.fillStyle = raw; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = Array.from(ctx.getImageData(0, 0, 1, 1).data);
    if (a !== 255) return;
    return `#${[r, g, b].map(v => (v || 0).toString(16).padStart(2, '0')).join('')}`;
  } catch (_) { return; }
};
const ensureContrast = (start, target, minRatio, step) => {
  let [L, a, b] = start;
  let l = L;
  let current = clampToGamut([l, a, b]);
  for (let i = 0; i < 220 && contrast(rgbStrToCsv(current), target) < minRatio && l > 0 && l < 1; i++) {
    l = clamp(l + 0.005 * step, 0, 1);
    current = clampToGamut([l, a, b]);
  }
  return current;
};
const customTheme = (input, doc) => {
  const hex = parseColor(input, doc) || '#2f9e8f';
  const rgb = rgbStrToCsv(hex);
  const lab = oklabFromRgb(rgb);
  const textHex = ensureContrast(lab, '255,255,255', 4.5, -1);
  const L = Math.min(0.72, Math.max(0.2, lab[0]));
  const mainHex = L === lab[0] ? hex : clampToGamut([L, lab[1], lab[2]]);
  const heat = [
    clampToGamut([0.965, 0.25 * lab[1], lab[2]]),
    clampToGamut([0.9, 0.5 * lab[1], lab[2]]),
    ensureContrast([Math.max(lab[0], 0.78), 0.9 * lab[1], lab[2]], '30,30,30', 4.5, 1),
    mainHex,
  ];
  const theme = { id: 'custom', label: '自定义', rgb, textRgb: rgbStrToCsv(textHex), heatmap: heat, hex };
  if (contrast(rgb, '30,30,30') < 2.5) theme.darkRgb = rgbStrToCsv(heat[2]);
  return theme;
};
const heatRamp = hex => {
  const [L, a, b] = oklabFromRgb(rgbStrToCsv(hex));
  const light = [0.3, 0.55, 0.8].map((f, i) => clampToGamut([0.92 + (L - 0.92) * i / 3, a * f, b]));
  light.push(hex.toLowerCase());
  const sat = Math.min(a, 0.2);
  const dark = [[0.48, 0.5], [0.6, 0.75], [0.71, 0.95], [0.82, 1.1]].map(([l, f]) => clampToGamut([l, sat * f, b]));
  return { light, dark };
};
const isLight = rgbStr => {
  const l = luminance(rgbStr);
  const ratio = v => (Math.max(l, v) + 0.05) / (Math.min(l, v) + 0.05);
  return ratio(1) >= ratio(luminance('26,26,26'));
};
const onColor = rgbStr => {
  if (isLight(rgbStr)) return '#ffffff';
  const [, a, b] = oklabFromRgb(rgbStr);
  return oklabToHex([0.19, Math.min(a, 0.025), b]);
};
const onHeat = hex => {
  const rgb = rgbStrToCsv(hex);
  const [, a, b] = oklabFromRgb(rgb);
  const dark = oklabToHex([0.19, Math.min(a, 0.025), b]);
  const ratio = v => { const c = luminance(rgbStrToCsv(v)); return (Math.max(luminance(rgb), c) + 0.05) / (Math.min(luminance(rgb), c) + 0.05); };
  return ratio('#ffffff') >= ratio(dark) ? '#ffffff' : dark;
};
const hslToRgb = ({ h, s, l }) => {
  const sat = s / 100, lig = l / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const seg = h / 60;
  const [r, g, b] = seg < 1 ? [c, x, 0] : seg < 2 ? [x, c, 0] : seg < 3 ? [0, c, x] : seg < 4 ? [0, x, c] : seg < 5 ? [x, 0, c] : [c, 0, x];
  const m = lig - c / 2;
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
};
const rgbToCsv = rgb => rgb.map(v => Math.round(v)).join(',');
const csvToHex = csv => '#' + csv.split(',').map(v => Number(v.trim()).toString(16).padStart(2, '0')).join('');
const rgbToHex = rgb => '#' + rgb.map(v => hex2(clamp(v, 0, 255) / 255)).join('');
const hexAlpha = (rgb, alpha) => `${csvToHex(rgbStrToCsv(rgb))}${hex2(clamp(alpha, 0, 1))}`;
const csvAlpha = (hex, alpha) => hex + hex2(clamp(alpha, 0, 1));

// The five accent tones: [hueShift, saturationScale, lightnessShift]
const TONES = [
  { hue: 0, saturation: 1, lightness: 0 },
  { hue: -14, saturation: 0.92, lightness: 10 },
  { hue: 16, saturation: 0.85, lightness: -4 },
  { hue: 26, saturation: 0.72, lightness: 14 },
  { hue: -26, saturation: 0.62, lightness: -12 },
];
const SOFT_ALPHA = [0.12, 0.12, 0.11, 0.12, 0.13];
const FILL_ALPHA = [0.2, 0.16, 0.14, 0.13, 0.13];
const OBSIDIAN_HSL = { h: 258, s: 88, l: 66 };
const DARK_TARGET = '30,30,30';

const obsidianTheme = (isDark) => {
  const base = hslToRgb(OBSIDIAN_HSL);
  const ramp = [0.1, 0.3, 0.6, 1].map(f => csvAlpha(rgbToHex(base.map(v => 255 + (v - 255) * f)), 1).slice(0, 7));
  const rgb = rgbToCsv(base);
  return { id: 'obsidian', label: '使用 Obsidian 主题色', rgb, textRgb: rgb, heatmap: ramp, isDark };
};

const resolveTheme = (themeId, opts = {}) => {
  const doc = opts.document || (typeof document !== 'undefined' ? document : null);
  let theme;
  if (themeId === 'obsidian') theme = obsidianTheme(!!opts.dark);
  else if (themeId === 'custom') theme = customTheme(opts.customColor || '#2f9e8f', doc);
  else theme = PRESETS.find(p => p.id === themeId) || PRESETS.find(p => p.id === 'mint');
  if (opts.dark && theme.darkRgb) theme = { ...theme, rgb: theme.darkRgb };
  return theme;
};

/** Compute the full CSS custom property map the plugin views expect. */
const themeVars = (themeId, opts = {}) => {
  const theme = typeof themeId === 'object' && themeId.rgb ? themeId : resolveTheme(themeId, opts);
  const isDark = !!opts.dark;
  const rgbNums = theme.rgb.split(',').map(v => clamp(Number(v.trim()) || 0, 0, 255));
  const [h, s, l] = (() => {
    const [r, g, b] = rgbNums.map(v => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const light = (max + min) / 2;
    if (d === 0) return [0, 0, light * 100];
    const sat = d / (1 - Math.abs(2 * light - 1));
    const hue = wrapHue(60 * (max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4));
    return [hue, sat * 100, light * 100];
  })();
  const tones = TONES.map(t => hslToRgb({ h: wrapHue(h + t.hue), s: clamp(s * t.saturation, 16, 78), l: clamp(l + t.lightness, 28, 80) }));
  const ramp = heatRamp(theme.heatmap[3]);
  const [labL, labA, labB] = oklabFromRgb(theme.rgb);
  const dir = isLight(theme.rgb) ? -1 : 1;
  const hover = oklabToHex([labL + 0.04 * dir, labA, labB]);
  const active = oklabToHex([labL + 0.055 * dir, labA, labB]);
  const accentSolidCsv = isDark ? theme.rgb : theme.textRgb;
  const accentSolid = `rgb(${accentSolidCsv})`;
  const onAccentSolid = contrast(accentSolidCsv, '16,35,27') >= contrast(accentSolidCsv, '255,255,255') ? '#10231b' : '#ffffff';
  const accentText = isDark ? `rgb(${theme.rgb})` : `rgb(${theme.textRgb})`;
  const vars = {
    '--flow-report-theme-rgb': theme.rgb,
    '--flow-report-theme-text-rgb': theme.textRgb,
    '--flow-report-swatch-rgb': theme.rgb,
    '--flow-report-accent-base': rgbToHex(tones[0]),
    '--flow-report-accent-prototype': rgbToHex(tones[0]),
    '--flow-report-accent-soft': hexAlpha(rgbToHex(tones[0]), SOFT_ALPHA[0]),
    '--flow-report-accent-line': rgbToHex(tones[2]),
    '--flow-report-accent-strong': rgbToHex(tones[4]),
    '--flow-report-accent-text': `rgb(${theme.textRgb})`,
    '--flow-accent-source': `rgb(${theme.textRgb})`,
    '--flow-accent-base-source': theme.rgb,
    '--flow-primary-source': `rgb(${theme.rgb})`,
    '--flow-on-primary-source': onColor(theme.rgb),
    '--flow-primary-hover-source': hover,
    '--flow-primary-active-source': active,
    '--flow-accent-bright-source': isDark ? `rgb(${theme.rgb})` : theme.heatmap[2],
    '--flow-accent-strong-source': theme.heatmap[3],
    '--flow-accent-tint-source': theme.heatmap[0],
    '--flow-accent-surface-source': isDark ? `color-mix(in srgb, rgb(${theme.rgb}) 18%, transparent)` : theme.heatmap[0],
    '--flow-accent-text-source': accentText,
    '--flow-accent-solid-source': accentSolid,
    '--flow-on-accent-solid-source': onAccentSolid,
    '--flow-accent-solid-hover-source': `color-mix(in srgb, ${accentSolid} 88%, ${onAccentSolid})`,
    '--interactive-accent': `rgb(${theme.textRgb})`,
    '--interactive-accent-hover': `rgb(${theme.textRgb})`,
  };
  if (isDark) vars['--flow-on-accent-source'] = luminance(theme.rgb) > 0.179 ? '#000000' : '#ffffff';
  if (theme.id === 'custom') vars['--flow-on-accent-source'] = onColor(theme.rgb);
  ramp.light.forEach((hex, i) => {
    vars[`--flow-heat-light-${i + 1}-source`] = hex;
    vars[`--flow-on-heat-light-${i + 1}-source`] = onHeat(hex);
  });
  ramp.dark.forEach((hex, i) => {
    vars[`--flow-heat-dark-${i + 1}-source`] = hex;
    vars[`--flow-on-heat-dark-${i + 1}-source`] = onHeat(hex);
  });
  tones.forEach((rgb, i) => {
    vars[`--flow-report-tone-${i + 1}-rgb`] = rgbToCsv(rgb);
    vars[`--flow-report-tone-${i + 1}`] = rgbToHex(rgb);
    vars[`--flow-report-tone-${i + 1}-soft`] = hexAlpha(rgbToHex(rgb), SOFT_ALPHA[i]);
    vars[`--flow-report-tone-${i + 1}-fill`] = hexAlpha(rgbToHex(rgb), FILL_ALPHA[i]);
    vars[`--flow-ring-tone-${i + 1}`] = rgbToHex(rgb);
  });
  theme.heatmap.forEach((hex, i) => { vars[`--flow-heatmap-level-${i + 1}`] = hex; });
  return { vars, theme };
};

module.exports = { PRESETS, themeVars, resolveTheme, normalizeHex, parseColor, luminance, contrast };
