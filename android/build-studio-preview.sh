#!/usr/bin/env bash
# Independently installable preview; the production package and signer stay untouched.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
# Untrusted pull-request builds must never receive long-term key material.
if [[ "${GITHUB_ACTIONS:-false}" == "true" && -n "${STUDIO_SIGNING_KEYSTORE:-}${STUDIO_SIGNING_PASSWORD_FILE:-}${STUDIO_SIGNER_SHA256:-}" ]]; then
    echo 'Owner-managed signing inputs are not accepted in GitHub PR CI.' >&2; exit 1
fi
: "${ANDROID_SDK_ROOT:=${ANDROID_HOME:?Set Android SDK path}}"
TOOLS="$ANDROID_SDK_ROOT/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/android-35/android.jar"
OUT="$PWD/build/studio-preview"
[[ ! -e "$OUT" ]] || { echo 'Previous studio-preview output exists; move it aside before rebuilding.' >&2; exit 1; }
WORK="$(mktemp -d)"
mkdir -p build
STAGE="$(mktemp -d "$PWD/build/studio-preview-output.XXXXXX")"
trap 'rm -rf "$WORK" "$STAGE"' EXIT
mkdir -p "$WORK/classes" "$WORK/dex"
python3 prepare-assets.py
python3 test-wrapper.py
python3 test-package.py
python3 test-club-preview.py
python3 test-studio-preview.py
# The legacy aapt tool expects the manifest basename AndroidManifest.xml.
# Stage a private copy; never overwrite the production manifest.
cp AndroidManifest.studio-preview.xml "$WORK/AndroidManifest.xml"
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
if [[ -n "${STUDIO_SIGNING_KEYSTORE:-}${STUDIO_SIGNING_PASSWORD_FILE:-}${STUDIO_SIGNER_SHA256:-}" ]]; then
    : "${STUDIO_SIGNING_KEYSTORE:?Provide dedicated preview keystore}"
    : "${STUDIO_SIGNING_PASSWORD_FILE:?Provide preview password file}"
    : "${STUDIO_SIGNER_SHA256:?Provide pinned public preview certificate SHA-256}"
    python3 - "$STUDIO_SIGNING_KEYSTORE" "$STUDIO_SIGNING_PASSWORD_FILE" "$STUDIO_SIGNER_SHA256" <<'PY'
from pathlib import Path
import re, sys
repo=Path.cwd().parent.resolve()
for arg in sys.argv[1:3]:
 p=Path(arg).resolve(strict=True)
 assert p.is_file() and not p.is_relative_to(repo), 'Signing inputs must be private files outside the source checkout'
 assert not p.stat().st_mode & 0o077, 'Signing input files must have owner-only permissions'
assert re.fullmatch('[0-9a-f]{64}',sys.argv[3]), 'Use the lowercase SHA-256 of the public certificate'
assert sys.argv[3] != Path('signer-certificate.sha256').read_text().strip(), 'Never reuse the production signing key for studio preview'
PY
    KEY="$STUDIO_SIGNING_KEYSTORE"
    PASSFILE="$STUDIO_SIGNING_PASSWORD_FILE"
    EXPECTED="$STUDIO_SIGNER_SHA256"
    SIGNING_MODE=owner-managed
else
    KEY="$WORK/preview.p12"
    PASSFILE="$WORK/password.txt"
    python3 - "$PASSFILE" <<'PY'
from pathlib import Path
import secrets,sys
Path(sys.argv[1]).write_text(secrets.token_urlsafe(32))
PY
    keytool -genkeypair -alias studio-preview -keystore "$KEY" -storetype PKCS12 -storepass:file "$PASSFILE" -keypass:file "$PASSFILE" -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Guandan Studio Preview' >/dev/null 2>&1
    EXPECTED="$(keytool -exportcert -alias studio-preview -keystore "$KEY" -storepass:file "$PASSFILE" | sha256sum | cut -d' ' -f1)"
    SIGNING_MODE=ephemeral
fi
# Confirm the public cert before signing: a pinned hash alone is insufficient.
ACTUAL="$(keytool -exportcert -alias studio-preview -keystore "$KEY" -storepass:file "$PASSFILE" | sha256sum | cut -d' ' -f1)"
[[ "$ACTUAL" == "$EXPECTED" && "$ACTUAL" != "$(cat signer-certificate.sha256)" ]] || { echo 'Unexpected preview signer; refusing to sign.' >&2; exit 1; }
APK="$STAGE/neon-guandan-studio-preview-3.0.0.apk"
# PKCS#12 uses the same store and key password. Only pass the password
# source once: apksigner reads sequentially when the same file is specified twice.
"$TOOLS/apksigner" sign --ks "$KEY" --ks-key-alias studio-preview --ks-pass "file:$PASSFILE" --out "$APK" "$WORK/aligned.apk"
"$TOOLS/apksigner" verify --verbose --print-certs "$APK" > "$STAGE/signature.txt"
"$TOOLS/zipalign" -c 4 "$APK"
"$TOOLS/aapt" dump badging "$APK" > "$STAGE/badging.txt"
grep -F 'Verified using v2 scheme (APK Signature Scheme v2): true' "$STAGE/signature.txt"
cp build/asset-checksums.json "$STAGE/asset-checksums.json"
python3 - "$APK" "$STAGE/release.json" "$EXPECTED" "$SIGNING_MODE" <<'PY'
import hashlib,json,os,sys,subprocess,re
from pathlib import Path
apk, output = map(Path,sys.argv[1:3])
def git(*args):return subprocess.check_output(['git',*args],text=True).strip()
source = {'git_commit':git('rev-parse','HEAD'),'git_tree':git('show','-s','--format=%T','HEAD'),'pull_request_head':os.getenv('PR_HEAD_SHA'),'workflow_run':os.getenv('GITHUB_RUN_ID'),'clean_tree':not git('status','--porcelain','--untracked-files=normal')}
if os.getenv('GITHUB_ACTIONS')=='true':
 assert source['git_commit']==os.environ['GITHUB_SHA'] and source['clean_tree'], 'CI checkout provenance mismatch'
 assert re.fullmatch('[0-9a-f]{40}',source['pull_request_head'] or ''), 'CI missing PR head'
 parents=[line.split()[1] for line in git('cat-file','-p','HEAD').splitlines() if line.startswith('parent ')]
 assert source['pull_request_head'] in [source['git_commit'],*parents], 'CI PR head does not match checked-out merge commit'
manifest = {'package': 'io.neonguandan.studiopreview', 'version_name': '3.0.0-studio-preview', 'version_code': 21, 'min_sdk': 26, 'target_sdk': 35, 'apk': apk.name, 'bytes': apk.stat().st_size, 'sha256': hashlib.sha256(apk.read_bytes()).hexdigest(), 'signing_certificate_sha256': sys.argv[3], 'signing_mode': sys.argv[4], 'source': source, 'native_device_verified': False, 'asset_checksums_sha256':hashlib.sha256((apk.parent/'asset-checksums.json').read_bytes()).hexdigest()}
output.write_text(json.dumps(manifest,indent=2)+'\n')
PY
(cd "$STAGE" && sha256sum neon-guandan-studio-preview-3.0.0.apk > SHA256SUMS.txt)
# Write the fresh SDK verification record, then verify the entire staged artifact.
# The verifier requires that verification.txt exists but does not trust its contents.
: > "$STAGE/verification.txt"
VERIFY_ARGS=()
if [[ "${GITHUB_ACTIONS:-false}" == "true" ]]; then VERIFY_ARGS+=(--expected-head "$PR_HEAD_SHA"); fi
AAPT="$TOOLS/aapt" APKSIGNER="$TOOLS/apksigner" python3 verify-studio-preview.py "$STAGE" --sdk --expected-certificate "$EXPECTED" "${VERIFY_ARGS[@]}" | tee "$STAGE/verification.txt"
# Only publish this exact allowlist. No key, password, or transient derived file.
python3 - "$STAGE" <<'PY'
from pathlib import Path
import sys
out=Path(sys.argv[1]); allowed={'neon-guandan-studio-preview-3.0.0.apk','neon-guandan-studio-preview-3.0.0.apk.idsig','signature.txt','badging.txt','verification.txt','asset-checksums.json','release.json','SHA256SUMS.txt'}
actual={p.name for p in out.iterdir()}; assert actual<=allowed and allowed-{'neon-guandan-studio-preview-3.0.0.apk.idsig'}<=actual, 'Unexpected staged artifacts'
PY
mv "$STAGE" "$OUT"
