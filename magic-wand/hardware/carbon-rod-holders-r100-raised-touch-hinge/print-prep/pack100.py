"""Build an off-printer candidate trial from three frozen Fable meshes in assembly coordinates.
Use the trusted R91 full-kit positions and independently validated six loose components.
All functions here apply slicing or build-plate settings; never change a functional design mesh.
"""
import argparse
import hashlib
import json
import os
import sys
from copy import deepcopy
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
import manifold3d as mf
from shapely import make_valid
from shapely.geometry import Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

parser = argparse.ArgumentParser(description=__doc__)
for key in ("hardware", "out", "carrier", "paddle", "slider"):
    parser.add_argument("--" + key, type=Path, required=True)
parser.add_argument("--carrier-brim", type=float, default=16.0)
parser.add_argument("--tower-brim", type=float, default=12.0)
parser.add_argument("--no-support-trial", action="store_true")
a = parser.parse_args()
h = a.hardware.resolve()
out = a.out.resolve()
out.mkdir(exist_ok=True, parents=True)
from inventory100 import CHANGED, LOOSE, inventory

source_inputs = {k: path for k, path in zip(CHANGED, (a.carrier, a.paddle, a.slider))}
for name, path in source_inputs.items():
    if path.name != CHANGED[name] or not path.is_file():
        raise ValueError(f"Unexpected physical source for {name}: {path}")
source_facts = a.carrier.parent.parent / "raised100.json"
fable_report = json.loads(source_facts.read_text())
assert (
    fable_report["viewer"]["new_actor"] == "Lift_Stop_Bar"
    and fable_report["viewer"]["holder_file"] == CHANGED["Key_Carrier"]
    and fable_report["viewer"]["paddle_file"] == CHANGED["Touch_Paddle"]
), "Frozen model actor names diverged"
for name in CHANGED.values():
    if not isinstance(fable_report["written"][name], dict):
        raise ValueError(f"Missing authored mesh record: {name}")
sys.path.extend(
    str(folder)
    for folder in sorted(h.glob("carbon-rod-holders-r*"))
    if folder.is_dir() and str(folder) not in sys.path
)
sys.path.insert(0, str(next(h.glob("*-r91-*"))))
import plate91 as prior
from plate52 import add_modifiers

kit = prior.plate85.plate82.plate80.kit
printer = kit.printer
reference = prior.HERE / "adhesion-retry/exports"


def read_stl(filename):
    dtype = np.dtype([("normal", "<f4", 3), ("v", "<f4", (3, 3)), ("attr", "<u2")])
    return np.frombuffer(filename.read_bytes(), dtype, offset=84)["v"].astype(float)


def add_row(name, mesh, rot, centre, brim, settings, template=None):
    src = mesh.resolve()
    vertices = read_stl(src).reshape(-1, 3)
    matrix = np.eye(4)
    matrix[:3, :3] = rot
    matrix[2, 3] = -float((vertices @ matrix[:3, :3].T)[:, 2].min())
    item = dict(
        template or {},
        name=name,
        source=src,
        mesh_reference=os.path.relpath(src, out),
        assembly_to_print=matrix,
        bed_center=centre,
        brim_mm=brim,
    )
    item["wall_settings"] = {**item.get("wall_settings", {}), **settings}
    return item


ref_poses = prior.read(reference / "layout.frame.json")["parts"]
carrier_ref = next(
    r for r in prior.plate85.plate81.parts() if r["name"] == prior.CARRIER
)
paddle_ref = next(r for r in prior.plate85.parts() if r["name"] == prior.PADDLE)
# Each long paddle rail has a free tip on the bed. Hold both through
# one-layer cut points on the outer skin so the hinge can release without levering.
paddle_panel = paddle_ref["panel"]
paddle_ref = dict(
    paddle_ref,
    panel=dict(paddle_panel, ties=[*paddle_panel["ties"], (1, -0.08), (1, 0.08)]),
)
carrier = add_row(
    prior.CARRIER,
    a.carrier,
    np.asarray(ref_poses[prior.CARRIER]["assembly_to_machine"])[:3, :3],
    [carrier_ref["bed_center"][0], carrier_ref["bed_center"][1] - 6.0],
    a.carrier_brim,
    dict(brim_type="outer_only", brim_width=str(a.carrier_brim)),
)
paddle = add_row(
    prior.PADDLE,
    a.paddle,
    np.asarray(ref_poses[prior.PADDLE]["assembly_to_machine"])[:3, :3],
    paddle_ref["bed_center"],
    0.0,
    {},
    paddle_ref,
)
slider = add_row(
    "Lift_Stop_Bar",
    a.slider,
    np.eye(3),
    [107.0, 96.0],
    3.0,
    dict(outer_wall_speed="22", inner_wall_speed="28", brim_type="outer_only"),
)
tower = dict(kit.kit64.kit63.plate.plate60.prior.p58.TOWER, brim_mm=a.tower_brim)
layout = out / "layout-before-seam.3mf"
title = "R100 raised touch hinge and guarded key holder"
printer.write_layout(
    [carrier, paddle, slider],
    layout,
    tower,
    title,
    panel_builder=prior.plate85.design81.panel_builder,
)
frame_file = layout.with_suffix(".frame.json")
frame = prior.read(frame_file)
with ZipFile(layout) as z:
    files = {key: z.read(key) for key in z.namelist()}
with ZipFile(reference / "layout.3mf") as z:
    profile = json.loads(z.read(prior.PROFILE))
    donor_options = ET.fromstring(z.read(prior.OPTIONS))
    donor_ranges = ET.fromstring(z.read(prior.RANGES))
    donor_model = ET.fromstring(z.read(prior.MODEL))
model, options, ranges = (
    ET.fromstring(files[key]) for key in (prior.MODEL, prior.OPTIONS, prior.RANGES)
)
resources, build = (model.find(prior.tag(k)) for k in ("resources", "build"))
carrier_owner = prior.named_object(options, prior.CARRIER)
carrier_component = next(o for o in resources if o.get("id") == carrier_owner.get("id"))
# Keep the known slow first layers for carrier and paddle as layer bands, matching BY NAME, never by ordinal.
for name in (prior.CARRIER, prior.PADDLE):
    parent = prior.named_object(donor_options, name)
    build_index = next(
        i
        for i, v in enumerate(donor_model.find(prior.tag("build")), 1)
        if v.get("objectid") == parent.get("id")
    )
    target_index = next(
        i
        for i, v in enumerate(build, 1)
        if v.get("objectid") == prior.named_object(options, name).get("id")
    )
    for r in donor_ranges.findall(f"object[@id='{build_index}']"):
        rr = deepcopy(r)
        rr.set("id", str(target_index))
        if name == prior.PADDLE:
            main = next(
                (
                    band
                    for band in rr.findall("range")
                    if float(band.get("min_z")) < 8.4 and float(band.get("max_z")) > 8.8
                ),
                None,
            )
            if main is not None:
                # At build Z8.60 the old inner-first setting started a 2.50-mm
                # unsupported hairpin. Lay the outside bridge first on the two roof
                # layers only; retain all the inherited speed and flow controls.
                idx = list(rr).index(main)
                rr.remove(main)
                for low, high, outer in (
                    (main.get("min_z"), "8.4", False),
                    ("8.4", "8.8", True),
                    ("8.8", main.get("max_z"), False),
                ):
                    band = deepcopy(main)
                    band.set("min_z", low)
                    band.set("max_z", high)
                    if outer:
                        ET.SubElement(
                            band, "option", opt_key="wall_infill_order"
                        ).text = "outer wall/inner wall/infill"
                    rr.insert(idx, band)
                    idx += 1
        ranges.append(rr)
# Decoupled bed support outside the NEW rear tip, not the paddle hinge, skin or functional hole.
# Candidate contacts are restricted to actual flat, positive-Y faces of the previous 36.45-mm rear
# station: overhangs at other heights are intentionally NOT auto-supported; audit their raw paths.
old_y = 36.45018
tr = read_stl(a.carrier)
j = np.max(np.abs(tr[:, :, 1] - old_y), axis=1) < 0.018
rear_flat = unary_union(
    [Polygon(t[:, [0, 2]]) for t in tr[j] if Polygon(t[:, [0, 2]]).area > 1e-6]
)
new_y = float(tr[:, :, 1].max())
near = np.max(np.abs(tr[:, :, 1] - new_y), axis=1) < 0.018
bed_flat = unary_union(
    [Polygon(t[:, [0, 2]]) for t in tr[near] if Polygon(t[:, [0, 2]]).area > 1e-6]
)
# Stronger exclusion at the nominal 8 mm rod passage. Other openings are void in the
# actual end-face section and never receive an enforcer; we still verify no travel-route interference.
rod = Point(0, 0).buffer(4.70, quad_segs=40)
# Exclude the purchased pouch's slide corridor, the upper step of the new finger rest, and
# the existing centre-clip channel in addition to the carbon rod. Any remaining unbacked
# functional lane is diverted back to the design owner; these keepouts must not be relaxed.
pouch_path = box(-19.68, 0.78, -7.32, 5.34).buffer(0.46, join_style="mitre")
# The user-resting skin is the low/rounded Z=3.70..4.90 face. The +Y axial
# cut face is distinct. Permit a peel site in its flat interior, set back from
# the rounded working edge and sides; the native input still honors a Z air gap.
rear_peel_site = box(9.6, 5.05, 14.4, 7.15)
finger_land = box(8.1, 3.10, 15.90, 7.60).difference(rear_peel_site)
clip_lane = box(-1.25, 9.0, 1.25, 16.7)
mask = make_valid(
    rear_flat.difference(bed_flat.buffer(0.60))
    .difference(rod)
    .difference(pouch_path)
    .difference(finger_land)
    .difference(clip_lane)
)
items = [
    p
    for p in getattr(mask, "geoms", [mask])
    if p.geom_type == "Polygon" and p.area > 1.0
]
support_tags = {}
for i, poly in enumerate(items):
    safe = poly.buffer(-0.20)
    ps = [
        p
        for p in getattr(safe, "geoms", [safe])
        if p.geom_type == "Polygon" and p.area > 0.30
    ]
    for n, shp in enumerate(ps):
        shp = orient(shp, 1.0)
        loops = [
            np.asarray(shp.exterior.coords)[:-1],
            *[np.asarray(l.coords)[:-1] for l in shp.interiors],
        ]
        solid = mf.CrossSection(loops, mf.FillRule.EvenOdd).extrude(0.60)
        height = new_y - old_y
        support_tags[f"Exterior rear landing {i+1}.{n+1}"] = solid.translate(
            (0.0, 0.0, height - 0.30)
        )
carrier_print_tools = []
tool_contours = []
if not a.no_support_trial:
    # This removable C-shaped print aid supports only the ring's axial end. The
    # open side and one layer of air allow removal away from the rod entrance.
    height = new_y - old_y
    cap_z = round(height / 0.2) * 0.2 - 0.2
    riser = (
        Point(0, 0)
        .buffer(5.70, quad_segs=48)
        .difference(Point(0, 0).buffer(4.30, quad_segs=48))
        .difference(box(-1.70, 0.0, 1.70, 7.0))
    )
    # Precise sacrificial axial roofs under the narrow pouch walls as well.
    # Studio's wide-shape blocker otherwise starved these faces. Offset the actual
    # original end cross section just enough to carry their outside perimeters;
    # cap each below the seat and carve a free corridor for the protected pouch.
    lips = rear_flat.intersection(box(-21.0, -1.10, -5.55, 6.30)).buffer(
        0.36, quad_segs=4
    )
    lips = lips.difference(
        box(-19.40, 1.10, -7.60, 5.00).buffer(0.34, join_style="mitre")
    )
    lips = lips.difference(rod.buffer(0.25))
    lip_patches = [
        poly
        for poly in getattr(lips, "geoms", [lips])
        if poly.geom_type == "Polygon" and poly.area >= 0.5
    ]
    # Narrow support under the exterior stem as it rises toward the rod's crown.
    crown = (
        rear_flat.intersection(box(-4.0, 4.95, 4.0, 6.40))
        .buffer(0.30, quad_segs=4)
        .intersection(box(-4.4, 4.60, 4.4, 6.04))
        .difference(box(-0.66, 0.0, 0.66, 8.20))
    )
    all_tools = unary_union([riser, *lip_patches, crown])
    patches = [
        p
        for p in getattr(all_tools, "geoms", [all_tools])
        if p.geom_type == "Polygon" and p.area > 0.4
    ]
    tool_contours = [p.wkt for p in patches]

    def peel_body(p):
        sp = orient(p, 1.0)
        loops = [
            np.asarray(sp.exterior.coords)[:-1],
            *[np.asarray(l.coords)[:-1] for l in sp.interiors],
        ]
        return mf.CrossSection(loops, mf.FillRule.EvenOdd).extrude(cap_z)

    peel_name = "External split rod-rim and bay-edge print support"
    riser_mesh = mf.Manifold.batch_boolean(
        [peel_body(p) for p in patches], mf.OpType.Add
    )
    add_modifiers(
        resources,
        carrier_component,
        carrier_owner,
        {peel_name: riser_mesh},
        799,
        "normal_part",
    )
    carrier_print_tools.append(peel_name)
    assert new_y > old_y + 3 and support_tags, (new_y, old_y, mask.area)
    add_modifiers(
        resources,
        carrier_component,
        carrier_owner,
        support_tags,
        710,
        "support_enforcer",
    )

    # Native support can widen away from a selected contact. Block complete continuous
    # approach volumes, not just the contact selection. The first reference slice grew into
    # the projected pack approach and rod lane although its marked source faces were clear.
    def blocker_shape(shp):
        shp = orient(shp, 1.0)
        loops = [
            np.asarray(shp.exterior.coords)[:-1],
            *[np.asarray(l.coords)[:-1] for l in shp.interiors],
        ]
        return mf.CrossSection(loops, mf.FillRule.EvenOdd).extrude(new_y - old_y + 0.7)

    blockers = {
        k: blocker_shape(v)
        for k, v in {
            "Clear carbon rod entrance": rod,
            "Clear pouch slide and lead": pouch_path,
            "Free outside thumb-rest face": finger_land,
            "Clear centre-clip opening": clip_lane,
        }.items()
    }
    add_modifiers(
        resources, carrier_component, carrier_owner, blockers, 760, "support_blocker"
    )
    support_settings = dict(
        enable_support="1",
        support_type="normal(manual)",
        support_style="snug",
        support_on_build_plate_only="1",
        support_top_z_distance="0.2",
        support_object_xy_distance="0.5",
        raft_first_layer_expansion="0",
    )
    for k, v in support_settings.items():
        prior.value(carrier_owner, k, v)
    profile.update(support_settings)
# Copy six required individual, positively identified prequalified hardware objects and their per-part bands.
donor_hashes = {}
for name in LOOSE:
    rec, sha = prior.append_donor(name, reference, resources, build, options, ranges)
    if name == "DFR_Post_Bar":
        # Keep the known post bar and its tested tear-off pad. Only its machine
        # X is relocated to leave the split rod-rim support's brim clear.
        item = build[-1]
        transform = [float(x) for x in item.get("transform").split()]
        transform[9] += 42.0
        item.set("transform", " ".join(format(x, ".10g") for x in transform))
        rec["assembly_to_machine"][0][3] += 42.0
    # append_donor returns source relative to its own R91 exports path, regardless of this caller.
    rec["source"] = os.path.relpath(
        (prior.OUT / rec["source"]).resolve(strict=True), out
    )
    frame["parts"][name] = rec
    donor_hashes[name] = sha
profile["prime_tower_brim_width"] = str(a.tower_brim)
prior.value(options.find("plate"), "plater_name", title)
inventory(model, options, profile, carrier_print_tools=carrier_print_tools)
ET.register_namespace("", prior.tag("")[1:-1])
for key, root in (
    (prior.MODEL, model),
    (prior.OPTIONS, options),
    (prior.RANGES, ranges),
):
    files[key] = ET.tostring(root, encoding="utf-8", xml_declaration=True)
files[prior.PROFILE] = json.dumps(profile, indent=2).encode()
with ZipFile(layout, "w", ZIP_DEFLATED) as z:
    for key, data in files.items():
        z.writestr(key, data)
assert set(frame["parts"]) == set(CHANGED) | set(LOOSE)
frame.update(
    layout_sha256=prior.digest(layout),
    source_layout_hashes=donor_hashes,
    print_only_supports=carrier_print_tools,
    print_only_footprint_xz_wkt=tool_contours,
    raised_rear=dict(
        old_y_mm=old_y,
        new_y_mm=new_y,
        mask_area_mm2=round(mask.area, 3),
        support_enforcers=list(support_tags) if not a.no_support_trial else [],
    ),
)
prior.write(frame_file, frame)
print(
    json.dumps(
        dict(
            names=list(frame["parts"]), support=frame["raised_rear"], path=str(layout)
        ),
        indent=2,
    )
)
