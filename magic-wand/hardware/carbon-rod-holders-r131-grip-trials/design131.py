"""Export the interchangeable bottom grips and their actual assembly motion."""
from copy import deepcopy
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
from hinge129 import verify
from kit111 import save
from design130 import NEW as PRIOR
from grip131 import options, foot

OUT = HERE / 'exports'
NEW = OUT / 'assembly-guide.json'
LABEL = 'R131 · Grip trials'


def export(name, body, length, top, *, out=OUT):
    assert len(body.decompose()) == 1
    xyz = np.array(body.bounding_box()).reshape(2,3)
    assert abs(xyz[0,2]) < .001 and abs(xyz[1,2] - length) < .001
    assert xyz[0,0] > -11.2, 'Keep the palm side clear'
    transform = np.array([[-1,0,0,0],[0,0,1,0],[0,1,0,length-top],[0,0,0,1.]])
    placed = r110.on_grid(body.transform(np.linalg.inv(transform)[:3]))
    r110.tight(name,placed)
    # Use the name of the original actor for the first trial, so the existing
    # guide derivation also verifies which component was replaced.
    dest = out / name / 'Lower_Grip-assembly.stl'
    dest.parent.mkdir(exist_ok=True)
    r108.save(dest, placed)
    mesh = trimesh.load_mesh(dest, process=True)
    assert mesh.is_volume and mesh.is_winding_consistent
    upright = r108.load(dest).transform(transform[:3])
    assert np.allclose(upright.bounding_box(), xyz.ravel(), atol=.002)
    assert len(upright.decompose()) == 1 and body.genus() == upright.genus()
    vertices = mesh.vertices
    radius = np.linalg.norm(vertices[:,(0,2)],axis=1)
    assert 3.87 < min(radius) < 3.97 and max(radius) < 40
    assert abs(mesh.bounds[1,1]-top) < .002
    return dict(file=dest.relative_to(out).as_posix(),sha256=sha(dest),upright=transform.tolist(),
                length_mm=length, volume_mm3=round(float(mesh.volume),3), box_mm=xyz.round(3).tolist(),
                max_radius_mm=round(float(max(radius)),4), bore_radius_mm=round(float(min(radius)),4),
                windows=int(body.genus()-1), triangles=int(len(mesh.faces)))


def module(template, spec, meta, top, *, label=LABEL):
    mod = deepcopy(template)
    mod['actors']['sleeve'].update(file=spec['file'],label=meta['label'])
    mod.update(status=label,note=meta['cue'])
    bound = int(np.ceil(spec['max_radius_mm']))+3
    for step in mod['steps']:
        pos = [s['sleeve'][7] for s in step['samples']]
        step['frameBounds'] = [[-bound,top-spec['length_mm']+min(pos)-7,-bound],
                               [bound,top+max(pos)+8,bound]]
    mod['frameBounds'] = mod['steps'][-1]['frameBounds']
    return mod


def generate():
    OUT.mkdir(exist_ok=True)
    parent=read(PRIOR)
    actor=parent['modules']['grip']['actors']['sleeve']
    original=trimesh.load_mesh(PRIOR.parent/actor['file'],process=False)
    top=round(float(original.bounds[1,1]),3)
    # The assembly references the one selected trial. The plate contains one
    # of each, and no spare DFRobot cap from the previous, single-use request.
    parts={}
    trials=[]
    for name, body, length, meta in options():
        spec=parts[name]=export(name,body,length,top)
        print(name,spec['box_mm'],spec['windows'],spec['volume_mm3'],flush=True)
        trials.append(dict(meta, name=name, bottom=top-length))
    assert 5 <= len(parts) == len(trials) == len(set(p['sha256'] for p in parts.values())) <= 6
    first=next(iter(parts.values()))
    guide=derive(PRIOR,OUT,'R131',{'sleeve':OUT/first['file']},{'grip':list(parts)})
    template=guide['modules']['grip']
    for i,trial in enumerate(trials):
        spec=parts[trial['name']]
        mod=module(template,spec,trial,top)
        if i:
            trial['module']=mod
        else:
            guide['modules']['grip']=mod
        guide['sources']['meshes_sha256'][spec['file']]=spec['sha256']
    guide['gripTrials']=trials
    NEW.write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')
    save(OUT/'fit.json',dict(guide=sha(NEW),grips=parts,assembly=check_assembly(),
                            physical_fit_verified=False))


def check_assembly(path=NEW, parent=PRIOR):
    out=path.parent
    guide=read(path)
    assert sha(parent)==guide['sources']['parent_guide_sha256']
    for file,digest in guide['sources']['meshes_sha256'].items():
        assert sha(out/file)==digest
    view=json.loads(subprocess.check_output(['node',HERE/'verify-views.mjs',parent,path],text=True))
    # Recompute the lowest occupied Y of every other seated component. The
    # grip travels up to this position. Turning on Y cannot alter the gap.
    extents={}
    for key,matrix in view['sample'].items():
        if key in ('morphs','grip_sleeve'):
            continue
        actor=view['actors'][key]
        points=[trimesh.load_mesh(out/actor[k],process=False).vertices
                for k in ('file','morphFile') if k in actor]
        for g in [actor.get('geometry',{}),*actor.get('morphGeometries',[])]:
            if 'vertices' in g:
                points.append(np.array(g['vertices']).reshape(-1,3))
        axis=np.asarray(matrix).reshape(3,4)[1]
        y=np.vstack(points)@axis[:3]+axis[3]
        extents[key]=[float(y.min()),float(y.max())]
    rod=extents.pop('rod')
    assert np.allclose(rod,[-325,175])
    low=min(extents,key=lambda k:extents[k][0])
    gaps={}
    for item in guide['gripTrials']:
        mod=item.get('module',guide['modules']['grip'])
        lo,hi=trimesh.load_mesh(out/mod['actors']['sleeve']['file'],process=False).bounds[:,1]
        samples=np.array([s['sleeve'] for step in mod['steps'] for s in step['samples']]).reshape(-1,3,4)
        assert np.allclose(samples[:,1,:3],[0,1,0]) and np.allclose(samples[:,[0,2],3],0)
        assert np.allclose(np.linalg.det(samples[:,:,:3]),1.)
        assert np.all(np.diff(samples[:,1,3])>=0) and samples[-1,1,3]==0
        assert hi+samples[0,1,3]<rod[0]<lo and np.isclose(lo,item['bottom'])
        gap=float(extents[low][0]-hi)
        assert gap>=2.,(low,gap)
        gaps[item['id']]=round(gap,4)
    return dict(steps=view['steps'],rod_y=rod,closest=low,clearance_mm=gaps,
                hinge=verify(path),rotation_deg=180)


if __name__=='__main__':
    if '--register' in sys.argv:
        fit=read(OUT/'fit.json')
        assert fit['guide']==sha(NEW) and fit['assembly']==check_assembly()
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r130','r131')
        register_assembly(NEW,'r131',LABEL,make_current=True,group_keys=True)
        assert fit['guide']==sha(NEW)
    else:
        generate()
