"""Verify the exact R91 kit machine program and wrap the reviewed PETG trial."""
import argparse
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

from plate91 import (
    ARCHIVE,
    CARRIER,
    DONORS,
    GAUGE,
    NAMES,
    OUT,
    PADDLE,
    PRINT,
    R84,
    R85,
    R87,
    digest,
    read,
    write,
)

sys.path.insert(0, str(R84.parents[1] / "complete-kit"))
sys.path.insert(0, str(R84.parent))
from audit82 import b as body_tools
from beads82 import clip_opening, deposited_layers
from clipmeasure import inspect as inspect_clips
from depositkit import deposited, native
from fitkit import route_groups
import guard_layers76 as span_beads
from openings53 import check_routes, read_native
from plate81 import verify_bases, v
from process83 import extract
from release61 import package
from routes80 import routes as dfr_routes
from sections81 import carrier_layers, line_section
from support51 import GRID, footprint


def stock_routes(points, labels, poses, frame, source_root=OUT):
    carrier, paddle = route_groups()
    superseded = {
        "lid_from_front",
        "actual_retainer_insertion_and_removal",
        "switch_from_above",
        "seated_wire_outlet",
        "wired_connector_lowering",
    }
    carrier = {
        name: route
        for name, route in carrier.items()
        if name not in superseded and not name.startswith("op1_")
    }
    groups = {CARRIER: carrier, PADDLE: paddle}
    dfr = dfr_routes()
    for name in ("DFR_Clip_Left", "DFR_Clip_Right"):
        groups[name] = dfr[name]
    result = route_report(groups, poses, points, labels)
    # The bought sensor is fitted off the print bed. Use the same section
    # around the removed post bar as R84; unrelated parts parked elsewhere on
    # the plate do not travel with it. Keep every bead type around that part.
    post_bar = "DFR_Post_Bar"
    solid = body_tools.load(source_root / frame[post_bar]["source"]).transform(poses[post_bar][:3])
    low, high = np.asarray(solid.bounding_box()).reshape(2, 3)
    reach = .50 + points[:, 3:4] / 2
    near_post_bar = np.all((points[:, :3] >= low - reach) & (points[:, :3] <= high + reach), axis=1)
    result.update(route_report({post_bar: dfr[post_bar]}, poses, points[near_post_bar], labels))
    return result


def route_report(groups, poses, points, labels):
    reports = {
        name: check_routes(routes, poses[name], points, labels)
        for name, routes in groups.items()
    }
    for name, report in reports.items():
        # R84 and R85 independently found no surrounding beads on this
        # unconstrained segment of the freely moving hinge-fastener route.
        expected_empty = {"new_fasteners_during_lift_and_click"} if name == CARRIER else set()
        if name == "DFR_Post_Bar":
            # These two routes are outside the removed bar's neighborhood.
            # R84 measured that deliberately empty window and checked its
            # neighboring board connector on the bar separately.
            baseline = read(R84 / "key-fit.json")["parts"][name]
            expected_empty = {route for route, row in baseline.items() if not row["nearby_samples"]}
        failures = {
            key: row
            for key, row in report.items()
            if (not row["nearby_samples"] and key not in expected_empty)
            or row["obstructed_poses"]
        }
        assert not failures, (name, failures)
    return reports


def tie_sections(archive, frame):
    reference = (
        R84.parents[2] / "carbon-rod-holders-r81-breakaway-base/exports/release-contacts.json"
    )
    cloud = carrier_layers(archive, frame, 25)
    ties = {}
    for row in read(reference)["stations"]:
        baseline = row["r81"]
        cut = line_section(cloud, baseline["start_xy_mm"], baseline["end_xy_mm"])
        assert abs(cut["area_mm2"] - baseline["area_mm2"]) < 0.09, (
            row["station"],
            cut,
            baseline,
        )
        assert cut["occupied_layers"] == baseline["occupied_layers"], (
            row["station"],
            cut,
            baseline,
        )
        ties[row["station"]] = cut
    return ties


def reference_options():
    archives = {p: extract(p / ARCHIVE) for p in {R84, R85, R87}}
    return (
        {name: archives[folder]["objects"][name] for name, folder in DONORS.items()},
        archives[R87]["objects"][CARRIER],
        archives[R87]["global_options"],
    )


def compare_donors(folder):
    stationary = {name: (0.0, 0.0) for name in DONORS}
    current = native(folder, stationary, stationary)
    result = {}
    for donor in {R84, R85}:
        wanted = {name: stationary[name] for name in stationary if DONORS[name] == donor}
        earlier = native(donor, wanted, wanted)
        for name in wanted:
            record = deposited(earlier[name], current.pop(name))
            limit = 0.12 if name in {"Pin_Clip", "Pin_Clip_Spare"} else 0.065
            assert record["maximum_directed_sample_and_radius_delta_mm"] <= limit, (
                name,
                record,
            )
            record["donor_archive_sha256"] = digest(donor / ARCHIVE)
            result[name] = record
    return result


def render_first_layer(points, labels, output):
    """Draw deposited roads, including the separate tower that the STL preview omits."""
    from PIL import Image

    layer = points[np.isclose(points[:, 7], 0.2)]
    assert len(layer) and "Prime tower" in labels
    tower = layer[:, 5] == labels.index("Prime tower")
    origin = np.array([0.0, 0.0])
    shape = (round(180 / GRID),) * 2
    actual = np.full((*shape, 3), (248, 247, 243), dtype=np.uint8)
    actual[footprint(layer[~tower], origin, shape)] = (150, 46, 43)
    actual[footprint(layer[tower], origin, shape)] = (45, 96, 131)
    Image.fromarray(actual[::-1]).resize((900, 900), Image.Resampling.LANCZOS).save(output)


def backed_tails(data, span):
    """Verify continuous prior plastic on both sides of a curved free run."""
    points, lines, sequence, _, _ = data
    start, stop = span["gcode_lines"]
    work = np.flatnonzero((lines >= start) & (lines <= stop))
    same = np.flatnonzero(sequence == sequence[work[0]])
    a, b = np.searchsorted(same, [work[0], work[-1]])
    around = same[max(0, a - 38) : b + 39]
    xy = points[around, :2]
    nearby = np.all(
        (points[:, :2] >= xy.min(axis=0) - 1.1) & (points[:, :2] <= xy.max(axis=0) + 1.1),
        axis=1,
    )
    heights = np.rint(points[:, 7] * 5)
    layer = span["layer"]
    laid = points[
        nearby
        & ((heights == layer - 1) | ((heights == layer) & (sequence < sequence[work[0]])))
    ]
    distance = np.linalg.norm(xy[:, None] - laid[None, :, :2], axis=2)
    bonded = np.max((points[around, 3:4] + laid[None, :, 3]) / 2 - distance, axis=1) >= 0.03
    path = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]

    def continuous(indices):
        known = np.flatnonzero(bonded[indices])
        if not len(known):
            return 0.0
        split = np.where(np.diff(known) != 1)[0]
        end = known[split[0]] if len(split) else known[-1]
        return float(abs(path[indices[end]] - path[indices[known[0]]]))

    left = continuous(np.flatnonzero(around <= work[0])[::-1])
    right = continuous(np.flatnonzero(around >= work[-1]))
    return [round(left, 3), round(right, 3)]


def review_carrier_spans(archive, frame, spans):
    original = read(R87 / "layout.frame.json")["parts"][CARRIER]
    assert np.allclose(
        frame["assembly_to_machine"], original["assembly_to_machine"], atol=0.003
    )
    unchanged = read(R87 / "layers.json")["parts"][CARRIER]["runs_requiring_review"]
    with ZipFile(archive) as z:
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    marks = {
        round(float(line.split(":")[1]) * 5): i
        for i, line in enumerate(lines)
        if line.startswith("; Z_HEIGHT:")
    }
    reviewed = []
    cache = {}
    named = {
        155: ("Catch anchor rear", [49.218, 160.523], 2.50, 0.34, 35.1, 0.70),
        232: ("Service recess closure", [45.609, 159.959], 1.95, 0.30, 26.6, 0.87),
    }
    for span in spans:
        if any(span_beads.previous.nearby(span, before) for before in unchanged):
            continue
        layer = span["layer"]
        if layer not in cache:
            cache[layer] = span_beads.paths_at_layer(lines, marks, layer)
        data = cache[layer]
        contact = span_beads.bead_contacts(data, span)
        assert span["two_anchors"], (span, contact)
        if contact["longest_free_mm"] > 1.5:
            assert layer in named, (span, contact)
            feature, expected_xy, max_free, width, speed, fan = named[layer]
            assert np.linalg.norm(np.asarray(span["midpoint_machine_xy"]) - expected_xy) < 0.15
            tails = backed_tails(data, span)
            assert min(tails) >= contact["bead_width_mm"] >= width, (span, contact, tails)
            assert contact["longest_free_mm"] <= max_free, (span, contact)
            assert contact["max_speed_mm_s"] <= speed and contact["min_fan_fraction"] >= fan
            contact.update(feature=feature, continuously_backed_tails_mm=tails)
        reviewed.append(dict(span=span, bead=contact))
    return reviewed


def check_released_process(process):
    donors, carrier_options, global_options = reference_options()
    for name, options in {**donors, CARRIER: carrier_options}.items():
        assert process["objects"][name] == options, (name, process["objects"][name], options)
    assert process["global_options"] == global_options


def inspect(
    folder, *, source_root=OUT, check_process=check_released_process, check_deposition=compare_donors
):
    archive = folder / ARCHIVE
    layout = folder / "layout.3mf"
    frame_record = read(folder / "layout.frame.json")
    frame = frame_record["parts"]
    assert frame_record["layout_sha256"] == digest(layout)
    assert frame.keys() == NAMES
    for row in frame.values():
        assert digest(source_root / row["source"]) == row["source_sha256"]
    receipt = read(folder / "OP1-hinge.gcode.native.json")
    assert receipt["archive_sha256"] == digest(archive)
    assert receipt["return_code"] == 0 and len(receipt["plates"]) == 1
    assert not receipt["plates"][0]["warning_message"], receipt
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    v.audit(archive, layout, folder / "machine.json", NAMES)
    print("Machine profile and nine object owners verified", flush=True)

    process = extract(archive)
    check_process(process)
    assert process["first_layer_targets_c"] == {"nozzle": 245.0, "bed": 60.0}
    assert process["ending_targets_c"] == {"nozzle": 0.0, "bed": 0.0}
    gauge_options = process["objects"][GAUGE]["effective_options"]
    assert gauge_options["brim_type"] == "no_brim" and gauge_options["enable_support"] == "0"

    bases = v.bases(archive)
    historical = {
        **read(R84 / "bases.json")["parts"],
        PADDLE: read(R85 / "bases.json")["parts"][PADDLE],
    }
    minima = {name: 0.97 * historical[name]["connected_base_mm2"] for name in DONORS}
    minima[CARRIER] = 0.97 * historical[CARRIER]["first_layer_total_mm2"]
    minima[GAUGE] = 550
    verify_bases(bases, minimum_base_mm2=minima)
    write(folder / "bases.json", bases)
    layers = v.inspect(archive)
    assert layers["parts"].keys() == NAMES and not layers["native_support_moves"]
    assert all(
        not row["completely_unsupported_starts"] for row in layers["parts"].values()
    ), layers
    assert layers["parts"][GAUGE]["layers"] == 11
    assert not layers["parts"][GAUGE]["runs_requiring_review"]
    write(folder / "layers.json", layers)

    new_spans = review_carrier_spans(
        archive, frame[CARRIER], layers["parts"][CARRIER]["runs_requiring_review"]
    )
    ties = tie_sections(archive, frame[CARRIER])
    print("Contact bases, support starts, carrier ties and spans verified", flush=True)

    poses = {name: np.asarray(row["assembly_to_machine"]) for name, row in frame.items()}
    clip_names = ("Pin_Clip", "Pin_Clip_Spare")
    clip_layers = deposited_layers(archive, 6)
    clips = {name: clip_opening(clip_layers[name], poses[name]) for name in clip_names}
    last_widths = read(R84 / "key-support.json")["pin_clip_openings_mm"]
    clip_measurements = inspect_clips(
        archive, frame, (source_root / frame[clip_names[0]]["source"]).resolve()
    )
    for name, widths in clips.items():
        assert all(
            np.allclose(values, last_widths[name][position], atol=0.035)
            for position, values in widths.items()
        ), (name, widths)
        clip = clip_measurements[name]
        assert 0.53 <= clip["six_layer_cut"]["section_mm2"] <= 0.57, (
            name,
            clip["six_layer_cut"],
        )
        assert all(
            max(row["feed_range_mm_s"][1] for row in layer["features"].values())
            <= (30.01 if layer["layer"] == 1 else 35.01)
            for layer in clip["rows"]
        ), (name, clip)
    points, labels = read_native(archive)
    render_first_layer(points, labels, folder / "first-layer.png")
    edges = np.r_[
        np.min(points[:, :2] - points[:, 3:4] / 2 - 0.06, axis=0),
        180 - np.max(points[:, :2] + points[:, 3:4] / 2 + 0.06, axis=0),
    ]
    assert min(edges) > 2, edges
    from deposits91 import audit_bosses, audit_comparator

    guide_hash = digest(OUT / "assembly-guide.json")
    bosses, op1_routes = audit_bosses(archive, points, labels, poses[CARRIER])
    assert digest(OUT / "assembly-guide.json") == guide_hash
    print("OP1 boss size, header clearance and retaining catch verified", flush=True)
    rod = v.rod_bore(archive, poses[CARRIER])
    assert rod["min_radius_mm"] >= 3.75, rod
    routes = stock_routes(points, labels, poses, frame, source_root)
    print("Rod, keys, battery, hinge and DFRobot route witnesses verified", flush=True)
    del points
    comparator = audit_comparator(archive, poses[GAUGE])
    matches = check_deposition(folder)
    print(
        f"Two OP1 bosses, three comparator stations and {len(matches)} part comparisons verified",
        flush=True,
    )
    write(
        folder / "plate-audit.json",
        dict(
            archive_sha256=digest(archive),
            layout_sha256=digest(layout),
            assembly_guide_sha256=guide_hash,
            parts=frame,
            process=process,
            minimum_all_path_bed_edges_mm=edges.tolist(),
            minimum_connected_base_gap_mm=bases["minimum_base_gap_mm"],
            retained_part_deposition=matches,
            carrier_new_spans=new_spans,
            carrier_release_ties=ties,
            rod_passage=rod,
            pin_clip_openings=clips,
            pin_clip_sections=clip_measurements,
            stock_routes=routes,
            op1_routes=op1_routes,
            op1_boss_sections=bosses,
            comparator_stations=comparator,
            physical_fit_verified=False,
        ),
    )


def release(primary, reopened, *, output_dir=OUT, print_name=PRINT):
    reports = []
    receipts = []
    codes = []
    expect_input = digest(primary / "layout.3mf")
    assert expect_input == digest(reopened / "layout.3mf")
    for index, folder in enumerate((primary, reopened)):
        archive = folder / ARCHIVE
        receipt = read(folder / "OP1-hinge.gcode.native.json")
        assert receipt["slice_input_sha256"] == expect_input
        assert receipt["reopened_sliced_archive"] == bool(index)
        expect_input = digest(archive)
        assert receipt["archive_sha256"] == expect_input and receipt["return_code"] == 0
        assert not receipt["plates"][0]["warning_message"], receipt
        receipts.append(receipt)
        with ZipFile(archive) as z:
            codes.append(z.read("Metadata/plate_1.gcode"))
        if index == 0 or codes[0] != codes[1]:
            report = read(folder / "plate-audit.json")
            assert report["archive_sha256"] == expect_input
            reports.append(folder / "plate-audit.json")
    first = primary / ARCHIVE
    guide = read(OUT / "assembly-guide.json")
    guide_hash = digest(OUT / "assembly-guide.json")
    assert set(guide["print_components"]["keys"]) == NAMES
    carrier_source = guide["modules"]["pin_hinge"]["actors"]["carrier"]["file"]
    carrier_hash = read(primary / "layout.frame.json")["parts"][CARRIER]["source_sha256"]
    assert digest(OUT / carrier_source) == carrier_hash
    assert guide["sources"]["meshes_sha256"][carrier_source] == carrier_hash
    assert read(reports[0])["assembly_guide_sha256"] == guide_hash
    motion_file = OUT / "motion91.json"
    motion = read(motion_file)
    assert motion["carrier_sha256"] == carrier_hash and motion["guide_sha256"] == guide_hash
    with ZipFile(first) as z:
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        estimate = {
            "grams": float(plate.find("filament").get("used_g")),
            "seconds": round(receipts[0]["plates"][0]["total_predication"]),
        }
    package(first, primary / print_name, NAMES)
    with ZipFile(primary / print_name) as z:
        assert z.testzip() is None and z.read("Metadata/plate_1.gcode") == codes[0]
        (output_dir / "tray.png").write_bytes(z.read("Metadata/plate_1.png"))
    for path in (
        primary / "layout.3mf",
        primary / "layout.frame.json",
        first,
        primary / print_name,
        primary / "print-only.json",
        primary / "machine.json",
        primary / "bases.json",
        primary / "layers.json",
        primary / "first-layer.png",
        *reports[:1],
    ):
        copyfile(path, output_dir / path.name)
    if len(reports) == 2:
        copyfile(reports[1], output_dir / "reopened-plate-audit.json")
    write(
        output_dir / "plate-review.json",
        dict(
            revision="R91",
            printed_parts=sorted(NAMES),
            functional_parts=sorted(NAMES - {GAUGE}),
            comparator_diameters_mm=[4.8, 4.9, 5.0],
            physical_fit_verified=False,
            estimate=estimate,
            assembly_guide_sha256=guide_hash,
            cad_motion_report_sha256=digest(motion_file),
            carrier_sha256=carrier_hash,
            layout_sha256=digest(output_dir / "layout.3mf"),
            print_file=print_name,
            print_file_sha256=digest(output_dir / print_name),
            gcode_sha256=sha256(codes[0]).hexdigest(),
            native_receipts=receipts,
            reopened_gcode_byte_identical=codes[0] == codes[1],
            primary_audit_sha256=digest(reports[0]),
            reopened_audit_sha256=digest(reports[1]) if len(reports) > 1 else None,
        ),
    )
    print(print_name, estimate, digest(output_dir / print_name), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("inspect", "release"))
    parser.add_argument("folders", type=Path, nargs="+")
    args = parser.parse_args()
    {"inspect": inspect, "release": release}[args.operation](*args.folders)
