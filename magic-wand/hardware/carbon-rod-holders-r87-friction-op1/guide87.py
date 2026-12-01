"""Put the calibrated loose OP1 PCB into the established assembly sequence."""
import hashlib
import json
import os
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
PREVIOUS = HERE.parent / "carbon-rod-holders-r86-sliderless-op1/exports/assembly-guide.json"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r53-guided-op1"))
from build53 import board_matrix

INSERT = "Press the OP1 board into its catches"
REMOVE = "Lift both board edges evenly"
CAPTIONS = {
    INSERT: ("Press the OP1 board onto the peg",
             "With the switch removed, line up the three metal sockets with their holes and the board’s mounting hole with the rounded peg. Press the board edges down evenly until the board rests on the ledges."),
    REMOVE: ("Lift the OP1 board off the peg",
             "Remove the switch and free the lead. Lift both edges of the board evenly until it clears the peg. Guide the white plug and lead through the opening."),
    "Lift and lower the paddle": ("Lift and lower the paddle",
             "Lift the front of the paddle, then lower it onto the switch. The board stays in the holder as the paddle turns."),
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def matrix(values):
    result = np.eye(4)
    result[:3] = np.asarray(values).reshape(3, 4)
    return result


def update_module(module, files, underside_rise):
    # Each new board mesh uses the switch-contact coordinate system. The old
    # animation moves meshes that already included their position on the wand.
    # Preserve the physical trajectory by converting the full pose at each sample.
    insert = next(step for step in module["steps"] if step["title"] == INSERT)
    seated = insert["samples"][-1]
    changes = {}
    for actor in files:
        changes[actor] = np.linalg.solve(matrix(seated[actor]), matrix(board_matrix()))
    for step in module["steps"]:
        if step["title"] in CAPTIONS:
            step["title"], step["caption"] = CAPTIONS[step["title"]]
        for sample in step["samples"]:
            for actor, change in changes.items():
                if actor in sample:
                    sample[actor] = (matrix(sample[actor]) @ change)[:3].round(9).flatten().tolist()
            # These four actors share the board connector as their datum.
            # Raise their assembled location in wand coordinates. The loose
            # plug's earlier rotations must not turn that rise into a sideways
            # jump, and the visible leads must remain attached to the plug.
            for actor in ("housing", "plug", "op1_lead", "op1_wire"):
                if actor in sample:
                    sample[actor][11] = round(sample[actor][11] + underside_rise, 9)
    for mark in module.get("annotations", []):
        if mark.get("step") in CAPTIONS:
            mark["step"] = CAPTIONS[mark["step"]][0]
        if mark.get("actor") in changes and "point" in mark:
            point = np.linalg.solve(changes[mark["actor"]], [*mark["point"], 1.0])
            mark["point"] = point[:3].round(8).tolist()


def build():
    guide = json.loads(PREVIOUS.read_text())
    files = {"board": OUT / "board-local.stl", "sockets": OUT / "sockets-local.stl"}
    reference = json.loads((OUT / "reference87.json").read_text())
    shift_u, shift_v, underside_rise = reference["existing_housing_plug_lead_translation_uvz"]
    assert shift_u == shift_v == 0
    assert all(digest(path) == reference["meshes"][path.name] for path in files.values())
    paths = {}
    for module in guide["modules"].values():
        actors = module["actors"]
        op1 = "op1-board.stl" in actors.get("board", {}).get("file", "")
        if op1:
            update_module(module, files, underside_rise)
        for actor, props in actors.items():
            for field in ("file", "morphFile"):
                if field not in props:
                    continue
                path = (PREVIOUS.parent / props[field]).resolve()
                if field == "file" and actor == "carrier":
                    path = OUT / "models/key-carrier.stl"
                    module["status"] = "R87 · Physical fit untested"
                if field == "file" and op1 and actor in files:
                    path = files[actor]
                    if actor == "sockets":
                        props["label"] = "Switch sockets and connector pins"
                props[field] = os.path.relpath(path, OUT)
                if props[field] not in paths:
                    paths[props[field]] = digest(path)
    from spring_view87 import apply_spring
    design = json.loads((OUT / "design87.json").read_text())
    assert digest(OUT / "models/key-carrier.stl") == design["carrier_sha256"]
    deflection = design["actual_bevel"]["nominal_deflection_by_board_rise"]
    guide["spring_visualization"] = apply_spring(guide, OUT, design["config"], deflection, board_matrix(), paths)
    guide["revision"] = "R87"
    guide["physical_fit_verified"] = False
    guide["sources"] = dict(upstream_guide_sha256=digest(PREVIOUS),
                            generator_sha256=digest(Path(__file__)),
                            spring_generator_sha256=digest(HERE / "spring_view87.py"),
                            board_reference_sha256=digest(OUT / "reference87.json"), meshes_sha256=paths)
    (OUT / "assembly-guide.json").write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    build()
