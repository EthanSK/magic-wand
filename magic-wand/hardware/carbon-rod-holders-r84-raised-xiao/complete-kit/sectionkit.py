"""Remeasure the six carrier break tabs, XIAO front stops, loose pin fittings and keeper bridge roads. — GPT-6.2 Astra"""
import sys
from pathlib import Path
from zipfile import ZipFile
import re
import numpy as np

import kit84 as k

sys.path.insert(0, str(k.HERE.parent))
import audit82
from beads82 import deposited_layers, pad_perimeter
from sections81 import carrier_layers, line_section
import sections84
import working83
import review78


def inspect(folder):
    arc = folder / k.ARCHIVE
    frames = k.read(folder / "layout.frame.json")["parts"]
    holder = "XIAO_Rod_Holder"
    keeper = "XIAO_Near_Keeper"
    points, labels = audit82.v.read_native(arc)
    radii = points[:, 3:4] / 2 + 0.06
    edge = np.r_[
        np.min(points[:, :2] - radii, axis=0),
        180 - np.max(points[:, :2] + radii, axis=0),
    ]
    assert min(edge) > 2, edge
    carrier = carrier_layers(arc, frames["Key_Carrier"], 25)
    joints = {}
    qualified = k.read(k.DONORS["keys"] / "release-contacts.json")
    for station in qualified["stations"]:
        ref = station["r81"]
        cut = line_section(carrier, ref["start_xy_mm"], ref["end_xy_mm"])
        assert (
            abs(cut["area_mm2"] - ref["area_mm2"]) < 0.09
            and cut["occupied_layers"] == ref["occupied_layers"]
        ), (station["station"], cut)
        joints[station["station"]] = cut["area_mm2"]
    print("six break tabs", joints, flush=True)
    early = deposited_layers(arc, 16)
    body = working83.h.h22.read(k.EXPORTS / frames[holder]["source"]).transform(
        np.array(frames[holder]["assembly_to_machine"])[:3]
    )
    ties = pad_perimeter(early[holder][:2], body, offset=0.35)
    assert 1.9 < ties["section_mm2"] < 2.4 and len(ties["layers"][0]["crossings"]) == 6
    pad, clips = audit82.loose_parts(folder, k.EXPORTS)
    old = k.read(k.DONORS["fittings"] / "click-pads.json")
    assert abs(old["pad"]["section_mm2"] - pad["section_mm2"]) < 0.025
    for n, row in clips.items():
        for key, widths in row.items():
            assert (
                np.max(np.abs(np.array(widths) - old["clip_sections"][n][key])) < 0.035
            )
    tines = audit82.native_tines(folder, points, k.EXPORTS)
    before = k.read(k.DONORS["fittings"] / "click-tines.json")["tines"]
    assert all(
        tines[n]["minimum_area_mm2"] >= before[n]["minimum_area_mm2"] - 0.045
        for n in tines
    )
    current = k.read(folder / "layers.json")["parts"]
    refs = {n: k.DONORS[row[0]] for n, row in k.PARTS.items()}
    new_spans = review78.inspect(folder, baseline=k.DONORS["keys"], part_baselines=refs)
    kneck = working83.paw_neck(
        early[keeper], np.array(frames[keeper]["assembly_to_machine"])
    )
    weld = working83.weld_sections(
        early[keeper], np.array(frames[keeper]["assembly_to_machine"])
    )
    refw = k.read(k.DONORS["fittings"] / "wired-routes.json")
    for side, rs in weld.items():
        assert all(
            abs(v["area_mm2"] - b["area_mm2"]) < 0.05
            for v, b in zip(rs, refw["keeper_shoulder_welds"][side], strict=True)
        )
    assert all(
        abs(a["deposited_section_mm2"] - b["deposited_section_mm2"]) < 0.04
        for a, b in zip(kneck, refw["right_paw_neck"], strict=True)
    )
    with ZipFile(arc) as native:
        lines = native.read("Metadata/plate_1.gcode").decode().splitlines()
    wanted = {
        i
        for row in current[keeper]["runs_requiring_review"]
        if row["mm"] > 5
        for i in row["gcode_lines"]
    }
    records = []
    fan = 0.0
    speed = None
    width = None
    feature = None
    for i, line in enumerate(lines, 1):
        if line.startswith("; LINE_WIDTH:"):
            width = float(line.split(":")[1])
        if line.startswith("; FEATURE:"):
            feature = line.split(":")[1].strip()
        if line.startswith("M106 "):
            channel = re.search(r"\bP(\d+)", line)
            pwm = re.search(r"\bS([\d.]+)", line)
            if (not channel or channel.group(1) == "1") and pwm:
                fan = float(pwm.group(1))
        elif line.strip() == "M107":
            fan = 0.0
        if line.startswith(("G0 ", "G1 ", "G2 ", "G3 ")):
            field = re.search(r"\bF([\d.]+)", line)
            if field:
                speed = float(field.group(1)) / 60.0
        if i in wanted:
            records.append(
                dict(
                    line=i,
                    speed_mm_s=speed,
                    fan_pwm=fan,
                    width_mm=width,
                    feature=feature,
                )
            )
    assert len(records) == len(wanted) == 5 and all(
        row["speed_mm_s"] <= 16.01 for row in records
    )
    spans = {
        row["gcode_lines"][0]: row
        for row in current[keeper]["runs_requiring_review"]
        if row["mm"] > 5
    }
    walls = [r for r in records if r["feature"] == "Overhang wall"]
    (fill,) = [r for r in records if r["feature"] == "Gap infill"]
    assert (
        len(walls) == 4
        and all(w["fan_pwm"] == 255 for w in walls)
        and fill["fan_pwm"] >= 127.5
    )
    centre = spans[fill["line"]]
    fy = centre["midpoint_machine_xy"][1]
    sides = []
    for sign in (-1, 1):
        choices = [
            w
            for w in walls
            if w["line"] < fill["line"]
            and sign * (spans[w["line"]]["midpoint_machine_xy"][1] - fy) > 0
        ]
        wall = min(
            choices, key=lambda w: abs(spans[w["line"]]["midpoint_machine_xy"][1] - fy)
        )
        laid = spans[wall["line"]]
        overlap = (fill["width_mm"] + wall["width_mm"]) / 2 - abs(
            laid["midpoint_machine_xy"][1] - fy
        )
        assert (
            overlap >= 0.04
            and laid["extent_machine_xy"][0] <= centre["extent_machine_xy"][0]
            and laid["extent_machine_xy"][2] >= centre["extent_machine_xy"][2]
        )
        sides.append(round(overlap, 4))
    result = dict(
        archive_sha256=k.digest(arc),
        all_paths_bed_edge_mm=edge.astype(float).tolist(),
        carrier_release_station_mm2=joints,
        xiao_ties=ties,
        op1_pad=pad,
        pin_clip_sections=clips,
        op1_tines=tines,
        keeper_welds=weld,
        keeper_paw_neck=kneck,
        keeper_bridge_end_road_conditions=records,
        keeper_centre_road_lateral_overlaps_mm=sides,
        newly_reviewed_spans=new_spans,
    )
    k.write(folder / "joint-kit.json", result)
    sections84.inspect(folder)


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        inspect(Path(arg))
