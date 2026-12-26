"""Build the six lower grips in the full R137 assembly. No print submission."""
import json
import sys

import numpy as np
import trimesh

from grip138 import H, OUT, TRIALS, ANGLE, SIZES, TIP
from design131 import read, sha, save, export, module, check_assembly, register_assembly
from design137 import NEW as PRIOR
from guide108 import derive

NEW = OUT / 'assembly-guide.json'
LABEL = 'R138 · Three or four finger rests'
AUTHOR = 'GPT 6.3'
PARTS = tuple(TRIALS)


def build():
    parent = read(PRIOR)
    ref = parent['modules']['grip']['actors']['sleeve']['file']
    top = round(float(trimesh.load_mesh(PRIOR.parent/ref, process=False).bounds[1,1]),3)
    OUT.mkdir(exist_ok=True)
    parts, trials = {}, []
    for name, g in TRIALS.items():
        body = g.grip()
        checked = g.check(body)
        assert checked['length_mm'] == g.length
        spec = export(name, body, g.length, top, out=OUT)
        spec.update(rests=g.count, toe_degrees=ANGLE, projection_mm=round(TIP-g.r130.SKIN,2),
                    underside_past_48deg_mm2=checked['underside_past_48deg_mm2'])
        parts[name] = spec
        cue = 'Rest your little finger above the upturned end. Let the other two settle above the two ridges.'
        if g.count == 4:
            cue += ' The short top rest sits above the middle finger.'
        trials.append(dict(id=f'{g.count}x{int(g.length)}', label=g.label,
                           name=name, bottom=top-g.length, cue=cue,
                           seats=[list(f[:2]) for f in g.fingers.values()]))
        print(name, checked, flush=True)
    assert len({p['sha256'] for p in parts.values()}) == len(SIZES)*2
    guide=derive(PRIOR, OUT, 'R138', {'sleeve': OUT/parts[PARTS[0]]['file']},
                 {**parent['print_components'], 'grip': list(parts)})
    template=guide['modules']['grip']
    for i, trial in enumerate(trials):
        spec=parts[trial['name']]
        view=module(template, spec, trial, top, label=LABEL)
        if i:
            trial['module']=view
        else:
            guide['modules']['grip']=view
        guide['sources']['meshes_sha256'][spec['file']]=spec['sha256']
    guide['gripTrials']=trials
    NEW.write_text(json.dumps(guide, separators=(',',':'), allow_nan=False)+'\n')
    result=dict(guide=sha(NEW), grips=parts, assembly=check_assembly(NEW, PRIOR),
                designer=AUTHOR, physical_fit_verified=False)
    save(OUT/'fit.json', result)


if __name__=='__main__':
    if '--register' in sys.argv:
        fit=read(OUT/'fit.json')
        assert fit['guide']==sha(NEW) and fit['assembly']==check_assembly(NEW,PRIOR)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r137','r138')
        register_assembly(NEW, 'r138', LABEL, make_current=True, group_keys=True)
        assert fit['guide']==sha(NEW)
    else:
        build()
