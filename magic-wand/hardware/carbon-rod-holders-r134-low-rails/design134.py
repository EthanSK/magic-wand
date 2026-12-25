"""Battery rails for the existing two-key frame and long hinge."""
import json
import os
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design133 import NEW as PRIOR, Scene, derive, register_assembly, read, sha, r108, r110
from rails133 import CELL as PRIOR_CELL
from design125 import solid
from rails134 import CELL, make

LABEL = 'R134 · Lower battery rails'
OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
CHANGES = dict(carrier=OUT/'key-carrier.stl')


def build():
    OUT.mkdir(exist_ok=True)
    for name,part in make().items():
        body=solid(part)
        assert len(body.decompose())==1
        r110.tight(name,body)
        r108.save(CHANGES[name],body)
        print(name,body.bounding_box(),body.volume(),flush=True)
    guide = derive(PRIOR,OUT,'R134',CHANGES,read(PRIOR)['print_components'])
    guide['print_components']['keys'].remove('Cell_Stop')
    delta = np.subtract(CELL,PRIOR_CELL)
    for name,m in guide['modules'].items():
        if 'carrier' not in m['actors']:
            continue
        m['actors']['carrier']['label']='Two-key holder and battery rails'
        m['status']=LABEL
        if 'frameBounds' in m:
            m['frameBounds'][1][2]=max(m['frameBounds'][1][2],56 if name in ('battery','key') else 33)
        m['actors'].pop('gate',None)
        if 'battery' in m['actors']:
            m['actors']['battery']['label']='Battery envelope, 27 mm shown for clearance'
        m['steps']=[s for s in m['steps'] if s['title'] not in ('Fit the battery stop','Remove the battery')]
        for s in m['steps']:
            if s['title']=='Slide in the battery':
                s['caption']='Slide the disconnected pack in from the right. Keep the leads slack. Stop if it catches or squeezes the pack.'
            elif s['title']=='Slide the pack out':
                s.update(title='Remove the battery',caption='Disconnect the pack and slide it to the right. Hold the pack by its body, keeping the leads free.')
            for f in s['samples']:
                f.pop('gate',None)
                if 'battery' in f:
                    f['battery'][3:12:4] = (np.array(f['battery'][3:12:4])+delta).round(9).tolist()
    files=guide['sources']['meshes_sha256']
    files.pop(os.path.relpath(PRIOR.parent/'cell-stop.stl',OUT))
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
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r133','r134')
        register_assembly(NEW,'r134',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'fit.json')['guide']==sha(NEW)
    else:
        build()
