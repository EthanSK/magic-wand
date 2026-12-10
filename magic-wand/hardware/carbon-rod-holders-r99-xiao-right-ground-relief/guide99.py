"""Generate the R99 XIAO assembly preview from the new mesh and the R98 motion.

Run after design99.py has exported the replacement holder.
"""
import json
from os.path import relpath
from pathlib import Path


def main() -> None:
    exports = Path(__file__).resolve().parent / "exports"
    previous = exports.parents[1] / "carbon-rod-holders-r98-xiao-ground-relief" / "exports"
    guide = json.loads((previous / "assembly-guide.json").read_text())
    module = guide["modules"]["xiao"]
    for actor_id, actor in module["actors"].items():
        for field in ("file", "morphFile"):
            if field not in actor:
                continue
            directory = exports if actor_id == "holder" and field == "file" else previous
            asset = (directory / actor[field]).resolve(strict=True)
            actor[field] = relpath(asset, exports)
    guide["revision"] = "R99"
    guide["physical_fit_verified"] = False
    (exports / "assembly-guide.json").write_text(json.dumps(guide, indent=2) + "\n")


if __name__ == "__main__":
    main()
