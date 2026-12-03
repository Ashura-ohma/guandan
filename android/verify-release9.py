#!/usr/bin/env python3
"""Validate the stable release APK and its release evidence as a unit. Defaults to local source verification; --download-only checks detached artifact integrity but is not independent SDK verification unless --sdk is provided."""
import argparse,hashlib,json,os,re,subprocess
from pathlib import Path
from zipfile import ZipFile
from html.parser import HTMLParser

HERE=Path(__file__).resolve().parent
PKG='io.neonguandan.release'
VERSION='9.0.0'
CODE=134
LABEL='星曜掼蛋'
APK_NAME='neon-guandan-release-9.0.0.apk'
# Explicitly mirror the reviewed offline allowlist. Runtime art stays offline.
ASSETS={'index.html','style.css','game.js','engine.js','audio.js','hand-layout.js','art_lantern_hall.webp','art_avatars.webp','art_felt.webp','art_bamboo_hall.webp','voyage.js','voyage-ui.js','voyage.css','art7_hero.webp','art7/cast-left.webp','art7/cast-partner.webp','art7/cast-right.webp','art7/table.css','palette8.css','table8.css','art8_sunlit.webp','palette10.css','art10/orbit-hero.webp','art10/orbit-cast.webp','feel10.css','third_party/guandan-poker-platform.LICENSE'}
HASH=re.compile(r'[0-9a-f]{64}')
COMMIT=re.compile(r'[0-9a-f]{40}')
ORIGINAL_CERT=(HERE/'signer-certificate.sha256').read_text().strip()
# Only public fingerprints of previously delivered previews; never reuse their identity.
OLD_CERTS={ORIGINAL_CERT,'0d9eefd339abd01708eb07e59335af2f2b43c0da1ac37f5729f4c6f481dc50bb','549b647be8bb39b0611de6b1543abb88edd9fce3ffaa27d8ceab0d185a2aecca','d69fa5ada9830c16e7c9d934002301acd74a43fe8d3f3bd58403142c72c99fec','c3229129cebd0a58cdcaf2c4dfd9b166364657e9841b482228898d3d8bd7cffa','3fe36721a54bfd62de32d201e6adf62aa237c2554983865fddafd56e19d7fce5'}
# Actual AAPT compiled resource paths from the 3.0 artifact; 4.0 replaces bytes only.
RESOURCES={'res/drawable-nodpi-v4/icon_foreground.png','res/drawable/icon.png','res/mipmap-anydpi-v26/ic_launcher.xml'}
COMPILED={'AndroidManifest.xml','classes.dex','resources.arsc'} | RESOURCES
APK_BUDGET=8*1024*1024
UNPACKED_BUDGET=16*1024*1024
BUNDLE_FILES={APK_NAME,'signature.txt','badging.txt','verification.txt','asset-checksums.json','release.json','SHA256SUMS.txt','package-entries.json','bundle-index.json'}
OPTIONAL_FILES={APK_NAME+'.idsig'}
CSP={'default-src':"'self'",'script-src':"'self'",'style-src':"'self' 'unsafe-inline'",'img-src':"'self' data:",'connect-src':"'none'",'media-src':"'none'",'object-src':"'none'",'frame-src':"'none'",'worker-src':"'none'",'base-uri':"'none'",'form-action':"'none'"}
class CSPParser(HTMLParser):
    def __init__(self):super().__init__();self.csp=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta' and a.get('http-equiv','').lower()=='content-security-policy':self.csp.append(a.get('content',''))
def sha(data):return hashlib.sha256(data).hexdigest()
def exact_hash(h):return isinstance(h,str) and HASH.fullmatch(h) is not None
def require(condition,message):
    if not condition:raise ValueError(message)
def strict_json(path):
    # Ambiguous duplicate metadata keys must not be interpreted differently
    # by another release verifier or audit consumer.
    def object_pairs(pairs):
        data={}
        for key,value in pairs:
            require(key not in data,'Duplicate JSON evidence key: '+key)
            data[key]=value
        return data
    return json.loads(path.read_text(),object_pairs_hook=object_pairs)

def verify_prior_masterpiece(prior,expected=None):
    require(exact_hash(prior) and prior not in OLD_CERTS,'Missing or invalid prior 6.0 public signing certificate')
    if expected is not None:
        require(exact_hash(expected) and prior==expected,'Unexpected independently pinned prior 6.0 certificate')

def expected_prepared_bytes(name,raw):
    # Independently reviewed package-only deltas. Copying source and recording
    # unrelated hashes is not sufficient proof of the released game bytes.
    if name=='index.html':
        policy='; '.join(k+' '+v for k,v in CSP.items())
        return raw.replace(b'<head>',f'<head><meta http-equiv="Content-Security-Policy" content="{policy}">'.encode('utf-8'),1).replace('保存在当前浏览器'.encode('utf-8'),'保存在此设备'.encode('utf-8'))
    if name=='style.css':
        return raw+b'\n/* Offline Android WebView shell. */\nhtml,body{overscroll-behavior:none;-webkit-tap-highlight-color:transparent}\n'
    return raw

def verify_apk(apk,checks,expected_cert,source=True,entry_record=None,prior_masterpiece=None):
    require(exact_hash(expected_cert) and expected_cert not in OLD_CERTS and expected_cert!=prior_masterpiece,'Invalid independent signing certificate pin')
    require(set(checks)=={'source','bundled'},'Unexpected checksum manifest keys')
    require(set(checks['source'])==ASSETS and set(checks['bundled'])==ASSETS,'Offline asset set differs from reviewed allowlist')
    require(0<apk.stat().st_size<=APK_BUDGET,'APK exceeds 8 MiB release budget')
    with ZipFile(apk) as z:
        require(sum(info.file_size for info in z.infolist())<=UNPACKED_BUDGET,'APK expanded payload exceeds 16 MiB release budget')
        all_names=z.namelist()
        require(len(all_names)==len(set(all_names)),'Duplicate APK archive entries')
        require(z.testzip() is None,'APK ZIP integrity failure')
        expected_assets={'assets/www/'+x for x in ASSETS}
        require({n for n in all_names if n.startswith('assets/')}==expected_assets,'Unexpected bundled APK assets')
        for n in all_names:
            require(not n.lower().endswith(('.jks','.keystore','.p12','.pem','.key','.java')) and 'password' not in n.lower(),'Private signing or source material in APK')
            require(n in COMPILED or n in expected_assets or re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[A-Z0-9_-]{1,16}\.(?:SF|RSA|DSA|EC))',n),'Unexpected package payload: '+n)
        require(COMPILED<=set(all_names),'Missing compiled Android components or launcher resources')
        require(set(entry_record or {})==set(all_names),'Package entry-record set mismatch')
        for info in z.infolist():
            rec=entry_record[info.filename];require(set(rec)=={'bytes','sha256'} and type(rec['bytes']) is int and rec['bytes']==info.file_size and exact_hash(rec['sha256']),'Invalid package-entry evidence: '+info.filename)
            require(sha(z.read(info.filename))==rec['sha256'],'Package entry hash mismatch: '+info.filename)
        for name in RESOURCES:
            if name.endswith('.png'):require(z.read(name).startswith(b'\x89PNG\r\n\x1a\n'),'Launcher resource is not a PNG: '+name)
        require(z.read('classes.dex').startswith(b'dex\n'),'Invalid DEX header')
        require(z.read('AndroidManifest.xml').startswith(b'\x03\x00\x08\x00'),'Compiled APK manifest is not binary XML')
        for n in ASSETS:
            for kind in ('source','bundled'):require(exact_hash(checks[kind][n]),'Malformed hash: '+n)
            bundled=z.read('assets/www/'+n)
            require(sha(bundled)==checks['bundled'][n],'Bundled asset mismatch: '+n)
            if n not in ('index.html','style.css'):
                require(checks['source'][n]==checks['bundled'][n],'Source/bundle digest mismatch: '+n)
            if source:
                raw=(HERE.parent/n).read_bytes()
                require(sha(raw)==checks['source'][n],'Source asset mismatch: '+n)
                require(bundled==expected_prepared_bytes(n,raw),'Prepared transformation mismatch: '+n)
            if n.endswith('.webp'):require(bundled[:4]==b'RIFF' and bundled[8:12]==b'WEBP','Unexpected raster asset encoding: '+n)
        parser=CSPParser();parser.feed(z.read('assets/www/index.html').decode())
        require(len(parser.csp)==1,'Expected exactly one offline CSP')
        actual={};
        for directive in parser.csp[0].split(';'):
            if not directive.strip():continue
            k,*v=directive.strip().split();require(k not in actual,'Duplicate CSP directive: '+k);actual[k]=' '.join(v)
        require(actual==CSP,'Offline CSP policy differs from explicit policy')
        for module in ('./audio.js','./hand-layout.js','./engine.js'):
            require(module in z.read('assets/www/game.js').decode(),'Expected local import missing: '+module)
def verify_sdk_evidence(badging,signature,certificate):
    package=next((x for x in badging.splitlines() if x.startswith('package:')), '')
    for marker in (f"name='{PKG}'",f"versionCode='{CODE}'",f"versionName='{VERSION}'"):
        require(marker in package,'Package identity mismatch: '+marker)
    for marker in ("sdkVersion:'26'","targetSdkVersion:'35'",f"application-label:'{LABEL}'","launchable-activity: name='io.neonguandan.game.MainActivity'"):
        require(marker in badging,'Compiled manifest mismatch: '+marker)
    require('res/mipmap-anydpi-v26/ic_launcher.xml' in badging,'Compiled adaptive launcher icon missing')
    require('application-debuggable' not in badging,'Debuggable APK')
    require('Verified using v2 scheme (APK Signature Scheme v2): true' in signature,'APK v2 signature required')
    require('Verified using v3 scheme (APK Signature Scheme v3): true' in signature,'APK v3 signature required')
    require(re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})$',signature,re.M)==[certificate],'APK signer evidence mismatch')

def verify_bundle_index(bundle,names,expected_index_sha256=None):
    index_path=bundle/'bundle-index.json'
    digest=sha(index_path.read_bytes())
    if expected_index_sha256:require(exact_hash(expected_index_sha256) and digest==expected_index_sha256,'Bundle index does not match independently pinned SHA-256')
    index=strict_json(index_path)
    require(isinstance(index,dict) and set(index)==names-{'bundle-index.json'},'Bundle index file-set mismatch')
    for name,record in index.items():
        require(isinstance(record,dict) and set(record)=={'bytes','sha256'} and type(record['bytes']) is int and exact_hash(record['sha256']),'Invalid bundle index entry: '+name)
        f=bundle/name
        require(record['bytes']==f.stat().st_size and record['sha256']==sha(f.read_bytes()),'Release sidecar digest or byte count mismatch: '+name)
    return digest

def verify_bundle(bundle,expected_head=None,expected_cert=None,download=False,sdk=False,expected_apk_sha256=None,expected_index_sha256=None,expected_prior_masterpiece=None):
    names={x.name for x in bundle.iterdir()};require(BUNDLE_FILES<=names<=BUNDLE_FILES|OPTIONAL_FILES,'Unexpected release bundle entries')
    require(all(x.is_file() and not x.is_symlink() for x in bundle.iterdir()),'Artifact must contain regular files only')
    apk=bundle/APK_NAME;require(0<apk.stat().st_size<=APK_BUDGET,'APK exceeds 8 MiB release budget')
    require(all(x.stat().st_size<=1024*1024 for x in bundle.iterdir() if x.name!=APK_NAME),'Oversized release evidence')
    data=strict_json(bundle/'release.json')
    for k,v in {'package':PKG,'version_name':VERSION,'version_code':CODE,'min_sdk':26,'target_sdk':35,'apk':APK_NAME,'native_device_verified':False}.items():require(data.get(k)==v,'Release manifest mismatch: '+k)
    require(data.get('signing_mode') in ('ephemeral','owner-managed'),'Unknown signing mode')
    if data.get('signing_mode')=='owner-managed':
        require(data.get('signing_certificate_sha256')==(HERE/'release-signer-certificate.sha256').read_text().strip(),'Owner-managed APK does not match the pinned release certificate')
    require(data.get('sha256')==sha(apk.read_bytes()) and data.get('bytes')==apk.stat().st_size,'APK digest or byte count mismatch')
    if expected_apk_sha256:require(exact_hash(expected_apk_sha256) and data['sha256']==expected_apk_sha256,'APK does not match independently pinned SHA-256')
    require((bundle/'SHA256SUMS.txt').read_text().strip()==data['sha256']+'  '+APK_NAME,'SHA256SUMS mismatch')
    checks_path=bundle/'asset-checksums.json';require(data.get('asset_checksums_sha256')==sha(checks_path.read_bytes()),'Asset evidence digest mismatch')
    entries=bundle/'package-entries.json';require(data.get('package_entries_sha256')==sha(entries.read_bytes()),'Compiled package evidence digest mismatch')
    records=strict_json(entries)
    prior=data.get('prior_masterpiece_certificate_sha256')
    verify_prior_masterpiece(prior,expected_prior_masterpiece)
    cert=data.get('signing_certificate_sha256');require(exact_hash(cert) and cert not in OLD_CERTS and cert!=prior,'Invalid release signing identity')
    if expected_cert:require(cert==expected_cert,'Unexpected pinned artifact certificate')
    src=data.get('source');require(isinstance(src,dict),'Missing release provenance')
    if expected_head:
        require(COMMIT.fullmatch(expected_head) is not None and src.get('pull_request_head')==expected_head,'Unexpected artifact source head')
        require(all(isinstance(src.get(k),str) and COMMIT.fullmatch(src[k]) for k in ('git_commit','git_tree')),'Missing CI merge/tree provenance')
        require(src.get('clean_tree') is True,'CI release source tree not clean')
    index_digest=verify_bundle_index(bundle,names,expected_index_sha256)
    checks=strict_json(checks_path);verify_apk(apk,checks,cert,source=not download,entry_record=records,prior_masterpiece=prior)
    badging=(bundle/'badging.txt').read_text();signature=(bundle/'signature.txt').read_text();verify_sdk_evidence(badging,signature,cert)
    if sdk:
        aapt=os.getenv('AAPT','aapt');signer=os.getenv('APKSIGNER','apksigner')
        actual_badging=subprocess.check_output([aapt,'dump','badging',str(apk)],text=True)
        actual_signed=subprocess.check_output([signer,'verify','--verbose','--print-certs',str(apk)],text=True)
        verify_sdk_evidence(actual_badging,actual_signed,cert)
        require('uses-permission' not in subprocess.check_output([aapt,'dump','permissions',str(apk)],text=True),'APK requests Android permission')
        tree=subprocess.check_output([aapt,'dump','xmltree',str(apk),'AndroidManifest.xml'],text=True)
        for attr,value in [('screenOrientation','=(type 0x10)0xa'),('allowBackup','=(type 0x12)0x0'),('debuggable','=(type 0x12)0x0'),('usesCleartextTraffic','=(type 0x12)0x0')]:
            require(any('android:'+attr+'(' in l and value in l for l in tree.splitlines()),'Compiled manifest mismatch: '+attr)
    print('PASS: exact release 9 bundle, APK and every compiled entry SHA-256, size budget, reviewed offline CSP, provenance and signing identity')
    print('APK SHA-256:',data['sha256'])
    print('APK bytes:',data['bytes'])
    print('Bundle index SHA-256:',index_digest)
    print('Previous 6.0 public certificate SHA-256:',prior)
    if expected_prior_masterpiece is None:print('NOTE: prior 6.0 certificate not independently pinned by caller')
    print('PASS: actual Android SDK signature/permissions/manifest verification' if sdk else 'NOTE: signature evidence matched; independent SDK verification not run')

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('bundle',type=Path);p.add_argument('--expected-head');p.add_argument('--expected-certificate');p.add_argument('--expected-apk-sha256');p.add_argument('--expected-bundle-index-sha256');p.add_argument('--expected-prior-masterpiece-certificate');p.add_argument('--download-only',action='store_true');p.add_argument('--sdk',action='store_true');a=p.parse_args();verify_bundle(a.bundle,a.expected_head,a.expected_certificate,a.download_only,a.sdk,a.expected_apk_sha256,a.expected_bundle_index_sha256,a.expected_prior_masterpiece_certificate)
if __name__=='__main__':main()
