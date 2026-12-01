#!/usr/bin/env bash
# Official Android SDK runner. Advisory NOT_RUN if runner lacks acceleration;
# if emulator actually boots, any smoke failure is a real failing CI outcome.
set -euo pipefail
APK="${1:?APK path required}"
OUT="${2:-android-emulator-evidence}"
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
printf 'no\n' | avdmanager create avd --force --name guandan_ci --package 'system-images;android-35;default;x86_64' --device 'pixel_6'
"$SDK/emulator/emulator" -avd guandan_ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on > "$OUT/emulator.log" 2>&1 &
EMU=$!
trap 'adb -s emulator-5554 emu kill >/dev/null 2>&1 || true; kill "$EMU" 2>/dev/null || true' EXIT
if ! timeout 240 adb -s emulator-5554 wait-for-device; then
  printf '{"status":"NOT_RUN","reason":"Official emulator failed to boot","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
  exit 1
fi
booted=false
for i in $(seq 1 120); do
  if [[ "$(adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then booted=true; break; fi
  sleep 2
done
if [[ "$booted" != true ]]; then
  printf '{"status":"NOT_RUN","reason":"Android boot_complete timed out","emulator_verified":false,"native_device_verified":false}\n' > "$OUT/emulator-result.json"
  exit 1
fi
adb -s emulator-5554 shell input keyevent 82
adb -s emulator-5554 shell settings put global window_animation_scale 0
adb -s emulator-5554 shell settings put global transition_animation_scale 0
adb -s emulator-5554 shell settings put global animator_duration_scale 0
python3 android/emulator-smoke.py "$APK" "$OUT" --serial emulator-5554
