"""Check both native passes in installed coordinates, then package the verified toolpaths."""
from pathlib import Path
import sys
import numpy as np
from plate133 import SOURCE,PLATE,LAYOUT,KIT,TIES
from design133 import NEW,CELL,PRIOR_CELL,read,sha
from audit132 import paired_studs,clip_check
from check_combined131 import verify
from audit129 import sections,holder,radius,two,RISE
from design111 import PIVOT


def inspect_holder(p,kind):
    x,y,z,r=p.T
    result=holder(p,kind,{0:0,2:0},CELL)
    # The bearing and lift-stop stay in exactly the long-hinge position.
    dy=y-PIVOT[0]
    effective=np.hypot(dy,np.maximum(0.,abs(z-PIVOT[1])-r+.1))-.1
    pin=effective[(abs(x)>8.9)&(abs(x)<11.3)]
    if len(pin):
        result['bearing_radius_mm']=round(float(pin.min()),4)
        assert pin.min()>1.50,result
    slot=(abs(x)<13.4)&(abs(x)>11.1)&(y>28.2)&(y<30.6)&(z>11.5)&(z<12.25)
    result['slide_core']=int(slot.sum())
    result['stop_radius']=radius(p,(two.STOP[0],two.STOP[1]+RISE),abs(z-CELL[2])<3.28)
    # Include the full right-side entry as well as the installed pouch.
    entry=(x>CELL[0]-13.5-r)&(abs(y-CELL[1])<6.0)&(abs(z-CELL[2])<1.95+r)
    result['cell_path']=int(entry.sum())
    print(kind,result,flush=True)
    assert not result['battery'] and not result['cell_path'] and result['stop_radius']>.71
    if kind!='brim':
        assert not result['slide_core']
    if kind=='support':
        assert not ((abs(x)<11.)&(y>26.)&(z>8.)).any()
        windows=(abs(x)>9.2-r)&(abs(x)<13.4+r)&(y>33.)&(y<41.)&(z>10.4-r)&(z<15.7+r)
        pockets=(abs(x)>9.-r)&(abs(x)<17.2+r)&(y>27.1)&(z>20.6-r)
        assert not (windows|pockets).any()
        result['rail_support_samples']=int((windows|pockets).sum())
    return result


def to_parent(p):
    local=p.copy()
    local[:,2]=PRIOR_CELL[2]-(p[:,2]-CELL[2])
    return local


def inspect(*args,**kw):
    return sections(*args,inspect_holder=inspect_holder,stop_to_r129=to_parent,**kw)


def run(work):
    frame=read(LAYOUT.with_suffix('.frame.json'))
    parent=read(SOURCE.with_suffix('.frame.json'))
    assert frame['parent_layout_sha256']==sha(SOURCE)
    changed={k for k,v in frame['parts'].items() if v['source_sha256']!=parent['parts'][k]['source_sha256']}
    assert changed=={'Long_Hinge_Holder','Cell_Stop'}
    verify(work,plate=PLATE,kit=KIT,inspect_clip=clip_check,assembly=NEW,
           stud_check=paired_studs,ties=TIES,sections=inspect)


if __name__=='__main__':
    run(Path(sys.argv[1]))
