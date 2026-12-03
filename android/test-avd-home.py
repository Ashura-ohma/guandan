#!/usr/bin/env python3
"""Regression for the actual CI Unknown AVD error. Mock SDK only; never boots Android."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json,os,subprocess,sys
here=Path(__file__).resolve().parent
runner=Path(sys.argv[1]).read_text() if len(sys.argv)>1 else (here/'run-emulator-ci.sh').read_text()
start=runner.find('AVD_ROOT="$(mktemp -d)"')
if start<0:start=runner.index("printf 'no\\n' | avdmanager")
end=runner.index('adb -s emulator-5554 shell input keyevent',start)
chunk=runner[start:end]
for scenario in ('coherent-homes','not-discoverable','missing-metadata','emulator-exits'):
 with TemporaryDirectory(prefix='guandan-avd-home-') as t:
  base=Path(t); sdk=base/'sdk'; bin=base/'bin'; emu=sdk/'emulator'; out=base/'out'; wrong=base/'old-avd-home'
  for d in (bin,emu,out,wrong):d.mkdir(parents=True)
  def mock(p,c):
   p.write_text('#!/usr/bin/env bash\nset -eu\n'+c);p.chmod(0o700)
  mock(bin/'avdmanager','''
echo "avdmanager $*" >> "$CALLS"
path=
while (($#)); do
 if [[ "$1" == --path ]]; then shift; path="$1"; fi
 shift
done
# Simulate tools inheriting mismatched defaults. The explicit matching home
# and path are essential; old code exits successfully but writes elsewhere.
if [[ -z "$path" ]]; then path="$OLD_HOME/guandan_ci.avd"; fi
mkdir -p "$path"
echo "AvdId=guandan_ci" > "$path/config.ini"
printf 'path=%s\\n' "$path" > "$(dirname "$path")/guandan_ci.ini"
if [[ "$SCENARIO" == missing-metadata ]]; then rm "$path/config.ini"; fi
''')
  mock(emu/'emulator','''
echo "emulator $*" >> "$CALLS"
if [[ "$1" == -list-avds ]]; then
 if [[ "$SCENARIO" != not-discoverable && -f "$ANDROID_AVD_HOME/guandan_ci.ini" ]]; then echo guandan_ci; fi
 exit 0
fi
if [[ "$SCENARIO" == emulator-exits || ! -f "$ANDROID_AVD_HOME/guandan_ci.ini" ]]; then
 echo 'ERROR | Unknown AVD name [guandan_ci]'
 exit 9
fi
exec sleep 60
''')
  mock(bin/'adb','''
echo "adb $*" >> "$CALLS"
case "$*" in
 start-server) ;;
 devices) echo 'List of devices attached';;
 *get-state)
 if [[ "$SCENARIO" != emulator-exits && -f "$ANDROID_AVD_HOME/guandan_ci.ini" ]]; then echo device; else exit 1; fi;;
 *sys.boot_completed) echo 1;;
 *"emu kill") ;;
 *) exit 1;;
esac
''')
  mock(bin/'timeout','''
shift
exec "$@"
''')
  env={**os.environ,'HOME':str(base),'ANDROID_AVD_HOME':str(base/'wrong-search-home'),'OLD_HOME':str(wrong),'PATH':str(bin)+':'+os.environ['PATH'],'SDK':str(sdk),'OUT':str(out),'SCENARIO':scenario,'CALLS':str(base/'calls')}
  p=subprocess.run(['bash','-euo','pipefail','-c',chunk],env=env,capture_output=True,text=True,timeout=12)
  calls=(base/'calls').read_text();log=p.stderr+p.stdout
  if scenario=='coherent-homes':
   assert p.returncode==0,(scenario,p.returncode,log)
   assert '--path' in calls and 'emulator -list-avds' in calls and 'adb start-server' in calls,calls
   assert calls.index('avdmanager')<calls.index('emulator -list-avds')<calls.index('adb start-server')<calls.index('emulator -avd'),calls
   assert 'adb -s emulator-5554 shell getprop sys.boot_completed' in calls,calls
   launch=next(line for line in calls.splitlines() if line.startswith('emulator -avd'))
   assert '-gpu swiftshader -accel on' in launch and '-memory 3072 -cores 2' in launch and '-skin' not in launch and '-no-accel' not in launch,launch
   assert '--device pixel_6' in calls and 'Requested GPU: swiftshader' in (out/'graphics-config.log').read_text()
   assert not (out/'emulator-result.json').exists()
  else:
   assert p.returncode==1,(scenario,p.returncode,log)
   evidence=json.loads((out/'emulator-result.json').read_text())
   assert evidence['status']=='NOT_RUN' and not evidence['emulator_verified'] and not evidence['native_device_verified'],evidence
   reason={'not-discoverable':'not discoverable','missing-metadata':'metadata is missing','emulator-exits':'process exited'}[scenario]
   assert reason in evidence['reason'],evidence
   if scenario!='emulator-exits':assert 'emulator -avd' not in calls and 'adb start-server' not in calls,calls
   else:assert 'Unknown AVD name' in log,'Real failure diagnostics omitted from Actions log'
  print('PASS:',scenario)

