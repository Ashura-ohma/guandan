#!/usr/bin/env python3
"""Embed the original brand vectors in the already-allowlisted stylesheet."""
from pathlib import Path
from urllib.parse import quote
import json
base=Path(__file__).resolve().parent
root=base.parents[1]
icons=json.loads((base/'icons.json').read_text());icons['crest']=(base/'club-crest.svg').read_text()
s=(base/'brand.css.in').read_text()
for key,svg in icons.items():
 assert '<script' not in svg and '<image' not in svg and 'href=' not in svg
 s=s.replace(f'@{key.upper()}@',f'url("data:image/svg+xml,{quote(" ".join(svg.split()),safe="")}")')
p=root/'style.css';old=p.read_text();start=old.find('/* R22 — Unified');end=old.find('/* End R22 */',max(start,0))
if start>=0:
 assert end>=start
 suffix=old[end+len('/* End R22 */'):];p.write_text(old[:start].rstrip()+'\n\n'+s.rstrip()+'\n'+suffix.lstrip('\n'))
else:p.write_text(old.rstrip()+'\n\n'+s)
