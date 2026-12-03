"""Derive the R93 service guide from the matching R92 assembly and motion."""
import hashlib
import json
from pathlib import Path
import sys

REVISION = Path(__file__).resolve().parent
OUT = REVISION / "exports"
R92 = REVISION.parent / "carbon-rod-holders-r92-tall-op1" / "exports"
ASSEMBLY = REVISION.parent / "carbon-rod-holders" / "assembly"
sys.path.insert(0, str(ASSEMBLY))

from register_assembly import register_assembly

LOCATORS = ("OP1_Rounded_End_Post", "OP1_Connector_End_Post")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_catch_morph():
    # The clean-up leaves the moving catch in the same place. Use its measured
    # R92 displacements and fail if the new mesh has lost a matching vertex.
    import design93
    import guide92

    previous_models = guide92.d.MODELS
    try:
        guide92.d.MODELS = design93.MODELS
        guide92.transfer_catch()
    finally:
        guide92.d.MODELS = previous_models


def main(register=False, rebuild_morph=False):
    if rebuild_morph:
        build_catch_morph()
    original = R92 / "assembly-guide.json"
    guide = json.loads(original.read_text())
    guide["revision"] = "R93"
    guide["physical_fit_verified"] = False
    guide["print_components"]["keys"] = [*LOCATORS, "Key_Carrier", "Touch_Paddle"]
    guide["optional_components"]["note"] = (
        "The first plate prints two matching OP1 posts. A separate plate prints the cleaned carrier "
        "and paddle. Reuse the fitted hinge and touch-board hardware."
    )
    assets = set()
    for module in guide["modules"].values():
        actors = module["actors"]
        if "carrier" in actors:
            module["status"] = "R93 · matching short OP1 posts"
        for actor, record in actors.items():
            if actor == "cap" and "Touch_Paddle-assembly" in record["file"]:
                record["file"] = "models/Touch_Paddle-assembly.stl"
            for field in ("file", "morphFile"):
                if field in record:
                    assets.add(record[field])
        for step in module["steps"]:
            if step["title"] == "Fit the tall rounded-end post":
                step["title"] = "Fit the rounded-end post"
            elif step["title"] == "Fit the short connector-end post":
                step["title"] = "Fit the connector-end post"
            elif step["title"] == "Seat the board on both bumps":
                step["caption"] = (
                    "Keep the board level and lower both holes onto the matching posts. "
                    "The board rests on its ledges and the side catch closes."
                )
            elif step["title"] == "Lift the board off both bumps":
                step["caption"] = (
                    "With the switch removed and the lead free, lift both board edges evenly "
                    "until the board clears the posts. They stay locked in the carrier."
                )
        for annotation in module.get("annotations", []):
            if annotation.get("actor") == "rounded_locator":
                annotation["point"][2] = 13.2

    guide["sources"] = {
        "r92_guide_sha256": digest(original),
        "meshes_sha256": {name: digest(OUT / name) for name in sorted(assets)},
    }
    target = OUT / "assembly-guide.json"
    target.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    if register:
        register_assembly(target, "r93", "R93 · matching OP1 posts", make_current=True, group_keys=True)


if __name__ == "__main__":
    main("--register" in sys.argv, "--rebuild-morph" in sys.argv)
