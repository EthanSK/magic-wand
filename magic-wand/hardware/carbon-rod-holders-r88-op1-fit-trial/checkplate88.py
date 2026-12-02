"""Measure the actual Studio extrusion on the flat, four-station OP1 fit gauge."""
from hashlib import sha256
import json
from pathlib import Path
from shutil import copyfile
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from PIL import Image

import design88 as cad
from plate88 import NAME, OUT, PRIOR, SOURCE, TRIAL
from openings53 import paths
from parts52 import audit
from layers53 import inspect
from adhesion53 import bases
from support51 import GRID, footprint
from release_accessories52 import package
from process83 import extract

NATIVE = "OP1-hinge.gcode.3mf"
SAMPLE = .06


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text())


def area(mask):
    return round(float(mask.sum()) * GRID ** 2, 3)


def stations(points, levels, model):
    axes = np.column_stack((np.cos(np.arange(180) * np.pi / 180),
                            np.sin(np.arange(180) * np.pi / 180)))
    measured = []
    # Stack the native XY road envelopes for every part layer. All supports,
    # tower and brim are retained for clearance checks; none may enter a station.
    for i, (x, nominal) in enumerate(zip(cad.STATIONS, cad.DIAMETERS), 1):
        near = np.abs(points[:, 0] - x) < 9
        p = points[near].copy()
        p[:, 0] -= x
        lp = levels[near]
        xy, radius = p[:, :2], p[:, 3] / 2
        body = model[near]
        rows = []
        region = np.max(np.abs(xy), axis=1) < 3.3
        origin = np.array([-3.8, -3.8])
        previous = footprint(p[body & region & (lp == 8)], origin, (78, 78))
        for layer in (9, 10, 11):
            select = body & region & (lp == layer)
            assert np.count_nonzero(select) > 50
            projection = xy[select] @ axes.T
            lo = (projection - radius[select, None]).min(axis=0)
            hi = (projection + radius[select, None]).max(axis=0)
            widths = hi - lo
            mask = footprint(p[select], origin, (78, 78))
            overlap = area(mask & previous)
            support_ratio = overlap / area(mask)
            assert support_ratio > .92, (i, layer, support_ratio)
            target = nominal if layer < 11 else nominal - cad.CHAMFER
            assert max(abs(widths - target)) < .15, (i, layer, widths.min(), widths.max())
            eccentricity = np.max(np.abs((hi + lo) / 2))
            assert eccentricity < .10, (i, layer, eccentricity)
            rows.append(dict(layer=layer, diameter_range_mm=np.round([widths.min(), widths.max()], 3).tolist(),
                             max_center_offset_mm=round(float(eccentricity), 3),
                             deposited_area_mm2=area(mask), backed_area_mm2=overlap))
            previous = mask

        # Conservative vertical lowering/removal. Grow every positive extrusion
        # sample by half its spacing as well as its physical bead radius.
        conservative = radius + SAMPLE / 2
        barrel = []
        for y in cad.SOCKET_Y:
            distance = np.linalg.norm(xy - [cad.SOCKET_X, y], axis=1) - conservative
            # Largest metal collar per current reconstructed Universal reference.
            gap = float((distance - 1.2).min())
            assert gap > .025, (i, y, gap)
            barrel.append(round(gap, 3))

        # The header, plug and wires exit off the open end of the gauge.
        dx = np.maximum(0, abs(xy[:, 0]) - 3.80)
        dy = np.maximum(0, 21.85 - xy[:, 1])
        plug_gap = float((np.hypot(dx, dy) - conservative).min())
        assert plug_gap > .1, (i, plug_gap)
        witness = np.max(np.abs(xy - [0, cad.UPPER_EYE]), axis=1) < .4
        assert set(lp[witness]) == {1, 2, 3}, (i, np.unique(lp[witness]))
        for y in cad.EDGE_MARKS:
            tip = np.array([4.45, y])
            d = np.linalg.norm(xy - tip, axis=1) - radius
            assert (d[(lp == 8)] < .15).any(), (i, y)
        # Both board-bearing shoulders must be present at the top of the seat.
        for side in (-1, 1):
            box = body & (lp == 8) & (side * xy[:, 0] > 2.5) & (side * xy[:, 0] < 3.1)
            for y in cad.SOCKET_Y:
                assert np.count_nonzero(box & (abs(xy[:, 1] - y) < .6)) > 0, (i, side, y)
        # Count the intended finger-readable scallops separately. Check both
        # an empty point inside each notch and intact handle immediately behind.
        for j in range(i):
            sx = 2.3 * (j - (i - 1) / 2)
            for y, filled in ((-9.70, False), (-8.75, True)):
                d = np.linalg.norm(xy - [sx, y], axis=1) - radius
                assert bool((d[lp == 8] < .035).any()) == filled, (i, j, y)
        measured.append(dict(station=i, nominal_diameter_mm=nominal, boss_layers=rows,
                             barrel_collar_clearance_lower_bounds_mm=barrel,
                             open_connector_corridor_clearance_lower_bound_mm=round(plug_gap, 3),
                             upper_target_top_mm=.6, upper_target_recess_mm=1.0,
                             readable_end_marks=len(cad.EDGE_MARKS), readable_scallops=i))
    for a, b in zip(measured, measured[1:]):
        for lower, upper in zip(a["boss_layers"], b["boss_layers"]):
            assert upper["diameter_range_mm"][0] - lower["diameter_range_mm"][1] > .15
    return measured


def render_deposited(archive, frame):
    # Pale red shows the recessed target, red is the seat, gold the shallow
    # bosses. Every coloured pixel comes from the deposited machine paths.
    with ZipFile(archive) as z:
        code = z.read("Metadata/plate_1.gcode").decode()
        cfg = json.loads(z.read("Metadata/project_settings.config"))
    all_paths, labels, _ = paths.extrusion_points(code, SAMPLE)
    paths_xy = all_paths[all_paths[:, 5] != labels.index("Prime tower")]
    paths_xy[:, :2] += np.fromstring(cfg["extruder_offset"][0], sep="x") - frame[:2, 3]
    lo = np.floor(paths_xy[:, :2].min(axis=0)) - 1
    shape = tuple(np.ceil((paths_xy[:, :2].max(axis=0) - lo + 1) / GRID).astype(int)[::-1])
    image = np.full((*shape, 3), [252, 250, 248], dtype=np.uint8)
    for z, color in ((.6, [216, 147, 139]), (1.6, [149, 53, 50]), (2., [204, 145, 38]),
                     (2.2, [244, 194, 88])):
        mask = footprint(paths_xy[np.isclose(paths_xy[:, 7], z)], lo, shape)
        image[mask] = color
    Image.fromarray(image[::-1]).save(OUT / "deposited-top.png")


def release(first, reopened):
    source_hash = digest(SOURCE)
    layouts = [read(f / "layout.frame.json") for f in (first, reopened)]
    assert layouts[0] == layouts[1]
    frame = layouts[0]["parts"]
    assert set(frame) == {NAME} and frame[NAME]["source_sha256"] == source_hash
    pose = np.array(frame[NAME]["assembly_to_machine"])
    assert np.allclose(pose[:3, :3], np.eye(3)) and np.isclose(pose[2, 3], 0)
    receipts = [read(f / "OP1-hinge.gcode.native.json") for f in (first, reopened)]
    expected = digest(first / "layout.3mf")
    assert expected == layouts[0]["layout_sha256"] == digest(reopened / "layout.3mf")
    codes = []
    for index, (folder, receipt) in enumerate(zip((first, reopened), receipts)):
        arc = folder / NATIVE
        assert receipt["return_code"] == 0 and not receipt["plates"][0]["warning_message"]
        assert receipt["slice_input_sha256"] == expected and receipt["reopened_sliced_archive"] == bool(index)
        expected = digest(arc)
        assert receipt["archive_sha256"] == expected
        with ZipFile(arc) as z:
            assert z.testzip() is None
            codes.append(z.read("Metadata/plate_1.gcode"))
    assert codes[0] == codes[1], "Reopened machine program differs; reassess both slices"
    arc = first / NATIVE
    gcode = codes[0].decode()
    with ZipFile(arc) as z:
        cfg = json.loads(z.read("Metadata/project_settings.config"))
        meta = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
    process = extract(arc)
    assert process["global_options"] == extract(PRIOR / "exports" / NATIVE)["global_options"]
    effective = process["objects"][NAME]["effective_options"]
    assert effective["brim_type"] == "no_brim" and effective["enable_support"] == "0"
    audit(arc, first / "layout.3mf", first / "machine.json", {NAME})
    layers = inspect(arc)
    section = layers["parts"][NAME]
    assert section["layers"] == 11 and not section["completely_unsupported_starts"] and not section["runs_requiring_review"], section
    assert not layers["native_support_moves"]
    support = bases(arc)
    for name, contact in support["parts"].items():
        assert contact["bed_edge_mm"] > 2 and contact["connected_base_mm2"] > 600
        assert contact["second_layer_on_connected_base_mm2"] / contact["second_layer_total_mm2"] > .95
    assert support["minimum_base_gap_mm"] > 3
    road, labels, counts = paths.extrusion_points(gcode, SAMPLE)
    assert not counts["support_extruding_moves"] and not set(labels) & {"Skirt","Brim"}
    road[:, :2] += np.fromstring(cfg["extruder_offset"][0], sep="x")
    levels = np.rint(road[:, 7] * 5).astype(int)
    tower = road[:, 5] == labels.index("Prime tower")
    assert set(np.unique(levels[tower])) >= {1,2,3}
    tower_joints = [j for j in support["tower"]["root_joints"] if round(j["upper_layer_top_mm"] * 5) in levels[tower]]
    assert all(j["continuous_to_bed_mm2"] > 0 and not j["unbacked_islands"] for j in tower_joints)
    road[:, :2] -= pose[:2, 3]
    measures = stations(road, levels, ~tower)
    render_deposited(arc, pose)
    # The first and re-opened slices have exactly the same executable bytes,
    # so every measured deposited path applies to the pair.
    package(arc, first / TRIAL, {NAME})
    with ZipFile(first / TRIAL) as z:
        assert z.read("Metadata/plate_1.gcode") == codes[0]
        preview = z.read("Metadata/plate_1.png")
    for name in ("layout.3mf", "layout.frame.json", TRIAL):
        copyfile(first / name, OUT / name)
    (OUT / "tray.png").write_bytes(preview)
    result = dict(revision="R88", source_stl_sha256=source_hash, layout_sha256=digest(OUT / "layout.3mf"),
                  print_file=TRIAL, print_file_sha256=digest(OUT / TRIAL), gcode_sha256=sha256(codes[0]).hexdigest(),
                  native_receipts=receipts, reopened_gcode_byte_identical=True, physical_fit_verified=False,
                  estimate_seconds=round(receipts[0]["plates"][0]["total_predication"]),
                  total_grams=float(meta.find("filament").get("used_g")), process=process,
                  machine=read(first / "machine.json")["machine"], layers=section,
                  connected_bases=support["parts"], tower_separation_mm=support["minimum_base_gap_mm"],
                  minimum_tower_joint_directly_backed_to_bed_mm2=min(j["continuous_to_bed_mm2"] for j in tower_joints),
                  numbered_stations=measures, deposit_sample_spacing_mm=SAMPLE, area_grid_mm=GRID)
    (OUT / "plate-review.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({key:result[key] for key in ("print_file_sha256","total_grams","estimate_seconds","numbered_stations")}, indent=2))


if __name__ == "__main__":
    release(*map(Path, sys.argv[1:]))
