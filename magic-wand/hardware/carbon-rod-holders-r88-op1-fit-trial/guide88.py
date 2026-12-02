"""Show the bench test and measure its seating path against the R87 reconstruction."""
from hashlib import sha256
import json
import os
from pathlib import Path
import sys

import manifold3d as mf
import numpy as np
import trimesh

from design88 import DIAMETERS, EDGE_MARKS, HERE, OUT, PART_NAME, SEAT, STATIONS, UPPER_EYE
from design88 import build as gauge_shape

REFERENCE = HERE.parent / "carbon-rod-holders-r87-friction-op1/exports"
sys.path.insert(0, str(REFERENCE.parent))
import reference87 as pcb
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders/assembly"))
from register_assembly import register_assembly, write_json

ACTORS = ("board", "sockets", "housing", "plug")
GAUGE = "op1-fit-gauge.stl"


def translated(x, y, z):
    matrix = np.eye(4)
    matrix[:3, 3] = [x, y, z]
    return matrix


def flatten(matrix):
    return matrix[:3].round(9).flatten().tolist()


def build_guide():
    earlier = json.loads((REFERENCE / "assembly-guide.json").read_text())["modules"]["pin_hinge"]
    rest = next(s["samples"][0] for s in earlier["steps"] if s["title"] == "Press the lower half of the pad")
    matrices = {k: np.vstack((np.asarray(rest[k]).reshape((3, 4)), (0, 0, 0, 1))) for k in ACTORS}
    origin = translated(-pcb.EYE_UV[0][0], -pcb.EYE_UV[0][1], SEAT - pcb.SEAT_Z)
    transforms = {k: origin @ np.linalg.inv(matrices["board"]) @ m for k, m in matrices.items()}
    actors = {"gauge": {"label": "Four shallow locating pegs", "color": "#b64e3a", "file": GAUGE}}
    for k in ACTORS:
        previous = earlier["actors"][k]
        actors[k] = dict(label=previous["label"], color=previous["color"],
                         file=os.path.relpath(REFERENCE / previous["file"], OUT))
    def pose(x, rise):
        lift = translated(x, 0, rise)
        return {"gauge": flatten(np.eye(4)), **{k: flatten(lift @ m) for k, m in transforms.items()}}
    def step(title, caption, stops):
        return dict(title=title, caption=caption, duration=2.3, samples=[pose(x,z) for x,z in stops])
    steps = [
        step("Start at one notch", "Hold the gauge above the bench so the three sockets can hang through. "
             "Align the rounded-end board hole with the peg beside one notch. Let the white plug hang off the open end.",
             [(0, 5), (0, 5)]),
        step("Lower the bare board", "Rest the board edges on the flat seat with light finger pressure. "
             "Look through the far mounting hole at the recessed T. The two side marks bracket candidate board ends.",
             [(0, 5), (0, 0)]),
        step("Lift before moving across", "Lift the board clear of the peg and sockets. Move to the next station only if the previous one seated freely.",
             [(0, 0), (0, 5), (STATIONS[1], 5)]),
        step("Find the closest free fit", "The four stations measure 3.8, 4.1, 4.4 and 4.7 mm across. "
             "Stop at resistance. The last station where the board sits flat and lifts off easily gives the trial size.",
             [(STATIONS[1], 5), (STATIONS[1], 0)])]
    gauge = gauge_shape()
    checks = {}
    for k in ACTORS:
        mesh = trimesh.load_mesh(OUT / actors[k]["file"])
        body = mf.Manifold(mf.Mesh(np.array(mesh.vertices, dtype=np.float32),
                                    np.array(mesh.faces, dtype=np.uint32))).transform(transforms[k][:3])
        bad = {}
        for x, dia in zip(STATIONS, DIAMETERS):
            hits = [(gauge ^ body.translate((x, 0, rise))).volume() for rise in np.linspace(0, 6, 31)]
            bad[str(dia)] = round(max(hits), 6)
            if k != "board" or dia < pcb.EYE_DIAMETER:
                assert max(hits) < .001, (k, dia, max(hits))
        checks[k] = bad
    # A size-on-size mating pair has zero design clearance. The faceted hole
    # can intersect a matching circular boss slightly; never certify it as free.
    assert checks["board"]["4.4"] < .02
    # The oversized station must distinguish the nominal model from a larger eye.
    assert checks["board"]["4.7"] > .1
    hashes = {a["file"]: sha256((OUT / a["file"]).read_bytes()).hexdigest() for a in actors.values()}
    module = dict(label="OP1 board fit gauge", status="Bench trial", rotation=[.72, 0, -.14],
                  frameBounds=[[-8, -12, -6], [57, 30, 10]], actors=actors, steps=steps)
    guide = dict(schema_version=2, units="mm", revision="R88", physical_fit_verified=False,
                 modules={"op1_gauge":module}, sources={"meshes_sha256":hashes},
                 print_components={"op1_gauge":[PART_NAME]})
    write_json(OUT / "assembly-guide.json", guide)
    write_json(OUT / "seating-check.json", dict(
        basis="R87 reconstructed universal PCB, housing and mated plug. Physical specimen dimensions unknown.",
        sampling="31 upright positions over 6 mm at each station, maximum solid intersection volume in mm3",
        peak_intersection_mm3=checks, upper_eye_witness_from_locator_mm=UPPER_EYE, end_marks_mm=EDGE_MARKS,
        peg_height_above_seat_mm=.6, mesh_sha256=hashes, physical_fit_verified=False))
    register_assembly(OUT / "assembly-guide.json", "r88", "R88 · OP1 board fit gauge", make_current=True)


if __name__ == "__main__":
    build_guide()
