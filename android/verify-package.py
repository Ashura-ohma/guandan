#!/usr/bin/env python3
"""Check that the APK contains the exact prepared offline assets and no extra payloads."""
import argparse
from pathlib import Path
from zipfile import ZipFile
import hashlib
import json
import os
import re
import subprocess

base = Path(__file__).resolve().parent
root = base.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('apk', nargs='?', type=Path)
parser.add_argument('--club-preview', action='store_true', help='Verify the independent club preview, not the existing production app')
parser.add_argument('--expected-certificate', help='Expected SHA-256 of the club preview signing certificate; never a private key')
args = parser.parse_args()
apk = args.apk or (base / ('build/club-preview/neon-guandan-club-preview-2.0.0.apk' if args.club_preview else 'build/guandan-1.2.0.apk'))
original_signer = (base / 'signer-certificate.sha256').read_text().strip()
if args.club_preview:
    assert args.expected_certificate and re.fullmatch(r'[0-9a-f]{64}', args.expected_certificate), 'Specify the exact expected club-preview certificate SHA-256'
    assert args.expected_certificate != original_signer, 'Club preview must not use the existing production signer'
else:
    assert not args.expected_certificate, 'Cannot override the pinned production certificate'
asset_names = {'index.html', 'style.css', 'game.js', 'engine.js', 'audio.js', 'hand-layout.js', 'art_lantern_hall.webp', 'art_avatars.webp', 'art_felt.webp', 'art_bamboo_hall.webp','voyage.js','voyage-ui.js','voyage.css','art7_hero.webp','art7/cast-left.webp','art7/cast-partner.webp','art7/cast-right.webp','art7/table.css','palette8.css','table8.css','art8_sunlit.webp','palette10.css','art10/orbit-hero.webp','art10/orbit-cast.webp','feel10.css', 'third_party/guandan-poker-platform.LICENSE'}
checksums = json.loads((base / 'build/asset-checksums.json').read_text())
assert set(checksums['source']) == asset_names, 'Source checksum asset set must match the exact runtime and artwork files plus third-party license notice'
assert set(checksums['bundled']) == asset_names, 'Bundled checksum asset set must match the exact runtime and artwork files plus third-party license notice'
with ZipFile(apk) as z:
    assert z.testzip() is None, 'ZIP integrity failed'
    assets = {name for name in z.namelist() if name.startswith('assets/')}
    expected = {'assets/www/' + name for name in asset_names}
    assert len(z.namelist()) == len(set(z.namelist())), 'Duplicate entries in APK'
    assert assets == expected, f'Unexpected APK assets: {assets ^ expected}'
    for name, expected_hash in checksums['bundled'].items():
        assert hashlib.sha256(z.read('assets/www/' + name)).hexdigest() == expected_hash, f'Bundled asset hash mismatch: {name}'
        assert hashlib.sha256((root / name).read_bytes()).hexdigest() == checksums['source'][name], f'Source changed after packaging: {name}'
    forbidden = ('.jks', '.keystore', '.p12', '.pem', '.key', '.java')
    assert not any(name.lower().endswith(forbidden) or 'password' in name.lower() for name in z.namelist()), 'Private or source material found in APK'
    assert 'classes.dex' in z.namelist(), 'DEX missing'
    html = z.read('assets/www/index.html').decode()
    assert 'Content-Security-Policy' in html, 'Offline CSP missing'
    for directive in ("connect-src 'none'", "media-src 'none'", "object-src 'none'", "frame-src 'none'", "worker-src 'none'"):
        assert directive in html, f'Offline CSP missing: {directive}'
    game = z.read('assets/www/game.js').decode()
    for module in ('./audio.js', './hand-layout.js'):
        assert module in game, f'Frontend does not load the packaged module: {module}'
aapt = os.environ.get('AAPT', 'aapt')
permissions = subprocess.check_output([aapt, 'dump', 'permissions', str(apk)], text=True)
assert 'uses-permission' not in permissions, permissions
badging = subprocess.check_output([aapt, 'dump', 'badging', str(apk)], text=True)
identity = ("name='io.neonguandan.clubpreview'", "versionCode='11'", "versionName='2.0.0-club-preview'", "application-label:'星曜掼蛋 俱乐部体验'") if args.club_preview else ("name='io.neonguandan.game'", "versionCode='3'", "versionName='1.2.0'", "application-label:'星曜掼蛋'")
for marker in (*identity, "sdkVersion:'26'", "targetSdkVersion:'35'"):
    assert marker in badging, f'Manifest mismatch: {marker}'
assert 'application-debuggable' not in badging, 'Debuggable APK'
if args.club_preview:
    package_line = next((line for line in badging.splitlines() if line.startswith('package:')), '')
    for field in identity[:3]:
        assert field in package_line, f'Preview package identity mismatch: {field}'
    assert "launchable-activity: name='io.neonguandan.game.MainActivity'" in badging, 'Preview launch activity mismatch'
xmltree = subprocess.check_output([aapt, 'dump', 'xmltree', str(apk), 'AndroidManifest.xml'], text=True)
orientation = next((line for line in xmltree.splitlines() if 'android:screenOrientation(' in line), '')
assert '=(type 0x10)0xa' in orientation, f'Expected FULL_SENSOR in compiled manifest: {orientation}'
if args.club_preview:
    for attribute in ('allowBackup', 'debuggable', 'usesCleartextTraffic'):
        line = next((line for line in xmltree.splitlines() if f'android:{attribute}(' in line), '')
        assert '=(type 0x12)0x0' in line, f'Preview must disable {attribute}: {line}'
signer_jar = os.environ.get('APKSIGNER_JAR')
signer_command = [os.environ.get('JAVA', 'java'), '-jar', signer_jar] if signer_jar else ['apksigner']
signature = subprocess.check_output(signer_command + ['verify', '--print-certs', str(apk)], text=True)
certificate_hashes = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})$', signature, re.MULTILINE)
expected_signer = args.expected_certificate if args.club_preview else original_signer
assert certificate_hashes == [expected_signer], ('APK must use the expected independent club-preview signing certificate' if args.club_preview else 'APK must use the original 1.0.0 signing certificate')
print('PASS: exact offline runtime and artwork assets plus license notice, current source checksums, no credentials, no Android permissions, release manifest, FULL_SENSOR, valid ZIP')
print('PASS: APK signature matches the expected independent club-preview certificate' if args.club_preview else 'PASS: APK signature matches the original 1.0.0 certificate')
print('APK SHA-256:', hashlib.sha256(apk.read_bytes()).hexdigest())
print('APK bytes:', apk.stat().st_size)
