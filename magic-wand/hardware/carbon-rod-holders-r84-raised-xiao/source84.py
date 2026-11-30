"""Export all 24 USB solids with the same meshing and coordinate conversion as usb83.py. — GPT-6.2 Astra"""
from pathlib import Path
from hashlib import sha256
import json
import numpy as np
import trimesh
import design83
from zipfile import ZipFile, is_zipfile
import argparse

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("step", type=Path, help="Original Seeed v15 STEP or its source ZIP.")
p.add_argument("--scratch", type=Path, required=True)
args = p.parse_args()
args.scratch.mkdir(parents=True, exist_ok=True)
ref = json.loads((design83.HERE / "seeed-usb-records.json").read_text())
if is_zipfile(args.step):
    with ZipFile(args.step) as archive:
        data = archive.read(ref["member"])
    step = args.scratch / "source-board.step"
    step.write_bytes(data)
else:
    step = args.step
    data = step.read_bytes()
assert sha256(data).hexdigest() == ref["sha256"]
import gmsh

gmsh.initialize(["gmsh", "-nopopup"], readConfigFiles=False)
gmsh.option.setNumber("General.Terminal", 0)
gmsh.option.setNumber("General.NumThreads", 1)
occ = gmsh.model.occ
imported = occ.importShapes(str(step))
occ.synchronize()


# Match actual Brep vertex sets, not bounding-box extrema: a curved face can
# extend farther than any of its defining vertices.
def vertex_bounds(tag):
    points = gmsh.model.getBoundary([(3, tag)], oriented=False, recursive=True)
    xyz = np.asarray([gmsh.model.getValue(0, id, []) for dim, id in points if dim == 0])
    return np.r_[xyz.min(0), xyz.max(0)]


remaining = {tag: vertex_bounds(tag) for _, tag in imported}
targets = {}
for ref_id, row in ref["solids"].items():
    solid = int(ref_id)
    reference = np.asarray(row["source_vertex_bounds_mm"])
    tag = min(remaining, key=lambda v: np.linalg.norm(reference - remaining[v]))
    delta = np.abs(reference - remaining.pop(tag)).max()
    assert delta < 0.007, (solid, tag, delta, reference)
    assert len(gmsh.model.getBoundary([(3, tag)], oriented=True)) == row["brep_faces"]
    targets[solid] = tag
occ.remove([(3, tag) for tag in remaining], recursive=True)
occ.synchronize()
assert set(targets.values()) == {tag for _, tag in gmsh.model.getEntities(3)}
gmsh.option.setNumber("Mesh.MeshSizeMax", 0.25)
gmsh.option.setNumber("Mesh.MeshSizeMin", 0.035)
gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 100)
gmsh.model.mesh.generate(2)
nodes, positions, _ = gmsh.model.mesh.getNodes()
index = np.full(int(np.max(nodes)) + 1, -1, dtype=int)
index[nodes] = np.arange(len(nodes))
verts = np.asarray(positions).reshape((-1, 3))[:, [2, 0, 1]] + [6.10873, 9.96886, 9.05]
rows = {}
import manifold3d as mf

for sid, tag in targets.items():
    fs = []
    for _, surface in gmsh.model.getBoundary([(3, tag)], oriented=True):
        kinds, _, data = gmsh.model.mesh.getElements(2, abs(surface))
        assert [int(k) for k in kinds] == [2], (sid, kinds)
        faces = index[np.asarray(data[0]).reshape((-1, 3))]
        fs.append(faces if surface > 0 else faces[:, ::-1])
    tri = trimesh.Trimesh(vertices=verts, faces=np.vstack(fs), process=True)
    tri.remove_unreferenced_vertices()
    tri.fix_normals(multibody=True)
    assert tri.is_watertight and tri.is_winding_consistent and tri.volume > 0, (
        sid,
        tri.is_watertight,
        tri.volume,
    )
    manifold = mf.Manifold(
        mf.Mesh(np.asarray(tri.vertices, dtype=np.float32), np.asarray(tri.faces, dtype=np.uint32))
    )
    assert manifold.status() == mf.Error.NoError, (sid, manifold.status())
    path = args.scratch / f"seeed-usb-{sid}.stl"
    tri.export(path)
    rows[path.name] = sha256(path.read_bytes()).hexdigest()
gmsh.finalize()
assert len(rows) == 24
(args.scratch / "manifest.json").write_text(json.dumps(rows, indent=2) + "\n")
