"""Build the R103 guide from R102, replacing only the moving paddle and its removable stop."""
import hashlib
import json
from os.path import relpath
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    previous = HERE.parent / "carbon-rod-holders-r102-rod-grip/exports"
    source = previous / "assembly-guide.json"
    guide = json.loads(source.read_text())
    assert guide["revision"] == "R102"
    # Keep the stop fixed during the click. The cradle rotates about the pin.
    replacements = {"Touch_Paddle-assembly.stl", "Lift_Stop_Bar-assembly.stl"}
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
                    target = OUT / "models" / old.name
                else:
                    target = old
                actor[key] = relpath(target, OUT)
                hashes[actor[key]] = digest(target)
        if module.get("status", "").startswith("R102 ·"):
            module["status"] = "R103 · Flush touch paddle"
    assert changed == replacements
    for name in ("dfr", "pin_hinge"):
        view = guide["modules"][name]
        view["note"] = ("Keep both OP1 posts in place. Lower the paddle and slide the stop in from the right. "
                        "Remove it to swing the paddle open.")
        for step in view["steps"]:
            if step["title"] == "Press and release the touch pad":
                step["caption"] = ("Press the gold pad or the level lip below it. The paddle pivots to click the OP1 switch. "
                                   "The bar stays in place to stop the paddle lifting with your thumb.")
    guide.update(revision="R103", physical_fit_verified=False)
    guide["sources"] = {"r102_guide_sha256": digest(source), "meshes_sha256": dict(sorted(hashes.items()))}
    guide["print_components"].update(keys=["Touch_Paddle", "Lift_Stop_Bar"], xiao=[])
    (OUT / "assembly-guide.json").write_text(
        json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    main()
