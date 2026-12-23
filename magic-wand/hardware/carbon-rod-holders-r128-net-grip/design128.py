"""R128: fit only the new sleeve to the two-key DFRobot assembly."""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design121 import derive, read, register_assembly, sha, r108, r110
from kit111 import save
import grip128 as net

GUIDE = H/'carbon-rod-holders-r127-direct-dfrobot/exports/assembly-guide.json'
OUT = HERE/'exports'
NEW = OUT/'assembly-guide.json'
GRIP = OUT/'Lower_Grip-assembly.stl'
NAMES = ['Lower_Grip']
LABEL = 'R128 · Netted grip'


def generate():
    OUT.mkdir(exist_ok=True)
    parent = read(GUIDE)['modules']['grip']
    previous = trimesh.load_mesh(GUIDE.parent/parent['actors']['sleeve']['file'], process=False)
    # Keep the top and the free-end approach. All the extra length goes
    # away from the finger guard, so it can't take room from the hand.
    top = round(float(previous.bounds[1,1]), 3)
    part = net.grip()
    checks = net.check(part)
    print(checks,flush=True)
    placed = r110.on_grid(net.seated(part,top))
    r110.tight('net grip', placed)
    assert len(placed.decompose()) == 1
    r108.save(GRIP, placed)
    mesh = trimesh.load_mesh(GRIP, process=True)
    assert mesh.is_volume and len(r108.load(GRIP).decompose()) == 1
    lo, hi = mesh.bounds[:,1]
    assert abs(hi-top)<.002 and abs(hi-lo-net.LENGTH)<.002 and lo < previous.bounds[0,1]
    upright = np.array([[-1,0,0,0],[0,0,1,0],[0,1,0,net.LENGTH-top],[0,0,0,1.]])
    assert np.allclose(r108.load(GRIP).transform(upright[:3]).bounding_box(),part.bounding_box(),atol=.002)
    doc = derive(GUIDE, OUT, 'R128', {'sleeve':GRIP}, {'grip':NAMES})
    mod = doc['modules']['grip']
    mod['status'] = LABEL
    mod['actors']['sleeve']['label'] = 'Netted grip'
    # The existing approach, the user-adjustable seated pose and the
    # motion in the complete Wand share a single set of transforms.
    for step in mod['steps']:
        positions = [s['sleeve'][7] for s in step['samples']]
        step['frameBounds'] = [[-18,lo+min(positions)-7,-16],[18,hi+max(positions)+8,16]]
    mod['frameBounds'] = mod['steps'][-1]['frameBounds']
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    fit = check_assembly()
    measure = metrics(mesh.copy().apply_transform(upright),previous)
    save(OUT/'fit.json',dict(guide=sha(NEW),part=sha(GRIP),assembly=fit,net=checks,
         assembly_to_upright=upright.tolist(),geometry=measure,physical_fit_verified=False))
    print(measure, fit['closest'], fit['lower_bound_clearance_mm'])


def check_assembly():
    view = json.loads(subprocess.check_output(['node', HERE/'view128.mjs', GUIDE, NEW],text=True))
    extents = {}
    for key, matrix in view['sample'].items():
        if key in ('morphs', 'grip_sleeve'):
            continue
        actor = view['actors'][key]
        points = [trimesh.load_mesh(OUT/actor[k],process=False).vertices for k in ('file','morphFile') if k in actor]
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
    samples = [s['sleeve'][7] for step in read(NEW)['modules']['grip']['steps'] for s in step['samples']]
    assert np.all(np.diff(samples)>=0) and samples[-1]==0
    assert hi+samples[0] < rod[0] < lo
    clearance = extents[nearest][0]-hi
    assert clearance>=net.BELOW_KEYS,(nearest,clearance)
    return dict(steps=view['steps'],rod_y=rod,closest=nearest,lower_bound_clearance_mm=float(clearance),
                other_extents_y=extents)


def metrics(mesh, previous):
    points = np.asarray(mesh.vertices)
    radii = np.linalg.norm(points[:,:2], axis=1)
    assert abs(mesh.bounds[0,2])<.002
    assert mesh.is_watertight and mesh.is_winding_consistent
    assert mesh.euler_number<0
    underside = (mesh.triangles[:,:,2].max(axis=1)>.002) & (mesh.area_faces>1e-6)
    tilt = float(np.degrees(np.arcsin(np.clip(-mesh.face_normals[underside,2].min(),0,1))))
    return dict(length_mm=round(float(mesh.extents[2]),3),outer_diameter_mm=round(float(radii.max()*2),3),
                smallest_radius_mm=round(float(radii.min()),4),steepest_overhang_deg=round(tilt,2),
                through_handles=int(1-mesh.euler_number//2),volume_mm3=round(float(mesh.volume),2),
                prior_mm3=round(float(previous.volume),2),
                volume_change_pct=round(float((mesh.volume/previous.volume-1)*100),2))


if __name__=='__main__':
    if '--register' in sys.argv:
        fit = read(OUT/'fit.json')
        assert fit['guide']==sha(NEW) and fit['part']==sha(GRIP) and fit['assembly']==check_assembly()
        assert read(NEW)['sources']['parent_guide_sha256']==sha(GUIDE)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r127','r128')
        register_assembly(NEW,'r128',LABEL,make_current=True,group_keys=True)
        assert fit['guide']==sha(NEW)
    else:
        generate()
