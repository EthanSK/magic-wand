"""Build the R102 guide from the last checked assembly and the three revised STLs."""
import hashlib
import json
from os.path import relpath
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    previous = HERE.parent / "carbon-rod-holders-r101-flex-keeper/exports"
    source = previous / "assembly-guide.json"
    guide = json.loads(source.read_text())
    assert guide["revision"] == "R101"
    # Both the resting and the moving catch use the new grip. The old hood,
    # removable stop and hinge stay together as a matched set through the click.
    replacements = {"key-carrier.stl", "key-carrier-release.stl", "XIAO_Rod_Holder-assembly.stl"}
    hashes = {}
    changed = set()
    for name, module in guide["modules"].items():
        for actor in module["actors"].values():
            for key in ("file", "morphFile"):
                if key not in actor:
                    continue
                ref = actor[key]
                old = (previous / ref).resolve(strict=True)
                assert digest(old) == guide["sources"]["meshes_sha256"][ref]
                if old.name in replacements:
                    changed.add(old.name)
                    target = OUT / old.name
                else:
                    target = old
                actor[key] = relpath(target, OUT)
                hashes[actor[key]] = digest(target)
        if module.get("status", "").startswith("R100 ·"):
            module["status"] = "R102 · raised touch paddle"
    assert changed == replacements
    xiao = guide["modules"]["xiao"]
    xiao["note"] = (
        "Both rings are slightly narrower to help keep the XIAO holder from turning on the rod. "
        "Keep the wires clear of the centre tab so the keeper can click into place. "
        "The wire layout is an example."
    )
    guide.update(revision="R102", physical_fit_verified=False)
    guide["sources"] = {"r101_guide_sha256": digest(source), "meshes_sha256": dict(sorted(hashes.items()))}
    guide["print_components"].update(keys=["Key_Carrier"], xiao=["XIAO_Rod_Holder"])
    (OUT / "assembly-guide.json").write_text(
        json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    main()
