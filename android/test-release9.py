#!/usr/bin/env python3
"""Regression cases for masterpiece packaging evidence using synthetic ZIPs/SDK stubs."""
from contextlib import redirect_stdout
from copy import deepcopy
from importlib.util import spec_from_file_location,module_from_spec
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import hashlib,json,warnings,subprocess,sys,argparse,inspect


base=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--verifier',type=Path,default=base/'verify-release9.py');parser.add_argument('--case')
args=parser.parse_args()
v=type(sys)('release9_verifier');v.__file__=str(base/'verify-release9.py')
exec(compile(args.verifier.read_text(),str(args.verifier),'exec'),v.__dict__)
ns='{http://schemas.android.com/apk/res/android}'
original=ET.parse(base/'AndroidManifest.xml').getroot();club=ET.parse(base/'AndroidManifest.club-preview.xml').getroot();masterpiece=ET.parse(base/'AndroidManifest.release9.xml').getroot()
studio=ET.parse(base/'AndroidManifest.studio-preview.xml').getroot();collectors=ET.parse(base/'AndroidManifest.collectors-preview.xml').getroot();heritage=ET.parse(base/'AndroidManifest.heritage-preview.xml').getroot()
previous=ET.parse(base/'AndroidManifest.masterpiece-preview.xml').getroot()
assert len({original.get('package'),club.get('package'),studio.get('package'),collectors.get('package'),heritage.get('package'),previous.get('package'),masterpiece.get('package')})==7
assert masterpiece.get('package')==v.PKG and masterpiece.get(ns+'versionCode')==str(v.CODE) and masterpiece.get(ns+'versionName')==v.VERSION
release8=ET.parse(base/'AndroidManifest.release8.xml').getroot()
assert release8.get('package')==masterpiece.get('package') and int(masterpiece.get(ns+'versionCode'))>int(release8.get(ns+'versionCode')), '8.0 upgrade must keep package identity and raise versionCode'
assert (base/'release-signer-certificate.sha256').read_text().strip()=='ade2460fa86b8cb7f2916ae5fa7fe8e457292984c3227e8141eb15d7ddfe2cbc', 'Release certificate pin must remain unchanged'
for k in ('package',ns+'versionCode',ns+'versionName'):original.attrib[k]=masterpiece.attrib[k]
original.find('application').attrib[ns+'label']=v.LABEL;original.find('application/activity').attrib[ns+'name']='io.neonguandan.game.MainActivity'
# Release 9 handles font-scale changes in-place, applying the OS multiplier
# explicitly, so the WebView and its accessibility tree need not be recreated.
activity=original.find('application/activity')
activity.attrib[ns+'configChanges']+='|fontScale'
assert ET.tostring(masterpiece)==ET.tostring(original),'Release manifest must keep exact production permissions/security settings; only identity and fontScale lifecycle differ'
assert 'setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100))' in (base/'src/io/neonguandan/game/MainActivity.java').read_text()
PRIOR='a'*64;CERT='b'*64;HEAD='c'*40;MERGE='d'*40;TREE='e'*40
assert CERT!=v.ORIGINAL_CERT
sig=f'Verified using v2 scheme (APK Signature Scheme v2): true\nVerified using v3 scheme (APK Signature Scheme v3): true\nSigner #1 certificate SHA-256 digest: {CERT}\n'
badge=f"package: name='{v.PKG}' versionCode='{v.CODE}' versionName='{v.VERSION}'\nsdkVersion:'26'\ntargetSdkVersion:'35'\napplication-label:'{v.LABEL}'\nlaunchable-activity: name='io.neonguandan.game.MainActivity'\napplication-icon-160:'res/mipmap-anydpi-v26/ic_launcher.xml'\n"
policy='; '.join(k+' '+x for k,x in v.CSP.items())
fixtures={name:(b'RIFFxxxxWEBPpayload' if name.endswith('.webp') else b'test content') for name in v.ASSETS}
fixtures['index.html']=f'<head><meta http-equiv="Content-Security-Policy" content="{policy}"></head>'.encode()
fixtures['game.js']=b"import './audio.js'; import './hand-layout.js'; import './engine.js';"

checks=0
def run(label,error=None,mutate=None,expected_head=HEAD,expected_cert=CERT,sdk=False,stub=None,expected_apk_sha256=None,expected_index_sha256=None,expected_prior=PRIOR):
 global checks
 if args.case and args.case!=label:return
 with TemporaryDirectory(prefix='guandan-masterpiece-verify-') as t:
  bundle=Path(t);apk=bundle/v.APK_NAME; assets=deepcopy(fixtures); extras=[]; duplicate=False; opts={}
  if mutate:mutate(assets,extras,opts)
  with warnings.catch_warnings():
   warnings.simplefilter('ignore',UserWarning)
   with ZipFile(apk,'w') as z:
    for n,content in assets.items():z.writestr('assets/www/'+n,content)
    compiled={'classes.dex':b'dex\n038\x00synthetic','AndroidManifest.xml':b'\x03\x00\x08\x00synthetic','resources.arsc':b'synthetic',**{n:(b'\x89PNG\r\n\x1a\nsynthetic' if n.endswith('.png') else b'\x03\x00\x08\x00synthetic') for n in v.RESOURCES}}
    if opts.get('compiled_mutation'):opts['compiled_mutation'](compiled)
    for n,c in compiled.items():z.writestr(n,c)
    for n in extras:z.writestr(n,b'extra')
  hashes={name:v.sha(c) for name,c in assets.items()}
  meta={'source':deepcopy(hashes),'bundled':deepcopy(hashes)}
  if opts.get('bad_hash'):meta['bundled']['game.js']='f'*64
  packed_meta=json.dumps(meta)
  if opts.get('duplicate_checks'):packed_meta=packed_meta[:-1]+', "source": '+json.dumps(meta['source'])+'}'
  (bundle/'asset-checksums.json').write_text(packed_meta)
  entries_path=bundle/'package-entries.json'
  with ZipFile(apk) as z:
   entry_record={n:{'bytes':z.getinfo(n).file_size,'sha256':v.sha(z.read(n))} for n in z.namelist()}
  if opts.get('entry_mutation'):opts['entry_mutation'](entry_record)
  packed_entries=json.dumps(entry_record)
  if opts.get('duplicate_entries'):
   n=next(iter(entry_record));packed_entries=packed_entries[:-1]+', '+json.dumps(n)+': '+json.dumps(entry_record[n])+'}'
  entries_path.write_text(packed_entries)
  data={'package':v.PKG,'version_name':v.VERSION,'version_code':v.CODE,'min_sdk':26,'target_sdk':35,'apk':v.APK_NAME,'bytes':apk.stat().st_size,'sha256':v.sha(apk.read_bytes()),'signing_certificate_sha256':CERT,'prior_masterpiece_certificate_sha256':PRIOR,'signing_mode':'ephemeral','source':{'git_commit':MERGE,'pull_request_head':HEAD,'git_tree':TREE,'clean_tree':True},'native_device_verified':False,'asset_checksums_sha256':v.sha((bundle/'asset-checksums.json').read_bytes()),'package_entries_sha256':v.sha(entries_path.read_bytes())}
  data.update(opts.get('metadata',{}))
  if opts.get('missing_prior'):data.pop('prior_masterpiece_certificate_sha256')
  packed_release=json.dumps(data)
  if opts.get('duplicate_release'):packed_release=packed_release[:-1]+', "version_code": '+str(v.CODE)+'}'
  (bundle/'release.json').write_text(packed_release);(bundle/'SHA256SUMS.txt').write_text(opts.get('sum',data['sha256']+'  '+v.APK_NAME+'\n'))
  (bundle/'signature.txt').write_text(opts.get('signature',sig));(bundle/'badging.txt').write_text(opts.get('badging',badge));(bundle/'verification.txt').write_text('synthetic evidence, not real SDK')
  if opts.get('extra_file'):(bundle/opts['extra_file']).write_text('synthetic')
  if opts.get('after_hash'):apk.write_bytes(apk.read_bytes()+b'extra byte')
  if opts.get('idsig'):(bundle/(v.APK_NAME+'.idsig')).write_bytes(b'synthetic optional idsig')
  subprocess.run([sys.executable,str(base/'write-release9-bundle-index.py'),str(bundle)],check=True)
  if opts.get('index_mutation'):
   records=json.loads((bundle/'bundle-index.json').read_text());opts['index_mutation'](records)
   (bundle/'bundle-index.json').write_text(json.dumps(records))
  if opts.get('duplicate_index'):
   p=bundle/'bundle-index.json';index=json.loads(p.read_text());n='verification.txt';raw=json.dumps(index)
   p.write_text(raw[:-1]+', '+json.dumps(n)+': '+json.dumps(index[n])+'}')
  if opts.get('after_index'):opts['after_index'](bundle)
  orientation='\n'.join(f'A: android:{k}(0x0101000a){value}' for k,value in [('screenOrientation','=(type 0x10)0xa'),('allowBackup','=(type 0x12)0x0'),('debuggable','=(type 0x12)0x0'),('usesCleartextTraffic','=(type 0x12)0x0')])
  responses={'badging':badge,'verify':sig,'permissions':'package: '+v.PKG,'xmltree':orientation};responses.update(stub or {})
  def cmd(argv,**kw):return next(value for name,value in responses.items() if name in argv)
  got=None
  try:
   with patch('subprocess.check_output',side_effect=cmd),redirect_stdout(StringIO()):
    positional=(bundle,expected_head,expected_cert,True,sdk,expected_apk_sha256,expected_index_sha256)
    if 'expected_prior_masterpiece' in inspect.signature(v.verify_bundle).parameters:v.verify_bundle(*positional,expected_prior_masterpiece=expected_prior)
    else:v.verify_bundle(*positional)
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
run('extra compiled resource','Unexpected package payload',lambda a,e,o:e.append('res/drawable/unlisted.bin'))
run('extra META-INF text','Unexpected package payload',lambda a,e,o:e.append('META-INF/notes.txt'))
run('missing launcher resource','Missing compiled Android components',lambda a,e,o:o.update(compiled_mutation=lambda c:c.pop('res/drawable/icon.png')))
run('invalid DEX header','Invalid DEX header',lambda a,e,o:o.update(compiled_mutation=lambda c:c.update({'classes.dex':b'invalid'})))
run('invalid launcher PNG','Launcher resource is not a PNG',lambda a,e,o:o.update(compiled_mutation=lambda c:c.update({'res/drawable/icon.png':b'invalid'})))
run('invalid binary manifest','Compiled APK manifest is not binary XML',lambda a,e,o:o.update(compiled_mutation=lambda c:c.update({'AndroidManifest.xml':b'invalid'})))
run('extra compiled evidence','Package entry-record set mismatch',lambda a,e,o:o.update(entry_mutation=lambda entries:entries.update({'fake':{'bytes':0,'sha256':'a'*64}})))
run('tampered compiled evidence hash','Package entry hash mismatch',lambda a,e,o:o.update(entry_mutation=lambda entries:entries['classes.dex'].update(sha256='a'*64)))
run('compiled evidence sidecar digest mismatch','Compiled package evidence digest mismatch',lambda a,e,o:o.update(metadata={'package_entries_sha256':'a'*64}))
run('missing v3 scheme','APK v3 signature required',lambda a,e,o:o.update(signature=sig.replace('v3): true','v3): false')))
run('known old 3.0 cert rejected','Invalid release signing identity',lambda a,e,o:o.update(metadata={'signing_certificate_sha256':'d69fa5ada9830c16e7c9d934002301acd74a43fe8d3f3bd58403142c72c99fec'}))
run('missing adaptive icon reference','Compiled adaptive launcher icon missing',lambda a,e,o:o.update(badging=badge.replace('res/mipmap-anydpi-v26/ic_launcher.xml','other')))
run('valid optional idsig',mutate=lambda a,e,o:o.update(idsig=True))
run('known old 4.0 cert rejected','Invalid release signing identity',lambda a,e,o:o.update(metadata={'signing_certificate_sha256':'c3229129cebd0a58cdcaf2c4dfd9b166364657e9841b482228898d3d8bd7cffa'}))
run('missing bamboo art','Offline asset set differs',lambda a,e,o:a.pop('art_bamboo_hall.webp'))
run('tampered SDK verification sidecar','Release sidecar digest or byte count mismatch: verification.txt',lambda a,e,o:o.update(after_index=lambda b:(b/'verification.txt').write_text('altered evidence')))
run('tampered raw signer report','Release sidecar digest or byte count mismatch: signature.txt',lambda a,e,o:o.update(after_index=lambda b:(b/'signature.txt').write_text(sig+'altered')))
run('tampered optional idsig','Release sidecar digest or byte count mismatch',lambda a,e,o:o.update(idsig=True,after_index=lambda b:(b/(v.APK_NAME+'.idsig')).write_bytes(b'mutated')))
run('missing index entry','Bundle index file-set mismatch',lambda a,e,o:o.update(index_mutation=lambda r:r.pop('verification.txt')))
run('extra index entry','Bundle index file-set mismatch',lambda a,e,o:o.update(index_mutation=lambda r:r.update({'other':{'bytes':0,'sha256':'a'*64}})))
run('corrupted index byte count','Release sidecar digest or byte count mismatch',lambda a,e,o:o.update(index_mutation=lambda r:r['verification.txt'].update(bytes=0)))
run('wrong independently pinned bundle index','Bundle index does not match independently pinned SHA-256',expected_index_sha256='f'*64)
run('reused prior 6.0 signer','Invalid release signing identity',lambda a,e,o:o.update(metadata={'prior_masterpiece_certificate_sha256':CERT}),expected_prior=CERT)
run('missing previous 6.0 signer','Missing or invalid prior 6.0',lambda a,e,o:o.update(missing_prior=True),expected_prior=None)
run('malformed previous 6.0 signer','Missing or invalid prior 6.0',lambda a,e,o:o.update(metadata={'prior_masterpiece_certificate_sha256':'pending'}),expected_prior=None)
run('historical cert falsely claimed as prior 6.0','Missing or invalid prior 6.0',lambda a,e,o:o.update(metadata={'prior_masterpiece_certificate_sha256':v.ORIGINAL_CERT}),expected_prior=None)
run('independent previous 6.0 pin mismatch','Unexpected independently pinned prior 6.0',expected_prior='f'*64)
run('duplicate release JSON field','Duplicate JSON evidence key',lambda a,e,o:o.update(duplicate_release=True))
run('duplicate asset JSON field','Duplicate JSON evidence key',lambda a,e,o:o.update(duplicate_checks=True))
run('duplicate package entry JSON field','Duplicate JSON evidence key',lambda a,e,o:o.update(duplicate_entries=True))
run('duplicate bundle index JSON field','Duplicate JSON evidence key',lambda a,e,o:o.update(duplicate_index=True))
run('wrong owner-managed release certificate','Owner-managed APK does not match the pinned release certificate',lambda a,e,o:o.update(metadata={'signing_mode':'owner-managed'}))
print(f'PASS: 7 distinct app manifests and {checks} masterpiece-verifier regression cases (synthetic APK/SDK only)')
