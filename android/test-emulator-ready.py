#!/usr/bin/env python3
"""Exercise exact dynamic HOME readiness logic with ADB/clock doubles."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,os,argparse
base=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--runner',type=Path,default=base/'wait-emulator-ready.sh');parser.add_argument('--case')
args=parser.parse_args()
cases={'setup-transition':8,'stable-after-overlay':8,'same-package-wrong-component':8,'pm-missing-first':8,'resolved-home-changes':9,'not-qemu':None,'unresolved-home':None}
for scenario,expected in cases.items():
 if args.case and scenario!=args.case:continue
 with TemporaryDirectory(prefix='guandan-ready-') as t:
  p=Path(t);bin=p/'bin';bin.mkdir();out=p/'out';progress=p/'progress';calls=p/'calls';calls.write_text('')
  def command(name,src):
   q=bin/name;q.write_text('#!/usr/bin/env bash\nset -eu\n'+src);q.chmod(0o700)
  command('timeout','shift; exec "$@"')
  # Hard bound the mock negative path without altering production deadlines.
  command('sleep','[[ ! -f "$PROGRESS" || "$(cat "$PROGRESS")" -lt 12 ]]')
  command('adb','''
 shift 2; echo "$*" >> "$CALLS"
 done_count=0; [[ ! -f "$PROGRESS" ]] || done_count=$(cat "$PROGRESS")
 # Actual run 46671152149: first resolver returned SDK setup, then the launcher
 # first resumed without focus and subsequently became stably focused.
 home=com.android.launcher3/.uioverrides.QuickstepLauncher
 full=com.android.launcher3/com.android.launcher3.uioverrides.QuickstepLauncher
 if [[ "$SCENARIO" == setup-transition && "$done_count" == 0 ]]; then
   home=com.android.sdksetup/.DefaultActivity;full=com.android.sdksetup/com.android.sdksetup.DefaultActivity
 fi
 if [[ "$SCENARIO" == resolved-home-changes && "$done_count" -ge 3 ]]; then
   home=com.android.launcher3/.NewLauncher;full=com.android.launcher3/com.android.launcher3.NewLauncher
 fi
 case "$*" in
 'shell getprop ro.kernel.qemu'|'shell getprop ro.boot.qemu') [[ "$SCENARIO" == not-qemu ]] && echo 0 || echo 1;;
 'shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME')
   [[ "$SCENARIO" == unresolved-home ]] && echo android/.ResolverActivity || echo "$home";;
 'shell input keyevent KEYCODE_HOME') ;;
 'shell getprop sys.boot_completed') echo 1;;
 'shell getprop init.svc.bootanim') echo stopped;;
 'shell cmd package list packages android')
   if [[ "$SCENARIO" == pm-missing-first && "$done_count" -lt 2 ]]; then echo package:android.fake; else echo package:android; fi;;
 'shell dumpsys activity activities') echo "      topResumedActivity=ActivityRecord{c02c66a u0 $home t7}";;
 'shell dumpsys window')
   echo "$((done_count+1))" > "$PROGRESS"
   if [[ "$SCENARIO" == setup-transition && "$done_count" -lt 2 ]]; then echo '  mCurrentFocus=null'
   elif [[ "$SCENARIO" == stable-after-overlay && "$done_count" -lt 2 ]]; then echo '  mCurrentFocus=Window{ android/QuickstepANR }'
   elif [[ "$SCENARIO" == same-package-wrong-component && "$done_count" -lt 2 ]]; then echo '  mCurrentFocus=Window{ com.android.launcher3/.OtherActivity }'
   else echo "  mCurrentFocus=Window{cd3226f u0 $full}"; fi
   echo "  mFocusedApp=ActivityRecord{c02c66a u0 $home t7}";;
 *) echo "unexpected $*" >&2;exit 8;;
 esac
''')
  env={**os.environ,'GITHUB_ACTIONS':'true','SCENARIO':scenario,'PATH':str(bin)+':'+os.environ['PATH'],'CALLS':str(calls),'PROGRESS':str(progress)}
  r=subprocess.run(['bash',str(args.runner),'emulator-5554',str(out)],env=env,text=True,capture_output=True,timeout=8)
  if expected is not None:
   assert r.returncode==0,(scenario,r.stdout,r.stderr)
   assert int(progress.read_text())==expected,(scenario,progress.read_text())
   log=(out/'boot-readiness.log').read_text()
   assert 'PASS' in log and 'package_manager=true' in log and 'resolved_home=' in log
   if scenario=='setup-transition':
    assert 'com.android.sdksetup/.DefaultActivity' in log and 'com.android.launcher3/.uioverrides.QuickstepLauncher' in log
   assert 'input keyevent KEYCODE_HOME' in calls.read_text() and 'tap' not in calls.read_text()
  else:
   assert r.returncode!=0 and (not (out/'boot-readiness.log').exists() or 'PASS' not in (out/'boot-readiness.log').read_text()),scenario
   if scenario=='not-qemu':assert not progress.exists()
  print('PASS:',scenario)
