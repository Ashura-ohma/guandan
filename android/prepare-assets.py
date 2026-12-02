#!/usr/bin/env python3
"""Copy the original game into the offline Android package."""
from pathlib import Path
import hashlib
import json
import shutil

root = Path(__file__).resolve().parents[1]
out = root / 'android/build/assets/www'
files = ('index.html', 'style.css', 'game.js', 'engine.js', 'audio.js', 'hand-layout.js', 'art_lantern_hall.webp', 'art_avatars.webp', 'art_felt.webp', 'art_bamboo_hall.webp','voyage.js','voyage-ui.js','voyage.css','art7_hero.webp','art7/cast-left.webp','art7/cast-partner.webp','art7/cast-right.webp','art7/table.css','palette8.css','table8.css','art8_sunlit.webp','palette10.css','art10/orbit-hero.webp','art10/orbit-cast.webp','feel10.css', 'third_party/guandan-poker-platform.LICENSE')
for filename in files:
    if not (root / filename).is_file():
        raise SystemExit(f'Missing game asset: {filename}')
if out.exists():
    shutil.rmtree(out)
out.mkdir(parents=True)
for filename in files:
    source = root / filename
    (out / filename).parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, out / filename)
html = (out / 'index.html').read_bytes()
csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'"
html = html.replace(b'<head>', f'<head><meta http-equiv="Content-Security-Policy" content="{csp}">'.encode('utf-8'), 1)
html = html.replace('保存在当前浏览器'.encode('utf-8'), '保存在此设备'.encode('utf-8'))
(out / 'index.html').write_bytes(html)
# Preserve the same responsive app in portrait and landscape; only suppress overscroll.
with (out / 'style.css').open('ab') as css:
    css.write(b'\n/* Offline Android WebView shell. */\nhtml,body{overscroll-behavior:none;-webkit-tap-highlight-color:transparent}\n')
manifest = {'source': {name: hashlib.sha256((root / name).read_bytes()).hexdigest() for name in files},
            'bundled': {name: hashlib.sha256((out / name).read_bytes()).hexdigest() for name in files}}
(root / 'android/build/asset-checksums.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(out)
