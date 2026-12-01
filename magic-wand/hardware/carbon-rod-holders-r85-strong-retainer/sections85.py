"""Trace deposited plastic through both whole forks, the separate latch, and the U's bridge."""
from pathlib import Path
import numpy as np
from shapely import contains_xy, Polygon
from plate85 import LID, OUT, REFERENCE
from beads82 import deposited_layers, pad_perimeter
from sections81 import interval_union
from routes82 import b, v


def chords(local, levels, station, sign, lo, hi):
    """Continuous deposited intervals, clipped to one band, per layer."""
    u, v_local = local.T
    radii, heights, z = levels.T
    distance = np.abs(v_local - station)
    hit = distance < radii
    center = sign * u[hit]
    wings = np.sqrt(radii[hit] ** 2 - distance[hit] ** 2)
    cut_z = z[hit]
    sections = {}
    for layer in np.unique(cut_z):
        rows = cut_z == layer
        left = np.maximum(lo, center[rows] - wings[rows])
        right = np.minimum(hi, center[rows] + wings[rows])
        sections[(layer, heights[hit][rows][0])] = interval_union(zip(left, right))
    return sections


def area(plane):
    return float(
        sum(
            height * sum(hi - lo for lo, hi in spans)
            for (_, height), spans in plane.items()
        )
    )


def measured_bands(local, levels, stations, sign, boundaries):
    return [
        dict(
            v_mm=round(float(station), 3),
            area_mm2=[
                round(area(chords(local, levels, station, sign, lo, hi)), 4)
                for lo, hi in boundaries
            ],
        )
        for station in stations
    ]


def moments(plane):
    """Section modulus in and out of the print plane, from the same surviving bead chords."""
    # Z locations are equally referenced by the slicer; only centroid offsets
    # enter the bending calculation. Values are geometric, not a failure force.
    rectangles = [
        (lo, hi, z - h / 2, z + h / 2)
        for (z, h), spans in plane.items()
        for lo, hi in spans
        if hi > lo
    ]
    sections = np.asarray(rectangles)
    lows, highs = sections[:, [0, 2]], sections[:, [1, 3]]
    size, centres = highs - lows, (highs + lows) / 2
    weights = np.prod(size, axis=1)
    centroid = np.average(centres, axis=0, weights=weights)
    distance = np.maximum(highs.max(axis=0) - centroid, centroid - lows.min(axis=0))
    modulus = (weights[:, None] * ((centres - centroid) ** 2 + size**2 / 12)).sum(
        axis=0
    ) / distance
    widths = {
        round(float(z), 3): round(sum(b - a for a, b in spans), 4)
        for (z, _), spans in plane.items()
        if spans
    }
    return dict(
        in_plane_modulus_mm3=round(float(modulus[0]), 5),
        vertical_modulus_mm3=round(float(modulus[1]), 5),
        layers_with_continuous_plastic=len(widths),
        width_per_layer_mm=widths,
    )


def common_path(uv, values, sign, start, end, bounds):
    # Count only plastic which continues through all eleven planes across each
    # 0.50-mm length. Two large disjoint sections provide no load path.
    positions = np.round(np.arange(start, end + 0.001, 0.05), 3)
    planes = [chords(uv, values, s, sign, *bounds) for s in positions]
    runs = []
    for index in range(len(planes) - 10):
        common = planes[index]
        for other in planes[index + 1 : index + 11]:
            common = {
                layer: interval_union(
                    (max(l, a), min(h, b))
                    for l, h in spans
                    for a, b in other.get(layer, [])
                    if max(l, a) < min(h, b)
                )
                for layer, spans in common.items()
            }
        runs.append(
            dict(
                v_mm=float(positions[index + 5]),
                common_mm2=round(area(common), 4),
                **moments(common)
            )
        )
    return min(runs, key=lambda r: r["common_mm2"])


def sections(folder, exports):
    arc = folder / v.ARCHIVE
    frame = v.read(folder / "layout.frame.json")["parts"][LID]
    pose = np.array(frame["assembly_to_machine"])
    assert np.allclose(pose[:3, :3], np.eye(3))
    body = b.load(exports / frame["source"]).transform(pose[:3])
    count = int(np.ceil(body.bounding_box()[5] / 0.2))
    deposited = deposited_layers(arc, count)[LID]
    cut = pad_perimeter(deposited[:3], body)
    # Exclude disposable helper extrusion before measuring permanent sections.
    keep = []
    for layer, raw in enumerate(deposited, 1):
        outline = Polygon()
        for poly in body.slice(0.2 * layer - 0.1).offset(0.055).to_polygons():
            outline = outline.symmetric_difference(Polygon(poly))
        keep.append(raw[contains_xy(outline, raw[:, 0], raw[:, 1])])
    pts = np.concatenate(keep)
    xy = pts[:, :2] - pose[:2, 3]
    uv = (xy - np.asarray(b.STATION)) @ np.asarray(b.board_matrix())[:2, :2]
    values = np.column_stack((pts[:, 3] / 2, pts[:, 4], pts[:, 2]))
    out = {}
    for name, sign, end in (("left", -1, 17.3), ("right", 1, 8.6)):
        stations = np.unique(
            np.r_[
                np.arange(-4.50, end - 0.6, 0.1),
                1.95,
                4.02,
                8.02,
                [12.13, 12.30, 12.48] if sign == -1 else [],
            ]
        )
        out[name] = measured_bands(
            uv, values, stations, sign, [(0, 15), (0, 5.65), (6.25, 9)]
        )
    # Central bridge carries loads between the two arms. Separate plane, same units.
    bridge = measured_bands(
        uv[:, ::-1], values, [-3.0, -1.5, 0.0, 1.5, 3.0], 1, [(-15, -5.29)]
    )
    summary = {}
    roots = {}
    for name, rows in out.items():
        root = common_path(uv, values, -1 if name == "left" else 1, 0.8, 4.15, (0, 15))
        roots[name] = root
        summary[name + "_root_common_mm2"] = root["common_mm2"]
        summary[name + "_root_v_mm"] = root["v_mm"]
        summary[name + "_hood_and_transition_mm2"] = min(
            r["area_mm2"][0] for r in rows if -4.5 <= r["v_mm"] <= 2.0
        )
        summary[name + "_arm_6_to_7_mm2"] = min(
            r["area_mm2"][0] for r in rows if 6 <= r["v_mm"] <= 7
        )
        if name == "left":
            summary["left_at_transverse_spring_relief_mm2"] = min(
                r["area_mm2"][0] for r in rows if 12.11 <= r["v_mm"] <= 12.49
            )
            summary["left_rigid_backbone_at_slit_mm2"] = min(
                r["area_mm2"][1] for r in rows if 4.2 <= r["v_mm"] <= 12.3
            )
            summary["independent_spring_wing_mm2"] = min(
                r["area_mm2"][2] for r in rows if 4.6 <= r["v_mm"] <= 10.0
            )
    summary["bridge_through_centre_mm2"] = min(r["area_mm2"][0] for r in bridge)
    # Where the carrier lead-in meets the start of the rounded spring slit,
    # report the open slot at its centre on each of the six spring layers.
    slot = {}
    for station in (4.06, 4.20, 4.40, 5.0, 8.0, 10.5):
        gaps = []
        for (_, layer), spans in chords(uv, values, station, -1, 5.0, 6.9).items():
            if not spans:
                continue
            mid = 5.95
            if any(lo <= mid <= hi for lo, hi in spans):
                gaps.append(0.0)
            else:
                left = [hi for lo, hi in spans if hi < mid]
                right = [lo for lo, hi in spans if lo > mid]
                if left and right:
                    gaps.append(round(min(right) - max(left), 4))
        assert len(gaps) == 6, (station, gaps)
        slot[str(station)] = gaps
    assert all(min(slot[str(s)]) > 0.45 for s in (4.40, 5.0, 8.0, 10.5)), slot
    return dict(
        archive_sha256=v.digest(arc),
        mesh_sha256=frame["source_sha256"],
        measurements=summary,
        root_sections=roots,
        spring_slit_by_height_mm=slot,
        rigid_spine=common_path(uv, values, -1, 5.0, 10.5, (0, 5.65)),
        pad=cut,
        forks=out,
        bridge=bridge,
        band_order=[
            "whole side",
            "rigid region inside |u|5.65",
            "spring side outside |u|6.25",
        ],
    )


def compare(folder, baseline):
    new = sections(folder, OUT)
    old = v.read(baseline)
    assert old["archive_sha256"] == v.digest(REFERENCE / v.ARCHIVE)
    x, y = new["measurements"], old["measurements"]
    # The independent latch must remain compliant and the rigid arm must continue
    # past it. R85 strengthens the narrower hood-to-arm joint, preserving the
    # 1.20-mm rail and the necessary travel beside the latch.
    for key in (
        "left_at_transverse_spring_relief_mm2",
        "left_rigid_backbone_at_slit_mm2",
        "independent_spring_wing_mm2",
    ):
        assert x[key] >= y[key] - 0.05, (x, y)
    for side in ("left", "right"):
        root = new["root_sections"][side]
        before = old["root_sections"][side]
        spine = new["rigid_spine"]
        # The slicer can leave staggered seams between roads. The
        # tests read the plastic common to *all* eleven planes over 0.50 mm.
        # Compare area and resistance to bending separately. The overlap is
        # taller and a little narrower than the flat spring-side backbone.
        assert root["common_mm2"] > 3 * before["common_mm2"]
        assert root["common_mm2"] > 0.90 * spine["common_mm2"]
        assert root["vertical_modulus_mm3"] > spine["vertical_modulus_mm3"]
        assert root["in_plane_modulus_mm3"] > 5 * before["in_plane_modulus_mm3"]
        assert (
            root["layers_with_continuous_plastic"]
            >= 2 * before["layers_with_continuous_plastic"]
        )
        assert (
            x[side + "_hood_and_transition_mm2"]
            >= y[side + "_hood_and_transition_mm2"] - 0.05
        ), (x, y)
    assert x["bridge_through_centre_mm2"] >= y["bridge_through_centre_mm2"] - 0.05
    assert len(new["pad"]["layers"][0]["crossings"]) == 1
    assert all(not layer["crossings"] for layer in new["pad"]["layers"][1:])
    assert abs(new["pad"]["section_mm2"] - old["pad"]["section_mm2"]) < 0.07
    new["baseline_archive_sha256"] = old["archive_sha256"]
    new["checks_passed"] = True
    v.write(folder / "retainer-sections.json", new)


if __name__ == "__main__":
    import sys

    if sys.argv[1] == "baseline":
        v.write(Path(sys.argv[2]), sections(REFERENCE, REFERENCE))
    else:
        compare(Path(sys.argv[1]), Path(sys.argv[2]))
