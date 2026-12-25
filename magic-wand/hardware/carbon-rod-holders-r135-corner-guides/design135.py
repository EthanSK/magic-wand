"""R135. Locate the DFR0030 at its hinge end on the moving paddle."""
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design134 import NEW as PRIOR, Scene, derive, register_assembly, read, sha, r108, r110
from design125 import solid, mf, M

LABEL = 'R135 · Touch board corner guides'
OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
CHANGES = dict(cap=OUT/'Touch_Paddle-assembly.stl', sensor=OUT/'sensor-down.stl')
RADIUS = 2.0  # Reference photo estimate. Check smaller corners separately.
GAP = .14
RISE = .8
AUTHOR = 'GPT 6.3'
C = mf.CrossSection


def outline(x, y, radius=RADIUS, gap=0.):
    """Round only the two top corners of the old square envelope. — GPT-6.3 Astra"""
    return (C.square((2*(x-radius),40-radius)).translate((-x+radius,y-40))
            .offset(radius+gap,circular_segments=128))


def rounded(x0,y0,x1,y1,r):
    return (C.square((x1-x0-2*r,y1-y0-2*r)).translate((x0+r,y0+r))
            .offset(r,circular_segments=48))


def guides(sensor, seat):
    """Leave a window between the two bearing faces for the fixed battery rails. — GPT-6.3 Astra"""
    x,y=sensor.bounding_box()[3:5]
    # Above the board seat only the curved end and a short side stop rise.
    # The board drops straight in and the clips still take the lifting load.
    edge=outline(x,y,gap=GAP)
    tip=rounded(8.84,25.77,11.11,27.84,.20)
    side=rounded(9.72,19.42,12.23,21.50,.41)
    faces=((tip+side)-edge)
    # Round off thin tangencies instead of leaving knife edges at either end.
    faces=faces.offset(-.235,circular_segments=48).offset(.235,circular_segments=48)
    stops=faces.extrude(RISE+.3).translate((0,0,seat-.3))
    # Extend each root into the existing rail. Keep the overhang self supporting
    # when the seat faces the build plate.
    braces=[]
    for pad,inset in [(tip,.52),(side,1.59)]:
        toe=pad.extrude(.24).translate((0,0,seat-.24))
        base=pad.translate((-inset,0)) ^ rounded(9.28,19.,10.55,28.3,.31)
        braces.append(M.batch_hull([toe,base.extrude(.15).translate((0,0,seat-.28-inset))]))
    result=stops+braces[0]+braces[1]
    return result+result.mirror((1,0,0))


def make():
    scene=Scene(PRIOR,'press')
    donor=scene.at('cap',-1)
    sensor=scene.part('sensor')
    # This is the reference electronics mesh only. The PCB itself is unchanged.
    rounded_sensor=sensor ^ outline(*sensor.bounding_box()[3:5]).extrude(40)
    parts=guides(scene.at('sensor',-1),19.30)
    return dict(cap=donor+r110.on_grid(parts),sensor=rounded_sensor)


def build():
    OUT.mkdir(exist_ok=True)
    for name,part in make().items():
        body=solid(part)
        assert len(body.decompose())==1
        r110.tight(name,body)
        r108.save(CHANGES[name],body)
        print(name,body.bounding_box(),body.volume(),flush=True)
    guide=derive(PRIOR,OUT,'R135',CHANGES,read(PRIOR)['print_components'])
    for m in guide['modules'].values():
        if 'cap' in m['actors']:
            m['actors']['cap']['label']='Touch paddle with corner guides'
            m['status']=LABEL
    files=guide['sources']['meshes_sha256']
    for trial in guide['gripTrials']:
        for actor in trial.get('module',{}).get('actors',{}).values():
            for key in ('file','morphFile'):
                if key in actor:
                    src=(PRIOR.parent/actor[key]).resolve(strict=True)
                    actor[key]=os.path.relpath(src,OUT)
                    files[actor[key]]=sha(src)
    NEW.write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')


if __name__=='__main__':
    if '--register' in sys.argv:
        assert read(OUT/'fit.json')['guide']==sha(NEW)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r134','r135')
        register_assembly(NEW,'r135',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'fit.json')['guide']==sha(NEW)
    else:
        build()
