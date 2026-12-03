#!/usr/bin/env bash
# Independently installable preview; the production package and signer stay untouched.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
: "${ANDROID_SDK_ROOT:=${ANDROID_HOME:?Set Android SDK path}}"
TOOLS="$ANDROID_SDK_ROOT/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/android-35/android.jar"
OUT="$PWD/build/club-preview"
[[ ! -e "$OUT" ]] || { echo 'Previous club-preview output exists; move it aside before rebuilding.' >&2; exit 1; }
WORK="$(mktemp -d)"
mkdir -p build
STAGE="$(mktemp -d "$PWD/build/club-preview-output.XXXXXX")"
trap 'rm -rf "$WORK" "$STAGE"' EXIT
mkdir -p "$WORK/classes" "$WORK/dex"
python3 prepare-assets.py
python3 test-wrapper.py
python3 test-package.py
python3 test-club-preview.py
# The legacy aapt tool expects the manifest basename AndroidManifest.xml.
# Stage a private copy; never overwrite the production manifest.
cp AndroidManifest.club-preview.xml "$WORK/AndroidManifest.xml"
"$TOOLS/aapt" package -f -M "$WORK/AndroidManifest.xml" -S res -A build/assets -I "$ANDROID_JAR" -F "$WORK/unsigned.apk"
mapfile -t SOURCES < <(find src -name '*.java' | sort)
javac -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$WORK/classes" "${SOURCES[@]}"
mapfile -t CLASSES < <(find "$WORK/classes" -name '*.class' | sort)
"$TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$WORK/dex" "${CLASSES[@]}"
(cd "$WORK/dex" && zip -q -u "$WORK/unsigned.apk" classes.dex)
"$TOOLS/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
# Default PR CI is keyless: issue a throwaway key, never upload or persist it.
# For subsequent compatible preview updates, the owner may locally supply a
# dedicated preview key + password FILE + pinned public certificate SHA-256.
# Production keys are explicitly rejected. Nothing prints the password.
if [[ -n "${CLUB_SIGNING_KEYSTORE:-}${CLUB_SIGNING_PASSWORD_FILE:-}${CLUB_SIGNER_SHA256:-}" ]]; then
    : "${CLUB_SIGNING_KEYSTORE:?Provide dedicated preview keystore}"
    : "${CLUB_SIGNING_PASSWORD_FILE:?Provide preview password file}"
    : "${CLUB_SIGNER_SHA256:?Provide pinned public preview certificate SHA-256}"
    python3 - "$CLUB_SIGNING_KEYSTORE" "$CLUB_SIGNING_PASSWORD_FILE" "$CLUB_SIGNER_SHA256" <<'PY'
from pathlib import Path
import re, sys
repo=Path.cwd().parent.resolve()
for arg in sys.argv[1:3]:
 p=Path(arg).resolve(strict=True)
 assert p.is_file() and not p.is_relative_to(repo), 'Signing inputs must be private files outside the source checkout'
 assert not p.stat().st_mode & 0o077, 'Signing input files must have owner-only permissions'
assert re.fullmatch('[0-9a-f]{64}',sys.argv[3]), 'Use the lowercase SHA-256 of the public certificate'
assert sys.argv[3] != Path('signer-certificate.sha256').read_text().strip(), 'Never reuse the production signing key for club preview'
PY
    KEY="$CLUB_SIGNING_KEYSTORE"
    PASSFILE="$CLUB_SIGNING_PASSWORD_FILE"
    EXPECTED="$CLUB_SIGNER_SHA256"
    SIGNING_MODE=owner-managed
else
    KEY="$WORK/preview.p12"
    PASSFILE="$WORK/password.txt"
    python3 - "$PASSFILE" <<'PY'
from pathlib import Path
import secrets,sys
Path(sys.argv[1]).write_text(secrets.token_urlsafe(32))
PY
    keytool -genkeypair -alias club-preview -keystore "$KEY" -storetype PKCS12 -storepass:file "$PASSFILE" -keypass:file "$PASSFILE" -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Guandan Club Preview' >/dev/null 2>&1
    EXPECTED="$(keytool -exportcert -alias club-preview -keystore "$KEY" -storepass:file "$PASSFILE" | sha256sum | cut -d' ' -f1)"
    SIGNING_MODE=ephemeral
fi
# Confirm the public cert before signing: a pinned hash alone is insufficient.
ACTUAL="$(keytool -exportcert -alias club-preview -keystore "$KEY" -storepass:file "$PASSFILE" | sha256sum | cut -d' ' -f1)"
[[ "$ACTUAL" == "$EXPECTED" && "$ACTUAL" != "$(cat signer-certificate.sha256)" ]] || { echo 'Unexpected preview signer; refusing to sign.' >&2; exit 1; }
APK="$STAGE/neon-guandan-club-preview-2.0.0.apk"
# PKCS#12 uses the same store and key password. Only pass the password
# source once: apksigner reads sequentially when the same file is specified twice.
"$TOOLS/apksigner" sign --ks "$KEY" --ks-key-alias club-preview --ks-pass "file:$PASSFILE" --out "$APK" "$WORK/aligned.apk"
"$TOOLS/apksigner" verify --verbose --print-certs "$APK" > "$STAGE/signature.txt"
"$TOOLS/zipalign" -c 4 "$APK"
"$TOOLS/aapt" dump badging "$APK" > "$STAGE/badging.txt"
AAPT="$TOOLS/aapt" PATH="$TOOLS:$PATH" python3 verify-package.py "$APK" --club-preview --expected-certificate "$EXPECTED" | tee "$STAGE/verification.txt"
grep -F 'Verified using v2 scheme (APK Signature Scheme v2): true' "$STAGE/signature.txt"
cp build/asset-checksums.json "$STAGE/asset-checksums.json"
python3 - "$APK" "$STAGE/release.json" "$EXPECTED" "$SIGNING_MODE" <<'PY'
import hashlib,json,os,sys
from pathlib import Path
apk, output = map(Path,sys.argv[1:3])
source = {'git_commit': os.getenv('GITHUB_SHA'), 'pull_request_head': os.getenv('PR_HEAD_SHA'), 'workflow_run': os.getenv('GITHUB_RUN_ID')}
manifest = {'package': 'io.neonguandan.clubpreview', 'version_name': '2.0.0-club-preview', 'version_code': 11, 'min_sdk': 26, 'target_sdk': 35, 'apk': apk.name, 'bytes': apk.stat().st_size, 'sha256': hashlib.sha256(apk.read_bytes()).hexdigest(), 'signing_certificate_sha256': sys.argv[3], 'signing_mode': sys.argv[4], 'source': source, 'native_device_verified': False}
output.write_text(json.dumps(manifest,indent=2)+'\n')
PY
(cd "$STAGE" && sha256sum neon-guandan-club-preview-2.0.0.apk > SHA256SUMS.txt)
# Only publish this exact allowlist. No key, password, or transient derived file.
python3 - "$STAGE" <<'PY'
from pathlib import Path
import sys
out=Path(sys.argv[1]); allowed={'neon-guandan-club-preview-2.0.0.apk','neon-guandan-club-preview-2.0.0.apk.idsig','signature.txt','badging.txt','verification.txt','asset-checksums.json','release.json','SHA256SUMS.txt'}
actual={p.name for p in out.iterdir()}; assert actual<=allowed and allowed-{'neon-guandan-club-preview-2.0.0.apk.idsig'}<=actual, 'Unexpected staged artifacts'
PY
mv "$STAGE" "$OUT"
