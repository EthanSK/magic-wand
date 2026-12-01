"""Build the sliderless OP1 guide from the qualified R85 assembly poses."""
from hashlib import sha256
from os.path import relpath
from pathlib import Path
import json
import math

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
UPSTREAM = HERE.parent / "carbon-rod-holders-r85-strong-retainer/exports/assembly-guide.json"
OBSOLETE = {"Fit the OP1 retainer", "Remove the OP1 retainer"}


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def remove_slider(module):
    del module["actors"]["lid"]
    module["steps"] = [step for step in module["steps"] if step["title"] not in OBSOLETE]
    module["annotations"] = [
        mark for mark in module["annotations"]
        if mark.get("actor") != "lid" and mark.get("step") not in OBSOLETE
    ]
    renamed = {
        "Lower the board into its three holes": "Press the OP1 board into its catches",
        "Lift the board straight up": "Lift both board edges evenly",
    }
    for mark in module["annotations"]:
        if mark.get("step") in renamed:
            mark["step"] = renamed[mark["step"]]
    for step in module["steps"]:
        step["title"] = renamed.get(step["title"], step["title"])
        for sample in step["samples"]:
            sample.pop("lid", None)
        if step["title"] == "Thread the white plug up from below":
            step["caption"] = step["caption"].replace("the black switch and the retainer", "the black switch")
        elif step["title"] == "Press the OP1 board into its catches":
            step["caption"] = ("With the switch off, lower the connected board level. Line up its three metal sockets "
                               "with the three holes. Press evenly on both long edges until the catches spring back over them.")
        elif step["title"] == "Lift both board edges evenly":
            step["caption"] = ("With the switch removed and the lead free, lift at the nail recess on the front short edge. Keep the board level. "
                               "The board pushes the catches apart on their release bevels. Guide the connected plug "
                               "and lead up through the opening.")
        elif step["title"] == "Free the lead from its channel":
            step["caption"] = step["caption"].replace("the retainer and switch", "the switch")


def show_free_swing(module):
    click = next(step for step in module["steps"] if step["title"] == "Press the lower half of the pad")
    rest = click["samples"][0]
    # The normal click already identifies all parts attached to the paddle.
    # The plunger stays at rest as the paddle lifts away from the switch.
    moving = [actor for actor in rest if actor not in ("morphs", "plunger")
              and any(sample.get(actor) != rest[actor] for sample in click["samples"])]
    assert "cap" in moving and "sensor" in moving and "carrier" not in moving
    # The clip sits in the paddle barrel and turns around the pin's waist.
    # It follows the opening motion, while the pin remains in the holder.
    if "pin_clip" not in moving:
        moving.append("pin_clip")
    assert all(actor not in moving for actor in ("hinge_pin", "plunger", "board"))
    pivot = np.array([0, 32.3, 12.7])
    frames = []
    for index in range(41):
        angle = math.radians(-35 * math.sin(math.pi * index / 40) ** 2)
        c, s = math.cos(angle), math.sin(angle)
        rotation = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
        frame = dict(rest)
        for actor in moving:
            pose = np.array(rest[actor]).reshape(3, 4)
            result = rotation @ pose
            result[:, 3] += pivot - rotation @ pivot
            frame[actor] = result.round(8).flatten().tolist()
        frames.append(frame)
    frames[0] = frames[-1] = rest
    module["steps"].insert(module["steps"].index(click), dict(
        title="Lift and lower the paddle",
        caption="Lift the front of the paddle by hand, then lower it onto the switch. The two catches hold the OP1 board throughout.",
        duration=3, samples=frames,
    ))



def build():
    guide = json.loads(UPSTREAM.read_text())
    paths = {}
    for module in guide["modules"].values():
        if "lid" in module["actors"]:
            remove_slider(module)
            if "cap" in module["actors"]:
                show_free_swing(module)
        for actor, props in module["actors"].items():
            for field in ("file", "morphFile"):
                if field not in props:
                    continue
                path = (UPSTREAM.parent / props[field]).resolve(strict=True)
                if actor == "carrier":
                    path = OUT / "models/key-carrier.stl"
                    module["status"] = "R86 · Physical fit untested"
                props[field] = relpath(path, OUT)
                if props[field] not in paths:
                    paths[props[field]] = digest(path)
    guide["modules"]["pin_hinge"]["label"] = "Pin hinge and OP1 board"
    guide["modules"]["op1_clips"]["label"] = "Fit and remove the OP1 board"
    guide["revision"] = "R86"
    guide["physical_fit_verified"] = False
    guide["sources"] = dict(upstream_guide_sha256=digest(UPSTREAM), generator_sha256=digest(Path(__file__)), meshes_sha256=paths)
    guide["print_components"]["keys"] = ["Key_Carrier"]
    guide["optional_components"]["note"] = "Reuse the existing paddle, hinge pin and clip, two-post bar and touch-board clips."
    output = OUT / "assembly-guide.json"
    output.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    return output


if __name__ == "__main__":
    build()
