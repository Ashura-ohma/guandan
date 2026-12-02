#!/usr/bin/env python3
"""ADB/UIAutomator smoke on a fresh, isolated Android emulator only.
Do not run against a physical or user device, never bypass Play Protect or alter APK security.
"""
import argparse,json,re,struct,subprocess,time,traceback,hashlib
from pathlib import Path
from xml.etree import ElementTree as ET
from native_visual import verify_lobby,bright_fractions

parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('apk',type=Path);parser.add_argument('out',type=Path);parser.add_argument('--serial',default='emulator-5554');parser.add_argument('--package',choices=['io.neonguandan.collectorspreview','io.neonguandan.heritagepreview','io.neonguandan.masterpiecepreview','io.neonguandan.release'],default='io.neonguandan.collectorspreview');parser.add_argument('--expected-apk-sha256');parser.add_argument('--compatibility-only',action='store_true',help='On a deliberately isolated older AVD, verify the native outdated/unavailable WebView fallback');args=parser.parse_args()
PKG=args.package;ACTIVITY=PKG+'/io.neonguandan.game.MainActivity'
if not re.fullmatch(r'emulator-\d+',args.serial):raise SystemExit('Only an emulator serial is accepted')
args.out.mkdir(parents=True,exist_ok=True)
report={'status':'NOT_RUN','native_device_verified':False,'emulator_verified':False,'checks':[],'serial':args.serial,'package':PKG,'screenshots':{},'taps':[],'immersive_onboarding':None}
isolated=False
original_font_scale=None
def adb(*argv,check=True,timeout=40):return subprocess.run(['adb','-s',args.serial,*argv],check=check,capture_output=True,timeout=timeout).stdout
def shell(*argv):return adb('shell',*argv).decode(errors='replace').strip()
def require(value,msg):
 if not value:raise AssertionError(msg)
def step(label):
 report['checks'].append(label)
 # Preserve the actual accessibility tree associated with this step, rather
 # than overwriting the sole evidence on later screens.
 last=args.out/'window-last.xml'
 if last.exists():(args.out/('window-step-%02d.xml'%len(report['checks']))).write_bytes(last.read_bytes())
 print('PASS',label,flush=True)
def screenshot(name):
 data=adb('exec-out','screencap','-p');require(data[:8]==b'\x89PNG\r\n\x1a\n','Invalid emulator screenshot')
 (args.out/(name+'.png')).write_bytes(data);w,h=struct.unpack('>II',data[16:24]);require(w>0 and h>0,'Invalid screenshot dimensions');report['screenshots'][name]={'width':w,'height':h,'sha256':hashlib.sha256(data).hexdigest()};return w,h
def capture_lobby(name):
 # Fresh native XML maps expected glyph bounds onto the actual screen.
 window()
 xml=(args.out/'window-last.xml').read_bytes()
 (args.out/(name+'.xml')).write_bytes(xml)
 # Permit ordinary compositor settling, but never pass a persistent broken layer.
 end=time.monotonic()+12;consecutive=0;last_error=''
 while time.monotonic()<end:
  screenshot(name)
  try:
   scores=verify_lobby((args.out/(name+'.png')).read_bytes(),xml,PKG,name=='restored-lobby')
   consecutive+=1
   if consecutive>=2:
    report.setdefault('lobby_visual_landmarks',{})[name]=scores
    print('PASS visible lobby glyph landmarks',name,scores,flush=True);return
  except AssertionError as e:
   consecutive=0;last_error=str(e)
  time.sleep(.35)
 raise AssertionError('Lobby did not reach two visually valid frames: '+name+' '+last_error)
def capture_visible_picker():
 # UIAutomator may expose the modal before the software GPU has composited
 # it. CI 143437208757 had three byte-identical screenshots of the table
 # despite the picker controls being accessible. Wait for genuine picker
 # pixels before clicking its close button; never accept the stale frame.
 boxes={}
 for key,pattern in [('title',r'每张牌，看清再选'),('confirm',r'选好了')]:
  n=locate(pattern,15);b=list(map(int,re.findall(r'\d+',n.get('bounds',''))))
  require(len(b)==4 and b[2]>b[0] and b[3]>b[1],'Picker landmark bounds invalid: '+key)
  if key=='confirm':
   dx=(b[2]-b[0])//4;dy=(b[3]-b[1])//4;b=[b[0]+dx,b[1]+dy,b[2]-dx,b[3]-dy]
  boxes[key]=b
 (args.out/'large-font-picker.xml').write_bytes((args.out/'window-last.xml').read_bytes())
 prior=report['screenshots']['large-font-before-picker']['sha256']
 end=time.monotonic()+20;consecutive=0
 while time.monotonic()<end:
  screenshot('large-font-picker')
  image=report['screenshots']['large-font-picker']
  if image['sha256']!=prior:
   scores=bright_fractions((args.out/'large-font-picker.png').read_bytes(),boxes)
   if all(min(v,1-v)>=.02 for v in scores.values()):
    consecutive+=1
    if consecutive>=2:
     report['picker_visual_landmarks']=scores
     print('PASS actual expanded picker visual landmarks',scores,flush=True);return
   else:consecutive=0
  else:consecutive=0
  time.sleep(.35)
 raise AssertionError('Expanded picker never reached a distinct visible composited frame')
def screenshot_after_picker():
 # UIAutomator must observe the actual table, and the captured frame must no
 # longer be the picker. Recheck exact physical cards through their labels.
 locate(r'提示',30)
 require(own_hand_labels(window())==report['played_hand_labels'],'Font-scale/picker changed actual hand identities')
 end=time.monotonic()+20
 while time.monotonic()<end:
  screenshot('large-font-table')
  if report['screenshots']['large-font-table']['sha256']!=report['screenshots']['large-font-picker']['sha256']:return
  time.sleep(.35)
 raise AssertionError('Post-picker screenshot never changed to table')
def window():
 shell('uiautomator','dump','/sdcard/guandan-ci-window.xml')
 raw=adb('shell','cat','/sdcard/guandan-ci-window.xml')
 (args.out/'window-last.xml').write_bytes(raw);return ET.fromstring(raw)
def label(n):return ((n.get('text') or '')+' '+(n.get('content-desc') or '')).strip()
def immersive_onboarding_button(root):
 # Android 35's one-time teaching overlay (actual CI ID 15498875323).
 # Never accept a generic "Got it", permission dialog, or third-party prompt.
 nodes=list(root.iter('node'))
 expected=[('android:id/immersive_cling_title','Viewing full screen','android.widget.TextView'),
           ('android:id/immersive_cling_description','To exit, swipe down from the top of your screen','android.widget.TextView'),
           ('android:id/ok','Got it','android.widget.Button')]
 matches=[]
 for resource,text,kind in expected:
  found=[n for n in nodes if n.get('package')=='android' and n.get('resource-id')==resource and n.get('text')==text and n.get('class')==kind and n.get('enabled')=='true']
  if len(found)!=1:return None
  matches.append(found[0])
 button=matches[-1]
 if button.get('clickable')!='true':return None
 return button
def resume_hand_count(value):
 # The 5.0 accessible resume button aggregates both text and progress value:
 # “…你的手牌：已出 6 · 还剩 21 6”. Require the actual 27-card relationship.
 m=re.search(r'已出\s*(\d+)\s*(?:张)?\s*·\s*还剩\s*(\d+)(?:\s*张)?(?=\s|$)',value)
 if m:
  played,remaining=map(int,m.groups())
  require(played+remaining==27 and 0<remaining<27,'Inconsistent resume card progress')
  return remaining
 # Historical 4.0 wording had an explicit 张 count but no progress tuple.
 m=re.search(r'还剩\s*(\d+)\s*张',value)
 require(m is not None,'Resume button does not expose remaining-card count')
 remaining=int(m.group(1));require(0<remaining<27,'Invalid remaining-card count')
 return remaining
def own_hand_labels(root):
 groups=[n for n in root.iter('node') if n.get('package')==PKG and label(n)=='你的手牌，点击选中或取消']
 require(len(groups)==1,'Accessible own-hand group missing or ambiguous')
 cards=[label(n) for n in groups[0].iter('node') if n.get('class')=='android.widget.ToggleButton']
 require(cards and len(cards)==len(set(cards)),'Accessible own-hand card identities missing or duplicate')
 require(all(re.search(r'第[一二]副',c) for c in cards),'Own hand must expose pack-distinct card labels')
 return sorted(cards)
def app_anr_events(log):
 return [line for line in log.splitlines() if re.search(r'am_anr\s*:\s*\[\d+,\d+,'+re.escape(PKG)+',',line)]
def locate(pattern,timeout=30,allow_immersive_hint=False):
 end=time.monotonic()+timeout;last=[]
 while time.monotonic()<end:
  try:
   root=window();nodes=list(root.iter('node'));last=[label(n) for n in nodes if label(n)]
   # Only the first isolated, fresh APK launch is allowed to acknowledge the
   # exact harmless platform tutorial. This is not a permission/consent flow.
   if allow_immersive_hint and isolated and report['immersive_onboarding'] is None:
    button=immersive_onboarding_button(root)
    if button is not None:
     ints=list(map(int,re.findall(r'\d+',button.get('bounds',''))))
     require(len(ints)==4 and ints[2]>ints[0] and ints[3]>ints[1],'Immersive tutorial button bounds invalid')
     x,y=(ints[0]+ints[2])//2,(ints[1]+ints[3])//2
     (args.out/'immersive-onboarding-before.xml').write_bytes((args.out/'window-last.xml').read_bytes())
     w,h=screenshot('immersive-onboarding-before');require(0<=x<w and 0<=y<h,'Immersive tutorial tap out of screenshot')
     report['immersive_onboarding']={'package':'android','resource':'android:id/ok','label':'Got it','bounds':ints,'x':x,'y':y,'acknowledged':False}
     shell('input','tap',str(x),str(y));time.sleep(.5);continue
   matches=[n for n in nodes if n.get('package')==PKG and re.search(pattern,label(n)) and n.get('enabled')=='true']
   if matches:
    def rank(n):
     r=list(map(int,re.findall(r'\d+',n.get('bounds',''))));area=(r[2]-r[0])*(r[3]-r[1]) if len(r)==4 else 10**12
     return (not(n.get('clickable')=='true'),area)
    if allow_immersive_hint and report['immersive_onboarding'] is not None:
     (args.out/'immersive-onboarding-after.xml').write_bytes((args.out/'window-last.xml').read_bytes())
     screenshot('immersive-onboarding-after')
     report['immersive_onboarding']['acknowledged']=True
    return min(matches,key=rank)
  except (subprocess.SubprocessError,ET.ParseError):pass
  time.sleep(.35)
 raise AssertionError('No enabled UI element '+pattern+'; last accessible labels: '+repr(last[:35]))
def tap(pattern):
 n=locate(pattern);ints=list(map(int,re.findall(r'\d+',n.get('bounds',''))));require(len(ints)==4 and ints[2]>ints[0] and ints[3]>ints[1],'UI element missing bounds: '+pattern)
 x,y=(ints[0]+ints[2])//2,(ints[1]+ints[3])//2
 dims=adb('exec-out','screencap','-p');require(dims[:8]==b'\x89PNG\r\n\x1a\n','Invalid physical tap screenshot');w,h=struct.unpack('>II',dims[16:24]);require(0<=x<w and 0<=y<h,'Invalid tap coordinates');report['taps'].append({'label':label(n),'package':n.get('package'),'bounds':ints,'x':x,'y':y})
 shell('input','tap',str(x),str(y))
def launch():
 result=shell('am','start','-W','-n',ACTIVITY);require('Status: ok' in result,'Android launch failed: '+result)
def wait_first_visual_frame(name,timeout=40):
 # The previous implementation tried to enter full screen from PageFinished,
 # while the WebView's first rendered frame was still expensive. In CI wait
 # for the actual app's committed-frame marker and immersive transition so
 # the exact Android teaching overlay cannot race the first UI tap.
 pid=shell('pidof',PKG).split()
 require(len(pid)==1 and pid[0].isdigit(),'Native app process missing/ambiguous')
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  lines=adb('logcat','-d','--pid='+pid[0],'-s','GuandanStartup:I',timeout=15).decode(errors='replace')
  ready=re.findall(r'visualFrame\.committed elapsedMs=(\d+) uptimeMs=(\d+)',lines)
  immersive=re.findall(r'makeImmersive\.return elapsedMs=(\d+) uptimeMs=(\d+)',lines)
  if ready and immersive and int(immersive[-1][1])>=int(ready[-1][1]):
   elapsed,uptime=map(int,ready[-1]);entered=int(immersive[-1][1])
   report.setdefault('visual_frame_timings',{})[name]={'pid':int(pid[0]),'page_finished_to_commit_ms':elapsed,'commit_uptime_ms':uptime,'immersive_uptime_ms':entered}
   print('PASS committed first native visual frame before immersive',name,report['visual_frame_timings'][name],flush=True)
   return
  time.sleep(.35)
 raise AssertionError('No actual committed visual frame/immersive transition for '+name)
def wait_landscape(timeout=25):
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  width,height=screenshot('landscape-table')
  if width>height:return
  time.sleep(1)
 raise AssertionError('Native orientation command did not reach landscape')
def provider_major(info):
 # AOSP dumpsys webviewupdate reports (package, Chromium version).
 m=re.search(r'Current WebView package[^\n]*\(\s*[^,()]+,\s*(\d+)(?:\.[0-9]+)*\s*\)',info)
 return int(m.group(1)) if m else None
def resume_count():
 return resume_hand_count(label(locate(r'继续(?:未完牌局|当前对局)',30)))
def refresh_font_scale_accessibility():
 # Real Android 35 evidence: recreated WebView may expose only upper lobby
 # descendants; the resume control is below its hero after text enlargement.
 # Scroll FORWARD in the measured app document, re-query after each gesture,
 # never assume a tap coordinate or mark a missing control as passed.
 pattern=r'继续(?:未完牌局|当前对局)|提示'
 screenshot('font-scale-before-accessibility-refresh')
 for attempt in range(3):
  nodes=[n for n in window().iter('node') if n.get('package')==PKG and n.get('class')=='android.webkit.WebView' and n.get('scrollable')=='true']
  require(len(nodes)==1,'Font-scale document not uniquely scrollable')
  b=list(map(int,re.findall(r'\d+',nodes[0].get('bounds',''))))
  require(len(b)==4 and b[2]>b[0] and b[3]>b[1],'Font-scale document bounds invalid')
  x=(b[0]+b[2])//2;y1=b[1]+(b[3]-b[1])*4//5;y2=b[1]+(b[3]-b[1])*2//5
  shell('input','swipe',str(x),str(y1),str(x),str(y2),'450');time.sleep(.5)
  screenshot('font-scale-scroll-%s'%(attempt+1))
  try:
   target=locate(pattern,8)
   report['font_scale_accessibility_refresh']=attempt+1
   return target
  except AssertionError:
   if attempt==2:raise
 raise AssertionError('Font-scale accessibility recovery exhausted')
def verify_font_scale():
 global original_font_scale
 original_font_scale=shell('settings','get','system','font_scale')
 shell('settings','put','system','font_scale','1.3')
 actual=shell('settings','get','system','font_scale')
 require(abs(float(actual)-1.3)<.01,'System font scale did not change to 1.3')
 report['font_scale']={'before':original_font_scale,'tested':float(actual)}
 time.sleep(2);launch()
 # A font-scale resource configuration may recreate Activity or retain table.
 try:target=locate(r'继续(?:未完牌局|当前对局)|提示',15)
 except AssertionError:target=refresh_font_scale_accessibility()
 if re.search(r'继续(?:未完牌局|当前对局)',label(target)):
  require(resume_count()==report['restored_hand_count'],'Font-scale recreation changed saved hand count')
  tap(r'继续(?:未完牌局|当前对局)')
 locate(r'提示',30);require(own_hand_labels(window())==report['played_hand_labels'],'Font-scale recreation changed actual hand identities')
 screenshot('large-font-before-picker');tap(r'展开选牌');capture_visible_picker();tap(r'选好了');screenshot_after_picker()
 step('System font scale 1.3, native expanded picker and controls survive configuration change')
def verify_system_ui_interruption():
 shell('cmd','statusbar','expand-notifications');time.sleep(1)
 nodes=list(window().iter('node'))
 require(any(n.get('package')=='com.android.systemui' for n in nodes),'System notification panel did not appear')
 screenshot('system-shade');step('Actual system notification panel opened')
 shell('cmd','statusbar','collapse');locate(r'提示',30);screenshot('after-system-shade')
 # Return through the app UI and compare exact hand count before resuming.
 tap(r'大厅');require(resume_count()==report['restored_hand_count'],'System shade interruption changed saved hand count')
 tap(r'继续(?:未完牌局|当前对局)');locate(r'提示',30);require(own_hand_labels(window())==report['played_hand_labels'],'System shade changed actual hand identities');screenshot('post-shade-restored-table')
 step('System panel collapse restores same durable hand and usable controls')

try:
 report['apk_sha256']=hashlib.sha256(args.apk.read_bytes()).hexdigest()
 if args.expected_apk_sha256:require(re.fullmatch(r'[0-9a-f]{64}',args.expected_apk_sha256) and report['apk_sha256']==args.expected_apk_sha256,'Unexpected APK digest')
 require(shell('getprop','ro.kernel.qemu')=='1' or shell('getprop','ro.boot.qemu')=='1','Refusing non-emulator Android target')
 require(not shell('pm','list','packages',PKG),'Fresh isolated emulator required; existing app data must not be touched')
 isolated=True
 report['status']='RUNNING';report['sdk']=shell('getprop','ro.build.version.sdk');report['device']=shell('getprop','ro.product.model')
 provider=shell('dumpsys','webviewupdate');(args.out/'webview-provider.txt').write_text(provider+'\n');report['webview_chromium_major']=provider_major(provider)
 require('Success' in adb('install',str(args.apk),timeout=120).decode(),'APK installation unsuccessful');step('Android package installation')
 if args.compatibility_only:
  require(report['webview_chromium_major'] is None or report['webview_chromium_major']<108,'Compatibility-only gate requires an older/unavailable WebView, not a modern AVD')
  launch();locate(r'需要更新 Android System WebView|系统网页组件暂不可用',60,allow_immersive_hint=True)
  screenshot('legacy-webview-guidance');tap(r'重新检测');locate(r'需要更新 Android System WebView|系统网页组件暂不可用',30)
  screenshot('legacy-webview-retry');step('Legacy WebView explicit native guidance and repeatable retry')
  report['status']='COMPATIBILITY_PASS';report['compatibility_fallback_verified']=True
  # This separate path does not claim playability or emulator gameplay PASS.
  raise SystemExit(0)
 # Airplane mode and Wi-Fi off only on isolated emulator; no changes to the user's device.
 shell('cmd','connectivity','airplane-mode','enable');shell('svc','wifi','disable');shell('svc','data','disable');require(shell('settings','get','global','airplane_mode_on')=='1','Could not confirm emulator offline mode')
 launch();wait_first_visual_frame('cold-launch');locate('经典升级',60,allow_immersive_hint=True);capture_lobby('offline-lobby');step('Offline native Activity launch and actual WebView lobby')
 tap('经典升级');locate(r'提示',30);locate(r'27\s*张',15);require(len(own_hand_labels(window()))==27,'Native own hand must expose all 27 cards');screenshot('portrait-table');step('Native touch starts a real 27-card game')
 tap(r'提示');tap(r'^出牌(?: 出牌)?$');time.sleep(8);locate(r'提示',30);played_hand=own_hand_labels(window());require(0<len(played_hand)<27,'Actual human play did not reduce own hand');report['played_hand_labels']=played_hand;screenshot('after-play');step('Native WebView hint and play, then next human turn')
 tap(r'^横屏(?: 横屏)?$');wait_landscape();step('Native orientation command rotates actual emulator')
 shell('input','keyevent','KEYCODE_HOME');time.sleep(2);shell('am','force-stop',PKG);launch();wait_first_visual_frame('force-stop-relaunch');locate(r'继续(?:未完牌局|当前对局)',30);count=resume_count();require(count==len(played_hand),'Saved hand count differs from actual played-table count');report['restored_hand_count']=count;capture_lobby('restored-lobby');tap(r'继续(?:未完牌局|当前对局)');locate(r'提示',30);require(own_hand_labels(window())==played_hand,'Relaunched table changed actual accessible card identities');screenshot('restored-table');step('Background, process stop and relaunch preserve resumable game')
 verify_font_scale();verify_system_ui_interruption()
 logs=adb('logcat','-d','-s','AndroidRuntime:E',timeout=30).decode(errors='replace');(args.out/'android-runtime.log').write_text(logs)
 require(not ('FATAL EXCEPTION' in logs and 'Process: '+PKG in logs),'Fatal AndroidRuntime exception for game')
 events=adb('logcat','-d','-b','events','-s','am_anr',timeout=30).decode(errors='replace');(args.out/'app-anr-events.log').write_text(events)
 report['app_anr_events']=app_anr_events(events)
 require(not report['app_anr_events'],'Android reported an application-not-responding event for the game')
 report['status']='PASS';report['emulator_verified']=True
except Exception as e:
 report['status']='FAIL';report['error']=str(e);traceback.print_exc()
 if isolated:
  try:screenshot('failure-screen')
  except Exception:pass
  try:(args.out/'android-runtime.log').write_bytes(adb('logcat','-d','-s','AndroidRuntime:E',timeout=30))
  except Exception:pass
 raise
finally:
 if isolated and original_font_scale is not None:
  try:
   if original_font_scale=='null':shell('settings','delete','system','font_scale')
   else:shell('settings','put','system','font_scale',original_font_scale)
  except Exception:pass
 (args.out/'emulator-result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
