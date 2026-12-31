"""XIAO, USB up (+Y). Seated millimetres. GPT-6.3 Astra."""
from hashlib import sha256
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design108 import load, save
from design122 import h, mf, LIFT, r101, stl_vertices
import numpy as np
from hinge129 import verify as hinge
from register_assembly import register_assembly

OUT = HERE/'exports'
GUIDE = OUT/'assembly-guide.json'
PRIOR = H/'carbon-rod-holders-r146-wire-clips/exports/assembly-guide.json'
PART = OUT/'XIAO_Rod_Holder-assembly.stl'
VIEWER = H/'carbon-rod-holders/assembly'
LABEL = 'R147 · XIAO lower edge'
CREDIT = 'GPT 6.3'
REVISION = 'R147'
END = 1.265
LEFT = -2.08
TIP = -2.48
SLIDE = OUT/"XIAO_Near_Keeper-assembly.stl"
LOW = 11.50
HIGH = 12.60


def wall():
    """The straight edge faces the board. Leave the battery pair a side entrance."""
    # The USB end is on the plate. Bring the centre rib to the underside
    # of the board first so the short bridge has two landings.
    hull = mf.Manifold.batch_hull
    foot = hull([h.box(.60,1.48,3.15,3.40,8.80,9.08),
                 h.box(-.88,2.02,1.,1.45,10.96,11.72),
                 h.box(LEFT, .05,1.,1.42,11.53,11.74)])
    brace = hull([h.box(-.7,1.8,1.2,1.45,11.04,11.74),
                  h.box(LEFT,2.05,-.82,.00,11.52,12.32)])
    front = h.box(LEFT,7.40,END-.13,END,11.54,12.55)
    beam = hull([front,h.box(LEFT,7.4,-.95,-.57,LOW,HIGH)])
    return beam+brace+foot


def lip():
    """The keeper closes the passage used by the battery pair, under the top leads."""
    from design122 import rounded
    bar = rounded(-6.64,TIP,-.98,END,11.65,12.65,.20)
    web = rounded(-6.64,-5.37,-.98,END,11.65,13.89,.20)
    return (bar + web).translate((0,0,-LIFT))


def mouth():
    # Keep the outer seat. Allow for the first 0.2 mm step under its inside corner.
    return h.box(-6.97,-5.1,-2.,1.545,10.7,13.56)


def under_wires(module):
    from copy import deepcopy
    lay,stage,ready=module['steps'][:3]
    unload,take=module['steps'][-2:]
    parked=stage['samples'][0]
    waypoints=[(-3.60,12,18,-16),(-3.60,12,0,-16),
               (-1.25,10,0,-16),(0,8,0,-16),(0,0,0,-16),(0,0,0,-12)]
    poses=[]
    for start,end in zip(waypoints,waypoints[1:]):
        a=np.array(start)
        b=np.array(end)
        count=int(np.ceil(max(abs(b-a)*[18.,4.,10.,8.])))
        for x,deg,z,y in np.linspace(a,b,count,endpoint=False):
            theta=np.deg2rad(deg)
            c,s=np.cos(theta),np.sin(theta)
            rotation=np.array([[c,0,-s],[0,1,0],[s,0,c]])
            origin=np.array([TIP,0.,12.65-LIFT])
            step=deepcopy(parked)
            step['keeper']=np.c_[rotation,origin+[x,y,z+LIFT]-rotation@origin].round(8).ravel().tolist()
            poses.append(step)
    poses.append(ready['samples'][0])
    for frame in lay['samples']+take['samples']:
        frame['keeper']=poses[0]['keeper']
    stage.update(samples=poses,duration=4.5,caption=(
        'Keep the battery pair below. Tilt the clip and slip its short lip under the top wires. '
        'Level the clip with all nine wires under the strap. Keep the splice clear.'))
    unload.update(samples=poses[::-1],duration=4.5,caption=(
        'Draw the clip clear. Tilt it slightly and slip the short lip out from under the loose wires.'))


def build():
    OUT.mkdir(exist_ok=True)
    doc = read(PRIOR)
    assert sha(PRIOR)==read(PRIOR.parent/'fit.json')['guide']
    source = (PRIOR.parent/doc['modules']['xiao']['actors']['holder']['file']).resolve(strict=True)
    old = load(source)
    clip=(PRIOR.parent/doc['modules']['xiao']['actors']['keeper']['file']).resolve(strict=True)
    keeper=(load(clip)+lip()).simplify(.00001)
    assert len(keeper.decompose())==1
    save(SLIDE,keeper)
    points=stl_vertices(SLIDE)
    flexed=(points+r101.rail_flex(points)).round(6).tolist()
    new = (old - mouth() + wall()).simplify(.00001)
    assert len(new.decompose())==1 and new.status()==mf.Error.NoError
    save(PART, new)
    m = load(PART)
    assert abs(m.volume()-new.volume())<.001
    before = doc['sources']['meshes_sha256']
    hashes, seen, replaced = {}, {}, []
    modules = list(doc['modules'].values())+[g['module'] for g in doc['gripTrials'] if 'module' in g]
    for mod in modules:
        for tag,actor in mod['actors'].items():
            for field in ('file','morphFile'):
                if field not in actor:
                    continue
                oldname = actor[field]
                file = (PRIOR.parent/oldname).resolve(strict=True)
                if oldname not in seen:
                    seen[oldname]=sha(file)
                    assert before[oldname]==seen[oldname], oldname
                if file==source:
                    file=PART
                    actor['label']='XIAO holder with lower edge support'
                    replaced.append(tag)
                if file==clip:
                    file=SLIDE
                    actor.update(label='XIAO slide with lower lip',morphGeometries=[dict(vertices=flexed)])
                rel=os.path.relpath(file,OUT)
                actor[field]=rel
                hashes[rel]=sha(file) if file in (PART,SLIDE) else before[oldname]
    assert before==seen and replaced.count('holder')>=2 and 'xiao_holder' in replaced
    doc.update(revision=REVISION,physical_fit_verified=False,
               sources=dict(parent_guide_sha256=sha(PRIOR),meshes_sha256=hashes))
    for key in ('xiao','xiao_latch'):
        doc['modules'][key]['status']=LABEL
    mod=doc['modules']['xiao']
    mod['steps'][0]['caption']=('Start with the USB end. Guide the two battery leads into the opening beside the lower stop. '
        'Lower the board onto its seats with the top wires over the stop.')
    under_wires(mod)
    GUIDE.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    print(sha(GUIDE), replaced, m.volume()-old.volume(), hinge(GUIDE))


def read(path):
    return json.loads(path.read_bytes())


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


if __name__ == '__main__':
    if sys.argv[1:]==['--register']:
        assert read(VIEWER/'catalog.json')['current'] in ('r146','r147')
        assert read(OUT/'fit.json')['guide']==sha(GUIDE)
        hinge(GUIDE)
        register_assembly(GUIDE,REVISION.lower(),LABEL,make_current=True,group_keys=True)
    else:
        build()
