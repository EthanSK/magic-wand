"""Generate the R98 viewer with the checked XIAO board and keeper motion.

Run after exporting the replacement holder meshes.
"""
import json
from os.path import relpath
from pathlib import Path


def main() -> None:
    exports = Path(__file__).resolve().parent / "exports"
    previous_exports = exports.parents[1] / "carbon-rod-holders-r97-xiao-wire-relief" / "exports"
    guide = json.loads((previous_exports / "assembly-guide.json").read_text())
    module = guide["modules"]["xiao"]
    # Reuse R97's assembly motion. Its example wires show a route, not the position of the rebuilt splice.
    module["note"] = module["note"].split(". ", 1)[1]
    for actor_id, actor in module["actors"].items():
        for field in ("file", "morphFile"):
            if field not in actor:
                continue
            if actor_id == "holder" and field == "file":
                (exports / actor[field]).resolve(strict=True)
                continue
            asset = (previous_exports / actor[field]).resolve(strict=True)
            actor[field] = relpath(asset, exports)
    guide["revision"] = "R98"
    guide["physical_fit_verified"] = False
    (exports / "assembly-guide.json").write_text(json.dumps(guide, indent=2) + "\n")


if __name__ == "__main__":
    main()
