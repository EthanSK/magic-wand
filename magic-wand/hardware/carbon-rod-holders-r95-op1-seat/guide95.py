"""Generate the assembly guide with the R93 datum and R95 carrier mesh."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
R93 = HERE.parent / "carbon-rod-holders-r93-op1-cleanup" / "exports"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders" / "assembly"))

from register_assembly import register_assembly

LABEL = "R95 · simplified OP1 seat"
CARRIER = "models/key-carrier.stl"
RELEASE = "models/key-carrier-release.stl"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def main(register):
    source = R93 / "assembly-guide.json"
    guide = json.loads(source.read_text())
    guide.update(revision="R95", physical_fit_verified=False)
    guide["print_components"]["keys"] = ["Key_Carrier"]
    guide["optional_components"]["note"] = (
        "Reuse the two matching OP1 posts, paddle, hinge and touch-board hardware."
    )
    assets = set()
    for module in guide["modules"].values():
        if "carrier" in module["actors"]:
            module["status"] = LABEL
        for record in module["actors"].values():
            for field in ("file", "morphFile"):
                name = record.get(field)
                if not name:
                    continue
                if name not in {CARRIER, RELEASE}:
                    name = os.path.relpath((R93 / name).resolve(strict=True), OUT)
                    record[field] = name
                assets.add(name)
    guide["sources"] = {
        "r93_guide_sha256": digest(source),
        "meshes_sha256": {name: digest(OUT / name) for name in sorted(assets)},
    }
    target = OUT / "assembly-guide.json"
    target.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    if register:
        register_assembly(target, "r95", LABEL, make_current=True, group_keys=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--register", action="store_true")
    main(parser.parse_args().register)
