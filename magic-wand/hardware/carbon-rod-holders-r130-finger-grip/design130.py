"""Fit the one-sided grip below the locked long hinge. Units are mm."""
from pathlib import Path
import json
import subprocess
import sys

import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design121 import derive, read, register_assembly, sha, r108, r110
from design128 import HERE as NET_FILES
from guide129 import GUIDE as PRIOR
from hinge129 import verify as check_hinge
from kit111 import save
import grip130 as net

OUT = HERE / 'exports'
NEW = OUT / 'assembly-guide.json'
GRIP = OUT / 'Lower_Grip-assembly.stl'
SLEEVE, CAP = 'Lower_Grip', 'DFR_Clip_Left'
NAMES = [SLEEVE, CAP]
LABEL = 'R130 · Finger grip'


def generate():
    OUT.mkdir(exist_ok=True)
    previous = read(PRIOR)['modules']['grip']['actors']['sleeve']
    old = trimesh.load_mesh(PRIOR.parent / previous['file'], process=False)
    top = round(float(old.bounds[1, 1]), 3)
    part = net.grip()
    shape_check = net.check(part)
    print(shape_check, flush=True)
    placed = r110.on_grid(net.seated(part, top))
    r110.tight('finger grip', placed)
    assert len(placed.decompose()) == 1
    r108.save(GRIP, placed)
    mesh = trimesh.load_mesh(GRIP, process=True)
    assert mesh.is_volume and mesh.is_winding_consistent
    assert len(r108.load(GRIP).decompose()) == 1
    lo, hi = mesh.bounds[:, 1]
    assert abs(hi - top) < .002 and abs(hi-lo-net.LENGTH) < .002
    upright = np.array([[-1,0,0,0],[0,0,1,0],[0,1,0,net.LENGTH-top],[0,0,0,1.]])
    assert np.allclose(r108.load(GRIP).transform(upright[:3]).bounding_box(),
                       part.bounding_box(), atol=.002)
    doc = derive(PRIOR, OUT, 'R130', {'sleeve': GRIP}, {'keys': [CAP], 'grip': [SLEEVE]})
    mod = doc['modules']['grip']
    mod['status'] = LABEL
    mod['actors']['sleeve']['label'] = 'Finger grip'
    # Rotate the sleeve itself about the rod. No change to the controls.
    align, slide, turn = mod['steps']
    align['caption'] = 'Feed the bare end of the rod into the grip. Keep the wires outside.'
    turn['title'] = 'Turn the finger rests'
    turn['caption'] = 'Turn the rests towards your fingers. Leave the smooth side against your palm and a gap below the finger guard.'
    seated = turn['samples'][-1]
    turn['samples'] = []
    for angle in np.linspace(0., np.pi, 49):
        c, s = round(float(np.cos(angle)), 9), round(float(np.sin(angle)), 9)
        turn['samples'].append(dict(seated, sleeve=[c,0,s,0, 0,1,0,0, -s,0,c,0]))
    turn['duration'] = 2.2
    radius = float(np.linalg.norm(mesh.vertices[:, (0,2)], axis=1).max())
    bound = int(np.ceil(radius)) + 3
    for step in mod['steps']:
        positions = [sample['sleeve'][7] for sample in step['samples']]
        step['frameBounds'] = [[-bound,lo+min(positions)-7,-bound],[bound,hi+max(positions)+8,bound]]
    mod['frameBounds'] = turn['frameBounds']
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    fit = check_assembly()
    geometry = dict(length_mm=round(float(hi-lo),3), max_radius_mm=round(radius,3),
                    volume_mm3=round(float(mesh.volume),3), prior_volume_mm3=round(float(old.volume),3),
                    surface_handles=int(1-mesh.euler_number//2))
    save(OUT/'fit.json',dict(guide=sha(NEW),part=sha(GRIP),assembly=fit, net=shape_check,
        assembly_to_upright=upright.tolist(),geometry=geometry,physical_fit_verified=False))
    print(geometry, fit['closest'], fit['lower_bound_clearance_mm'],fit['hinge'])


def check_assembly():
    # R128's independent viewer check covers every interpolation, both local
    # and on the whole rod. A turn leaves the Y extent invariant at all angles.
    view = json.loads(subprocess.check_output(['node',NET_FILES/'view128.mjs',PRIOR,NEW],text=True))
    extents = {}
    for key, matrix in view['sample'].items():
        if key in ('morphs', 'grip_sleeve'):
            continue
        actor = view['actors'][key]
        points = [trimesh.load_mesh(OUT/actor[k],process=False).vertices
                  for k in ('file','morphFile') if k in actor]
        for g in [actor.get('geometry',{}),*actor.get('morphGeometries',[])]:
            if 'vertices' in g:
                points.append(np.array(g['vertices']).reshape(-1,3))
        y = np.asarray(matrix).reshape(3,4)[1]
        axial = np.vstack(points)@y[:3]+y[3]
        extents[key] = [float(axial.min()),float(axial.max())]
    rod = extents.pop('rod')
    assert np.allclose(rod,[-325,175])
    nearest = min(extents, key=lambda k:extents[k][0])
    lo, hi = trimesh.load_mesh(GRIP,process=False).bounds[:,1]
    steps = read(NEW)['modules']['grip']['steps']
    samples = np.array([s['sleeve'] for step in steps for s in step['samples']]).reshape(-1,3,4)
    assert np.allclose(samples[:,1,:3],[0,1,0]) and np.allclose(samples[:,[0,2],3],0)
    assert np.allclose(np.linalg.det(samples[:,:,:3]),1.)
    assert np.all(np.diff(samples[:,1,3])>=0) and samples[-1,1,3]==0
    assert hi+samples[0,1,3]<rod[0]<lo
    assert np.isclose(samples[-1,0,0],-1.)
    clearance = extents[nearest][0]-hi
    assert clearance>=net.BELOW_KEYS,(nearest,clearance)
    return dict(steps=view['steps'],rod_y=rod,closest=nearest,lower_bound_clearance_mm=float(clearance),
                other_extents_y=extents,hinge=check_hinge(NEW),rotation_deg=180)


if __name__=='__main__':
    if '--register' in sys.argv:
        fit = read(OUT/'fit.json')
        assert fit['guide']==sha(NEW) and fit['part']==sha(GRIP) and fit['assembly']==check_assembly()
        assert read(NEW)['sources']['parent_guide_sha256']==sha(PRIOR)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r129','r130')
        register_assembly(NEW,'r130',LABEL,make_current=True,group_keys=True)
        assert fit['guide']==sha(NEW)
    else:
        generate()
