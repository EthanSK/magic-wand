"""Check real mesh overlap, fixture separation, and clearance through vertical withdrawal after cutting."""
import json, sys, hashlib
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import manifold3d as mf

h = Path(__file__).resolve().parents[2]
sys.path.extend(str(d) for d in sorted(h.glob("carbon-rod-holders-r*")))
from plate52 import decode

p = Path(sys.argv[1])
target = Path(sys.argv[2])
with ZipFile(p) as f:
    model = ET.fromstring(f.read("3D/3dmodel.model"))
q = lambda k: model.tag.split("}")[0] + "}" + k
rs = model.find(q("resources"))


def solid(id):
    return decode(rs.find(f"{q('object')}[@id='{id}']"))


carrier = solid(1)
stabilizer = solid(897)
risers = solid(799)


def box(xlo, xhi, ylo, yhi, zlo, zhi):
    return mf.Manifold.cube((xhi - xlo, yhi - ylo, zhi - zlo)).translate((xlo, ylo, zlo))


def union(items):
    return mf.Manifold.batch_boolean(items, mf.OpType.Add)


def vol(a, b):
    return round(float((a ^ b).volume()), 6)


low = [box(x - 0.54, x + 0.54, 6.75, 7.75, -0.1, 0.41) for x in (6.85, 8.75)]
high = [box(29.35, 30.32, 8.94, 10.06, 18.98, 19.82), box(-30.32, -29.35, 8.94, 10.06, 18.98, 19.82)]
zones = union(low + high)
hits = [vol(s ^ stabilizer, carrier) for s in low + high]
trim = stabilizer - zones
# Remove in the negative print-height direction, away from the object; native separate support remains where checked.
sweep = []
for t in (0, 0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20):
    moving = trim.translate((0, 0, -t))
    sweep.append([t, vol(moving, carrier), vol(moving, risers)])
res = {
    "geometry_sha256": hashlib.sha256(p.read_bytes()).hexdigest(),
    "intersection_each_web_mm3": hits,
    "unintended_carrier_intersection_mm3": vol(trim, carrier),
    "existing_riser_intersection_mm3": vol(stabilizer, risers),
    "stabilizer_to_existing_risers_min_gap_mm": round(stabilizer.min_gap(risers, 5), 4),
    "clearance_after_cut_samples": [
        {"withdrawal_mm": t, "carrier_overlap_mm3": a, "riser_overlap_mm3": b} for t, a, b in sweep
    ],
    "minimum_nominal_rod_distance_mm": None,
}
assert (
    all(v > 0 for v in hits)
    and res["unintended_carrier_intersection_mm3"] == 0
    and res["existing_riser_intersection_mm3"] == 0
    and all(a == 0 and b == 0 for _, a, b in sweep)
), res
# Sweeping the fixture continuously by a 20 mm downward translation proves the spaces between samples too.
# A 0.002 mm horizontal expansion makes the continuous envelope conservative.
kernel = mf.Manifold.cube((0.002, 0.002, 20.0)).translate((-0.001, -0.001, -20.0))
swept = trim.minkowski_sum(kernel)
res["continuous_20mm_sweep_after_cut"] = {
    "xy_expansion_each_side_mm": 0.001,
    "carrier_overlap_mm3": vol(swept, carrier),
    "riser_overlap_mm3": vol(swept, risers),
}
assert (
    res["continuous_20mm_sweep_after_cut"]["carrier_overlap_mm3"] == 0
    and res["continuous_20mm_sweep_after_cut"]["riser_overlap_mm3"] == 0
), res["continuous_20mm_sweep_after_cut"]
target.write_text(json.dumps(res, indent=2) + "\n")
print("geometry", hits, res["stabilizer_to_existing_risers_min_gap_mm"])
