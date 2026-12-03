#!/usr/bin/env python3
"""Actual prepared bytes and synthetic compiled APK: independently tie source to package."""
from pathlib import Path
from importlib.util import spec_from_file_location,module_from_spec
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import shutil,subprocess,sys
base=Path(__file__).resolve().parent
name=sys.argv[1] if len(sys.argv)>1 else str(base/'verify-heritage-preview.py')
# Snapshot source verifier references a public cert beside it; load code into
# a local module whose __file__ is the actual Android folder.
v=type(sys)('verifier');v.__file__=str(base/'verify-heritage-preview.py')
exec(compile(Path(name).read_text(),name,'exec'),v.__dict__)
with TemporaryDirectory(prefix='guandan-source-bundle-') as tmp:
 root=Path(tmp);(root/'android').mkdir()
 for f in v.ASSETS:
  (root/f).parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(base.parent/f,root/f)
 shutil.copyfile(base/'prepare-assets.py',root/'android/prepare-assets.py')
 subprocess.run([sys.executable,str(root/'android/prepare-assets.py')],check=True,capture_output=True)
 src={f:(root/f).read_bytes() for f in v.ASSETS}
 prepared={f:(root/'android/build/assets/www'/f).read_bytes() for f in v.ASSETS};v.HERE=root/'android'
 def test(label,change=None,error=None,source=True):
  bundle=prepared.copy()
  if change:change(bundle)
  checks={'source':{k:v.sha(c) for k,c in src.items()},'bundled':{k:v.sha(c) for k,c in bundle.items()}}
  apk=root/v.APK_NAME
  data={'assets/www/'+k:c for k,c in bundle.items()}
  data.update({'classes.dex':b'dex\n038\x00synthetic','AndroidManifest.xml':b'\x03\x00\x08\x00synthetic','resources.arsc':b'synthetic',**{n:(b'\x89PNG\r\n\x1a\nsynthetic' if n.endswith('.png') else b'\x03\x00\x08\x00synthetic') for n in v.RESOURCES}})
  with ZipFile(apk,'w') as z:
   for k,c in data.items():z.writestr(k,c)
  records={n:{'bytes':len(c),'sha256':v.sha(c)} for n,c in data.items()}
  try:v.verify_apk(apk,checks,'b'*64,source=source,entry_record=records)
  except ValueError as e:
   assert error and error in str(e),(label,str(e))
  else:assert error is None,(label,'Divergent bundle was accepted despite clean source proof')
  print('PASS:',label)
 test('prepared actual source and explicit transformations')
 for f in ('game.js','art_felt.webp','style.css','index.html'):
  test('divergent '+f,lambda b,f=f:b.update({f:b[f]+b'\n'}),'Source/bundle' if f not in ('style.css','index.html') else 'Prepared transformation mismatch')
 test('detached divergent unchanged asset',lambda b:b.update({'engine.js':b['engine.js']+b'\n'}),'Source/bundle',False)
 print('NOTE: synthetic APK ZIP only; actual Android signature verification remains separate SDK check.')
