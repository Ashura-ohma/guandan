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
# Initial first-boot SDK setup can temporarily own CATEGORY_HOME.
# Run 46671152149 cached com.android.sdksetup/.DefaultActivity; a healthy
# Quickstep launcher appeared on the next probe but could never pass.
# Normalize short/full Android component forms and re-resolve on every poll.
normalize_component() {
  local raw="$1" pkg cls
  local pattern='^([A-Za-z0-9_.]+)/([A-Za-z0-9_.$]+)$'
  [[ "$raw" =~ $pattern ]] || return 1
  pkg="${BASH_REMATCH[1]}"
  cls="${BASH_REMATCH[2]}"
  if [[ "$cls" == .* ]]; then cls="$pkg$cls"; fi
  printf '%s/%s\n' "$pkg" "$cls"
}
dump_component() {
  local text="$1" token current found=''
  while IFS= read -r token; do
    current="$(normalize_component "$token")" || return 1
    if [[ -n "$found" && "$current" != "$found" ]]; then return 1; fi
    found="$current"
  done < <(grep -oE '[A-Za-z0-9_.]+/[A-Za-z0-9_.$]+' <<< "$text" || true)
  [[ -n "$found" ]] || return 1
  printf '%s\n' "$found"
}
eligible_home() {
  local pkg="${1%%/*}"
  # Setup/resolver/SystemUI cannot count as a stable user launcher.
  case "$pkg" in
    ''|android|com.android.sdksetup|com.android.provision|com.android.systemui|com.google.android.setupwizard) return 1;;
  esac
  return 0
}
: > "$log"
shell input keyevent KEYCODE_HOME >/dev/null
stable=0
last_home=''
deadline=$((SECONDS+120))
while (( SECONDS < deadline )); do
  home="$(shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -n1 || true)"
  resolved="$(normalize_component "$home" || true)"
  if [[ "$resolved" != "$last_home" ]]; then
    printf 'HOME transition: %s -> %s\n' "${last_home:-<none>}" "${resolved:-<unresolved>}" >> "$log"
    stable=0
    last_home="$resolved"
  fi
  completed="$(shell getprop sys.boot_completed || true)"
  animation="$(shell getprop init.svc.bootanim || true)"
  pm="$(shell cmd package list packages android || true)"
  pm_ok=false
  if grep -Fxq 'package:android' <<< "$pm"; then pm_ok=true; fi
  activity="$(shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' || true)"
  focus="$(shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' || true)"
  current_focus="$(grep -F 'mCurrentFocus=' <<< "$focus" || true)"
  resumed_component="$(dump_component "$activity" || true)"
  focused_component="$(dump_component "$current_focus" || true)"
  printf 'boot=%s animation=%s stable=%d\nresolved_home=%s normalized=%s\npackage_manager=%s result=%s\nactivity=%s\nfocus=%s\nresumed_component=%s focused_component=%s\n' \
    "$completed" "$animation" "$stable" "$home" "$resolved" "$pm_ok" "$pm" "$activity" "$focus" "$resumed_component" "$focused_component" >> "$log"
  # Re-resolved exact HOME component must be both resumed and focused for
  # six consecutive probes; an ANR, another Activity of the same package,
  # null focus, or transient setup owner must reset stability.
  if [[ "$completed" == 1 && ( "$animation" == stopped || -z "$animation" ) && "$pm_ok" == true && -n "$resolved" && "$resumed_component" == "$resolved" && "$focused_component" == "$resolved" && "$current_focus" != *'mCurrentFocus=null'* ]] &&
     eligible_home "$resolved"; then
    stable=$((stable+1))
  else
    stable=0
  fi
  if (( stable >= 6 )); then
    echo "PASS: boot completed, package manager ready, exact HOME $resolved resumed/focused for six consecutive probes" | tee -a "$log"
    exit 0
  fi
  sleep 3
done
echo 'FAIL: launcher never became stably resumed and focused' | tee -a "$log" >&2
exit 1
