#!/usr/bin/env python3
"""Exercises actual diagnostic shell extraction locally, no emulator/network."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,os,sys
base=Path(__file__).resolve().parent
runner=Path(sys.argv[1]) if len(sys.argv)>1 else base/'run-emulator-ci.sh'
activity=Path(sys.argv[2]) if len(sys.argv)>2 else base/'src/io/neonguandan/game/MainActivity.java'
src=runner.read_text();start=src.index('record_system_anr() {');end=src.index('\n}\n',start)+3;function=src[start:end]
java=activity.read_text()
for begin,end_token,call in [('newWebView.enter','newWebView.return','new WebView(this)'),('lifecycle.evaluate.enter.','lifecycle.evaluate.return.','web.evaluateJavascript("window.dispatchEvent'),('focus.enter.','focus.return.','super.onWindowFocusChanged(focused)'),('loadUrl.enter','loadUrl.return','web.loadUrl(HOME)')]:
 assert java.index(begin)<java.index(call,java.index(begin))<java.index(end_token),begin
for scenario in ('available','missing-trace'):
 with TemporaryDirectory(prefix='guandan-anr-diagnostics-') as t:
  p=Path(t);bin=p/'bin';bin.mkdir();out=p/'out';out.mkdir()
  def command(name,script):
   f=bin/name;f.write_text('#!/usr/bin/env bash\nset -eu\n'+script);f.chmod(0o700)
  command('timeout','shift;exec "$@"')
  command('adb','''
case "$*" in
 *'lastanr-traces')
  if [[ "$SCENARIO" == missing-trace ]]; then echo 'trace unavailable';exit 1; fi
  echo '"main" prio=5 tid=1 Runnable';echo '  at android.webkit.WebView.<init>(WebView.java:1)';;
 *'lastanr') echo 'Reason: FocusEvent timed out';;
 *'webviewupdate') echo 'Current WebView package (name, version): (com.android.webview, 125.0.1)';;
 *'am_anr') echo 'I am_anr: [0,123,io.neonguandan.heritagepreview,0,FocusEvent]';;
 *'GuandanStartup:I'*) echo 'I GuandanStartup: newWebView.enter elapsedMs=0';echo 'I GuandanStartup: newWebView.return elapsedMs=1200';;
 *) echo "unexpected $*";exit 2;;
esac
''')
  env={**os.environ,'SCENARIO':scenario,'PATH':str(bin)+':'+os.environ['PATH'],'OUT':str(out)}
  r=subprocess.run(['bash','-euo','pipefail','-c',function+'\nrecord_system_anr'],env=env,capture_output=True,text=True,timeout=6)
  assert r.returncode==0,(r.stdout,r.stderr)
  assert 'FocusEvent' in (out/'system-anr.log').read_text()
  assert '125.0.1' in (out/'webview-provider.log').read_text()
  assert 'newWebView.return' in (out/'startup-logcat.log').read_text()
  assert ('WebView.<init>' if scenario=='available' else 'trace unavailable') in (out/'lastanr-traces.log').read_text()
  print('PASS:',scenario)
print('NOTE: test doubles only; actual ANR stack capture requires the fresh CI emulator.')
