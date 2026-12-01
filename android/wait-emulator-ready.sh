#!/usr/bin/env bash
# Verify actual AOSP UI readiness before installing app. Only fresh isolated
# GitHub CI emulator; no ANR or permission dialog is acknowledged/dismissed.
set -euo pipefail
SERIAL="${1:?isolated emulator serial}"
OUT="${2:?evidence directory}"
[[ "$SERIAL" =~ ^emulator-[0-9]+$ && "${GITHUB_ACTIONS:-false}" == true ]] || { echo 'Only fresh CI emulator readiness is supported' >&2; exit 1; }
shell(){ timeout 8 adb -s "$SERIAL" shell "$@" 2>/dev/null | tr -d '\r'; }
qemu="$(shell getprop ro.kernel.qemu || true)"
if [[ "$qemu" != 1 ]]; then qemu="$(shell getprop ro.boot.qemu || true)"; fi
[[ "$qemu" == 1 ]] || { echo 'Refusing non-emulator Android target' >&2; exit 1; }
mkdir -p "$OUT"
log="$OUT/boot-readiness.log"
home="$(shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -n1 || true)"
package="${home%%/*}"
[[ "$home" == */* && "$package" =~ ^[A-Za-z0-9_.]+$ && "$package" != android ]] || { printf 'Unresolved HOME activity: %s\n' "$home" > "$log"; exit 1; }
printf 'Expected HOME activity: %s\n' "$home" > "$log"
shell input keyevent KEYCODE_HOME >/dev/null
stable=0
deadline=$((SECONDS+120))
while (( SECONDS < deadline )); do
  completed="$(shell getprop sys.boot_completed || true)"
  animation="$(shell getprop init.svc.bootanim || true)"
  pm="$(shell cmd package list packages android || true)"
  activity="$(shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' || true)"
  focus="$(shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' || true)"
  printf 'boot=%s animation=%s stable=%d\nactivity=%s\nfocus=%s\n' "$completed" "$animation" "$stable" "$activity" "$focus" >> "$log"
  # An android/SystemUI ANR/permission overlay is NOT a healthy launcher.
  # mCurrentFocus specifically must be the HOME package.
  if [[ "$completed" == 1 && ( "$animation" == stopped || -z "$animation" ) && "$pm" == *'package:android'* && "$activity" == *"$package/"* ]] &&
     grep -F 'mCurrentFocus' <<< "$focus" | grep -Fq "$package/"; then
    stable=$((stable+1))
  else
    stable=0
  fi
  if (( stable >= 6 )); then
    echo 'PASS: boot completed, animation stopped, package manager ready, HOME resumed/focused for six consecutive probes' | tee -a "$log"
    exit 0
  fi
  sleep 3
done
echo 'FAIL: launcher never became stably resumed and focused' | tee -a "$log" >&2
exit 1
