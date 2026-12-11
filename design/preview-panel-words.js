'use strict';
const fs=require('fs'), path=require('path');
const { JSDOM } = require('jsdom');
const ROOT='/root/workspace/openflow';
const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'app://obsidian.md/index.html', pretendToBeVisual: true });
global.window=dom.window; global.document=dom.window.document;
for (const name of ['Node','Element','HTMLElement','SVGElement','DocumentFragment','Event','CustomEvent','MouseEvent','KeyboardEvent','getComputedStyle','requestAnimationFrame']) if (name in dom.window) global[name]=dom.window[name];
global.window.matchMedia = global.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
const { makeCtx } = require(path.join(ROOT,'design/sample.js'));
const ctx = makeCtx({ mobile: true, dark: false });
ctx.current = { path: '笔记/写作/测试.md', name: '20261122 - 完成写作工作流专栏第 3 篇初稿', type: 'Note', words: 1247 };
ctx.state = { tab: 'creation', creationMode: 'words' };
ctx.tab = 'creation';
const host = document.getElementById('root');
host.style.width='390px'; host.style.height='844px'; host.style.overflow='hidden';
const root = document.createElement('div'); root.style.width='100%'; root.style.height='100%'; host.appendChild(root);
const mod = require(path.join(ROOT,'src/views/panel.js'));
Promise.resolve(mod.render(root, ctx, { tab: 'creation' })).then(()=>{
  const css=['imported.css','shell.css'].map(f=>fs.readFileSync(path.join(ROOT,'src/styles',f),'utf8')).join('\n');
  const shim=`html,body{margin:0;padding:0;height:100%;background:#e9e9ea;font-family:-apple-system,"Noto Sans","PingFang SC",sans-serif}
  button{font:inherit;color:inherit;background:transparent;border:0;padding:0;cursor:pointer;text-align:center} #root{margin:0 auto;position:relative}`;
  fs.writeFileSync('/root/workspace/openflow/design/preview/panel-words.html',
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>${shim}</style></head><body>${root.outerHTML}</body></html>`);
  console.log('written');
}).catch(e=>{console.error(e);process.exit(1)});
