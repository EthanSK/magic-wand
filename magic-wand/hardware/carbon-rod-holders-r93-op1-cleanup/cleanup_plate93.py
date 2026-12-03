"""Slice the two cleaned R93 bodies, with an optional replacement OP1 knob."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
from types import SimpleNamespace
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

import audit92
import checkplate91 as checks
import plate91 as prior
import plate93 as native
import plate92 as knob_layout
import locators92
from adhesion53 import bases
from layers53 import inspect
from release_accessories52 import package

KNOB_INDEX = 1
KNOB = native.reference.NAMES[KNOB_INDEX]
BODIES = {prior.CARRIER, prior.PADDLE}
TOWER_BRIM_MM = 12
BODY_TITLE = "R93 cleaned key carrier and touch paddle"
KNOB_TITLE = "R93 cleaned carrier and paddle with one replacement OP1 knob"
BODY_PRINT = "R93-Cleaned-Key-Carrier-and-Paddle-A1-mini-PETG-print-only.3mf"
KNOB_PRINT = "R93-Cleaned-Carrier-Paddle-and-Replacement-OP1-Knob-A1-mini-PETG-print-only.3mf"
RETRY = prior.HERE / "adhesion-retry" / "exports"


def knob_row(models):
    reference = native.reference
    local = np.eye(4)
    local[:3] = reference.b.board_matrix()
    knob_pose = np.linalg.inv(local)
    knob_pose[2, 3] -= reference.BUTTON_Z
    return dict(name=KNOB, source=models / (KNOB + ".stl"),
                mesh_reference="models/" + KNOB + ".stl",
                assembly_to_print=knob_pose, bed_center=[124, 101.05],
                # One brim lifted near the end. Keep the known round fit and
                # widen its disposable PETG grip from 3.5 to 5.5 mm.
                brim_mm=5.5, wall_settings={
                    "seam_position": "aligned", "outer_wall_speed": "22",
                    "inner_wall_speed": "28", "brim_object_gap": "0",
                })


def build(out, models, replacement=False):
    layout = out / "layout.3mf"
    carrier = dict(next(row for row in prior.plate85.plate81.parts() if row["name"] == prior.CARRIER))
    paddle = dict(next(row for row in prior.plate85.parts() if row["name"] == prior.PADDLE))
    for row, filename in ((carrier, "key-carrier.stl"), (paddle, "Touch_Paddle-assembly.stl")):
        row.update(source=models / filename, mesh_reference="models/" + filename)
    rows = [carrier, paddle]
    if replacement:
        rows.append(knob_row(models))
    kit = prior.plate85.plate82.plate80.kit
    # Leave the large parts' proven pads and breakaway ties alone. The 55.2 mm
    # disposable tower needs more grip than the 8.6 mm knob tower.
    tower = dict(kit.kit64.kit63.plate.plate60.prior.p58.TOWER, brim_mm=TOWER_BRIM_MM)
    kit.printer.write_layout(
        rows, layout, tower, KNOB_TITLE if replacement else BODY_TITLE,
        panel_builder=prior.plate85.design81.panel_builder
    )
    frame_file = out / "layout.frame.json"
    frame = prior.read(frame_file)
    ref = prior.read(RETRY / frame_file.name)

    def positions(scene, options):
        ids = {row.get("id"): row.find("metadata[@key='name']").get("value") for row in options.findall("object")}
        return {ids[row.get("objectid")]: index for index, row in enumerate(scene.find(prior.tag("build")), 1)}

    contents = native.load_archive(layout)
    old = native.load_archive(RETRY / layout.name)
    old_pos = positions(ET.fromstring(old[prior.MODEL]), ET.fromstring(old[prior.OPTIONS]))
    model = ET.fromstring(contents[prior.MODEL])
    options = ET.fromstring(contents[prior.OPTIONS])
    new_pos = positions(model, options)
    old_bands = ET.fromstring(old[prior.RANGES])
    bands = ET.fromstring(contents[prior.RANGES])
    bands.clear()
    for name in sorted(BODIES):
        actual = frame["parts"][name]["assembly_to_machine"]
        expected = ref["parts"][name]["assembly_to_machine"]
        assert np.allclose(actual, expected, atol=0.002), (name, actual, expected)
        for part in old_bands.findall(f"object[@id='{old_pos[name]}']"):
            copied = deepcopy(part)
            copied.set("id", str(new_pos[name]))
            bands.append(copied)
    if replacement:
        reference = native.reference
        knob_layout.d = SimpleNamespace(
            NAMES=(KNOB,), EYES=reference.EYES[KNOB_INDEX:],
            SEAT=reference.SEAT, BUTTON_Z=reference.BUTTON_Z,
            SEAM_FLATS=reference.SEAM_FLATS[KNOB_INDEX:],
        )
        knob_layout.paint_seams(model.find(prior.tag("resources")))
        ET.register_namespace("", prior.tag("")[1:-1])
        contents[prior.MODEL] = ET.tostring(model, encoding="utf-8", xml_declaration=True)
    process = json.loads(old[prior.PROFILE])
    process["prime_tower_brim_width"] = str(TOWER_BRIM_MM)
    prior.value(options.find("plate"), "plater_name", KNOB_TITLE if replacement else BODY_TITLE)
    contents[prior.PROFILE] = json.dumps(process, indent=2).encode()
    contents[prior.RANGES] = ET.tostring(bands, encoding="utf-8", xml_declaration=True)
    contents[prior.OPTIONS] = ET.tostring(options, encoding="utf-8", xml_declaration=True)
    with ZipFile(layout, "w", ZIP_DEFLATED) as target:
        for name, data in contents.items():
            target.writestr(name, data)
    frame["layout_sha256"] = prior.digest(layout)
    prior.write(frame_file, frame)
    return layout, frame["parts"]


def inspect_plate(archive, layout, frame, stock_routes):
    names = set(frame)
    checks.v.audit(archive, layout, archive.parent / "machine.json", names)
    adhesion = bases(archive)
    before = prior.read(RETRY / "bases.json")
    assert set(adhesion["parts"]) == names | {"wipe_tower"}
    assert adhesion["minimum_base_gap_mm"] >= 3, adhesion["minimum_base_gap_mm"]
    checks.verify_bases(adhesion, minimum_base_mm2={
        prior.CARRIER: 0.97 * before["parts"][prior.CARRIER]["first_layer_total_mm2"],
        prior.PADDLE: 0.97 * before["parts"][prior.PADDLE]["connected_base_mm2"],
        **({KNOB: 100} if KNOB in names else {}),
        "wipe_tower": 1200,
    })
    tower = adhesion["tower"]
    assert 1200 <= tower["connected_bed_area_mm2"] < before["tower"]["connected_bed_area_mm2"], tower
    assert tower["minimum_bed_edge_mm"] > 2 and tower["minimum_other_part_gap_first_two_layers_mm"] > 3
    assert tower["second_layer_overlap_with_connected_base_mm2"] >= 0.95 * tower["second_layer_area_mm2"]
    assert all(j["continuous_to_bed_mm2"] > 0 and not j["unbacked_islands"] for j in tower["root_joints"])
    layers = inspect(archive)
    assert set(layers["parts"]) == names and not layers["native_support_moves"]
    assert not any(part["completely_unsupported_starts"] for part in layers["parts"].values()), layers
    knob = None
    if KNOB in names:
        assert not layers["parts"][KNOB]["runs_requiring_review"]
        reference = native.reference
        locators92.d = SimpleNamespace(
            NAMES=(KNOB,), EYES=reference.EYES[KNOB_INDEX:],
            SEAT=reference.SEAT, BUTTON_Z=reference.BUTTON_Z, R=reference.R,
            b=reference.b, POST_LEAD=reference.POST_LEAD,
            HEIGHTS=reference.HEIGHTS[KNOB_INDEX:], SEAM_FLATS=reference.SEAM_FLATS[KNOB_INDEX:],
        )
        knob = locators92.envelope(archive, frame)[KNOB]
        assert knob["largest_round_eye_required_mm"] < 4.76
        assert knob["minimum_band_across_u_mm"] > 4.65
        assert abs(knob["sliced_height_from_nominal_seat_mm"] - 3) <= 0.11
        assert knob["minimum_seam_edge_inside_circle_mm"] > 0.10
    spans = audit92.carrier_spans(archive, layers["parts"][prior.CARRIER]["runs_requiring_review"])
    original_paddle = prior.read(RETRY / "layers.json")["parts"][prior.PADDLE]["runs_requiring_review"]
    for span in layers["parts"][prior.PADDLE]["runs_requiring_review"]:
        assert any(checks.span_beads.previous.nearby(span, ref) for ref in original_paddle), span
    ties = checks.tie_sections(archive, frame[prior.CARRIER])
    audit92.NAMES = names
    feeds = audit92.early_feeds(archive)
    for layer in (2, 3):
        assert max(feeds[prior.PADDLE][layer].values()) <= 25.01, feeds[prior.PADDLE][layer]
    process = checks.extract(archive)
    assert process["first_layer_targets_c"] == {"nozzle": 245.0, "bed": 60.0}
    assert process["ending_targets_c"] == {"nozzle": 0.0, "bed": 0.0}
    assert audit92.thermal_program(archive) == audit92.thermal_program(RETRY / native.ARCHIVE)
    poses = {name: np.asarray(row["assembly_to_machine"]) for name, row in frame.items()}
    rod = checks.v.rod_bore(archive, poses[prior.CARRIER])
    assert rod["min_radius_mm"] >= 3.75, rod
    points, labels = checks.read_native(archive)
    checks.render_first_layer(points, labels, archive.parent / "first-layer.png")
    carrier, paddle = stock_routes
    replaced = {"lid_from_front", "actual_retainer_insertion_and_removal", "switch_from_above",
                "seated_wire_outlet", "wired_connector_lowering"}
    routes = checks.route_report({
        prior.CARRIER: {key: value for key, value in carrier.items()
                        if key not in replaced and not key.startswith("op1_")},
        prior.PADDLE: paddle,
    }, poses, points, labels)
    return dict(bases=adhesion, layers=layers, spans=spans, carrier_ties=ties, feeds=feeds,
                process=process, rod=rod, routes=routes, knob=knob)


def read_slice(out):
    archive = out / native.ARCHIVE
    receipt = prior.read(archive.with_suffix(".native.json"))
    assert receipt["archive_sha256"] == prior.digest(archive)
    assert receipt["return_code"] == 0 and len(receipt["plates"]) == 1
    assert not receipt["plates"][0]["warning_message"]
    assert "got warnings:" not in (out / "native" / "slice.log").read_text()
    return archive, receipt


def main(out, models, reuse_slices=False, replacement=False):
    out.mkdir(parents=True, exist_ok=True)
    if reuse_slices:
        layout = out / "layout.3mf"
        archive_frame = prior.read(out / "layout.frame.json")
        assert archive_frame["layout_sha256"] == prior.digest(layout)
        frame = archive_frame["parts"]
        for part in frame.values():
            assert part["source_sha256"] == prior.digest(models / Path(part["source"]).name)
        primary, receipt = read_slice(out)
        reopened, reopened_receipt = read_slice(out / "reopened")
    else:
        layout, frame = build(out, models, replacement)
        primary, receipt = native.slice_file(out, layout)
        reopened, reopened_receipt = native.slice_file(out / "reopened", primary)

    assert set(frame) == (BODIES | {KNOB} if replacement else BODIES)
    # The historical route factory configures its older OP1 reference once
    # per process. Share the immutable shapes between the two slice audits.
    stock_routes = checks.route_groups()
    released = inspect_plate(primary, layout, frame, stock_routes)
    check_reopened = inspect_plate(reopened, layout, frame, stock_routes)
    gcode = native.load_archive(primary)["Metadata/plate_1.gcode"]
    review = out / "cleanup-plate-review.json"
    prior.write(review, dict(parts=frame, primary=receipt, reopened=reopened_receipt,
                            gcode_sha256=sha256(gcode).hexdigest(),
                            primary_checks=released, reopened_checks=check_reopened,
                            physical_fit_verified=False))
    package(primary, out / (KNOB_PRINT if replacement else BODY_PRINT), set(frame), (review,))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), "--reuse-slices" in sys.argv,
         "--replacement-knob" in sys.argv)
