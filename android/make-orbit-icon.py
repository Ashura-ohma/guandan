#!/usr/bin/env python3
"""Render approved original star-ring mark as legacy and adaptive icons."""
from pathlib import Path
from PIL import Image
import os,subprocess,tempfile
base=Path(__file__).resolve().parent
svg=(base.parent/'art10/orbit-mark.svg').read_text().strip()
assert 'viewBox="0 0 96 96"' in svg and all(t not in svg for t in ('<script','<image','href=','<foreignObject'))
content=svg[svg.index('>')+1:svg.rindex('</svg>')]
def render(background,body):
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 216 216">'+background+body+'</svg>'
with tempfile.TemporaryDirectory() as d:
 tmp=Path(d);env={**os.environ,'XDG_CONFIG_HOME':str(tmp/'config'),'XDG_CACHE_HOME':str(tmp/'cache')}
 designs=[('adaptive','', '<g transform="translate(44 44) scale(1.333333)">'+content+'</g>',432,base/'res/drawable-nodpi/icon_foreground.png'),('legacy','<rect width="216" height="216" rx="37" fill="#152c43"/><rect x="6" y="6" width="204" height="204" rx="31" fill="none" stroke="#f5e4c8" stroke-opacity=".45" stroke-width="1.5"/>','<g transform="translate(14 14) scale(1.958333)">'+content+'</g>',512,base/'res/drawable/icon.png')]
 for name,bg,body,dim,dest in designs:
  source=tmp/(name+'.svg');png=tmp/(name+'.png');source.write_text(render(bg,body))
  subprocess.run(['inkscape',str(source),'--export-type=png',f'--export-filename={png}',f'--export-width={dim}',f'--export-height={dim}'],check=True,env=env,stdout=subprocess.DEVNULL)
  im=Image.open(png).convert('RGBA');assert im.size==(dim,dim);im.save(dest,format='PNG',optimize=True)
print('Original orbit icon rendered')
