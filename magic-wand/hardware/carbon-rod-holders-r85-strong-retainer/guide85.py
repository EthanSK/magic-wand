"""Use the actual stronger slider in the complete existing assembly and click sequence."""
from copy import deepcopy
from math import dist
from hashlib import sha256
from os.path import relpath
from pathlib import Path
import json
import sys

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
UPSTREAM = (
    HERE.parent / "carbon-rod-holders-r84-raised-xiao/exports/assembly-guide.json"
)
LID = "OP1_Lid_Stop-assembly.stl"
CARRIER = "Key_Carrier-assembly.stl"


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def show_end_stop(guide):
    step = next(
        s
        for s in guide["modules"]["pin_hinge"]["steps"]
        if s["title"] == "Fit the OP1 retainer"
    )
    poses = step["samples"]
    start = poses[0]["lid"][3::4]
    home = poses[-1]["lid"][3::4]
    travel = dist(home, start)
    stop = deepcopy(poses[-1])
    # With the shorter rail noses, the arm tips reach their positive end
    # stops 0.12 mm beyond the nominal latch centre. End in the latched pose.
    stop["lid"][3::4] = [b + 0.12 * (b - a) / travel for a, b in zip(start, home)]
    poses.insert(-1, stop)
    step[
        "caption"
    ] = "Rest the paddle on the switch. Slide the retainer in level until its latch seats. The two arm tips stop it from going too far."


def build():
    guide = json.loads(UPSTREAM.read_text())
    paths, updated, carriers = {}, set(), set()
    for name, module in guide["modules"].items():
        for actor, spec in module["actors"].items():
            for field in ("file", "morphFile"):
                if field not in spec:
                    continue
                source = (UPSTREAM.parent / spec[field]).resolve(strict=True)
                if source.name == LID:
                    assert actor == "lid"
                    source = OUT / LID
                    updated.add(name)
                elif source.name == CARRIER:
                    assert actor == "carrier"
                    source = OUT / CARRIER
                    carriers.add(name)
                spec[field] = relpath(source, OUT)
                if spec[field] not in paths:
                    paths[spec[field]] = digest(source)
        if name in updated | carriers and "status" in module:
            module["status"] = "R85 · Physical fit untested"
    assert updated == {"dfr", "op1_clips", "pin_hinge"}
    assert carriers == {
        "key",
        "dfr",
        "finger_rest",
        "pin_hinge",
        "op1_clips",
        "battery",
    }
    show_end_stop(guide)
    guide.update(
        revision="R85",
        physical_fit_verified=False,
        sources=dict(
            upstream_guide_sha256=digest(UPSTREAM),
            generator_sha256=digest(__file__),
            meshes_sha256=paths,
        ),
    )
    guide["print_components"] = {
        "keys": ["Key_Carrier", "Touch_Paddle", "OP1_Lid_Stop"],
        "battery": [],
        "xiao": [],
        "cable": [],
    }
    guide["optional_components"]["note"] = (
        "Use the matched fixed holder and slider together. Reuse the two-post bar, both touch-board clips, hinge pin and its retaining clip. "
        "Fit the replacement paddle and slide the new OP1 retainer in with the paddle resting on the switch."
    )
    path = OUT / "assembly-guide.json"
    path.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    return path


if __name__ == "__main__":
    path = build()
    if "--current" in sys.argv:
        sys.path.insert(0, str(HERE.parent / "carbon-rod-holders/assembly"))
        from register_assembly import register_assembly

        review = json.loads((OUT / "review.json").read_text())
        assert review["print_trial_qualified"] and review[
            "assembly_guide_sha256"
        ] == digest(path)
        register_assembly(
            path,
            "r85",
            "R85 · Stronger OP1 retainer",
            make_current=True,
            group_keys=True,
        )
