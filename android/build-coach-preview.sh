#!/usr/bin/env bash
# Builds a separate, offline coach preview. Does not use or replace production keys.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_SDK_ROOT:=${ANDROID_HOME:?Set Android SDK path}}"
TOOLS="$ANDROID_SDK_ROOT/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/android-35/android.jar"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/classes" "$WORK/dex" build/coach-preview
python3 prepare-assets.py
python3 test-wrapper.py
python3 - "$WORK/AndroidManifest.xml" <<'PY'
from pathlib import Path
import sys
s=Path('AndroidManifest.xml').read_text()
s=s.replace('package="io.neonguandan.game"','package="io.neonguandan.coach"')
s=s.replace('android:name=".MainActivity"','android:name="io.neonguandan.game.MainActivity"')
s=s.replace('android:versionCode="3" android:versionName="1.2.0"','android:versionCode="1" android:versionName="1.3.0-coach-preview"')
s=s.replace('android:label="星曜掼蛋"','android:label="星曜掼蛋 教练体验"')
Path(sys.argv[1]).write_text(s)
PY
"$TOOLS/aapt" package -f -M "$WORK/AndroidManifest.xml" -S res -A build/assets -I "$ANDROID_JAR" -F "$WORK/unsigned.apk"
mapfile -t SOURCES < <(find src -name '*.java' | sort)
javac -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$WORK/classes" "${SOURCES[@]}"
mapfile -t CLASSES < <(find "$WORK/classes" -name '*.class')
"$TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$WORK/dex" "${CLASSES[@]}"
(cd "$WORK/dex" && zip -q -u "$WORK/unsigned.apk" classes.dex)
"$TOOLS/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
# This is deliberately an ephemeral preview signer, not the previous app's signer.
# The key and generated password are never uploaded.
umask 077
python3 - "$WORK/password.txt" <<'PY'
import secrets,sys
from pathlib import Path
Path(sys.argv[1]).write_text(secrets.token_urlsafe(32))
PY
keytool -genkeypair -alias coach-preview -keystore "$WORK/preview.p12" -storetype PKCS12 -storepass:file "$WORK/password.txt" -keypass:file "$WORK/password.txt" -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Guandan Coach Preview' >/dev/null 2>&1
APK="$PWD/build/coach-preview/neon-guandan-coach-preview-1.3.0.apk"
"$TOOLS/apksigner" sign --ks "$WORK/preview.p12" --ks-pass "file:$WORK/password.txt" --out "$APK" "$WORK/aligned.apk"
"$TOOLS/apksigner" verify --verbose --print-certs "$APK" > build/coach-preview/signature.txt
"$TOOLS/zipalign" -c 4 "$APK"
"$TOOLS/aapt" dump badging "$APK" > build/coach-preview/badging.txt
"$TOOLS/aapt" dump permissions "$APK" > "$WORK/permissions.txt"
grep -F "name='io.neonguandan.coach'" build/coach-preview/badging.txt
grep -F "versionName='1.3.0-coach-preview'" build/coach-preview/badging.txt
grep -F "sdkVersion:'26'" build/coach-preview/badging.txt
! grep -q 'uses-permission' "$WORK/permissions.txt"
! grep -q 'application-debuggable' build/coach-preview/badging.txt
python3 - "$APK" <<'PY'
import hashlib,json,sys
from pathlib import Path
from zipfile import ZipFile
root=Path.cwd().parent
checks=json.loads(Path('build/asset-checksums.json').read_text())
expected={'index.html','style.css','game.js','engine.js','audio.js','hand-layout.js','art_lantern_hall.webp','art_avatars.webp','art_felt.webp','art_bamboo_hall.webp','third_party/guandan-poker-platform.LICENSE'}
assert set(checks['source'])==expected==set(checks['bundled'])
with ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 assert len(z.namelist())==len(set(z.namelist()))
 assert {x for x in z.namelist() if x.startswith('assets/')}=={'assets/www/'+x for x in expected}
 for n,h in checks['bundled'].items():
  assert hashlib.sha256(z.read('assets/www/'+n)).hexdigest()==h,n
  assert hashlib.sha256((root/n).read_bytes()).hexdigest()==checks['source'][n],n
 assert 'classes.dex' in z.namelist()
 assert all(not x.endswith(('.jks','.p12','.key','.pem')) and 'password' not in x.lower() for x in z.namelist())
 html=z.read('assets/www/index.html').decode()
 assert "connect-src 'none'" in html and "media-src 'none'" in html
 assert 'coachAdvice' in z.read('assets/www/engine.js').decode()
 assert 'coach-toggle' in z.read('assets/www/game.js').decode()
print('Verified APK archive, exact assets, no private keys, offline CSP, coach feature.')
PY
(cd build/coach-preview && sha256sum neon-guandan-coach-preview-1.3.0.apk > SHA256SUMS.txt)
