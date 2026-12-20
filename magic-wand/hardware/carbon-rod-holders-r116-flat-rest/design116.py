"""R116. A flush finger rest returning directly to the deck below the pack."""
from pathlib import Path
import json
import sys
import numpy as np
HERE=Path(__file__).resolve().parent
OUT=HERE/'exports'
sys.path.insert(0,str(HERE.parent/'carbon-rod-holders-r115-deck-return'))
import design115 as previous
from design115 import M, mf, box, solid, Scene, r108, r110, read, sha, derive

GUIDE=previous.OUT/'assembly-guide.json'
LABEL='R116 · Flat finger rest below the battery'
ROOT=(-11.85,10.35)
RADIUS=1.32


def arm():
    # Match the tangent at the other hand's fork. The finger bears on
    # a full round rail whose outside never rises above that surface.
    # Keep the whole turn on the click side of the pack end. The pack
    # leaves by the same opening it came in through.
    x,y=ROOT
    t=np.linspace(0.,1.,33)[:,None]
    bezier=np.hstack(((1-t)**3,3*(1-t)**2*t,3*(1-t)*t*t,t**3))
    control=[(-20.4,10.20,.88),(-13.45,10.20,.88),(x,y,1.23),(x,y,8.77)]
    bead=M.sphere(RADIUS,32)
    nodes=[bead.translate(point) for point in bezier@control]
    return M.batch_boolean([M.batch_hull([s,f]) for s,f in zip(nodes,nodes[1:])],mf.OpType.Add)


def assembly(path):
    src=read(GUIDE)
    doc=derive(GUIDE,OUT,'R116',{'carrier':path},src['print_components'])
    for view in doc['modules'].values():
        if view.get('status')==src['modules']['pin_hinge']['status']:
            view['status']=LABEL
    # Approach over the rail before sliding the wired socket into the
    # upper seat. Keep the socket orientation and final push unchanged.
    steps=doc['modules']['key']['steps']
    previous.route(steps,3,'socket_3',[(0,(-25.,20.75,-1.8)),(9,(-25.,20.75,5.2)),
                                       (12,(-22.,20.75,7.40)),(18,(-22.,17.95,7.40)),
                                       (20,(-22.,17.95,7.92))])
    return doc


def build():
    OUT.mkdir(exist_ok=True)
    old=Scene(GUIDE,'key').part('carrier')
    body=solid(previous.carrier(arm()))
    r110.tight('carrier',body)
    assert len(body.decompose())==1
    path=OUT/'key-carrier.stl'
    r108.save(path,body)
    export_guide(path,detail=dict(before_mm3=round(old.volume(),3),after_mm3=round(body.volume(),3),sha256=sha(path)))


def export_guide(path,detail):
    assert detail['sha256']==sha(path)
    guide=OUT/'assembly-guide.json'
    guide.write_text(json.dumps(assembly(path),separators=(',',':'),allow_nan=False)+'\n')
    report=dict(parts=dict(carrier=detail),guide=sha(guide),physical_fit_verified=False)
    (OUT/'design116.json').write_text(json.dumps(report,indent=2)+'\n')
    print(report,flush=True)


if __name__=='__main__':
    build()
