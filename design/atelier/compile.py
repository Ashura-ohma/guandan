"""Embed our original collection artwork; no runtime network or WebView allowlist changes."""
from pathlib import Path
from urllib.parse import quote
import re
root=Path(__file__).resolve().parents[2]; atelier=Path(__file__).parent
p=root/'index.html'; h=p.read_text(); scene=(atelier/'canal.svg').read_text().strip()
hero='''<section class="hero atelier-hero" aria-labelledby="atelier-title"><div class="atelier-poster">'''+scene+'''<div class="atelier-copy"><div class="eyebrow" id="venue-eyebrow">星曜画集 <i></i> 卷二</div><h1 id="atelier-title">灯巷<br><span>雅集</span></h1><p id="venue-tagline">月下相逢，默契一局。</p></div><div class="atelier-seal" aria-hidden="true">雅<br>集</div><div class="atelier-folio" id="venue-folio" aria-hidden="true">贰 · 月下</div></div><div class="hero-tags"><span>108 张双副牌</span><span>单机离线</span><span>自动存档</span><button type="button" id="venue-switch" class="venue-switch" aria-label="当前场景灯巷雅集，切换场景">换景 · 灯巷</button></div></section>'''
h,n=re.subn(r'<section class="hero(?: atelier-hero)?".*?</section>',lambda _:hero,h,count=1,flags=re.S);assert n==1;h=h.replace('<b>↗</b>', '<b class="mode-direc" aria-hidden="true"></b>').replace('<b>→</b>', '<b class="mode-direc east" aria-hidden="true"></b>');p.write_text(h)
p=root/'style.css'; s=p.read_text();start=s.find('/* Atelier 02:');end=s.find('/* End Atelier 02 */',max(0,start));suffix=''
if start>=0:
 suffix=s[end+len('/* End Atelier 02 */'):] if end>=0 else '';s=s[:start]
s=s.rstrip();styles=(atelier/'atelier.css.in').read_text();
for name in ['heron','stag','fox','lotus','deckcrest','felt','fan']:
 svg=' '.join((atelier/f'{name}.svg').read_text().split());styles=styles.replace(f'@{name.upper()}@',f'url("data:image/svg+xml,{quote(svg,safe="")}")')
p.write_text(s+'\n\n'+styles.rstrip()+'\n'+suffix.lstrip('\n'))
