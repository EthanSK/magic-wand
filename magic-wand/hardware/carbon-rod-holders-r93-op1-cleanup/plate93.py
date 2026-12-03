"""Slice and qualify only the matching short OP1 knobs. — GPT-6.2 Sol"""
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

import design92 as reference
import plate92 as plate
from adhesion53 import bases
from layers53 import inspect
import locators92
from parts52 import audit
from process83 import extract
from release_accessories52 import package
from slice45 import run

ARCHIVE = "OP1-hinge.gcode.3mf"
PRINT = "R93-Matched-OP1-Knobs-A1-mini-PETG-print-only.3mf"
TOWER_BRIM_MM = 6
TITLE = "R93 matched OP1 knobs"
BOARD_HEIGHT_MM = 3.0


def load_archive(path):
    with ZipFile(path) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def build_layout(folder, parts_dir):
    output = folder / "layout.3mf"
    local = np.eye(4)
    local[:3] = reference.b.board_matrix()
    pose = np.linalg.inv(local)
    pose[2, 3] -= reference.BUTTON_Z
    parts = []
    for number, name in enumerate(reference.NAMES):
        source = parts_dir / (name + ".stl")
        parts.append(dict(name=name, source=source, mesh_reference=source.name,
                          assembly_to_print=pose, bed_center=[112 + number * 26, 102],
                          brim_mm=3.5, wall_settings={
                              "seam_position": "aligned", "outer_wall_speed": "22",
                              "inner_wall_speed": "28", "brim_object_gap": "0"
                          }))
    kit = plate.old.plate85.plate82.plate80.kit
    tower = dict(kit.kit64.kit63.plate.plate60.prior.p58.TOWER)
    # The short two-knob run has a much shorter camera tower than the full carrier.
    # Reduce only the tower brim. The proven compact part brims still grip each knob.
    tower["brim_mm"] = TOWER_BRIM_MM
    kit.printer.write_layout(parts, output, tower, TITLE)
    files = load_archive(output)
    settings_name = plate.old.PROFILE
    original = load_archive(reference.OUT / "layout.3mf")
    settings = json.loads(original[settings_name])
    settings["prime_tower_brim_width"] = str(tower["brim_mm"])
    files[settings_name] = json.dumps(settings, indent=2).encode()
    model = ET.fromstring(files[plate.old.MODEL])
    # Each bearing uses the short knob's connector-facing seam recess.
    plate.d = SimpleNamespace(NAMES=reference.NAMES, EYES=reference.EYES,
                              SEAT=reference.SEAT, BUTTON_Z=reference.BUTTON_Z,
                              SEAM_FLATS=(reference.SEAM_FLATS[1],) * 2)
    plate.paint_seams(model.find(plate.old.tag("resources")))
    ET.register_namespace("", plate.old.tag("")[1:-1])
    files[plate.old.MODEL] = ET.tostring(model, encoding="utf-8", xml_declaration=True)
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    frame = plate.old.read(folder / "layout.frame.json")
    frame["layout_sha256"] = plate.old.digest(output)
    plate.old.write(folder / "layout.frame.json", frame)
    return output, frame


def slice_file(folder, source):
    folder.mkdir(exist_ok=True)
    os.environ["AGENT_SCRATCH_DIR"] = str(folder)
    archive = folder / ARCHIVE
    run(source, archive)
    receipt = plate.old.read(archive.with_suffix(".native.json"))
    assert receipt["return_code"] == 0 and not receipt["plates"][0]["warning_message"], receipt
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    return archive, receipt


def check_slice(archive, layout, frame):
    names = set(reference.NAMES)
    audit(archive, layout, archive.parent / "machine.json", names)
    adhesion = bases(archive)
    assert names | {"wipe_tower"} == set(adhesion["parts"]), adhesion["parts"]
    assert adhesion["minimum_base_gap_mm"] >= 3
    for name, part in adhesion["parts"].items():
        assert part["bed_edge_mm"] > 2 and part["connected_base_mm2"] >= 50, (name, part)
        assert part["second_layer_on_connected_base_mm2"] >= 0.90 * part["second_layer_total_mm2"], part
    tower = adhesion["tower"]
    assert 0 < tower["connected_bed_area_mm2"] < 4021.15, tower
    assert tower["minimum_bed_edge_mm"] > 2 and tower["minimum_other_part_gap_first_two_layers_mm"] > 3
    assert tower["second_layer_overlap_with_connected_base_mm2"] >= 0.95 * tower["second_layer_area_mm2"]
    assert tower["second_layer_overlap_with_connected_base_mm2"] >= 300, tower
    assert all(j["continuous_to_bed_mm2"] > 0 and not j["unbacked_islands"] for j in tower["root_joints"])
    layers = inspect(archive)
    assert set(layers["parts"]) == names and not layers["native_support_moves"]
    assert all(not p["completely_unsupported_starts"] for p in layers["parts"].values()), layers
    assert all(not p["runs_requiring_review"] for p in layers["parts"].values()), layers
    reference.HEIGHTS = (BOARD_HEIGHT_MM,) * 2
    posts = locators92.envelope(archive, frame["parts"])
    for data in posts.values():
        assert abs(data["sliced_height_from_nominal_seat_mm"] - BOARD_HEIGHT_MM) <= .11, data
        assert 4.65 < data["minimum_band_across_u_mm"], data
        assert data["largest_round_eye_required_mm"] < 4.76, data
        assert data["minimum_seam_edge_inside_circle_mm"] > .10, data
    assert posts[reference.NAMES[1]]["passing_plug_clearance_to_bearing_mm"] > .15
    return dict(adhesion=adhesion, layers=layers, posts=posts, process=extract(archive))


def main(folder, parts_dir):
    layout, frame = build_layout(folder, parts_dir)
    primary, receipt = slice_file(folder, layout)
    checked = check_slice(primary, layout, frame)
    reopened, reopen_receipt = slice_file(folder / "reopened", primary)
    checked_reopen = check_slice(reopened, layout, frame)
    program = load_archive(primary)["Metadata/plate_1.gcode"]
    reopened_program = load_archive(reopened)["Metadata/plate_1.gcode"]
    report = folder / "knob-plate-review.json"
    plate.old.write(report, dict(parts=frame["parts"], primary_receipt=receipt,
                                 reopened_receipt=reopen_receipt,
                                 checked=checked, reopened_checked=checked_reopen,
                                 gcode_sha256=sha256(program).hexdigest(),
                                 reopened_gcode_sha256=sha256(reopened_program).hexdigest(),
                                 reopened_gcode_byte_identical=program == reopened_program,
                                 physical_fit_verified=False))
    package(primary, folder / PRINT, set(reference.NAMES), (report,))
    print({k: v["sliced_height_from_nominal_seat_mm"] for k, v in checked["posts"].items()})
    print("Tower connected bed area mm²:", checked["adhesion"]["tower"]["connected_bed_area_mm2"])


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
