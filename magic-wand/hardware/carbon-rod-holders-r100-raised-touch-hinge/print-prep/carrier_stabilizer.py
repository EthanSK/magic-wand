"""Derive a carrier-only retry from a frozen R100 editable plate. All dimensions are millimetres.

The carrier uses the checked prior orientation. The disposable geometry is specified in
print-local coordinates (X, assembly Z, height above the plate). No functional mesh is edited.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import manifold3d as mf
from shapely.geometry import box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
import numpy as np

from inventory100 import inventory, metaval


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("layout", "frame", "out", "hardware", "models"):
        parser.add_argument("--" + name, type=Path, required=True)
    return parser.parse_args()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def slug(record):
    return json.dumps(record, indent=2) + "\n"


def rect(x0, y0, x1, y1, z0, z1):
    return mf.Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))


def planar(p, z=0.4):
    p = orient(p, 1.0)
    loops = [
        np.array(p.exterior.coords)[:-1],
        *[np.array(r.coords)[:-1] for r in p.interiors],
    ]
    return mf.CrossSection(loops, mf.FillRule.EvenOdd).extrude(z)


def rounded(x0, y0, x1, y1, r):
    return box(x0 + r, y0 + r, x1 - r, y1 - r).buffer(r, quad_segs=12)


def fuse(solids):
    return mf.Manifold.batch_boolean(solids, mf.OpType.Add)


def hull(solids):
    return mf.Manifold.batch_hull(solids)


def meta(o, key, val):
    node = o.find(f"metadata[@key='{key}']")
    if node is None:
        node = ET.SubElement(o, "metadata", key=key)
    node.set("value", str(val))


def fixture():
    # The back bridge joins the two paddle-shaped feet outside all working interfaces.
    # The battery-side foot has a cut-out around the existing exterior bay riser.
    left = rounded(-55.0, 1.6, -19.4, 24.6, 3.5).difference(box(-22.2, -5.0, 0.0, 7.35))
    right = rounded(19.4, 1.6, 55.0, 24.6, 3.5)
    hand = unary_union(
        [
            left,
            right,
            box(-25.0, 21.4, 25.0, 24.6),
            box(6.3, 2.65, 23.0, 4.30),
            box(6.31, 3.8, 7.39, 6.68),
            box(8.21, 3.8, 9.29, 6.68),
        ]
    )
    sheet = planar(hand)
    # Each low neck crosses the actual deck underside in both bed layers. Their parent
    # arm goes around the generated supports and the carbon-rod and pouch risers.
    low = [rect(x - 0.42, 6.45, x + 0.42, 7.57, 0, 0.4) for x in (6.85, 8.75)]
    posts = []
    high = []
    for sign in (-1, 1):
        # Two spreading ribs anchor each side against rocking along either bed axis.
        legs = []
        tip = rect(30.82, 8.45, 33.0, 10.55, 18.38, 19.0)
        for y in (4.9, 18.1):
            leg = hull([rect(42.6, y - 1.8, 48.4, y + 1.8, 0.15, 0.50), tip])
            legs.append(leg)
        # The 0.7–0.9 mm gap to the shell leaves only a very short bridge at the
        # first web layer. The neck has the R81 two-line width at the release face.
        shoulder = rect(30.82, 8.75, 32.80, 10.25, 18.83, 19.78)
        neck = rect(29.55, 9.08, 31.44, 9.92, 19.0, 19.8)
        post = fuse([*legs, shoulder])
        if sign < 0:
            post = post.mirror((1, 0, 0))
            neck = neck.mirror((1, 0, 0))
        posts.append(post)
        high.append(neck)
    shape = fuse([sheet, *low, *posts, *high])
    assert shape.status() == mf.Error.NoError and len(shape.decompose()) == 1
    return shape, dict(
        low_ties_x=[6.85, 8.75],
        low_tie_y_face=7.27,
        low_width=0.84,
        low_height=0.4,
        high_ties_abs_x=29.9,
        high_tie_y=9.5,
        high_width=0.84,
        high_height_band=[19.0, 19.8],
        high_brace_nose_abs_x=30.82,
        foot_mm2_excluding_ties=round(hand.area, 3),
        two_layer_height=0.4,
        solid_volume_mm3=round(shape.volume(), 3),
    )


def build_plate(a):
    h = a.hardware.resolve()
    sys.path.extend(
        str(folder)
        for folder in sorted(h.glob("carbon-rod-holders-r*"))
        if str(folder) not in sys.path
    )
    from plate52 import add_modifiers

    model = "3D/3dmodel.model"
    cfg = "Metadata/model_settings.config"
    prof = "Metadata/project_settings.config"
    layers = "Metadata/layer_config_ranges.xml"
    out = a.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    with ZipFile(a.layout) as z:
        files = {i: z.read(i) for i in z.namelist()}
    m = ET.fromstring(files[model])
    c = ET.fromstring(files[cfg])
    r = ET.fromstring(files[layers])
    profile = json.loads(files[prof])
    ns = m.tag.partition("}")[0] + "}"

    def q(name):
        return ns + name

    resources = m.find(q("resources"))
    build = m.find(q("build"))
    own = next(o for o in c.findall("object") if metaval(o, "name") == "Key_Carrier")
    key = own.get("id")
    compound = resources.find(f"{q('object')}[@id='{key}']")
    ids = {key, *(p.get("id") for p in own.findall("part"))}
    body = next(p for p in own.findall("part") if metaval(p, "name") == "Key_Carrier")
    bid = body.get("id")
    body_node = resources.find(f"{q('object')}[@id='{bid}']")
    native_mesh_sha = sha(ET.tostring(body_node))
    # Preserve the painted source mesh, support blockers and all layer settings for the
    # carrier. Remove the other eight separate build instances before adding the foot.
    if (
        native_mesh_sha
        != "0aafda0b3e3cd26871f474c6e8d90e7e9e1d5b835154b830b1209537244a41ed"
    ):
        raise ValueError(
            "The input carrier resource or original seam paint differs from the checked R100 source"
        )
    if build[0].get("objectid") != key:
        raise ValueError(
            "Expected the carrier to own the first native layer settings record"
        )
    for parent, rows in (
        (resources, [o for o in resources if o.get("id") not in ids]),
        (c, [o for o in c.findall("object") if o is not own]),
        (build, [o for o in build if o.get("objectid") != key]),
        (r, [o for o in r if o.get("id") != "1"]),
    ):
        for o in rows:
            parent.remove(o)
    plate = c.find("plate")
    for it in list(plate.findall("model_instance")):
        if metaval(it, "object_id") != key:
            plate.remove(it)
    # Preserve tilt and vertical position. Put the braced footprint near the middle
    # of the bed with a separate corner for the unchanged native timelapse tower.
    matrix = build[0].get("transform").split()
    matrix[9:11] = ["94", "105"]
    build[0].set("transform", " ".join(matrix))
    meta(own, "brim_width", "3")
    meta(own, "brim_object_gap", "0")
    meta(plate, "plater_name", "R100 carrier with removable stabilizer")
    # Retain the previously qualified extrusion settings. Reduce the rapid moves of
    # this tall single object and bound typical infill acceleration on a moving bed.
    for name, new in [
        ("travel_acceleration", 1500),
        ("default_acceleration", 1500),
        ("travel_speed", 220),
    ]:
        v = profile[name]
        profile[name] = [str(new)] if isinstance(v, list) else str(new)
    title = "Removable low deck ties, shell side braces and two-layer stabilizing foot"
    shape, record = fixture()
    add_modifiers(resources, compound, own, {title: shape}, 897, "normal_part")
    original_tools = [
        metaval(p, "name")
        for p in own.findall("part[@subtype='normal_part']")
        if p.get("id") != bid
    ]
    inventory(
        m, c, profile, expected=("Key_Carrier",), carrier_print_tools=original_tools
    )
    assert sha(ET.tostring(body_node)) == native_mesh_sha
    ET.register_namespace("", ns[1:-1])
    for name, tree in ((model, m), (cfg, c), (layers, r)):
        files[name] = ET.tostring(tree, encoding="utf-8", xml_declaration=True)
    files[prof] = json.dumps(profile, indent=2).encode()
    target = out / "layout.3mf"
    if target.exists():
        raise FileExistsError(target)
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    frame = json.loads(a.frame.read_text())
    previous = frame["parts"]["Key_Carrier"]
    frame["parts"] = {"Key_Carrier": previous}
    aff = previous["assembly_to_machine"]
    aff[0][3] = 94.0
    aff[1][3] = 105.0
    previous["source"] = "exports/models/key-carrier.stl"
    previous["source_relative_to"] = "R100 revision"
    source_hash = sha((a.models / "key-carrier.stl").read_bytes())
    assert (
        source_hash
        == previous["source_sha256"]
        == "61ca4eb1279242b7edbe8de72a66a77b8d0678d31ae493fe19c63b716702c651"
    )
    frame["layout_sha256"] = sha(target.read_bytes())
    frame["print_only_supports"] = original_tools
    frame["stabilizer"] = record
    frame["source_layout_hashes"] = {
        "original": sha(a.layout.read_bytes()),
        "functional_carrier": source_hash,
        "frozen_native_carrier_resource": native_mesh_sha,
    }
    (out / "layout.frame.json").write_text(slug(frame))
    print(
        slug(
            {
                "layout": str(target),
                "record": record,
                "sources": frame["source_layout_hashes"],
            }
        )
    )


if __name__ == "__main__":
    build_plate(arguments())
