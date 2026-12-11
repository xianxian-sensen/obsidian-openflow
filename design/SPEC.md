# OpenFlow 1:1 复刻 — 工作说明（给子代理）

目标：按用户提供的 FLO.W 可交互 demo，1:1 复刻 OpenFlow 插件的界面。**视觉以 demo 为准，数据用真实仓库数据。**

## 参考物

- **demo 源站（本地已启动）**：`http://127.0.0.1:8765/`
  - 桌面：`http://127.0.0.1:8765/?view=desktop`
  - 手机：`http://127.0.0.1:8765/?view=mobile`（390x844，手机右上「⋯」→ 底部列表切 FLO.W 行动 / 面板 / 报表）
- 已抓好的 DOM（静态，含所有页签）和截图：
  - `design/dom/desktop-report.html`（报表，7 个 `role=tabpanel` 全在里面）
  - `design/dom/desktop-action.html`、`design/dom/desktop-panel.html`
  - `design/dom/mobile-report-overview.html`、`mobile-action.html`、`mobile-panel.html`
  - `design/shots/*.png`（demo 各页截图，手机 390x844 或桌面 1440x900）
  - 查看某段 DOM：`node scripts/pretty-dom.js design/dom/desktop-report.html <选择器片段> <往前字符数> <总长>`

## 样式

- **插件真实 CSS 已提取**在 `src/styles/imported.css`（来自 demo，原样）。
- 视图根节点必须是：`<div class="obsidian-sim openflow-surface [is-mobile] [theme-dark]" style="--flow-*:...">`，
  里面 `<div class="workspace-leaf-content" data-type="...">` → `<div class="view-content flow-core-report-root ...">`。
  `src/ui/dom.js` 的 `surface(root, ctx, dataType)` 已经做好这件事（含主题色变量）。
- 颜色全部用 CSS 变量，不要在 JS 里硬编码颜色（除非 demo 就是内联样式）。

## 代码约定

- 纯 DOM 渲染，用 `src/ui/dom.js` 的 `h()` / `svg()` / `strokeIcon()`。禁止引入框架。
- 渲染函数签名：`module.exports = { render(rootEl, ctx) }`，每次调用先 `rootEl.empty?.() || (rootEl.textContent='')`。
- `ctx`（见 `design/sample.js` 的 `makeCtx`）：
  - `ctx.records`：所有笔记记录 `{path,name,type,status,noteType,created,modified,words,links,fm,body}`
    `type` ∈ Note/Task/Project/Area/Info；`status` ∈ Todo/Doing/Done/Waiting/Cancel/Archived/''；`noteType` ∈ Log/Ask/Exp/How/Idea/Ref。
  - `ctx.app`：`captures, habits, checks({'habitId|YYYY-MM-DD':{checked}}), focusSessions, wordDaily, activity, favorites, favoriteGroups, drafts, countdowns, recent`
  - `ctx.now`（Date）、`ctx.settings`（`{themeId:'mint', accent, focusMinutes}`）、`ctx.mobile`、`ctx.dark`
  - `ctx.actions`：`openPath(path)`、`openView(name,tab)`、`notify(text)`、`patch(path,fields)`、`refresh()`、`capture(text)`、`complete(path)`、`schedule(path,start,end)`
- 通用计算放 `src/ui/vm.js`（很全，先读它）。
- 图标：从 demo DOM 里复制 `<svg>`（lucide 风），用 `svg('<svg …>…</svg>')`，或 `strokeIcon([{d:'…'}])`。

## 预览与验收

```
node design/preview.js --view report --tab tasks --out design/preview/tasks.html
bash design/shot.sh design/preview/tasks.html design/preview/tasks.png 390 844
```
然后 `read_image` 看截图，和 `design/shots/` 里对应 demo 截图逐块比对：间距、字号、灰阶、圆角、分割线、对齐。
手机端（390 宽）是第一优先，桌面（1440 宽）也要不塌。

## 铁律

- **只改你负责的文件**；不要改 `src/ui/*`、`src/views/report.js`、`src/styles/*`、`design/*`、`package.json`、`main.js`、`styles.css`。
- 不要跑 `npm run build` / `npm test` / `scripts/deploy.sh`（Lead 统一做）。
- 不装依赖；不碰 `/sdcard`。
- 每次改完自测：preview 能渲染 + 截图无明显错位；模块 `node -e "require('./src/views/…')"` 不报错。
- 拿不准的结构就去看 DOM，不要猜。
