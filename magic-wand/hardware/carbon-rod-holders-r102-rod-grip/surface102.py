"""Audit the key carrier lead-in on the native project and both slicer saves."""
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import numpy as np, design102 as d, check102 as c, json
import sys

if len(sys.argv) != 2:
    sys.exit("Pass the key carrier build directory.")
base = Path(sys.argv[1])
M = np.array(
    json.loads((base / "layout.frame.json").read_text())["parts"]["Key_Carrier"]["assembly_to_machine"]
)
old = d.read_stl(d.PARTS["key-carrier.stl"]["source"])[1]["v"].astype(float)
new = d.read_stl(d.OUT / "key-carrier.stl")[1]["v"].astype(float)
# The almost collinear triangle is preserved under different vertex and face IDs.
# Find it by its three positions, transforming each 3MF into assembly coordinates.
face = 4515
# Regression control: the uncorrected deformation must still fail.
corners = old.reshape(-1, 3)
prior_bad = (
    (corners + d.pull_in(corners, d.PARTS["key-carrier.stl"]["lands"]))
    .reshape(old.shape)
    .astype(np.float32)
)


def vec(t):
    n = np.cross(t[1] - t[0], t[2] - t[0])
    return n / np.linalg.norm(n)


def changes(src, dst, i):
    deg = np.degrees(np.arccos(np.clip(vec(src[i]) @ vec(dst[i]), -1.0, 1.0)))
    return c.surface_directions(src, dst, np.array([i]), np.array([deg]), 5.57)[0]


r = changes(old, prior_bad, face)
assert not r["patch_check_passed"] and r["least_normal_dot"] < 0
receipts = {"inverted_control_expected_failure": r}
assert changes(old, new, face)["patch_check_passed"]

for f in ["layout.3mf", "OP1-hinge.gcode.3mf", "reopened/OP1-hinge.gcode.3mf"]:
    with ZipFile(base / f) as z:
        m = ET.fromstring(z.read("3D/3dmodel.model"))
        translation = lambda elem: np.fromstring(elem.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0"), sep=" ")[
            9:
        ]
        offset = translation(m.find("{*}build/{*}item")) + translation(
            m.find('.//{*}component[@objectid="1"]')
        )
        if "3D/Objects/object_1.model" in z.namelist():
            m = ET.fromstring(z.read("3D/Objects/object_1.model"))
        mesh = m.find('.//{*}object[@id="1"]/{*}mesh')
        v = np.array([[float(pt.get(k)) for k in "xyz"] for pt in mesh.find("{*}vertices")])
        points = (v + offset - M[:3, 3]) @ M[:3, :3]
        tri = np.array([[int(t.get(k)) for k in ("v1", "v2", "v3")] for t in mesh.find("{*}triangles")])

        def correspond(q, p):
            dist = np.linalg.norm(p - q, axis=1)
            return int(dist.argmin()), float(dist.min())

        matches = [correspond(q, points) for q in new[face]]
        ix = [i[0] for i in matches]
        assert max(i[1] for i in matches) < 0.000012
        ids = np.flatnonzero(np.isin(tri, ix).all(1))

        assert len(ids) == 1
        ii = ids[0]
        n = points[tri]
        adjacent = np.flatnonzero(np.isin(tri, ix).sum(1) >= 2)
        assert len(adjacent) == 4
        patch = n[adjacent]
        original = patch.copy()
        for pos in np.ndindex(patch.shape[:2]):
            index, error = correspond(patch[pos], new.reshape(-1, 3))
            assert error < 0.000012
            original[pos] = old.reshape(-1, 3)[index]
        r = changes(original, patch, list(adjacent).index(ii))
        print(f, "local surface pass", r["patch_check_passed"], flush=True)
        assert r["patch_check_passed"]
        r.update(face=int(ii), original_face=face)
        receipts[f] = r
(base / "surface.json").write_text(json.dumps(receipts, indent=2))
