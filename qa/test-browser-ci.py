#!/usr/bin/env python3
"""Bounded setup retry and real-probe decision using mock commands, never apt/network."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,os
base=Path(__file__).resolve().parent
for scenario in ('already-ready','second-launch-after-deps','probe-remains-failed','download-fails'):
 with TemporaryDirectory(prefix='guandan-browser-ci-') as t:
  p=Path(t);bin=p/'bin';bin.mkdir();log=p/'calls';log.write_text('')
  def command(name,src):
   q=bin/name;q.write_text('#!/usr/bin/env bash\nset -eu\n'+src);q.chmod(0o700)
  command('timeout','shift; exec "$@"')
  command('sleep','exit 0')
  command('npx','echo "npx $*" >> "$CALLS"; [[ "$SCENARIO" != download-fails ]]')
  command('sudo','echo "sudo $*" >> "$CALLS"')
  command('node','''
echo node >> "$CALLS"
if [[ "$SCENARIO" == probe-remains-failed ]]; then exit 1; fi
if [[ "$SCENARIO" == second-launch-after-deps && "$(grep -c '^node$' "$CALLS")" == 1 ]]; then exit 1; fi
''')
  command('fc-match','echo "NotoSansCJK-Regular.ttc: Noto Sans CJK SC"')
  env={**os.environ,'SCENARIO':scenario,'PATH':str(bin)+':'+os.environ['PATH'],'CALLS':str(log)}
  r=subprocess.run(['bash',str(base/'install-browser-ci.sh')],env=env,capture_output=True,text=True,timeout=10)
  calls=log.read_text()
  if scenario=='already-ready':assert r.returncode==0 and 'install-deps' not in calls and calls.count('node')==1
  elif scenario=='second-launch-after-deps':assert r.returncode==0 and 'install-deps' in calls and calls.count('node')==2
  elif scenario=='probe-remains-failed':assert r.returncode!=0 and 'install-deps' in calls and calls.count('node')==2
  else:assert r.returncode!=0 and calls.count('npx playwright install chromium')==3 and 'node' not in calls
  print('PASS:',scenario)
