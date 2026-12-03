"""Audit and package the native R92 key-holder trial. — GPT-6.2 Sol"""

import argparse
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

from plate92 import ARCHIVE, DONORS, NAMES, PRINT, RETRY
import design92 as design
import checkplate91 as previous


def inspect(folder: Path) -> None:
    """Check the true printer program and unchanged key kit independently. — GPT-6.2 Sol"""
    archive = folder / ARCHIVE
    layout = folder / "layout.3mf"
    record = previous.read(folder / "layout.frame.json")
    frame = record["parts"]
    assert record["layout_sha256"] == previous.digest(layout) and frame.keys() == NAMES
    for row in frame.values():
        assert previous.digest(design.OUT / row["source"]) == row["source_sha256"], row
    native_receipt(folder)
    previous.v.audit(archive, layout, folder / "machine.json", NAMES)
    process = previous.extract(archive)
    assert process["first_layer_targets_c"] == {"nozzle": 245.0, "bed": 60.0}
    assert process["ending_targets_c"] == {"nozzle": 0.0, "bed": 0.0}
    heaters = thermal_program(archive)
    assert heaters == thermal_program(RETRY / ARCHIVE), heaters
    baseline = previous.extract(RETRY / ARCHIVE)
    assert process["global_options"] == baseline["global_options"]
    for name in DONORS:
        assert process["objects"][name] == baseline["objects"][name], name

    bases = previous.v.bases(archive)
    original = previous.read(RETRY / "bases.json")["parts"]
    minima = {name: 0.97 * original[name]["connected_base_mm2"] for name in DONORS}
    minima[design.CARRIER] = 0.97 * original[design.CARRIER]["first_layer_total_mm2"]
    minima.update({name: 6.0 for name in design.NAMES})
    previous.verify_bases(bases, minimum_base_mm2=minima)
    layers = previous.v.inspect(archive)
    previous.write(folder / "bases.json", bases)
    previous.write(folder / "layers.json", layers)
    assert layers["parts"].keys() == NAMES and not layers["native_support_moves"]
    unsupported = {name: part["completely_unsupported_starts"] for name, part in layers["parts"].items()
                   if part["completely_unsupported_starts"]}
    assert not unsupported, unsupported
    spans = carrier_spans(archive, layers["parts"][design.CARRIER]["runs_requiring_review"])
    ties = previous.tie_sections(archive, frame[design.CARRIER])

    poses = {name: np.asarray(row["assembly_to_machine"]) for name, row in frame.items()}
    clips = check_pin_clips(archive, frame, poses)
    points, labels = previous.read_native(archive)
    previous.render_first_layer(points, labels, folder / "first-layer.png")
    edges = np.r_[
        np.min(points[:, :2] - points[:, 3:4] / 2 - 0.06, axis=0),
        180 - np.max(points[:, :2] + points[:, 3:4] / 2 + 0.06, axis=0),
    ]
    assert min(edges) > 2, edges
    rod = previous.v.rod_bore(archive, poses[design.CARRIER])
    assert rod["min_radius_mm"] >= 3.75, rod
    routes = stock_routes(points, labels, poses, frame)
    del points
    donors = donor_deposition(folder)
    previous.write(
        folder / "native-stock.json",
        dict(
            archive_sha256=previous.digest(archive), layout_sha256=record["layout_sha256"],
            first_layer_and_foundation=early_feeds(archive), minimum_bed_edges_mm=edges.tolist(),
            minimum_connected_base_gap_mm=bases["minimum_base_gap_mm"], carrier_spans=spans,
            carrier_release_ties=ties, clip_openings_mm=clips, rod_passage=rod,
            unchanged_stock_routes=routes, donor_deposition=donors,
            first_layer_targets_c=process["first_layer_targets_c"],
            ending_targets_c=process["ending_targets_c"], executable_heater_commands=heaters,
            physical_fit_verified=False,
        ),
    )
    print("R92 native machine, adhesion, key-kit clearance and loose fittings checked", flush=True)


def release(primary: Path, reopened: Path) -> None:
    """Bind the reopened recipe, geometry, checks and untouched primary G-code. — GPT-6.2 Sol"""
    out = design.OUT
    guide = out / "assembly-guide.json"
    guide_hash = previous.digest(guide)
    motion = out / "motion92.json"
    layout_hash = previous.digest(primary / "layout.3mf")
    assert layout_hash == previous.digest(reopened / "layout.3mf")
    frame = previous.read(primary / "layout.frame.json")["parts"]
    carrier_hash = frame[design.CARRIER]["source_sha256"]
    assert previous.read(motion)["carrier_sha256"] == carrier_hash
    assert previous.read(motion)["guide_sha256"] == guide_hash
    scene = previous.read(guide)
    assert set(scene["print_components"]["keys"]) == NAMES
    meshes = scene["sources"]["meshes_sha256"]
    for name in (design.CARRIER, *design.NAMES):
        assert meshes[frame[name]["source"]] == frame[name]["source_sha256"], name
    primary_hash = previous.digest(primary / ARCHIVE)
    codes, receipts = [], []
    for folder, expected_input in ((primary, layout_hash), (reopened, primary_hash)):
        archive = folder / ARCHIVE
        receipt = native_receipt(folder)
        assert receipt["slice_input_sha256"] == expected_input
        assert receipt["reopened_sliced_archive"] == (folder == reopened)
        receipts.append(receipt)
        for report in ("native-stock.json", "locators92.json"):
            data = previous.read(folder / report)
            assert data["archive_sha256"] == receipt["archive_sha256"], report
            assert data["layout_sha256"] == layout_hash, report
            if report == "locators92.json":
                assert data["assembly_guide_sha256"] == guide_hash
        with ZipFile(archive) as z:
            codes.append(z.read("Metadata/plate_1.gcode"))
    previous.package(primary / ARCHIVE, primary / PRINT, NAMES)
    with ZipFile(primary / PRINT) as z:
        assert z.testzip() is None and z.read("Metadata/plate_1.gcode") == codes[0]
        (out / "tray.png").write_bytes(z.read("Metadata/plate_1.png"))
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        grams = float(plate.find("filament").get("used_g"))
    names = (ARCHIVE, PRINT, "layout.3mf", "layout.frame.json", "machine.json", "bases.json",
             "layers.json", "print-only.json", "first-layer.png", "native-stock.json", "locators92.json")
    for name in names:
        copyfile(primary / name, out / name)
    for name in ("native-stock.json", "locators92.json"):
        copyfile(reopened / name, out / ("reopened-" + name))
    previous.write(
        out / "plate-review.json",
        dict(
            revision="R92", printed_parts=sorted(NAMES), reused_parts=["Touch_Paddle"],
            physical_fit_verified=False, assembly_guide_sha256=guide_hash,
            cad_motion_report_sha256=previous.digest(motion), carrier_sha256=carrier_hash,
            layout_sha256=layout_hash, print_file=PRINT, print_file_sha256=previous.digest(out / PRINT),
            gcode_sha256=sha256(codes[0]).hexdigest(), native_receipts=receipts,
            reopened_gcode_byte_identical=codes[0] == codes[1],
            primary_audit_sha256=previous.digest(out / "native-stock.json"),
            reopened_audit_sha256=previous.digest(out / "reopened-native-stock.json"),
            estimate=dict(grams=grams, seconds=round(receipts[0]["plates"][0]["total_predication"])),
        ),
    )
    print(PRINT, previous.digest(out / PRINT), flush=True)


def native_receipt(folder: Path) -> dict:
    receipt = previous.read(folder / "OP1-hinge.gcode.native.json")
    assert receipt["archive_sha256"] == previous.digest(folder / ARCHIVE)
    assert receipt["return_code"] == 0 and len(receipt["plates"]) == 1
    assert not receipt["plates"][0]["warning_message"], receipt
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    return receipt


def check_pin_clips(archive: Path, frame: dict, poses: dict) -> dict:
    layers = previous.deposited_layers(archive, 6)
    clip_names = ("Pin_Clip", "Pin_Clip_Spare")
    original = previous.read(previous.R84 / "key-support.json")["pin_clip_openings_mm"]
    clip_source = design.OUT / frame[clip_names[0]]["source"]
    strengths = previous.inspect_clips(archive, frame, clip_source)
    widths = {}
    for name in clip_names:
        widths[name] = previous.clip_opening(layers[name], poses[name])
        assert all(np.allclose(values, original[name][side], atol=0.035)
                   for side, values in widths[name].items()), (name, widths[name])
        assert 0.53 <= strengths[name]["six_layer_cut"]["section_mm2"] <= 0.57
    return widths


def stock_routes(points, labels, poses, frame):
    carrier, _ = previous.route_groups()
    replaced = {"lid_from_front", "actual_retainer_insertion_and_removal", "switch_from_above",
                "seated_wire_outlet", "wired_connector_lowering"}
    routes = {design.CARRIER: {key: val for key, val in carrier.items()
                               if key not in replaced and not key.startswith("op1_")}}
    dfr = previous.dfr_routes()
    routes.update({name: dfr[name] for name in ("DFR_Clip_Left", "DFR_Clip_Right")})
    report = previous.route_report(routes, poses, points, labels)
    bar = "DFR_Post_Bar"
    body = previous.body_tools.load(design.OUT / frame[bar]["source"])
    low, high = np.asarray(body.transform(poses[bar][:3]).bounding_box()).reshape(2, 3)
    reach = 0.50 + points[:, 3:4] / 2
    near = np.all((points[:, :3] >= low - reach) & (points[:, :3] <= high + reach), axis=1)
    report.update(previous.route_report({bar: dfr[bar]}, poses, points[near], labels))
    return report


def donor_deposition(folder: Path) -> dict:
    stationary = {name: (0.0, 0.0) for name in DONORS}
    old = previous.native(RETRY, DONORS, stationary)
    new = previous.native(folder, DONORS, stationary)
    result = {}
    for name in DONORS:
        comparison = previous.deposited(old[name], new[name])
        limit = 0.12 if name in ("Pin_Clip", "Pin_Clip_Spare") else 0.065
        assert comparison["maximum_directed_sample_and_radius_delta_mm"] <= limit, (name, comparison)
        result[name] = comparison
    return result


def carrier_spans(archive: Path, spans: list) -> list:
    """Compare new free runs with the successful carrier before accepting them. — GPT-6.2 Sol"""
    old = previous.read(RETRY / "layers.json")["parts"][design.CARRIER]["runs_requiring_review"]
    with ZipFile(archive) as z:
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    marks = {round(float(line.split(":")[1]) * 5): i for i, line in enumerate(lines)
             if line.startswith("; Z_HEIGHT:")}
    report = []
    for span in spans:
        if any(previous.span_beads.previous.nearby(span, original) for original in old):
            continue
        data = previous.span_beads.paths_at_layer(lines, marks, span["layer"])
        contact = previous.span_beads.bead_contacts(data, span)
        guard = guard_reference(span, data, contact, old)
        if guard is not None:
            report.append(dict(span=span, bead=contact, previous_guard=guard))
            continue
        assert span["two_anchors"], (span, contact)
        if contact["longest_free_mm"] > 1.5:
            tails = previous.backed_tails(data, span)
            assert min(tails) >= contact["bead_width_mm"], (span, contact, tails)
            assert contact["longest_free_mm"] <= 2.5, (span, contact)
            assert contact["max_speed_mm_s"] <= 35.1 and contact["min_fan_fraction"] >= 0.63, (
                span, contact)
            contact["continuously_backed_tails_mm"] = tails
        report.append(dict(span=span, bead=contact))
    return report


def guard_reference(span: dict, data, contact: dict, original: list) -> dict | None:
    """Check the one resegmented guard curve against its successful R91 path. — GPT-6.2 Sol"""
    if span["layer"] != 129 or not np.allclose(
        span["extent_machine_xy"], [26.372, 158.941, 26.757, 159.641], atol=0.015
    ):
        return None
    reference = next(row for row in original if row["gcode_lines"] == [283831, 283854])
    with ZipFile(RETRY / ARCHIVE) as z:
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    marks = {round(float(line.split(":")[1]) * 5): i for i, line in enumerate(lines)
             if line.startswith("; Z_HEIGHT:")}
    before = previous.span_beads.paths_at_layer(lines, marks, 129)
    old_contact = previous.span_beads.bead_contacts(before, reference)
    tails = previous.backed_tails(data, span)
    assert max(tails) >= contact["bead_width_mm"] * 0.75, (span, contact, tails)
    assert contact["longest_free_mm"] <= old_contact["longest_free_mm"] + 0.05, (span, contact)
    assert contact["bead_width_mm"] >= old_contact["bead_width_mm"] - 0.015
    assert contact["max_speed_mm_s"] <= old_contact["max_speed_mm_s"]
    assert contact["min_fan_fraction"] >= old_contact["min_fan_fraction"] - 0.01
    return dict(reference_line_range=reference["gcode_lines"], old_contact=old_contact,
                current_backed_tails_mm=tails)


def early_feeds(archive: Path) -> dict:
    """Verify the same gentler base speeds that kept the R91 reprint seated. — GPT-6.2 Sol"""
    with ZipFile(archive) as z:
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        owners = {int(row.get("identify_id")): row.get("name") for row in plate.findall("object")}
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    assert set(owners.values()) == NAMES
    layer, owner, feed, feature = 0, None, 0.0, ""
    feeds = defaultdict(lambda: defaultdict(dict))
    for raw in lines:
        if raw in ("; CHANGE_LAYER", ";LAYER_CHANGE"):
            layer += 1
            if layer > 3:
                break
        elif raw.startswith("; start printing object, unique label id:"):
            owner = owners[int(raw.rsplit(":", 1)[1])]
        elif raw.startswith("; stop printing object"):
            owner = None
        elif raw.startswith("; FEATURE:"):
            feature = raw.split(":", 1)[1].strip()
        code, _, _ = raw.partition(";")
        cmd, _, args = code.strip().partition(" ")
        if cmd not in ("G0", "G1", "G2", "G3"):
            continue
        words = {word[0]: float(word[1:]) for word in args.split() if word[0] in "FEIXYJ"}
        feed = words.get("F", feed)
        if layer and owner and words.get("E", 0) > 0 and set(words) & set("XYIJ"):
            row = feeds[owner][layer]
            row[feature] = max(row.get(feature, 0.0), round(feed / 60, 3))
    assert set(feeds) == NAMES
    for name, by_layer in feeds.items():
        for feature, speed in by_layer[1].items():
            assert speed <= (15.01 if "wall" in feature.lower() else 20.01), (name, feature, speed)
    for layer in (2, 3):
        assert max(feeds[design.CARRIER][layer].values()) <= 25.01, feeds[design.CARRIER][layer]
    return feeds


def thermal_program(archive: Path) -> list:
    """Match actual temperature commands, including startup waits, to R91. — GPT-6.2 Sol"""
    with ZipFile(archive) as z:
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    commands = (line.partition(";")[0].strip().split() for line in lines)
    return [words for words in commands
            if words and words[0] in {"M104", "M109", "M140", "M190", "M141", "M191"}]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    check = commands.add_parser("inspect")
    check.add_argument("folder", type=Path)
    pack = commands.add_parser("release")
    pack.add_argument("primary", type=Path)
    pack.add_argument("reopened", type=Path)
    args = parser.parse_args()
    if args.action == "inspect":
        inspect(args.folder)
    else:
        release(args.primary, args.reopened)
