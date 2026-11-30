"""Measure the actual printed stops, bezel, arms and backing of short exposed paths. — GPT-6.2 Astra"""
from pathlib import Path
from zipfile import ZipFile
import json
from functools import lru_cache
import sys

import manifold3d as mf
import numpy as np

import design84 as d
from layers53 import q, roofs51
from openings53 import read_native
from plate84 import digest, read, write
from audit82 import v


def rectangle(x0, x1, z0, z1):
    return mf.CrossSection.square((x1 - x0, z1 - z0)).translate((x0, z0))


def footprints(points):
    if not len(points):
        return mf.CrossSection()
    theta = np.arange(12) * np.pi / 6
    vertices = np.c_[np.cos(theta), np.sin(theta)]
    return mf.CrossSection((points[:, None, :2] + vertices * points[:, None, 3, None] / 2).tolist())


def local_print(plane, points):
    x0, z0, x1, z1 = plane.bounds()
    p = points[
        (points[:, 0] >= x0 - 1)
        & (points[:, 0] <= x1 + 1)
        & (points[:, 1] >= z0 - 1)
        & (points[:, 1] <= z1 + 1)
    ]
    return footprints(p) ^ plane


def sections(points, frame):
    body = d.h.h22.read(d.OUT / (d.HOLDER + "-assembly.stl"))
    levels = np.rint(points[:, 7] * 5).astype(int)
    by_layer = {k: points[levels == k] for k in range(1, 143)}
    x, z, y = frame[:3, 3]
    actual = {}
    for level in (1, 2, 3, 4, 111, 112, 113, 114):
        band = by_layer[level]
        band = band[(abs(band[:, 0] - x) < 19) & (abs(band[:, 1] - z - 13) < 10)].copy()
        band[:, :2] -= [x, z]
        actual[level] = band

    def face(shape, level):
        return shape.transform(frame[:3]).slice((level - 0.5) * 0.2).translate((-x, -z))

    measured = {}
    for level in (1, 2, 3):
        face_area = face(d.end_face(), level)
        real = local_print(face_area, actual[level])
        attachment = face_area ^ (face(body, level) - face_area.offset(-0.45))
        top_strip = face(body, level) ^ rectangle(-3.0, 3.0, 17.0, 18.8)
        measured["bezel_layer_" + str(level)] = dict(
            continuous_top_wall_mm2=local_print(top_strip, actual[level]).area(),
            design_mm2=face_area.area(),
            deposited_mm2=real.area(),
            perimeter_mm2=(attachment ^ real).area(),
            CAD_perimeter_mm2=attachment.area(),
        )
    for sx in (-1, 1):
        side = "left" if sx < 0 else "right"
        half = rectangle(-12, 0, 7, 18) if sx < 0 else rectangle(0, 12, 7, 18)
        front = face(d.front_pads(), 4) ^ half
        real = local_print(front, actual[4])
        backed = real ^ local_print(front, actual[3])
        measured["front_" + side] = dict(
            layer=4, design_mm2=front.area(), deposited_mm2=real.area(), backing_previous_mm2=backed.area()
        )
        stop = face(d.rear_stops(), 112) ^ half ^ rectangle(-9, 9, 12.12, 13.08)
        lip = local_print(stop, actual[112])
        lower = rectangle(-7.31, -5.98, 11.56, 12.16) if sx < 0 else rectangle(5.98, 7.31, 11.1, 12.16)
        shelf = local_print(lower, actual[111])
        first = local_print(lower, actual[112])
        # A part of the vertical lip is deposited over its existing side wall, and
        # its inboard end is supported by the shelf and roads already on the layer.
        contact = local_print(stop, actual[111])
        straight = rectangle(-6.92, -6.20, 12.12, 12.84) if sx < 0 else rectangle(6.20, 6.92, 12.12, 12.84)
        touch = lip ^ straight
        measured["rear_" + side] = dict(
            first_layer=112,
            face_height_mm=22.20,
            design_mm2=stop.area(),
            deposited_mm2=lip.area(),
            under_lip_previous_mm2=(lip ^ contact).area(),
            flat_edge_contact_mm2=touch.area(),
            shelf_to_first_mm2=(shelf ^ first).area(),
            flat_contact_on_three_layers_mm2=[
                local_print(straight, actual[k]).area() for k in (112, 113, 114)
            ],
        )
    arms = {}
    for az in (7.26, 8.85, 10.25, 10.55, 11.65):
        parts = body.slice(az).decompose()
        assert len(parts) == (8 if az < 9 else 2), (az, len(parts))
        row = []
        for part in parts:
            x0, y0, x1, y1 = part.bounds()
            if y0 > 20.5 or (az >= 9 and x0 < -10):
                continue
            coverage = 0.0
            for layer, band in by_layer.items():
                ay = y - (layer - 0.5) * 0.2
                if ay < y0 - 0.1 or ay > y1 + 0.1:
                    continue
                # At this horizontal section the bead cylinders cut intervals in X.
                # Form the exact union of those X intervals through the 0.2 mm layer.
                delta = (band[:, 1] - z) - az
                radius = band[:, 3] / 2
                keep = (abs(delta) < radius) & (band[:, 0] > x + x0 - 0.8) & (band[:, 0] < x + x1 + 0.8)
                if not np.any(keep):
                    continue
                centres = band[keep, 0] - x
                half = np.sqrt(np.maximum(0, radius[keep] ** 2 - delta[keep] ** 2))
                pairs = sorted(zip(centres - half, centres + half))
                intervals = []
                for lo, hi in pairs:
                    if not intervals or lo > intervals[-1][1]:
                        intervals.append([lo, hi])
                    else:
                        intervals[-1][1] = max(intervals[-1][1], hi)
                for lo, hi in intervals:
                    if hi - lo > 1e-6:
                        coverage += (part ^ rectangle(lo, hi, ay - 0.1, ay + 0.1)).area()
            row.append(
                dict(
                    bounds_xy_mm=[round(a, 3) for a in part.bounds()],
                    CAD_mm2=round(part.area(), 3),
                    deposited_mm2=round(coverage, 3),
                )
            )
        assert len(row) == (7 if az < 9 else 1), (az, row)
        arms[str(az)] = row
    return measured, arms


def fine_spans(lines, offset, flags):
    starts = {
        round(float(line.split(":")[1]) * 5): i
        for i, line in enumerate(lines)
        if line.startswith("; Z_HEIGHT:")
    }
    result = []
    for flag in flags:
        layer = flag["layer"]
        first = starts[layer - 2]
        block = "\n".join(lines[first : starts[layer + 1]])
        points, _, _ = q.extrusion_points(block, 0.02)
        numbers, seq, speed, fan = roofs51.map_moves(q, block, len(points), step=0.02)
        numbers += first
        xy = points[:, :2] + offset
        levels = np.rint(points[:, 7] * 5).astype(int)
        line_a, line_b = flag["gcode_lines"]
        hit = (numbers >= line_a) & (numbers <= line_b) & (levels == layer)
        assert np.any(hit), (layer, line_a)
        cursor = int(np.flatnonzero(hit)[len(np.flatnonzero(hit)) // 2])
        sequence = seq[cursor]
        ids = np.flatnonzero((levels == layer) & (seq == sequence))
        near = np.all(np.abs(xy - np.asarray(flag["midpoint_machine_xy"])) < 6.0, axis=1)
        earlier = np.flatnonzero(near & ((levels == layer - 1) | ((levels == layer) & (seq < sequence))))

        def backed(ix):
            delta = xy[earlier] - xy[ix]
            return np.any(
                np.sum(delta**2, axis=1) <= (0.5 * (points[earlier, 3] + points[ix, 3]) - 0.03) ** 2
            )

        match = np.intersect1d(ids, np.flatnonzero(hit))
        false = [j for j in match if not backed(j)]
        spans = []
        while false:
            ix = false[0]
            a = b = ix
            while a > ids[0] and not backed(a):
                a -= 1
            while b < ids[-1] and not backed(b):
                b += 1
            length = float(np.linalg.norm(np.diff(xy[a : b + 1], axis=0), axis=1).sum())
            spans.append(
                dict(
                    length_mm=round(length, 3),
                    both_ends=bool(backed(a) and backed(b)),
                    either_end=bool(backed(a) or backed(b)),
                    line_bounds=[int(numbers[a]), int(numbers[b])],
                )
            )
            false = [i for i in false if i > b]
        result.append(
            dict(
                layer=layer,
                gcode_lines=flag["gcode_lines"],
                speed_mm_s=round(float(speed[cursor]), 2),
                fan_percent=round(float(fan[cursor]) * 100),
                spans=spans,
            )
        )
    return result


def stop_paths(lines, offset, frame):
    """Replay the first rear-stop layer in deposition order, including its two landing shelves. — GPT-6.2 Astra"""
    marks = {
        round(float(s.split(":")[1]) * 5): i for i, s in enumerate(lines) if s.startswith("; Z_HEIGHT:")
    }
    first = marks[110]
    block = "\n".join(lines[first : marks[113]])
    pts, _, _ = q.extrusion_points(block, 0.03)
    nums, seq, feed, fan = roofs51.map_moves(q, block, len(pts), step=0.03)
    xy = pts[:, :2] + offset - frame[:2, 3]
    levels = np.rint(pts[:, 7] * 5).astype(int)
    rows = {}
    for side, sign in [("left", -1), ("right", 1)]:
        near = (abs(xy[:, 0] - sign * 7.2) < 3.2) & (abs(xy[:, 1] - 12.6) < 2.8)
        pool = np.flatnonzero(near & np.isin(levels, [111, 112]))
        sel = np.flatnonzero(
            near
            & (levels == 112)
            & (xy[:, 0] * sign > 5.85)
            & (xy[:, 0] * sign < 7.45)
            & (xy[:, 1] > 12.0)
            & (xy[:, 1] < 13.2)
        )
        assert len(sel) > 40

        @lru_cache(maxsize=None)
        def backed(i):
            ids = pool[(levels[pool] == 111) | (seq[pool] < seq[i])]
            delta = xy[ids] - xy[i]
            return np.any(np.sum(delta**2, axis=1) <= ((pts[ids, 3] + pts[i, 3]) * 0.5 - 0.03) ** 2)

        spans = set()
        for i in sel:
            if backed(i):
                continue
            a = b = i
            while a > 0 and seq[a - 1] == seq[i] and not backed(a):
                a -= 1
            while b + 1 < len(pts) and seq[b + 1] == seq[i] and not backed(b):
                b += 1
            spans.add((int(a), int(b)))
        lengths = [
            dict(
                length_mm=round(float(np.linalg.norm(np.diff(xy[a : b + 1], axis=0), axis=1).sum()), 3),
                both_ends=bool(backed(a) and backed(b)),
                either_end=bool(backed(a) or backed(b)),
            )
            for a, b in sorted(spans)
        ]
        rows[side] = dict(
            samples=len(sel),
            layer=112,
            speed_range_mm_s=[float(feed[sel].min()), float(feed[sel].max())],
            fan_range_percent=[round(float(fan[sel].min()) * 100), round(float(fan[sel].max()) * 100)],
            first_face_spans=lengths,
        )
    return rows


def verify(report):
    assert -1e-5 <= report["lowest_extrusion_mm"] <= 1e-5
    for side in ("left", "right"):
        front = report["faces"]["front_" + side]
        rear = report["faces"]["rear_" + side]
        assert front["backing_previous_mm2"] > 1.70 and rear["deposited_mm2"] > 2.30
        assert min(rear["flat_contact_on_three_layers_mm2"]) > 0.48
        assert rear["under_lip_previous_mm2"] > 0.40 and rear["shelf_to_first_mm2"] > 0.60
        assert report["stop_roads"][side]["speed_range_mm_s"][1] <= 16.01
    for k in (1, 2, 3):
        row = report["faces"]["bezel_layer_" + str(k)]
        assert row["deposited_mm2"] / row["design_mm2"] > 0.98 and row["continuous_top_wall_mm2"] > 9.3
    for rows in report["load_sections"].values():
        assert all(r["deposited_mm2"] > 0.90 * r["CAD_mm2"] for r in rows)
    for flag in report["flagged_spans"]:
        assert all(r["either_end"] and r["length_mm"] <= 1.66 for r in flag["spans"])
        if flag["layer"] != 7:
            assert all(r["both_ends"] for r in flag["spans"])


def inspect(folder):
    archive = folder / v.ARCHIVE
    frame = np.asarray(read(folder / "layout.frame.json")["parts"][d.HOLDER]["assembly_to_machine"])
    points, labels = read_native(archive)
    flags = read(folder / "layers.json")["parts"][d.HOLDER]["runs_requiring_review"]
    with ZipFile(archive) as f:
        lines = f.read("Metadata/plate_1.gcode").decode().splitlines()
        offset = np.fromstring(
            json.loads(f.read("Metadata/project_settings.config"))["extruder_offset"][0], sep="x"
        )
    spans = fine_spans(lines, offset, flags)
    faces, arms = sections(points, frame)
    report = dict(
        archive_sha256=digest(archive),
        faces=faces,
        load_sections=arms,
        flagged_spans=spans,
        stop_roads=stop_paths(lines, offset, frame),
        lowest_extrusion_mm=float(np.min(points[:, 7] - points[:, 4])),
    )
    write(folder / "structural-sections.json", report)
    verify(report)
    print(folder.name, json.dumps(report["stop_roads"]), flush=True)
    return report


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        inspect(Path(arg))
