"""R114. Return the finger rest to the toe of the fixed inner battery rail."""
import json
from pathlib import Path
import sys
import numpy as np

HERE=Path(__file__).resolve().parent
OUT=HERE/'exports'
sys.path.insert(0,str(HERE.parent/'carbon-rod-holders-r113-matched-guard'))
from design113 import OUT as PRIOR, M, mf, box, solid, r108, r110, derive, sha, read, guard

GUIDE=PRIOR/'assembly-guide.json'
LABEL='R114 · Finger rest up to the battery rail'


def arm():
    # The finger guard must clear the wrapper as the cell slides along Y.
    # Leave the crown on its original tangent. Round the corner OUTSIDE the
    # pouch, then blend into the fixed rail's 1.60 mm lip, before its spring.
    arc=[(-20.4,10.20,.88),(-17.75,10.20,.88),(-17.25,10.20,-.95),(-14.5,10.55,-.95)]
    turn=[arc[-1],(-9.,11.25,-.95),(-8.25,14.4,-.95),(-8.25,17.45,-.95)]
    t=np.linspace(0,1,21)[:,None]
    weights=np.hstack(((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3))
    ball=M.sphere(1.,32)
    nodes=[ball.scale((1.32,)*3).translate(p)
           for p in np.vstack((weights@arc,(weights@turn)[1:]))]
    # Profiles have a short axial radius to start within the existing lip
    # instead of introducing a ledge or altering the sliding face.
    for y,z,r in [(18.55,-.88,1.28),(19.65,-.45,.99),(20.40,-.115,.675),(20.85,-.115,.675)]:
        nodes.append(ball.scale((1.32,.42,r)).translate((-8.25,y,z)))
    return M.batch_boolean([M.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])],mf.OpType.Add)


def assembly(path):
    data=read(GUIDE)
    doc=derive(GUIDE,OUT,'R114',{'carrier':path},data['print_components'])
    for view in doc['modules'].values():
        if view.get('status')==data['modules']['pin_hinge']['status']:
            view['status']=LABEL
    return doc


def build():
    OUT.mkdir(exist_ok=True)
    old=r108.load(PRIOR/'key-carrier.stl')
    # Build the unchanged fork from the same source as R113. The little
    # landing on the deck must go away when the arm reaches the rail.
    from design113 import PRIOR as DECK
    body=solid(guard(r108.load(DECK/'key-carrier.stl'),arm()))
    r110.tight('carrier',body)
    assert len(body.decompose())==1
    path=OUT/'key-carrier.stl'
    r108.save(path,body)
    guide=OUT/'assembly-guide.json'
    guide.write_text(json.dumps(assembly(path),separators=(',',':'),allow_nan=False)+'\n')
    details=dict(before_mm3=round(old.volume(),3),after_mm3=round(body.volume(),3),sha256=sha(path))
    report=dict(parts=dict(carrier=details),guide=sha(guide),physical_fit_verified=False)
    (OUT/'design114.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    build()
