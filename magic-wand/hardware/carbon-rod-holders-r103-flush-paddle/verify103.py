"""Offline cross-check of the published R103 assembly, CAD and print-only archives."""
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
    assert (CATALOG.parent / entries["r103"]["guide"]).resolve() == guide
    previous = CATALOG.parent / entries["r102"]["guide"]
    current, prior = read(guide), read(previous)
    assert current["revision"] == "R103"
    assert current["sources"]["r102_guide_sha256"] == digest(previous)
    files = current["sources"]["meshes_sha256"]
    for ref, expected in files.items():
        assert digest(OUT / ref) == expected, ref

    # R103 keeps the same placement, pressing arc and exploded paths.
    changed=set()
    for key, original in prior["modules"].items():
        module=current["modules"][key]
        for new, old in zip(module["steps"],original["steps"],strict=True):
            assert new["samples"] == old["samples"]
        assert original["actors"].keys() == module["actors"].keys()
        for name,actor in original["actors"].items():
            for field in ("file","morphFile"):
                if field in actor:
                    ref=module["actors"][name][field]
                    if files[ref] != prior["sources"]["meshes_sha256"][actor[field]]:
                        changed.add(ref)
    assert changed == {"models/Touch_Paddle-assembly.stl", "models/Lift_Stop_Bar-assembly.stl"}
    assert current["print_components"]["keys"] == ["Touch_Paddle","Lift_Stop_Bar"]
    steps = current["modules"]["dfr"]["steps"]
    fit, click = [step["samples"] for step in steps[-2:]]
    assert fit[-1]["paddle_stop"] == click[0]["paddle_stop"]
    assert fit[0]["paddle_stop"][3] == 34 and fit[-1]["paddle_stop"][3] == 0
    assert len({tuple(sample["paddle_stop"]) for sample in click}) == 1
    assert click[0]["cap"] == click[-1]["cap"] != click[len(click)//2]["cap"]
    assert abs(max(sample["plunger"][11] for sample in click)-
               min(sample["plunger"][11] for sample in click)-.809)<.001
    return current


def main():
    guide = assembly()
    folder = OUT / "print"
    receipt = read(folder / "print-only.json")
    report = read(folder / "qualification.json")
    assert receipt["reviewed_reports_sha256"]["qualification.json"] == digest(folder / "qualification.json")
    assert report["editable"] == digest(next(folder.glob("*-editable.3mf")))
    for name, hashed in report["models"].items():
        assert hashed == digest(OUT/"models"/name)
    target=folder/receipt["file"]
    assert receipt["sha256"] == digest(target)
    assert read(folder/"interface-paths.json")["print_sha256"] == digest(target)
    checks=read(OUT/"motion.json")
    assert checks["button_and_wired_board"][-1]["lowest_rider_to_stop_mm"] > .25
    with ZipFile(target) as z:
        assert z.testzip() is None
        info=ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        assert sorted(i.get("name") for i in info.findall("object")) == sorted(guide["print_components"]["keys"])
        assert sha256(z.read("Metadata/plate_1.gcode")).hexdigest() == receipt["gcode_sha256"] == report["slices"]["primary"]["gcode_sha256"]
    for run,metrics in report["slices"].items():
        machine=read(folder/(run+"-machine.json"))
        assert machine["machine"]["passed"] and machine["machine"]["ending_heater_targets_c"]==[0,0]
        for side in ("left","right"):
            bands=metrics[side+"_sill_layers_and_width_mm"]
            assert [b[0] for b in bands] == list(range(52,57)) and min(b[1] for b in bands)>1.8
        for name in receipt["parts"]:
            assert not metrics[name]["floating"]
    print("R103 guide, motion, plate identity, machine settings and both slot bridges verified")


if __name__=="__main__":
    main()
