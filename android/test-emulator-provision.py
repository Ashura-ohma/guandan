#!/usr/bin/env python3
"""Exercise provisioning order using an isolated mock SDK. No real emulator/KVM or device invoked."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json,os,subprocess,textwrap
base=Path(__file__).resolve().parent
runner=(base/'run-emulator-ci.sh').read_text()
# Run exactly the SDK provisioning stanza in a hermetic shell, after the real
# script's KVM guard but before AVD creation. This tests command order and evidence,
# not hardware availability. Mock tools are generated only in a temporary folder.
which=runner.index('SDK="${ANDROID_SDK_ROOT')
end=runner.index("printf 'no\\n' | avdmanager",which)
chunk=runner[which:end]
for scenario,flags,rc,reason in [('working',{},0,''),('install-failed',{'FAKE_INSTALL_FAIL':'1'},1,'installation failed'),('binary-missing',{'FAKE_MISSING':'1'},1,'did not install'),('acceleration-unavailable',{'FAKE_ACCEL_RESULT':'1'},0,'acceleration check failed')]:
 with TemporaryDirectory(prefix='guandan-sdk-provision-test-') as t:
  root=Path(t);sdk=root/'sdk';tools=sdk/'cmdline-tools/latest/bin';tools.mkdir(parents=True);out=root/'out';out.mkdir();log=root/'calls.log'
  setup=tools/'sdkmanager'
  setup.write_text('''#!/usr/bin/env bash
 set -eu
 printf '%s\\n' "sdkmanager $*" >> "$FAKE_CALLS"
 if [[ " $* " == *" emulator "* ]]; then
  if [[ "${FAKE_INSTALL_FAIL:-0}" == 1 ]]; then exit 42; fi
  if [[ "${FAKE_MISSING:-0}" == 1 ]]; then exit 0; fi
  mkdir -p "$ANDROID_SDK_ROOT/emulator"
  cat > "$ANDROID_SDK_ROOT/emulator/emulator" <<'MOCK'
#!/usr/bin/env bash
printf '%s\\n' "emulator $*" >> "$FAKE_CALLS"
exit "${FAKE_ACCEL_RESULT:-0}"
MOCK
  chmod +x "$ANDROID_SDK_ROOT/emulator/emulator"
 fi
 ''');setup.chmod(0o700)
  env={**os.environ,**flags,'ANDROID_SDK_ROOT':str(sdk),'FAKE_CALLS':str(log),'OUT':str(out),'PATH':os.environ['PATH']}
  cmd=['bash','-euo','pipefail','-c',chunk]
  result=subprocess.run(cmd,env=env,text=True,capture_output=True)
  lines=log.read_text().splitlines() if log.exists() else []
  if scenario=='working':
   assert result.returncode==0,(result.returncode,result.stderr)
   assert lines and lines[0].startswith('sdkmanager ') and 'emulator' in lines[0].split(), f'Fresh SDK must install emulator before invocation: {lines}; evidence={list(out.iterdir())}'
   assert 'emulator -accel-check' in lines,'Acceleration probe absent'
   assert lines[-1].endswith('system-images;android-35;default;x86_64'),'Image must be installed after probe'
   assert not (out/'emulator-result.json').exists(),'Clean provisioning falsely reported NOT_RUN'
  else:
   evidence=json.loads((out/'emulator-result.json').read_text())
   assert evidence['status']=='NOT_RUN' and not evidence['emulator_verified'] and not evidence['native_device_verified']
   assert reason in evidence['reason'],evidence
   assert result.returncode==rc,(scenario,result.returncode,result.stderr)
   assert all('system-images;' not in line for line in lines),'No image installation before successful acceleration'
  print('PASS:',scenario,lines)
