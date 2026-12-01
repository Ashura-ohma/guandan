#!/usr/bin/env python3
"""Generate the original 双牌星印 icon from its checked-in vector master.
Requires Inkscape and Pillow only for design regeneration; not for normal APK builds.
Adaptive layer preserves a safe central circle and includes no downloaded resources.
"""
from pathlib import Path
from PIL import Image
import os, re, subprocess, tempfile
base=Path(__file__).resolve().parent
source=base.parent/'design/brand/club-crest.svg'
svg=source.read_text()
assert re.search(r'viewBox="0 0 160 160"', svg)
assert '<script' not in svg and '<image' not in svg and 'href=' not in svg
content=svg[svg.index('>')+1:svg.rindex('</svg>')]
def shell(view, body):return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {view} {view}">{body}</svg>'
# 216 source units => 432 output px, a 126-unit emblem is smaller than 132 safe units.
foreground=shell(216,f'<g transform="translate(45 45) scale(.7875)">{content}</g>')
# Legacy icon uses the same seal against an engraved jade panel, not an unrelated logo.
legacy=shell(216,'''<defs><radialGradient id="legacy-bg" cx=".35" cy=".24" r=".86"><stop stop-color="#305a46"/><stop offset=".62" stop-color="#13372c"/><stop offset="1" stop-color="#092820"/></radialGradient></defs><rect width="216" height="216" rx="37" fill="url(#legacy-bg)"/><rect x="7" y="7" width="202" height="202" rx="30" fill="none" stroke="#cda76a" stroke-opacity=".55" stroke-width="1.4"/><path d="M10 48q28 0 39-38m157 38q-28 0-39-38M10 168q28 0 39 38m157-38q-28 0-39 38" fill="none" stroke="#9b8953" stroke-opacity=".35" stroke-width="2"/><g transform="translate(28 28)">'''+content+'</g>')
with tempfile.TemporaryDirectory(prefix='guandan-brand-') as directory:
 work=Path(directory);env={**os.environ,'XDG_CONFIG_HOME':str(work/'config'),'XDG_CACHE_HOME':str(work/'cache')}
 for name,src,size,destination in [('adaptive',foreground,432,base/'res/drawable-nodpi/icon_foreground.png'),('legacy',legacy,512,base/'res/drawable/icon.png')]:
  art=work/f'{name}.svg';png=work/f'{name}.png';art.write_text(src)
  subprocess.run(['inkscape',str(art),'--export-type=png',f'--export-filename={png}',f'--export-width={size}',f'--export-height={size}'],check=True,env=env,stdout=subprocess.DEVNULL)
  image=Image.open(png).convert('RGBA');assert image.size==(size,size)
  image.save(destination,format='PNG',optimize=True)
print('Original brand seal rendered to Android adaptive and legacy icons')
