"""Check all the exported click and opening poses, with the actual retainer installed."""
import json
from pathlib import Path
import numpy as np
from check103 import solid, gap, overlap
from plate108 import OUT


def inspect_guide(guide):
    module=json.loads(guide.read_text())['modules']['pin_hinge']
    keys=('cap','carrier','hinge_pin','pin_clip','gravity_plug')
    parts={k:solid(guide.parent/module['actors'][k]['file']) for k in keys}
    pairs=[('pin_clip',k) for k in keys if k!='pin_clip']+[('cap','carrier'),('cap','hinge_pin')]
    measured={}
    for step in module['steps']:
        if step['title'] not in ['Press and release the touch pad','Lift and lower the paddle']:
            continue
        rows=[]
        for pose in step['samples']:
            posed={k:v.transform(np.asarray(pose[k]).reshape(3,4)) for k,v in parts.items()}
            rows.append({a+'_to_'+b:gap(posed[a],posed[b]) for a,b in pairs})
        minimum={k:min(r[k] for r in rows) for k in rows[0]}
        print(step['title'],minimum,flush=True)
        assert min(minimum.values())>0,minimum
        measured[step['title']]=dict(minimum_gap_mm=minimum,frames=len(rows))
    assert len(measured)==2
    return measured


if __name__=='__main__':
    result=inspect_guide(OUT/'assembly-guide.json')
    (OUT/'service.json').write_text(json.dumps(result,indent=1)+'\n')
