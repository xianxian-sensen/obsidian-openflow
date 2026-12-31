# TimeRiver UI 指南 · 遵循 OpenFlow 插件的 UI 系统

这份文档说明伴生安卓 App（TimeRiver）的界面如何落在 OpenFlow 插件的设计系统上：
哪些令牌直接沿用、哪些按手机触控做了最小放大、每个页面由哪些组件组成。

- 令牌源：`src/styles/imported.css`（`--flow-*`、`.obsidian-sim.theme-dark`）、`src/ui/presets.json`（mint 预设）、`src/ui/color.js`（派生规则）
- Android 实现：`android/res/values/`（浅色）、`android/res/values-night/`（深色）、`android/src/com/sensen/openflow/timeriver/ui/`
- 主题色：沿用插件默认 mint「薄荷」`rgb(140,205,170)` / 文字 `rgb(30,110,80)`，热力图 `#E9F7F0 → #C6ECD9 → #8FD8B6 → #4ABD8D`

## 1. 令牌映射

### 颜色（语义色，明暗同名覆盖）

| 插件令牌 | Android 资源 | 浅色 | 深色 |
| --- | --- | --- | --- |
| `--flow-surface` | `@color/flow_surface` | `#FFFFFF` | `#1E1E20` |
| `--flow-fill` | `@color/flow_fill` | `#EFEFF1` | `#2E2E32` |
| `--flow-fill-soft` | `@color/flow_fill_soft` | `#F2F2F4` | `#29292D` |
| `--flow-fill-hover` | `@color/flow_fill_hover` | `#E8E8EB` | `#38383C` |
| `--flow-fill-card` | `@color/flow_fill_card` | `#F4F4F5` | `#2E2E32` |
| `--flow-hairline` | `@color/flow_hairline` | `#E6E6E9` | `#303034` |
| `--flow-hairline-soft` | `@color/flow_hairline_soft` | `#E9E9EC` | `#2C2C2F` |
| `--flow-border` | `@color/flow_border` | `#E5E5E7` | `#38383C` |
| `--flow-text` | `@color/flow_text` | `#353538` | `#DCDCDE` |
| `--flow-muted` | `@color/flow_muted` | `#6F6F74` | `#A1A1A8` |
| `--flow-accent`（mint 文字色） | `@color/flow_accent` | `#1E6E50` | `#8CCDAA` |
| `--flow-primary`（mint 基色） | `@color/flow_primary` | `#8CCDAA` | `#8CCDAA` |
| `--flow-accent-strong` | `@color/flow_accent_strong` | `#4ABD8D` | `#4ABD8D` |
| `--flow-accent-tint` | `@color/flow_accent_tint` | `#E9F7F0` | `#2C3A34` |
| `--flow-danger` | `@color/flow_danger` | `#A3403C` | `#E08A85` |
| `--flow-warning` | `@color/flow_warning` | `#8A6D1F` | `#D8B45A` |

页面底色 `flow_bg` 取 `fill-soft` 与 `surface` 之间的层级（浅 `#F4F4F6` / 深 `#151517`），让白色 / 深灰卡片浮起；
所有布局与 Java 代码只引用语义名，不写死色值，明暗切换由 `values-night` 自动完成。

### 字号 / 圆角 / 间距 / 控件尺寸

| 插件令牌 | Android 资源 | 值 |
| --- | --- | --- |
| `--flow-font-tiny` | `@dimen/flow_font_tiny` | 10sp |
| `--flow-font-micro` | `@dimen/flow_font_micro` | 11sp |
| `--flow-font-small` | `@dimen/flow_font_small` | 12sp |
| `--flow-font-body` | `@dimen/flow_font_body` | 13sp |
| `--flow-font-title` | `@dimen/flow_font_title` | 14sp |
| `--flow-font-display-sm / display / display-lg` | `flow_font_display_sm / display / display_lg` | 18 / 22 / 26sp |
| 插件全色卡计时（收窄到面板数字尺度） | `flow_font_timer` | 32sp |
| `--flow-radius-sm / md` | `flow_radius_sm / md / lg` | 6 / 10 / 16dp |
| `--flow-space-pair / sibling / group / section` | `flow_space_pair / sibling / group / section` | 4 / 8 / 12 / 16dp |
| `--flow-touch-target` | `flow_touch_target` | 40dp |
| `--flow-btn-h`（桌面 28~30） | `flow_btn_h` / `flow_btn_h_sm` | 42dp（主按钮）/ 32dp（小按钮） |

手机端的有意偏差：圆角沿用插件（卡片 10dp、按钮 8dp、标签 5dp、芯片 6dp）；主按钮从桌面 30px 提到 42dp，
小按钮 32dp，图标按钮 36dp，状态格整行可点，满足触控最小尺寸；字号与间距不再放大，保持插件面板的紧凑密度。

### 字体与图标

- 字体：`sans-serif` / `sans-serif-medium`；计时数字统一 `fontFeatureSettings="tnum"`、`letterSpacing=-0.02`。
- 图标：`res/drawable/ic_*.xml`，lucide 风格 24×24、描边 1.8、圆头圆角，运行时按令牌着色（`flow_muted` / `flow_accent` / `flow_icon`）。
- 启动图标：`mipmap-anydpi-v26/ic_launcher`（`#1E6E50` 底 + 三行波浪，第三行用 `#C6ECD9`）。

## 2. 组件对应关系

| 插件界面元素 | Android 组件 | 说明 |
| --- | --- | --- |
| `.flow-daily-island` 毛玻璃胶囊 | `CapsuleView` | 药丸底、主题色 14% 混色 + 34% 描边、左侧 9dp 圆点与 18% 光晕、暂停时圆点 52% 透明度；36dp 高；点击展开暂停 / 继续 与停止，8 秒自动收起 |
| `.openflow-river-capsule` | `BallService` 悬浮窗 | `TYPE_APPLICATION_OVERLAY`，`TOP|START` + 绝对坐标：默认右下（距右 14dp、距底 64dp）；**按住可拖动**，拖动中放大 3%，松手吸附左右边缘并把位置比例写入 `flow_ui`；仅在有进行中河流、悬浮窗权限且首页开关打开时出现，空闲自停 |
| 面板卡片 / `flow-card` | `Flow.Card` / `FlowUi.card()` | `bg_card`：`flow_surface` + 1dp `flow_border` + 10dp 圆角 |
| 面板分段切换 | `Flow.Chip` / `FlowUi.chip()` | 6dp 圆角，选中 `flow_accent_tint` + `flow_accent` 文字；用于「跟随系统 / 浅色 / 深色」 |
| 状态标签 | `Flow.Tag` / `FlowUi.tag()` | 5dp 圆角、11sp medium；进行中用强调色，已暂停 / 未授权用中性 |
| 面板按钮 | `Flow.Button.Primary / Secondary / Small` | 主按钮 `flow_primary`（`#8CCDAA`）+ `flow_on_primary` 深色字，次按钮 `flow_fill`，均为 8dp 圆角（不再使用大药丸）；水波纹用 `ripple_btn_*` / `ripple_chip*` |
| 输入 / 列表行 | `Flow.Row` / `FlowUi.selectable()` | 系统 `selectableItemBackground` 水波纹 |
| 开关 | `ToggleView` | 44×26dp 自绘，开 = `flow_accent` 轨道 + `flow_on_accent` 滑块，避免厂商 Switch 样式漂移 |
| 河流时间线 | `DayRiverView` | 0–24 点轨道 + 当天真实活跃区间（`RiverState.activeIntervals`，与 `elapsed()` 同一套暂停裁剪）+ 当前时刻标记；不使用任何推测数据 |

### 图标按钮与顶部栏

顶栏：左侧标题（17sp medium）+ 日期 / 副标题（12sp muted），右侧 36dp 圆形图标按钮切换明暗；
底部导航是插件式悬浮 dock：56dp 高、18dp 圆角、`flow_surface` + `flow_hairline`、左右 14dp / 底部 10dp 留白；
图标 22dp + 11sp medium，选中色 `flow_accent`，未选中 `flow_muted`。

## 3. 页面

| 页签 | 类 | 内容 | 数据来源 |
| --- | --- | --- | --- |
| 河流 | `ui/HomeScreen` | 当前段卡片（名称、状态标签、32sp 等宽计时、开始 / 暂停时间与今日已流、今日河流、暂停↔继续 / 停止）；连接状态 2×2 格（知识库、Spool、通知、悬浮窗，可直接点按授权）；悬浮胶囊卡片（显示开关 + 同款胶囊预览 + 拖动提示）；页脚安全边界 | `RiverStore.read()` 快照，2 秒轮询 |
| 记录 | `ui/HistoryScreen` | 本机 spool 写入回执列表：操作图标、操作 · 河流名、当时已流与时间、批次文件名；空状态；清空本机记录 | `core/OpLog`（SharedPreferences，最多 50 条） |
| 设置 | `ui/SettingsScreen` | 存储与授权（知识库只读 / Spool 读写，状态 + 授权 / 重新授权）；系统权限（通知、悬浮窗、测试通知）；外观（明暗三选一、mint 主题色与三枚色板）；关于（版本、包名、安全边界） | `RiverStore.hasVault()/hasSpool()`、系统权限、`FlowTheme` |

交互约定：

- 页面只读 `ScreenHost`，不直接碰存储与权限；所有写操作走 `MainActivity.enqueueOp()`。
- 悬浮胶囊开关是持久的「是否显示」偏好（`flow_ui` 的 `ball_enabled`，默认开），与系统悬浮窗权限分离：
  无权限时拨动开关只跳系统授权页并提示；关闭时立即 `stopService` 并由 `BallService.onStartCommand` 再校验一次偏好，避免 `START_STICKY` 把胶囊复活。
- 暂停 / 继续 / 停止：用当前已确认快照调用 `RiverStore.enqueue()`，成功后写一条 `OpLog` 回执；失败只提示，不重试、不写第二条。
- 通知栏与胶囊里的动作走 `ActionReceiver` / `BallService`，同样是先 `read()` 校验再 `enqueue()`。
- 授权失败、文件缺失、spool 未授权等错误文案直接来自 `RiverStore` 的中文异常信息。

### 独立开始卡片

- 空闲且知识库 / Spool 已授权时展示，位于当前段卡片下方。
- 结构：标题 + 说明、名称输入框（`bg_input`，圆角 `flow_radius_md`、`flow_fill` 底 + `flow_hairline` 边）、分类 chips（`FlowUi.chip`，来自 `data.river.categories`）、主按钮「开始这段河流」。
- 提交后进入「待同步」状态：当前段卡片标签变为 `待同步`，说明行追加「等待 Obsidian 接收开始请求」，按钮区照常显示暂停 / 停止。

### 联动入口

- 首页当前段卡片下方：居中文字链「在 Obsidian 中打开」，点击 `action=panel`。
- 设置页「Obsidian 联动」分区：`LinkRow`（图标 + 标题/说明 + 外链箭头，整行可点），依次为插件面板 / 河流 / 行动页 / 报表 / 今日日记。
- 所有入口统一走 `ScreenHost.openInObsidian(action)`，宿主拼出 `obsidian://openflow?action=…` 并 startActivity。

## 4. 明暗主题

- `FlowTheme` 把 `system / light / dark` 写入 `flow_ui` SharedPreferences；`FlowActivity.attachBaseContext()` 用 `createConfigurationContext` 覆盖 `uiMode`，使 `values-night` 生效。
- `FlowActivity.applySystemBars()` 显式设置状态栏 / 导航栏底色与浅色图标标志，避免强制明暗与系统栏不一致。
- 顶栏月亮 / 太阳按钮直接切到与当前相反的显式模式；设置页三枚芯片可切回「跟随系统」。
- `BallService` 同样包了一层 `FlowTheme`，悬浮胶囊跟随 App 内选择的明暗；系统通知卡片由系统主题决定，但内部文字 / 背景使用同一套 `flow_*` 语义色。

## 5. 通知

- 渠道：`timer`（计时中，低优先级、无声音震动）、`capsule`（悬浮胶囊前台服务，低优先级）、`alert`（测试 / 提醒）。
- 布局：`res/layout/notification_timer_compact.xml`、`notification_timer_expanded.xml`，RemoteViews 可用的 `LinearLayout` / `TextView` / `ImageView`，颜色全部引用 `@color/flow_*`。
- 展开态：名称、状态行、等宽计时、暂停↔继续（`bg_note_action`）与停止（`bg_note_action_ghost`）两个 8dp 圆角按钮；点击分别发给 `ActionReceiver`。
- 通知文字颜色显式设置：名称 / 计时用 `flow_text`，状态行用单独的 `flow_notify_meta`（浅色 `#4A4A50` / 深色 `#E4E4E8`），避免系统通知灰色底上的 `flow_muted` 对比不足。
- 空闲时退化为普通文本通知「TimeRiver · 空闲 · 等待 Obsidian 开始一段河流」，不显示动作按钮。

## 6. 构建与验证

```sh
cd android
./build.sh            # 输出 build/TimeRiver-debug.apk（已签名）
```

构建脚本不依赖 Gradle / AndroidX，只用 `aapt2 + javac + d8 + zipalign + apksigner`，默认读取
`$ANDROID_HOME`（或 `/opt/android-sdk`）下的 `platforms/android-34/android.jar` 与 `build-tools/34.0.0`。

界面验证：使用 Robolectric 4.18（native graphics，390×844dp @2x）实例化 `MainActivity` 并绘制：
浅色 / 深色、空闲 / 进行中 / 已暂停、记录页、设置页、展开胶囊、通知布局均已出图，截图见 `docs/screenshots/`。
另外用触摸事件序列验证了胶囊的拖动手势（拖动回调、位移、松手结束，且拖动不误触发展开）与点击展开 / 收起，以及悬浮胶囊开关的持久化行为。
**尚未在 Android 真机上做视觉、触控与悬浮窗验收**，尤其是 SAF 授权流程、通知动作与 `TYPE_APPLICATION_OVERLAY` 行为。

截图（左起：进行中浅色、已暂停浅色、深色进行中）：

| `docs/screenshots/home-light.png` | `docs/screenshots/home-paused-light.png` | `docs/screenshots/home-dark.png` |
| --- | --- | --- |
| ![进行中](docs/screenshots/home-light.png) | ![已暂停](docs/screenshots/home-paused-light.png) | ![深色](docs/screenshots/home-dark.png) |

## 7. 源码索引

```
android/
├─ AndroidManifest.xml
├─ build.sh
├─ docs/UI-GUIDE.md · docs/screenshots/
├─ res/
│  ├─ values/           colors.xml · dimens.xml · strings.xml · styles.xml · themes.xml
│  ├─ values-night/     colors.xml · themes.xml
│  ├─ color/            nav_item_tint.xml（导航图标选中着色）
│  ├─ drawable/         背景 / 水波纹 / 15 个矢量图标 / 启动图标前景
│  ├─ layout/           activity_main.xml · notification_timer_compact.xml · notification_timer_expanded.xml
│  └─ mipmap-anydpi-v26/ ic_launcher.xml · ic_launcher_round.xml
└─ src/com/sensen/openflow/timeriver/
   ├─ MainActivity.java · SettingsActivity.java
   ├─ core/             RiverStore.java · RiverState.java · OpLog.java
   ├─ svc/              TimerService.java · BallService.java · ActionReceiver.java · BootReceiver.java
   └─ ui/               FlowUi.java · FlowTheme.java · FlowActivity.java · ScreenHost.java
                        HomeScreen.java · HistoryScreen.java · SettingsScreen.java
                        CapsuleView.java · DayRiverView.java · ToggleView.java
```
