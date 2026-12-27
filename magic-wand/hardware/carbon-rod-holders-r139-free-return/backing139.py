"""Rebuild R139's complete overnight kit with removable backing only. No device access.

Keep the original slice as the record of the first run. The complete assembly
and all fitted meshes still come from plate139. GPT-6.3 Astra.
"""
import sys
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree as ET

import manifold3d as mf
import numpy as np

import plate139 as base
from plate134 import feet
from plate129 import add_modifiers
from design125 import box

OUT = base.OUT / "supported"
LAYOUT = OUT / "layout.3mf"
FILE = "R139-Backed-Entry-Full-Wand-A1-mini-PETG-print-only.3mf"
PAD_ID = "7100"
TOP = 5.4


def support():
    """Back the carbon rod entrance and the two shoulders where it joins the deck."""
    # Use the named 'Cell edge pad' in its own print coordinates. Preserve
    # clearance down the bore. The split also gives the pad room to flex.
    shape = mf.Manifold.cylinder(TOP, 5.43, 5.43, 96)
    shape += box((-4.03, 2.52, 0.0), (4.03, 5.84, TOP))
    for sign in (-1, 1):
        x1, x2 = sorted((2.64 * sign, 3.97 * sign))
        shape += box((x1, 5.02, 0.0), (x2, 6.53, TOP))
    shape -= mf.Manifold.cylinder(TOP + 0.6, 4.12, 4.12, 96).translate((0.0, 0.0, -0.25))
    return shape - box((-0.64, -6.0, -0.1), (0.64, 0.0, TOP + 0.6))


def unchanged(layout):
    """Compare each installed mesh and all placements, independent of the new scrap pad."""
    _, model, options, _ = base.unpack(layout)
    root = model.find("{*}resources")

    def faces(key):
        item = root.find("{*}object[@id='%s']/{*}mesh" % key)
        assert item is not None
        return ET.tostring(item)

    bodies = {
        p.get("id"): faces(p.get("id"))
        for p in options.findall("object/part[@subtype='normal_part']")
        if p.get("id") != PAD_ID
    }
    return bodies, ET.tostring(model.find("{*}build"))


def generate():
    """Derive the supported layout from the checked R139 layout. Never overwrite its files."""
    OUT.mkdir(parents=True, exist_ok=True)
    frame = base.read(base.LAYOUT.with_suffix(".frame.json"))
    assert frame["layout_sha256"] == base.sha(base.LAYOUT)
    data, mesh, cfg, ranges = base.unpack(base.LAYOUT)
    items = mesh.find("{*}resources")
    obj = cfg.find("object")
    item = mesh.find("{*}build/{*}item")
    assert base.metaval(obj, "name") == base.CARRIER and obj.get("id") == item.get("objectid")
    assert base.metaval(obj.find(f"part[@id='{PAD_ID}']"), "name") == "Cell edge pad"
    row = frame["parts"][base.CARRIER]
    # The original and the supported layouts are sibling directories.
    for name, entry in frame["parts"].items():
        source = (OUT / entry["source"]).resolve(strict=True)
        assert base.sha(source) == entry["source_sha256"]
        base.binding(name, source)
    transform = np.linalg.inv(base.pose(item)) @ row["assembly_to_machine"]
    assert np.allclose(transform[:3, :3], [[1, 0, 0], [0, 0, 1], [0, -1, 0]])
    body = base.r108.load(OUT / row["source"]).transform(transform[:3])
    pad = feet(body)[0]
    prop = support()
    joint = (pad ^ prop).volume()
    distance = body.min_gap(prop, 1.0)
    assert joint > 5.0 and 0.199 < distance < 0.202, (joint, distance)
    merged = base.r110.on_grid(pad + prop)
    base.r110.tight("Cell edge pad", merged)
    assert len(merged.decompose()) == 1
    base.export(items, obj, merged, PAD_ID)

    # The transverse deck above the window has no direct route to the
    # build plate. Enforce only there and keep the override on the carrier.
    base.pair.put(obj, "support_on_build_plate_only", "0")
    parent = items.find("{*}object[@id='%s']" % obj.get("id"))
    block = box((-10.68, 5.25, 22.68), (5.28, 11.15, 23.41))
    add_modifiers(items, parent, obj, {"Deck edge": block}, 7300, "support_enforcer")
    frame["parent_layout_sha256"] = base.sha(base.LAYOUT)
    frame["rod_entry_support"] = dict(
        pad_joint_mm3=round(joint, 4),
        face_gap_mm=round(distance, 4),
        added_mm3=round(merged.volume() - pad.volume(), 4),
    )
    target = base.write(OUT, data, mesh, cfg, ranges, frame)
    base.save_frame(target, frame)
    assert unchanged(target) == unchanged(base.LAYOUT)
    base.checks.NAMES = base.NAMES
    base.checks.check_layout(target, base.FIXTURES)
    return target


def recipe():
    return SimpleNamespace(
        PLATE=OUT,
        LAYOUT=LAYOUT,
        KIT=FILE,
        SOURCE=base.LAYOUT,
        NAMES=base.NAMES,
        CREDIT=base.CREDIT,
        TIES=base.TIES,
        FIXTURES=base.FIXTURES,
        SCOPE=base.SCOPE,
    )


if __name__ == "__main__":
    work = Path(sys.argv[1])
    first = base.reslice(generate(), work / "primary")
    base.reslice(first, work / "reopened")
