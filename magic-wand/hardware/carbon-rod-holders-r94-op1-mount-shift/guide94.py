"""Rebuild the R94 assembly from the prior guide and the new OP1 mount datum."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
R93 = HERE.parent / "carbon-rod-holders-r93-op1-cleanup" / "exports"
ASSEMBLY = HERE.parent / "carbon-rod-holders" / "assembly"
sys.path.insert(0, str(ASSEMBLY))

from register_assembly import register_assembly

# These actors mate to the OP1 board. The four outer keys and the hinged paddle
# keep their R93 poses. The unconnected plug still threads via the original mouth.
OP1_ACTORS = frozenset({
    "board", "sockets", "housing", "switch", "terminals", "plunger", "op1_mask",
    "op1_silk", "op1_barrels", "op1_tails", "rounded_locator", "connector_locator",
})
LEAD_ACTORS = frozenset({"plug", "op1_wire", "op1_lead"})
SERVICE_MODULES = frozenset({"dfr", "op1_clips", "pin_hinge"})
FREE_PLUG = frozenset({"Thread the white plug up from below", "Lower the plug back through the opening"})
NEW_CARRIER_FILES = frozenset({"models/key-carrier.stl", "models/key-carrier-release.stl"})
LABEL = "R94 · lowered OP1 mounts"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def plug_shift_weight(title, position):
    if title in FREE_PLUG:
        return 0.0
    if title == "Turn the plug upright above the holder":
        return position
    if title == "Tip the plug so its lead hangs down":
        return 1.0 - position
    return 1.0


def update_poses(module_id, module, delta):
    for step in module["steps"]:
        samples = step.get("samples", [])
        for index, sample in enumerate(samples):
            progress = index / max(1, len(samples) - 1)
            for actor, pose in sample.items():
                if not isinstance(pose, list) or len(pose) != 12:
                    continue
                uses_op1_datum = actor in OP1_ACTORS and (
                    module_id in SERVICE_MODULES or actor in {"rounded_locator", "connector_locator"}
                )
                weight = float(uses_op1_datum)
                if module_id in SERVICE_MODULES and actor in LEAD_ACTORS:
                    weight = plug_shift_weight(step["title"], progress)
                if weight:
                    for i, amount in enumerate(delta):
                        pose[4 * i + 3] += amount * weight


def main(register):
    import design94

    original = R93 / "assembly-guide.json"
    guide = json.loads(original.read_text())
    guide.update(revision="R94", physical_fit_verified=False)
    guide["print_components"]["keys"] = ["Key_Carrier"]
    guide["optional_components"]["note"] = (
        "The changed carrier uses the existing matching OP1 posts, paddle, hinge and touch-board hardware."
    )
    delta = design94.MOUNT_SHIFT_WORLD
    assets = set()
    for module_id, module in guide["modules"].items():
        if "carrier" in module["actors"]:
            module["status"] = LABEL
        for record in module["actors"].values():
            for field in ("file", "morphFile"):
                name = record.get(field)
                if not name:
                    continue
                if name not in NEW_CARRIER_FILES:
                    name = os.path.relpath((R93 / name).resolve(strict=True), OUT)
                    record[field] = name
                assets.add(name)
        update_poses(module_id, module, delta)
    guide["sources"] = {
        "r93_guide_sha256": digest(original),
        "op1_mount_shift_assembly_mm": [float(x) for x in delta],
        "meshes_sha256": {name: digest(OUT / name) for name in sorted(assets)},
    }
    target = OUT / "assembly-guide.json"
    target.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    if register:
        register_assembly(target, "r94", LABEL, make_current=True, group_keys=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--register", action="store_true")
    main(parser.parse_args().register)
