"""Bind the independent native checks, pad coverage and the exact wide-base trial instructions. — GPT-6.2 Astra"""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import json
import re
import sys

import numpy as np

from retry84 import HERE, OUT, HOLDER, PRINT, MODEL, SETTINGS, RANGES, decode, digest, read, write, tag
from audit82 import v
from layers53 import q, roofs51
from release84 import REPORTS
from sections84 import verify, local_print


PRODUCTS = HERE / "exports"


def process_check(archive, original):
    with ZipFile(archive) as current, ZipFile(original) as old:
        cfg = "Metadata/project_settings.config"
        assert current.read(cfg) == old.read(cfg)

        def object_options(z):
            obj = ET.fromstring(z.read(SETTINGS)).find("object")
            return {m.get("key"): m.get("value") for m in obj.findall("metadata") if m.get("key")}

        assert object_options(current) == object_options(old)

        def height_bands(z):
            return [
                (
                    float(row.get("min_z")),
                    float(row.get("max_z")),
                    {opt.get("opt_key"): opt.text for opt in row.findall("option")},
                )
                for row in ET.fromstring(z.read(RANGES)).find("object")
            ]

        source, changed = height_bands(old), height_bands(current)
        for height in [(i + 0.5) * 0.2 for i in range(142)]:
            lookup = lambda bands: next((dict(o) for a, b, o in bands if a <= height < b), {})
            before, after = lookup(source), lookup(changed)
            if abs(height - 0.70) < 0.001:
                assert after.pop("top_surface_pattern") == "concentric"
            assert before == after, (height, before, after)
        return sha256(current.read(cfg)).hexdigest()


def scan_feet(folder):
    archive = folder / v.ARCHIVE
    with ZipFile(folder / "layout.3mf") as layout:
        model = ET.fromstring(layout.read(MODEL))
        build = model.find(tag("build"))
        parts = list(build)
        assert len(parts) == 1
        ref = parts[0]
        trans = np.asarray([float(x) for x in ref.get("transform").split()])
        assert np.allclose(trans[:9], np.eye(3).ravel())
        resources = model.find(tag("resources"))
        parent = resources.find(f"{tag('object')}[@id='{ref.get('objectid')}']")
        meshes = [
            decode(resources.find(f"{tag('object')}[@id='{c.get('objectid')}']")).translate(trans[9:])
            for c in parent.find(tag("components"))
        ]
    body, pads = meshes
    with ZipFile(archive) as native:
        lines = native.read("Metadata/plate_1.gcode").decode().splitlines()
        text = "\n".join(
            lines[: next(i for i, line in enumerate(lines) if line.startswith("; Z_HEIGHT: 0.6"))]
        )
        config = json.loads(native.read("Metadata/project_settings.config"))
    points, names, _ = q.extrusion_points(text, 0.075)
    numbers, _, speeds, fans = roofs51.map_moves(q, text, len(points), step=0.075)
    acceleration = []
    max_x = max_y = target = 0
    for line in text.splitlines():
        cmd = line.split(";")[0].split()
        if cmd and cmd[0] in ("M201", "M204"):
            values = {p[0]: float(p[1:]) for p in cmd[1:] if p[0] in "SXY"}
            if cmd[0] == "M201":
                max_x, max_y = values.get("X", max_x), values.get("Y", max_y)
            else:
                target = values.get("S", target)
        acceleration.append([max_x, max_y, target])
    acc = np.array(acceleration)[numbers - 1]
    points[:, :2] += np.fromstring(config["extruder_offset"][0], sep="x")
    # Single-object Bambu files may omit owner tags. The disconnected tower/skirt
    # are excluded only from this pad-fill metric. The working-route scan uses all features.
    normal = ~np.isin(
        points[:, 5], [i for i, k in enumerate(names) if k in ("Prime tower", "Skirt", "Brim")]
    )
    result = []
    for k in (1, 2):
        mask = normal & np.isclose(points[:, 7], k * 0.2)
        selected = points[mask]
        pads_order = sorted(pads.decompose(), key=lambda s: s.bounding_box())
        assert len(pads_order) == 4
        rows = []
        for part in [body, *pads_order]:
            region = part.slice((k - 0.5) * 0.2)
            filled = local_print(region, selected)
            rows.append(
                dict(
                    cad_area_mm2=round(region.area(), 3),
                    deposited_mm2=round(filled.area(), 3),
                    fraction=round(filled.area() / region.area(), 4),
                    bounds_xy_mm=list(region.bounds()),
                )
            )
        assert rows[0]["fraction"] > 0.97 and min(r["fraction"] for r in rows[1:]) > 0.98
        assert np.allclose(acc[mask, :2], 1000) and np.max(fans[mask]) == 0
        features = {}
        for i, feat in enumerate(names):
            take = mask & (points[:, 5] == i)
            if take.any():
                features[feat] = [round(float(v), 3) for v in [speeds[take].min(), speeds[take].max()]]
        result.append(
            dict(
                layer=k,
                permanent=rows[0],
                individual_feet=rows[1:],
                feed_ranges_mm_s=features,
                axis_acceleration_cap_mm_s2=1000,
                fan_percent=0,
                requested_acceleration_range_mm_s2=[int(acc[mask, 2].min()), int(acc[mask, 2].max())],
            )
        )
    return result


def publish(primary, reopened):
    PRODUCTS.mkdir(exist_ok=True)
    old = read(OUT / "review.json")
    assert old["print_trial_qualified"] and old["physical_fit_verified"] is False
    frame = read(primary / "layout.frame.json")
    original_frame = read(OUT / "layout.frame.json")
    assert frame["parts"] == original_frame["parts"]
    assert frame["donor_sha256"] == digest(OUT / "layout.3mf")
    assert frame["layout_sha256"] == digest(primary / "layout.3mf") == digest(reopened / "layout.3mf")
    assert digest(primary / "layout.frame.json") == digest(reopened / "layout.frame.json")
    record = frame["parts"][HOLDER]
    assert record["source_sha256"] == old["source_sha256"] == digest(OUT / record["source"])
    nominal = frame["conditional_wider_feet"]
    assert nominal["feet"] == 4 and nominal["height_mm"] == 0.4
    assert all(len(row) == 6 for row in nominal["common_tie_areas_mm2"])
    checked = {}
    files = []
    for key, folder, prefix in [("primary", primary, ""), ("reopened", reopened, "reopened-")]:
        archive = folder / v.ARCHIVE
        sha = digest(archive)
        receipt = read(folder / REPORTS[0])
        assert receipt["return_code"] == 0 and receipt["archive_sha256"] == sha
        assert receipt["reopened_sliced_archive"] == (key == "reopened")
        assert receipt["slice_input_sha256"] == (
            frame["layout_sha256"] if key == "primary" else checked["primary"]["archive_sha256"]
        )
        assert not receipt["plates"][0]["warning_message"]
        process = process_check(archive, OUT / v.ARCHIVE)
        feet = scan_feet(folder)
        write(
            folder / "feet-and-process.json",
            dict(
                archive_sha256=sha,
                original_project_settings_sha256=process,
                only_changed_layer_option="Concentric top surface on layer four",
                layers=feet,
            ),
        )
        for filename in (*REPORTS, "feet-and-process.json"):
            data = read(folder / filename)
            assert data["archive_sha256"] == sha
            if filename == "structural-sections.json":
                verify(data)
                for side in ("left", "right"):
                    assert all(
                        s["both_ends"] and s["length_mm"] < 1.5
                        for s in data["stop_roads"][side]["first_face_spans"]
                    )
            if filename == "working-routes.json":
                rows = data["parts"][HOLDER]
                assert len(rows) == 51 and all(not row["obstructed_poses"] for row in rows.values())
                assert all(
                    rows[k]["checked_in_combined_route"] > 100
                    for k in (
                        "intact_10_by_3_jacket",
                        "USB_source_shell_guided_entry",
                        "carbon_rod_8mm",
                        "keeper_slide_and_release",
                        "USB_source_shell_all_play",
                    )
                )
            if filename == "layers.json":
                assert (
                    not data["parts"][HOLDER]["completely_unsupported_starts"]
                    and not data["native_support_moves"]
                )
            if filename == "bases.json":
                assert (
                    data["parts"][HOLDER]["connected_base_mm2"] > 1470 and data["minimum_base_gap_mm"] > 35
                )
            if filename == "bed-and-ties.json":
                assert min(data["inset_from_all_bed_edges_mm"]) > 2.4
                assert len(data["ties"]["layers"][0]["crossings"]) == 6
                assert 1.9 < data["ties"]["section_mm2"] < 2.4
            dest = PRODUCTS / (prefix + filename)
            copyfile(folder / filename, dest)
            files.append(dest)
        with ZipFile(archive) as z:
            gcode = z.read("Metadata/plate_1.gcode")
            grams = float(re.search(rb"; total filament weight \[g\] : ([\d.]+)", gcode).group(1))
            checked[key] = dict(
                archive_sha256=sha,
                gcode_sha256=sha256(gcode).hexdigest(),
                grams=grams,
                seconds=receipt["plates"][0]["total_predication"],
            )
    assert digest(OUT / "assembly-guide.json") == old["assembly_guide_sha256"]
    for name in (v.ARCHIVE, "layout.3mf", "layout.frame.json"):
        copyfile(primary / name, PRODUCTS / name)
    preview = primary / "preview"
    receipt = read(preview / "print-only.json")
    assert (
        receipt["sha256"] == digest(preview / PRINT)
        and receipt["source_sha256"] == checked["primary"]["archive_sha256"]
    )
    assert receipt["gcode_sha256"] == checked["primary"]["gcode_sha256"] and receipt["parts"] == [HOLDER]
    with ZipFile(preview / PRINT) as wrapper, ZipFile(primary / v.ARCHIVE) as native:
        assert wrapper.testzip() is None and wrapper.read("Metadata/plate_1.gcode") == native.read(
            "Metadata/plate_1.gcode"
        )
        (PRODUCTS / "tray.png").write_bytes(native.read("Metadata/top_1.png"))
    copyfile(preview / PRINT, PRODUCTS / PRINT)
    output = PRODUCTS / "review.json"
    write(
        output,
        dict(
            variant="R84 wide-base trial",
            physical_fit_verified=False,
            print_trial_qualified=True,
            inventory=[HOLDER],
            slices=checked,
            original_review_sha256=digest(OUT / "review.json"),
            original_fit_reports_sha256={
                n: digest(OUT / n) for n in ("service.json", "usb.json", "yaw-legal.json")
            },
            original_assembly_sha256=old["assembly_guide_sha256"],
            permanent_source_sha256=old["source_sha256"],
            editable_layout_sha256=frame["layout_sha256"],
            package_sources_sha256={n: digest(HERE / n) for n in ("retry84.py", "qualify84.py")},
        ),
    )
    receipt["reviewed_reports_sha256"] = {p.name: digest(p) for p in (*files, output)}
    write(PRODUCTS / "print-only.json", receipt)


if __name__ == "__main__":
    publish(Path(sys.argv[1]), Path(sys.argv[2]))
