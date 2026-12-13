"""Verify the saved source chain, viewer and actual printer archive offline."""
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from seams105 import lower_seam

HERE = Path(__file__).resolve().parent
HARDWARE = HERE.parent
PRIOR = HARDWARE / "carbon-rod-holders-r104-clean-carrier"
OUT = HERE / "exports"
PLATE = OUT / "print"


def read(path):
    return json.loads(path.read_text())


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


def check_guide(release):
    catalog = HARDWARE / "carbon-rod-holders/assembly/catalog.json"
    choices = [row for row in read(catalog)["versions"] if row["id"] == "r105"]
    assert len(choices) == 1
    path = OUT / "assembly-guide.json"
    assert (catalog.parent / choices[0]["guide"]).resolve() == path
    assert sha(path) == release["guide"]
    guide = read(path)
    assert guide["revision"] == "R105" and not guide["physical_fit_verified"]
    assert guide["sources"]["r104_guide_sha256"] == sha(PRIOR / "exports/assembly-guide.json")
    for name, code in guide["sources"]["meshes_sha256"].items():
        assert sha(OUT / name) == code, name
    for module in ("key", "pin_hinge", "dfr", "op1_clips", "battery", "finger_rest"):
        view = guide["modules"][module]
        carrier = view["actors"]["carrier"]
        assert carrier["file"] == "key-carrier.stl" and "morphFile" not in carrier
        if module in ("dfr", "pin_hinge"):
            assert view["actors"]["cap"]["file"] == "models/Touch_Paddle-assembly.stl"
            assert view["actors"]["paddle_stop"]["file"] == "models/Lift_Stop_Bar-assembly.stl"
            press = view["steps"][17]["samples"]
            assert all(s["paddle_stop"] == press[0]["paddle_stop"] for s in press)
            assert abs(press[0]["plunger"][11] - press[len(press) // 2]["plunger"][11] - 0.809) < 0.001
    return guide["print_components"]["keys"] + guide["print_components"]["xiao"]


def check_fit(release):
    source = read(OUT / "design105.json")
    for name, code in source["source_sha256"].items():
        assert sha((HERE if name == "design105.py" else PRIOR) / name) == code
    for name, record in source["written"].items():
        assert sha(OUT / name) == record["sha256"] == release["meshes"][name]
    assert sha(OUT / "motion.json") == release["travel"]
    motion = read(OUT / "motion.json")["R105"]
    assert max(x[1] for x in motion["new_contacts"].values()) < 0.001
    assert min(x[0] for x in motion["new_contacts"].values()) > 0
    assert motion["board_intersection_mm3"] < 0.001
    assert motion["stiff_core_intersection_mm3"] < 0.001
    assert motion["swing_open_overlap_mm3"] < 0.001
    assert max(motion["paddle_overlap_added_mm3"].values()) < 0.001
    assert min(motion["bar_envelope_mm"].values()) > 0.1
    assert 1 < min(motion["pad_free_lift_mm"]) <= max(motion["pad_free_lift_mm"]) < 2
    button = motion["button_alignment"]
    assert button["poses"] == 153 and button["min_case_clearance_mm"] > 0.1
    angles = button["angles_to_reach_full_stroke"]
    assert {tuple(p["offset_mm"]) for p in angles} == {
        (x, y) for x in (-0.2, 0, 0.2) for y in (-0.15, 0, 0.15)
    }
    assert max(p["angle_deg"] for p in angles) < 1.011
    assert min(p["case_gap_mm"] for p in angles) > 0.1 and button["1.011"]["worst_shift_mm"] > 0.1
    weights = read(OUT / "material.json")
    assert weights["previous"] == read(PRIOR / "exports/material.json")["release"]
    assert (
        abs(weights["previous"]["estimated_g"] - weights["release"]["estimated_g"] - weights["saved_g"])
        < 0.0001
    )


def verify():
    receipt = read(PLATE / "print-only.json")
    report = PLATE / "qualification.json"
    assert sha(report) == receipt["reviewed_reports_sha256"][report.name]
    release = read(report)
    assert release["revision"] == "R105" and not release["physical_fit_verified"]
    names = check_guide(release)
    assert len(names) == len(set(names)) == 13
    assert set(names) == set(receipt["parts"]) == set(release["parts"])
    check_fit(release)
    assert sha(PLATE / "layout.3mf") == release["layout"]
    archive = PLATE / receipt["file"]
    assert sha(archive) == receipt["sha256"] and receipt["gcode_bytes_unchanged"]
    edges = read(OUT / "edge-result.json")
    assert edges["R104"]["archive"] == read(PRIOR / "exports/print-keys/print-only.json")["sha256"]
    assert edges["R105"]["archive"] == receipt["sha256"]
    assert edges["R104"]["edge_clearance_at_seat_plus_0p2_mm"][0] < 0
    low, high = edges["R105"]["edge_clearance_at_seat_plus_0p2_mm"]
    assert .20 < low <= high < .40
    original = release["slices"]["primary"]
    assert receipt["source_sha256"] == original["paths"]["archive"]
    with ZipFile(archive) as z:
        assert z.testzip() is None
        code = z.read("Metadata/plate_1.gcode")
        assert sha256(code).hexdigest() == receipt["gcode_sha256"] == original["paths"]["gcode_sha256"]
        assert lower_seam(code.decode()) == original["lower_neck_seam"]
        assert not ET.fromstring(z.read("3D/3dmodel.model")).findall("{*}build/{*}item")
        items = ET.fromstring(z.read("Metadata/slice_info.config")).findall("plate/object")
        assert sorted(o.get("name") for o in items if o.get("skipped") == "false") == sorted(names)
    windows = read(OUT / "windows.json")
    assert set(release["slices"]) == set(windows) == {"primary", "reopened"}
    for key, trial in release["slices"].items():
        mechanism = trial["mechanism"]
        paths = trial["paths"]
        assert (
            windows[key]["source"]
            == mechanism["sha256"]
            == paths["archive"]
            == trial["machine"]["project_sha256"]
        )
        assert not trial["warnings"] and trial["machine"]["passed"]
        assert trial["machine"]["ending_heater_targets_c"] == [0, 0]
        assert min(paths["full_width_gaps"].values()) > 1
        assert all(not p["floating"] for p in paths["parts"].values())
        assert (
            len(windows[key]["holes"]) == 3
            and min(r["min_sampled_mm"] for r in windows[key]["links"]) >= 0.8
        )
        assert (
            len(mechanism["bridge"]) == 4
            and min(b["continuous_deck_mm"] for b in mechanism["bridge"]) > 0.8
        )
        for side in ("left", "right"):
            loop = mechanism["section"][side]
            assert loop["floor_gap_pressed"] > 1 and loop["moving_roof_gap_pressed"] > 0.6
            assert loop["white_plug_gap_pressed"] > 0.6 and loop["side_gap"] > 0.5
            assert len(loop["sill_layers"]) >= 5
        assert mechanism["switch"]["worst_shifted_clearance_mm"] > 0.1
    print("R105 verified. 13 printable pieces, two native slices, guide, fit and material comparison.")


if __name__ == "__main__":
    verify()
