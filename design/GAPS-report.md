# 报表审计：可交互 demo ↔ openflow 复刻差距清单

- 审计对象：FLO.W Obsidian **报表**视图（7 个主页签 + 时间页 7 个子视图 + 头部按钮/范围切换/年份切换）。
- demo：`http://127.0.0.1:8765/?view=mobile`（本机静态镜像，页面日期冻结在 2026-11-24）。
- 我们：`src/views/report.js` + `src/views/report/*.js`，用 `design/preview.js`/`design/sample.js` 离线渲染后截图。
- 截图目录：`design/gaps/report/`。demo 截图 `demo-*.png` / `demo-desktop-*.png`，我们截图 `ours-*.png`。
- 视口：移动 390×844 @2x（手机验收目标）；桌面 1100×900 只抽检总览/领域，列在文末 P2。
- 口径说明：我们的截图用 `design/sample.js` 数据 + `ctx.now=今天(2026-12-11)`，所以**绝对日期、以及依赖样本数据的数字（逾期/完成/0 条）会和 demo 的 2026-11-24 快照不同**。这类差异单独放在「九、数据样本问题」，不计入渲染器差距；其余条目均已核对 DOM 结构/文案/图表类型，不依赖数据值。

证据约定：demo 依据里写明选择器/class 或截图文件名；「我们的现状」给源码文件:行号。

---

## 一、结论汇总

| 优先级 | 数量 | 含义 |
|---|---|---|
| P0 | 21 | 整块缺失 / 明显肉眼可见的错乱 / 主数值口径错 / 主交互没反应 |
| P1 | 32 | 区块缺失或结构/口径/图表类型与 demo 不同，肉眼可见但非整页塌 |
| P2 | 25 | 文案、图标、图例、hover/帮助、细节样式 |
| 合计 | 78 | 另有 12 条样本数据问题（第九节，非渲染器缺陷） |

最影响真机验收的 6 条：

1. **时间页 7 个子视图全部没有范围切换（周/月/季/半年/年/全部）**——demo 打卡统计、番茄时钟都靠它驱动全部卡片与柱图粒度（TM-00）。
2. **番茄时钟缺 时段分布 / 专注去向 / 完成情况 三块**；**字数统计缺 当前总字数 / 每日净增 / 每年净增 三块**；**活跃时段缺 类型占比 / 连续活跃天数 / 每日活跃时长月历 / 周几×小时 / 各类型活跃时段 五块**（TM-FC-01~03、TM-WD-01~03、TM-AC-01~04）。
3. **人生余额缺底部 6 张生活度量卡**（剩余周末/距退休/剩余春天/哈雷彗星/Vault 陪伴/已睡掉的人生），年度跑道渲染成无文字色块（TM-LB-01/02）。
4. **领域页缺「关联占比」「沉睡与归档」两张卡**，关联构成条不按占比伸缩、领域四象限缺象限角标（AR-01/02/03/05）。
5. **所有对象页（任务/项目/笔记/剪藏）的年度热力图缺「YYYY 年共创建 N 个」+「少→多」图例**；笔记页「各类型字数」用全库数据且类型是英文代码（NT-01/02、TK-06）。
6. **任务/项目「新建与完成」卡口径错**：完成数用全库已完成（564），demo 用范围内完成（32），日均/占比连带失真（TK-01）；范围状态在三个面板间不共享、总览的范围点了就丢（GL-02/OV-03）。

---

## 二、总览（demo-总览.png ↔ ours-overview.png）

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| OV-01 | 「字数统计」卡点击无反应；demo 点它跳到 时间→字数统计 | `[data-flow-dash-metric="words"]` 点击后 `tab=时间, sub=字数统计`（probe；demo-总览.png 字数统计卡） | 卡片带 `is-clickable` 但 `wordsCard()` 没绑 click（overview.js:273-283） | `card.addEventListener('click', ()=>ctx.actions.openReportTime('字数统计'))`（buildCtx 已提供 `openReportTime`，views.js:90） | P0 |
| OV-02 | 「最活跃时段」卡点击只到时间页默认子视图（人生余额），demo 直达活跃时段 | `.flow-overview-peak` 点击 → `tab=时间, sub=活跃时段`（probe） | `card.addEventListener(... openTab('time'))`（overview.js:259），不传子视图 | 改调 `ctx.actions.openReportTime('活跃时段')` | P1 |
| OV-03 | 「新增文档」范围状态不持久：点「周」后重绘立刻回「月」；且副标题口径混用（标题写“近 X 天”，总数恒取 30 天） | `.flow-overview-growth` 月→周 后标题 `近 7 天 · 共 18 篇`、7 根按天柱（demo 截图/probe） | 范围存 `ctx.reportState`（overview.js:164,206），`buildCtx` 每次重绘新建 ctx，值丢失；`total30` 固定 30 天却拼进 `近 ${range} 天` 文案（overview.js:211） | 范围统一进 `ctx.state`（见 GL-02），总数按所选范围求和 | P1 |
| OV-04 | 周范围柱图标签文案：demo 写「按天」，我们写「每 1 天」 | demo 周范围副标题 `按天 · 共 14 个` | `每 ${size} 天`（object.js 同款逻辑；overview.js:170 附近按 7 桶算 size=1） | size===1 时输出「按天」 | P2 |
| OV-05 | 所有卡片右上「?／帮助」图标不可点；demo 点击弹出口径说明 dialog（含 aria-description 与额外提示，如“悬停走势曲线可查看每天的数据”） | 点 `[aria-label="笔记总数说明"]` 后出现 `[role=dialog]`，正文含说明+提示（probe） | `helpIcon()` 只是 span（overview.js:44-47），其余页面也是静态 span | 统一给 `is-help` 绑 click → 弹 `flow-core-modal`，正文取 `aria-description` + 补充提示 | P2 |
| OV-06 | 「孤岛笔记 →／随机浏览 →」只弹 notify；demo 会打开随机孤岛笔记（可看到标题/分类/孤岛原因） | 点 `.flow-dash-link` 出现 dialog“临时记录 - 桌面显示器支架对比…孤岛笔记”（probe） | `ctx.actions.notify('随机浏览：孤岛笔记')` 占位（overview.js:319-320） | 从孤岛集合随机挑一篇 `ctx.actions.openPath(...)` | P2 |
| OV-07 | 日记/速记卡「最长 14 天／11 天」是硬编码，不是按数据算 | demo 日记 最长 14 天（对应种子数据），速记 最长 11 天 | `maxStreak: 14` / `11` 写死（overview.js:353-354） | 用 `vm.streakOf(...)` 最长值计算（真实库换成别的数） | P2 |
| OV-08 | 领域卡「沉睡」泳道的领域名不可点（活跃泳道可点开领域笔记） | `.flow-dash-lane-name.is-clickable`（两行都有 `aria-label="打开 <领域>"`） | 活跃泳道绑了 `openPath`，沉睡分支只渲染文本没有 onClick（overview.js:155-159） | 沉睡泳道补同样的 `openPath` | P2 |

---

## 三、对象页：任务 / 项目（demo-任务.png、demo-项目.png ↔ ours-tasks.png、ours-projects.png）

任务/项目/笔记/剪藏共用 `src/views/report/object.js`，除特别说明，任务页的差距四页通用。

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TK-01 | 「新建与完成」大数字「完成 N 个」用了**全库已完成数**；demo 用的是所选范围内的完成数（月=32，周=9） | demo-任务.png：`完成 32个`、`新建 41 / 完成 32` | `doneRecords.length`=564（object.js:44,78），`done30` 只用于日均/占比 | 大数字改 `doneInRange(records, range)`（vm.doneInRange 已存在） | P0 |
| TK-02 | 「完成占新建」可能显示 >100%（样例 2564%），且分母只取默认 30 天、与所选范围无关 | demo 月 78% / 周 64%，`完成÷新建` | `rate = done30/created30`（object.js:46），范围变了不重算；样例数据下出现 2564% | 按所选范围取 created/done；显示做 0–999% 上限或按 demo 口径注明；配合九-1 修样本 | P1 |
| TK-03 | 「新建与完成」曲线类型不对：demo 是两条**平滑曲线**（灰=新建、绿=完成，绿线末端圆点），我们是阶梯线+大面积填充；且「新建」线因量级差贴底 | demo-任务.png 曲线段两条平滑线交叉上升 | 手写 `stepPath` 阶梯 + 只给完成线填充（object.js:59-71），`charts.dualLine`（平滑示意）没被用到 | 换成 demo 的 `flow-dash-curve-line` 平滑贝塞尔双线，按范围内累计值绘制 | P1 |
| TK-04 | 范围切换不影响「新建与完成」卡：demo 周范围时 完成 9、日均 2.0/1.3、新建 14 | probe：周后 `完成 9个 / 日均新建 2.0 / 日均完成 1.3 / 完成占新建 64%` | progressCard 固定 30 天（object.js:42-46），只有 growthCard 读 range | progressCard 接收 range，全部指标按范围计算 | P1 |
| TK-05 | 「新增任务/项目/笔记/剪藏」柱图周范围粒度不对：demo 周=按天 7 根柱；我们是 5 桶（每 2 天） | probe：周范围 `按天 · 共 14 个`，7 根柱 11/18…11/24 | `bucketDays(days, 5)` 固定 5 桶（object.js:33） | `range<=7` 时不桶化，直接 7 根按天柱 | P1 |
| TK-06 | **年度热力图缺底部「YYYY 年共创建 N 个 X」与「少 ▢▢▢▢ 多」图例**（四页都缺） | `.flow-year-heatmap-footer > .flow-year-heatmap-summary` + `.flow-year-heatmap-legend`（demo-任务.png 热力图底部两行） | `yearHeatmap()` 只拼 grid，没有 footer（charts.js:79-91） | 补 footer：summary=`${year} 年共创建 ${count} ${unit}`，legend=`少`+is-heat-0..4+`多`；样式 imported.css:2328/2539 已有 | P1 |
| TK-07 | 状态分布用词与 demo 不符：任务 demo=`Done/Doing/Todo/Wait`，项目 demo=`Done/Doing/Hold/Todo`；我们统一 `Done/Doing/Todo/Waiting/Cancel`（项目没有 Hold） | demo 任务 `Wait 26个`、项目 `Hold 3个`（demo-任务.png / demo-项目.png） | `statuses=['Done','Doing','Todo','Waiting','Cancel']`（object.js:169）；模型默认路由也统一 Waiting（model.js:13） | 按对象类型分状态表：Task 用 Wait，Project 用 Hold；渲染按存在状态排序，未知状态回退显示原值 | P1 |
| TK-08 | 状态分布每一行不可点；demo 点击打开「任务总览 · Done」对应视图（网页版用弹窗说明“完整库会打开对应总览”） | `.flow-viz-lane` 点击 → dialog `任务总览 · Done`（probe） | 行有 role=button/title 但没绑 click（object.js:176） | 绑定打开对应 Base/筛选视图，或至少 `openTab` 到带状态筛选的清单 | P2 |
| TK-09 | 热力图年份导航「‹ 今年 ›」按钮不响应；demo 切 2025 后数字/格子整体更新 | probe：点 `[aria-label="上一年"]` → `2025 年共创建 349 个任务` | 按钮无 onClick（charts.js:82-85） | 传入 state 记录 heatYear，render 用该年；「今年」恢复 | P2 |
| TK-10 | 热力图空格子类名细节：demo 同时有 `is-heat-N` 与 `level-N`/`level-0`，空日为 `is-empty` | `class="flow-heat-cell is-heat-2 flow-heatmap-day level-2"`（design/dom/report-tasks.html） | 只有 `is-heat-N`（charts.js:69） | 补 level-N 类，便于主题分层与图例一致 | P2 |
| PJ-01 | 项目页与任务页共用上述差距；额外：项目页状态分布应有 4 项（Done/Doing/Hold/Todo）且「Hold」文案一致 | demo-项目.png | 同 TK-07 | 同 TK-07 | P1 |

---

## 四、笔记（demo-笔记.png ↔ ours-notes.png）

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| NT-01 | 「各类型字数」口径错：用**全库** 841 篇 / 84,298 字；demo 用**所选范围新建**的 39 篇 / 35,180 字 | demo-笔记.png 副标题 `这段时间新建 39 篇 · 共 35,180 字` | 传 `records`（全部 Note）进 `wordsPieCard(ctx, records)`（object.js:205），subtitle 用 notes.length / 全量 words（object.js:102-103） | 只统计 `created` 落在所选范围的笔记；subtitle/饼图/图例同源 | P0 |
| NT-02 | 类型标签是英文代码（Ref/Idea/Ask/Log/Exp/How），且分类集合与 demo 不同 | demo 图例：`思考 32.3% / Log / 概念 / 方法论 / 项目记录 / 复盘 / 读书笔记 / 未标注 / 灵感`（demo-笔记.png） | 直接用 `r.noteType`（object.js:93-99）；`NOTE_TYPES=['Log','Ask','Exp','How','Idea','Ref']`（model.js:3） | 建 noteType→中文名映射（未标注兜底），并按 demo 的 9 类对齐模型/样例 | P1 |
| NT-03 | 没有「未标注」合成项、切片按字数截前 8 | demo 含 `未标注 1.1%`（9 项） | `slice(0,8)`（object.js:105） | 全量类型 + `未标注`，超过 8 项再合并「其他」 | P2 |
| NT-04 | 年度热力图 footer/图例缺失 | 同 TK-06 | 同 TK-06 | 同 TK-06 | P1 |

---

## 五、剪藏（demo-剪藏.png ↔ ours-clippings.png）

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| CL-01 | 「剪藏关联」副标题自相矛盾：写「近一月剪藏 0 条，其中 **157** 条已建立关联（**100%**）」——分母用了全库；demo 的“其中 N 条”和百分比都是**近一月范围** | demo `近一月剪藏 16 条，其中 12 条已建立关联（75%）`（demo-剪藏.png） | 30 天条数按范围取，`linkedTotal/total` 取全库（object.js:152-165） | 三个数都从「近一月池」取：池内总数、池内有任一关联数、比例 | P1 |
| CL-02 | 「领域」行百分比恒 100%（我们把 frontmatter `关联领域` 也算作关联）；demo 领域行是 50%/44%/28%… | demo-剪藏.png 领域行 `50% 44% 28% 25% 26% 27%` | `linkedKinds` 同时吃 `vm.linkTargets` 与 `fm['关联领域']` 等字段（object.js:121-129） | 改成只统计真实双链（正文/links），或按 demo 数据口径排除对象自身领域字段 | P1 |
| CL-03 | 图例格数/上限：demo 是 `0% ▢▢▢▢▢ 59%`（含 is-heat-0 共 5 格），上限取表格中最大百分比；我们是 4 格 + `Math.max(...values)`（可能 100%） | `.flow-clipping-link-legend` 含 is-heat-0..4（design/dom/report-clippings.html） | `[1,2,3,4]` 四格，`Math.max(0,...values)`（object.js:154-157） | 补 is-heat-0 格；上限跟随表格值（并按 CL-02 修正后自然回落） | P2 |
| CL-04 | 当前范围列无高亮框：demo「月」列头/整列有圆角描边 | `.flow-clipping-link-head.is-current` + 列高亮（demo-剪藏.png） | 只有表头加 `is-current` 类（object.js:134），表格无列描边 | 给 6 个范围列加 `is-current` 描边（或复用 demo CSS） | P2 |
| CL-05 | 状态分布只有 Done/Todo；demo 有 Done/Doing/Todo 三段 | demo-剪藏.png `Done 97 / Doing 34 / Todo 26` | 渲染支持 Doing，但样例数据 Info 只有 Done/Todo（见九-6） | 修样例数据；渲染逻辑不用改 | P2 |

---

## 六、领域（demo-领域.png ↔ ours-areas.png）

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| AR-01 | **缺「关联占比」卡**：顶部一条按领域占比的堆叠色带 + 7 行「色点 名称 … n · x%」 | `flow-card ... flow-area-share-card`，标题「关联占比」（demo-领域.png 下半页） | areas.js 在四象限后直接结束（areas.js:110-121），没有该卡 | 补 DOM：总条宽度按 `linked/total` 分段；行列表按 linked 降序，右侧 `n · pct%`；CSS 需新增 `.flow-area-share-*` | P0 |
| AR-02 | **缺「沉睡与归档」卡**：两条「n 天未动」进度（30 天分隔线）+ 「已归档领域 … 展开」 | `flow-area-status-card`，标题「沉睡与归档」（demo-领域.png） | 无（areas.js 结尾） | 补 DOM：条形轨道 + 30 天刻度线 + 未动天数；归档行带展开入口；CSS 需新增 | P0 |
| AR-03 | 「关联构成」条形不按占比伸缩：每行固定 100% 宽；第 4 类（剪藏）被挤成独立浅色块/标签错位 | demo 每行一条连续堆叠条，长度∝该领域关联总数（166 最长、37 最短），段内标数字（demo-领域.png） | `style={'--flow-bar-stack-w':'100%'}`（areas.js:84），且段 label 用绝对定位数字，第 4 段容易溢出 | 宽度改为 `linked/maxLinked`；段内文字按段宽决定显示/隐藏；按 Note/Task/Project/Info 顺序连续堆叠 | P1 |
| AR-04 | 「最久闲置」「近期关联」卡缺 30 天迷你曲线（+ 10/26–11/24 端点）；demo 两张卡都有 | demo-领域.png 两张卡下半部分曲线 | 最久闲置只有一行文字（areas.js:59-62）；近期关联只有 tick 条（areas.js:64） | 复用 `curveBlock`/cells 曲线：近期关联按天新增、最久闲置按天 0/1 活跃 | P1 |
| AR-05 | 「领域四象限」缺象限角标与轴刻度口径：demo 图内标 4 个象限名（沉淀少/执行多 …）和轴 0/50/100/150；点在圆内写名字 | demo-领域.png 四象限；文本含 `沉淀少/执行多、沉淀多/执行多、沉淀多/执行少、沉淀少/执行少` | 只有图例（areas.js:113-117），轴步进取到 `sedStep*3`=30 与 y=150 不一致，点名塞在圆点中心（areas.js:89-119） | 补 4 个象限角落 label；x/y 用同一 `niceStep` 且 0/50/100/150；点名放在点外侧并防重叠 | P1 |
| AR-06 | 头部「已归档 N 个」硬编码 0 | demo `8 个领域 · 共 666 条关联 · 已归档 2 个` | 字符串写死 `已归档 0 个`（areas.js:53） | 从领域记录统计（归档状态/`fm['归档']`） | P1 |
| AR-07 | 「关联构成」图例位置/形态不同：demo 在卡头右侧是 4 个纯色块（无文字）；我们在 header 下方带文字 legend | demo-领域.png 卡头右侧 4 个小方块 | 带文字 legend（areas.js:70-71） | 改成无文字 4 色块（`aria-hidden`），或与 demo 截图对齐 | P2 |

---

## 七、时间（时间页：demo-time-*.png ↔ ours-time-*.png）

### 7.0 全局

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-00 | **7 个子视图都没有范围切换**。demo 在「打卡统计」「番茄时钟」顶部有 `周 月 季 半年 年 全部`，并驱动全部卡片数值与桶粒度（周=每格 1 天） | probe/demo-time-打卡统计.png：`周 月 季 半年 年 全部` 在子视图页签下；点周后 `每格 1 天 · 11/18 – 11/24`、完成率 74%、目标分布 6 行 | `time.js render()` 只有子视图页签（time.js:346-366），没有任何 range 状态；checkin/focus 卡片写死 30 天 | 报表级 `ctx.state.reportRange`（GL-02）→ 各子视图读；外框用 `.flow-report-time-switch.has-range` + `.flow-dash-card-side > .flow-report-range-switch`（CSS imported.css:2267-2270 已有）；只给打卡/番茄挂范围 | P0 |
| TM-01 | 子视图页签样式：demo 自动宽度 chip（4+3 两行左对齐）；我们强制 2 列等宽网格（4 行拉满） | 截图对比 demo-time-人生余额.png 顶部 vs ours-time-人生余额.png | tablist 多了 `is-wrapped`，CSS 命中 `.flow-panel-tabs.is-wrapped` grid 2 列（time.js:351；imported.css:2686-2691） | 去掉 `is-wrapped`（demo DOM 无此类），保持 demo 的 flex 自动宽度换行 | P1 |

### 7.1 打卡统计

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-CK-01 | **缺「目标分布」卡**：按打卡次数降序，6 行「习惯名 … 条 … N 次」 | `flow-card ... flow-checkin-dash-habits`，标题「目标分布 / 按打卡次数」（demo-time-打卡统计.png 底部） | checkinStats 在 打卡趋势 后结束（time.js:112-145） | 补卡：每个 habit 在范围内 checked 次数排序；样式需新增 `.flow-checkin-dash-habits` | P0 |
| TM-CK-02 | 「掉队的目标」卡缺 30 天打卡 mini 曲线（demo 卡下半有 10/26–11/24 小柱） | demo-time-打卡统计.png 掉队的目标卡 | 只有文字「距上次打卡已有 N 天」（time.js:131） | 补 `curveBlock`-like 小柱/曲线 + 两端日期 | P1 |
| TM-CK-03 | 全勤天数/有打卡天数口径依赖 14 天样例：demo 月=14 天、有打卡 30 天；我们 0 天 / 14 天 | demo-time-打卡统计.png | `days=30` 固定但 sample checks 只写 14 天（九-8） | 数据修复后即为 30 天口径；配合 TM-00 range | P1 |
| TM-CK-04 | 打卡趋势卡头文案：demo 随范围变「每格 1 天/约 3 天」 | probe 周：`每格 1 天 · 11/18 – 11/24` | 固定「每格约 3 天」（time.js:141） | 随 range 计算桶宽与文案 | P2 |

### 7.2 番茄时钟

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-FC-01 | **缺「时段分布」卡**：24h 环形图 + 0–12/12–18/18–24 三段计数 | `flow-focus-dash-hours`，标题「时段分布 / 最常在 10 时开始」（demo-time-番茄时钟.png） | 无（time.js:147-173） | 复用 overview peak 的表盘逻辑 + 三段汇总；CSS 需新增 `.flow-focus-dash-hours` | P0 |
| TM-FC-02 | **缺「专注去向」卡**：按实际时长前 10 项「标题 … 条 … 10 小时 58 分」 | `flow-focus-dash-destinations`（demo-time-番茄时钟.png） | 无 | 按 `focusSessions` 的 path 聚合时长排序；CSS 需新增 | P0 |
| TM-FC-03 | **缺「完成情况」卡**：半圆刻度 88% + 开始/完成/中途终止 三格 | `flow-focus-dash-outcome`（demo-time-番茄时钟.png） | 无 | 补半圆 gauge + 三格 summary；`.flow-focus-dash-outcome` 样式 imported.css:1137 已有，需补内部结构 | P0 |
| TM-FC-04 | 「完成番茄」「专注时长」卡缺 30 天迷你曲线（demo 两卡都有曲线+两端日期，卡更高） | demo-time-番茄时钟.png 前两卡 | 只有 tick 条（time.js:156-158） | 复用 overview 的 `curveBlock` 给两张卡补曲线 | P1 |
| TM-FC-05 | 「完成率」卡文案被截断：`共开… 完成 35 停下 5`；demo 是「共开始 94 个」+ 底部读出行「完成 83 中途停下 11」 | demo-time-番茄时钟.png | foot 里塞了三段文本，容器 overflow 省略号（time.js:160） | foot 只留「共开始 N 个」；读出行单独一行 | P1 |
| TM-FC-06 | 「活跃天数」卡 foot 缺「有专注 N 天 / 没专注 N 天」 | demo `有专注 24 天 / 没专注 6 天` | 只有「活跃占比 47%」（time.js:159） | foot 两段对齐输出 | P2 |

### 7.3 倒数纪念

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-CD-01 | 头部工具栏布局错乱：「正序/倒序」和「管理」竖排换行（demo：← 正序/倒序 下划线 tabs，右侧 管理 同一行） | demo-time-倒数纪念.png 头部 | `.flow-countdown-toolbar` 内 fieldset+button 在窄屏被挤成两行（time.js:376-379；截图 ours-time-倒数纪念.png） | 复用 demo 的 `.flow-report-range-switch`（下划线样式）+ 右侧 text-button；容器 `display:flex;justify-content:space-between` | P1 |
| TM-CD-02 | 分组卡右上图标：demo 将要=沙漏、已经=历史时钟；我们统一「?」帮助图标 | demo-time-倒数纪念.png 卡头右侧 | `HELP` 图标（time.js:383） | 按组换 hourglass / history 图标 | P2 |
| TM-CD-03 | 「管理」点击只 notify；demo 的真实语义是进入倒数管理（demo 站内无可见弹窗，需真机确认） | `.flow-countdown-manage` 点击 demo 无 modal（probe） | `ctx.actions.notify('管理倒数纪念')`（time.js:379） | 打开倒数管理面板/笔记；真机与 lead 对齐后再定 | P2 |
| TM-CD-04 | 「快速添加」节按钮只 notify；demo 是点击即添加 | demo 快速添加 7 个节日 chip | `notify('添加倒数：'+name)`（time.js:398） | 调 `core` 写入 countdown 并 rerender | P2 |

### 7.4 人生余额（默认子视图）

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-LB-01 | **缺底部 6 张生活度量卡**：剩余周末 2,476 个 / 距退休 8,469 工作日 / 剩余春天 48 个 / 下一次哈雷彗星 34.7 年 / Vault 陪伴 1,789 天 / 已睡掉的人生 10.8 年 | `flow-dash-metrics is-6 flow-life-balance` 下 6 张 `flow-life-metric`（design/dom/report-time.html；demo-time-人生余额.png） | lifeBalance 到年度跑道结束（time.js:80-84） | 补 6 卡（各卡口径：周六数、工作日数、春分次数、哈雷回归 2061-07-28、vault 起始天数、寿命*1/3 睡眠）；CSS 需新增 `.flow-life-balance/.flow-life-metric` | P0 |
| TM-LB-02 | 年度跑道渲染错：demo 是连续跑道（12 段、月份文字、当前月进度填充、当前月边框+游标）；我们是 12 个等高深绿方块、无文字 | `.flow-time-runway-track.flow-time-year-months` + `flow-time-runway-segment/label/month-progress/marker`（design/dom/report-time.html；demo-time-人生余额.png） | 用了 runway 类名但内联样式覆盖成 `flex:1;height:22px;background`（time.js:67-79），无 label/进度/游标 | 去掉内联样式，按 demo 结构输出 segment + label + current 内 `.flow-time-runway-month-progress`，轨道加 `--runway-marker` | P1 |
| TM-LB-03 | 人生时间线缺 3 格 summary「已走过 40% / 已过 11,884 天 / 还剩 17,336 天」与「你在这里」竖向标注样式 | `.flow-dash-summary.has-divider > .flow-dash-summary-cell` + `flow-life-timeline-axis/fill/now-label/now-marker`（design/dom/report-time.html） | 内联手绘轴 + 一行「未填写生日 已过 0% 还剩 100%」文本（time.js:49-66） | 换成 demo 的 axis/fill/now-marker/retirement-marker + summary 三格；样式 imported.css 已有 | P1 |
| TM-LB-04 | 4 张 ring 卡图标全是「?」；demo 分别用 太阳/日历/日历/柱状 | demo-time-人生余额.png 4 卡右上 | `ringCard()` 都用 `HELP`（time.js:14-23） | 按卡传不同 icon | P2 |
| TM-LB-05 | 设置默认值与 demo 不同：`birthday:''`、`lifeExpectancy:90`；demo 为「现在 32 岁 6 个月 · 预计 80 岁」。生日为空时整页退化（0%、未填写生日、时间线空） | demo-time-人生余额.png 头部 | model.js:4 默认值；time.js:27-30 无生日时展示提示文案 | 默认 lifeExpectancy 80；样例/设置补 birthday；无生日时给更明确的空态而不是 0% 崩形 | P2 |

### 7.5 人生曲线

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-LC-01 | **「03 感知刻度尺」渲染破碎**：只剩一个贴着 0 的小方块/「0」重叠；demo 是分段色带（0–10 岁 53%、16%…）+ 现在标记 + 已经历/尚未经历图例 + 轴 0/10/20/40/80 岁 | demo-time-人生曲线.png 第三块；`flow-life-perception-ruler*` | `flow-life-perception-ruler` 内用绝对定位轴 tick，CSS 无对应规则/尺寸，塌成小方块（time.js:331-338） | 按 demo 结构重写：10 年一格按对数宽度分段的色带、段内百分比、`现在·32 岁` 竖线、底部轴与图例；补 CSS | P0 |
| TM-LC-02 | 「01 感知曲线」缺 y 轴 0/25/50/75/100% 刻度与网格线；缺「感知 79%」点标注与虚线上的「日历 41%」标记 | demo-time-人生曲线.png 第一块 | 只画了曲线、虚线与当前点，只有左下「0」和右端「90 岁」（time.js:293-318） | 补 y 轴 label/网格、点旁「感知 N%」、日历虚线上加小方块+「日历 N%」标签 | P1 |
| TM-LC-03 | 「02 双进度条」顺序/文案/刻度不对：demo 先「日历人生进度 41%（32 年 / 80 年）」再「感知人生进度 79%（对数模型）」，底部 0/25/50/75/100% 刻度，41% 处有虚线标记 | demo-time-人生曲线.png 第二块 | 先感知后日历、无括号说明、无底部刻度与标记（time.js:319-330） | 按 demo 顺序与文案重写两条进度条 + 底部刻度尺 | P1 |
| TM-LC-04 | 结尾文案少一句「这也正是个人记录与回顾系统存在的意义。」 | demo 文本结尾（demo-data.json 时间/人生曲线） | `flow-life-perception-theory` 文案截断（time.js:339） | 补全文案 | P2 |

### 7.6 字数统计

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-WD-01 | **缺「当前总字数」卡**：84,547 字 + 「统计范围内的全部 Markdown 文档」+「当前排除：工具、信息」+「排除只影响之后的统计」+ 右侧按钮 | `flow-card ... flow-word-total`（demo-time-字数统计.png） | wordsStats 只有 4 卡 + 每月净增（time.js:175-204） | 补卡：总字数、排除项（settings.wordExclude）、说明行；`.flow-word-total` CSS imported.css:3027 已有 | P0 |
| TM-WD-02 | **缺「每日净增」月历卡**：周日历 7 列，每天 +N / 0 / 负值，月导航「‹ 本月 ›」，头部「2026 年 11 月 · 共 +673 字」 | `flow-word-calendar`（demo-time-字数统计.png） | 无 | 用 demo 的 `.flow-word-days/.flow-word-day` 结构（imported.css:3131 已有样式）按月生成 | P0 |
| TM-WD-03 | **缺「每年净增」卡**：2022–2026 柱图 + 底部「合计 +63,284 字 / 记录天数 1,789 天 / 最多的一年 2025 年」 | `flow-word-years`（demo-time-字数统计.png） | 无 | 按年聚合 wordDaily + summary 三格；`.flow-word-years` CSS 已有 | P0 |
| TM-WD-04 | 「每月净增」卡：缺年份导航（‹ 今年 ›）；柱图不支持负值（红柱）、0 线、y 轴 -1000~3000；x 轴标签是日期且挤成一团（`01/02 02/03 …`），demo 是 1月…12月 | demo-time-字数统计.png 每月净增 | `barsChart` 用 `shortMD(start)` 当标签、axis 步长上限 2000、无负值绘制（time.js:189-201；charts.js:15,32） | barsChart 增加 `labels`/`negative`/`yearNav` 选项；月度传「N月」标签并处理负值红柱 | P1 |
| TM-WD-05 | 4 张卡 foot 细节：demo「最多一天 +333 字」「写字 1 / 2 天」（tick 上有今天分隔标记）；我们「累计 84,298 字」「写字 7 / 7 天」 | demo-time-字数统计.png | time.js:184-188；tick 无 today marker | 补「最多一天」「写字 x / y 天」与 tick 中间分隔标记 | P2 |

### 7.7 活跃时段

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| TM-AC-01 | **缺「类型占比」卡**：本周/本月切换 + 6 类（笔记/任务/项目/剪藏/领域/其他）条+百分比+分钟 | demo-time-活跃时段.png | 无（time.js:206-283） | 按 activity 记录来源类型拆分（或按当日打开文档类型近似）；补本周/本月 tab | P0 |
| TM-AC-02 | **缺「连续活跃天数」卡**：半圆刻度 + 当前连续 10 天 + 起始日/最长/还差 | `flow-activity-time-streak`（demo-time-活跃时段.png） | 无 | 补 gauge + summary；CSS 需新增 | P0 |
| TM-AC-03 | **缺「每日活跃时长月历」卡**：月历格按分钟深浅 + 每日分钟 + 最多一天 + 月导航 | `flow-activity-time-calendar`（demo-time-活跃时段.png） | 无 | 复用 `.flow-word-days` 日历结构；`.flow-activity-time-calendar` CSS imported.css:3131 已有 | P0 |
| TM-AC-04 | **缺「周几 × 小时」热力图与「各类型的活跃时段」热力图**两张卡 | demo-time-活跃时段.png 最后两张 | 无 | 7×24 与 6×24 网格热力图，复用 `flow-heat-cell` | P0 |
| TM-AC-05 | 「每月活跃分钟」柱图**溢出卡片**：y 轴步长上限 2000，月值 2 万+ 分钟时柱子冲出卡片顶部；x 轴日期标签挤在一起 | demo 图 y 轴 0–8,000，柱在卡内 | `barsChart` step 序列最大 500（axisMax=2000）（charts.js:15）；月度值可上万（time.js:223-239；ours-time-活跃时段.png 明显溢出） | 步长序列扩到 20000/50000，或按数据自适应（nice step）；x 标签用 1月…12月 | P0 |
| TM-AC-06 | 「最近 7 天」卡标题被柱体遮挡、柱体溢出卡片（同一根因） | demo 卡头正常、柱在卡内 | 柱高 >100% 时 `top` 为负，盖住标题（time.js:272-278 + charts.js:15） | 随 TM-AC-05 修轴；另给卡头留 z-index/最小高度 | P0 |
| TM-AC-07 | 4 张度量卡口径与 demo 不同：demo 今天/最近 7 天/本月/**今年**（副行：比昨天、比前 7 天、比上月同期、约 N 小时、活跃 N/N 天）；我们 今天/本周/本月/**活跃天数** | demo-time-活跃时段.png 前 4 卡 | 卡片集合与 foot 文案不同（time.js:218-222） | 对齐卡片集合与副行口径；「本周」→「最近 7 天」，「活跃天数」→「今年」 | P1 |
| TM-AC-08 | 「最近 7 天」卡缺柱顶数值与「日均 / 最多 / 最少」summary 行 | demo-time-活跃时段.png 最近 7 天卡 | 只有光柱（time.js:272-278） | 柱顶数字 + 底部三格 summary | P2 |
| TM-AC-09 | 最活跃时段表盘缺「这段合计 N 分钟」第三行；页面副标题应为「从 YYYY-MM-DD 开始记录」 | demo `这段合计 14,344分钟`；头部 `从 2026 年 3 月 9 日开始记录` | 表盘只有 最活跃/占全部（time.js:258-271）；头部是「统计范围：最近 365 天 · 活跃 N 天」（time.js:279） | 补第三行；头部改「从 <起始日> 开始记录」 | P2 |

---

## 八、全局交互 / 样式

| 编号 | 差距描述 | demo 依据 | 我们的现状 | 建议实现 | 优先级 |
|---|---|---|---|---|---|
| GL-01 | 全报表 `is-help`「?」图标无弹窗；demo 点击出现口径说明 dialog（aria-description + 额外提示） | `[aria-label="笔记总数说明"]` → `[role=dialog]`（probe） | 各页 help 图标只是 span（overview.js:44-47 等） | 统一封装 `helpButton(label, desc, extraHtml)`：点击弹 `flow-core-modal` | P1 |
| GL-02 | 范围状态不共享/不持久：demo 是**报表级单一范围**（任务设“周”→ 项目/总览仍是“周”，切页签也保留）；我们 总览用 `ctx.reportState`（不持久）、对象页用 `state.objectRange`（不与总览共享）、时间页无 | probe：任务→周，项目仍周；总览周，切页签回来仍周 | 见 OV-03、TK-04、TM-00 | 统一 `ctx.state.reportRange`，所有面板读取/写回；时间页接同一值 | P1 |
| GL-03 | 年度/月份导航（热力图「‹ 今年 ›」、字数「‹ 今年 ›」、活跃「‹ 本月 ›」）按钮存在但不响应 | probe：`[aria-label="上一年"]` 切换 2025 | charts.js:82-85 无 onClick；字数/活跃页根本没渲染导航 | 导航组件化，state 存 `heatYear/wordYear/wordMonth/activityMonth` | P1 |
| GL-04 | 移动端不显示头部 3 个动作按钮（主题色/刷新/关闭）——**与 demo 一致**，无需改 | demo mobile `.flow-core-report-actions{display:none}` | imported.css:415 同样隐藏 | 保持 | — |
| GL-05 | 移动端页签行间距/字号已与 demo 基本一致；但我们的页签在 339px 窄屏下可能挤压（未截 339 宽图） | demo-time-* 均为 390 宽 | 未验证 | 真机验收时用 lead 的截图复核 | P2 |

---

## 九、数据样本问题（`design/sample.js`：不是渲染器差距，但会让目视对比失真）

> 这些差异会直接制造“我们页面上是 0 / 逾期 0 / 2564% / 100%”等假差距，建议 lead 在真机验收前先修样例，否则验收截图会被误判。

| 编号 | 问题 | 表现 | 建议 |
|---|---|---|---|
| D-01 | `makeProjects()` 第 155 行 `links: [\`领域/${area}/领域\`].` **多了一个点**，解析成 `[array].fm`，导致**项目记录全部没有 `fm`** | 总览/项目页逾期 0；项目页「完成占新建」回退到全库比例 63% | 删除那句句末的 `.` |
| D-02 | 项目/剪藏创建时间都在 32/45 天以前 → 近 30 天新增 0 | 新增项目「共 0 个」、新增剪藏「共 0 条」、剪藏关联“近一月 0 条”；demo 为 6 个 / 16 条 | 让最近 30 天分别有 6 个项目、16 条剪藏（按 demo 分布） |
| D-03 | 564 个 Done 任务的 `完成时间` 全部落在近 30 天 → `done30=564` 而 `created30=22` | 「完成占新建 2564%」「日均完成 18.8 个」 | 把完成时间按 demo 分布摊开（范围内约 32 个） |
| D-04 | 任务近 30 天创建只有 22 个（demo 41） | 新增任务共 22 个 | 调最近 30 天任务创建分布到 41 |
| D-05 | `makeApp().countdowns` 只有 1 条「英语六级考试」（demo 4 将要 + 3 已经） | 倒数纪念「将要 1 个 · 已经 0 个」，空分组很难看 | 补 6 条（含 2 条每年、2 条已过去） |
| D-06 | `wordDaily`/`activity` 只有 30 天，且 activity 每小时值 900–1100（按分钟口径会显示 3076 分钟/天、月 9 万分钟） | 字数统计缺去年/前年数据；活跃时段数值离谱、柱图溢出 | activity 值改成每分钟 ≤60（或按 demo 的秒口径 /60）；wordDaily 补 2022 起数据 |
| D-07 | 笔记类型用英文代码 `Log/Ask/Exp/How/Idea/Ref`（6 类），demo 是中文语义类型 9 类 | 各类型字数图例 Ref/Idea/… | 与 NT-02 一起改：模型 + 样例都换成 demo 的 9 类（含未标注） |
| D-08 | `checks` 只写最近 14 天；`habits` 6 个（demo 6 个同名不同名：早起喝水/阅读 20 分钟/晚间复盘/英语精读 15 分/核心推进/力量训练） | 打卡全勤 0 天、掉队目标与 demo 不同 | 补 30 天 checks；habit 名称对齐 demo |
| D-09 | 设置默认 `birthday:''`、`lifeExpectancy:90`（demo 32 岁 6 个月 / 80 岁） | 人生余额/人生曲线整页退化 | 样例 ctx 补 `birthday:'1994-05-24'` 等；默认设置改 80 |
| D-10 | `AREAS` 名称与 demo 略有出入（英语阅读与考试 vs 英语阅读与表达；家庭与生活等） | 领域/总览泳道名不同 | 与 demo 模板名对齐 |
| D-11 | Info 状态只有 Done/Todo（demo Done/Doing/Todo） | 剪藏状态分布少一段 | 样例补 Doing 状态 |
| D-12 | 样例没有“归档领域”数据 | 领域页「已归档」恒 0 | 补 2 个 archived 领域或让 renderer 支持读取 |

---

## 十、建议修复顺序（按验收收益/风险）

1. **先修样例数据 D-01~D-06、D-08**（半小时内），否则所有 P0 图对比都会被假数字干扰。
2. **P0 批次**：TM-00（时间页范围）、TM-FC-01~03、TM-WD-01~03、TM-AC-01~06、TM-LB-01、TM-LC-01、AR-01/02、NT-01、TK-01、OV-01、TM-AC-05/06（柱图溢出）。
3. **P1 批次**：GL-01/02/03、TK-02~07、CL-01/02、AR-03~06、TM-01、TM-LB-02/03、TM-LC-02/03、TM-WD-04、TM-FC-04/05、TM-CK-01/02、TM-CD-01、NT-02、OV-03。
4. **P2 批次**：图标类（TM-LB-04、TM-CD-02、TM-FC-06）、图例细节（CL-03/04、TK-10、AR-07）、文案（OV-04、TM-LC-04、TM-AC-09、TM-WD-05）、帮助弹窗（OV-05/GL-01）与本清单末尾桌面细节。

> 实现提示：`src/styles/imported.css` 已从 demo 拷入大量样式。**已有 CSS、只缺 DOM 的**：`flow-year-heatmap-footer/legend/summary`、`flow-word-total`、`flow-word-years`、`flow-focus-dash-outcome`、`flow-activity-time-calendar`、`flow-time-runway-*`、`flow-life-timeline-axis/now-label`、`flow-dash-summary`、`flow-life-perception-*`。**需要新增 CSS 的**：`flow-life-balance/flow-life-metric`、`flow-checkin-dash-habits`、`flow-focus-dash-hours`、`flow-focus-dash-destinations`、`flow-word-calendar`、`flow-activity-time-streak`、`flow-area-share-card`、`flow-area-status-card`。

---

## 附录 A：证据截图索引（`design/gaps/report/`）

| demo | 我们 | 说明 |
|---|---|---|
| `demo-总览.png` | `ours-overview.png` | 总览（390 宽全页拼接） |
| `demo-任务.png` `demo-项目.png` `demo-笔记.png` `demo-剪藏.png` `demo-领域.png` | `ours-tasks.png` `ours-projects.png` `ours-notes.png` `ours-clippings.png` `ours-areas.png` | 五个对象/领域页 |
| `demo-时间.png`（=人生余额） | `ours-time-人生余额.png` | 时间页默认子视图 |
| `demo-time-打卡统计.png` | `ours-time-打卡统计.png` | |
| `demo-time-番茄时钟.png` | `ours-time-番茄时钟.png` | |
| `demo-time-倒数纪念.png` | `ours-time-倒数纪念.png` | |
| `demo-time-人生余额.png` | `ours-time-人生余额.png` | |
| `demo-time-人生曲线.png` | `ours-time-人生曲线.png` | |
| `demo-time-字数统计.png` | `ours-time-字数统计.png` | |
| `demo-time-活跃时段.png` | `ours-time-活跃时段.png` | |
| `demo-desktop-总览.png` … `demo-desktop-时间.png` | `ours-desktop-overview.png`、`ours-desktop-areas.png` | 桌面抽检（1100 宽），未逐项审计 |

## 附录 B：复现命令

```bash
# demo：起服务（若已挂）
cd "/sdcard/嘿嘿/工作目录/可交互demo/21obsidian_sim_可交互版/21obsidian_sim_local" && setsid nohup python3 -m http.server 8765 &
# demo 截图（playwright，390×844，全页：先放开 .view-content 高度再 full_page）
#   见本次审计脚本 /tmp/audit/capture_demo.py（未入库），点击 .flow-core-report-tab / .flow-report-time-view-switch button 采集

# 我们：单页 HTML → 截图
node design/preview.js --view report --tab overview --out design/preview/x.html
bash design/shot.sh design/preview/x.html design/gaps/report/x.png 390 844
# 时间子视图需要预置 state.timeView（preview.js 不支持），本次用临时脚本：
#   /tmp/audit/preview_mine.js --tab time --timeView 字数统计 --out /tmp/audit/mine-time-字数统计.html
#   /opt/python/bin/python3 /tmp/audit/shot_mine.py <html> <png>   # 先放开 #root/body 高度再 full_page

# 真实库数据抽检（只读，不写库）
node design/preview-vault.js --view report --tab overview --out /tmp/audit/real-overview.html
```
