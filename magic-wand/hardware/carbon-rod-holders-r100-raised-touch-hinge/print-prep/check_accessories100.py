"""Compare every accessory bead with the checked R100 retry and measure the shorter tower."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
from shutil import copyfile
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from accessories100 import ACCESSORIES
from inventory100 import native_plate


def sha(data):
    return hashlib.sha256(data).hexdigest()


def program(archive):
    with ZipFile(archive) as z:
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        code = z.read("Metadata/plate_1.gcode").decode()
    names = {o.get("identify_id"): o.get("name") for o in plate.findall("object")}
    return code, names


def strokes(code, names):
    """Absolute geometry, extrusion amount, width and type per owner and layer, including arcs."""
    result = defaultdict(list)
    active = feature = None
    level = width = height = 0
    x = y = 0
    for line in code.splitlines():
        if line.startswith("; start printing object, unique label id:"):
            active = names[line.rsplit(":", 1)[1].strip()]
        elif line.startswith("; stop printing object"):
            active = None
        elif line.startswith("; Z_HEIGHT:"):
            level = float(line.split(":")[1])
        elif line.startswith("; LINE_WIDTH:"):
            width = float(line.split(":")[1])
        elif line.startswith("; LAYER_HEIGHT:"):
            height = float(line.split(":")[1])
        elif line.startswith("; FEATURE:"):
            feature = line.split(":")[1].strip()
        elif line.startswith(("G0 ", "G1 ", "G2 ", "G3 ", "G92 ")):
            op, *fields = line.split(";")[0].split()
            d = {v[0]: float(v[1:]) for v in fields if v[0] in "XYEIJR"}
            end = d.get("X", x), d.get("Y", y)
            if (
                active in ACCESSORIES
                and feature not in ("Custom", "Prime tower", "Skirt")
                and d.get("E", 0) > 0
                and end != (x, y)
            ):
                result[active, level].append(
                    (
                        op,
                        x,
                        y,
                        *end,
                        d.get("I"),
                        d.get("J"),
                        d.get("R"),
                        height,
                        width,
                        feature,
                        d["E"],
                    )
                )
            x, y = end
    if set(owner for owner, _ in result) != set(ACCESSORIES):
        raise ValueError("An accessory lacks identified deposited paths")
    return result


def topology(path):
    with ZipFile(path) as z:
        model = ET.fromstring(z.read("3D/3dmodel.model"))
        cfg = ET.fromstring(z.read("Metadata/model_settings.config"))
        ranges = ET.fromstring(z.read("Metadata/layer_config_ranges.xml"))
        profile = json.loads(z.read("Metadata/project_settings.config"))
    ns = model.tag.partition("}")[0] + "}"
    owners = {o.get("id"): o for o in cfg.findall("object")}
    resources = {r.get("id"): r for r in model.find(ns + "resources")}
    found = {}
    for ordinal, item in enumerate(model.find(ns + "build"), 1):
        oid = item.get("objectid")
        obj = owners[oid]
        name = obj.find("metadata[@key='name']").get("value")
        if name not in ACCESSORIES:
            continue
        bodies = [resources[p.get("id")] for p in obj.findall("part")]
        band = ranges.find(f"object[@id='{ordinal}']")
        if band is not None:
            band.attrib.pop("id")
        found[name] = dict(
            mesh_sha256=[sha(ET.tostring(b)) for b in bodies],
            build_sha256=sha(ET.tostring(item)),
            components_sha256=sha(ET.tostring(resources[oid])),
            object_settings_sha256=sha(ET.tostring(obj)),
            layer_settings_sha256=sha(ET.tostring(band)) if band is not None else None,
        )
    return found, profile


def compare_strokes(reference, current):
    """Recheck remapped seams without equating a moved seam to a changed component."""
    from shapely.geometry import LineString
    from shapely.ops import unary_union

    shifts = {}
    for key in reference:
        old, new = Counter(reference[key]), Counter(current[key])
        missing, extra = list((old - new).elements()), list((new - old).elements())
        if not missing and not extra:
            continue
        name, height = key
        assert name == "Touch_Paddle" and height >= 8 and missing and extra, key

        def lines(rows):
            assert all(
                r[0] == "G1" and r[10] in ("Inner wall", "Outer wall") for r in rows
            )
            return unary_union(
                [
                    LineString([r[1:3], r[3:5]]).buffer(r[9] / 2, quad_segs=12)
                    for r in rows
                ]
            )

        before, after = lines(missing), lines(extra)
        distance = before.hausdorff_distance(after)
        # A shifted seam may move the endpoint along a wall. Its change must stay
        # within half of a laid road, with no unsupported starts in the full-layer check.
        assert distance < min(r[9] for r in missing + extra) / 2, (key, distance)
        shifts[str(height)] = dict(
            changed_strokes=len(extra), bead_boundary_shift_mm=round(distance, 4)
        )
    return shifts


def deposition(code, points, names, ids):
    from support51 import GRID, footprint, dilation, lost_islands, roofs51, q
    import numpy as np

    lines, sequences, *_ = roofs51.map_moves(q, code, len(points), step=0.12)
    levels = np.rint(points[:, 7] * 5).astype(int)
    unwanted = [i for i, n in enumerate(names) if n in ("Prime tower", "Brim", "Skirt")]
    result = {}
    for name, oid in ids.items():
        own = np.flatnonzero((points[:, 6] == oid) & ~np.isin(points[:, 5], unwanted))
        xy = points[own, :2]
        origin = np.floor(xy.min(0)) - 2
        shape = tuple(np.ceil((xy.max(0) - origin + 2) / GRID).astype(int)[::-1])
        empty = np.zeros(shape, bool)
        previous = empty
        spans = []
        for tick in sorted(set(levels[own])):
            rows = own[levels[own] == tick]
            layer = footprint(points[rows], origin, shape)
            if tick > 1:
                backing = dilation(previous, 2)
                assert not lost_islands(layer, backing, origin), (name, tick)
                spans.extend(
                    roofs51.inspect(
                        int(tick),
                        points[rows],
                        origin,
                        GRID,
                        backing,
                        empty,
                        empty,
                        lines[rows],
                        sequences[rows],
                    )
                )
            previous = layer
        assert all(
            name == "Touch_Paddle" and s["two_anchors"] and s["mm"] < 3.60
            for s in spans
        ), (name, spans)
        result[name] = dict(
            layers=int(max(levels[own])),
            unsupported_starts=0,
            anchored_spans=[dict(layer=s["layer"], length_mm=s["mm"]) for s in spans],
        )
    return result


EDITABLE_NAME = "R100-Eight-Hinge-and-Slide-Accessories-editable.3mf"
PRINT_NAME = "R100-Eight-Hinge-and-Slide-Accessories-A1-mini-PETG-print-only.3mf"


def bind_editable(source, output):
    """Keep the editable instructions alongside the immutable printer file."""
    destination = output / EDITABLE_NAME
    copyfile(source, destination)
    editable_hash = sha(destination.read_bytes())
    assert editable_hash == sha(source.read_bytes())
    manifest = output / "print-only.json"
    receipt = json.loads(manifest.read_text())
    receipt.update(editable_file=EDITABLE_NAME, editable_sha256=editable_hash)
    manifest.write_text(json.dumps(receipt, indent=2) + "\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--build",
        type=Path,
        required=True,
        help="Directory with primary and reopened slices",
    )
    ap.add_argument(
        "--original-layout",
        type=Path,
        required=True,
        help="Rebuilt editable two-tab kit",
    )
    ap.add_argument(
        "--out",
        type=Path,
        required=True,
        help="Directory for audit and first-layer image",
    )
    ap.add_argument(
        "--package",
        action="store_true",
        help="Package the checked primary G-code beside the report",
    )
    args = ap.parse_args()
    revision = Path(__file__).resolve().parents[1]
    hardware = revision.parent
    sys.path.insert(0, str(next(hardware.glob("*-r91-dual-op1"))))
    sys.path.extend(
        str(d)
        for d in sorted(hardware.glob("carbon-rod-holders-r*"))
        if str(d) not in sys.path
    )
    from checkplate91 import (
        clip_opening,
        deposited_layers,
        inspect_clips,
        read_native,
        render_first_layer,
        route_report,
        dfr_routes,
    )
    from parts52 import audit
    from tower_check52 import measure
    from support51 import GRID, footprint
    import numpy as np

    root = args.build
    args.out.mkdir(parents=True, exist_ok=True)
    prior = next((revision / "exports/print-retry").glob("*.3mf"))
    prior_data = (revision / "exports/print-retry/qualification.json").read_text()
    base_program, base_ids = program(prior)
    assert (
        sha(base_program.encode())
        == json.loads(prior_data)["slices"]["primary"]["gcode_sha256"]
    )
    reference = strokes(base_program, base_ids)
    old, old_profile = topology(args.original_layout)
    current, profile = topology(root / "layout.3mf")
    assert old == current and set(current) == set(ACCESSORIES)
    assert {
        k
        for k in old_profile.keys() | profile.keys()
        if old_profile.get(k) != profile.get(k)
    } == {"prime_tower_brim_width"}
    assert float(profile["prime_tower_brim_width"]) == 6
    expected_profile = {
        "printer_model": "Bambu Lab A1 mini",
        "nozzle_diameter": ["0.4"],
        "curr_bed_type": "Textured PEI Plate",
        "filament_type": ["PETG"],
        "filament_colour": ["#A72D32"],
        "nozzle_temperature_initial_layer": ["245"],
        "nozzle_temperature": ["245"],
        "textured_plate_temp_initial_layer": ["60"],
        "textured_plate_temp": ["60"],
        "enable_prime_tower": "1",
        "timelapse_type": "1",
    }
    assert {k: profile.get(k) for k in expected_profile} == expected_profile

    old_tower = measure(prior)
    frame = json.loads((root / "layout.frame.json").read_text())["parts"]
    poses = {k: np.array(v["assembly_to_machine"]) for k, v in frame.items()}
    for part in frame.values():
        assert sha((root / part["source"]).read_bytes()) == part["source_sha256"]
    report = dict(
        reference_gcode_sha256=sha(base_program.encode()),
        inventory=list(ACCESSORIES),
        source_sha256={k: v["source_sha256"] for k, v in frame.items()},
        unchanged_editable_objects=current,
        previous_tall_tower_connected_bed_mm2=old_tower["connected_bed_area_mm2"],
        native={},
    )
    for stage, folder in [("primary", root), ("reopened", root / "reopened")]:
        archive = folder / "OP1-hinge.gcode.3mf"
        code, names = program(archive)
        with ZipFile(archive) as z:
            info = ET.fromstring(z.read("Metadata/slice_info.config"))
            native_plate(info, ACCESSORIES)
            meta = {
                m.get("key"): m.get("value") for m in info.findall("plate/metadata")
            }
        assert "; FEATURE: Support" not in code
        checked = strokes(code, names)
        assert checked.keys() == reference.keys()
        shifts = compare_strokes(reference, checked)
        # These are the raised fin windows. The model's verified two-ended bridge
        # deposition must keep its order as well as its XY shape and material amounts.
        assert all(
            reference[k] == checked[k]
            for k in checked
            if k[0] == "Touch_Paddle" and str(k[1]) not in shifts
        )
        receipt = json.loads(archive.with_suffix(".native.json").read_text())
        assert receipt["archive_sha256"] == sha(archive.read_bytes())
        assert (
            not receipt["return_code"] and not receipt["plates"][0]["warning_message"]
        )
        assert "got warnings:" not in (folder / "native/slice.log").read_text()
        machine_report = args.out / f"{stage}-machine.json"
        audit(archive, root / "layout.3mf", machine_report, set(ACCESSORIES))
        tower = measure(archive)
        assert (
            tower["minimum_bed_edge_mm"] > 0
            and tower["minimum_other_part_gap_first_two_layers_mm"] > 3
        )
        assert (
            tower["second_layer_overlap_with_connected_base_mm2"]
            > 0.95 * tower["second_layer_area_mm2"]
        )
        assert all(
            not row["unbacked_islands"] and row["continuous_to_bed_mm2"] > 0
            for row in tower["root_joints"]
        )
        points, features = read_native(archive)
        if stage == "primary":
            render_first_layer(points, features, args.out / "first-layer.png")
        owner_ids = {name: int(i) for i, name in names.items()}
        layer_check = deposition(code, points, features, owner_ids)
        first = points[np.isclose(points[:, 7], 0.2)]
        bed_area = {}
        for name, oid in owner_ids.items():
            bead = first[first[:, 6] == oid]
            origin = np.floor(bead[:, :2].min(0)) - 1
            shape = np.ceil((bead[:, :2].max(0) - origin + 1) / GRID).astype(int)[::-1]
            bed_area[name] = round(
                float(footprint(bead, origin, tuple(shape)).sum()) * GRID**2, 2
            )
        levels = deposited_layers(archive, 6)
        clips = ("Pin_Clip", "Pin_Clip_Spare")
        openings = {k: clip_opening(levels[k], poses[k]) for k in clips}
        clip_section = inspect_clips(
            archive, frame, (root / frame[clips[0]]["source"]).resolve()
        )
        for k in clips:
            assert 0.53 <= clip_section[k]["six_layer_cut"]["section_mm2"] <= 0.57
        dfr = dfr_routes()
        free = route_report(
            {k: dfr[k] for k in ("DFR_Clip_Left", "DFR_Clip_Right")},
            poses,
            points,
            features,
        )
        machine = json.loads(machine_report.read_text())
        report["native"][stage] = dict(
            archive_sha256=receipt["archive_sha256"],
            gcode_sha256=sha(code.encode()),
            estimated_seconds=float(receipt["plates"][0]["total_predication"]),
            weight_g=float(meta["weight"]),
            layer_count=code.count("; Z_HEIGHT:"),
            height_mm=max(z for _, z in checked),
            minimum_part_gap_mm=machine["minimum_separation_mm"],
            checked_accessory_strokes={
                k: sum(len(paths) for (n, _), paths in checked.items() if n == k)
                for k in ACCESSORIES
            },
            paddle_seam_differences_by_height_mm=shifts,
            deposited_layers=layer_check,
            support_extrusion_count=0,
            part_first_layer_mm2=bed_area,
            clip_min_throat_mm={
                k: min(min(v) for v in openings[k].values()) for k in clips
            },
            clip_six_layer_section_mm2={
                k: clip_section[k]["six_layer_cut"]["section_mm2"] for k in clips
            },
            touch_clip_clear_routes={k: list(v) for k, v in free.items()},
            tower={
                k: v
                for k, v in tower.items()
                if k not in ("archive_sha256", "root_joints")
            },
            tower_root_joints_checked=len(tower["root_joints"]),
            all_tower_root_joints_backed=True,
        )
    qualification = args.out / "qualification.json"
    qualification.write_text(json.dumps(report, indent=2) + "\n")
    if args.package:
        from release_accessories52 import package

        package(
            root / "OP1-hinge.gcode.3mf",
            args.out / PRINT_NAME,
            ACCESSORIES,
            [qualification],
        )
        bind_editable(root / "layout.3mf", args.out)


if __name__ == "__main__":
    main()
