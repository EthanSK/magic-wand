"""R133 • The battery belongs above the black board on the touchpad face."""
import json
import os
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design132 import NEW as PRIOR, Scene, derive, register_assembly, read, sha, r108, r110
from design129 import CELL as PRIOR_CELL
from design125 import solid
from rails133 import CELL, make

LABEL = 'R133 · Battery above the touchpad'
OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
CHANGES = dict(carrier=OUT/'key-carrier.stl',gate=OUT/'cell-stop.stl')


def build():
    OUT.mkdir(exist_ok=True)
    for name,part in make().items():
        body=solid(part)
        assert len(body.decompose())==1
        r110.tight(name,body)
        r108.save(CHANGES[name],body)
        print(name,body.bounding_box(),body.volume(),flush=True)
    guide = derive(PRIOR,OUT,'R133',CHANGES,read(PRIOR)['print_components'])
    delta = np.subtract(CELL,PRIOR_CELL)
    for name,m in guide['modules'].items():
        if 'carrier' not in m['actors']:
            continue
        m['actors']['carrier']['label']='Two-key holder and battery rails'
        m['status']=LABEL
        if 'frameBounds' in m:
            m['frameBounds'][1][2]=max(m['frameBounds'][1][2],56 if name in ('battery','key') else 33)
        for s in m['steps']:
            if s['title'] in ('Move the paddle over the holder','Lift and lower the paddle'):
                s['caption']='Take the battery out first. '+s['caption']
            if s['title']=='Fit the battery stop':
                s['caption']='Push the stop in from the touchpad side, beside the leads. Check that the battery can move a little and the wires are free.'
            elif s['title']=='Remove the battery':
                s['caption']='Disconnect the battery and lift the stop out towards you.'
            elif s['title']=='Route the mouse lead':
                s['caption']='Route the mouse lead through the side gap. Leave a little slack at the plug.'
            elif s['title']=='Free the mouse lead':
                s['caption']='With the switch out, ease the lead through the side gap.'
            for f in s['samples']:
                if 'battery' in f:
                    f['battery'][3:12:4] = (np.array(f['battery'][3:12:4])+delta).round(9).tolist()
                if 'gate' in f:
                    f['gate'][11]=abs(f['gate'][11])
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
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r132','r133')
        register_assembly(NEW,'r133',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'fit.json')['guide']==sha(NEW)
    else:
        build()
