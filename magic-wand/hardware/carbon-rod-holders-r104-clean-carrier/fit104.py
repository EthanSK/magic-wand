"""Measure the new solid against the complete socket, board and battery routes in the guide."""
from pathlib import Path
import numpy as np
from plate104 import OUT, write_json
from guide104 import CARRIER
from check103 import GUIDE, modules, solid, actor, gap, overlap, d
import trimesh


def bounds_intersect(a,b):
    return all(a[i+3]>b[i] and a[i]<b[i+3] for i in range(3))


def route(additions, module, name, indices):
    # Only newly added material can make a previously free route narrower.
    raw=solid(GUIDE.parent/module['actors'][name]['file'])
    limits=additions.bounding_box()
    poses=set()
    for i in indices:
        for sample in module['steps'][i]['samples']:
            if name in sample:
                poses.add(tuple(sample[name][:12]))
    worst=0
    for pose in poses:
        item=raw.transform(np.asarray(pose).reshape(3,4).tolist())
        if bounds_intersect(limits,item.bounding_box()):
            worst=max(worst,overlap(item,additions))
    return [len(poses),worst]


def check():
    carrier, release=(solid(OUT/f) for f in CARRIER)
    original=actor('carrier')
    # Use component sets, not just whole-model volume. The release mesh is a
    # point-for-point animation target of the same physical carrier.
    a,b=[trimesh.load_mesh(OUT/f,process=False) for f in CARRIER]
    displacement=np.linalg.norm(a.vertices-b.vertices,axis=1)
    assert np.array_equal(a.faces,b.faces) and displacement.max()>.1
    print('morph',displacement.max(),len(carrier.decompose()),len(release.decompose()),flush=True)
    # Restrict booleans to the interface. Large coincident triangulated
    # patches elsewhere create zero-volume shards on subtraction.
    area=(d.b.box(-14,-11,-9.3,26,7.24,11.25)+d.b.box(-29,-11,-9,-8,10.5,11.5)
          +d.b.box(-11.5,12,-8.5,26,10.7,11.25)+d.b.box(-14,14,26,35,7.2,16.6))
    left=carrier^area
    right=original^area
    added=left-right
    report={'max_release_mm':round(float(displacement.max()),4),
            'volumes_mm3':{'R102':original.volume(),'R104':carrier.volume()}}
    print(report,flush=True)
    # The old through slit was right of the lower-left switch. Check both skins and the whole wall.
    plug=d.b.box(-11.90,-11.65,-6.4,8.3,7.4,10.98)+d.b.box(-11.90,-11.65,-8.15,-6.39,8.8,10.98)
    # A shallow pocket below this face must remain open to the lower-left solder tab.
    plug -= d.b.box(-12.2,-11.4,1.95,5.35,7,8.70)
    report['old_open_mm3']=round((plug-original).volume(),5)
    report['new_open_mm3']=round((plug-carrier).volume(),5)
    print('slit',report['old_open_mm3'],report['new_open_mm3'],flush=True)
    checks={}
    for module, seq in [('key',{'socket_0':[1],'socket_2':[2],'socket_3':[3],'socket_4':[3],
                                **{f'switch_{k}':[5] for k in (0,2,3,4)},'battery':[6]}),
                        ('dfr',{'plug':[2,3,4,5],'board':[4,5],'housing':[4,5],'sockets':[4,5],
                                'rounded_locator':[0],'connector_locator':[1],'switch':[7],
                                'terminals':[7],'hinge_pin':[14],'pin_clip':[15]})]:
        for key, stages in seq.items():
            checks[key]=route(added,modules[module],key,stages)
            print(key,checks[key],flush=True)
    report['new_contact_per_route_samples_and_mm3']=checks
    write_json(OUT/'fit.json',report)
    assert report['old_open_mm3']>10 and report['new_open_mm3']<.001
    assert all(n>0 and v<.001 for n,v in checks.values()),checks


if __name__=='__main__':
    check()
