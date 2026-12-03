"""Slice and qualify the two cleaned R93 bodies in their proven print poses."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

import audit92
import checkplate91 as checks
import plate91 as prior
import plate93 as native
from adhesion53 import bases
from layers53 import inspect
from release_accessories52 import package

NAMES = {prior.CARRIER, prior.PADDLE}
TOWER_BRIM_MM = 12
TITLE = "R93 cleaned key carrier and touch paddle"
PRINT = "R93-Cleaned-Key-Carrier-and-Paddle-A1-mini-PETG-print-only.3mf"
RETRY = prior.HERE / "adhesion-retry" / "exports"


def build(out, models):
    layout = out / "layout.3mf"
    carrier = dict(next(row for row in prior.plate85.plate81.parts() if row["name"] == prior.CARRIER))
    paddle = dict(next(row for row in prior.plate85.parts() if row["name"] == prior.PADDLE))
    for row, filename in ((carrier, "key-carrier.stl"), (paddle, "Touch_Paddle-assembly.stl")):
        row.update(source=models / filename, mesh_reference="models/" + filename)
    kit = prior.plate85.plate82.plate80.kit
    # Leave the large parts' proven pads and breakaway ties alone. The 55.2 mm
    # disposable tower needs more grip than the 8.6 mm knob tower.
    tower = dict(kit.kit64.kit63.plate.plate60.prior.p58.TOWER, brim_mm=TOWER_BRIM_MM)
    kit.printer.write_layout(
        [carrier, paddle], layout, tower, TITLE, panel_builder=prior.plate85.design81.panel_builder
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
    for name in sorted(NAMES):
        actual = frame["parts"][name]["assembly_to_machine"]
        expected = ref["parts"][name]["assembly_to_machine"]
        assert np.allclose(actual, expected, atol=0.002), (name, actual, expected)
        for part in old_bands.findall(f"object[@id='{old_pos[name]}']"):
            copied = deepcopy(part)
            copied.set("id", str(new_pos[name]))
            bands.append(copied)
    process = json.loads(old[prior.PROFILE])
    process["prime_tower_brim_width"] = str(TOWER_BRIM_MM)
    prior.value(options.find("plate"), "plater_name", TITLE)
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
    checks.v.audit(archive, layout, archive.parent / "machine.json", NAMES)
    adhesion = bases(archive)
    before = prior.read(RETRY / "bases.json")
    assert set(adhesion["parts"]) == NAMES | {"wipe_tower"}
    assert adhesion["minimum_base_gap_mm"] >= 3, adhesion["minimum_base_gap_mm"]
    checks.verify_bases(adhesion, minimum_base_mm2={
        prior.CARRIER: 0.97 * before["parts"][prior.CARRIER]["first_layer_total_mm2"],
        prior.PADDLE: 0.97 * before["parts"][prior.PADDLE]["connected_base_mm2"],
        "wipe_tower": 1200,
    })
    tower = adhesion["tower"]
    assert 1200 <= tower["connected_bed_area_mm2"] < before["tower"]["connected_bed_area_mm2"], tower
    assert tower["minimum_bed_edge_mm"] > 2 and tower["minimum_other_part_gap_first_two_layers_mm"] > 3
    assert tower["second_layer_overlap_with_connected_base_mm2"] >= 0.95 * tower["second_layer_area_mm2"]
    assert all(j["continuous_to_bed_mm2"] > 0 and not j["unbacked_islands"] for j in tower["root_joints"])
    layers = inspect(archive)
    assert set(layers["parts"]) == NAMES and not layers["native_support_moves"]
    assert not any(part["completely_unsupported_starts"] for part in layers["parts"].values()), layers
    spans = audit92.carrier_spans(archive, layers["parts"][prior.CARRIER]["runs_requiring_review"])
    original_paddle = prior.read(RETRY / "layers.json")["parts"][prior.PADDLE]["runs_requiring_review"]
    for span in layers["parts"][prior.PADDLE]["runs_requiring_review"]:
        assert any(checks.span_beads.previous.nearby(span, ref) for ref in original_paddle), span
    ties = checks.tie_sections(archive, frame[prior.CARRIER])
    audit92.NAMES = NAMES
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
                process=process, rod=rod, routes=routes)


def read_slice(out):
    archive = out / native.ARCHIVE
    receipt = prior.read(archive.with_suffix(".native.json"))
    assert receipt["archive_sha256"] == prior.digest(archive)
    assert receipt["return_code"] == 0 and len(receipt["plates"]) == 1
    assert not receipt["plates"][0]["warning_message"]
    assert "got warnings:" not in (out / "native" / "slice.log").read_text()
    return archive, receipt


def main(out, models, reuse_slices=False):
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
        layout, frame = build(out, models)
        primary, receipt = native.slice_file(out, layout)
        reopened, reopened_receipt = native.slice_file(out / "reopened", primary)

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
    package(primary, out / PRINT, NAMES, (review,))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), "--reuse-slices" in sys.argv)
