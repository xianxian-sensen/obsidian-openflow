'use strict';
/*
 * openflow build: bundle src/*.js into a single CommonJS main.js for Obsidian.
 * obsidian stays external (the host provides it); everything else is bundled.
 */
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const prod = process.argv.includes('--prod');

async function main() {
  const result = await esbuild.build({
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
    logLevel: 'info',
  });
  if (result.errors.length) process.exit(1);
  console.log('built main.js');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
