# TimeRiver · OpenFlow 伴生河流 App

这是按《OpenFlow-河流-App协作规范》搭出的 Android companion app 最小可用版本，包名为 `com.sensen.openflow.timeriver`，`minSdk 26`、`targetSdk 34`。

## 当前能力

- 首页显示并刷新 **系统通知** 与 **悬浮窗** 权限状态。
- Android 13+ 通过系统运行时授权申请通知权限；拒绝或已询问后可跳到应用通知设置。
- 悬浮窗按钮跳到 `ACTION_MANAGE_OVERLAY_PERMISSION`，授权后可预览顶部 TimeRiver 胶囊。
- 发送一条测试通知，验证通知渠道与系统权限。
- 预览胶囊使用 `TYPE_APPLICATION_OVERLAY`，点击关闭或 8 秒后自动关闭。
- `SettingsActivity` 明确说明 vault/spool 的安全边界；当前版本不读取或写入 Obsidian 文件。

## 构建

需要 Android SDK `android.jar`、aapt2 和 d8；脚本默认使用本环境的 `/opt/android` 工具，也可用环境变量覆盖：

```sh
ANDROID_JAR=/path/to/android.jar \
AAPT2=/path/to/aapt2 \
D8_JAR=/path/to/d8.jar \
./build.sh
```

脚本会先用 `javac` 校验源码，再生成 `build/base.apk`。测试包签名后输出到：

```text
/sdcard/Download/DSH-Go/TimeRiver-debug.apk
```

## 后续接入顺序

1. 先接入规范要求的两次 SAF 授权（vault 只读 + `spool/` 读写）。
2. 再补 `TimerService` 的常驻通知和 `SpoolWriter`，通知/胶囊按钮只写 spool op。
3. 最后接入 `BallService`、状态快照与后台提醒调度。
