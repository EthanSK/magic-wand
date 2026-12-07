"""Reuse the verified R84 XIAO assembly motion with the locally relieved R97 holder."""
import json
from os.path import relpath
from pathlib import Path


HERE = Path(__file__).resolve().parent
EXPORTS = HERE / "exports"
R84 = HERE.parent / "carbon-rod-holders-r84-raised-xiao" / "exports" / "assembly-guide.json"


def main():
    source = json.loads(R84.read_text())
    module = source["modules"]["xiao"]
    holder = "XIAO_Rod_Holder-assembly.stl"
    assert Path(module["actors"]["holder"]["file"]).name == holder
    assert (EXPORTS / holder).is_file()
    # Keep the board and keeper seating motion. The extra room is beside the wires at the right exit.
    for actor_id, actor in module["actors"].items():
        if actor_id == "holder":
            continue
        for field in ("file", "morphFile"):
            if field in actor:
                asset = (R84.parent / actor[field]).resolve(strict=True)
                actor[field] = relpath(asset, EXPORTS)
    module["actors"]["holder"]["file"] = holder
    module["note"] = (
        "The right wire opening has more room for the ground splice. The example wiring "
        "shows the assembly route. Check the actual wires for slack before seating the board."
    )
    guide = {
        "schema_version": source["schema_version"],
        "units": source["units"],
        "revision": "R97",
        "physical_fit_verified": False,
        "modules": {"xiao": module},
    }
    (EXPORTS / "assembly-guide.json").write_text(json.dumps(guide, indent=2) + "\n")


if __name__ == "__main__":
    main()
