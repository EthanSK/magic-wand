"""Qualify Ethan's replacement top through-board post alone. No printer controls."""
from collections import defaultdict
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import sys
from types import SimpleNamespace
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
from shapely import unary_union

HERE = Path(__file__).resolve().parent
for sibling in HERE.parent.glob("carbon-rod-holders-r*"):
    sys.path.append(str(sibling))
import design96 as design
import plate93 as donor
from locators92 import stroke

ref = donor.reference
old = donor.plate.old
TOP = ref.NAMES[1]
RISE = design.TOP_POST_HEIGHT
PRINT = "R96-Top-OP1-Post-A1-mini-PETG-print-only.3mf"


def main(folder: Path, source: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    layout, frame = build_layout(folder, source)
    results = {}
    for stage, directory, input_file in [
        ("primary", folder, layout), ("reopened", folder / "reopened", folder / donor.ARCHIVE)
    ]:
        archive, receipt = donor.slice_file(directory, input_file)
        results[stage] = dict(receipt=receipt, checks=check(archive, layout, frame))
    report = folder / "top-post-review.json"
    old.write(report, dict(parts=frame["parts"], **results, physical_fit_verified=False,
                           gcode_identical=results["primary"]["checks"]["sha256"] == results["reopened"]["checks"]["sha256"]))
    donor.package(folder / donor.ARCHIVE, folder / PRINT, {TOP}, (report,))
    out = HERE / "exports/top-post-plate"
    out.mkdir(parents=True, exist_ok=True)
    for item in (layout, layout.with_suffix(".frame.json"), report, folder / donor.ARCHIVE,
                 folder / PRINT, folder / "print-only.json"):
        shutil.copyfile(item, out / item.name)
        assert old.digest(item) == old.digest(out / item.name)


def build_layout(folder: Path, source: Path) -> tuple[Path, dict]:
    layout = folder / "layout.3mf"
    local = np.eye(4)
    local[:3] = ref.b.board_matrix()
    pose = np.linalg.inv(local)
    pose[2, 3] -= ref.BUTTON_Z
    # The first 3.5 mm brim tipped late. Use the R93 replacement knob's 5.5 mm grip.
    part = dict(name=TOP, source=source, mesh_reference="../models/" + source.name,
                assembly_to_print=pose, bed_center=[112, 102], brim_mm=5.5,
                wall_settings=dict(seam_position="aligned", outer_wall_speed="22",
                                   inner_wall_speed="28", brim_object_gap="0"))
    kit = old.plate85.plate82.plate80.kit
    tower = dict(kit.kit64.kit63.plate.plate60.prior.p58.TOWER)
    tower["brim_mm"] = donor.TOWER_BRIM_MM
    kit.printer.write_layout([part], layout, tower, "R96 top OP1 post")
    files = donor.load_archive(layout)
    files[old.PROFILE] = donor.load_archive(Path(donor.__file__).parent / "exports/layout.3mf")[old.PROFILE]
    model = ET.fromstring(files[old.MODEL])
    top = SimpleNamespace(NAMES=(TOP,), EYES=(ref.EYES[1],), SEAT=ref.SEAT,
                          BUTTON_Z=ref.BUTTON_Z, SEAM_FLATS=(ref.SEAM_FLATS[1],))
    with patch.object(donor.plate, "d", top):
        donor.plate.paint_seams(model.find(old.tag("resources")))
    ET.register_namespace("", old.tag("")[1:-1])
    files[old.MODEL] = ET.tostring(model, encoding="utf-8", xml_declaration=True)
    with ZipFile(layout, "w", ZIP_DEFLATED) as target:
        for key, value in files.items():
            target.writestr(key, value)
    frame = old.read(layout.with_suffix(".frame.json"))
    assert set(frame["parts"]) == {TOP} and frame["parts"][TOP]["source_sha256"] == old.digest(source)
    frame["layout_sha256"] = old.digest(layout)
    old.write(layout.with_suffix(".frame.json"), frame)
    return layout, frame


def check(archive: Path, layout: Path, frame: dict) -> dict:
    machine = archive.parent / "machine.json"
    donor.audit(archive, layout, machine, {TOP})
    files = donor.load_archive(archive)
    cfg = json.loads(files[old.PROFILE])
    expected = dict(printer_model="Bambu Lab A1 mini", nozzle_diameter=["0.4"],
                    filament_type=["PETG"], filament_colour=["#A72D32"], layer_height="0.2",
                    curr_bed_type="Textured PEI Plate")
    assert all(cfg[k] == v for k, v in expected.items()), {k: cfg[k] for k in expected}
    assert np.allclose(np.fromstring(cfg["extruder_offset"][0], sep="x"), 0)
    bases = donor.bases(archive)
    assert set(bases["parts"]) == {TOP, "wipe_tower"} and bases["minimum_base_gap_mm"] >= 3
    for part in bases["parts"].values():
        assert part["bed_edge_mm"] > 2 and part["connected_base_mm2"] > 100, part
        assert part["second_layer_on_connected_base_mm2"] >= .9 * part["second_layer_total_mm2"]
    tower = bases["tower"]
    assert 0 < tower["connected_bed_area_mm2"] < 900 and tower["minimum_bed_edge_mm"] > 2
    assert tower["minimum_other_part_gap_first_two_layers_mm"] > 3
    assert tower["second_layer_overlap_with_connected_base_mm2"] >= max(300, .95 * tower["second_layer_area_mm2"])
    assert all(j["continuous_to_bed_mm2"] > 0 and not j["unbacked_islands"] for j in tower["root_joints"])
    layers = donor.inspect(archive)
    assert set(layers["parts"]) == {TOP} and not layers["native_support_moves"]
    assert not layers["parts"][TOP]["completely_unsupported_starts"], layers
    assert not layers["parts"][TOP]["runs_requiring_review"], layers
    program = files["Metadata/plate_1.gcode"]
    return dict(machine=old.read(machine), profile=expected, bases=bases, layers=layers,
                process=donor.extract(archive), sha256=sha256(program).hexdigest(),
                post=measure(program.decode(), frame["parts"][TOP]))


def measure(text: str, frame: dict) -> dict:
    # Studio omits object markers on a single-object plate. Identify model features
    # directly, excluding the independent tower and the disposable brim.
    local = np.eye(4)
    local[:3] = ref.b.board_matrix()
    transform = np.asarray(frame["assembly_to_machine"]) @ local
    assert np.allclose(transform[:3, :3], np.eye(3)) and np.isclose(transform[2, 3], -ref.BUTTON_Z)
    center = transform[:2, 3] + ref.EYES[1]
    xy = np.zeros(2)
    width, z, role = .42, 0., "Custom"
    relative, rel_e, start = False, True, True
    roads, starts = defaultdict(list), defaultdict(list)
    for n, line in enumerate(text.splitlines(), 1):
        if line.startswith("; Z_HEIGHT:"):
            z = float(line.split(":")[1])
        elif line.startswith("; FEATURE:"):
            role, start = line.split(":", 1)[1].strip(), True
        elif line.startswith("; LINE_WIDTH:"):
            width = float(line.split(":")[1])
        words = line.partition(";")[0].split()
        if not words:
            continue
        cmd = words[0]
        if cmd in ("G90", "G91"):
            relative = cmd == "G91"
        if cmd in ("M82", "M83"):
            rel_e = cmd == "M83"
        if cmd not in ("G0", "G1", "G2", "G3", "G92"):
            continue
        args = {w[0]:float(w[1:]) for w in words[1:] if w[0] in "XYEIJR"}
        end = (xy + np.array([args.get("X", 0), args.get("Y", 0)]) if relative and cmd != "G92"
               else np.array([args.get("X", xy[0]), args.get("Y", xy[1])]))
        moving = np.any(xy != end) or cmd in ("G2", "G3")
        if (z and role not in ("Custom", "Prime tower", "Brim", "Skirt") and moving
                and cmd != "G92" and args.get("E", 0) > 0):
            assert rel_e and np.linalg.norm(end - center) < 3, (n, line, role)
            roads[z].append(stroke(xy, end, cmd, args, width))
            if start and role == "Outer wall":
                starts[z].append((n, ref.R - np.linalg.norm(xy - center) - width / 2))
            start = False
        elif moving or args.get("E", 0) < 0:
            start = True
        xy = end
    sections, seams, bands = [], [], []
    for top, strokes in sorted(roads.items()):
        shape = unary_union(strokes)
        ring = np.asarray(shape.convex_hull.exterior.coords) - center
        h = round(top - ref.SEAT + ref.BUTTON_Z - .1, 4)
        row = dict(height_mm=h, diameter_mm=round(float(2*np.linalg.norm(ring, axis=1).max()), 4),
                   width_mm=round(float(np.ptp(ring[:, 0])), 4), area_mm2=round(shape.area, 4),
                   connector_extent_mm=round(float(ring[:, 1].max()), 4))
        sections.append(row)
        if h >= 0:
            seams.extend(starts[top])
            if .36 <= h <= RISE - ref.POST_LEAD:
                bands.append(row)
                assert starts[top], row
    bearing = [r for r in sections if r["height_mm"] >= 0]
    rise = round(max(roads) - ref.SEAT + ref.BUTTON_Z, 4)
    clearance = round(2.025 - max(r["connector_extent_mm"] for r in bearing), 4)
    assert abs(rise - RISE) <= .11 and len(bands) >= 3 and min(r["width_mm"] for r in bands) > 4.65, sections
    assert max(r["diameter_mm"] for r in bearing) < 4.76 and clearance > .15, bearing
    assert min(margin for _, margin in seams) > .10, seams
    # Keep the latch, underside and shoulder within the earlier working sliced envelope.
    reference = old.read(Path(donor.__file__).parent / "exports/knob-plate-review.json")
    prior = reference["checked"]["posts"][TOP]["sections"]
    lower = [row for row in sections if row["height_mm"] < 0]
    original = [row for row in prior if row["centre_height_above_seat_mm"] < 0]
    assert len(lower) == len(original) > 0
    delta = []
    for current, previous in zip(lower, original, strict=True):
        assert current["height_mm"] == previous["centre_height_above_seat_mm"]
        delta.extend([abs(current["width_mm"] - previous["across_u_mm"]),
                      abs(current["diameter_mm"] - 2 * previous["maximum_centred_radius_mm"]),
                      abs(current["connector_extent_mm"] - previous["connector_facing_extent_mm"])])
        assert current["area_mm2"] >= .95 * previous["deposited_area_mm2"], (current, previous)
    assert max(delta) <= .05, max(delta)
    return dict(rise_mm=rise, passing_plug_gap_mm=clearance, sections=sections, seams=seams, bands=bands,
                lower_layers_compared=len(lower), maximum_lower_dimension_change_mm=round(max(delta), 4))


if __name__ == "__main__":
    main(Path(os.environ["AGENT_SCRATCH_DIR"]), HERE / "exports/models" / (TOP + ".stl"))
