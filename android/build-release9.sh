#!/usr/bin/env bash
# Stable independent release identity; the historical packages and signers stay untouched.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
# Untrusted pull-request builds must never receive long-term key material.
if [[ "${GITHUB_ACTIONS:-false}" == "true" && -n "${RELEASE9_SIGNING_KEYSTORE:-}${RELEASE9_SIGNING_PASSWORD_FILE:-}${RELEASE9_SIGNER_SHA256:-}" ]]; then
    echo 'Owner-managed signing inputs are not accepted in GitHub PR CI.' >&2; exit 1
fi
# Public fingerprint only, taken from the independently verified prior 6.0 APK.
# This is not secret material and must never be fabricated or omitted for 6.0.
: "${RELEASE9_PRIOR_MASTERPIECE_SHA256:?Set verified previous 6.0 public certificate SHA-256}"
PRIOR_MASTERPIECE="$RELEASE9_PRIOR_MASTERPIECE_SHA256"
python3 - "$PRIOR_MASTERPIECE" <<'PY_PRIOR'
import importlib.util,sys
spec=importlib.util.spec_from_file_location('release_verifier','verify-release9.py')
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
v.verify_prior_masterpiece(sys.argv[1],sys.argv[1])
PY_PRIOR
: "${ANDROID_SDK_ROOT:=${ANDROID_HOME:?Set Android SDK path}}"
TOOLS="$ANDROID_SDK_ROOT/build-tools/36.0.0"
ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/android-35/android.jar"
OUT="$PWD/build/release9"
[[ ! -e "$OUT" ]] || { echo 'Previous release9 output exists; move it aside before rebuilding.' >&2; exit 1; }
WORK="$(mktemp -d)"
mkdir -p build
STAGE="$(mktemp -d "$PWD/build/release9-output.XXXXXX")"
trap 'rm -rf "$WORK" "$STAGE"' EXIT
mkdir -p "$WORK/classes" "$WORK/dex"
python3 prepare-assets.py
python3 test-wrapper.py
python3 test-package.py
python3 test-club-preview.py
python3 test-studio-preview.py
python3 test-collectors-preview.py
python3 test-heritage-preview.py
python3 test-release9.py
python3 test-source-bundle.py verify-release9.py
python3 test-emulator-provision.py
python3 test-avd-home.py
python3 test-emulator-smoke.py
python3 test-emulator-onboarding.py
python3 test-emulator-ready.py
python3 test-native-resume.py
python3 test-cold-lifecycle.py
python3 test-renderer-recovery.py
python3 test-webview-compatibility.py
python3 test-native-extended.py
python3 ../qa/test-browser-ci.py
# The legacy aapt tool expects the manifest basename AndroidManifest.xml.
# Stage a private copy; never overwrite the production manifest.
cp AndroidManifest.release9.xml "$WORK/AndroidManifest.xml"
"$TOOLS/aapt" package -f -M "$WORK/AndroidManifest.xml" -S res -A build/assets -I "$ANDROID_JAR" -F "$WORK/unsigned.apk"
mapfile -t SOURCES < <(find src -name '*.java' | sort)
if command -v javac >/dev/null; then COMPILER=(javac); else COMPILER=(java com.sun.tools.javac.Main); fi
"${COMPILER[@]}" -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$WORK/classes" "${SOURCES[@]}"
mapfile -t CLASSES < <(find "$WORK/classes" -name '*.class' | sort)
"$TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$WORK/dex" "${CLASSES[@]}"
(cd "$WORK/dex" && zip -q -u "$WORK/unsigned.apk" classes.dex)
"$TOOLS/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
# Default PR CI is keyless: issue a throwaway key, never upload or persist it.
# For subsequent compatible preview updates, the owner may locally supply a
# dedicated preview key + password FILE + pinned public certificate SHA-256.
# Production keys are explicitly rejected. Nothing prints the password.
if [[ -n "${RELEASE9_SIGNING_KEYSTORE:-}${RELEASE9_SIGNING_PASSWORD_FILE:-}${RELEASE9_SIGNER_SHA256:-}" ]]; then
    : "${RELEASE9_SIGNING_KEYSTORE:?Provide dedicated preview keystore}"
    : "${RELEASE9_SIGNING_PASSWORD_FILE:?Provide preview password file}"
    : "${RELEASE9_SIGNER_SHA256:?Provide pinned public preview certificate SHA-256}"
    python3 - "$RELEASE9_SIGNING_KEYSTORE" "$RELEASE9_SIGNING_PASSWORD_FILE" "$RELEASE9_SIGNER_SHA256" "$PRIOR_MASTERPIECE" <<'PY'
from pathlib import Path
import re, sys
repo=Path.cwd().parent.resolve()
for arg in sys.argv[1:3]:
 p=Path(arg).resolve(strict=True)
 assert p.is_file() and not p.is_relative_to(repo), 'Signing inputs must be private files outside the source checkout'
 assert not p.stat().st_mode & 0o077, 'Signing input files must have owner-only permissions'
assert re.fullmatch('[0-9a-f]{64}',sys.argv[3]), 'Use the lowercase SHA-256 of the public certificate'
assert sys.argv[3] == Path('release-signer-certificate.sha256').read_text().strip(), 'Unexpected owner release certificate'
prior={Path('signer-certificate.sha256').read_text().strip(),'0d9eefd339abd01708eb07e59335af2f2b43c0da1ac37f5729f4c6f481dc50bb','549b647be8bb39b0611de6b1543abb88edd9fce3ffaa27d8ceab0d185a2aecca','d69fa5ada9830c16e7c9d934002301acd74a43fe8d3f3bd58403142c72c99fec','c3229129cebd0a58cdcaf2c4dfd9b166364657e9841b482228898d3d8bd7cffa','3fe36721a54bfd62de32d201e6adf62aa237c2554983865fddafd56e19d7fce5'}
assert sys.argv[3] not in prior and sys.argv[3]!=sys.argv[4], 'Never reuse a previous preview or production signing key for release 9'
PY
    KEY="$RELEASE9_SIGNING_KEYSTORE"
    PASSFILE="$RELEASE9_SIGNING_PASSWORD_FILE"
    EXPECTED="$RELEASE9_SIGNER_SHA256"
    SIGNING_MODE=owner-managed
else
    [[ "${GITHUB_ACTIONS:-false}" == "true" ]] || { echo "Local delivery requires the pinned private release signing key." >&2; exit 1; }
    KEY="$WORK/preview.p12"
    PASSFILE="$WORK/password.txt"
    python3 - "$PASSFILE" <<'PY'
from pathlib import Path
import secrets,sys
Path(sys.argv[1]).write_text(secrets.token_urlsafe(32))
PY
    keytool -genkeypair -alias release7 -keystore "$KEY" -storetype PKCS12 -storepass:file "$PASSFILE" -keypass:file "$PASSFILE" -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Guandan CI Test Only' >/dev/null 2>&1
    EXPECTED="$(keytool -exportcert -alias release7 -keystore "$KEY" -storepass:file "$PASSFILE" | sha256sum | cut -d' ' -f1)"
    SIGNING_MODE=ephemeral
fi
# Confirm the public cert before signing: a pinned hash alone is insufficient.
ACTUAL="$(keytool -exportcert -alias release7 -keystore "$KEY" -storepass:file "$PASSFILE" | sha256sum | cut -d' ' -f1)"
python3 - "$ACTUAL" "$EXPECTED" "$PRIOR_MASTERPIECE" <<'PY_SIGNER'
import importlib.util,sys
spec=importlib.util.spec_from_file_location('release_verifier','verify-release9.py')
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
actual,expected,prior=sys.argv[1:]
assert actual==expected and v.exact_hash(actual) and actual not in v.OLD_CERTS and actual!=prior,'Unexpected or reused preview signer; refusing to sign'
PY_SIGNER
APK="$STAGE/neon-guandan-release-9.0.0.apk"
# PKCS#12 uses the same store and key password. Only pass the password
# source once: apksigner reads sequentially when the same file is specified twice.
"$TOOLS/apksigner" sign --ks "$KEY" --ks-key-alias release7 --ks-pass "file:$PASSFILE" --out "$APK" "$WORK/aligned.apk"
"$TOOLS/apksigner" verify --verbose --print-certs "$APK" > "$STAGE/signature.txt"
"$TOOLS/zipalign" -c 4 "$APK"
"$TOOLS/aapt" dump badging "$APK" > "$STAGE/badging.txt"
grep -F 'Verified using v2 scheme (APK Signature Scheme v2): true' "$STAGE/signature.txt"
cp build/asset-checksums.json "$STAGE/asset-checksums.json"
python3 - "$APK" "$STAGE/release.json" "$EXPECTED" "$SIGNING_MODE" "$PRIOR_MASTERPIECE" <<'PY'
import hashlib,json,os,sys,subprocess,re
from pathlib import Path
from zipfile import ZipFile
apk, output = map(Path,sys.argv[1:3])
def git(*args):return subprocess.check_output(['git',*args],text=True).strip()
source = {'git_commit':git('rev-parse','HEAD'),'git_tree':git('show','-s','--format=%T','HEAD'),'pull_request_head':os.getenv('PR_HEAD_SHA'),'workflow_run':os.getenv('GITHUB_RUN_ID'),'clean_tree':not git('status','--porcelain','--untracked-files=normal')}
if os.getenv('GITHUB_ACTIONS')=='true':
 assert source['git_commit']==os.environ['GITHUB_SHA'] and source['clean_tree'], 'CI checkout provenance mismatch'
 assert re.fullmatch('[0-9a-f]{40}',source['pull_request_head'] or ''), 'CI missing PR head'
 parents=[line.split()[1] for line in git('cat-file','-p','HEAD').splitlines() if line.startswith('parent ')]
 assert source['pull_request_head'] in [source['git_commit'],*parents], 'CI PR head does not match checked-out merge commit'
entries=apk.parent/'package-entries.json'
with ZipFile(apk) as z:
 names=z.namelist();assert len(names)==len(set(names)), 'Duplicate archive entries'
 entries.write_text(json.dumps({n:{'bytes':z.getinfo(n).file_size,'sha256':hashlib.sha256(z.read(n)).hexdigest()} for n in sorted(names)},indent=2)+'\n')
manifest = {'package': 'io.neonguandan.release', 'version_name': '9.0.0', 'version_code': 134, 'min_sdk': 26, 'target_sdk': 35, 'apk': apk.name, 'bytes': apk.stat().st_size, 'sha256': hashlib.sha256(apk.read_bytes()).hexdigest(), 'signing_certificate_sha256': sys.argv[3], 'signing_mode': sys.argv[4], 'prior_masterpiece_certificate_sha256':sys.argv[5], 'source': source, 'native_device_verified': False, 'asset_checksums_sha256':hashlib.sha256((apk.parent/'asset-checksums.json').read_bytes()).hexdigest(),'package_entries_sha256':hashlib.sha256(entries.read_bytes()).hexdigest()}
output.write_text(json.dumps(manifest,indent=2)+'\n')
PY
(cd "$STAGE" && sha256sum neon-guandan-release-9.0.0.apk > SHA256SUMS.txt)
# Write the fresh SDK verification record, then verify the entire staged artifact.
# Avoid invalidating the index while tee writes. Verify against an initial
# placeholder, then stage actual SDK evidence and re-index the final artifact.
: > "$STAGE/verification.txt"
python3 write-release9-bundle-index.py "$STAGE"
VERIFY_ARGS=(--expected-prior-masterpiece-certificate "$PRIOR_MASTERPIECE")
if [[ "${GITHUB_ACTIONS:-false}" == "true" ]]; then VERIFY_ARGS+=(--expected-head "$PR_HEAD_SHA"); fi
AAPT="$TOOLS/aapt" APKSIGNER="$TOOLS/apksigner" python3 verify-release9.py "$STAGE" --sdk --expected-certificate "$EXPECTED" "${VERIFY_ARGS[@]}" | tee "$WORK/verification.txt"
# The SDK pass verifies the same APK and all compiled records. Final bundle
# adds its captured report; do not create a circular hash of the index.
cp "$WORK/verification.txt" "$STAGE/verification.txt"
python3 write-release9-bundle-index.py "$STAGE"
python3 verify-release9.py "$STAGE" --expected-certificate "$EXPECTED" "${VERIFY_ARGS[@]}"
# Only publish this exact allowlist. No key, password, or transient derived file.
python3 - "$STAGE" <<'PY'
from pathlib import Path
import sys
out=Path(sys.argv[1]); allowed={'neon-guandan-release-9.0.0.apk','neon-guandan-release-9.0.0.apk.idsig','signature.txt','badging.txt','verification.txt','asset-checksums.json','release.json','SHA256SUMS.txt','package-entries.json','bundle-index.json'}
actual={p.name for p in out.iterdir()}; assert actual<=allowed and allowed-{'neon-guandan-release-9.0.0.apk.idsig'}<=actual, 'Unexpected staged artifacts'
PY
mv "$STAGE" "$OUT"
# Pin detached native-job input to the exact artifact verified by this build
# job, independent of self-reported sidecars in the downloaded ZIP.
if [[ "${GITHUB_ACTIONS:-false}" == true && -n "${GITHUB_OUTPUT:-}" ]]; then
    python3 - "$OUT" >> "$GITHUB_OUTPUT" <<'PY_OUTPUT'
from pathlib import Path
import hashlib,json,sys
out=Path(sys.argv[1])
release=json.loads((out/'release.json').read_text())
print('apk_sha256='+release['sha256'])
print('bundle_index_sha256='+hashlib.sha256((out/'bundle-index.json').read_bytes()).hexdigest())
print('signing_certificate_sha256='+release['signing_certificate_sha256'])
PY_OUTPUT
fi
