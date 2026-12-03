#!/usr/bin/env python3
"""Use the exact observed resume accessibility semantics and app ANR events."""
from pathlib import Path
from xml.etree import ElementTree as ET
import ast,re,sys
base=Path(__file__).resolve().parent
source=(base/'emulator-smoke.py').read_text()
tree=ast.parse(source)
PKG='io.neonguandan.collectorspreview'
def require(ok,msg):
 if not ok:raise AssertionError(msg)
def label(n):return ((n.get('text') or '')+' '+(n.get('content-desc') or '')).strip()
ns={'require':require,'label':label,'PKG':PKG,'re':re}
for name in ('resume_hand_count','own_hand_labels','app_anr_events'):
 node=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name==name)
 exec(compile(ast.Module(body=[node],type_ignores=[]),'<native parser>','exec'),ns)
parse=ns['resume_hand_count']
assert parse('你的牌桌仍在 继续当前对局 经典升级 · 打 2 你的手牌：已出 6 · 还剩 21 6')==21
assert parse('继续未完牌局 还剩 21 张')==21
assert parse('继续当前对局 已出 6 张 · 还剩 21 张')==21
for value in ('已出 6 · 还剩 20 6','已出 6 · 还剩 27 6','没有记录','还剩 28 张'):
 try:parse(value)
 except AssertionError:pass
 else:raise AssertionError('Invalid resume label accepted: '+value)
fixture=ET.fromstring(f'<hierarchy><node package="{PKG}" text="你的手牌，点击选中或取消"><node package="{PKG}" class="android.widget.ToggleButton" text="黑桃A，第一副"/><node package="{PKG}" class="android.widget.ToggleButton" text="黑桃A，第二副"/></node></hierarchy>')
assert ns['own_hand_labels'](fixture)==['黑桃A，第一副','黑桃A，第二副']
fixture[0][1].set('text','黑桃A，第一副')
try:ns['own_hand_labels'](fixture)
except AssertionError:pass
else:raise AssertionError('Duplicate physical own-hand cards accepted')
log="12-01 14:33:20.475  536  2564 I am_anr  : [0,2410,io.neonguandan.collectorspreview,820526660,Input dispatching timed out]\n12-01 14:33:20.475  536  2564 I am_anr  : [0,2411,com.android.launcher3,1,Launcher]"
assert len(ns['app_anr_events'](log))==1
assert ns['app_anr_events'](log.replace(PKG,PKG+'.other'))==[]
if len(sys.argv)>1:
 evidence=Path(sys.argv[1])
 actual=ET.parse(evidence/'window-step-04.xml').getroot()
 assert len(ns['own_hand_labels'](actual))==21
 actual_resume=next(label(n) for n in ET.parse(evidence/'window-last.xml').iter('node') if '已出 6 · 还剩 21' in label(n))
 assert parse(actual_resume)==21
 assert len(ns['app_anr_events']((evidence/'system-anr.log').read_text()))==1
 print('PASS: actual CI XML and ANR event artifact replayed')
print('PASS: strict resume tuple/legacy labels, duplicate-card refusal and app-specific ANR parsing')
