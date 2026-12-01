#!/usr/bin/env python3
"""Regression cases for studio packaging evidence using synthetic ZIPs/SDK stubs."""
from contextlib import redirect_stdout
from copy import deepcopy
from importlib.util import spec_from_file_location,module_from_spec
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import hashlib,json,warnings

base=Path(__file__).resolve().parent
spec=spec_from_file_location('studio_verifier',base/'verify-studio-preview.py');v=module_from_spec(spec);spec.loader.exec_module(v)
ns='{http://schemas.android.com/apk/res/android}'
original=ET.parse(base/'AndroidManifest.xml').getroot();club=ET.parse(base/'AndroidManifest.club-preview.xml').getroot();studio=ET.parse(base/'AndroidManifest.studio-preview.xml').getroot()
assert len({original.get('package'),club.get('package'),studio.get('package')})==3
assert studio.get('package')==v.PKG and studio.get(ns+'versionCode')==str(v.CODE) and studio.get(ns+'versionName')==v.VERSION
for k in ('package',ns+'versionCode',ns+'versionName'):original.attrib[k]=studio.attrib[k]
original.find('application').attrib[ns+'label']=v.LABEL;original.find('application/activity').attrib[ns+'name']='io.neonguandan.game.MainActivity'
assert ET.tostring(studio)==ET.tostring(original),'Studio manifest must retain production permission/security settings except identity'
CERT='b'*64;HEAD='c'*40;MERGE='d'*40;TREE='e'*40
assert CERT!=v.ORIGINAL_CERT
sig=f'Verified using v2 scheme (APK Signature Scheme v2): true\nSigner #1 certificate SHA-256 digest: {CERT}\n'
badge=f"package: name='{v.PKG}' versionCode='{v.CODE}' versionName='{v.VERSION}'\nsdkVersion:'26'\ntargetSdkVersion:'35'\napplication-label:'{v.LABEL}'\nlaunchable-activity: name='io.neonguandan.game.MainActivity'\n"
policy='; '.join(k+' '+x for k,x in v.CSP.items())
fixtures={name:(b'RIFFxxxxWEBPpayload' if name.endswith('.webp') else b'test content') for name in v.ASSETS}
fixtures['index.html']=f'<head><meta http-equiv="Content-Security-Policy" content="{policy}"></head>'.encode()
fixtures['game.js']=b"import './audio.js'; import './hand-layout.js'; import './engine.js';"

checks=0
def run(label,error=None,mutate=None,expected_head=HEAD,expected_cert=CERT,sdk=False,stub=None,expected_apk_sha256=None):
 global checks
 with TemporaryDirectory(prefix='guandan-studio-verify-') as t:
  bundle=Path(t);apk=bundle/v.APK_NAME; assets=deepcopy(fixtures); extras=[]; duplicate=False; opts={}
  if mutate:mutate(assets,extras,opts)
  with warnings.catch_warnings():
   warnings.simplefilter('ignore',UserWarning)
   with ZipFile(apk,'w') as z:
    for n,content in assets.items():z.writestr('assets/www/'+n,content)
    for n in ['classes.dex','AndroidManifest.xml','resources.arsc']:z.writestr(n,b'synthetic')
    for n in extras:z.writestr(n,b'extra')
  hashes={name:v.sha(c) for name,c in assets.items()}
  meta={'source':deepcopy(hashes),'bundled':deepcopy(hashes)}
  if opts.get('bad_hash'):meta['bundled']['game.js']='f'*64
  (bundle/'asset-checksums.json').write_text(json.dumps(meta))
  data={'package':v.PKG,'version_name':v.VERSION,'version_code':v.CODE,'min_sdk':26,'target_sdk':35,'apk':v.APK_NAME,'bytes':apk.stat().st_size,'sha256':v.sha(apk.read_bytes()),'signing_certificate_sha256':CERT,'signing_mode':'ephemeral','source':{'git_commit':MERGE,'pull_request_head':HEAD,'git_tree':TREE,'clean_tree':True},'native_device_verified':False,'asset_checksums_sha256':v.sha((bundle/'asset-checksums.json').read_bytes())}
  data.update(opts.get('metadata',{}))
  (bundle/'release.json').write_text(json.dumps(data));(bundle/'SHA256SUMS.txt').write_text(opts.get('sum',data['sha256']+'  '+v.APK_NAME+'\n'))
  (bundle/'signature.txt').write_text(opts.get('signature',sig));(bundle/'badging.txt').write_text(opts.get('badging',badge));(bundle/'verification.txt').write_text('synthetic evidence, not real SDK')
  if opts.get('extra_file'):(bundle/opts['extra_file']).write_text('synthetic')
  if opts.get('after_hash'):apk.write_bytes(apk.read_bytes()+b'extra byte')
  orientation='\n'.join(f'A: android:{k}(0x0101000a){value}' for k,value in [('screenOrientation','=(type 0x10)0xa'),('allowBackup','=(type 0x12)0x0'),('debuggable','=(type 0x12)0x0'),('usesCleartextTraffic','=(type 0x12)0x0')])
  responses={'badging':badge,'verify':sig,'permissions':'package: '+v.PKG,'xmltree':orientation};responses.update(stub or {})
  def cmd(argv,**kw):return next(value for name,value in responses.items() if name in argv)
  got=None
  try:
   with patch('subprocess.check_output',side_effect=cmd),redirect_stdout(StringIO()):v.verify_bundle(bundle,expected_head,expected_cert,True,sdk,expected_apk_sha256)
  except ValueError as e:got=str(e)
  if error is None:assert got is None,f'{label}: unexpected: {got}'
  else:assert got and error in got,f'{label}: expected {error}, got {got}'
  checks+=1

run('valid detached synthetic')
run('valid stub SDK evidence',sdk=True)
run('wrong independently pinned APK digest','independently pinned SHA-256',expected_apk_sha256='f'*64)
run('wrong source head','source head',expected_head='a'*40)
run('wrong pinned certificate','pinned artifact certificate',expected_cert='a'*64)
run('wrong identity','Release manifest mismatch: package',lambda a,e,o:o.update(metadata={'package':'io.neonguandan.clubpreview'}))
run('wrong version code','Release manifest mismatch: version_code',lambda a,e,o:o.update(metadata={'version_code':11}))
run('APK changed after evidence','APK digest or byte count mismatch',lambda a,e,o:o.update(after_hash=True))
run('wrong checksum sidecar','SHA256SUMS mismatch',lambda a,e,o:o.update(sum='wrong'))
run('wrong asset evidence digest','Asset evidence digest mismatch',lambda a,e,o:o.update(metadata={'asset_checksums_sha256':'f'*64}))
run('missing art','Offline asset set differs',lambda a,e,o:a.pop('art_felt.webp'))
run('corrupt source record','Bundled asset mismatch',lambda a,e,o:o.update(bad_hash=True))
run('wrong WebP format','Unexpected raster asset encoding',lambda a,e,o:a.update({'art_lantern_hall.webp':b'not webp'}))
run('extra bundled asset','Unexpected bundled APK assets',lambda a,e,o:e.append('assets/www/extra.js'))
run('unexpected executable','Unexpected package payload',lambda a,e,o:e.append('classes2.dex'))
run('duplicate archive entry','Duplicate APK archive entries',lambda a,e,o:e.append('assets/www/game.js'))
run('private material in archive','Private signing or source material',lambda a,e,o:e.append('key.p12'))
run('private material in artifact','Unexpected release bundle entries',lambda a,e,o:o.update(extra_file='private.p12'))
run('CSP source conflict','Duplicate CSP directive',lambda a,e,o:a.update({'index.html':a['index.html'].replace(b'"/></head>',b'"/></head>').replace(b'connect-src \'none\'',b'connect-src \'none\'; connect-src https:')}))
run('CSP network policy broadened','Offline CSP policy differs',lambda a,e,o:a.update({'index.html':a['index.html'].replace(b"connect-src 'none'",b"connect-src https:")}))
run('missing v2 signature','APK v2 signature required',lambda a,e,o:o.update(signature=sig.replace('true','false')))
run('wrong signing evidence','APK signer evidence mismatch',lambda a,e,o:o.update(signature=sig.replace(CERT,'a'*64)))
run('production signer rejected','Invalid release signing identity',lambda a,e,o:o.update(metadata={'signing_certificate_sha256':v.ORIGINAL_CERT}))
run('SDK rejects permission','APK requests Android permission',sdk=True,stub={'permissions':'uses-permission: INTERNET'})
run('SDK disagrees with claimed identity','Package identity mismatch',sdk=True,stub={'badging':badge.replace(v.PKG,'old.preview')})
run('SDK incorrect manifest','Compiled manifest mismatch: allowBackup',sdk=True,stub={'xmltree':'A: android:screenOrientation(0x0101000a)=(type 0x10)0xa\nA: android:allowBackup(0x0101000a)=(type 0x12)0xffffffff'})
run('untrusted CI dirty tree','CI release source tree not clean',lambda a,e,o:o.update(metadata={'source':{'git_commit':MERGE,'pull_request_head':HEAD,'git_tree':TREE,'clean_tree':False}}))
print(f'PASS: 3 distinct app manifests and {checks} studio-verifier regression cases (synthetic APK/SDK only)')
