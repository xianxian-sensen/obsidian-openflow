// Build a static preview page: demo-captured plugin DOM + extracted plugin CSS.
const fs=require('fs'),path=require('path');
const D=__dirname;
const css=fs.readFileSync(path.join(D,'css/plugin-extracted.css'),'utf8');
const report=fs.readFileSync(path.join(D,'dom/desktop-report.html'),'utf8');
const action=fs.readFileSync(path.join(D,'dom/desktop-action.html'),'utf8');
const panel=fs.readFileSync(path.join(D,'dom/desktop-panel.html'),'utf8');
const shim=`
:root{
 --font-ui-smaller:12px;--font-ui-small:13px;--font-ui-medium:15px;--font-ui-large:20px;
 --text-faint:#a8a8a8;--text-muted:#6b6b6b;--text-normal:#222;--text-on-accent:#fff;
 --background-primary:#fff;--background-primary-alt:#fafafa;--background-secondary:#f4f4f5;
 --background-modifier-border:#e5e5e7;--background-modifier-hover:#f0f0f1;--background-modifier-active-hover:#e9e9ea;
 --interactive-normal:#f2f2f3;--interactive-hover:#e8e8ea;--interactive-accent:#4aa479;--interactive-accent-hover:#3f8f68;
 --color-accent:#4aa479;--color-accent-hover:#3f8f68;--color-red:#b33;--color-green:#4e775e;
 --radius-s:4px;--radius-m:8px;--radius-l:12px;--size-4-1:4px;--size-4-2:8px;--size-4-3:12px;--size-4-4:16px;
 --link-color:#4aa479;--icon-size:18px;--icon-stroke:1.5px;
}
body{margin:0;font-family:-apple-system,"Noto Sans","PingFang SC",sans-serif;background:#e9e9ea;color:#222}
.obsidian-sim{width:100%;height:100dvh;display:flex;flex-direction:column;overflow:hidden;background:var(--background-primary)}
.frame{width:390px;height:844px;margin:0 auto;overflow:hidden;background:var(--background-primary);position:relative}
`;
function page(name,body,isMobile){
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css}</style><style>${shim}</style></head><body>
<div class="obsidian-sim ${isMobile?'is-mobile':''}"><div class="frame" id="mount">${body}</div></div>
</body></html>`;
}
fs.writeFileSync(path.join(D,'harness-report.html'),page('report',report,true));
fs.writeFileSync(path.join(D,'harness-action.html'),page('action',action,true));
fs.writeFileSync(path.join(D,'harness-panel.html'),page('panel',panel,true));
console.log('wrote harness pages');
