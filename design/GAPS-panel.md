# 面板 6 页签 + 行动 3 页签 —— demo 差距审计

- 审计对象：`src/views/panel.js`（19:32 版本，823 行）、`src/views/action.js`（19:29 版本）
- demo：http://127.0.0.1:8765/?view=mobile （390×844 手机模拟，右侧抽屉约 295px）+ 桌面侧栏
- 方法：playwright 打开 demo → 打开 FLO.W 面板 / FLO.W 行动 → 逐页签截图 + 逐按钮点击记录反应；本仓库用 `design/preview.js`（手机/桌面两套）+ `design/sample.js` 样例数据和真实库 `design/preview-vault.js` 出图对比。
- 截图目录：`design/gaps/panel/`（`demo3-*` = demo 交互现场，`desk-*` = 我们 339px 桌面侧栏宽，`mob-*` = 我们 295px 抽屉宽，`ours-*` = 我们其他状态，`vault-*` = 真实库）
- ⚠️ 两个基线提醒：
  1. **样例数据口径**：`design/sample.js` 没有 `current`（当前文档）、`recent`、`reminders`、`favorites`、`drafts`、`goals`、`sprint`，`focusMinutes=25`（demo=45）。凡是这些数据驱动的差异，请用 `design/preview-vault.js`（真实库）复核，不要把样例数据差异当代码缺陷。
  2. **预览根类口径**：`design/preview.js` 只给根加 `is-mobile`；demo 手机模拟器根是 `obsidian-sim is-mobile is-phone is-mobile-layout theme-light`。凡是由 `is-phone` / `is-mobile-layout` 控制的规则，我们预览和真机都**不生效**（见 X-01）。

## 汇总

| 优先级 | 数量 | 说明 |
| --- | --- | --- |
| P0 | 1 | 速记日历当前周被隐藏（今天不可见/不可选，S-01） |
| P1 | 14 | S-02/S-03 转化模态与转化后状态、P-01 右键常用/拖拽、C-01 草稿 Enter 保存、F-01..F-04 专注图/进度条/时长/控件、K-01/K-02 抽屉溢出与管理弹窗、A-01/A-02/A-06 行动分组/Beta 入口/日期行新建、X-01 is-phone 缺失 |
| P2 | 25 | 文案/图标/空态/排序/拖拽/口径细节（含多条需真实数据复核的验证项） |

---

## 一、系统性

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| X-01 | 视图根节点缺 `is-phone` / `is-mobile-layout` 类，imported.css 里 34 条 `is-phone` + 57 条 `is-mobile-layout` 规则全部不生效 | demo 手机根：`obsidian-sim is-mobile is-phone is-mobile-layout`（design/harness-panel.html） | `src/ui/dom.js` `surface()` 只加 `is-mobile`。可见后果：① 295px 抽屉下打卡周格 7 列溢出、最右两格被裁（`mob-panel-checkin.png` vs `demo3-checkin.png`）；② 行动页手机端 `(Beta)` 和「清单说明 ?」应隐藏却显示，把「今日打卡 5/6」挤到第二行（`ours-action-list.png` vs `demo3-action-list.png`）；③ `.is-phone .flow-checkin-grid-*{grid-template-columns:minmax(0,1fr) repeat(7,21px)}` 生效后格子才是 21px | `surface()` 在 `ctx.mobile` 时按平台追加 `is-phone`/`is-mobile-layout`（属 `src/ui/dom.js`，Lead 范围；同时预览 harness 也要模拟，否则预览照旧不一致） | P1 |
| X-02 | 手机端「FLO.W 面板」是右侧抽屉（header「FLO.W 面板 + ×」、宽约 295px、带遮罩），我们只渲染 leaf 内容 | `design/dom/mobile-panel.html`：`obs-mobile-right-drawer > aside.obs-mobile-right-drawer-panel > header + div.obs-mobile-panel` | `panel.js` 渲染 `workspace-leaf-content > .flow-unified-panel`，无抽屉壳 | 若 1:1 手机端呈现，需在 PanelView 或外壳加抽屉容器；预览对比时当前只比 leaf 内容 | P2 |
| X-03 | 预览 harness 缺 `current/recent/reminders/favorites/drafts/goals/sprint`，`focusMinutes=25`；`preview-vault.js` 因 mock 环境量不到移动顶栏，`fitInsets` 兜底 96px，页面顶部有空白带 | demo 手机 / 桌面截图 | 样例数据下收藏/创作/专注/打卡部分区块为空或数字偏小；vault 截图有 96px 空白 | 兜底值只影响 mock 预览，不在本轮改设计文件；建议给 sample.js 补齐 current/recent 等（Lead 范围） | P2 |

---

## 二、面板 · 动作

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| P-01 | 无「右键加入常用 / 移出常用」和拖拽排序 | 产品文档与 FEATURE-MATRIX 声称；`desktop-panel.html` 有 `flow-core-action-dock-command[draggable]`、`is-drag-over` 等样式；demo 移动端右键实测**无**菜单（唯一证据是样式类，未在桌面 view 复核） | 常用按钮来自固定 JSON `src/views/panel/actions-data.json`，无 contextmenu、无 draggable、无自定义按钮 | 桌面端：按钮 contextmenu 弹「加入常用/移出常用」，常用组支持拖拽排序并持久化到 settings；移动端可用长按菜单 | P1 |
| P-02 | 「当前页」不按对象类型置灰不可用项 | demo CSS 有 `.flow-core-action-dock-command.is-inapplicable`（0.45 透明、不可点） | 未使用 `is-inapplicable`；当 current 为 Note/Project 时仍可点「完成任务」「排期」等 | 按 `ctx.current.type` 给不适用按钮加 `is-inapplicable` + 点击 notify 说明 | P2 |
| P-03 | 分组数据与 demo 文案完全一致（常用按钮/新建对象/新建模板/任务模板/项目模板/笔记模板/添加关联(Beta)/任务执行/插入关联 Base/插入笔记属性/当前文件小工具/全局），视觉已对齐（`ours-dock-page.png`） | demo-state-dock-create / page / general 日志 | 一致 | 保持；只需处理 P-01/P-02 | — |

## 三、面板 · 速记（差距最多）

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| S-01 | **紧凑日历把「选中周」误判为 `is-off-window` 隐藏掉**：`monthGrid()` 用 `weekStart.getTime() !== selectedWeek.getTime()` 比较，而 selectedWeek 带当前时分秒、weekStart 是零点 → 永远不等；本周被 CSS `display:none`，日历只剩上一周，今天不高亮 | demo 抽屉与桌面侧栏都显示「上一周+本周」两行且 24 高亮（`design/shots/demo-panel-capture.png`）；我们 `desk-panel-capture.png` / `mob-panel-capture.png` 只有 49 周一行、看不到 11 号 | `src/views/panel.js` `monthGrid()` | 改成 `dayKey(weekStart)===dayKey(selectedWeek) || ===dayKey(prevWeek)` 比较；修好后是 2 行 14 天 | **P0** |
| S-02 | 「转化」直接转成笔记，无对象类型选择 | demo 点击转化弹模态：标题「转化这条速记」、说明「选择要创建的对象类型。速记会写进新对象正文的『来自速记』引用。」、标题输入框（预填正文）、按钮 笔记/任务/项目（`demo3-cap-convert.png`） | `convertCapture(c,'Note')` 直接调用 | 新增转化模态（类型 + 可编辑标题），确认后调 `ctx.actions.convertCapture(c,type,title)` | P1 |
| S-03 | 转化后的卡片状态没有呈现 | demo 转化后原卡片变「✓ + 正文 + 转化为对象的引用链接」，notice「已转化为任务「…」并自动勾选原速记」（`demo3-cap-convert-task`） | 卡片只渲染 `c.text/time`，不读 `c.converted` | 有 `converted` 时：左侧 ✓、正文加删除线/弱化、下方插入 `flow-quick-capture-converted-target` 链接（demo 类名） | P1 |
| S-04 | 速记正文居中 | demo 卡片正文是 `<button style="background:none;border:none;color:inherit;display:block;text-align:inherit;width:100%">`，继承左对齐 | 我们 `button.flow-quick-capture-card-text` 无内联样式，命中 button 的 `text-align:center` → 339/295 宽下正文居中（`mob-panel-capture.png`） | 复制 demo 卡片结构（bubble > button[style] > p[dir=auto][style=white-space:pre-wrap]）或加等价 CSS | P2 |
| S-05 | 速记提交没有反馈 | demo 提交后 notice「已记录到今日速记（网页演示）」，列表立即出现新条目（`demo3-cap-submitted`） | `ctx.actions.capture` 后 rerender，无 toast | capture 成功后 `notify('已记录到今日速记')` | P2 |
| S-06 | 日历「有速记」小圆点样式与位置 | demo 日期按钮右下 `:after` 小圆点，只在有速记的日子出现（参考图 20/22 两点） | 已有 `hasNote` 判定，但额外插入 `span.flow-quick-capture-calendar-note-marker`（独立元素、每格下方一排点），和 demo pseudo 点不一致 | 去掉 marker span，改用 `.has-note` 类 + CSS `:after`（imported.css 已有） | P2 |
| S-07 | 时间线分组右侧「随机/折叠全部/刷新」图标：手机端 demo 隐藏（`.is-mobile .flow-quick-capture-timeline-actions{display:none}`），桌面端显示 | demo 手机抽屉无图标、桌面 ref 有 3 个图标 | 我们 DOM 齐全，CSS 与此同源 → 两种模式都对（无需改） | — | — |
| S-08 | 手机端 composer 只留「日历/发送」两个图标、无 hint；桌面端有 hint + 3 图标 | same CSS rules | 同源 CSS，已一致 | — | — |

## 四、面板 · 收藏

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| R-01 | 收藏分组：demo「收藏」子页签 = 「笔记总览 / 任务总览 ▾ / 常用入口 2 / 2026-W48 FLO.W Core 改版推进」分组列表（组名 + 数量 + 折叠 + 组内条目） | `demo3-recent-fav` 日志文本；`desktop-panel.html` 只有最近打开（收藏为空态） | 19:32 版本已按 `favoriteGroups` + 组内条目渲染，可折叠。**需真实库验证**（当前 vault 收藏为空） | 用有收藏的数据跑 preview-vault 验证；组头右侧 demo 的分组菜单（移组/重命名）暂未实现 | P2（验证项） |
| R-02 | 最近打开不标当前文档 | demo 第三行 `is-active`（灰绿底）表示当前打开的文档 | 无 `is-active` | 传 `ctx.current.path` 比较后加 `is-active` | P2 |
| R-03 | 最近打开条数 | demo 默认 10 条（设置可调） | `slice(0,30)` | 读 `ctx.settings.recentLimit || 10` | P2 |
| R-04 | 空态样式 | demo 空态用 `.flow-unified-panel-empty`（16px 10px 内边距、无最小高度） | 我们用 `.flow-empty`（min-height:165px 居中） | 换 demo 的空态类 | P2 |

## 五、面板 · 创作

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| C-01 | 草稿输入未绑定 Enter=保存 | demo hint「⏎ 保存 · ⇧⏎ 换行」，demo 按 Enter 保存 | 只有点击纸飞机按钮提交，`textarea` 无 keydown | 加 Enter 保存 / Shift+Enter 换行 | P1 |
| C-02 | 草稿卡片缺拖拽手柄和拖拽排序 | demo 卡片 action 里第一个是 `flow-scratch-buffer-card-drag`（⋮⋮ 手柄），可拖拽排序（cards 顺序可变） | 只有「复制 / 删除」两个按钮 | 加 drag 手柄类与拖拽排序，顺序持久化到 drafts | P2 |
| C-03 | 折叠行数裁切方式 | demo 折叠时按行数裁剪卡片高度（`is-measured` + `--flow-scratch-preview-lines`），右侧「折叠显示 1 2 3 4 5 行」 | 有 1-5 行选择与 `--flow-scratch-preview-lines`，但折叠是文本截断 +「…」 | 按 demo 用行数高度裁剪，去掉省略号文本拼接 | P2 |
| C-04 | 字数目标 / 冲刺区块结构已按 demo 复刻（`ours-creation-words.png`）：当前文档、字数目标（还差 / 进度条 / 终点 / 目标设于 / 编辑目标）、冲刺（倒计时 / 字数 / 放弃冲刺） | demo3-creation-words 文本 | 结构一致；样例数据没有 goals/sprint，显示「尚未设置 / 30:00 / 开始新冲刺」 | 用带 goals/sprint 数据的 vault 复核；「编辑目标 / 开始冲刺 / 放弃冲刺」需 verify 回调（views.js 有无对应 actions） | P2（验证项） |

## 六、面板 · 专注

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| F-01 | 时段分布图结构不对：demo 是 `.flow-focus-summary-widget > .flow-focus-module-head(标题+图例「少 ▫▫▫▫ 多」) + .flow-focus-half-bottom`（24 根柱、无数字）；我们 24 个格子**嵌了 0-23 数字**、图例只有「少」+4 色块没有「多」、右侧溢出被裁（`desk-panel-focus.png`） | `design/shots/demo-panel-focus.png`：少 ▫▫▫▫ 多 + 纯色柱 + 0时/6时/12时/18时/23时 轴 | `focusPanel()` 用自造 `flow-focus-hours/flow-focus-hour-cell`，且把 `String(hh)` 写进格子 | 按 demo 的 summary-widget/half-bottom 结构重写；去掉柱内数字，补「多」图例 | P1 |
| F-02 | 完成情况缺分段进度条：demo 有绿色/灰色 `flow-focus-split-bar.flow-bar-track.is-mid`，右侧「完成率 60%」，下方 完成 3个60% / 中途终止 2个40%（带色块图例） | `demo-panel-focus.png` | 只有两行文字，`.flow-focus-split-bar` 0 高度不显示，百分比数字右侧溢出被裁 | 按 demo 类名 `flow-focus-split-bar flow-bar-track is-mid` + `flow-focus-split-completed/abandoned` 重写 | P1 |
| F-03 | 番茄时长链接不可切换 | demo 点击 45 分钟番茄：循环 45→60→25，表盘立即变化 + notice「番茄时长已切换为 60 分钟」（`demo3-focus-duration` / `demo3-focus-duration2`） | onClick 只 notify「可在 设置 → 专注时长 调整」 | 循环 25/45/60（或读 settings 预置），更新 settings + rerender；表盘同步 | P1 |
| F-04 | 专注进行中控件少一个：demo 暂停 / 终止 / 取消 三键；「终止」记为中途终止（进统计），「取消」不留记录 | `demo3-focus-start` 文本 + 控制台 3 个按钮类 `is-soft / is-quiet / is-quiet is-cancel`；notices「已暂停本次专注」「已终止本次专注（已专注 1 分钟）」 | 只有「暂停/继续」+「结束」（结束=finish('completed')），没有取消 | 三键：暂停/继续、终止（finish mid）、取消（cancel 不记录）；补 actions.focusCancel | P1 |
| F-05 | 专注统计口径：demo 完成率按 完成 / (完成+中途终止)，「取消」不计；我们 `abandoned = status !== 'completed'` 把 cancelled 也算成中途终止 | demo 专注统计 83 完成 / 94 开始 = 88%；面板完成率 60%（3 完成 2 终止） | `focusPanel()` 口径把 cancelled 计入中途终止，完成率偏低 | 按 `status==='completed'` / `'cancelled'`（或 core 的取值）区分；取消不计入分母 | P2 |
| F-06 | 「统计」点击：demo 打开 报表 → 时间 → 番茄时钟 页签；我们已接 `openReportTime('番茄时钟')`（若无则退 openView('report','time')） | `demo3-focus-stats` 文本（报表 时间 番茄时钟） | 需要 views.js 提供 `openReportTime`；目前 views.js 的 actions 里没有该函数 → 实际退化为打开时间页（不一定选中番茄时钟子页签） | 在 views.js 补 `openReportTime(sub)`（Lead 范围） | P2 |

## 七、面板 · 打卡

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| K-01 | 手机抽屉 295px 下 7 列周格溢出被裁 | demo 295px 抽屉里 7 格刚好放下（`design/shots/mobile-panel.png` 打卡页签、`demo3-checkin.png`） | 格子按 `.flow-checkin-cell` 默认尺寸，295px 时最右 1-2 格被裁（`mob-panel-checkin.png`） | 同 X-01（补 is-phone 后 `repeat(7,21px)` 生效）；另可在容器查询里加兜底 | P1 |
| K-02 | 「管理打卡目标」只 notify，没有管理界面 | demo 打开「管理打卡目标」模态（说明 + 使用中/已归档统计；完整库可新建/排序/归档）（`demo3-checkin-manage`） | onClick → `notify('管理打卡目标')` | 实现管理弹窗（列表 + 新建输入 + 归档），接 core 的 habits 读写；至少先把提示改成 demo 文案 | P1 |
| K-03 | 打卡目标 meta 缺「· N 个已归档」 | demo「1 个使用中 · 1 个已归档」 | 只显示「N 个使用中」（已归档 habits 被 filter 掉且不计数） | 计数 `habits.filter(x=>x.archived).length` 拼上 | P2 |
| K-04 | 清单视图头部与 demo 不同 | demo 清单模式：`第 48 周` + `11 月 24 日 · 周二` + `今日 0 / 1`，隐藏切周箭头（`demo3-checkin-list`） | 显示 `‹ 第 50 周 ›` + 周区间 `12 月 7 日 – 12 月 13 日` + 今日进度 | 清单模式：隐藏切周箭头、日期显示单日「M 月 D 日 · 周X」 | P2 |
| K-05 | 「将打卡动态写入日笔记」只打开日笔记，没写入 | demo 按钮语义：把打卡动态写进日笔记「今日打卡」段（产品说明） | onClick → `openToday()`（只打开日笔记） | 接 core 的写日笔记动作（如 `writeHabitsToDaily()`），成功 notice | P2 |
| K-06 | 打卡统计不即时刷新 | demo 点格子后 notice「已完成 今天「运动健身」打卡」，今日完成/本周完成率/最长连续/本周全勤 立即更新（`demo3-checkin-cell`） | 只本地翻格 + `setHabit`，没有 rerender（统计要等切页签才更新） | setHabit 成功后 rerender（或本地同步更新 4 个统计值） | P2 |
| K-07 | 「统计」点击：demo 打开 报表 → 时间 → 打卡统计；同 F-06 需要 `openReportTime('打卡统计')` | `demo3-checkin-stats` | 已接 openReportTime（views.js 缺则退化） | 同 F-06 | P2 |

## 八、行动 · 今日行动

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| A-01 | 缺「有计划开始」分组 | demo 任务/项目清单固定三组：已逾期任务/项目、有计划结束、有计划开始（`design/dom/desktop-action.html` tier 文本；`demo3-action-project.png`） | `checklist()` 只有 已逾期 / 有计划结束 / 未排期 | 增加「有计划开始」组（计划开始在未来、且未逾期的记录），标签与顺序按 demo | P1 |
| A-02 | 手机端 `(Beta)` 与「清单说明 ?」入口应隐藏（is-phone），现在显示并挤掉「今日打卡」同行位置 | demo 手机/抽屉里顶行：任务清单｜项目清单｜今日打卡 5/6 同一行（`demo3-action-list.png`）；demo CSS `.obsidian-sim.is-phone .flow-action-beta,.flow-core-help-button{display:none!important}` | 390px 时「今日打卡 5/6」换行到第二行（`ours-action-list.png`） | 同 X-01；或改为 mobile 时 `display:none` | P1 |
| A-03 | 完成的任务在列表中直接消失（demo 显示为绿色删除线行，完成动效后保留） | `demo3-action-list.png` 「有计划结束」组首行：绿色删除线 + 勾选框 | `todayPane()` 过滤 `!vm.isDone(r)`；完成按钮无行内过渡态 | 完成动作先在行内加 `is-done`（删除线+绿）再 rerender；或保留「今日已完成」列表 | P2 |
| A-04 | 分组头缺 tooltip 描述 | demo tier 按钮 aria-label 是长文案（「落在今天收尾或今天仍处于进行周期内的重点工作…」） | 我们有折叠 toggle，aria-expanded，无 aria-label 描述 | 补 aria-label/title | P2 |
| A-05 | 错过的提醒：demo 清除后行立即移出，并 notice「已清除提醒「…」」 | `demo3-action-clear` notice；demo 顶部分组红色「错过的提醒 2」+ 每行「清除」 | `missedReminders()` 已实现，但清除只 notify，不 patch 数据/rerender；样例 & 当前 vault 无 reminders 数据 | 清除时 `patch`/`notified` 写入 + rerender；用带提醒数据验证 | P2（验证项） |

## 九、行动 · 未来规划

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| A-06 | 日期行空白处 / 「+」新建日程交互缺失 | demo footer 明示「点日期行的空白处或「＋」新建 ｜ 新建日程需要设置日程」；demo 未来规划任务行有 日程/待办 标签，日期行可点（`demo3-action-cal`、`demo3-action-cal-dayrow.png`） | 日期行是纯 div，无点击、无 + 入口 | 日期行 hover 显示「＋」，点击空白弹新建（QuickCreateModal 预填计划日期）；补对应 action | P1 |
| A-07 | 任务排布日期口径需复核 | demo 24 今天行有 5 项（1 日程 + 4 待办），含「核对更新签名…」这类列表里显示「今/2 天」的任务，说明同一天会同时展示「计划开始」与「计划结束」两类 | 我们 `calendarPane()` 取 `planStart(r) || planEnd(r)` 只用一个日期，且「日程」标签按 fm 提醒/日程/重复判断 | 按 demo 复核：日程=计划开始当天（或带日程），待办=计划结束当天；同一天可并存 | P2（口径验证） |
| A-08 | 未来规划空行/周末底色 | demo 周末行灰底、今天行高亮、无任务日期行高度更小 | 已实现 `is-weekend/is-today` 类，视觉接近（`vault-action-calendar.png`） | — | — |

## 十、行动 · 未读剪藏

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| A-09 | 排序/载体筛选已对齐：`共 N 条 / 正序 / 倒序` + `全部|播客|视频|书籍|帖子|文章` chips、行点击打开笔记、底部「查看更多（还有 N 条）」 | `demo3-action-reading`、`demo3-reading-chip-*` | 390px 下同行不换行、筛选生效、行打开 `openPath`（`ours-action-reading.png`） | 保持；建议筛选/排序状态存 `ctx.state`（已存），无需持久化 | — |
| A-10 | 分组/排序语义 | demo `正序/倒序` 是 `fieldset.flow-report-range-switch` 两个按钮、`aria-pressed` | 我们用同结构 buttons（`flow-report-range-button` + is-active） | 补 `aria-pressed` 即可（可访问性） | P2 |

---

## 附：复现命令（不改 src）

```bash
cd /root/workspace/openflow
# 我们的面板 6 页签（demo 侧栏宽 339 桌面口径；295 手机抽屉口径用 /tmp 脚本 --mobile 出图）
node design/preview.js --view panel --tab dock --out design/preview/audit-panel-dock.html
bash design/shot.sh $PWD/design/preview/audit-panel-dock.html $PWD/design/gaps/panel/desk-panel-dock.png 339 900
# 行动 3 页签（390×844 与 demo 手机截图同口径）
node design/preview.js --view action --tab list --out design/preview/audit-action-list.html
bash design/shot.sh $PWD/design/preview/audit-action-list.html $PWD/design/gaps/panel/ours-action-list.png 390 844
# 真实库数据复核
node design/preview-vault.js --view panel --tab focus --out design/preview/vault-panel-focus.html
```

demo 现场证据（playwright 采集，日志见 `design/gaps/panel/demo-interactions*.log`）：
`demo3-capture/submit/convert*`、`demo3-focus-duration*/start/ctrl-*`、`demo3-checkin-*`、`demo3-dock-*`、`demo3-action-*`、`demo3-reading-*`。
