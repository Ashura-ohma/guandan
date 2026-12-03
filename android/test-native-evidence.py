#!/usr/bin/env python3
"""Synthetic detached evidence parser regression; not device verification."""
import importlib.util, hashlib, json, struct, tempfile, zlib, copy
from pathlib import Path
spec=importlib.util.spec_from_file_location('native_gate',Path(__file__).with_name('verify-native-evidence.py'))
gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)
def png(w,h,bright=False,white=False):
    def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\x00'+b''.join((b'\xff\xe0\x88' if white or bright and (x+y)%2==0 else b'\x08\x17\x19') for x in range(w)) for y in range(h))))+chunk(b'IEND',b'')
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp); pin='a'*64; pkg='io.neonguandan.heritagepreview'; names=['offline-lobby','portrait-table','after-play','landscape-table','restored-lobby','restored-table']
    good={'status':'PASS','emulator_verified':True,'native_device_verified':False,'package':pkg,'apk_sha256':pin,'serial':'emulator-5554','sdk':'35','checks':['Android package installation','Offline native Activity launch and actual WebView lobby','Native touch starts a real 27-card game','Native WebView hint and play, then next human turn','Native orientation command rotates actual emulator','Background, process stop and relaunch preserve resumable game'],'restored_hand_count':2,'played_hand_labels':['红桃3 第⼀副'.replace('⼀','一'),'红桃3 第二副'],'app_anr_events':[],'screenshots':{}}
    for name in names:
        w,h=(3,2) if name=='landscape-table' else (2,3); b=png(w,h); (p/(name+'.png')).write_bytes(b);good['screenshots'][name]={'width':w,'height':h,'sha256':hashlib.sha256(b).hexdigest()}
    def run(data,passes):
        (p/'emulator-result.json').write_text(json.dumps(data))
        try: gate.verify(p,pkg,pin)
        except (AssertionError,KeyError,FileNotFoundError): assert not passes;return
        assert passes,'invalid synthetic evidence accepted'
    run(good,True)
    for key,value in [('status','NOT_RUN'),('emulator_verified',False),('native_device_verified',True),('package','io.other'),('apk_sha256','b'*64),('checks',good['checks'][:-1]),('restored_hand_count',3),('played_hand_labels',['同一 第一副','同一 第一副']),('app_anr_events',['app event'])]:
        bad=copy.deepcopy(good);bad[key]=value;run(bad,False)
    (p/'landscape-table.png').write_bytes(png(2,3));run(good,False)
    (p/'landscape-table.png').write_bytes(png(3,2))
    pkg='io.neonguandan.masterpiecepreview';extended=copy.deepcopy(good);extended['package']=pkg
    run(extended,False) # Old six-step evidence cannot satisfy new final release.
    extended['webview_chromium_major']=131;extended['font_scale']={'before':'1.0','tested':1.3}
    extended['checks']+=['System font scale 1.3, native expanded picker and controls survive configuration change','Actual system notification panel opened','System panel collapse restores same durable hand and usable controls']
    for name in ('large-font-picker','large-font-table','system-shade','after-system-shade','post-shade-restored-table'):
        b=png(2,3,name=='large-font-picker');(p/(name+'.png')).write_bytes(b);extended['screenshots'][name]={'width':2,'height':3,'sha256':hashlib.sha256(b).hexdigest()}
    # Positive fixture stands for visible bright glyphs within native text
    # bounds. Historical real corrupted/clean captures are independently tested.
    labels=('星曜掼蛋','和搭档，好好打一局','单机离线','自动存档','玩法说明')
    xml=('<hierarchy>'+''.join(('<node package="%s" class="android.widget.%s" text="%s" bounds="[2,%s][18,%s]"/>'%(pkg,'Button' if i==4 else 'TextView',label,2+i*8,8+i*8)) for i,label in enumerate(labels))+'</hierarchy>')
    extended['visual_frame_timings']={'cold-launch':{'pid':41,'page_finished_to_commit_ms':120,'commit_uptime_ms':200,'immersive_uptime_ms':201},'force-stop-relaunch':{'pid':42,'page_finished_to_commit_ms':100,'commit_uptime_ms':500,'immersive_uptime_ms':501}}
    extended['lobby_visual_landmarks']={}
    for name in ('offline-lobby','restored-lobby'):
        b=png(20,44,True);(p/(name+'.png')).write_bytes(b)
        (p/(name+'.xml')).write_text(xml)
        extended['screenshots'][name]={'width':20,'height':44,'sha256':hashlib.sha256(b).hexdigest()}
        extended['lobby_visual_landmarks'][name]={label:.5 for label in labels}
    run(extended,True)
    bad=copy.deepcopy(extended);bad['visual_frame_timings']['cold-launch']['immersive_uptime_ms']=199;run(bad,False)
    bad=copy.deepcopy(extended);bad['visual_frame_timings']['force-stop-relaunch']['pid']=41;run(bad,False)
    bad=copy.deepcopy(extended);bad['lobby_visual_landmarks']['offline-lobby'][labels[0]]=0;run(bad,False)
    old=(p/'offline-lobby.png').read_bytes();b=png(20,44);(p/'offline-lobby.png').write_bytes(b);bad=copy.deepcopy(extended);bad['screenshots']['offline-lobby']['sha256']=hashlib.sha256(b).hexdigest();run(bad,False);(p/'offline-lobby.png').write_bytes(old)
    old=(p/'offline-lobby.png').read_bytes();b=png(20,44,white=True);(p/'offline-lobby.png').write_bytes(b);bad=copy.deepcopy(extended);bad['screenshots']['offline-lobby']['sha256']=hashlib.sha256(b).hexdigest();run(bad,False);(p/'offline-lobby.png').write_bytes(old)
    old=(p/'large-font-table.png').read_bytes();b=(p/'large-font-picker.png').read_bytes();(p/'large-font-table.png').write_bytes(b);bad=copy.deepcopy(extended);bad['screenshots']['large-font-table']['sha256']=hashlib.sha256(b).hexdigest();run(bad,False);(p/'large-font-table.png').write_bytes(old)
    bad=copy.deepcopy(extended);bad['font_scale']['tested']=1.0;run(bad,False)
    bad=copy.deepcopy(extended);bad['webview_chromium_major']=107;run(bad,False)
    (p/'system-shade.png').write_bytes(png(3,2));run(extended,False)
print('PASS: 2 valid and 20 invalid detached native evidence fixtures (synthetic only)')
