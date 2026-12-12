"""Offline cross-check of the published R102 assembly, CAD and print-only archives."""
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
CATALOG = HERE.parent / "carbon-rod-holders/assembly/catalog.json"


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def assembly():
    entries = {v["id"]: v for v in read(CATALOG)["versions"]}
    guide = OUT / "assembly-guide.json"
    assert (CATALOG.parent / entries["r102"]["guide"]).resolve() == guide
    previous = CATALOG.parent / entries["r101"]["guide"]
    current, prior = read(guide), read(previous)
    assert current["revision"] == "R102"
    assert current["sources"]["r101_guide_sha256"] == digest(previous)
    files = current["sources"]["meshes_sha256"]
    for ref, expected in files.items():
        assert digest(OUT / ref) == expected, ref

    # Changing the grip must leave the keeper, paddle stop and click animation intact.
    changed = set()
    for key, original in prior["modules"].items():
        module = current["modules"][key]
        assert original["steps"] == module["steps"], key
        assert original["actors"].keys() == module["actors"].keys()
        for name, actor in original["actors"].items():
            for field in ("file", "morphFile"):
                if field not in actor:
                    continue
                ref = module["actors"][name][field]
                assert ref in files
                if files[ref] != prior["sources"]["meshes_sha256"][actor[field]]:
                    changed.add(ref)
    assert changed == {"key-carrier.stl", "key-carrier-release.stl", "XIAO_Rod_Holder-assembly.stl"}
    assert "paddle_stop" in current["modules"]["dfr"]["actors"]
    assert "keeper" in current["modules"]["xiao"]["actors"]
    return current


def plate(guide, key, part, expected):
    folder = OUT / ("print-" + key)
    receipt = read(folder / "print-only.json")
    report = read(folder / "qualification.json")
    assert report["inventory"] == receipt["parts"] == guide["print_components"][key] == [part]
    assert report["geometry_report_sha256"] == digest(OUT / "check102.json")
    assert report["part"]["source_sha256"] == digest(OUT / report["part"]["source"])
    assert receipt["reviewed_reports_sha256"]["qualification.json"] == digest(folder / "qualification.json")
    assert report["layout_sha256"] == digest(folder / "layout.3mf")
    assert report["max_registration_error_mm"] < 0.000012
    archive = folder / receipt["file"]
    assert receipt["sha256"] == digest(archive)
    attempts = report["slices"]
    with ZipFile(archive) as z:
        assert z.testzip() is None
        plate_info = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        assert [item.get("name") for item in plate_info.findall("object")] == [part]
        gcode = z.read("Metadata/plate_1.gcode")
        assert sha256(gcode).hexdigest() == attempts["primary"]["gcode_sha256"]
    for run in ("primary", "reopened"):
        paths = attempts[run]
        assert paths["warnings"] == [] and paths["interfaces"]["unsupported_starts"] == 0
        assert paths["brim_inside_rod_layers"] == ([1] if key == "keys" else [])
        assert paths["at_end_c"] == [0, 0]
        for band, step in zip(paths["bands"], expected, strict=True):
            assert abs(band["radial_step_in_mm"] - step) < 0.005, band
    print(part, "verified against both slices")


def main():
    design = read(OUT / "grip102.json")
    check = read(OUT / "check102.json")
    assert check["passes"] and not check["failed"]
    assert design["source_sha256"]["design102.py"] == digest(HERE / "design102.py")
    for name, item in design["written"].items():
        assert digest(HERE.parent / item["source"]) == item["source_sha256"]
        assert item["sha256"] == digest(OUT / name) == check["parts"][name]["sha256"]
        assert item["corners_moved"] > 0
    guide = assembly()
    plate(guide, "xiao", "XIAO_Rod_Holder", [0.04, 0.04])
    plate(guide, "keys", "Key_Carrier", [0.02, 0.0, 0.0])


if __name__ == "__main__":
    main()
