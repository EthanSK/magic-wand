"""Inspect actual printed layers across the sacrificial split C and separate axial ring."""
import argparse, json, sys
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import numpy as np

ap = argparse.ArgumentParser()
for key in ("archive", "frame", "hardware", "out"):
    ap.add_argument("--" + key, type=Path, required=True)
a = ap.parse_args()
sys.path.insert(0, str(next(a.hardware.glob("*-r52-snap-seat"))))
from tower_check52 import q, GRID, footprint
from support51 import lost_islands
from footprint_mask import flags

frame = json.loads(a.frame.read_text())
assert len(frame["print_only_supports"]) == 1 and frame["print_only_supports"][0].startswith(
    "External split rod-rim"
)
with ZipFile(a.archive) as arc:
    cfg = json.loads(arc.read("Metadata/project_settings.config"))
    code = arc.read("Metadata/plate_1.gcode").decode()
    ids = ET.fromstring(arc.read("Metadata/slice_info.config")).find("plate")
own = int(next(o.get("identify_id") for o in ids.findall("object") if o.get("name") == "Key_Carrier"))
pose = np.array(frame["parts"]["Key_Carrier"]["assembly_to_machine"])
# Full XY and E state retained in the strip up through the first carrier ring layer.
landing = frame["raised_rear"]["new_y_mm"] - frame["raised_rear"]["old_y_mm"]
zfirst = round(landing / 0.2) + 1
code = code.split("; Z_HEIGHT: " + format((zfirst + 1) * 0.2, ".1f") + "\n", 1)[0]
points, names, _ = q.extrusion_points(code, GRID)
xz = points[:, :2] + np.fromstring(cfg["extruder_offset"][0], sep="x") - pose[:2, 3]
radius = np.linalg.norm(xz, axis=1)
truepart = (points[:, 6] == own) & np.isin(
    points[:, 5],
    [
        i
        for i, n in enumerate(names)
        if n not in ("Prime tower", "Skirt", "Brim") and not n.startswith("Support")
    ],
)
shelled = truepart & (radius < 6.0) & (radius > 4.07) & ~((abs(xz[:, 0]) < 1.4) & (xz[:, 1] > 0))
ticks = np.rint(points[:, 7] / 0.2).astype(int)
pts = points.copy()
pts[:, :2] = xz
# Use ring underside only at Z10.8 (and matching projection at Z10.6); real stem is outside this 8..11.4-mm annulus.
top = np.array([4.8, 4.8])
inside = (radius < 5.75) & (radius > 4.04) & ~((abs(xz[:, 0]) < 1.4) & (xz[:, 1] > 0))
origin = np.array([-6.4, -6.4])
shape = (130, 130)
layers = {}
prev = None
lost = []
for t in range(1, zfirst - 1):
    selected = shelled & (ticks == t)
    mat = footprint(pts[selected], origin, shape)
    if t > 1:
        for issue in lost_islands(mat, prev, origin):
            lost.append(dict(tick=t, **issue))
    prev = mat
    layers[t] = round(mat.sum() * GRID**2, 2)
cap = zfirst - 2
empty = zfirst - 1
inspect_window = (ticks >= 2) & (ticks <= cap) & shelled
bead_clearance = radius[inspect_window] - points[inspect_window, 3] / 2
projected_ring = inside & truepart & (ticks == zfirst)


# Count direct overlap of an exact deposited XY ring footprint with previous complete material layer.
def in_frame(pp, mask):
    return footprint(pp[mask], origin, shape)


near = (abs(xz[:, 0]) < 6.02) & (abs(xz[:, 1]) < 6.02)
kinds = [i for i, n in enumerate(names) if n not in ("Prime tower", "Skirt", "Brim")]
gapdep = (ticks == empty) & near & np.isin(points[:, 5], kinds)
ring = in_frame(pts, projected_ring)
gap = in_frame(pts, gapdep)
support = in_frame(pts, shelled & (ticks == cap))
same = ring & support
report = dict(
    deposited_riser_mm=[0.2, round(cap * 0.2, 2)],
    cap_layer_deposit_mm2=layers[cap],
    all_riser_layers_present=bool(len(layers) == cap and min(layers.values()) > 0),
    riser_unsupported_components=lost,
    minimum_inner_bead_radius_after_first_layer_mm=round(float(bead_clearance.min()), 3),
    ring_bottom_first_deposit_z=round(zfirst * 0.2, 2),
    intervening_layer_z=round(empty * 0.2, 2),
    intervening_deposit_under_ring_mm2=round(float((gap & ring).sum() * GRID**2), 2),
    ring_outline_sample_footprint_mm2=round(float(ring.sum() * GRID**2), 2),
    ring_outline_directly_above_split_support_mm2=round(float(same.sum() * GRID**2), 2),
    actual_unfilled_gap_mm=round((zfirst - cap) * 0.2 - float(points[projected_ring, 4].max()), 3),
    tip_gap_centre_x_mm=[-1.70, 1.70],
    physical_peel_test="pending",
)
fixtures = truepart & flags(xz, ticks, frame)
# Test the actual deposited bead EDGE through to the final fixture roof against the real
# pouch envelope and the nominal rod. The initial accessory brim peels with the fixture.
f = fixtures & (ticks > 1)
ux, uz = xz[f].T
half = points[f, 3] / 2
clearx = np.maximum(np.maximum(-19.40 - ux, 0), ux + 7.60)
clearz = np.maximum(np.maximum(1.10 - uz, 0), uz - 5.00)
# Independently inspect the axial release plane for ALL fixtures, including bay lips.
origin2 = np.array([-24.0, -8.0])
shape2 = (240, 460)
in_r = (xz[:, 0] > -23.4) & (xz[:, 0] < 21.4) & (xz[:, 1] > -7.4) & (xz[:, 1] < 15.4)
r_cap = footprint(pts[in_r & fixtures & (ticks == cap)], origin2, shape2)
nearall = in_r & np.isin(points[:, 5], kinds)
r_gap = footprint(pts[nearall & (ticks == empty)], origin2, shape2)
r_top = footprint(pts[in_r & truepart & (ticks == zfirst)], origin2, shape2)
report["all_fixture_roof_area_mm2"] = round(float(r_cap.sum() * GRID**2), 2)
report["intervening_deposit_directly_between_fixture_and_its_overhang_mm2"] = round(
    float((r_cap & r_gap & r_top).sum() * GRID**2), 2
)
joint_points = np.argwhere(r_cap & r_gap & r_top)
report["intervening_overlap_xz_mm"] = (
    (
        np.round(
            origin2 + [joint_points[:, 1].min() * GRID, joint_points[:, 0].min() * GRID], 2
        ).tolist(),
        np.round(
            origin2 + [joint_points[:, 1].max() * GRID, joint_points[:, 0].max() * GRID], 2
        ).tolist(),
    )
    if len(joint_points)
    else []
)
report["intervening_overlap_features_mm2"] = {}
for ix, key in enumerate(names):
    layer = in_r & (ticks == empty) & (points[:, 5] == ix)
    if layer.any():
        s = footprint(pts[layer], origin2, shape2) & r_cap & r_top
        if s.any():
            report["intervening_overlap_features_mm2"][key] = round(float(s.sum() * GRID**2), 2)
report["all_fixture_min_radial_rod_clearance_mm"] = round(
    float(np.min(np.hypot(ux, uz) - half - 4.0)), 3
)
report["all_fixture_min_pouch_rectangle_clearance_mm"] = round(
    float(np.min(np.hypot(clearx, clearz) - half)), 3
)
a.out.write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report))
