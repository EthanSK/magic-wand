"""Full R91 assembly from its delivered carrier and the R90 fitted-board reference."""
from copy import deepcopy
from hashlib import sha256
from os.path import relpath
import json
import numpy as np

import design91 as d
import gauge91
import guide87
from register_assembly import register_assembly

OUT = d.OUT
R87 = d.former.OUT
R90 = d.specimen.OUT
PCB = d.specimen.pcb
OLD_DOWN = "Press the OP1 board onto the peg"
OLD_UP = "Lift the OP1 board off the peg"
DOWN = "Seat the board on both bumps"
UP = "Lift the board off both bumps"
ACTORS = {
    "board": "core",
    "op1_mask": "mask",
    "op1_silk": "silk",
    "sockets": "rims",
    "op1_barrels": "barrels",
    "op1_tails": "terminals",
    "housing": "header",
}
HEADER_SHIFT = np.array([PCB.HEADER_U, d.specimen.HEADER_ROW - 18.825, 0.05])
ROT = np.asarray(d.b.board_matrix())[:, :3]


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def packed(mat):
    return mat[:3].round(9).flatten().tolist()


def translate(vector):
    result = np.eye(4)
    result[:3, 3] = vector
    return result


def source(name):
    return (OUT if name in {"core", "mask", "silk"} else R90) / (name + ".stl")


def routed_lead(path):
    # Move the plug end with the shorter PCB. Keep the far end in the
    # existing carrier channel and preserve STL vertex correspondence for
    # the continuous installation/removal morph from the loose lead.
    from spring_view87 import TRIANGLE

    raw = path.read_bytes()
    facets = np.frombuffer(raw[84:], dtype=TRIANGLE).copy()
    xyz = facets["vertices"].astype(float)
    factor = np.clip((xyz[:, :, 1] - 18.4) / 10.0, 0, 1)
    factor = factor * factor * (3.0 - 2.0 * factor)
    xyz -= factor[:, :, None] * (ROT @ HEADER_SHIFT)
    facets["vertices"] = xyz
    normals = np.cross(xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0])
    facets["normal"] = normals / np.maximum(
        np.linalg.norm(normals, axis=1)[:, None], 1e-15
    )
    target = OUT / "op1-seated-lead.stl"
    target.write_bytes(raw[:84] + facets.tobytes())
    return target


def module_update(module):
    actors = module["actors"]
    is_op1 = actors.get("board", {}).get("file") == "board-local.stl"
    for actor, props in actors.items():
        if actor == "carrier":
            props.pop("morphFile", None)
            props["file"] = "models/key-carrier.stl"
            module["status"] = "R91 · fit trial"
        else:
            for field in ("file", "morphFile"):
                if field in props:
                    props[field] = relpath((R87 / props[field]).resolve(), OUT)
    if not is_op1:
        return
    if "op1_wire" in actors:
        wire = actors["op1_wire"]
        wire["morphFile"] = relpath(routed_lead(OUT / wire["morphFile"]), OUT)
    for key, name in ACTORS.items():
        label, color, _ = PCB.PARTS[name]
        actors[key] = dict(label=label, color=color, file=relpath(source(name), OUT))
    for step in module["steps"]:
        title = step["title"]
        if title in (OLD_DOWN, OLD_UP):
            if title == OLD_DOWN:
                step.update(
                    title=DOWN,
                    caption="Guide the connected board level. Align the three socket barrels and the two mounting holes. Press both edges down until the small side catch holds the laminate.",
                )
            else:
                step.update(
                    title=UP,
                    caption="With the switch removed, lift the short edge at the finger recess. Guide the board level off both shallow bumps and the three socket tubes out of their holes.",
                )
        for i, sample in enumerate(step["samples"]):
            sample.get("morphs", {}).pop("carrier", None)
            if "board" in sample:
                pose = guide87.matrix(sample["board"])
                rise = pose[2, 3]
                dv = (
                    d.lower_offset(rise)
                    if title in (OLD_DOWN, OLD_UP) or rise > 1e-6
                    else 0.0
                )
                for key in ACTORS:
                    sample[key] = packed(pose @ translate((0, dv, d.SEAT)))
                fraction = 1.0
            elif title.startswith("Turn the plug upright"):
                fraction = i / (len(step["samples"]) - 1)
                dv = d.ENTRY_OFFSET
            elif title.startswith("Tip the plug"):
                fraction = 1 - i / (len(step["samples"]) - 1)
                dv = d.ENTRY_OFFSET
            else:
                fraction = 0.0
                dv = d.ENTRY_OFFSET
            shift = fraction * ROT @ (HEADER_SHIFT + [0, dv, 0])
            for actor in ("plug", "op1_lead", "op1_wire"):
                if actor in sample:
                    sample[actor] = packed(
                        translate(shift) @ guide87.matrix(sample[actor])
                    )
    # R87's spring-tip label and its depth refer to a mechanism that's gone.
    module["annotations"] = [
        a
        for a in module.get("annotations", [])
        if a.get("actor") not in {"board", "sockets", "housing", "carrier"}
        and a.get("step") not in (OLD_DOWN, OLD_UP)
    ]
    if any(st["title"] == DOWN for st in module["steps"]):
        for edge, point in zip(("Rounded end", "Connector end"), d.EYES):
            xy = d.b.board_point(*point)
            module["annotations"].append(
                dict(
                    actor="carrier",
                    side="left" if point[1] < 0 else "right",
                    step=DOWN,
                    title=edge + " · 4.70 mm",
                    point=[*xy, d.SEAT + 0.6],
                )
            )


def build(register=False):
    previous = R87 / "assembly-guide.json"
    guide = json.loads(previous.read_text())
    guide.pop("spring_visualization", None)
    for module in guide["modules"].values():
        module_update(module)
    isolated = json.loads((R90 / "assembly-guide.json").read_text())["modules"]
    for key in ("op1_board", "op1_gauge"):
        module = isolated[key]
        for name, props in module["actors"].items():
            props["file"] = relpath((R90 / props["file"]).resolve(), OUT)
        guide["modules"][key] = module
    # In R91 the bare specimen shows the same explicitly provisional mouth
    # as the assembled board. Historical versions retain the old 4.40 estimate.
    bare = guide["modules"]["op1_board"]
    for name in ("core", "mask", "silk"):
        bare["actors"][name]["file"] = relpath(source(name), OUT)
    bare[
        "note"
    ] = "The outline follows the fitted board photographs. The two holes here use a 4.76 mm clearance example. The 4.70 mm printed gauge fitted one actual hole."
    # Preserve the R90 visual reference separately from the provisional working
    # bore example used in the assembled carrier. R88's gauge remains available.
    guide["modules"]["op1_comparator"] = dict(
        label="Three friction tests",
        status="Comparison only",
        note="Start with the five-notch peg. Compare six and seven only if the smaller peg lifts out easily.",
        rotation=[0.5, 0, 0],
        frameBounds=[[-9, -10, 0], [45, 16.1, 2.2]],
        actors={
            "gauge": dict(
                file=relpath(gauge91.PATH, OUT),
                label="Five, six and seven notches",
                color="#b64e3a",
            )
        },
        steps=[
            dict(
                title="Compare the three larger pegs",
                duration=3,
                caption="Five notches mark 4.80 mm, six mark 4.90 mm and seven mark 5.00 mm. Each hole can be tried on its own. The holder uses the original 4.70 mm size.",
                samples=[{"gauge": packed(np.eye(4))}],
            )
        ],
    )
    guide.update(revision="R91", physical_fit_verified=False)
    guide["print_components"]["keys"] = [
        "Key_Carrier",
        "Touch_Paddle",
        "DFR_Post_Bar",
        "Hinge_Pin",
        "Pin_Clip",
        "Pin_Clip_Spare",
        "DFR_Clip_Left",
        "DFR_Clip_Right",
        gauge91.PART_NAME,
    ]
    guide["optional_components"][
        "note"
    ] = "Use the fresh paddle, pin, centre clip and spare, post bar and both touch-board clips on this plate."
    import catch91

    catch91.apply(guide)
    guide["sources"] = dict(
        upstream_guide_sha256=digest(previous),
        r90_guide_sha256=digest(R90 / "assembly-guide.json"),
        meshes_sha256={
            f: digest(OUT / f)
            for f in sorted(
                {
                    props[k]
                    for mod in guide["modules"].values()
                    for props in mod["actors"].values()
                    for k in ("file", "morphFile")
                    if k in props
                }
            )
        },
    )
    (OUT / "assembly-guide.json").write_text(
        json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n"
    )
    if register:
        register_assembly(
            OUT / "assembly-guide.json",
            "r91",
            "R91 · two OP1 locating bumps",
            make_current=True,
            group_keys=True,
        )


if __name__ == "__main__":
    import sys

    build("--register" in sys.argv)
