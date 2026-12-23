"""Offline gold PETG kit for both lower keys and the DFRobot pivot."""
import sys
from pathlib import Path
from guide127 import OUT, PARTS, cad, PRIOR
from design126 import Scene, box, read
from plate126 import layout, UP, DOWN, pair, reslice, add_modifiers
from mass126 import weigh

PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R127-Two-Keys-DFRobot-A1-mini-PETG-print-only.3mf'
NAMES=list(PARTS)
CAP_FACE=[[1,0,0],[0,-1,0],[0,0,-1]]
POSES=[(90,103,UP),(45,149,DOWN),(80,149,DOWN),
       (129,77,CAP_FACE),(147,78,CAP_FACE),(107,43,DOWN),(143,131,DOWN)]
ORDER=[(name,key,*pose) for (name,key),pose in zip(PARTS.items(),POSES,strict=True)]


def compose(folder=PLATE,directory=OUT):
    sources=meshes(directory)
    previous=read(PRIOR.parent/'plate/layout.frame.json')['parts']
    panels={k:previous[k]['adhesion_panel'] for k in NAMES if k.startswith('DFR_Clip_')}
    return layout(folder,ORDER,'R127 two keys and DFRobot',fittings,sources,panels)


def meshes(directory):
    actors=Scene(PRIOR,'pin_hinge').mod['actors']
    return {k:directory/cad.FILES[k] if k in cad.FILES else PRIOR.parent/actors[k]['file']
            for k in PARTS.values()}


def fittings(name,top,resources,parent,obj):
    panel=name.startswith('DFR_Clip_')
    holder=name==NAMES[0]
    pair.put(obj,'brim_type','no_brim' if panel else 'outer_only')
    pair.put(obj,'brim_object_gap','0')
    pair.put(obj,'brim_width','10' if holder else '4')
    pair.put(obj,'wall_generator','arachne')
    pair.put(obj,'enable_support','1' if holder else '0')
    if holder:
        pair.put(obj,'support_type','normal(manual)')
        # Open backs of the wings, finger guards and two tee posts.
        # Leave the two rings, cell, OP1 plug, cap channels and Choc wells free.
        regions={'Left return':box((-24,-2.45,top-21.),(-7.,2.1,top-10.)),
                 'Right return':box((12.,-1.0,top-20.),(26.,5.9,top-10.)),
                 'Left shoulder':box((-31.,8.10,top-18.1),(-15.7,11.1,top-9.1)),
                 'Right shoulder':box((17.5,8.10,top-18.1),(31.,11.1,top-9.1))}
        # The tops of both posts would start with a four millimetre
        # cantilever. Back the first line from outside the cap slot.
        for side,sign in [('Left',-1),('Right',1)]:
            x=sign*cad.CX
            regions[side+' post']=box((x-1.05,cad.SEAT+.10,top-cad.CY-2.2),
                                       (x+1.05,cad.FACE+cad.END+.08,top-cad.CY-1.1))
        add_modifiers(resources,parent,obj,regions,2000,'support_enforcer')


if __name__=='__main__':
    work=Path(sys.argv[1])
    if '--mass' in sys.argv:
        from kit111 import save
        save(OUT/'mass.json',weigh(work/'r127',ORDER,meshes(OUT)))
    else:
        primary=reslice(compose(),work/'primary')
        reslice(primary,work/'reopened')
