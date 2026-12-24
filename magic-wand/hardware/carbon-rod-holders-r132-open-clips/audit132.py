"""Use the shared mixed plate checks, measuring the open clip at every printed layer."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image,ImageDraw
from design132 import NEW, CX,CY,TOP,STORAGE_OFFSET,read,sha
from plate132 import PLATE,KIT,LAYOUT,SOURCE
from check_combined131 import verify
from audit121 import local
from audit108 import checks
from paths118 import material
from open132 import THICK


def spans(x,y,r,Y):
    # The bead is a disk around each sampled centre in this cross section.
    sel = abs(y-Y)<r
    dx = np.sqrt(r[sel]**2-(y[sel]-Y)**2)
    spans = []
    for start,end in sorted(zip(x[sel]-dx,x[sel]+dx)):
        if spans and start <= spans[-1][1]+.008:
            spans[-1][1] = max(spans[-1][1],end)
        else:
            spans.append([start,end])
    return spans


def clip_check(path,frame,image):
    side = -1 if image.stem.endswith('Left') else 1
    x,y,z = local(path,frame)
    x,y = x-side*CX,y-(CY-STORAGE_OFFSET)
    levels = np.unique(path[:,7])
    assert len(levels)==7 and abs(levels[-1]-THICK)<.002
    layers, sections = [], []
    sheet = Image.new('RGB',(7*160,180),'#151820')
    draw = ImageDraw.Draw(sheet)
    for i,d in enumerate(levels):
        q = (path[:,7]==d)&(abs(x)<2.52)&(y>-4.10)&(y<2.26)
        u,v,w = x[q],y[q],path[q,3]/2
        for a,b,r in zip(u,v,w):
            px,py,r = i*160+80+a*25,66-b*25,r*25
            draw.ellipse((px-r,py-r,px+r,py+r),fill='#f6c55c')
        # Check the whole deposited outline, independent of the small
        # spaces between parallel beads at any one line across the part.
        ink = Image.new('L',(540,690))
        raster = ImageDraw.Draw(ink)
        for a,b,r in zip(u,v,w):
            px,py,t = 270+a*100,245-b*100,r*100
            raster.ellipse((px-t,py-t,px+t,py+t),fill=255)
        assert ink.getpixel((270,580))==255
        ImageDraw.floodfill(ink,(270,580),120)
        full = np.asarray(ink)
        assert not (full==255).any(),(d,'disconnected extrusion')
        connected = full==120
        if i:
            assert (connected&previous).sum()/connected.sum()>.90
        previous = connected
        def sides(y0):
            lines = spans(u,v,w,y0)
            assert len(lines)>=2 and all(b<0 or a>0 for a,b in lines),(d,y0,lines)
            return [s for s in lines if s[1]<0], [s for s in lines if s[0]>0]
        def clearance(y0):
            left,right = sides(y0)
            # Ignore internal voids when locating the facing edges.
            # Count only deposited width when measuring arm strength.
            thick = min(sum(b-a for a,b in wall) for wall in (left,right))
            return float(right[0][0]-left[-1][1]),thick
        mouth = min(clearance(h)[0] for h in np.arange(1.15,1.56,.02))
        neck = min(clearance(h)[0] for h in np.arange(-.27,.81,.04))
        thick = min(clearance(h)[1] for h in np.arange(-2.35,1.60,.04))
        seat = min(clearance(h)[0] for h in np.arange(-.94,-.62,.025))
        tail = spans(u,v,w,-3.35)
        bridge = sum(b-a for a,b in tail)
        sections.append(round(float(bridge),4))
        assert bridge>4,(d,bridge)
        layers.append([round(float(k),4) for k in (d,mouth,neck,thick,seat)])
    sheet.save(image)
    print(image.stem,'layer / lip / neck / arm / stop',layers,flush=True)
    for d,mouth,neck,thick,seat in layers:
        assert 1.09<mouth<1.26 and 1.65<neck<1.85 and thick>.79 and .78<seat<1.24, (image,d,mouth,neck,thick,seat)
    return dict(layer_lip_neck_arm_stop_mm=layers,tail_material_mm=sections)


def paired_studs(v,roles,ids,parts):
    bar = material(v,roles,ids['DFR_Post_Bar'])
    x,y,z = local(bar,parts['DFR_Post_Bar'])
    y,z,r = y-CY,z-TOP,bar[:,3]/2
    result = {}
    for side in (-1,1):
        u=x-side*CX
        band = (abs(u)<1.52)&(y>-.38)&(y<.73)
        widths = []
        for h in np.unique(y[band]):
            q = band&(abs(y-h)<.001)
            span = spans(u[q],z[q],r[q],.72)
            assert len(span)==1
            widths.append(round(float(span[0][1]-span[0][0]),4))
        head = band&(y>.02)&(y<.5)&(abs(u)>1.0)&(z>.95)
        under = round(float(min(z[head]-r[head])),4)
        print('Stud',side,widths,under,flush=True)
        assert len(widths)>=4 and 1.49<min(widths)<=max(widths)<1.65 and under>1.5
        result[str(side)] = dict(neck_widths_mm=widths,head_height_mm=under)
    return result


def run(work):
    frame = read(LAYOUT.with_suffix('.frame.json'))
    parent = read(SOURCE.with_suffix('.frame.json'))
    assert frame['parent_layout_sha256']==sha(SOURCE)
    changed = {k for k,v in frame['parts'].items() if v['source_sha256']!=parent['parts'][k]['source_sha256']}
    assert changed == {'DFR_Clip_Left','DFR_Clip_Right','Touch_Paddle'}
    verify(work,plate=PLATE,kit=KIT,inspect_clip=clip_check,assembly=NEW,stud_check=paired_studs)


if __name__=='__main__':
    run(Path(sys.argv[1]))
