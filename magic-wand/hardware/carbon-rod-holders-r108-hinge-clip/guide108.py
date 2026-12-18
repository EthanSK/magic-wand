"""Use the same physical hinge clip in the touch, axle and whole wand sequences."""
from hashlib import sha256
import json
from os.path import relpath
from plate108 import CLIP, PRIOR, OUT, NAMES, KEEPER

DONOR = PRIOR/'assembly-guide.json'


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def derive(donor, out, revision, changes, parts):
    guide = json.loads(donor.read_text())
    files, hits = {}, set()
    for module in guide['modules'].values():
        for name, actor in module['actors'].items():
            for key in ('file','morphFile'):
                if key not in actor:
                    continue
                path = (donor.parent / actor[key]).resolve(strict=True)
                if name in changes and key == 'file':
                    assert path.name == changes[name].name, path
                    path = changes[name]
                    hits.add(name)
                local = relpath(path,out)
                actor[key] = local
                if local not in files:
                    files[local] = digest(path)
    assert hits == set(changes)
    guide.update(revision=revision,physical_fit_verified=False)
    guide['print_components'] = {k:parts.get(k,[]) for k in guide['print_components']}
    guide['sources'] = dict(parent_guide_sha256=digest(donor),meshes_sha256=dict(sorted(files.items())))
    return guide


def lift_samples(template, rest, degrees):
    """Scale the measured service motion around the existing axle in the guide."""
    import math
    import numpy as np
    # Extract the actual fixed point from the rigid transform of the cap.
    peak=max(template,key=lambda s:abs(s['cap'][6]))
    mat=np.asarray(peak['cap']).reshape(3,4)
    pivot=np.linalg.solve(np.eye(2)-mat[1:,1:3],mat[1:,3])
    actors=[k for k,v in template[0].items() if v!=peak[k]]
    assert 'pin_clip' in actors and 'cap' in actors and 'paddle_stop' not in actors
    output=[]
    for src in template:
        angle=math.radians(degrees)*math.asin(src['cap'][9])/math.asin(mat[2,1])
        c,s=math.cos(angle),math.sin(angle)
        rot=np.array([[c,-s],[s,c]])
        move=np.eye(4)
        move[1:3,1:3]=rot
        move[1:3,3]=pivot-rot@pivot
        sample=rest.copy()
        if abs(angle)>1e-8:
            for k in actors:
                obj=np.eye(4)
                obj[:3]=np.asarray(rest[k]).reshape(3,4)
                sample[k]=(move@obj)[:3].round(9).ravel().tolist()
        output.append(sample)
    return output


def main():
    guide = derive(DONOR,OUT,'R108',{'pin_clip':CLIP},
                   dict(keys=[p for p in NAMES if p != KEEPER],xiao=[KEEPER]))
    for key in ('dfr','pin_hinge'):
        guide['modules'][key]['status'] = 'R108 · Hinge pin clip'
        assert guide['modules'][key]['actors']['pin_clip']['file'] == CLIP.name
    # The former full 52 degree rigid swing enters the holder with either
    # clip. Show an opening with clearance, without assuming free clip slip.
    step=guide['modules']['pin_hinge']['steps'][19]
    assert step['title']=='Lift and lower the paddle'
    step['samples']=lift_samples(step['samples'],step['samples'][0],-30.)
    (OUT/'assembly-guide.json').write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
