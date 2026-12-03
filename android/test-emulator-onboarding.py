#!/usr/bin/env python3
"""Strict recognition of Android's one-time fullscreen educational overlay."""
from pathlib import Path
from copy import deepcopy
from xml.etree import ElementTree as ET
import ast
base=Path(__file__).resolve().parent
source=ast.parse((base/'emulator-smoke.py').read_text())
node=next(n for n in source.body if isinstance(n,ast.FunctionDef) and n.name=='immersive_onboarding_button')
env={};exec(compile(ast.Module(body=[node],type_ignores=[]),'<strict fullscreen matcher>','exec'),env)
match=env[node.name]
# Minimal exact properties from actual Android 35 UI tree in CI artifact 15498875323.
xml='''<hierarchy>
<node package="android" resource-id="android:id/immersive_cling_title" text="Viewing full screen" class="android.widget.TextView" enabled="true"/>
<node package="android" resource-id="android:id/immersive_cling_description" text="To exit, swipe down from the top of your screen" class="android.widget.TextView" enabled="true"/>
<node package="android" resource-id="android:id/ok" text="Got it" class="android.widget.Button" enabled="true" clickable="true" bounds="[835,564][1017,690]"/>
</hierarchy>'''
base_tree=ET.fromstring(xml)
assert match(base_tree).get('bounds')=='[835,564][1017,690]'
for name,modify in [
 ('untrusted package',lambda s:s[2].set('package','example.other')),
 ('different generic prompt',lambda s:s[0].set('resource-id','android:id/title')),
 ('permission-like description',lambda s:s[1].set('text','Allow access to your files?')),
 ('generic OK',lambda s:s[2].set('text','Allow')),
 ('wrong control',lambda s:s[2].set('resource-id','android:id/button1')),
 ('disabled',lambda s:s[2].set('enabled','false')),
 ('not clickable',lambda s:s[2].set('clickable','false')),
 ('duplicate ambiguity',lambda s:s.append(deepcopy(s[2]))),
 ('unpaired button',lambda s:s.remove(s[0]))]:
 tree=deepcopy(base_tree);modify(tree);assert match(tree) is None,name
print('PASS: exact Android 35 immersive tutorial matched; nine unrelated/ambiguous prompts rejected')
