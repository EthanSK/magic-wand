"""Check both native three-part slices against the assembled mechanisms and existing PETG process."""
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import numpy as np
from plate85 import OUT, REFERENCE, PADDLE, LID, CARRIER, NAMES, digest
from audit82 import v, b
import routes82 as old
from assembly82 import lifted_corners, slide_against_keys
from openings53 import read_native, check_routes
from plate81 import verify_bases
from sections81 import carrier_layers, line_section
from plate85 import HARDWARE

sys.path.insert(0, str(HARDWARE / "carbon-rod-holders-r84-raised-xiao/complete-kit"))
from fitkit import route_groups

import review78
from process83 import extract


def structure(folder):
    arc = folder / v.ARCHIVE
    record = v.read(folder / "layout.frame.json")
    assert record["layout_sha256"] == digest(folder / "layout.3mf")
    frames = record["parts"]
    assert set(frames) == NAMES
    assert all(
        digest(OUT / row["source"]) == row["source_sha256"] for row in frames.values()
    )
    assert (
        frames[PADDLE]["source_sha256"]
        == v.read(REFERENCE / "layout.frame.json")["parts"][PADDLE]["source_sha256"]
    )
    receipt = v.read(folder / "OP1-hinge.gcode.native.json")
    assert receipt["archive_sha256"] == digest(arc) and receipt["return_code"] == 0
    assert not receipt["plates"][0]["warning_message"]
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    v.audit(arc, folder / "layout.3mf", folder / "separation-and-machine.json", NAMES)
    bases = v.bases(arc)
    v.write(folder / "bases.json", bases)
    previous = v.read(REFERENCE / "bases.json")["parts"]
    minima = {n: 0.96 * previous[n]["connected_base_mm2"] for n in NAMES}
    minima[CARRIER] = 0.96 * previous[CARRIER]["first_layer_total_mm2"]
    verify_bases(bases, minimum_base_mm2=minima)
    carrier_cloud = carrier_layers(arc, frames[CARRIER], 25)
    layout81 = HARDWARE / "carbon-rod-holders-r81-breakaway-base/exports"
    # The six release sections assume R81's actual machine translation.
    assert np.allclose(
        frames[CARRIER]["assembly_to_machine"],
        v.read(layout81 / "layout.frame.json")["parts"][CARRIER]["assembly_to_machine"],
        atol=0.001,
    )
    ties = {}
    for station in v.read(layout81 / "release-contacts.json")["stations"]:
        expected = station["r81"]
        cut = line_section(
            carrier_cloud, expected["start_xy_mm"], expected["end_xy_mm"]
        )
        assert (
            abs(cut["area_mm2"] - expected["area_mm2"]) < 0.09
            and cut["occupied_layers"] == expected["occupied_layers"]
        )
        ties[station["station"]] = cut["area_mm2"]
    layers = v.inspect(arc)
    v.write(folder / "layers.json", layers)
    assert set(layers["parts"]) == NAMES and not layers["native_support_moves"]
    assert not any(
        part["completely_unsupported_starts"] for part in layers["parts"].values()
    )
    spans = review78.inspect(folder, baseline=REFERENCE)
    process = extract(arc)
    ref = extract(REFERENCE / v.ARCHIVE)
    assert process["global_options"] == ref["global_options"]
    assert process["first_layer_targets_c"] == {
        "nozzle": 245.0,
        "bed": 60.0,
    } and process["ending_targets_c"] == {"nozzle": 0.0, "bed": 0.0}
    with ZipFile(arc) as f:
        plate = ET.fromstring(f.read("Metadata/slice_info.config")).find("plate")
        assert {
            obj.get("name")
            for obj in plate.findall("object")
            if obj.get("skipped") != "true"
        } == NAMES
        header = f.read("Metadata/plate_1.gcode").decode().splitlines()[:15]
    from feeds85 import paddle_feeds

    feeds = paddle_feeds(arc)
    earlier = paddle_feeds(REFERENCE / v.ARCHIVE)
    assert (
        max(
            feeds.get(feature, 0)
            for feature in (
                "Top surface",
                "Internal solid infill",
                "Gap infill",
                "Inner wall",
            )
        )
        <= 35.1
    ), feeds
    assert feeds["Bridge"] <= 16.1 and feeds["Overhang wall"] <= 35.1, feeds
    v.write(
        folder / "print-process.json",
        dict(
            archive_sha256=digest(arc),
            setup=process,
            header=header,
            paddle_feed_max_mm_s=feeds,
            prior_paddle_feed_max_mm_s=earlier,
            new_supported_spans=spans,
            carrier_release_tabs_mm2=ties,
        ),
    )


def mechanism(folder):
    arc = folder / v.ARCHIVE
    points, labels = read_native(arc)
    frame = v.read(folder / "layout.frame.json")["parts"]
    pose = {k: np.asarray(a["assembly_to_machine"]) for k, a in frame.items()}
    mesh, steps = old.populated_module(OUT)
    insertion = ["Fit the OP1 retainer", "Remove the OP1 retainer"]
    carrier_spaces, paddle_spaces = route_groups()
    # The wide front half of the retainer and its tapered wings move into
    # the space opened by the shorter rail noses. Test their real swept
    # material against the carrier beads, at both lateral play limits.
    from fit85 import new_rail_overlap_material

    overlap = new_rail_overlap_material()
    axis_u = np.asarray(b.board_matrix())[:, 0]
    carrier_spaces["new_overlap_through_slider_insertion_and_end_stop"] = [
        overlap.transform(m).translate(axis_u * offset)
        for m in old.relative_poses(steps, insertion, "lid", "carrier")
        for offset in [-0.20, 0.0, 0.34]
    ]
    # The new rail's plan lead-in ends at v4.06, near the anchored end
    # of the slit. Trace the full upper edge in that neighbourhood through
    # real carrier paths. The underside is the intentionally seated face.
    latch_anchor = mesh["lid"] ^ b.to_world(b.box(-7.25, -5.3, 3.75, 4.5, 11.46, 12.37))
    assert latch_anchor.volume() > 0.5
    carrier_spaces["spring_anchor_at_end_of_rail_lead_in"] = [
        latch_anchor.transform(m).translate(axis_u * offset)
        for m in old.relative_poses(steps, insertion, "lid", "carrier")
        for offset in (-0.2, 0.0, 0.34)
    ]
    paddle_spaces["actual_r85_slider_insertion_removal"] = old.relative_sweep(
        mesh, steps, insertion, "lid", "cap"
    )
    routes = {
        CARRIER: check_routes(carrier_spaces, pose[CARRIER], points, labels),
        PADDLE: check_routes(paddle_spaces, pose[PADDLE], points, labels),
        LID: {},
    }
    # The white lead goes up through the fixed holder before the slider is fitted.
    plug_sequence = [
        "Thread the white plug up from below",
        "Turn the plug upright above the holder",
        "Push the board onto the plug",
        "Lower the board into its three holes",
    ]
    assert all("lid" not in frame for name in plug_sequence for frame in steps[name])
    installed_plug = b.union(
        mesh[n] for n in ("housing", "sockets", "plug", "terminals")
    )
    plug_sweep = [
        installed_plug.transform(mat)
        for mat in old.relative_poses(steps, insertion, "plug", "lid")
    ]
    plug_gap = min(shape.min_gap(mesh["lid"], 5.0) for shape in plug_sweep)
    assert plug_gap > 0.05, plug_gap
    press = "Press the lower half of the pad"
    rest = steps[press][0]
    fitted = {
        k: shape.transform(old.transform(rest, k)[:3])
        for k, shape in mesh.items()
        if k in rest
    }
    paddle, keeper, board = fitted["cap"], fitted["lid"], fitted["board"]
    stop = old.first_contact(
        lambda a: (old.hinge.rotate(paddle, a) ^ fitted["switch"]).volume() > 0.001, 4.0
    )
    assert 0.3 < stop < 3.0
    float_limits = [-0.20, 0.34]
    moving = (
        "cap",
        "post_bar",
        "clip_left",
        "clip_right",
        "sensor",
        "electrode",
        "connector",
        "gravity_plug",
        "sensor_lead",
        "flat_electrode",
    )

    def region(part, margin):
        limits = part.bounding_box()
        return b.box(
            *(v for i in range(3) for v in (limits[i] - margin, limits[i + 3] + margin))
        )

    roi = region(keeper, 3)
    populated = b.union([fitted[n] ^ roi for n in moving])
    window = region(mesh["lid"], 1.0)
    moving_poses = []
    clearance = {}
    for label, angle, shape in old.operating_poses(populated, stop, float_limits):
        gap = float(shape.min_gap(keeper, 4.0))
        clearance[label] = min(clearance.get(label, 4.0), gap)
        moving_poses.append(shape)
    assert min(clearance.values()) > 0.05, clearance
    sweeps = {
        "populated_paddle_centre_corners_and_return": moving_poses,
        "resting_paddle_during_slider_insertion_and_removal": old.relative_sweep(
            mesh,
            steps,
            ["Fit the OP1 retainer", "Remove the OP1 retainer"],
            "cap",
            "lid",
        ),
        "paddle_three_pressed_positions": old.relative_sweep(
            mesh, steps, [press], "cap", "lid"
        ),
    }
    for name, poses in sweeps.items():
        hits = []
        tested = nearby = 0
        for offset in range(0, len(poses), 5):
            batch = [shape ^ window for shape in poses[offset : offset + 5]]
            tested_row = check_routes({name: batch}, pose[LID], points, labels)[name]
            hits.extend(
                [
                    {**r, "pose": r["pose"] + offset}
                    for r in tested_row["obstructed_poses"]
                ]
            )
            tested += tested_row["checked_in_combined_route"]
            nearby = max(nearby, tested_row["nearby_samples"])
        routes[LID][name] = dict(
            poses=len(poses),
            checked_in_combined_route=tested,
            nearby_samples=nearby,
            obstructed_poses=hits,
        )
    pcb = [(board ^ keeper).volume(), (board.translate((0, 0, 0.35)) ^ keeper).volume()]
    assert pcb[0] < 0.01 and pcb[1] > 1
    assembly = dict(
        printed_parts=routes,
        switch_stop_deg=stop,
        pcb_overlap_seated_lifted_mm3=pcb,
        operating_clearances_mm=clearance,
        original_plug_threading_frames_without_slider=sum(
            len(steps[n]) for n in plug_sequence
        ),
        inserted_plug_hardware_to_slider_min_mm=plug_gap,
        capture=lifted_corners(paddle, keeper, float_limits),
        slide_clear_of_keys=v.read(OUT / "key-access.json")["slide_clear_of_keys"],
        physical_fit_verified=False,
        archive_sha256=digest(arc),
        assembly_guide_sha256=digest(OUT / "assembly-guide.json"),
    )
    assert all(
        not r["obstructed_poses"] for group in routes.values() for r in group.values()
    )
    # An empty neighbourhood is expected for the freely moving hinge
    # fasteners. Check the original native reference independently.
    empty = {
        (part, name)
        for part, group in routes.items()
        for name, r in group.items()
        if not r["nearby_samples"]
    }
    assert empty == {(CARRIER, "new_fasteners_during_lift_and_click")}, empty
    baseline = v.read(REFERENCE / "key-fit.json")["parts"][CARRIER]
    assert baseline["new_fasteners_during_lift_and_click"]["nearby_samples"] == 0
    assembly["checks_passed"] = True
    v.write(folder / "mechanism-fit.json", assembly)


if __name__ == "__main__":
    if sys.argv[1] == "key-access":
        mesh, steps = old.populated_module(OUT)
        v.write(
            OUT / "key-access.json",
            dict(
                assembly_guide_sha256=digest(OUT / "assembly-guide.json"),
                slide_clear_of_keys=slide_against_keys(mesh["lid"], steps),
            ),
        )
    else:
        {"structure": structure, "mechanism": mechanism}[sys.argv[1]](Path(sys.argv[2]))
