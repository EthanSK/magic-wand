"""Mask native Bambu carrier seams on both index-contact forks. Writes only a new private layout."""
import argparse, json
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

from guard_profile import centres, nearest

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("layout", type=Path)
parser.add_argument("frame", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--part", default="Key_Carrier")
args = parser.parse_args()
assert args.layout.resolve() != args.output.resolve()
with ZipFile(args.layout) as z:
    files = {f: z.read(f) for f in z.namelist()}
model_key = "3D/3dmodel.model"
doc = ET.fromstring(files[model_key])
prefix = doc.tag.partition("}")[0] + "}"


def tag(k):
    return prefix + k


def tf(elem):
    v = elem.get("transform")
    if v is None:
        return np.eye(4)
    m = np.eye(4)
    m[:3, :] = np.array([float(x) for x in v.split()]).reshape(4, 3).T
    return m


resources = {
    o.get("id"): o for o in doc.find(tag("resources")) if o.tag == tag("object")
}
frames = json.loads(args.frame.read_text())
inv = np.linalg.inv(np.array(frames["parts"][args.part]["assembly_to_machine"]))
refs, inward = centres()
receipt = []


def visit(part, placement):
    mesh = part.find(tag("mesh"))
    if mesh is None:
        for comp in part.find(tag("components")):
            visit(resources[comp.get("objectid")], placement @ tf(comp))
        return
    if part.get("name") != args.part:
        return
    model2world = inv @ placement
    pts = np.array(
        [[float(v.get(k)) for k in "xyz"] for v in mesh.find(tag("vertices"))]
    )
    pts = pts @ model2world[:3, :3].T + model2world[:3, 3]
    fac = mesh.find(tag("triangles"))
    faces = np.array([[int(tr.get(k)) for k in ("v1", "v2", "v3")] for tr in fac])
    tri = pts[faces]
    mid = tri.mean(axis=1)
    keep = (
        (np.abs(mid[:, 0]) > 10)
        & (np.abs(mid[:, 0]) < 32)
        & (mid[:, 1] > -7)
        & (mid[:, 1] < 13)
        & (mid[:, 2] < 8.1)
        & (mid[:, 2] > -2.5)
    )
    ids = np.flatnonzero(keep)
    p = mid[ids]
    idx = nearest(p, refs)
    dv = p - refs[idx]
    dist = np.linalg.norm(dv, axis=1)
    n = np.cross(tri[ids, 1] - tri[ids, 0], tri[ids, 2] - tri[ids, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1)[:, None], 1e-12)
    # Prefer an inward SIDE, facing the sheltered gap between branches. Avoid the deck-facing
    # upper contact surface, the opposite outer touch face, and hinge-facing leading overhang.
    near = (dist < 1.85) & (dist > 0.50)
    protected = near & (
        (n[:, 2] > 0.20)
        | (n[:, 2] < -0.58)
        | (n[:, 1] > 0.45)
        | (n[:, 0] * inward[idx] < -0.30)
    )
    allowed = (
        near
        & (~protected)
        & (n[:, 0] * inward[idx] > 0.55)
        & (np.abs(n[:, 2]) < 0.50)
        & (n[:, 1] < 0.30)
    )
    for loc in np.flatnonzero(protected | allowed):
        tr = fac[int(ids[loc])]
        assert tr.get("paint_seam") in (None, "4", "8")
        tr.set("paint_seam", "4" if allowed[loc] else "8")
    for s in (-1, 1):
        side = p[:, 0] * s > 0
        record = dict(
            side=s,
            blocked=int((protected & side).sum()),
            enforced=int((allowed & side).sum()),
        )
        assert min(record["blocked"], record["enforced"]) > 15, record
        receipt.append(record)


for item in doc.find(tag("build")):
    visit(resources[item.get("objectid")], tf(item))
assert len(receipt) == 2, receipt
ET.register_namespace("", prefix[1:-1])
files[model_key] = ET.tostring(doc, encoding="utf-8", xml_declaration=True)
with ZipFile(args.output, "x", ZIP_DEFLATED, compresslevel=4) as out:
    for f, content in files.items():
        out.writestr(f, content)
print(
    json.dumps(
        dict(
            unchanged_geometry=True,
            source_sha256=sha256(args.layout.read_bytes()).hexdigest(),
            painted_sha256=sha256(args.output.read_bytes()).hexdigest(),
            triangles=receipt,
        ),
        indent=2,
    )
)
