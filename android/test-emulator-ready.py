#!/usr/bin/env python3
"""Exercise exact readiness script with temporary ADB/clock doubles, no real Android."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,os
base=Path(__file__).resolve().parent
for scenario in ('stable-after-overlay','not-qemu','unresolved-home'):
 with TemporaryDirectory(prefix='guandan-ready-') as t:
  p=Path(t);bin=p/'bin';bin.mkdir();out=p/'out';progress=p/'progress';calls=p/'calls';calls.write_text('')
  def command(name,src):
   q=bin/name;q.write_text('#!/usr/bin/env bash\nset -eu\n'+src);q.chmod(0o700)
  command('timeout','shift; exec "$@"')
  command('sleep','exit 0')
  command('adb','''
 shift 2; echo "$*" >> "$CALLS"
 case "$*" in
 'shell getprop ro.kernel.qemu'|'shell getprop ro.boot.qemu') [[ "$SCENARIO" == not-qemu ]] && echo 0 || echo 1;;
 'shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME')
   [[ "$SCENARIO" == unresolved-home ]] && echo android/.ResolverActivity || echo com.android.launcher3/.QuickstepLauncher;;
 'shell input keyevent KEYCODE_HOME') ;;
 'shell getprop sys.boot_completed') echo 1;;
 'shell getprop init.svc.bootanim') echo stopped;;
 'shell cmd package list packages android') echo package:android;;
 'shell dumpsys activity activities') echo 'topResumedActivity=ActivityRecord{ com.android.launcher3/.QuickstepLauncher }';;
 'shell dumpsys window')
   count=0; [[ ! -f "$PROGRESS" ]] || count=$(cat "$PROGRESS")
   count=$((count+1)); echo "$count" > "$PROGRESS"
   if (( count <= 2 )); then echo 'mCurrentFocus=Window{ android/QuickstepANR }'; else echo 'mCurrentFocus=Window{ com.android.launcher3/.QuickstepLauncher }'; fi;;
 *) echo "unexpected $*" >&2;exit 8;;
 esac
''')
  env={**os.environ,'GITHUB_ACTIONS':'true','SCENARIO':scenario,'PATH':str(bin)+':'+os.environ['PATH'],'CALLS':str(calls),'PROGRESS':str(progress)}
  r=subprocess.run(['bash',str(base/'wait-emulator-ready.sh'),'emulator-5554',str(out)],env=env,text=True,capture_output=True,timeout=6)
  if scenario=='stable-after-overlay':
   assert r.returncode==0,(r.stdout,r.stderr)
   assert int(progress.read_text())==8,'Must observe six consecutive focus probes after system overlay disappears'
   assert 'PASS' in (out/'boot-readiness.log').read_text()
   assert 'input keyevent KEYCODE_HOME' in calls.read_text()
   assert 'tap' not in calls.read_text(),'Never touch a system ANR dialog'
  else:
   assert r.returncode!=0 and not progress.exists(),scenario
  print('PASS:',scenario)
