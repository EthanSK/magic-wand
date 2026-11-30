"""Verify the nine native owners, their layer support, open passages and the two clips' emitted speed. — GPT-6.2 Astra"""
from pathlib import Path
import sys
import re
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import numpy as np

import keyplate84 as source
from keyplate84 import kit
from clipmeasure import measure, disposable_floor
from fitkit import route_groups
import audit82
import routes80
import review78
from plate81 import verify_bases
from audit61 import MINIMA
from openings53 import read_native, check_routes
from sections81 import carrier_layers, line_section
from process83 import extract
import release61
from hashlib import sha256
from depositkit import native, deposited

v = audit82.v


def timing(path):
    with ZipFile(path) as z:
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    marks = [i for i, line in enumerate(lines) if line.startswith("; Z_HEIGHT:")]

    def minutes(i):
        return next(
            int(m.group(1))
            for line in reversed(lines[: i + 1])
            if (m := re.match(r"M73(?: P\d+)? R(\d+)", line))
        )

    return dict(
        header=lines[2],
        slicer=lines[1],
        layers=len(marks),
        material_g=float(lines[6].split(":")[1]),
        first_layer_minutes_from_display=minutes(marks[0]) - minutes(marks[1]),
        layer1_start_remaining_minutes=minutes(marks[0]),
        layer2_start_remaining_minutes=minutes(marks[1]),
    )


def structure(folder):
    frame = kit.read(folder / "layout.frame.json")["parts"]
    arc = folder / kit.ARCHIVE
    assert set(frame) == set(source.NAMES)
    assert all(
        kit.digest(source.EXPORTS / r["source"]) == r["source_sha256"]
        for r in frame.values()
    )
    native_receipt = kit.read(folder / "OP1-hinge.gcode.native.json")
    assert (
        native_receipt["archive_sha256"] == kit.digest(arc)
        and native_receipt["return_code"] == 0
        and not native_receipt["plates"][0]["warning_message"]
    )
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    v.audit(
        arc,
        folder / "layout.3mf",
        folder / "separation-and-machine.json",
        set(source.NAMES),
    )
    old_bases = kit.read(kit.EXPORTS / "bases.json")
    minima = {
        n: max(MINIMA.get(n, 0), 0.97 * old_bases["parts"][n]["connected_base_mm2"])
        for n in source.NAMES
    }
    minima["Key_Carrier"] = (
        0.97 * old_bases["parts"]["Key_Carrier"]["first_layer_total_mm2"]
    )
    bases = v.bases(arc)
    kit.write(folder / "bases.json", bases)
    verify_bases(bases, minimum_base_mm2=minima)
    layers = v.inspect(arc)
    kit.write(folder / "layers.json", layers)
    assert (
        set(layers["parts"]) == set(source.NAMES) and not layers["native_support_moves"]
    )
    assert all(not r["completely_unsupported_starts"] for r in layers["parts"].values())
    spans = review78.inspect(folder, baseline=kit.EXPORTS)
    data = measure(folder)
    carrier = carrier_layers(arc, frame["Key_Carrier"], 25)
    joints = {}
    for row in kit.read(kit.DONORS["keys"] / "release-contacts.json")["stations"]:
        a = row["r81"]
        cut = line_section(carrier, a["start_xy_mm"], a["end_xy_mm"])
        assert (
            abs(cut["area_mm2"] - a["area_mm2"]) < 0.09
            and cut["occupied_layers"] == a["occupied_layers"]
        )
        joints[row["station"]] = cut["area_mm2"]
    pad, clips = audit82.loose_parts(folder, source.EXPORTS)
    before = kit.read(kit.EXPORTS / "joint-kit.json")
    assert abs(pad["section_mm2"] - before["op1_pad"]["section_mm2"]) < 0.025
    for n, depths in clips.items():
        for depth, widths in depths.items():
            assert np.allclose(
                widths, before["pin_clip_sections"][n][depth], atol=0.035
            )
    record = dict(
        archive_sha256=kit.digest(arc),
        newly_reviewed_spans=spans,
        carrier_tab_sections_mm2=joints,
        op1_pad_section_mm2=pad["section_mm2"],
        pin_clip_openings_mm=clips,
        timing=timing(arc),
    )
    kit.write(folder / "key-support.json", record)
    print("all nine bases, layers, tabs, clip openings and feed", flush=True)


def routes(folder, carrier, paddle):
    arc = folder / kit.ARCHIVE
    points, labels = read_native(arc)
    frames = kit.read(folder / "layout.frame.json")["parts"]
    matrices = {n: np.asarray(row["assembly_to_machine"]) for n, row in frames.items()}
    groups = {}

    def test(n, paths, cloud=points):
        groups[n] = check_routes(paths, matrices[n], cloud, labels)

    test("Key_Carrier", carrier)
    test("Touch_Paddle", paddle)
    modern = routes80.routes()
    for n in ("DFR_Clip_Left", "DFR_Clip_Right"):
        test(n, modern[n])
    name = "DFR_Post_Bar"
    piece = audit82.b.load(source.EXPORTS / frames[name]["source"]).transform(
        matrices[name][:3]
    )
    bounds = np.asarray(piece.bounding_box()).reshape(2, 3)
    margin = 0.5 + points[:, 3:4] / 2
    near = points[
        np.all(
            (points[:, :3] >= bounds[0] - margin)
            & (points[:, :3] <= bounds[1] + margin),
            axis=1,
        )
    ]
    test(name, modern[name], near)
    side = kit.read(audit82.OUT / "retainer82.json")["click"][
        "retainer_side_float_in_the_holder_mm"
    ]
    op1 = audit82.check(
        folder, points, labels, frames, [-side["toward_minus_u"], side["toward_plus_u"]]
    )
    groups.update(op1.pop("parts"))
    assert sum(map(len, groups.values())) == 79
    assert all(
        not g["obstructed_poses"] for rows in groups.values() for g in rows.values()
    )
    reach = points[:, 3:4] / 2 + 0.06
    edges = np.r_[
        np.min(points[:, :2] - reach, axis=0),
        180 - np.max(points[:, :2] + reach, axis=0),
    ]
    assert min(edges) > 2
    tines = audit82.native_tines(folder, points, source.EXPORTS)
    old_tines = kit.read(kit.EXPORTS / "joint-kit.json")["op1_tines"]
    assert all(
        tines[n]["minimum_area_mm2"] >= old_tines[n]["minimum_area_mm2"] - 0.045
        for n in tines
    )
    kit.write(
        folder / "key-fit.json",
        dict(
            archive_sha256=kit.digest(arc),
            parts=groups,
            click=op1,
            minimum_all_path_bed_edges_mm=edges.astype(float).tolist(),
            op1_sections=tines,
        ),
    )
    print("79 key, paddle and fitting route families clear", flush=True)


def compare(folder):
    wanted = {n: (0.0, 0.0) for n in source.NAMES}
    before = native(kit.EXPORTS, wanted, wanted)
    after = native(folder, wanted, wanted)
    result = {n: deposited(before.pop(n), after.pop(n)) for n in source.NAMES}
    new_settings = extract(folder / kit.ARCHIVE)
    old_settings = extract(kit.EXPORTS / kit.ARCHIVE)
    assert old_settings["global_options"] == new_settings["global_options"]
    assert all(
        new_settings["objects"][n] == old_settings["objects"][n]
        for n in source.NAMES
        if n not in source.CLIPS
    )
    kit.write(
        folder / "key-deposition.json",
        dict(
            archive_sha256=kit.digest(folder / kit.ARCHIVE),
            donor_archive_sha256=kit.digest(kit.EXPORTS / kit.ARCHIVE),
            parts=result,
        ),
    )
    print(
        {
            n: d["maximum_directed_sample_and_radius_delta_mm"]
            for n, d in result.items()
        },
        flush=True,
    )


def wrap(folder):
    archive = folder / kit.ARCHIVE
    dest = folder / source.ARCHIVE_NAME
    release61.package(archive, dest, set(source.NAMES))
    with ZipFile(archive) as a, ZipFile(dest) as b:
        g = a.read("Metadata/plate_1.gcode")
        assert g == b.read("Metadata/plate_1.gcode")
    print(kit.digest(dest), sha256(g).hexdigest(), timing(archive), flush=True)


if __name__ == "__main__":
    command = sys.argv[1]
    folders = list(map(Path, sys.argv[2:]))
    if command == "routes":
        carrier, paddle = route_groups()
        for folder in folders:
            routes(folder, carrier, paddle)
    else:
        action = {
            "structure": structure,
            "compare": compare,
            "floor": disposable_floor,
            "wrap": wrap,
        }[command]
        for folder in folders:
            action(folder)
