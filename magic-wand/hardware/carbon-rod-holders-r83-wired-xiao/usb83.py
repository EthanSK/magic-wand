"""Read each of the 24 native Seeed USB solids separately, including the buried feet."""
from pathlib import Path
from hashlib import sha256
import os,sys,json
import numpy as np
import trimesh
from design83 import OUT,HOLDER,r25,h,h17,PLUG
from zipfile import ZipFile, is_zipfile
import argparse
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('step',type=Path,help='Original Seeed v15 STEP or its source ZIP.')
p.add_argument('report',type=Path)
p.add_argument('--scratch',type=Path,required=True)
args=p.parse_args()
args.scratch.mkdir(parents=True,exist_ok=True)
ref=json.loads(Path(__file__).with_name('seeed-usb-records.json').read_text())
if is_zipfile(args.step):
    with ZipFile(args.step) as archive:data=archive.read(ref['member'])
    step=args.scratch/'source-board.step'
    step.write_bytes(data)
else:
    step=args.step
    data=step.read_bytes()
assert sha256(data).hexdigest()==ref['sha256']
import gmsh
gmsh.initialize(['gmsh','-nopopup'],readConfigFiles=False)
gmsh.option.setNumber('General.Terminal',0)
gmsh.option.setNumber('General.NumThreads',1)
occ=gmsh.model.occ; imported=occ.importShapes(str(step));occ.synchronize()
# Match actual Brep vertex sets, not bounding-box extrema: a curved face can
# extend farther than any of its defining vertices.
def vertex_bounds(tag):
    points=gmsh.model.getBoundary([(3,tag)],oriented=False,recursive=True)
    xyz=np.asarray([gmsh.model.getValue(0,id,[]) for dim,id in points if dim==0])
    return np.r_[xyz.min(0),xyz.max(0)]
remaining={tag:vertex_bounds(tag) for _,tag in imported}
targets={}
for ref_id,row in ref['solids'].items():
    solid=int(ref_id)
    reference=np.asarray(row['source_vertex_bounds_mm'])
    tag=min(remaining,key=lambda v: np.linalg.norm(reference-remaining[v]))
    delta=np.abs(reference-remaining.pop(tag)).max()
    assert delta<.007,(solid,tag,delta,reference)
    assert len(gmsh.model.getBoundary([(3,tag)],oriented=True))==row['brep_faces']
    targets[solid]=tag
occ.remove([(3,tag) for tag in remaining],recursive=True);occ.synchronize()
assert set(targets.values())=={tag for _,tag in gmsh.model.getEntities(3)}
gmsh.option.setNumber('Mesh.MeshSizeMax',.25)
gmsh.option.setNumber('Mesh.MeshSizeMin',.035)
gmsh.option.setNumber('Mesh.MeshSizeFromCurvature',100)
gmsh.model.mesh.generate(2)
nodes,positions,_=gmsh.model.mesh.getNodes(); index=np.full(int(np.max(nodes))+1,-1,dtype=int);index[nodes]=np.arange(len(nodes))
verts=np.asarray(positions).reshape((-1,3))[:,[2,0,1]]+[6.10873,9.96886,9.05]
volumes={}
import manifold3d as mf
for sid,tag in targets.items():
    fs=[]
    for _,surface in gmsh.model.getBoundary([(3,tag)],oriented=True):
        kinds,_,data=gmsh.model.mesh.getElements(2,abs(surface))
        assert [int(k) for k in kinds]==[2],(sid,kinds)
        faces=index[np.asarray(data[0]).reshape((-1,3))]
        fs.append(faces if surface>0 else faces[:,::-1])
    tri=trimesh.Trimesh(vertices=verts,faces=np.vstack(fs),process=True)
    tri.remove_unreferenced_vertices();tri.fix_normals(multibody=True)
    assert tri.is_watertight and tri.is_winding_consistent and tri.volume>0,(sid,tri.is_watertight,tri.volume)
    manifold=mf.Manifold(mf.Mesh(np.asarray(tri.vertices,dtype=np.float32),np.asarray(tri.faces,dtype=np.uint32)))
    assert manifold.status()==mf.Error.NoError,(sid,manifold.status())
    volumes[sid]=manifold
    if sid in (1169,1161):
        tri.export(args.scratch/f'seeed-usb-{sid}.stl')
gmsh.finalize()
new=h.h22.read(OUT/f'{HOLDER}-assembly.stl');old=h.h22.read(r25.OUT/f'{HOLDER}-assembly.stl');added=new-old
# All pins and body solids lie inside this rectangular envelope. Inspect each solid's
# complete signed distance where its transformed bounds approach the bezel slab.
from itertools import product
shifts=list(product([-.31,0,.31],[-.424,0,.371],[0,.30])); poses=h17.insertion_poses()
rows={}; worst=0;min_gap=2.
for sid,shape in volumes.items():
    peak=0;gap=3.;active=0;total_hit=0.
    functional_end=new^h.box(-16,16,22.,25.,6.,16.)
    for p in poses:
        moved=shape.transform(p)
        for shift in shifts:
            item=moved.translate(shift)
            if item.bounding_box()[4]<22.8-1.5:continue
            active+=1
            overlap=max(0.,(item^added).volume())
            peak=max(peak,overlap); gap=min(gap,item.min_gap(added,1.5))
            total_hit=max(total_hit,(item^functional_end).volume())
    rows[sid]=dict(faces=shape.num_tri(),assembly_bounds=list(shape.bounding_box()),poses_near_bezel=active,
                    complete_holder_end_overlap_mm3=round(total_hit,6),worst_overlap_mm3=round(peak,6),gap_mm_or_search_bound=round(gap,4))
    worst=max(worst,peak);min_gap=min(min_gap,gap)
plug=h.box(-PLUG['x'],PLUG['x'],*PLUG['y'],*PLUG['z'])
plug_rows=[]
for shift in shifts:
    envelope=plug.translate(shift)
    plug_rows.append(dict(dx_dy_dz=shift,old_overlap_mm3=round((old^envelope).volume(),5),
                    new_overlap_mm3=round((new^envelope).volume(),5),added_overlap_mm3=round((added^envelope).volume(),5),
                    new_clearance_mm=round(new.min_gap(envelope,2),3)))
report=dict(step_sha256=ref['sha256'],technology='OpenCASCADE STEP via Gmsh 4.15.2; all 24 solids, 100 edges per curvature turn, maximum edge 0.25 mm',
            poses=len(poses),floats=len(shifts),metal_and_inserts=rows,min_gap_mm=round(min_gap,4),worst_overlap_mm3=round(worst,6),
            cable_moulding_12_6x6_7=plug_rows)
args.report.write_text(json.dumps(report,indent=2)+'\n')
print('USB solids',len(rows),'min gap',min_gap,'max overlap',worst,'plug',max(a['added_overlap_mm3'] for a in plug_rows))
