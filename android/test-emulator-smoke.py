#!/usr/bin/env python3
"""Check preflight guards with a fake adb; no actual devices inspected."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json,os,subprocess
base=Path(__file__).resolve().parent
for scenario in ['non-qemu','existing-package','wrong-apk-sha','physical-serial']:
 with TemporaryDirectory(prefix='guandan-emulator-smoke-test-') as t:
  root=Path(t);fake=root/'adb';log=root/'calls';out=root/'out';apk=root/'dummy.apk';apk.write_bytes(b'dummy fixture; never installed')
  fake.write_text('''#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_CALLS"
if [[ "$*" == *'getprop ro.kernel.qemu' || "$*" == *'getprop ro.boot.qemu' ]]; then
 if [[ "$FAKE_CASE" == non-qemu ]]; then echo 0; else echo 1; fi; exit 0
fi
if [[ "$*" == *'pm list packages'* && "$FAKE_CASE" == existing-package ]]; then echo 'package:io.neonguandan.collectorspreview'; fi
exit 0
''');fake.chmod(0o700)
  env={**os.environ,'PATH':str(root)+os.pathsep+os.environ['PATH'],'FAKE_CALLS':str(log),'FAKE_CASE':scenario}
  extra=['--expected-apk-sha256','0'*64] if scenario=='wrong-apk-sha' else ['--serial','ABC123'] if scenario=='physical-serial' else []
  result=subprocess.run(['python3',str(base/'emulator-smoke.py'),str(apk),str(out),*extra],env=env,text=True,capture_output=True)
  assert result.returncode!=0
  calls=log.read_text().splitlines() if log.exists() else []
  if scenario=='non-qemu':assert all('getprop ro.' in x for x in calls) and len(calls)==2,calls
  elif scenario=='existing-package':assert all('getprop ro.' in x or 'pm list packages' in x for x in calls) and len(calls)==2,calls
  else:assert not calls,calls
  if scenario!='physical-serial':
   evidence=json.loads((out/'emulator-result.json').read_text());assert evidence['status']=='FAIL' and not evidence['emulator_verified'] and not evidence['native_device_verified']
   assert evidence['screenshots']=={} and evidence['taps']==[]
  print('PASS preflight:',scenario)
