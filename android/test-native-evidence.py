#!/usr/bin/env python3
"""Synthetic detached evidence parser regression; not device verification."""
import importlib.util, hashlib, json, struct, tempfile, zlib, copy
from pathlib import Path
spec=importlib.util.spec_from_file_location('native_gate',Path(__file__).with_name('verify-native-evidence.py'))
gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)
def png(w,h):
    def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+b'\x00'*(w*3))*h))+chunk(b'IEND',b'')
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
        b=png(2,3);(p/(name+'.png')).write_bytes(b);extended['screenshots'][name]={'width':2,'height':3,'sha256':hashlib.sha256(b).hexdigest()}
    run(extended,True)
    bad=copy.deepcopy(extended);bad['font_scale']['tested']=1.0;run(bad,False)
    bad=copy.deepcopy(extended);bad['webview_chromium_major']=107;run(bad,False)
    (p/'system-shade.png').write_bytes(png(3,2));run(extended,False)
print('PASS: 2 valid and 14 invalid detached native evidence fixtures (synthetic only)')
