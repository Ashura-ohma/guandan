#!/usr/bin/env python3
"""Regression of real native QA helper decisions with ADB/UI test doubles."""
from pathlib import Path
from xml.etree import ElementTree as ET
import ast,re,time
base=Path(__file__).resolve().parent
tree=ast.parse((base/'emulator-smoke.py').read_text())
def load(name,ns):
 node=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name==name)
 exec(compile(ast.Module(body=[node],type_ignores=[]),'<native smoke helper>','exec'),ns)
 return ns[name]
ns={'re':re}
provider=load('provider_major',ns)
for text,want in [
 ('Current WebView package (name, version): (com.android.webview, 138.0.7204.157)',138),
 ('Current WebView package (name, version): (com.google.android.webview, 61.0.3163.98)',61),
 ('Current WebView package (name, version): (null, null)',None),
 ('Other WebView package (name, version): (com.android.webview, 138.0.1)',None)]:
 assert provider(text)==want,(text,provider(text),want)
def require(ok,message):
 if not ok:raise AssertionError(message)
calls=[]
def record(*args):calls.append(args)
def shell(*args):
 record('shell',*args)
 if args==('settings','get','system','font_scale'):
  return '1.0' if calls.count(('shell','settings','get','system','font_scale'))==1 else '1.3'
 return ''
def node(label):return ET.Element('node',{'text':label})
def locate(pattern,*args):
 if '继续' in pattern:return node('继续当前对局')
 return node(pattern)
state={'restored_hand_count':26,'played_hand_labels':['牌']}
ns={'re':re,'require':require,'report':state,'shell':shell,'time':type('Clock',(),{'sleep':staticmethod(lambda *_:None)}),'launch':lambda:record('launch'),'locate':locate,'label':lambda n:n.get('text'),'resume_count':lambda:26,'tap':lambda pattern:record('tap',pattern),'screenshot':lambda name:record('screenshot',name),'capture_visible_picker':lambda:record('capture_visible_picker'),'window':lambda:ET.Element('hierarchy'),'screenshot_after_picker':lambda:record('screenshot_after_picker'),'own_hand_labels':lambda root:['牌'],'step':lambda name:record('step',name),'ET':ET}
font=load('verify_font_scale',ns);font()
assert state['font_scale']=={'before':'1.0','tested':1.3}
assert ('tap','展开选牌') in calls and ('tap','选好了') in calls and ('screenshot','large-font-before-picker') in calls and ('capture_visible_picker',) in calls and ('screenshot_after_picker',) in calls
ns['resume_count']=lambda:25
try:font()
except AssertionError as e:assert 'changed saved hand count' in str(e)
else:raise AssertionError('font-scale recovery accepted altered hand')
ns['resume_count']=lambda:26
ns['window']=lambda:ET.fromstring('<hierarchy><node package="com.android.systemui"/></hierarchy>')
shade=load('verify_system_ui_interruption',ns);shade()
assert ('shell','cmd','statusbar','expand-notifications') in calls and ('shell','cmd','statusbar','collapse') in calls
ns['window']=lambda:ET.fromstring('<hierarchy><node package="io.neonguandan.heritagepreview"/></hierarchy>')
try:shade()
except AssertionError as e:assert 'did not appear' in str(e)
else:raise AssertionError('system shade gate passed without system UI')
print('PASS: 4 real provider parser cases, 4 font-scale/shade helper positive/negative decisions (test doubles only)')

# Actual failing CI shape: app document title only, no accessible action.
doc='<hierarchy><node package="io.neonguandan.release" class="android.webkit.WebView" scrollable="true" bounds="[0,128][1080,2400]"/></hierarchy>'
ns.update(PKG='io.neonguandan.release',window=lambda:ET.fromstring(doc))
refresh=load('refresh_font_scale_accessibility',ns)
assert refresh().get('text')=='继续当前对局'
assert ('shell','input','swipe','540','1945','540','1036','450') in calls
assert state['font_scale_accessibility_refresh']==1
ns['window']=lambda:ET.fromstring(doc.replace('io.neonguandan.release','other.app'))
try:refresh()
except AssertionError as e:assert 'not uniquely scrollable' in str(e)
else:raise AssertionError('refresh accepted unrelated document')
ns['window']=lambda:ET.fromstring(doc)
def missing(*args):raise AssertionError('still missing')
tries=[]
def after_first_scroll(*args):
 tries.append(args)
 if len(tries)==1:raise AssertionError('still missing')
 return node('继续当前对局')
ns['locate']=after_first_scroll
assert refresh().get('text')=='继续当前对局' and state['font_scale_accessibility_refresh']==2
ns['locate']=missing
try:refresh()
except AssertionError as e:assert 'still missing' in str(e)
else:raise AssertionError('refresh passed without rediscovering a real control')
print('PASS: bounded native accessibility refresh requires app document and rediscovered control')

from tempfile import TemporaryDirectory
from types import SimpleNamespace
class FakeClock:
 def __init__(self):self.t=0
 def monotonic(self):self.t+=1;return self.t
 def sleep(self,*args):pass
with TemporaryDirectory() as tmp:
 out=Path(tmp);(out/'window-last.xml').write_text('<hierarchy/>');(out/'large-font-picker.png').write_bytes(b'fake')
 report={'screenshots':{'large-font-before-picker':{'sha256':'table'}}}
 def frame(name):report['screenshots'][name]={'sha256':'table'}
 box=ET.Element('node',{'bounds':'[10,20][110,120]'})
 scope={'args':SimpleNamespace(out=out),'report':report,'time':FakeClock(),'locate':lambda *a:box,'re':re,'require':require,'screenshot':frame,'bright_fractions':lambda *a:{'title':.3,'confirm':.3}}
 capture=load('capture_visible_picker',scope)
 try:capture()
 except AssertionError as e:assert 'distinct visible' in str(e)
 else:raise AssertionError('stale screenshot incorrectly passed')
 scope.update(time=FakeClock(),screenshot=lambda name:report['screenshots'].update({name:{'sha256':'picker'}}))
 capture()
 assert report['picker_visual_landmarks']=={'title':.3,'confirm':.3}
 scope.update(time=FakeClock(),bright_fractions=lambda *a:{'title':.01,'confirm':.3})
 try:capture()
 except AssertionError as e:assert 'distinct visible' in str(e)
 else:raise AssertionError('blank landmark incorrectly passed')
print('PASS: visual-picker gate rejects stale and blank frames, accepts distinct visible frame')
