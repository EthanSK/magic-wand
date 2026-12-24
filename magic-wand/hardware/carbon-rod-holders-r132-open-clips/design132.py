"""One combined kit. Derive the normal assembly from the actual parts, including all grip trials."""
from pathlib import Path
import os
import sys
import json
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design125 import CX,CY,TOP,CLIPS,r108,r110,register_assembly,read,sha,derive
from design131 import NEW as PRIOR
from guide129 import PARTS
from design123 import Scene
from open132 import clip
from relief132 import ease

LABEL = 'R132 · Two keys and open clips'
OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
CHANGES = {actor: OUT/(part+'-assembly.stl') for part,actor in PARTS.items()
           if actor in ('cap',*CLIPS)}
STORAGE_OFFSET = 1.32  # Saved actor origin in the R125 guide. The assembly brings it back to the hole.


def straight_slide(mod):
    # The earlier caps rocked into a hole in the PCB. These flat clips slide
    # on parallel to the board. Keep the seated pose in every moving view.
    for i,remove in ((11,False),(24,True)):
        if i >= len(mod['steps']):
            assert remove
            continue
        s = mod['steps'][i]
        assert 'cap' in s['title'].lower()
        if remove:
            s.update(title='Slide off both clips',
                     caption='Support the bar and slide each clip away from the hinge. Keep it flat against the board.')
        else:
            s.update(title='Slide the clips under the heads',
                     caption='Face the open ends towards the hinge. Support the bar and slide each clip flat around the post. Stop if the board bends.')
        samples = s['samples']
        for k in CLIPS:
            parked = np.array(samples[0 if remove else -1][k]).reshape(3,4)
            for frame,t in zip(samples,np.linspace(0,1,len(samples)),strict=True):
                delta = -8 * (t if remove else 1-t)
                a = parked.copy()
                a[:,3] += a[:,1] * delta
                frame[k] = a.round(9).ravel().tolist()
        s['duration'] = 2.8


def build():
    OUT.mkdir(exist_ok=True)
    scene = Scene(PRIOR,'pin_hinge')
    spring = clip()
    bodies = {k:spring.translate((sign*CX,CY-STORAGE_OFFSET,TOP))
              for k,sign in zip(CLIPS,(-1,1))}
    bodies['cap'] = ease(scene)
    for k,body in bodies.items():
        assert len(body.decompose())==1
        r110.tight(k,body)
        r108.save(CHANGES[k],body)
        print(k,body.bounding_box(),body.volume(),flush=True)
    parts = dict(keys=list(PARTS),grip=read(PRIOR)['print_components']['grip'])
    guide = derive(PRIOR,OUT,'R132',CHANGES,parts)
    for m,mod in guide['modules'].items():
        if 'clip_left' in mod['actors']:
            for side,k in zip(('left','right'),CLIPS):
                mod['actors'][k]['label'] = 'Open touch board clip, '+side
            if m in ('pin_hinge','dfr'):
                straight_slide(mod)
        if 'carrier' in mod['actors']:
            mod['status'] = LABEL
    # B through F live in nested alternate modules, outside the ordinary
    # actor list. Keep a single canonical mesh for every grip and tube.
    files = guide['sources']['meshes_sha256']
    for trial in guide['gripTrials']:
        if 'module' not in trial:
            continue
        for actor in trial['module']['actors'].values():
            for key in ('file','morphFile'):
                if key in actor:
                    src = (PRIOR.parent/actor[key]).resolve(strict=True)
                    actor[key] = os.path.relpath(src,OUT)
                    files[actor[key]] = sha(src)
    NEW.write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')


if __name__ == '__main__':
    if '--register' in sys.argv:
        assert read(OUT/'fit.json')['guide'] == sha(NEW)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r131','r132')
        register_assembly(NEW,'r132',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'fit.json')['guide'] == sha(NEW)
    else:
        build()
