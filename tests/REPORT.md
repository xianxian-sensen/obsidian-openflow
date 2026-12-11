> **2026-12-11 更新**：本报告记录的 11 个已知 bug 已全部修复，对应 `{ todo: true }` 用例已转为普通回归用例（`回归：…`），现在失败会真的让套件变红；下面的「现存 bug」章节保留为历史记录。

# OpenFlow 离线测试台报告（tests/）

> 目标：给 `/root/workspace/openflow`（Obsidian 插件，esbuild 打包为 `main.js`）搭一个不依赖 Obsidian、可重复运行的离线测试台，区分「测试台问题」与「插件真 bug」。
> 约束遵守：只新增/修改 `tests/`，没有改动 `src/`、`styles.css`、`main.js`、`package.json`、`scripts/`。

- 运行命令：`cd /root/workspace/openflow && node --test tests/*.test.js`（等价 `npm test`）
- 最近一次运行（2026-12-11，TZ=Asia/Shanghai）：`tests 69 / pass 58 / fail 0 / cancelled 0 / todo 11`，退出码 0，耗时约 0.7–1.0s。
- `todo` 是**已确认的插件真 bug**：测试按「正确行为」写断言、标记 `{ todo: true }`，所以套件保持绿色，但输出里会逐个打印 TODO 失败原因。这样既没有为了通过而改期望，也能在 CI 里稳定运行。
- 覆盖的必须项：`mock-obsidian.js`、jsdom 引导与 `require('obsidian')` 拦截、`load.test.js`（onload/3 视图/命令、mock 小库、core 关键路径、三个视图逐页签、专注 tick）、`model.test.js`（8 个纯函数及边界）。

---

## 1. 测试台结构

| 文件 | 作用 |
| --- | --- |
| `tests/mock-obsidian.js` | CommonJS 的内存版 Obsidian 宿主 API（Plugin/ItemView/Modal/Setting/Notice/Menu/TFile/TFolder/Vault/MetadataCache/Workspace/FileManager/Platform 等），以及 mini-YAML 编解码器、`__mock` 测试辅助。 |
| `tests/register.js` | 测试引导：jsdom 的 `document/window` → `globalThis`；给 `Element.prototype` 打 Obsidian 的 DOM 扩展；用 `Module._load` 把 `require('obsidian')` 指向 mock；安装确定性计时器；导出 `createApp/createLeaf/flush/waitFor/reset/runIntervalsOnce`。 |
| `tests/load.test.js` | 43 个集成测试：插件生命周期 + core + 三个视图 + 设置/弹窗 + 工作区事件/命令 + bug TODO。 |
| `tests/model.test.js` | 26 个纯函数测试：`dayKey/localStamp/countWords/routeFor/inferRoute/streak/countdownDays/periodBounds/safeTitle` + `routes/one/常量` + bug TODO。 |
| `tests/REPORT.md` | 本文件。 |

### 加载方式（关键）
1. `register.js` 先创建 jsdom，再把 `document/window/Element/Event/...` 挂到 `globalThis`（插件 bundle 直接引用裸 `document/window/navigator`）。
2. 拦截 require：
   ```js
   const origLoad = Module._load;
   Module._load = function (request, parent, isMain) {
     if (request === 'obsidian') return origLoad.call(this, require.resolve('./mock-obsidian.js'), parent, isMain);
     return origLoad.apply(this, arguments);
   };
   ```
3. 给 `Element.prototype` 补 Obsidian 运行时扩展：`createEl/createDiv/createSpan/createSvg/empty/detach/setText/appendText/getText/setAttr/getAttr/addClass/removeClass/toggleClass/hasClass/setCssStyles/setCssProps/find/findAll/insertAfter/on/off`。
4. 计时器：`window.setInterval` 只登记不调度（避免视图/主循环的 interval 让 `node --test` 永不退出）；测试需要时用 `env.runIntervalsOnce()` 手动触发一轮。`window.setTimeout` 用真实 Node timer 并 `unref()`，所以 `main.js:23 refreshViews()` 的 150ms 节流不会挂住进程。
5. 每个测试前 `env.reset()`：清 DOM、Notice、打开的 Modal、interval 登记和 mock 缺口日志；`afterEach` 统一断言「没有 mock 缺口 / 没有内部异常被 `guard` 吞掉」。

---

## 2. mock 覆盖了哪些 API

按插件实际解构/调用的名字逐个实现（`grep "require('obsidian')"` 只出现在 5 个源文件，解构名共 18 个）。

### 类 / 单例
- `Plugin`：`loadData/saveData/registerView/addSettingTab/addRibbonIcon/addCommand/registerEvent/registerInterval/registerDomEvent/registerMarkdownPostProcessor/registerObsidianProtocolHandler/addStatusBarItem/registerHoverLinkSource`，`manifest`（id/version 提供）。
- `ItemView`：`containerEl/contentEl/leaf/app/addAction/onOpen/onClose/registerInterval/getViewType/getDisplayText/getIcon/getState/setState`。
- `MarkdownView`：`file/editor`（`getValue/setValue/getSelection/replaceSelection` 等假编辑器）。
- `Modal`：`modalEl/titleEl/contentEl/containerEl/open/close/setTitle/setContent/onOpen/onClose`。
- `Setting`：`setName/setDesc/setHeading/setClass/setTooltip/setDisabled/addButton/addText/addTextArea/addToggle/addDropdown/addExtraButton/clear`。
- `ButtonComponent / TextComponent / TextAreaComponent / ToggleComponent / DropdownComponent / ExtraButtonComponent`：常见的 `setX/onClick/onChange`。
- `PluginSettingTab`：`containerEl/display/hide`。
- `Notice`：内存记录 + `Notice._all`（测试可读全部通知）。
- `Menu / MenuItem`：`addItem/addSeparator/showAtMouseEvent/showAtPosition/hide`，`setTitle/setIcon/setChecked/setDisabled/onClick`。
- `TFile / TFolder / TAbstractFile`：`path/name/basename/extension/parent/children/stat/vault`；`TFolder.isRoot()`。
- `Vault`（内存文件树）：`getAbstractFileByPath/getMarkdownFiles/getFiles/getAllLoadedFiles/root/create/createFolder/read/cachedRead/readBinary/createBinary/process/modify/append/rename/delete/trash/on/offref/trigger/adapter`；`adapter` 有 `exists/stat/read/write/append/mkdir/rmdir/list/basePath`。`vault.rename(TFolder)` 会像 Obsidian 一样连子树路径一起移动。
- `MetadataCache`：`getFileCache/getCache/getFirstLinkpathDest/fileToLinktext/on/trigger/offref`（frontmatter 走 mini-YAML，links/tags/headings 也解析）。
- `Workspace / WorkspaceLeaf`：`on/trigger/offref/onLayoutReady/getLeaf/getLeavesOfType/getRightLeaf/getLeafById/getActiveFile/getActiveViewOfType/revealLeaf/iterateAllLeaves/openLinkText/openPopoutLeaf/getMostRecentLeaf`；Leaf 有 `setViewState/getViewState/openFile/reveal/detach/setPinned`，`setViewState` 会从 `Plugin.registerView` 的工厂实例化视图并调用 `onOpen()`。
- `FileManager`：`processFrontMatter/renameFile/createNewMarkdownFile/trashFile/generateMarkdownLink/getNewFileParent`。
- `Platform`：桌面/移动各布尔位（当前固定桌面端）。
- `Component`：`registerEvent/registerInterval/registerDomEvent/load/unload`。

### 函数
- `normalizePath`（`\\`→`/`、折叠斜杠、去首尾斜杠、`''`→`'/'`）。
- `parseYaml / stringifyYaml`：mini-YAML，支持插件用到的子集（扁平映射、块序列、`- key: value`、流式 `[a, b]`、引号标量、数字/布尔/null、中文键）。
- `prepareSimpleSearch`、`parseLinktext`、`setIcon`（写 `data-icon`）。
- `requestUrl`：**故意抛错** `MOCK_MISSING: ... 离线测试台不联网（插件不应在此环境发起网络请求）`（插件当前没有调用它）。

### mock 缺口的显式策略
- 未实现的 API 不会静默返回 `undefined`：调用处会抛 `MOCK_MISSING: obsidian.<x> 未实现（测试台缺口，不是插件 bug）`，并写入 `__mock.MISSING`。
- `register.js` 的 `afterEach` 会断言 `MISSING` 为空、`console.error`/Notice 中没有 `MOCK_MISSING|is not a function|Cannot read propert…` 这类内部错误。也就是说：“缺 API”会被测试台明确报出来，而不会被误判成插件行为。
- 已知的显式未实现（当前插件未调用）：`createEl({prepend})`、`Element.on(event, selector, cb)` 选择器形式、`requestUrl`。

---

## 3. mock 的假设与限制（读结果时要知道）

1. **YAML 标量保持字符串**：mock 的 `parseYaml` 不会把 `2026-12-11` / `2026-12-11T09:00` 转成 `Date`。真实 Obsidian 的 `parseYaml`（js-yaml）在默认 schema 下**可能**把时间戳转成 `Date`；如果真是这样，插件里 `String(r.fm['计划开始']).slice(0,10)` 这类写法在真机会得到 `"Thu Dec 11"` 而不是 `"2026-12-11"`。这一条无法离线定论，列在「未验证风险」而不是 bug 清单。插件自身写回的都是字符串，所以 mock 与插件约定一致。
2. **事件总线是同步的**：`metadataCache.on('changed')`、`vault.on('create'/'rename'/'delete')`、`workspace.on('file-open'/'editor-change'/…)` 都同步触发。真实宿主有异步/去抖/文件监听，重命名竞争、双击竞态无法在 mock 里复现。
3. **计时器**：`setInterval` 不真正调度；`setTimeout` 真实但 `unref`。`main.refreshViews()` 的 150ms 重渲染可能在断言之后才发生，测试里一般直接 `view.render()` 或 `waitFor(...)`。
4. **DOM 无布局**：jsdom 没有 `getBoundingClientRect`/CSS 计算/滚动，SVG 只验证“节点创建成功、不抛错”，不验证像素、颜色、响应式。`styles.css` 完全没有被加载或校验。
5. **编辑器是假的**：`MarkdownView.editor` 只实现 `getValue/setValue/getSelection/replaceSelection` 等少数方法；真实 CodeMirror 的键盘、I/O、折叠行为未覆盖。
6. **系统能力**：`Notification.permission='denied'`（`systemNotify` 的 granted 分支不触发）；`navigator.clipboard` 是内存桩；`Platform.isMobile=false`（移动端分支不执行）。
7. **持久化**：`saveData` 只是 `structuredClone` 存内存，没有真正 `data.json` 序列化/反序列化；没有旧版本数据迁移场景（插件本身也没有迁移代码）。
8. **Bases / Dataview**：插件写入的 ```base 代码块、`.base` 文件只作为文本存在，没有被 Obsidian 求值/渲染。
9. **TFile.stat** 始终存在且为 mock 时间戳；真实文件系统 `ctime/mtime`、`adapter` 二进制/trash 语义未验证。
10. **ItemView/Leaf 生命周期是简化版**：没有真实的 detach/leaf 复用/Component 自动清理；`registerInterval` 注册的 interval 不会被自动取消（mock 只登记）。

---

## 4. 没有测到的插件路径及原因

| 路径 | 原因 |
| --- | --- |
| 移动端分支：`Platform.isMobile` 时 `popout()` 用 `QuickModal`、启动面板布局差异 | mock 固定桌面端；写死 Platform 会漏掉桌面分支，而手机分支可在同一套测试里另写（本轮优先桌面）。 |
| 系统通知 granted 分支、`checkReminders` 的「倒数纪念」提醒、`tick` 的活跃小时采集 | 依赖宿主权限/可见性/真实时间推进；活跃小时还需 `document.visibilityState='visible'` + 真实 MarkdownView 在前台。 |
| 面板的拖拽（快捷动作排序、草稿拖入编辑器）、右键菜单定位、Modal focus trap/Esc/点遮罩关闭 | jsdom 无 DataTransfer/布局/焦点管理语义；`Menu` mock 只记录标题和回调。 |
| `monthCalendar` 的月份前后翻页、收藏分组弹窗提交、习惯归档/恢复、倒数「创建日程」全流程 | 冒烟脚本手测通过，但为控制测试规模/稳定性未全部固化成断言（翻页会重复渲染下拉等）。 |
| `main.view` 的 popout 桌面分支、`openSettings` 命令、`initialize`/`today`/`focus` 命令回调 | 只覆盖了 `complete` 命令回调；其余命令是 `openXxx` 的薄封装，风险低（view 层已单测）。`popout` 桌面分支在冒烟中跑过（生成 `openflow-panel` 叶子），未纳入自动断言。 |
| `core.exportPoster` 的 SVG 内容正确性、`relatedBase/insertRelated` 生成的 Base 语法能否被 Obsidian 正确求值 | 需要真实 Obsidian/Base 引擎；测试只断言文件生成、内容前缀和 YAML 结构。 |
| `settings.js` 里「按当前规则归位全部对象」的完整 UI 交互、模板打开、提醒推迟（snooze）持久化 | UI 点击链较长，已覆盖设置渲染/诊断按钮；其余为同一批 `p.core.*` 调用的薄包装。 |
| `Main.onunload` 对 registerEvent/interval 的回收 | mock 的 Component 不会自动 offref/clearInterval；只验证了主题 CSS 变量清理。 |
| 真机 `parseYaml` 对日期标量的类型、`file.stat` 真实时间、文件系统监听竞争 | 需要真实 Obsidian，见第 3 节假设。 |

---

## 5. 发现的插件真 bug（按严重度排序）

> 复现都可以在 `tests/` 的 TODO 用例里找到；`文件:行` 为源码位置（压缩风格的长行）。

### S1（高）面板「关联文档」选什么都会写进 `关联笔记` 字段
- 位置：`src/core.js:37`（`addLink`）+ `src/panel.js:30`（`pickLink` 传参）
- 现象：`addLink(path,target,type)` 的 `type` 契约是对象类型名（`Task/Project/Info` 等），但面板下拉框把**字段显示名** `'关联任务' | '关联项目' | '关联领域' | '关联笔记' | '关联'` 直接传进去；`M.OBJECTS['关联任务']` 不存在，于是 `key = '关联' + (undefined || '笔记') = '关联笔记'`。用户在「关联文档」里选「关联任务/关联项目/关联领域」都只会追加到 `关联笔记`。
- 复现：`await plugin.core.addLink(a,'任务/目标.md','关联任务')` → 读 `a` 的 frontmatter，只有 `关联笔记` 被写入；`tests/load.test.js` 的 `BUG(todo)：面板「关联文档」把任意关联字段都写进 关联笔记`。
- 影响：关联关系写错字段，面板/设置里按「关联任务」等字段筛选会漏数据，且字段越写越乱。

### S2（中）默认「常用动作」9 项里有 5 个 id 在动作表里不存在，常用页签只显示 4 张卡；对应功能也没有其他入口
- 位置：`src/model.js:4`（`DEFAULT_SETTINGS.quickActions`）+ `src/panel.js:47`（`)`常用`` 用 `actions()` 结果过滤）+ `src/panel.js:32`（`actions()` 列表）
- 现象：默认 `quickActions = ['complete','theme','copy-path','unfold','fold','schedule','clean-properties','accent','copy-link']`，而 `actions()` 只有 `complete/theme/schedule/accent/...`；`copy-path/unfold/fold/clean-properties/copy-link` 没有卡片，`ids.map(...).filter(Boolean)` 静默丢弃 → 常用页签只有 4 张卡（其余 5 个功能在 `main.runAction` 里有实现，但除了 `complete` 命令外**没有任何 UI/命令入口**，属于不可达死代码）。
- 复现：打开面板 → 动作 → 常用，`document.querySelectorAll('.flow-action-card').length === 4`；`tests/load.test.js` 的 `BUG(todo)：默认 quickActions 中 5 个 id 没有对应的动作卡片…`。
- 影响：用户看到的默认快捷动作缺失一半；复制路径/链接、折叠、清理空属性等能力不可发现。

### S3（中）自定义路由覆盖默认规则后，旧默认目录里的对象不再自动归位，设置页「归位全部」也无效
- 位置：`src/core.js:16`（`routeFile` 的 `registered = routes.some(r => r.folder === parent)` 守卫）
- 现象：`routes()` 按 `(type,value)` 去重、自定义规则在前，因此把 `Task/Doing` 改到 `任务/进行中` 后，默认规则 `Doing → 任务` 被去掉；`任务` 不在 `routes().folder` 集合里，位于 `任务/` 的笔记被当成「自由区」，`routeFile` 直接 return。设置页「按当前规则归位全部对象」会对这些文件计数，但一个都不会移动。
- 复现：
  ```js
  plugin.settings.routes = [{ type:'Task', field:'Status', value:'Doing', folder:'任务/进行中' }];
  await plugin.core.routeFile(app.vault.getAbstractFileByPath('任务/写测试.md'));
  // 期望 任务/进行中/写测试.md，实际仍在 任务/写测试.md
  ```
  `tests/load.test.js` 的 `BUG(todo)：自定义路由覆盖默认规则后…`。
- 影响：新增一条规则会静默停掉原目录的自动路由，且「归位全部」给出误导性成功提示。

### S4（中）`core.periodic()` 生成周/月/季/年笔记时写死 `笔记/Log`，忽略 `settings.dailyFolder`
- 位置：`src/core.js:38`
- 现象：`daily()` 用 `settings.dailyFolder`（`core.js:26 dailyPath`），但 `periodic()` 里 `const path = \`笔记/Log/${title} - ${label}笔记.md\`` 是硬编码。用户把「日笔记文件夹」改成 `日记` 后，日笔记进 `日记/`，周/月/季/年笔记仍进 `笔记/Log/`，两个体系分裂；`getCaptures` 只扫 `dailyFolder`，旧目录里的内容也不再统计。
- 复现：`plugin.settings.dailyFolder='日记'; (await plugin.core.periodic('week')).path` → `笔记/Log/2026-12-07 - 周笔记.md`；`tests/load.test.js` 的 `BUG(todo)：periodic 生成周/月/季/年笔记时忽略 settings.dailyFolder`。
- 影响：设置项对 4 种周期笔记无效，目录结构不一致。

### S5（中低）关闭「打卡」会连带隐藏「倒数与纪念」分区
- 位置：`src/panel.js:60`（`renderHabits` 在 `habitsEnabled === false` 时 `return`，而 `this.renderCountdowns()` 在同一函数末尾）
- 现象：倒数纪念与打卡习惯无关，但 `habitsEnabled=false` 时直接 `empty(...); return;`，倒数分区、添加/归档倒数按钮全部消失。
- 复现：`settings.habitsEnabled=false` → 面板「打卡」页签 textContent 不含「倒数」；`tests/load.test.js` 的 `BUG(todo)：关闭打卡后「倒数与纪念」分区也被隐藏`。
- 影响：一个开关误伤另一个功能。

### S6（中低）`capture()` / `setHabit()` 只校验日期格式，接受不存在的日历日期并生成怪文件名
- 位置：`src/core.js:28`（`capture` 的 `/^\d{4}-\d{2}-\d{2}$/`）、`src/core.js:39`（`setHabit` 无校验）、`src/model.js:7`（`dayKey` 对形如日期的字符串原样返回，不校验真实性）
- 现象：`capture('x','2026-13-45')` 不抛「日期无效」，而是创建 `笔记/Log/20261345 - 日笔记.md`（frontmatter `日期: 2026-13-45`）；`setHabit('h','2026-13-45',true)` 同样通过并创建该类文件。
- 复现：`await plugin.core.capture('x','2026-13-45')`（不 reject）；`tests/load.test.js` 的 `BUG(todo)：core.capture 只校验日期格式…`、`BUG(todo)：setHabit 与 dailyPath 接受不存在的日历日期`。
- 影响：调用方（协议处理器、外部脚本、面板日期被清空等）可写入脏日期文件，后续报表/连续天数统计被污染。

### S7（中低）`remindersEnabled` 不在默认设置里：设置页显示「未勾选」但提醒默认是开着的
- 位置：`src/model.js:4`（`DEFAULT_SETTINGS` 无 `remindersEnabled`）+ `src/settings.js:26`（checkbox `!!p.settings[key]`）+ `src/main.js:30`（`if(this.settings.remindersEnabled===false)return;`）
- 现象：默认 `undefined` → `checkReminders` 会执行（默认启用），但设置页「启用计划提醒」复选框显示未勾选。用户以为关着；点一下变成 `true` 仍开，要再点一下才真的关。语义变成「勾选=保持默认开启、取消勾选才关」。
- 复现：默认启动后检查 `plugin.settings.remindersEnabled === undefined` 且 `checkReminders` 会弹提醒；设置页 `input[aria-label="启用计划提醒"].checked === false`。`tests/load.test.js` 的 `BUG(todo)：remindersEnabled 默认未定义…`。
- 影响：提醒开关的 UI 与运行时行为不一致，容易误判。

### S8（低）`safeTitle` 先截断后没再清理尾部「.」：长标题可能以非法点号结尾
- 位置：`src/model.js:18`
- 现象：`safeTitle('x'.repeat(149)+'.yy')` 先 `replace(/\.+$/,'')`（末尾是 y，不处理）再 `slice(0,150)`，正好截到第 150 个字符 `.`，返回以 `.`` 结尾的标题；Obsidian/文件系统对结尾点号的处理因平台而异。
- 复现：`M.safeTitle('x'.repeat(149)+'.yy').endsWith('.') === true`；`tests/model.test.js` 的 `BUG(todo)：safeTitle 截断可能留下尾部非法点号`。
- 影响：边界长标题仍可能产生不受欢迎的文件名（不致命）。

### S9（低）`dayKey` / `localStamp` 对非法输入返回 `"NaN-NaN-NaN"` / `"...TNaN:NaN"`
- 位置：`src/model.js:7,8`
- 现象：`dayKey('hello')` → `"NaN-NaN-NaN"`；`localStamp('nope')` → `"NaN-NaN-NaNTNaN:NaN"`。字符串不匹配日期正则时直接 `new Date(...)`，没有 `isNaN` 兜底。下游可能把它当文件名/日期键写入。
- 复现：`M.dayKey('hello')`；`tests/model.test.js` 的 `BUG(todo)：dayKey 对非法字符串返回 "NaN-NaN-NaN"…`。
- 影响：错误输入被静默转成奇怪字符串，排错困难。

### S10（低）`startSprint` 不校验时长/目标，可创建已经结束或 NaN 的冲刺
- 位置：`src/core.js:48`
- 现象：`startSprint(path, -5, -100)` 不抛错，`end = Date.now() - 300000`，下一秒 `tick` 就会 `stopSprint`；`startSprint(path, 'abc', ...)` 会得到 `NaN` 时间。UI 里「开始写作冲刺」有 `1..720 && >0` 校验，但 core 层没有。
- 复现：`await plugin.core.startSprint(file.path, -5, -100)`；`tests/load.test.js` 的 `BUG(todo)：startSprint 不校验负时长/负目标…`。
- 影响：只有绕过 UI（协议/脚本/命令）时才暴露；属防御性缺失。

### S11（低/边界语义）每年重复的 2 月 29 日在非闰年漂移到 3 月 1 日
- 位置：`src/model.js:16`
- 现象：`countdownDays({date:'2024-02-29',yearly:true}, '2026-02-28')` 返回 `1`：`setFullYear(2026)` 把 2/29 滚成 3/1。是否算 bug 取决于产品语义（生日记 2/28 还是 3/1）；当前行为没有提示。
- 复现：见 `tests/model.test.js` 的 countdownDays 用例注释。
- 影响：闰日纪念/生日在非闰年可能错一天（需要产品确认）。

---

## 6. 未验证风险（不足以定论，但建议关注）

- **R1 YAML 时间戳类型**：真实 Obsidian `parseYaml` 若把 `2026-12-11` 解析成 `Date`，插件的 `String(r.fm['计划开始']).slice(0,10)`（`reports.js:36` 附近 ActionView 日期输入）、`String(...)` 比较等会得到非预期字符串。mock 按字符串实现，无法离线判断宿主行为。建议在真机用 `app.metadataCache.getFileCache(file).frontmatter['计划开始']` 打印类型确认。
- **R2 时区边界**：`ReportView.within()`（`reports.js:24`）用 `stamp(v)`，而 `new Date('2026-12-07')` 被解释为 UTC 零点；在 UTC 负时区，范围起始日的 date-only 记录会落到本地 00:00 之前，统计边界可能差一天。当前测试环境 `Asia/Shanghai`（UTC+8）不触发，属未验证风险。
- **R3 `relatedBase(type,target)` 的 `target` 参数未被使用**（`core.js:33`）：`insertRelated` 生成的过滤只按类型和双向链接，不看传入目标；当前调用方也只传 `type` 和当前文件，暂未造成功能问题，但参数名有误导。
- **R4 `countWords` 对 CJK 扩展 B 区**（如 `𠀀`）会走 `\p{L}+` 合并成一个词，不是按字计数；这是正则范围的已知局限（`model.js:5`）。

---

## 7. 测试台自己修过的问题（避免误判）

1. **DOM `createEl` 未挂载**：第一版 `Element.prototype.createEl` 只创建元素但没 `appendChild`，导致 `ReminderModal` 的标题/正文不出现，一度看起来像插件提醒弹窗内容缺失。已改为「默认 append 到调用元素（或 `o.parent`）」，与 Obsidian 行为一致。
2. **`vault.rename(TFolder)` 不更新子树路径**：`Core.renameArea` 会重命名领域文件夹；mock 起初只改文件夹自身，子文件路径仍是旧前缀，导致索引/断言错乱。已按 Obsidian 语义递归更新子树路径并对每个子文件触发 `rename` 事件。
3. **`TFolder` 不支持 rename**：`_assertFile` 只接受 TFile，直接抛 `Expected a TFile`；已放宽为 TFile/TFolder。
4. **测试里的错误期望（非插件 bug）**：`core.complete` 的种子任务原先放在 `任务/Doing` 子目录，而按默认路由 `Doing → 任务`，`任务/Doing` 不是注册目录（插件把它当自由区）。改为把种子放在 `任务/` 后，完成归位符合预期；这反过来说明「自由区」守卫是插件有意设计（但 S3 暴露出它对自定义规则覆盖的副作用）。
5. **同步 `afterEach` 缺口检查**：任何 `MOCK_MISSING`、`xxx is not a function` 等都会让测试失败并指出首个缺口，避免“mock 没实现 → 插件看起来没干活”的误判。

---

## 8. 维护建议

- 新增插件功能时：先在 `mock-obsidian.js` 补最小实现（不要静默 `undefined`），再在 `load.test.js` 加“能渲染 + 关键数据”的断言；已知缺陷用 `{ todo:true }` 按正确行为写断言。
- 断言视图“渲染成功”的标准写法：`assert.equal(/暂时无法显示|读取失败/.test(view.contentEl.textContent), false)`——面板有 try/catch，不这样写会漏掉子渲染异常。
- 断言异步面板刷新：`view.render()` 后 `await env.flush()`；时间线等 `renderCapture` 异步内容用 `env.waitFor(...)`，不要裸 `sleep`。
- 跑全套仍是秒级：`node --test tests/*.test.js`（当前 69 用例 < 1s）。若后续增加文件监听/真实 timer 场景，建议仍沿用假 `setInterval` 手动 `runIntervalsOnce()`，否则测试进程会挂住。
