"""Measure the two independently sliced bead envelopes at both shortened rail noses."""
from itertools import product
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import json
import sys
import manifold3d as mf
import numpy as np
from shapely import points, buffer, union_all
from openings53 import paths
from plate85 import LID, CARRIER
from fit85 import b, d, v

STEP = 0.035
REGION = ((7.17, 8.55), (2.0, 3.32), (11.96, 14.0))


def toolpaths(archive, frame, name):
    # Work only in the layers surrounding the local feature; maintain normal
    # native per-object markers and move state throughout each complete block.
    lo, hi = REGION[0]
    corners = np.asarray(
        [b.board_point(u, z) for u, z in product((-hi - 1, hi + 1), (1.0, 5.0))]
    )
    xyz = np.array([[x, y, h, 1.0] for x, y in corners for h in (10.5, 15.5)])
    machine = (frame @ xyz.T).T
    low, high = machine[:, :3].min(axis=0) - 1, machine[:, :3].max(axis=0) + 1
    with ZipFile(archive) as z:
        text = z.read("Metadata/plate_1.gcode").decode()
        offset = np.fromstring(
            json.loads(z.read("Metadata/project_settings.config"))["extruder_offset"][
                0
            ],
            sep="x",
        )
        uid = int(
            next(
                o
                for o in ET.fromstring(z.read("Metadata/slice_info.config"))
                .find("plate")
                .findall("object")
                if o.get("name") == name
            ).get("identify_id")
        )
    blocks = text.split("; CHANGE_LAYER")
    chosen = []
    for block in blocks[1:]:
        line = next(
            (s for s in block.splitlines()[:12] if s.startswith("; Z_HEIGHT:")), None
        )
        if line and low[2] <= float(line.split(":")[1]) <= high[2]:
            chosen.append(block)
    assert chosen
    samples, _, _ = paths.extrusion_points("; CHANGE_LAYER".join(chosen), STEP)
    samples[:, :2] += offset
    samples = samples[
        (samples[:, 6] == uid)
        & np.all(samples[:, :3] >= low, axis=1)
        & np.all(samples[:, :3] <= high, axis=1)
    ]
    assert len(samples) > 50
    return samples


def sample_body(cloud, frame, patch, padding):
    bbox = np.array(patch.transform(frame[:3]).bounding_box()).reshape(2, 3)
    nearby = cloud[
        np.all(cloud[:, :3] >= bbox[0] - 0.8, axis=1)
        & np.all(cloud[:, :3] <= bbox[1] + 0.8, axis=1)
    ]
    layers = []
    for tz in np.unique(nearby[:, 7]):
        rows = nearby[nearby[:, 7] == tz]
        widths = rows[:, 3]
        height = np.unique(rows[:, 4])
        assert len(height) == 1
        # 48-sided inscribed circles; the larger envelope accounts for both
        # the unsampled distance to the next centre and the sub-.001 mm facet sag.
        hits = union_all(
            buffer(points(rows[:, :2]), widths / 2 + padding, quad_segs=12)
        )
        polys = [hits] if hits.geom_type == "Polygon" else hits.geoms
        rings = [
            np.asarray(line.coords)[:-1].tolist()
            for poly in polys
            for line in [poly.exterior, *poly.interiors]
        ]
        shape = (
            mf.CrossSection(rings, mf.FillRule.EvenOdd)
            .extrude(float(height[0]))
            .translate((0, 0, float(tz - height[0])))
        )
        layers.append(shape)
    return b.union(layers).transform(np.linalg.inv(frame)[:3]) ^ patch


def examine(folder):
    arc = folder / v.ARCHIVE
    frames = {
        k: np.asarray(r["assembly_to_machine"])
        for k, r in v.read(folder / "layout.frame.json")["parts"].items()
    }
    clouds = {name: toolpaths(arc, frames[name], name) for name in (LID, CARRIER)}
    result = {}
    for side in (-1.0, 1.0):

        def window(pad):
            x = sorted(side * n for n in REGION[0])
            return b.to_world(
                b.box(
                    x[0] - pad,
                    x[1] + pad,
                    REGION[1][0] - pad,
                    REGION[1][1] + pad,
                    REGION[2][0] - pad,
                    REGION[2][1] + pad,
                )
            )

        for padding, label in [(0.0, "sampled"), (STEP / 2 + 0.001, "outer_bound")]:
            moving = sample_body(clouds[LID], frames[LID], window(0), padding)
            fixed = sample_body(clouds[CARRIER], frames[CARRIER], window(0.75), padding)
            assert moving.volume() > 0.2 and fixed.volume() > 0.2
            rot = np.asarray(b.board_matrix())[:, :3]
            for lateral, advance in product((-0.20, 0.0, 0.34), (0.0, 0.12)):
                shift = rot @ np.array([lateral, advance, 0])
                moved = moving.translate(shift)
                key = f"{side:+.0f} side, {lateral:+.2f} lateral, {advance:+.2f} inward"
                row = result.setdefault(key, {})
                row[label] = dict(
                    gap_mm=round(float(moved.min_gap(fixed, 2)), 5),
                    overlap_mm3=round(max(0.0, (moved ^ fixed).volume()), 6),
                )
    v.write(
        folder / "rail-noses.json",
        dict(
            archive_sha256=v.digest(arc),
            native_xy_sample_interval_mm=STEP,
            outer_envelope_radial_padding_mm=STEP / 2 + 0.001,
            moving_window_abs_u_v_z=REGION,
            poses=result,
        ),
    )
    print(
        "Minimum printed gap, maximum overlap",
        *[
            min(r[k]["gap_mm"] for r in result.values())
            for k in ("sampled", "outer_bound")
        ],
        max(r["outer_bound"]["overlap_mm3"] for r in result.values()),
        flush=True,
    )


if __name__ == "__main__":
    examine(Path(sys.argv[1]))
