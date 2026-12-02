"""Audit and package both native slices of the settings-only R91 adhesion trial."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
from shutil import copyfile
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from plate_retry import (
    BASES,
    FIRST_SETTINGS,
    FOUNDATION_FEEDS,
    HERE,
    MODEL,
    OBJECTS,
    OUT,
    PROFILE,
    RANGES,
    RELEASE,
    TITLE,
)

sys.path.insert(0, str(HERE.parent))
from checkplate91 import ARCHIVE, NAMES, PADDLE, digest, extract, inspect, read, release, write
from depositkit import deposited, native

PRINT = "R91-Adhesion-Retry-Complete-Key-Holder-and-OP1-Fit-Tests-A1-mini-PETG-print-only.3mf"
HEATERS = {"M104", "M109", "M140", "M190", "M141", "M191"}
PADDLE_ENVELOPE_LIMITS_MM = {"1": 0.065, "2": 0.008, "24": 0.008}


def early_program(archive):
    """Read modal print feed and waits from the executable machine program."""
    with ZipFile(archive) as z:
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        owners = {
            int(row.get("identify_id")): row.get("name") for row in plate.findall("object")
        }
        lines = z.read("Metadata/plate_1.gcode").decode().splitlines()
    assert set(owners.values()) == NAMES
    layer, owner, feed, feature = 0, -1, 0.0, ""
    relative_extrusion = True
    heaters, feeds, first = [], defaultdict(lambda: defaultdict(dict)), []
    remaining = None
    for line in lines:
        if line in ("; CHANGE_LAYER", ";LAYER_CHANGE"):
            layer += 1
            if layer <= 4:
                first.append(remaining)
        elif line.startswith("; start printing object, unique label id:"):
            owner = int(line.rsplit(":", 1)[1])
        elif line.startswith("; stop printing object"):
            owner = -1
        elif line.startswith("; FEATURE:"):
            feature = line.split(":", 1)[1].strip()
        words = line.partition(";")[0].split()
        if not words:
            continue
        g = words[0]
        if g in HEATERS:
            heaters.append(words)
        if g == "M73":
            remaining = next(
                (int(word[1:]) for word in words[1:] if word.startswith("R")), remaining
            )
        if layer > 4:
            continue
        if g == "M82":
            relative_extrusion = False
        elif g == "M83":
            relative_extrusion = True
        if g == "M220":
            assert words[1:] == ["S100"], words
        if g not in ("G0", "G1", "G2", "G3"):
            continue
        args = {w[0]: float(w[1:]) for w in words[1:] if w[0] in "FEIXYJ"}
        feed = args.get("F", feed)
        if layer and args.get("E", 0) > 0 and set(args) & set("XYIJ"):
            assert relative_extrusion, (layer, words)
            if owner == -1 and feature != "Prime tower":
                continue
            row = feeds[owners.get(owner, "wipe_tower")][layer]
            row[feature] = max(row.get(feature, 0.0), round(feed / 60, 3))
    return dict(
        heat_commands=heaters,
        max_commanded_mm_s=feeds,
        remaining_minutes_at_layer_start=first,
        layer_count=layer,
        filament_grams=float(plate.find("filament").get("used_g")),
    )


def verify_feeds(archive):
    baseline = early_program(RELEASE / ARCHIVE)
    result = early_program(archive)
    assert result["heat_commands"] == baseline["heat_commands"]
    assert result["layer_count"] == baseline["layer_count"] == 276
    assert result["filament_grams"] == baseline["filament_grams"]
    feeds, old = (row["max_commanded_mm_s"] for row in (result, baseline))
    assert set(feeds) == set(old) == NAMES | {"wipe_tower"}
    for name in NAMES:
        first = feeds[name][1]
        walls = {
            feature: speed for feature, speed in first.items() if "wall" in feature.lower()
        }
        fills = set(first) - set(walls)
        assert walls and fills and max(walls.values()) <= 15.01, (name, first)
        assert max(first[feature] for feature in fills) <= 20.01, (name, first)
        assert max(first.values()) < max(old[name][1].values()), (name, first, old[name][1])
        for layer in (2, 3):
            actual = feeds[name][layer]
            if name in BASES:
                assert actual and max(actual.values()) <= 25.01, (name, layer, actual)
            else:
                assert actual == old[name][layer], (name, layer, actual, old[name][layer])
        assert feeds[name][4] == old[name][4], (name, feeds[name][4], old[name][4])
    assert feeds["wipe_tower"][1]["Prime tower"] <= old["wipe_tower"][1]["Prime tower"]
    assert all(feeds["wipe_tower"][layer] == old["wipe_tower"][layer] for layer in (2, 3, 4))
    return dict(
        archive_sha256=digest(archive),
        exact_heater_command_sequence_matches=True,
        released_first_four=baseline,
        retry_first_four=result,
    )


def range_at(bands, height):
    matches = [options for lo, hi, options in bands if float(lo) <= height < float(hi)]
    assert len(matches) <= 1, (height, bands)
    return matches[0] if matches else {}


def retry_process(process):
    baseline = extract(RELEASE / ARCHIVE)
    assert process["global_options"] == baseline["global_options"]
    for part, item in process["objects"].items():
        old = baseline["objects"][part]
        expected = {**old["effective_options"], "initial_layer_speed": ["15"]}
        assert item["effective_options"] == expected, (
            part,
            item["effective_options"],
            expected,
        )
        for layer in range(1, 277):
            height = layer * 0.2 - 0.1
            old_options = range_at(old["layer_ranges"], height)
            actual = range_at(item["layer_ranges"], height)
            if part not in BASES or layer not in (2, 3):
                assert actual == old_options, (part, layer, actual, old_options)
                continue
            changed = {
                key
                for key in set(actual) | set(old_options)
                if actual.get(key) != old_options.get(key)
            }
            assert changed <= set(FOUNDATION_FEEDS) | {"layer_height"}, (part, changed)
            assert actual["layer_height"] == "0.2"
            assert all(float(actual[key]) <= 25 for key in FOUNDATION_FEEDS), (part, actual)


def verify_layout(folder):
    source = RELEASE / "layout.3mf"
    target = folder / "layout.3mf"
    verified = read(OUT / "retry-settings.json")
    assert digest(source) == verified["original_layout_sha256"]
    assert digest(target) == verified["retry_layout_sha256"] == digest(OUT / target.name)
    frame = read(folder / "layout.frame.json")["parts"]
    original = read(RELEASE / "layout.frame.json")["parts"]
    assert frame.keys() == original.keys() == NAMES
    for name, before in original.items():
        after = frame[name]
        assert (OUT / after["source"]).resolve() == (RELEASE / before["source"]).resolve()
        assert {**after, "source": before["source"]} == before
    with ZipFile(source) as old, ZipFile(target) as new:
        assert old.namelist() == new.namelist()
        assert {name for name in old.namelist() if old.read(name) != new.read(name)} == {
            OBJECTS,
            PROFILE,
            RANGES,
        }
        assert sha256(new.read(MODEL)).hexdigest() == verified["geometry_member_sha256"]
        objects = ET.fromstring(old.read(OBJECTS))
        objects.find("plate/metadata[@key='plater_name']").set("value", TITLE)
        assert ET.tostring(objects) == ET.tostring(ET.fromstring(new.read(OBJECTS)))
        assert {**json.loads(old.read(PROFILE)), **FIRST_SETTINGS} == json.loads(
            new.read(PROFILE)
        )
    return verified


def compare_retry_deposition(folder):
    unchanged = {name: (0.0, 0.0) for name in NAMES}
    original = native(RELEASE, NAMES, unchanged)
    current = native(folder, NAMES, unchanged)
    deposition = {name: deposited(original[name], current[name]) for name in sorted(NAMES)}
    for name, comparison in deposition.items():
        flagged = [str(layer) for layer, delta in comparison["differences"] if delta > 0.065]
        if flagged:
            # The slower program resegments some paddle fill and arcs. The
            # sampled centreline delta needs a separate occupied-bead check.
            assert name == PADDLE and set(flagged) <= PADDLE_ENVELOPE_LIMITS_MM.keys()
            comparison["layers_needing_occupied_envelope_comparison"] = flagged
    return deposition


def check(folder):
    geometry = verify_layout(folder)
    feed = verify_feeds(folder / ARCHIVE)
    write(folder / "early-feeds.json", feed)
    print(
        "Actual shaped first layer, 25 mm/s foundations and original heater program verified",
        flush=True,
    )
    inspect(folder, source_root=OUT, check_process=retry_process,
            check_deposition=compare_retry_deposition)
    audit = read(folder / "plate-audit.json")
    routes = sum(len(group) for group in audit["stock_routes"].values()) + len(
        audit["op1_routes"]
    )
    assert routes == 71
    write(
        folder / "compatibility.json",
        dict(
            archive_sha256=audit["archive_sha256"],
            unchanged_layout=geometry,
            routes_verified=routes,
            sampled_deposition_vs_released_r91=audit["retained_part_deposition"],
            original_wand_plate_sha256=digest(RELEASE / ARCHIVE),
            physical_adhesion_verified=False,
        ),
    )


def finish(primary, reopened):
    from paddle_coverage import bead_shapes, compare, functional_stock

    original_beads = bead_shapes(RELEASE / ARCHIVE)
    stock = functional_stock()
    reports = {}
    for label, folder in (("primary", primary), ("reopened", reopened)):
        archive_hash = digest(folder / ARCHIVE)
        write(folder / "paddle-occupied.json", compare(folder / ARCHIVE, original_beads, stock))
        for name in ("early-feeds.json", "compatibility.json", "paddle-occupied.json"):
            path = folder / name
            assert read(path)["archive_sha256"] == archive_hash
            reports[f"{label}-{name}"] = path
        occupied = read(folder / "paddle-occupied.json")
        compatibility = read(folder / "compatibility.json")
        paddle = compatibility["sampled_deposition_vs_released_r91"][PADDLE]
        assert occupied["passed"] and occupied["original_archive_sha256"] == digest(RELEASE / ARCHIVE)
        assert set(paddle.get("layers_needing_occupied_envelope_comparison", [])) <= occupied["layers"].keys()
        for layer, tolerance in PADDLE_ENVELOPE_LIMITS_MM.items():
            result = occupied["layers"][layer]
            assert result["passed"] and result["tolerance_mm"] == tolerance, result
    release(primary, reopened, output_dir=OUT, print_name=PRINT)
    for name, path in reports.items():
        copyfile(path, OUT / name)
    plate_review = OUT / "plate-review.json"
    record = read(plate_review)
    record.update(
        trial="R91 adhesion-only retry",
        physical_adhesion_verified=False,
        retry_reports_sha256={name: digest(OUT / name) for name in reports},
    )
    write(plate_review, record)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("check", "finish"))
    parser.add_argument("folders", type=Path, nargs="+")
    args = parser.parse_args()
    {"check": check, "finish": finish}[args.operation](*args.folders)
