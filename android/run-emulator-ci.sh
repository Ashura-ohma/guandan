#!/usr/bin/env bash
# Official Android SDK runner. Advisory NOT_RUN if runner lacks acceleration;
# if emulator actually boots, any smoke failure is a real failing CI outcome.
set -euo pipefail
APK="${1:?APK path required}"
OUT="${2:-android-emulator-evidence}"
PKG="${3:-io.neonguandan.collectorspreview}"
EXPECTED_APK_SHA256="${4:-}"
mkdir -p "$OUT"
printf '{"status":"NOT_RUN","reason":"Emulator provisioning did not complete","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
if [[ ! -c /dev/kvm ]]; then
  printf '{"status":"NOT_RUN","reason":"GitHub runner does not expose /dev/kvm","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
  echo 'Native emulator NOT RUN: /dev/kvm unavailable; this is not a device pass.'
  exit 0
fi
# Do not create/modify a developer-owned AVD or device permissions by accident.
[[ "${GITHUB_ACTIONS:-false}" == true ]] || { echo "Use this setup script only on a fresh GitHub Actions runner; emulator-smoke.py can validate a deliberately isolated AVD separately." >&2; exit 1; }
# The runner is ephemeral. Grant only the CI runner account access to KVM.
if [[ ! -r /dev/kvm || ! -w /dev/kvm ]]; then sudo chown "$(id -u):$(id -g)" /dev/kvm; fi
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:?Android SDK required}}"
export PATH="$SDK/emulator:$SDK/platform-tools:$SDK/cmdline-tools/latest/bin:$PATH"
# A fresh runner may have cmdline tools but no emulator executable. Provision
# the official binaries first; a missing installation is a setup error, not
# an unavailable KVM result. Avoid downloading the large image until KVM works.
if ! sdkmanager --sdk_root="$SDK" 'platform-tools' 'emulator' > "$OUT/sdk-tools-install.log" 2>&1; then
  printf '{"status":"NOT_RUN","reason":"Official Android emulator tools installation failed","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
  exit 1
fi
if [[ ! -x "$SDK/emulator/emulator" ]]; then
  printf '{"status":"NOT_RUN","reason":"SDK manager did not install the expected emulator binary","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
  exit 1
fi
if ! "$SDK/emulator/emulator" -accel-check > "$OUT/acceleration.log" 2>&1; then
  printf '{"status":"NOT_RUN","reason":"Official emulator acceleration check failed","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
  exit 0
fi
# Standard official x86_64 AOSP image, no Play account or third-party action.
sdkmanager --sdk_root="$SDK" 'system-images;android-35;default;x86_64'
# Keep Java avdmanager and native emulator on the same explicit private home.
# Real CI run 46664170823 failed with "Unknown AVD name [guandan_ci]"
# despite successful image installation and KVM. Never wait for ADB before
# confirming that the exact emulator can discover the created AVD.
AVD_ROOT="$(mktemp -d)"
export ANDROID_USER_HOME="$AVD_ROOT/.android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
export ANDROID_SDK_HOME="$AVD_ROOT"
mkdir -p "$ANDROID_AVD_HOME"
EMU=
trap 'if [[ -n "$EMU" ]]; then adb -s emulator-5554 emu kill >/dev/null 2>&1 || true; kill "$EMU" 2>/dev/null || true; fi; rm -rf "$AVD_ROOT"' EXIT
native_failure() {
  local reason="$1"
  python3 - "$OUT/emulator-result.json" "$reason" <<'PY_STATUS'
import json,sys
from pathlib import Path
Path(sys.argv[1]).write_text(json.dumps({'status':'NOT_RUN','reason':sys.argv[2],'emulator_verified':False,'native_device_verified':False})+'\n')
PY_STATUS
  echo "Native emulator NOT RUN: $reason" >&2
  for log in avd-create.log avd-list.log emulator.log adb-devices.log boot-readiness.log system-anr.log; do
    if [[ -s "$OUT/$log" ]]; then echo "--- $log ---" >&2; tail -n 60 "$OUT/$log" >&2; fi
  done
  exit 1
}
if ! printf 'no\n' | avdmanager create avd --force --name guandan_ci --package 'system-images;android-35;default;x86_64' --device 'pixel_6' --path "$ANDROID_AVD_HOME/guandan_ci.avd" > "$OUT/avd-create.log" 2>&1; then
  native_failure 'Official AVD creation failed'
fi
if ! "$SDK/emulator/emulator" -list-avds > "$OUT/avd-list.log" 2>&1 || ! grep -Fxq guandan_ci "$OUT/avd-list.log"; then
  native_failure 'Created AVD is not discoverable by the emulator'
fi
if [[ ! -f "$ANDROID_AVD_HOME/guandan_ci.ini" || ! -f "$ANDROID_AVD_HOME/guandan_ci.avd/config.ini" ]]; then
  native_failure 'Created AVD metadata is missing in its isolated home'
fi
# Host resources help distinguish an emulator bottleneck from application jank.
{ echo "host logical CPUs: $(nproc)"; free -m; if [[ -r /sys/fs/cgroup/cpu.max ]]; then echo "cgroup CPU:"; cat /sys/fs/cgroup/cpu.max; fi; } > "$OUT/host-resources.log" 2>&1 || true
adb start-server
adb devices > "$OUT/adb-devices.log" 2>&1
# The process must remain alive throughout startup. Distinguish an immediate
# emulator exit from a genuine delayed Android boot; dump evidence into the
# action log as well as the downloadable artifact.
# Actual run 46673357915: UI thread waited in HWUI DrawFrameTask while
# Chrome_InProcGpuThread was blocked in qemu_pipe_read/glGetUniformLocation.
# Use Android Emulator's supported swangle (SwiftShader ANGLE) backend,
# changing the GLES software-driver path instead of deprecated
# swiftshader_indirect. Retain the original Pixel 6 display, memory, CPU
# and KVM gate; never disable hardware acceleration in the APK.
printf 'Requested GPU: swangle (SwiftShader ANGLE), KVM on, Pixel 6, 3072MiB, 2 guest cores\n' > "$OUT/graphics-config.log"
grep -E '^hw.lcd.(width|height|density)=' "$ANDROID_AVD_HOME/guandan_ci.avd/config.ini" >> "$OUT/graphics-config.log" || true
"$SDK/emulator/emulator" -avd guandan_ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -memory 3072 -cores 2 -gpu swangle -accel on > "$OUT/emulator.log" 2>&1 &
EMU=$!
deadline=$((SECONDS+240))
connected=false
while (( SECONDS < deadline )); do
  kill -0 "$EMU" 2>/dev/null || native_failure 'Emulator process exited before ADB connected'
  if [[ "$(timeout 5 adb -s emulator-5554 get-state 2>/dev/null | tr -d '\r' || true)" == device ]]; then connected=true; break; fi
  sleep 2
done
if [[ "$connected" != true ]]; then
  adb devices > "$OUT/adb-devices.log" 2>&1 || true
  native_failure 'Official emulator failed to connect to ADB'
fi
booted=false
deadline=$((SECONDS+240))
while (( SECONDS < deadline )); do
  kill -0 "$EMU" 2>/dev/null || native_failure 'Emulator process exited before Android boot completed'
  if [[ "$(timeout 5 adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]]; then booted=true; break; fi
  sleep 2
done
if [[ "$booted" != true ]]; then
  native_failure 'Android boot_complete timed out'
fi
# Record actual backend mode selected by the installed emulator.
grep -E 'Graphics backend:|emuglConfig_init:|androidboot.qemu.skin' "$OUT/emulator.log" >> "$OUT/graphics-config.log" || true
cat "$OUT/graphics-config.log"
adb -s emulator-5554 shell input keyevent 82
adb -s emulator-5554 shell settings put global window_animation_scale 0
adb -s emulator-5554 shell settings put global transition_animation_scale 0
adb -s emulator-5554 shell settings put global animator_duration_scale 0
# A real CI boot reached sys.boot_completed but the newly started system
# Quickstep launcher later showed an ANR over our game. Require a stable
# resumed/focused HOME before installing; never dismiss an ANR to claim pass.
record_system_anr() {
  # Diagnostics from the isolated CI emulator only. Retain actual Java/native
  # stack traces where Android exposes them; a reason code alone cannot identify
  # whether cold WebView startup or focus/lifecycle work blocked the UI thread.
  timeout 25 adb -s emulator-5554 logcat -d -b events -s am_anr > "$OUT/system-anr.log" 2>&1 || true
  timeout 25 adb -s emulator-5554 shell dumpsys activity lastanr >> "$OUT/system-anr.log" 2>&1 || true
  timeout 45 adb -s emulator-5554 shell dumpsys activity lastanr-traces 2>&1 | head -c 4194304 > "$OUT/lastanr-traces.log" || true
  timeout 25 adb -s emulator-5554 shell dumpsys webviewupdate 2>&1 | head -c 262144 > "$OUT/webview-provider.log" || true
  timeout 25 adb -s emulator-5554 logcat -d -b main -b system -v threadtime GuandanStartup:I chromium:I WebViewFactory:I ActivityManager:I ActivityTaskManager:I AndroidRuntime:E 'Choreographer:I' '*:S' 2>&1 | tail -n 2500 > "$OUT/startup-logcat.log" || true
  if [[ -s "$OUT/system-anr.log" ]]; then tail -n 100 "$OUT/system-anr.log" >&2; fi
  if [[ -s "$OUT/startup-logcat.log" ]]; then grep 'GuandanStartup' "$OUT/startup-logcat.log" | tail -n 80 >&2 || true; fi
  echo 'Native ANR diagnostics: lastanr-traces.log, webview-provider.log, startup-logcat.log' >&2
}
if ! bash android/wait-emulator-ready.sh emulator-5554 "$OUT"; then
  record_system_anr
  native_failure 'Android UI did not become ready after boot'
fi
# The workflow has independently verified the artifact before this native run.
# Pin the same release digest, not merely the filename.
if [[ -z "$EXPECTED_APK_SHA256" && -f "$(dirname "$APK")/release.json" ]]; then
  EXPECTED_APK_SHA256="$(python3 - "$APK" "$PKG" <<'PY_RELEASE'
import json,sys,re
from pathlib import Path
apk=Path(sys.argv[1])
m=json.loads((apk.parent/'release.json').read_text())
assert m['package']==sys.argv[2] and m['apk']==apk.name and re.fullmatch('[0-9a-f]{64}',m['sha256']), 'APK release pin does not identify this package'
print(m['sha256'])
PY_RELEASE
)"
fi
if [[ -z "$EXPECTED_APK_SHA256" ]]; then EXPECTED_APK_SHA256="$(sha256sum "$APK" | cut -d' ' -f1)"; fi
if ! python3 android/emulator-smoke.py "$APK" "$OUT" --serial emulator-5554 --package "$PKG" --expected-apk-sha256 "$EXPECTED_APK_SHA256"; then
  record_system_anr
  exit 1
fi
# Compare actual startup markers/graphics mode even if the strict smoke passes.
record_system_anr

