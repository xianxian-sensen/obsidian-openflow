'use strict';
/*
 * openflow build: bundle src/*.js into a single CommonJS main.js for Obsidian,
 * and concatenate src/styles/*.css into styles.css.
 * obsidian stays external (the host provides it); everything else is bundled.
 */
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const prod = process.argv.includes('--prod');
/* base / panel-add / report-add 只给速记小窗用（已限定在 .flow-quick-modal 下），
 * 放在 imported.css 之后、其余补丁之前，避免被后加的规则覆盖。 */
const STYLE_ORDER = ['imported.css', 'base.css', 'shell.css', 'object-extra.css', 'areas-extra.css', 'report-add.css', 'time-extra.css', 'panel-add.css', 'panel-extra.css', 'action-extra.css', 'river.css', 'management.css', 'search.css', 'capture.css', 'river-panel.css', 'settings.css', 'timeline.css', 'shop.css'];

async function buildScript() {
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'main.js')],
    bundle: true,
    external: ['obsidian'],
    format: 'cjs',
    platform: 'browser',
    target: ['es2018'],
    outfile: path.join(ROOT, 'main.js'),
    sourcemap: prod ? false : 'inline',
    minify: prod,
    legalComments: 'none',
    banner: { js: '/* OpenFlow - local-first knowledge work system. Built from src/. */' },
    logLevel: 'warning',
  });
  console.log(`built main.js${prod ? ' (minified)' : ''}`);
}

function buildStyles() {
  const dir = path.join(ROOT, 'src', 'styles');
  const parts = [];
  for (const name of STYLE_ORDER) {
    const file = path.join(dir, name);
    if (fs.existsSync(file)) parts.push(`/* ===== ${name} ===== */\n` + fs.readFileSync(file, 'utf8'));
  }
  fs.writeFileSync(path.join(ROOT, 'styles.css'), parts.join('\n\n'));
  console.log(`built styles.css (${STYLE_ORDER.join(' + ')})`);
}

(async () => {
  await buildScript();
  buildStyles();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
