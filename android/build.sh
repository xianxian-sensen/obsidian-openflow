#!/usr/bin/env bash
# TimeRiver 伴生 App 构建脚本（无 Gradle / 无 AndroidX，仅用系统框架）。
#
# 依赖：Android SDK platform android.jar、aapt2、d8、zipalign、apksigner、javac。
# 默认读取 $ANDROID_HOME（或 /opt/android-sdk），可用环境变量单独覆盖。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
BUILD_TOOLS="${BUILD_TOOLS:-$SDK/build-tools/34.0.0}"
ANDROID_JAR="${ANDROID_JAR:-$SDK/platforms/android-34/android.jar}"
AAPT2="${AAPT2:-$BUILD_TOOLS/aapt2}"
D8_JAR="${D8_JAR:-$BUILD_TOOLS/lib/d8.jar}"
APKSIGNER="${APKSIGNER:-$BUILD_TOOLS/apksigner}"
ZIPALIGN="${ZIPALIGN:-$BUILD_TOOLS/zipalign}"
JAVAC="${JAVAC:-$(command -v javac)}"
JAVA="${JAVA:-$(command -v java)}"
RELEASE="${RELEASE:-0}"
if [[ "$RELEASE" == "1" ]]; then
  [[ -n "${KEYSTORE:-}" ]] || { echo "release 构建需要设置 KEYSTORE（发布签名密钥库路径）" >&2; exit 2; }
else
  KEYSTORE="${KEYSTORE:-$ROOT/debug.keystore}"
fi

OUT="$ROOT/build"
rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex"

[[ -f "$ANDROID_JAR" ]] || { echo "ANDROID_JAR 不存在：$ANDROID_JAR" >&2; exit 2; }
[[ -x "$AAPT2" ]] || { echo "aapt2 不存在：$AAPT2" >&2; exit 2; }
[[ -f "$D8_JAR" ]] || { echo "d8.jar 不存在：$D8_JAR" >&2; exit 2; }

echo "▸ 编译资源"
"$AAPT2" compile --dir "$ROOT/res" -o "$OUT/res.zip"
"$AAPT2" link \
  --auto-add-overlay \
  -o "$OUT/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ROOT/AndroidManifest.xml" \
  -R "$OUT/res.zip" \
  --java "$OUT/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34

echo "▸ 编译 Java"
find "$ROOT/src" "$OUT/gen" -name '*.java' -print0 \
  | xargs -0 "$JAVAC" -source 8 -target 8 -encoding UTF-8 -Xlint:-options \
      -classpath "$ANDROID_JAR" -d "$OUT/classes"

echo "▸ 生成 dex"
mapfile -t CLASS_FILES < <(find "$OUT/classes" -name '*.class' | sort)
"$JAVA" -cp "$D8_JAR" com.android.tools.r8.D8 \
  --lib "$ANDROID_JAR" --min-api 26 --release \
  --output "$OUT/dex" "${CLASS_FILES[@]}"

echo "▸ 打包 APK"
python3 - "$OUT/base.apk" "$OUT/dex/classes.dex" "$OUT/unsigned.apk" <<'PY'
import sys, zipfile
base, dex, out = sys.argv[1:]
with zipfile.ZipFile(base) as src, zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dst:
    for item in src.infolist():
        dst.writestr(item, src.read(item.filename))
    dst.write(dex, 'classes.dex')
PY

if [[ -x "$ZIPALIGN" ]]; then "$ZIPALIGN" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"; else cp "$OUT/unsigned.apk" "$OUT/aligned.apk"; fi

if [[ "$RELEASE" == "1" ]]; then
  [[ -f "$KEYSTORE" ]] || { echo "release 密钥库不存在：$KEYSTORE" >&2; exit 2; }
  : "${KS_PASS:?release 构建需要设置 KS_PASS}"
  : "${KEY_ALIAS:?release 构建需要设置 KEY_ALIAS}"
  : "${KEY_PASS:?release 构建需要设置 KEY_PASS}"
  OUT_APK="$OUT/TimeRiver-release.apk"
  "$APKSIGNER" sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --key-pass env:KEY_PASS \
    --ks-key-alias "$KEY_ALIAS" --out "$OUT_APK" "$OUT/aligned.apk"
else
  if [[ ! -f "$KEYSTORE" ]]; then
    echo "▸ 生成本地调试签名"
    keytool -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android \
      -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
      -dname "CN=TimeRiver Debug,O=OpenFlow,C=CN" >/dev/null 2>&1
  fi
  OUT_APK="$OUT/TimeRiver-debug.apk"
  "$APKSIGNER" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
    --ks-key-alias androiddebugkey --out "$OUT_APK" "$OUT/aligned.apk"
fi
"$APKSIGNER" verify "$OUT_APK"
echo "Built $OUT_APK"
