#!/usr/bin/env python3
"""Independent preview manifest and synthetic archive verifier regression tests.
Do not interpret these SDK output stubs as real signed-APK/device verification.
"""
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import hashlib
import json
import runpy
import shutil

base=Path(__file__).resolve().parent
ns='{http://schemas.android.com/apk/res/android}'
original=ET.parse(base/'AndroidManifest.xml').getroot()
preview=ET.parse(base/'AndroidManifest.club-preview.xml').getroot()
assert preview.attrib['package']=='io.neonguandan.clubpreview'
assert preview.attrib[ns+'versionCode']=='11'
assert preview.attrib[ns+'versionName']=='2.0.0-club-preview'
assert original.attrib['package']=='io.neonguandan.game'
for key in ('package',ns+'versionCode',ns+'versionName'):
    original.attrib[key]=preview.attrib[key]
original.find('application').attrib[ns+'label']='星曜掼蛋 俱乐部体验'
original.find('application/activity').attrib[ns+'name']='io.neonguandan.game.MainActivity'
assert ET.tostring(original)==ET.tostring(preview),'Independent preview diverges from original app beyond approved identity substitutions'
assert not preview.findall('uses-permission'),'Unexpected Android permissions'
cert='f'*64
production=(base/'signer-certificate.sha256').read_text().strip()
assert cert!=production
names=('index.html','style.css','game.js','engine.js','audio.js','hand-layout.js','art_lantern_hall.webp','art_avatars.webp','art_felt.webp','art_bamboo_hall.webp','voyage.js','voyage-ui.js','voyage.css','art7_hero.webp','art7/cast-left.webp','art7/cast-partner.webp','art7/cast-right.webp','art7/table.css','palette8.css','table8.css','art8_sunlit.webp','palette10.css','art10/orbit-hero.webp','art10/orbit-cast.webp','feel10.css','third_party/guandan-poker-platform.LICENSE')
csp="default-src 'self'; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'"
html=f'<head><meta http-equiv="Content-Security-Policy" content="{csp}"></head>'
content={name:'// synthetic test asset\n' for name in names}
content['index.html']=html;content['game.js']="import './audio.js'; import './hand-layout.js';"
identity="package: name='io.neonguandan.clubpreview' versionCode='11' versionName='2.0.0-club-preview'\nsdkVersion:'26'\ntargetSdkVersion:'35'\napplication-label:'星曜掼蛋 俱乐部体验'\nlaunchable-activity: name='io.neonguandan.game.MainActivity'"
xmltree='A: android:screenOrientation(0x0101001e)=(type 0x10)0xa\n'+'\n'.join(f'A: android:{attribute}(0x0101000a)=(type 0x12)0x0' for attribute in ('allowBackup','debuggable','usesCleartextTraffic'))
count=0

def verify(label,error=None,argv=None,sdk=None,extra=None):
    global count
    with TemporaryDirectory(prefix='guandan-preview-test-') as tmp:
        root=Path(tmp);android=root/'android';(android/'build').mkdir(parents=True)
        for n in ('verify-package.py','signer-certificate.sha256'): shutil.copy2(base/n,android/n)
        for n,v in content.items():
            (root/n).parent.mkdir(parents=True,exist_ok=True);(root/n).write_text(v)
        hashes={n:hashlib.sha256(v.encode()).hexdigest() for n,v in content.items()}
        (android/'build/asset-checksums.json').write_text(json.dumps({'source':hashes,'bundled':hashes}))
        apk=android/'build/preview.apk'
        with ZipFile(apk,'w') as z:
            for n,v in content.items():z.writestr('assets/www/'+n,v)
            z.writestr('classes.dex','synthetic dex')
            if extra:z.writestr(extra,'synthetic extra')
        responses={'permissions':'package: io.neonguandan.clubpreview','badging':identity,'xmltree':xmltree,'verify':f'Signer #1 certificate SHA-256 digest: {cert}\n'}
        responses.update(sdk or {})
        def command(args,**kwargs):
            for k,v in responses.items():
                if k in args:return v
            raise AssertionError('Unexpected SDK command')
        got=None
        try:
            with patch('sys.argv',[str(android/'verify-package.py'),str(apk),*(argv if argv is not None else ['--club-preview','--expected-certificate',cert])]),patch('subprocess.check_output',side_effect=command),redirect_stdout(StringIO()):
                runpy.run_path(str(android/'verify-package.py'),run_name='__main__')
        except AssertionError as e:got=str(e)
        if error is None:assert got is None,f'{label}: unexpected failure: {got}'
        else:assert got is not None and error in got,f'{label}: expected {error!r}, got {got!r}'
        count+=1

verify('valid independent preview')
verify('old production package','Manifest mismatch',sdk={'badging':identity.replace('io.neonguandan.clubpreview','io.neonguandan.game')})
verify('stale version','Manifest mismatch',sdk={'badging':identity.replace("versionCode='11'","versionCode='1'")})
verify('wrong launch activity','Preview launch activity mismatch',sdk={'badging':identity.replace('io.neonguandan.game.MainActivity','io.neonguandan.clubpreview.MainActivity')})
verify('permission','uses-permission',sdk={'permissions':'uses-permission: INTERNET'})
verify('enabled backup','Preview must disable allowBackup',sdk={'xmltree':xmltree.replace('android:allowBackup(0x0101000a)=(type 0x12)0x0','android:allowBackup(0x0101000a)=(type 0x12)0xffffffff')})
verify('cleartext enabled','Preview must disable usesCleartextTraffic',sdk={'xmltree':xmltree.replace('android:usesCleartextTraffic(0x0101000a)=(type 0x12)0x0','android:usesCleartextTraffic(0x0101000a)=(type 0x12)0xffffffff')})
verify('unexpected certificate','expected independent club-preview signing certificate',sdk={'verify':'Signer #1 certificate SHA-256 digest: '+'a'*64+'\n'})
verify('extra signer','expected independent club-preview signing certificate',sdk={'verify':f'Signer #1 certificate SHA-256 digest: {cert}\nSigner #2 certificate SHA-256 digest: {"a"*64}\n'})
verify('production signer rejected','must not use the existing production signer',argv=['--club-preview','--expected-certificate',production])
verify('missing pin','Specify the exact expected club-preview certificate',argv=['--club-preview'])
verify('cannot override production signer','Cannot override the pinned production certificate',argv=['--expected-certificate',cert])
verify('accidental key in APK','Private or source material',extra='keys/candidate.p12')
verify('additional network asset','Unexpected APK assets',extra='assets/www/unlisted.js')
print(f'PASS: independent preview manifest equivalence + {count} preview-verifier regression cases (synthetic ZIPs; SDK output stubbed, not device tests)')
