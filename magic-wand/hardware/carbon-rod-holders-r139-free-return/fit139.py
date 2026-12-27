"""Check R139 after export, including sticky-thumb return and off-axis tilt. GPT-6.3 Astra."""
from itertools import product
import numpy as np
import trimesh

from design139 import H, OUT, NEW, PRIOR, CHANGES, GAP, original, read, sha
from design137 import Scene, PIVOT, box, BED, ROOF, END, FRONT, BACK
from design136 import rotate_up
from fit136 import installed, save, verify, first_lift_extended
from fit137 import pack, mass_zones, delta
from offaxis111 import tilt
from guide137 import CLICK


def sources():
    """Reject a preview that differs from the released stack or drops a grip. GPT-6.3 Astra."""
    doc,prior=read(NEW),read(PRIOR)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    assert read(PRIOR.parent/'fit.json')['guide']==sha(PRIOR)
    assert doc['physical_fit_verified'] is False
    assert doc['print_components']['keys']==prior['print_components']['keys']
    assert len(doc['gripTrials'])==len(prior['gripTrials'])
    for path,h in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/path)==h,path
    for name,m in doc['modules'].items():
        assert m['actors'].keys()==prior['modules'][name]['actors'].keys()
        for k,a in m['actors'].items():
            if 'file' in a:
                target=CHANGES['cap'] if k=='cap' else (PRIOR.parent/prior['modules'][name]['actors'][k]['file']).resolve()
                assert (OUT/a['file']).resolve()==target
        assert all(set(f)-{'morphs'}<=set(m['actors']) for step in m['steps'] for f in step['samples'])
    for label in ('press','pin_hinge','dfr'):
        def frames(guide):
            return next(s['samples'] for s in guide['modules'][label]['steps'] if s['title']==CLICK)
        for a,b,c in zip(frames(doc),frames(prior),doc['modules']['press']['steps'][0]['samples'],strict=True):
            assert all(a[k]==c[k] for k in ('cap','sensor','plunger','hinge_pin','pin_clip','carrier'))
            if b['cap'][6]<=0:
                assert a==b
    mesh=trimesh.load_mesh(CHANGES['cap'])
    assert mesh.is_volume and mesh.is_watertight and len(mesh.split(only_watertight=False))==1
    return verify(NEW)


def travel(path):
    """Report lift at the actual thumb, top black area and click. GPT-6.3 Astra."""
    press=Scene(path,'pin_hinge').mod['steps'][17]
    assert press['title']==CLICK
    poses=[np.array(f['cap']).reshape(3,4) for f in press['samples']]
    result={}
    for label,y in [('low',-7.44),('click',-3.82),('middle',9.),('black',20.),('upper',24.)]:
        dz=[float((m@np.array((0.,y,20.9,1.)))[2]-20.9) for m in poses]
        assert abs(dz[0])+abs(dz[-1])<.0001 and min(dz)<0<max(dz)
        result[label]=[round(min(dz),4),round(max(dz),4)]
    return result


def returns(old,new):
    """Use the old slide travel as a reference, not a license to change the click. GPT-6.3 Astra."""
    check=box((-15.,26.,16.7),(15.,42.,27.))
    stops=new['carrier']^check
    before=old['cap']
    cap=new['cap']
    difference=before-cap
    assert (cap-before).volume()<.001
    pieces=[p for p in difference.decompose() if p.volume()>.001]
    print("Changed areas",[(p.volume(),p.bounding_box()) for p in pieces],flush=True)
    assert len(pieces)==2
    for sign in [-1.,1.]:
        affected=before^box((min(7.*sign,11.4*sign),27.85,16.9),(max(7.*sign,11.4*sign),30.31,19.5))
        v=(affected-cap).volume()
        assert 1.<v<2.0 and abs(v*2-difference.volume())<.001,(v,difference.volume())
    # A re-exported triangle can leave zero-thickness seams extending
    # beyond the cut. Bound the solid loss outside both masks by volume.
    mask=box((-11.31,27.88,16.9),(11.31,30.31,19.351))
    assert (difference-mask).volume()<.001
    assert delta(cap^box((-14,25,19.351),(14,31,21)),before^box((-14,25,19.351),(14,31,21)))<.001
    assert abs(cap.min_gap(stops,1.)-GAP)<.001
    assert delta(before^box((-14,-11,8),(14,27.8,22)),cap^box((-14,-11,8),(14,27.8,22)))<.001
    # Compare every fitted vertex and triangle directly. Subtracting a mesh
    # from a second coincident import can invent slivers at its coplanar faces.
    fixed_a,fixed_b=old['carrier'].to_mesh(),new['carrier'].to_mesh()
    assert np.array_equal(fixed_a.vert_properties,fixed_b.vert_properties)
    assert np.array_equal(fixed_a.tri_verts,fixed_b.tri_verts)
    motion=read(OUT/'motion.json')
    assert motion['guide']==sha(NEW)
    angle=motion['lift']['stops'][0]['angle_deg']
    assert min(i['contact_mm3'] for i in motion['lift']['stops'])>.1
    # Independent upper and lower bounds on print and hinge position. +Y and
    # +Z both close the gap. A shift of .15 on each axis is .212 along the
    # normal. Roll is about the actuator and yaw about the pin. Add a second,
    # separate .08 mm normal allowance for opposing printed faces.
    cases=[]
    pivot=np.array([0.,*PIVOT])
    for roll,yaw,dy,dz in product([-.35,.35],[-.12,.12],[-.15,.15],[-.15,.15]):
        def displaced(body):
            return body.transform(tilt(np.array([.4,-3.82,18.35]),roll,0.)).transform(tilt(pivot,0.,yaw)).translate((0.,dy,dz))
        inclined=displaced(cap)
        gap=inclined.min_gap(stops,1.)
        # Method is intentionally a stack-up stress test, not a simulation
        # of possible loaded pin positions or of the spring force.
        cases.append(dict(roll=roll,yaw=yaw,dy=dy,dz=dz,old_mm=round(displaced(before).min_gap(stops,1.),5),
                          new_mm=round(gap,5),reserve_mm=round(gap-.08,5),
                          board_mm=round(displaced(new['sensor']).min_gap(stops,1.),5)))
    print('Return',min(c['old_mm'] for c in cases),min(c['new_mm'] for c in cases),flush=True)
    assert min(c['reserve_mm'] for c in cases)>.025 and min(c['board_mm'] for c in cases)>.22
    # Bound lift in both directions with an independently shifted stop.
    # Evaluate actual catch overlap before any board or cell contact.
    bounds=[]
    cell=box((END,FRONT,BED),(15.4,BACK,ROOF))
    for dz in [-.20,0.,.20]:
        fixed=stops.translate((0,0,dz))
        limit=first_lift_extended(cap,fixed)
        m=rotate_up(limit)[:3]
        hit=(cap.transform(rotate_up(limit+.22)[:3])^fixed).volume()
        board=new['sensor'].transform(m)
        data=dict(height_error_mm=dz,stop_deg=round(limit,4),
                  board_to_rail_mm=round(board.min_gap(fixed,1.),4),engagement_mm3=round(hit,5),
                  board_to_pack_mm=round(board.min_gap(cell,2.),4),
                  heel_to_pack_mm=round(cap.transform(m).min_gap(cell,2.),4))
        print('Stop',data,flush=True)
        assert 1.<limit<3. and hit>.05
        assert data['board_to_rail_mm']>.06 and min(data['board_to_pack_mm'],data['heel_to_pack_mm'])>.45
        bounds.append(data)
    older=next(H.glob('carbon-rod-holders-r123-*/exports/assembly-guide.json'))
    strokes={name:travel(path) for name,path in [('R123',older),('R137',PRIOR),('R139',NEW)]}
    for label in strokes['R139']:
        old_lift=strokes['R123'][label][1]
        assert strokes['R137'][label][1]<strokes['R139'][label][1]<old_lift+.001
        assert strokes['R137'][label][0]==strokes['R139'][label][0]
    print(strokes,flush=True)
    return dict(strokes_mm_down_up=strokes,closure_cases=cases,normal_face_allowance_mm=.08,
                heel_contact_angle_deg=angle,stops=bounds,clearance_mm=GAP,
                removed_mm3=round(difference.volume(),4),no_contact_in_downstroke=True)


def fit():
    """Bind release, pack, assembly, mass and locked dimensions to the guide. GPT-6.3 Astra."""
    result=dict(guide=sha(NEW),physical_fit_verified=False,hinge_mm=sources())
    old,new=installed(PRIOR),installed(NEW)
    result['return']=returns(old,new)
    result['battery']=pack(new,NEW)
    result['solid_mass_g']=mass_zones(new)
    result['motion']=sha(OUT/'motion.json')
    save(OUT/'fit.json',result)
    print('Verified',sha(NEW),flush=True)


if __name__=='__main__':
    fit()
