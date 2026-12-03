#!/usr/bin/env python3
"""Release gate: require actual emulator pass on the independently pinned APK.
Never label emulator evidence as physical-device testing."""
import argparse, hashlib, json, re, struct
from pathlib import Path
from native_visual import verify_lobby

def verify(directory, package, apk_sha):
    data=json.loads((directory/'emulator-result.json').read_text())
    assert re.fullmatch('[0-9a-f]{64}',apk_sha), 'Untrusted or absent APK pin'
    assert data['status']=='PASS' and data['emulator_verified'] is True, 'Native smoke not actually passed'
    assert data['native_device_verified'] is False, 'Emulator is not a physical device'
    assert data['package']==package and data['apk_sha256']==apk_sha, 'Native smoke used different APK'
    assert re.fullmatch(r'emulator-\d+',data['serial']) and int(data['sdk'])>=26
    required=['Android package installation','Offline native Activity launch and actual WebView lobby','Native touch starts a real 27-card game','Native WebView hint and play, then next human turn','Native orientation command rotates actual emulator','Background, process stop and relaunch preserve resumable game']
    extended=package in ('io.neonguandan.masterpiecepreview','io.neonguandan.release')
    if extended:
        required+=['System font scale 1.3, native expanded picker and controls survive configuration change','Actual system notification panel opened','System panel collapse restores same durable hand and usable controls']
        assert type(data['webview_chromium_major']) is int and data['webview_chromium_major']>=108
        assert abs(data['font_scale']['tested']-1.3)<.01
    assert all(x in data['checks'] for x in required)
    assert len(set(data['checks']))==len(data['checks'])
    assert [data['checks'].index(x) for x in required]==sorted(data['checks'].index(x) for x in required)
    count=data['restored_hand_count']; cards=data['played_hand_labels']
    assert type(count) is int and 0<count<27 and count==len(set(cards))==len(cards) and all(re.search(r'第[一二]副',card) for card in cards)
    assert data['app_anr_events']==[], 'App ANR recorded'
    images=data['screenshots']
    names=['offline-lobby','portrait-table','after-play','landscape-table','restored-lobby','restored-table']
    if extended:names+=['large-font-picker','large-font-table','system-shade','after-system-shade','post-shade-restored-table']
    for name in names:
        row=images[name]; p=directory/(name+'.png'); assert p.is_file() and not p.is_symlink()
        raw=p.read_bytes(); assert raw[:8]==b'\x89PNG\r\n\x1a\n' and raw[12:16]==b'IHDR'
        w,h=struct.unpack('>II',raw[16:24]);assert w>0 and h>0 and (w,h)==(row['width'],row['height'])
        assert hashlib.sha256(raw).hexdigest()==row['sha256']
        if name=='landscape-table': assert w>h
        if name=='portrait-table': assert h>w
    if extended:
        timings=data['visual_frame_timings']
        assert set(timings)=={'cold-launch','force-stop-relaunch'}, 'Actual first-frame measurements missing'
        for row in timings.values():
            assert type(row['pid']) is int and row['pid']>0
            assert type(row['page_finished_to_commit_ms']) is int and row['page_finished_to_commit_ms']>=0
            assert type(row['commit_uptime_ms']) is int and row['commit_uptime_ms']>=row['page_finished_to_commit_ms']
            assert type(row['immersive_uptime_ms']) is int and row['immersive_uptime_ms']>=row['commit_uptime_ms']
        assert timings['cold-launch']['pid']!=timings['force-stop-relaunch']['pid'], 'Expected distinct cold app processes'
        assert images['large-font-picker']['sha256']!=images['large-font-table']['sha256'], 'Picker screenshot mislabeled as table'
        for name in ('offline-lobby','restored-lobby'):
            xml=directory/(name+'.xml'); assert xml.is_file() and not xml.is_symlink()
            scores=verify_lobby((directory/(name+'.png')).read_bytes(),xml.read_bytes(),package,name=='restored-lobby')
            assert scores==data['lobby_visual_landmarks'][name], 'Lobby screenshot visual evidence differs from report'
    print('PASS: exact APK emulator checks, real screenshot hashes, chronological steps, restored pack-distinct hand, no game ANR; physical device not verified')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('directory',type=Path);p.add_argument('--package',required=True);p.add_argument('--apk-sha256',required=True);a=p.parse_args();verify(a.directory,a.package,a.apk_sha256)
