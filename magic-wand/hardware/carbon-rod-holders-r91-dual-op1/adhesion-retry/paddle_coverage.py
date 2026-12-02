"""Compare swept bead areas where split and rearranged paths foil sample matching."""
from collections import defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import manifold3d as mf
import numpy as np
from shapely import LineString, Polygon, unary_union
import trimesh

from plate_retry import RELEASE

ARCHIVE = "OP1-hinge.gcode.3mf"
TOLERANCE = {1: 0.065, 2: 0.008, 24: 0.008}
# Linearization sagitta is <0.00013 mm on arcs. A 32-segment quadrant on a
# bead cap is also accurate within 0.00013 mm for these <0.8 mm wide paths.
QUADRANT = 32


def stroke(start, end, cmd, args, width):
    points = [start, end]
    if cmd in ("G2", "G3"):
        assert "R" not in args and ("I" in args or "J" in args)
        centre = start + [args.get("I", 0), args.get("J", 0)]
        p, q = start - centre, end - centre
        radius = np.linalg.norm(p)
        angle = math.atan2(p[1], p[0])
        sweep = (math.atan2(q[1], q[0]) - angle) % (2 * math.pi)
        if cmd == "G2":
            sweep -= 2 * math.pi
        if abs(sweep) < 1e-12:
            sweep = 2 * math.pi
        count = max(2, math.ceil(abs(sweep) * math.sqrt(radius / 0.001)))
        angles = np.linspace(angle, angle + sweep, count + 1)
        points = centre + radius * np.c_[np.cos(angles), np.sin(angles)]
        points[0], points[-1] = start, end
    return LineString(points).buffer(width / 2, quad_segs=QUADRANT)


def bead_shapes(archive):
    groups = {layer: defaultdict(list) for layer in TOLERANCE}
    xy = np.zeros(2)
    layer, owner, width = 0, -1, 0.42
    relative_xyz, relative_e = False, True
    feature = ""
    with ZipFile(archive) as file:
        rows = ElementTree.fromstring(file.read("Metadata/slice_info.config")).find(
            "plate"
        )
        (paddle,) = [
            int(row.get("identify_id"))
            for row in rows.findall("object")
            if row.get("name") == "Touch_Paddle"
        ]
        config = json.loads(file.read("Metadata/project_settings.config"))
        assert np.allclose(np.fromstring(config["extruder_offset"][0], sep="x"), [0, 0])
        for raw in file.open("Metadata/plate_1.gcode"):
            text = raw.decode().strip()
            if text.startswith("; Z_HEIGHT:"):
                layer = round(float(text.split(":")[1]) * 5)
                if layer > max(TOLERANCE):
                    break
            elif text.startswith("; start printing object,"):
                owner = int(text.rsplit(":", 1)[1])
            elif text.startswith("; stop printing object,"):
                owner = -1
            elif text.startswith("; FEATURE:"):
                feature = text.split(":", 1)[1].strip()
            elif text.startswith("; LINE_WIDTH:"):
                width = float(text.split(":")[1])
            words = text.partition(";")[0].split()
            if not words:
                continue
            cmd = words[0]
            if cmd in ("G90", "G91"):
                relative_xyz = cmd == "G91"
            if cmd in ("M82", "M83"):
                relative_e = cmd == "M83"
            if cmd not in ("G0", "G1", "G2", "G3", "G92"):
                continue
            args = {w[0]: float(w[1:]) for w in words[1:] if w[0] in "XYEIJR"}
            if relative_xyz and cmd != "G92":
                end = xy + [args.get("X", 0), args.get("Y", 0)]
            else:
                end = np.array([args.get("X", xy[0]), args.get("Y", xy[1])])
            if owner == paddle and layer in TOLERANCE and cmd != "G92":
                assert relative_e
                has_length = np.any(xy != end) or cmd in ("G2", "G3")
                if has_length and args.get("E", 0) > 0:
                    assert 0 < width < 0.8
                    groups[layer][feature].append(stroke(xy, end, cmd, args, width))
            xy = end
    return groups


def functional_stock():
    frame = json.loads((RELEASE / "layout.frame.json").read_text())["parts"][
        "Touch_Paddle"
    ]
    source = RELEASE / frame["source"]
    assert sha256(source.read_bytes()).hexdigest() == frame["source_sha256"]
    mesh = trimesh.load_mesh(source)
    return mf.Manifold(
        mf.Mesh(
            np.asarray(mesh.vertices, dtype="f"), np.asarray(mesh.faces, dtype="uint32")
        )
    ).transform(np.asarray(frame["assembly_to_machine"])[:3])


def compare(archive, baseline, stock):
    trial = bead_shapes(archive)
    records = {}
    for layer, limit in TOLERANCE.items():
        before = baseline[layer]
        after = trial[layer]
        assert before.keys() == after.keys()
        areas = [
            unary_union([bead for beads in group.values() for bead in beads])
            for group in (before, after)
        ]
        section = Polygon()
        for loop in stock.slice(0.2 * layer - 0.1).to_polygons():
            section = section.symmetric_difference(Polygon(loop))
        assert section.area > 0
        directions = {}
        for name, (one, other) in zip(("lost", "gained"), (areas, areas[::-1])):
            outside = one.difference(other.buffer(limit, quad_segs=QUADRANT))
            assert outside.is_empty, (layer, name, outside.area, outside.bounds)
            # At the tight 0.008 mm reference, the only first-layer change is
            # inside the actual paddle. The release pad/ties stay inside it.
            significant = one.difference(other.buffer(0.008, quad_segs=QUADRANT))
            away_from_stock = significant.difference(section).area
            assert away_from_stock < 1e-9, (name, layer, away_from_stock)
            directions[name] = dict(
                affected_area_mm2=round(one.difference(other).area, 6),
                area_beyond_tolerance_mm2=0.0,
                area_off_stock_beyond_008_mm2=round(away_from_stock, 8),
            )
        if layer == 1:
            for feature in before:
                if feature != "Bottom surface":
                    assert unary_union(before[feature]).equals(
                        unary_union(after[feature])
                    ), feature
        records[str(layer)] = dict(
            tolerance_mm=limit,
            passed=True,
            released_area_mm2=round(areas[0].area, 5),
            retry_area_mm2=round(areas[1].area, 5),
            **directions
        )
    return dict(
        archive_sha256=sha256(archive.read_bytes()).hexdigest(),
        original_archive_sha256=sha256((RELEASE / ARCHIVE).read_bytes()).hexdigest(),
        bead_cap_quadrant_segments=QUADRANT,
        original_first_layer_perimeters_identical=True,
        layers=records,
        passed=True,
    )


if __name__ == "__main__":
    original = bead_shapes(RELEASE / ARCHIVE)
    stock = functional_stock()
    for path in sys.argv[1:]:
        folder = Path(path)
        report = compare(folder / ARCHIVE, original, stock)
        (folder / "paddle-occupied.json").write_text(
            json.dumps(report, indent=2) + "\n"
        )
        print(report["archive_sha256"], "verified", flush=True)
