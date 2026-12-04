"""Prepare and reopen the A1 mini PETG plate for the changed R94 carrier only."""
import argparse
from copy import deepcopy
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r93-op1-cleanup"))

import cleanup_plate93 as previous
from adhesion53 import bases
from layers53 import inspect

prior, native = previous.prior, previous.native
TITLE = "R94 key carrier with lowered OP1 mounts"
PRINT = "R94-Key-Carrier-OP1-Mount-Shift-A1-mini-PETG-print-only.3mf"


def build(out, models, *, title=TITLE):
    layout = out / "layout.3mf"
    name = prior.CARRIER
    row = dict(next(part for part in prior.plate85.plate81.parts() if part["name"] == name))
    row.update(source=models / "key-carrier.stl", mesh_reference="models/key-carrier.stl")
    kit = prior.plate85.plate82.plate80.kit
    tower = dict(kit.kit64.kit63.plate.plate60.prior.p58.TOWER, brim_mm=previous.TOWER_BRIM_MM)
    # Ethan wants only the changed part. Keep the checked carrier pad, ties,
    # foundation speeds and the smaller separately removable timelapse base.
    kit.printer.write_layout([row], layout, tower, title, panel_builder=prior.plate85.design81.panel_builder)
    frame_file = out / "layout.frame.json"
    frame = prior.read(frame_file)
    ref = prior.read(previous.RETRY / frame_file.name)
    original_pose = ref["parts"][name]["assembly_to_machine"]
    assert np.allclose(frame["parts"][name]["assembly_to_machine"], original_pose, atol=0.002)

    contents = native.load_archive(layout)
    old = native.load_archive(previous.RETRY / layout.name)
    old_options = ET.fromstring(old[prior.OPTIONS])
    old_build = ET.fromstring(old[prior.MODEL]).find(prior.tag("build"))
    old_carrier = next(obj for obj in old_options.findall("object") if obj.find("metadata[@key='name']").get("value") == name)
    old_pos = next(i for i, row in enumerate(old_build, 1) if row.get("objectid") == old_carrier.get("id"))
    bands = ET.fromstring(contents[prior.RANGES])
    bands.clear()
    for element in ET.fromstring(old[prior.RANGES]).findall(f"object[@id='{old_pos}']"):
        band = deepcopy(element)
        band.set("id", "1")
        bands.append(band)
    process = json.loads(old[prior.PROFILE])
    process["prime_tower_brim_width"] = str(previous.TOWER_BRIM_MM)
    options = ET.fromstring(contents[prior.OPTIONS])
    prior.value(options.find("plate"), "plater_name", title)
    contents[prior.PROFILE] = json.dumps(process, indent=2).encode()
    contents[prior.RANGES] = ET.tostring(bands, encoding="utf-8", xml_declaration=True)
    contents[prior.OPTIONS] = ET.tostring(options, encoding="utf-8", xml_declaration=True)
    with ZipFile(layout, "w", ZIP_DEFLATED) as target:
        for path, data in contents.items():
            target.writestr(path, data)
    frame["layout_sha256"] = prior.digest(layout)
    prior.write(frame_file, frame)
    return layout, frame["parts"]


def inspect_slice(archive, layout, frame):
    name = prior.CARRIER
    checks = previous.checks
    checks.v.audit(archive, layout, archive.parent / "machine.json", {name})
    adhesion = bases(archive)
    assert set(adhesion["parts"]) == {name, "wipe_tower"}
    prior_bases = prior.read(previous.RETRY / "bases.json")
    checks.verify_bases(adhesion, minimum_base_mm2={
        name: 0.97 * prior_bases["parts"][name]["first_layer_total_mm2"], "wipe_tower": 1200,
    })
    tower = adhesion["tower"]
    assert tower["minimum_bed_edge_mm"] > 2 and tower["minimum_other_part_gap_first_two_layers_mm"] > 3
    assert tower["second_layer_overlap_with_connected_base_mm2"] >= 0.95 * tower["second_layer_area_mm2"]
    layers = inspect(archive)
    assert set(layers["parts"]) == {name} and not layers["native_support_moves"]
    assert not layers["parts"][name]["completely_unsupported_starts"]
    pose = np.asarray(frame[name]["assembly_to_machine"])
    rod = checks.v.rod_bore(archive, pose)
    assert rod["min_radius_mm"] >= 3.75, rod
    points, labels = checks.read_native(archive)
    checks.render_first_layer(points, labels, archive.parent / "first-layer.png")
    ties = tie_sections(archive, frame[name])
    return dict(bases=adhesion, layers=layers, rod=rod, carrier_ties=ties, process=checks.extract(archive))


def tie_sections(archive, frame):
    from openings53 import paths

    checks = previous.checks
    ref = checks.R84.parents[2] / "carbon-rod-holders-r81-breakaway-base/exports/release-contacts.json"
    settings_name = "Metadata/project_settings.config"
    with ZipFile(archive) as job:
        settings = json.loads(job.read(settings_name))
        objects = ET.fromstring(job.read("Metadata/slice_info.config")).find("plate").findall("object")
        assert [obj.get("name") for obj in objects] == [prior.CARRIER]
        code = job.read("Metadata/plate_1.gcode").decode()
    # Studio omits multi-object exclusion comments on a single-carrier plate.
    # Measure every bead at the tie stations. The checked tower clearance
    # keeps tower material outside these sections.
    code = "; CHANGE_LAYER".join(code.split("; CHANGE_LAYER", 26)[:26])
    points, _, _ = paths.extrusion_points(code, 0.05)
    offset = np.fromstring(settings["extruder_offset"][0], sep="x")
    points[:, :2] += offset - np.asarray(frame["assembly_to_machine"])[:2, 3]
    levels = np.rint(points[:, 7] * 5).astype(int)
    cloud = [points[levels == k] for k in range(1, 26)]
    ties = {}
    for row in prior.read(ref)["stations"]:
        baseline = row["r81"]
        cut = checks.line_section(cloud, baseline["start_xy_mm"], baseline["end_xy_mm"])
        name = row["station"]
        assert abs(cut["area_mm2"] - baseline["area_mm2"]) < 0.09, (name, cut["area_mm2"], baseline["area_mm2"])
        assert cut["occupied_layers"] == baseline["occupied_layers"], (name, cut["occupied_layers"], baseline["occupied_layers"])
        ties[name] = cut
    return ties


def main(out, models, reuse, *, title=TITLE, print_name=PRINT):
    out.mkdir(parents=True, exist_ok=True)
    if reuse:
        layout = out / "layout.3mf"
        frame = prior.read(out / "layout.frame.json")
        assert frame["layout_sha256"] == prior.digest(layout)
        frame = frame["parts"]
        assert frame[prior.CARRIER]["source_sha256"] == prior.digest(models / "key-carrier.stl")
        first, native_first = previous.read_slice(out)
        reopened, native_reopened = previous.read_slice(out / "reopened")
    else:
        layout, frame = build(out, models, title=title)
        first, native_first = native.slice_file(out, layout)
        reopened, native_reopened = native.slice_file(out / "reopened", first)
    primary = inspect_slice(first, layout, frame)
    reopened_checks = inspect_slice(reopened, layout, frame)
    report = out / "carrier-plate-review.json"
    prior.write(report, dict(parts=frame, primary=native_first, reopened=native_reopened,
                            primary_checks=primary, reopened_checks=reopened_checks,
                            physical_fit_verified=False))
    previous.package(first, out / print_name, {prior.CARRIER}, (report,))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("models", type=Path)
    parser.add_argument("--reuse-slices", action="store_true")
    a = parser.parse_args()
    main(a.out, a.models, a.reuse_slices)
