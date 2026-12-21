"""Level departure from the finger rest, lower guide relief and a supported oval."""
import json
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
H = HERE.parent
sys.path.insert(0,str(H/'carbon-rod-holders-r117-braced-carrier'))
import design117 as old
from design117 import (M, mf, box, read, sha, solid, r110, r108, Scene, derive,
                       post, design115, register_assembly, DONOR)
from kit111 import NAMES as ALL

NAMES = ALL[:ALL.index('XIAO_Rod_Holder')]
assert len(NAMES)==11 and not any(n.startswith('XIAO') for n in NAMES)
GUIDE = old.OUT/'assembly-guide.json'
NEW = OUT/'assembly-guide.json'
FILES = {k: old.FILES[k] for k in ('carrier','cap')}
LABEL = 'R118 · Oval switch pad and level finger rest'


def arm():
    # Leave the rest level. Ease up towards the fixed rail once beyond
    # the finger. Finish the rise before turning across the end of the cell.
    ball = M.sphere(1.,32)
    path = [(-20.4,10.20,.88)]
    for t in np.linspace(0.,1.,28):
        blend = t*t*(3.-2.*t)
        path.append((-17.25+5.75*t,10.20+.20*t**3,.88-1.83*blend))
    bend = [path[-1],(-8.65,10.70,-.95),(-8.25,14.32,-.95),(-8.25,17.45,-.95)]
    for t in np.linspace(0.,1.,23)[1:]:
        path.append(np.array([(1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3])@bend)
    nodes = [ball.scale((1.32,)*3).translate(p) for p in path]
    for y,z,r in [(18.55,-.88,1.28),(19.65,-.45,.99),(20.40,-.115,.675),(20.85,-.115,.675)]:
        nodes.append(ball.scale((1.32,.42,r)).translate((-8.25,y,z)))
    return M.batch_boolean([M.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])],mf.OpType.Add)


def lower_guide():
    # The little bump below the rounded PCB end. Trim to below the board
    # plane outside the flange. Leave the actual three solder reliefs open.
    return post.b.to_world(box((-2.60,-13.15,10.02),(-1.10,-9.72,11.40)))


def journal():
    # Match the connector-end post's curved bearing and its entry tapers.
    # Intersect with the original carrier pocket to leave the end of the
    # spring and the circular flange untouched.
    x,y = post.EYES[0]
    a,b = post.EYES[1]
    delta = np.asarray(post.b.board_matrix())[:,:3] @ [x-a,y-b,0.]
    return old.grip().translate(tuple(delta))


def pad():
    # The full early footprint at button height also reaches the stationary
    # switch case. Spread the oval above it, keeping the working tip centred
    # over the moving button at full stroke. Print from the wide end.
    def row(z,rx,ry):
        return M.cylinder(.03,1.,1.,80).scale((rx,ry,1.)).translate((-.03,.096,z))
    oval = M.batch_hull([row(18.57,2.14,1.39),row(18.86,2.58,1.79),row(18.96,2.58,1.79)])
    neck = M.batch_hull([row(18.48,1.14,.36),row(18.59,2.14,1.39)])
    return post.b.to_world(oval+neck)


def build():
    OUT.mkdir(exist_ok=True)
    doc = read(GUIDE)
    deck = design115.carrier(arm())+old.spring_back(0)+old.spring_back(1)+old.grip()+old.bank()
    before = {k:r108.load(GUIDE.parent/f) for k,f in FILES.items()}
    edits = {'carrier':(deck-lower_guide())+journal(),'cap':before['cap']+pad()}
    paths,stats = {},{}
    for k,item in edits.items():
        dest=OUT/FILES[k]
        new=solid(item)
        r110.tight(k,new)
        assert len(new.decompose())==1
        r108.save(dest,new)
        paths[k]=dest
        stats[k]=dict(before_mm3=round(before[k].volume(),4),after_mm3=round(new.volume(),4),
                      added_mm3=round(new.volume()-before[k].volume(),4),sha256=sha(dest))
        print(k,stats[k],flush=True)
    guide = derive(GUIDE,OUT,'R118',paths,{'keys':NAMES,'xiao':[]})
    for name,view in guide['modules'].items():
        if name!='xiao' and view.get('status')==doc['modules']['pin_hinge']['status']:
            view['status']=LABEL
    NEW.write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')
    report=dict(parts=stats,guide=sha(NEW),physical_fit_verified=False)
    (OUT/'design118.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    build()
