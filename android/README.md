# TimeRiver · OpenFlow 伴生河流 App

按《OpenFlow-河流-App协作规范》搭建的 Android companion app，包名 `com.sensen.openflow.timeriver`，`minSdk 26`、`targetSdk 34`。
界面遵循 OpenFlow 插件的 `--flow-*` 设计令牌（mint 主题、浅色 / 深色两套资源），详见 [UI-GUIDE.md](UI-GUIDE.md)。

## 当前能力

**界面（三页签 + 底部导航）**

- **河流**：当前段卡片（名称、状态标签、32sp 等宽计时、开始 / 暂停时间、今日已流、今日河流时间线、暂停↔继续 / 停止）；连接状态 2×2 格；悬浮胶囊卡片（显示开关 + 胶囊样式预览 + 拖动提示）。
- **记录**：本机 spool 写入回执列表（暂停 / 继续 / 停止、当时已流、批次文件名），区分「待同步 / 已生效 / 已跳过 / 已拒绝 / 已移除」并显示插件给出的原因，支持清空本机记录。
- **设置**：知识库（只读）与 Spool（读写）SAF 授权、通知 / 悬浮窗权限、测试通知、明暗主题（跟随系统 / 浅色 / 深色）、mint 主题色说明、版本与安全边界。
- 顶栏右侧按钮一键切换明暗；深色令牌对齐插件 `.obsidian-sim.theme-dark`。

**伴生能力**

- `TimerService`：常驻通知镜像 `data.json` 的当前段，展开后可直接暂停 / 继续 / 停止。
- `BallService`：有进行中的河流、已授权悬浮窗且开关打开时，在其它应用上层显示胶囊；按住可拖动（松手吸附左右边缘并记住位置），点击展开操作，8 秒自动收起，空闲自停。首页开关关闭后立即停服务并记住偏好。
- 通知栏与胶囊动作都经 `ActionReceiver` / `BallService` 校验当前快照后，只向 `spool/` 写一个批次；`MainActivity` 的按钮走同一条 `RiverStore.enqueue()` 路径。
- App 只读取 `data.json` 的 `river.running` 快照；不修改河流 Markdown、任务文件或 `data.json`（`SettingsActivity` 现在作为跳转到「设置」页签的兼容入口）。

## 独立开始

- 空闲且完成知识库 / Spool 授权后，首页显示「独立开始」卡片：填名称、选分类（分类来自 `data.river.categories`），点「开始这段河流」。
- App 只写一个 `spool` 批次：`{ op: "start", at, rid, name, category }`，不改 `data.json`。
- 插件 1.8.4+ 在空闲时消费该批次并创建 `data.river.running`；若已有计时、名称无效或时间超前超过 2 分钟，会写入拒绝回执并消费批次；超过 15 分钟的旧请求直接丢弃。
- 提交后 App 先显示「待同步」的乐观计时，首页、通知栏、悬浮胶囊共用这同一份状态；`data.json` 出现进行中的河流后自动切换为真实状态，15 分钟未同步会自动放弃本地假状态。
- 待同步期间的暂停 / 继续 / 停止仍走原 spool 批次，插件按 `at` 排序后依次应用。

## Obsidian 联动

- 首页「在 Obsidian 中打开」与设置页「Obsidian 联动」通过自定义协议唤起插件视图：
  `obsidian://openflow?action=panel|river|action|report|today`
- 对应插件版本：1.7.6（`src/main.js` 的 `handleProtocol` 负责按 `action` 路由）。
- 唤起失败（未安装 Obsidian 或没有应用处理该协议）时给出提示，不影响 App 内功能。

## 单独获取安卓端

只想安装 App：直接到 GitHub Releases 下载 `TimeRiver-debug.apk` 或 `TimeRiver-release.apk`。

只想拉取并修改安卓端源码：用 Git 稀疏检出，只展开 `android/`，不必下载插件侧源码：

```bash
git clone --filter=blob:none --sparse https://github.com/xianxian-sensen/obsidian-openflow.git
cd obsidian-openflow
git sparse-checkout set android
cd android
```

然后按下文「构建」一节运行 `bash build.sh`。

## 构建

需要 Android SDK `android.jar`、`aapt2`、`d8`、`zipalign`、`apksigner` 与 `javac`（无 Gradle / 无 AndroidX）。
脚本默认读取 `$ANDROID_HOME`（或 `/opt/android-sdk`）下的 `platforms/android-34` 与 `build-tools/34.0.0`，也可用环境变量覆盖：

```sh
ANDROID_JAR=/path/to/android.jar \
AAPT2=/path/to/aapt2 \
D8_JAR=/path/to/d8.jar \
./build.sh
```

输出：`build/TimeRiver-debug.apk`（首次构建会在 `android/` 生成本地调试签名 `debug.keystore`，已加入 `.gitignore`）。

## 发布签名

调试包使用本地 `debug.keystore`，不能用于发布。稳定版用独立发布密钥，并且**签名必须与后续升级保持一致**：

```bash
RELEASE=1 KEYSTORE=/path/to/openflow-release.keystore \
KS_PASS=*** KEY_ALIAS=openflow KEY_PASS=*** \
bash android/build.sh
# 产物：android/build/TimeRiver-release.apk
```

- 密钥库与密码不要提交到仓库（`.gitignore` 已忽略 `*.keystore`）。
- 调试包与发布包签名不同，手机上不能互相覆盖安装：从调试包切到发布包需先卸载（会清空本机授权与操作回执）。

## 界面验证

使用 Robolectric（native graphics，390×844dp @2x）离线渲染了浅色 / 深色、空闲 / 进行中 / 已暂停、记录页、设置页、展开胶囊与通知布局，并验证胶囊拖动手势与悬浮胶囊开关；截图在 [`docs/screenshots/`](docs/screenshots/)。
尚未在 Android 真机上做视觉、触控、SAF 授权与悬浮窗验收。

## 版本记录

- 1.3.3（20）：协作一致性修复——记录页区分「已生效 / 已跳过 / 已拒绝 / 已移除」，按插件 `spoolAcks` 结果与原因显示，并在后台持续核对；首页 / 通知栏 / 悬浮胶囊 / 通知动作共用同一份待同步状态；胶囊在待同步期间不再自行退出，服务退出后可被重新拉起；`start` 被拒或操作未生效会提示原因。
- 1.3.2（19）：记录页区分待同步 / 已同步——轮询 spool 批次是否已被插件移除并更新回执；顶部新增数量汇总，待同步卡片用暖色底与描边、已同步卡片用绿色标签。
- 1.3.1（18）：待同步期间暂停/继续会记进本地状态（界面按钮与快照同步切换），避免重复发暂停批次；本地快照补齐 vault 标识。
- 1.3.0（17）：稳定版修复——主题切换 / 重建后保留页签；未授权时隐藏独立开始卡片；读取失败用 vaultId 兜底；清理 TimerService 回调、未使用权限与空 BootReceiver；刷新对齐整秒；`build.sh` 支持 `RELEASE=1`。
- 1.2.4（16）：计时显示改为每秒刷新（读 data.json 仍每 2 秒）；通知缓存快照，不再重复通知或读取失败闪回空闲。
- 1.2.3（15）：首页「独立开始」，写 spool `start` 批次并显示待同步乐观计时。
- 1.2.2（14）：「在 Obsidian 中打开」与设置页「Obsidian 联动」入口（`obsidian://openflow?action=…`）。
- 1.2.1（13）：悬浮球开关持久化；通知高对比文字；胶囊可拖动并记忆位置；视觉对齐插件。
- 1.2.0：首版三页签 UI、悬浮胶囊、通知栏、SAF 与 spool 写入。

## 后续接入顺序

1. 真机验收 SAF 授权（vault 只读 + `spool/` 读写）与 `RiverStore` 的读写路径。
2. 真机验收通知动作、胶囊悬浮窗与电池策略（厂商后台限制）。
3. 后台提醒调度（打卡 / 倒数纪念）与开机恢复逻辑。
