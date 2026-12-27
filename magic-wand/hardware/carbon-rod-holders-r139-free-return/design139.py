"""R139 · Free return under the integral battery rails. Fitted mm. GPT-6.3 Astra."""
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design137 import PAIR, SLOPE, two, r108, r110, solid, LABEL as BASE_LABEL
from design136 import sha, read, register_assembly, derive, shorten_lift
from design138 import NEW as PRIOR
from fit136 import first_lift_extended
from guide137 import CLICK
from kit111 import HOLDER, PEGS
from design122 import KEEPER

OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
LABEL = BASE_LABEL.replace('R137', 'R139')
CHANGES = dict(cap=OUT/'Touch_Paddle-assembly.stl')
# Reported by user, found and fixed by GPT-6.3 Astra. R137 spent the entire
# .23 mm return allowance in less than the available play of the hinge.
# Allow approximately the old slider's .62 mm vertically at the heel.
GAP = .42
CABLE = "Cable_Clip_12_Wire"


def original(name, module='press'):
    """Locate the actual fitted component, including reused parts. GPT-6.3 Astra."""
    doc = read(PRIOR)
    src = doc['modules'][module]['actors'][name]['file']
    assert sha(PRIOR.parent/src) == doc['sources']['meshes_sha256'][src]
    return (PRIOR.parent/src).resolve()


def paddle():
    """Relieve only the two 45 degree faces, preserving the guides. GPT-6.3 Astra."""
    cap = r108.load(original('cap'))
    k = SLOPE-GAP*2**.5
    tool = two.side([(k-19.34,19.34), (30.3,k-30.3), (30.3,19.35), (k-19.35,19.35)], 7.03,11.3)
    piece = solid(cap-PAIR(tool))
    assert 1. < cap.volume()-piece.volume() < 5.
    r110.tight('Touch_Paddle',piece)
    r108.save(CHANGES['cap'],piece)
    result = r108.load(CHANGES['cap'])
    assert len(result.decompose()) == 1
    return result


def build():
    """Update all views, including the shared upward stroke. GPT-6.3 Astra."""
    OUT.mkdir(exist_ok=True)
    assert read(PRIOR.parent/'fit.json')['guide']==sha(PRIOR)
    cap = paddle()
    fixed = r108.load(original('carrier'))
    limit = first_lift_extended(cap,fixed)
    assert 1.8 < limit < 2.3,limit
    parts = read(PRIOR)['print_components']
    parts['xiao'] = [HOLDER,KEEPER,*PEGS]
    parts['cable'] = [CABLE]
    doc = derive(PRIOR,OUT,'R139',CHANGES,parts)
    files = doc['sources']['meshes_sha256']
    for module in doc['modules'].values():
        if 'carrier' not in module['actors']:
            continue
        module['status'] = LABEL
        for step in module['steps']:
            if step['title']==CLICK:
                shorten_lift(step['samples'],limit-.02)
    for trial in doc['gripTrials']:
        for actor in trial.get('module',{}).get('actors',{}).values():
            for key in ('file','morphFile'):
                if key in actor:
                    src = (PRIOR.parent/actor[key]).resolve(strict=True)
                    actor[key] = os.path.relpath(src,OUT)
                    files[actor[key]] = sha(src)
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    print('Stop, degrees',limit,'Guide',sha(NEW),flush=True)


if __name__=='__main__':
    if '--register' in sys.argv:
        assert read(OUT/'fit.json')['guide']==sha(NEW)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r138','r139')
        register_assembly(NEW,'r139',LABEL,make_current=True,group_keys=True)
    else:
        build()
