"""Measure the six layers of each functional pin clip separately from its disposable square pad. — GPT-6.2 Astra"""
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import json
import sys
import numpy as np
from shapely import Polygon, STRtree, contains_xy, points as point_geometry
from audit82 import v, b
from beads82 import pad_perimeter
from layers53 import q, roofs51
from keyplate84 import HERE, EXPORTS, CLIPS
from depositkit import unique_grid

sys.path.insert(0, str(HERE.parent))
from sections84 import footprints


def inspect(archive, frame, owner_source):
    with ZipFile(archive) as z:
        gcode = z.read("Metadata/plate_1.gcode").decode()
        conf = json.loads(z.read("Metadata/project_settings.config"))
        ids = {
            o.get("name"): int(o.get("identify_id"))
            for o in ET.fromstring(z.read("Metadata/slice_info.config"))
            .find("plate")
            .findall("object")
        }
    lines = gcode.splitlines()
    stop = next(i for i, s in enumerate(lines) if s.startswith("; Z_HEIGHT: 2.2"))
    lines = lines[:stop]
    text = "\n".join(lines)
    pts, names, _ = q.extrusion_points(text, 0.06)
    nos, sequences, speeds, fans = roofs51.map_moves(q, text, len(pts), step=0.06)
    pts[:, :2] += np.fromstring(conf["extruder_offset"][0], sep="x")
    level = np.rint(pts[:, 7] * 5).astype(int)
    opts = np.empty((len(lines), 3))
    current = [0, 0, 0]
    for i, line in enumerate(lines):
        tokens = line.partition(";")[0].split()
        if tokens and tokens[0] in ("M201", "M204"):
            args = {t[0]: float(t[1:]) for t in tokens[1:] if t[0] in "XYS"}
            if tokens[0] == "M201":
                current[:2] = [args.get(k, vv) for k, vv in zip("XY", current[:2])]
            else:
                current[2] = args.get("S", current[2])
        opts[i] = current
    result = {}
    for name in ["Pin_Clip", "Pin_Clip_Spare"]:
        pose = np.array(frame[name]["assembly_to_machine"])
        solid = b.load(owner_source).transform(pose[:3])
        owner = pts[:, 6] == ids[name]
        rows = []
        prev = None
        lohi = solid.bounding_box()
        for layer in range(1, 7):
            z = layer * 0.2 - 0.1
            shape = solid.slice(z)
            sel = np.flatnonzero(owner & (level == layer))
            partial = footprints(pts[sel])
            real = partial ^ shape
            poly = Polygon()
            for loop in shape.to_polygons():
                poly = poly.symmetric_difference(Polygon(loop))
            inside = sel[contains_xy(poly.buffer(0.02), pts[sel, 0], pts[sel, 1])]
            details = {}
            for feat in set(pts[inside, 5].astype(int)):
                ix = inside[pts[inside, 5] == feat]
                mx = ix[np.argmax(speeds[ix])]
                first = float(np.min(speeds[ix]))
                last = float(np.max(speeds[ix]))
                same = ix[nos[ix] == nos[mx]]
                length = float(
                    np.linalg.norm(np.diff(pts[same, :2], axis=0), axis=1).sum()
                )
                details[names[feat]] = dict(
                    feed_range_mm_s=[round(first, 2), round(last, 2)],
                    max_road_length_in_body_mm=round(length, 3),
                    max_feed_road=int(nos[mx]),
                    commanded_accel_and_axis_caps_mm_s2=[
                        opts[nos[mx] - 1, 2],
                        *opts[nos[mx] - 1, :2],
                    ],
                    cooling_percent=sorted(
                        set(round(float(f) * 100, 1) for f in fans[ix])
                    ),
                )
            rows.append(
                dict(
                    layer=layer,
                    cad_body_mm2=round(shape.area(), 4),
                    actual_body_mm2=round(real.area(), 4),
                    connected_body_islands_mm2=sorted(
                        round(s.area(), 4) for s in real.decompose()
                    ),
                    prior_backing_mm2=None
                    if prev is None
                    else round((real ^ prev).area(), 4),
                    body_and_pad_islands_mm2=sorted(
                        round(s.area(), 4) for s in partial.decompose()
                    ),
                    features=details,
                )
            )
            prev = real
        ties = pad_perimeter([pts[owner & (level == n)] for n in range(1, 7)], solid)
        after = [int(np.sum(owner & (level == n))) for n in (7, 8, 9)]
        result[name] = dict(
            source_sha256=v.digest(owner_source),
            bounds=lohi,
            rows=rows,
            six_layer_cut=ties,
            owner_samples_layers_7_8_9=after,
        )
    return result


def measure(folder):
    frame = v.read(folder / "layout.frame.json")["parts"]
    rows = inspect(folder / v.ARCHIVE, frame, EXPORTS / frame["Pin_Clip"]["source"])
    for name, data in rows.items():
        assert data["source_sha256"] == frame[name]["source_sha256"] and data[
            "owner_samples_layers_7_8_9"
        ] == [0, 0, 0]
        assert data["rows"][0]["actual_body_mm2"] >= 17.75
        assert all(len(row["connected_body_islands_mm2"]) == 1 for row in data["rows"])
        assert len(data["rows"][0]["body_and_pad_islands_mm2"]) == 1
        assert 0.53 <= data["six_layer_cut"]["section_mm2"] <= 0.57
        assert all(
            row["prior_backing_mm2"] >= 0.93 * row["actual_body_mm2"]
            for row in data["rows"][1:]
        )
        for row in data["rows"]:
            assert max(max(x["feed_range_mm_s"]) for x in row["features"].values()) <= (
                30.01 if row["layer"] == 1 else 35.01
            )
    v.write(
        folder / "six-layer-clip.json",
        dict(archive_sha256=v.digest(folder / v.ARCHIVE), parts=rows),
    )
    return rows


def first_layer_samples(archive):
    """Get both clips' first-layer road positions, widths and heights on the donor comparison grid. — GPT-6.2 Astra"""
    with ZipFile(archive) as z:
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
        stop = next(
            i for i, line in enumerate(lines) if line.startswith("; Z_HEIGHT: 0.4")
        )
        ids = {
            o.get("name"): int(o.get("identify_id"))
            for o in ET.fromstring(z.read("Metadata/slice_info.config"))
            .find("plate")
            .findall("object")
        }
        settings = json.loads(z.read("Metadata/project_settings.config"))
    pts, _, _ = q.extrusion_points("\n".join(lines[:stop]), 0.12)
    pts[:, :2] += np.fromstring(settings["extruder_offset"][0], sep="x")
    return {
        n: unique_grid(
            pts[(pts[:, 6] == ids[n]) & (abs(pts[:, 7] - 0.2) < 0.001)][:, [0, 1, 3, 4]]
        )
        for n in CLIPS
    }


def disposable_floor(folder):
    """Locate every first-layer difference above one sampling interval relative to the functional clip. — GPT-6.2 Astra"""
    from keyplate84 import kit

    donor = kit.EXPORTS / kit.ARCHIVE
    candidate = folder / kit.ARCHIVE
    old = first_layer_samples(donor)
    new = first_layer_samples(candidate)
    frames = kit.read(folder / "layout.frame.json")["parts"]
    report = {}
    for n in CLIPS:
        row = frames[n]
        bounds = (
            b.load(EXPORTS / row["source"])
            .transform(np.asarray(row["assembly_to_machine"])[:3])
            .bounding_box()
        )
        bounds = np.asarray(bounds).reshape(2, 3)[:, :2]
        measures = {}
        for key, origin, target in (
            ("previous_to_trial", old[n], new[n]),
            ("trial_to_previous", new[n], old[n]),
        ):
            tree = STRtree(point_geometry(target[:, :2]))
            (items, matches), distance = tree.query_nearest(
                point_geometry(origin[:, :2]), all_matches=False, return_distance=True
            )
            assert np.array_equal(items, np.arange(len(origin)))
            width_extra = np.maximum(0, origin[:, 2] - target[matches, 2]) / 2
            change = (
                distance + width_extra + np.abs(origin[:, 3] - target[matches, 3])
            ) / 1000
            xy = origin[:, :2] / 1000
            distance_to_body = np.linalg.norm(
                np.maximum(0, np.maximum(bounds[0] - xy, xy - bounds[1])), axis=1
            )
            outer = change > 0.12
            nearest = float(min(distance_to_body[outer])) if outer.any() else None
            body_error = float(max(change[distance_to_body <= 0.7]))
            assert (nearest is None or nearest >= 3.0) and body_error <= 0.12
            measures[key] = dict(
                maximum_delta_mm=round(float(max(change)), 4),
                samples_above_0_12_mm=int(outer.sum()),
                nearest_outlying_sample_to_body_bounds_mm=None
                if nearest is None
                else round(nearest, 4),
                maximum_delta_within_0_7_mm_of_body_bounds_mm=round(body_error, 4),
            )
        report[n] = measures
    kit.write(
        folder / "clip-floor.json",
        dict(
            archive_sha256=kit.digest(candidate),
            donor_sha256=kit.digest(donor),
            parts=report,
        ),
    )
