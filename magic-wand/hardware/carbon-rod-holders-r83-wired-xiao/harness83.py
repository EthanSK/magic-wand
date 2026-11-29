"""Check the full connected-wire layout through board loading, keeper staging and the catch.

Each round span has two endpoints. Its hull over every extreme board translation
reserves intermediate positions. Between sampled rotations the stated chord bound
is added to the radius. The static tail is local; remote harness slack is physical.
"""
from itertools import product
from pathlib import Path
import json,sys
import numpy as np
import manifold3d as mf
from design83 import h,r25,HOLDER,KEEPER,OUT,FLOAT
from wiring83 import routes,tube

SIDE_PARK_X=32.
FLOATS=list(product([-.31,.31],[-.424,.371],[0.,.30]))
IDENTITY=np.eye(4)[:3]
GROUPS=('top_wiring','battery_wiring')

def load_poses():
    from plate83 import R82
    module=json.loads((R82/'assembly-guide.json').read_text())['modules']['xiao']
    first=next(s for s in module['steps'] if s['title']=='Lay In the Board')
    return [np.asarray(f['board']).reshape((3,4)) for f in first['samples']]

def swept(points,poses,include_float=True):
    # Reserve a circumscribed round wire of actual diameter 1.0 mm. The 12-sided
    # sphere's planar facets are inset; enlarge it to enclose the intended radius.
    # One extra 0.002 mm covers the maximum intersample rotation arc sagitta.
    radius=.502/.95
    sphere=mf.Manifold.sphere(radius,16)
    shifts=np.asarray(FLOATS if include_float else [(0.,0.,0.)])
    vertices=sphere.to_mesh().vert_properties[:,:3]
    pieces=[]
    for a,b in zip(points,points[1:]):
        ends=np.array([a,b])
        positions=np.vstack([ends@p[:,:3].T+p[:,3] for p in poses])
        centres=(positions[:,None,:]+shifts[None,:,:]).reshape((-1,3))
        # Minkowski sum of convex hulls, avoiding duplicate full-mesh copies per pose.
        corners=np.unique(np.round(centres,7),axis=0)
        if len(corners)>3:
            hull=mf.Manifold.hull_points(corners)
            if not hull.is_empty():corners=hull.to_mesh().vert_properties[:,:3]
        pieces.append(mf.Manifold.hull_points((corners[:,None,:]+vertices[None,:,:]).reshape((-1,3))))
    return h.union(pieces)

def all_envelopes(poses):
    return {key:h.union([swept(points,poses) for points in wires.values()]) for key,wires in zip(GROUPS,routes())}

def evaluate():
    holder=h.h22.read(OUT/f'{HOLDER}-assembly.stl')
    keeper=h.h22.read(OUT/f'{KEEPER}-assembly.stl')
    paths=r25.motions()
    mesh=h.mesh(keeper)
    loading=load_poses()
    installed=all_envelopes([IDENTITY]);lower=all_envelopes(loading)
    results={}
    for name,w in lower.items():
        results[name]={'board_loading_holder_overlap_mm3':round((holder^w).volume(),6),
                       'board_loading_holder_gap_mm':round(holder.min_gap(w,3.),4),
                       'board_loading_parked_keeper_overlap_mm3':round((keeper.translate((SIDE_PARK_X,-12,0))^w).volume(),6)}
    selected={}
    for path,poses in paths.items():
        for y,blend in poses:
            key=(round(y,6),round(blend,6))
            selected[key]=None
    drift=0.
    for group,w in installed.items():
        maxhit=0.;worstgap=5.;bad=None
        for y,blend in selected:
            k=r25.deformed(mesh,blend,r25.lift).translate((0,y,0))
            vol=max(0.,(k^w).volume())
            if vol>maxhit:maxhit,bad=vol,[y,blend]
            worstgap=min(worstgap,k.min_gap(w,2.))
        side=keeper.translate((0,-12,0))
        # The side-loaded keeper is nonconvex. Translate it in 0.1 mm steps.
        # Bound continuous travel by half the step on its measured minimum gap.
        side_gap=min(side.translate((float(x),0,0)).min_gap(w,2.) for x in np.linspace(0,SIDE_PARK_X,321))
        results[group].update(keeper_poses=len(selected),all_keepers_overlap_mm3=round(maxhit,5),
                    worst_pose=bad,all_keepers_min_gap_mm=round(worstgap,4),side_entry_min_gap_lower_bound_mm=round(max(0.,side_gap-.05),4))
    # Cover wire-to-wire insulation, the board's raised stock parts, and rod.
    from design83 import h17
    wires={name:tube(p,.5) for rr in routes() for name,p in rr.items()}
    wire_crossings={}
    for i,(n,a) in enumerate(wires.items()):
        for m,b in list(wires.items())[i+1:]:
            hit=(a^b).volume()
            if hit>.0001:wire_crossings[f'{n}/{m}']=round(hit,5)
    comps={n:h17.component_box(n) for n in h17.XO['components']}
    components={n:round(max((w^c).volume() for w in wires.values()),5) for n,c in comps.items()}
    rod=mf.Manifold.cylinder(110.,4.,4.,64).rotate((-90,0,0)).translate((0,-45,0))
    report=dict(board_guide_poses=len(loading),wire_diameter_mm=1.,nominal_top_pad_branches=9,nominal_battery_leads=2,
                all_board_float_extremes=FLOATS,side_park_x_mm=SIDE_PARK_X,groups=results,
                wire_to_wire_overlap_mm3=wire_crossings,wire_to_components_max_overlap_mm3=components,
                wire_to_rod_loading_overlap_mm3={n:round((w^rod).volume(),6) for n,w in lower.items()})
    return report

if __name__=='__main__':
    report=evaluate()
    Path(sys.argv[1]).write_text(json.dumps(report,indent=2)+'\n')
    print(report,flush=True)
