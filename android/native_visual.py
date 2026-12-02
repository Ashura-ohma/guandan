"""Narrow actual PNG/UI landmark check for the Android emulator lobby.
A visible accessibility tree alone does not prove pixels were rendered.
No external dependencies; supports the non-interlaced 8-bit RGB(A) capture
formats produced by adb screencap. Human screenshot review remains necessary.
"""
import re,struct,zlib
from xml.etree import ElementTree as ET

# These text landmarks use contrasting text on either light or dark lobbies, and can be located
# exactly via the native accessibility TextView bounds. Avoid static screen
# coordinates and avoid counting art/highlights outside the real text bounds.
HEADER=('星曜掼蛋','和搭档，好好打一局')
TAGS=('单机离线','自动存档')
HELP='玩法说明'

def regions(xml,package,restored=False):
    result={}
    for label in HEADER+TAGS+(HELP,):
        matches=[n for n in ET.fromstring(xml).iter('node') if n.get('package')==package
                 and n.get('class')==('android.widget.Button' if label==HELP else 'android.widget.TextView') and n.get('text')==label]
        assert len(matches)==1,'Missing or ambiguous lobby visual landmark: '+label
        bounds=list(map(int,re.findall(r'\d+',matches[0].get('bounds',''))))
        assert len(bounds)==4 and bounds[0]<bounds[2] and bounds[1]<bounds[3],'Invalid landmark bounds: '+label
        if label==HELP:
            # The question mark is centered inside a roomy button. Exclude
            # the border and use the central half of its actual bounds.
            x1,y1,x2,y2=bounds;dx=(x2-x1)//4;dy=(y2-y1)//4
            bounds=[x1+dx,y1+dy,x2-dx,y2-dy]
        result[label]=bounds
    return result

def bright_fractions(png,boxes):
    assert png[:8]==b'\x89PNG\r\n\x1a\n' and png[12:16]==b'IHDR','Invalid PNG'
    w,h,depth,kind,compression,filtering,interlace=struct.unpack('>IIBBBBB',png[16:29])
    assert 0<w*h<=25_000_000 and depth==8 and kind in (2,6) and compression==filtering==interlace==0,'Unsupported screenshot PNG format'
    channels=3 if kind==2 else 4
    for x1,y1,x2,y2 in boxes.values():
        assert 0<=x1<x2<=w and 0<=y1<y2<=h,'Landmark outside captured screenshot'
    blocks=[];off=8
    while off<len(png):
        size,chunk=struct.unpack('>I4s',png[off:off+8]);data=png[off+8:off+8+size];off+=12+size
        if chunk==b'IDAT':blocks.append(data)
        if chunk==b'IEND':break
    stride=w*channels;raw=zlib.decompress(b''.join(blocks))
    assert len(raw)==h*(stride+1),'Invalid PNG scanline count'
    count={label:0 for label in boxes};prev=bytearray(stride)
    # PNG row filters, decode only as far as the last landmark.
    for y in range(max(b[3] for b in boxes.values())):
        start=y*(stride+1);mode=raw[start];row=bytearray(raw[start+1:start+1+stride])
        if mode==1:
            for i in range(channels,stride):row[i]=(row[i]+row[i-channels])&255
        elif mode==2:
            for i in range(stride):row[i]=(row[i]+prev[i])&255
        elif mode==3:
            for i in range(stride):row[i]=(row[i]+((row[i-channels] if i>=channels else 0)+prev[i])//2)&255
        elif mode==4:
            for i in range(stride):
                a=row[i-channels] if i>=channels else 0;b=prev[i];c=prev[i-channels] if i>=channels else 0
                p=a+b-c;pa=abs(p-a);pb=abs(p-b);pc=abs(p-c)
                row[i]=(row[i]+(a if pa<=pb and pa<=pc else b if pb<=pc else c))&255
        else:assert mode==0,'Unknown PNG filter'
        for label,(x1,y1,x2,y2) in boxes.items():
            if y1<=y<y2:
                for x in range(x1*channels,x2*channels,channels):
                    # Relative luma of encoded RGB, not a WCAG contrast claim.
                    if (2126*row[x]+7152*row[x+1]+722*row[x+2])>1150000:count[label]+=1
        prev=row
    return {label:round(count[label]/((x2-x1)*(y2-y1)),5) for label,(x1,y1,x2,y2) in boxes.items()}

def verify_lobby(png,xml,package,restored=False):
    bright=bright_fractions(png,regions(xml,package,restored))
    # 8.0 uses dark glyphs on light paper, while high contrast mode uses the reverse.
    # Both require a mixed luminance region; uniformly dark or bright blank frames fail.
    scores={label:round(min(fraction,1-fraction),5) for label,fraction in bright.items()}
    # Actual clean SwiftShader capture had 15–41% bright glyph pixels; broken
    # swangle captures from two versions had exactly 0% for every landmark.
    # The clean help icon covers 7.3% of its central capture; allow 2%.
    # Conservative floors detect missing layers, not minor font variation.
    assert all(score>=(.02 if label==HELP else .04) for label,score in scores.items()),'Lobby visual landmark contrast rendering missing: '+repr(scores)
    return scores
