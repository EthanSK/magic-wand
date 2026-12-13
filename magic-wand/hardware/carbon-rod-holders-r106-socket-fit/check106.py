"""Measure the candidate carrier independently against the actual guide and PETG slice."""
import json
import sys
import numpy as np
from review106 import OUT, PRIOR, sha, Path
from check103 import solid, overlap, mf
from paths106 import sockets
from shapely.geometry import Polygon, Point


def box(bounds):
    lo,hi=np.array(bounds[:3]),np.array(bounds[3:])
    return mf.Manifold.cube(tuple(hi-lo)).translate(tuple(lo))


def shaped(mesh,z):
    regions=[Polygon(loop).buffer(0) for loop in mesh.slice(z).to_polygons()]
    p=Polygon()
    for region in regions:
        p=p.symmetric_difference(region)
    return p


def distance_map(shape):
    # Use the actual section rather than a circle based on the old cutter.
    plane=shaped(shape,7.84)
    return {name:round(plane.distance(Point(xy))-1.45,4) for name,xy in sockets()}


def positions(module,name,stage):
    poses=[np.array(s[name]).reshape(3,4) for s in module['steps'][stage]['samples']]
    for i,pos in enumerate(poses):
        if i and name.startswith('socket_') and np.allclose(poses[-1][:2,:],pos[:2,:]):
            # Refine the last vertical press to 0.05 mm or better. Removal
            # reverses this path, no sideways levering against the pins.
            before=poses[i-1]
            n=int(np.ceil(np.linalg.norm(pos[:,3]-before[:,3])/.05))
            for f in range(1,n):
                yield before+(pos-before)*f/n
        yield pos


def path_evidence(guide,added):
    routes={}
    for k,stage in [(0,1),(2,2),(3,3),(4,3)]:
        for name,step in ((f'socket_{k}',stage),(f'switch_{k}',5)):
            actor=solid(OUT/guide['actors'][name]['file'])
            poses=list(positions(guide,name,step))
            contact=0
            push=0
            early=0
            for pose in poses:
                placed=actor.transform(pose.tolist())
                value=overlap(placed,added)
                if not np.allclose(pose[:2],poses[-1][:2]):early=max(early,value)
                else:push=max(push,value)
            if name.startswith('socket_'):
                # The separate terminal meshes sit either side of the much
                # larger black body. No press fit on electrical hardware.
                pieces=sorted(actor.decompose(),key=lambda a:-a.volume())
                assert len(pieces)==3
                pins=pieces[1]+pieces[2]
                contact=max(overlap(pins.transform(p.tolist()),added) for p in poses)
            assert max(contact,early)<.0001,(name,contact,early)
            if name.startswith('switch_'):assert push<.0001
            routes[name]=dict(poses=len(poses),side_overlap_mm3=early,
                max_axial_overlap_mm3=push,terminal_overlap_mm3=contact,
                seated_overlap_mm3=overlap(actor.transform(poses[-1].tolist()),added))
    bat=solid(OUT/guide['actors']['battery']['file'])
    fit=[overlap(bat.transform(p.tolist()),added) for p in positions(guide,'battery',6)]
    assert len(fit) and max(fit)<.0001
    routes['battery']=dict(poses=len(fit),overlap_mm3=max(fit))
    return routes


def measure():
    guide=json.loads((OUT/'assembly-guide.json').read_text())
    for mesh,digest in guide['sources']['meshes_sha256'].items():
        assert sha(OUT/mesh)==digest
    key=guide['modules']['key']
    original=solid(PRIOR/'key-carrier.stl')
    trial=solid(OUT/'key-carrier.stl')
    assert len(trial.decompose())==1 and np.allclose(trial.bounding_box(),original.bounding_box(),atol=.0001)
    regions=mf.Manifold.batch_boolean(
        [box((x-2.37,y-2.37,7.29,x+2.37,y+2.37,8.88)) for _,(x,y) in sockets()],mf.OpType.Add)
    old,new=original^regions,trial^regions
    delta=trial.volume()-original.volume()
    assert abs((new.volume()-old.volume())-delta)<.003
    added=new-old
    # Coincident facets can contribute tiny signed volumes in a mesh difference.
    removed = (old-new).volume()
    assert abs(removed) < .0001 and 3.29 < delta < 3.30
    print('changes mm3',delta,added.volume(),removed,flush=True)
    report={'carrier_sha256':sha(OUT/'key-carrier.stl'),'base_sha256':sha(PRIOR/'key-carrier.stl'),
            'guide_sha256':sha(OUT/'assembly-guide.json'),'tested_on_hardware':False,
            'volume_change_mm3':round(delta,5),'local_additions_mm3':round(added.volume(),5),
            'local_removals_mm3':round(max(0., removed),5),
            'radial_gap_at_z7p84_mm':{'R105':distance_map(original),'R106':distance_map(trial)}}
    report['approach']=path_evidence(key,added)
    print(report['radial_gap_at_z7p84_mm'], report['approach'],flush=True)
    return report


if __name__=='__main__':
    output=Path(sys.argv[1])
    frame=json.loads((output/'layout.frame.json').read_text())
    src=sha(OUT/'key-carrier.stl')
    assert frame['parts']['Key_Carrier']['source_sha256']==src
    assert frame['layout_sha256']==sha(output/'layout.3mf')
    design=json.loads((OUT/'design106.json').read_text())
    assert design['written']['key-carrier.stl']['sha256']==src
    assert len(design['ribs'])==24 and all(s['made'] for s in design['ribs'])
    assert design['source_sha256']['design106.py']==sha(OUT.parent/'design106.py')
    record=measure()
    for rev in ('R105','R106'):
        record[rev]=json.loads((output/f'{rev}-paths.json').read_text())
    record['review_layout_sha256']=sha(output/'layout.3mf')
    assert record['R106']['program_sha256']==sha(output/'review.gcode')
    receipt=json.loads((output/'review.native.json').read_text())
    assert receipt['gcode_sha256']==record['R106']['program_sha256']
    assert len(receipt['plates'])==1 and not receipt['return_code'] and not receipt['plates'][0]['warning_message']
    for name,_ in sockets():
        old=record['R105']['collars'][name]
        fresh=record['R106']['collars'][name]
        assert old['minimum_radial_gap_mm']>0
        assert old['gap_per_rib_mm'].keys() == fresh['gap_per_rib_mm'].keys()
        assert all(-.12 < gap < 0 for gap in fresh['gap_per_rib_mm'].values()), name
        assert -.12<fresh['minimum_radial_gap_mm']<0 and fresh['layers_close_to_collar']>=2, (name, fresh)
    assert not record['R106']['attachment']['unbacked']
    record['release_ready']=False
    (OUT/'fit.json').write_text(json.dumps(record,indent=2,allow_nan=False)+'\n')
