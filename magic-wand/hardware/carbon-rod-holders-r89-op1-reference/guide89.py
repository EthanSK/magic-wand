"""Regenerate the two R89 views and audit the bought-part reference against the actual R88 STL."""
from hashlib import sha256
from itertools import combinations
import json
import sys

import manifold3d as mf
import numpy as np
import trimesh

import reference89 as pcb
from reference89 import HARDWARE, OUT, PARTS, footprint

R88 = HARDWARE / "carbon-rod-holders-r88-op1-fit-trial"
sys.path.insert(0, str(R88))
import design88 as gauge
sys.path.insert(0, str(HARDWARE / "carbon-rod-holders/assembly"))
from register_assembly import register_assembly, write_json

GAUGE_FILE = "../../" + R88.name + "/exports/op1-fit-gauge.stl"
HIGH = 7.
FIRST, SECOND = gauge.STATIONS[:2]


def translate(x, y, z):
    mat = np.eye(4)
    mat[:3, 3] = x, y, z
    return mat


def rotate(axis, degrees):
    angle = np.radians(degrees)
    c, s = np.cos(angle), np.sin(angle)
    mat = np.eye(4)
    if axis == "x":
        mat[1:3, 1:3] = [[c, -s], [s, c]]
    else:
        mat[0, 0], mat[0, 2], mat[2, 0], mat[2, 2] = c, s, -s, c
    return mat


def packed(matrix):
    return matrix[:3].round(9).flatten().tolist()


def board_actors():
    return {name: dict(label=label, color=color, file=name+".stl")
            for name, (label, color, _) in PARTS.items()}


def step(title, caption, samples, duration=3., bounds=None):
    record = dict(title=title, caption=caption, samples=samples, duration=duration)
    if bounds:
        record["frameBounds"] = bounds
    return record


def board_view():
    def face(angle):
        mat = translate(0, 0, pcb.T/2) @ rotate("y", angle) @ translate(0, 0, -pcb.T/2)
        return {name: packed(mat) for name in PARTS}

    front, back = -14, -153
    return dict(label="OP1 board · both faces", status="Universal switch kit",
                note="Endgame Gear EGG-SP-U1 with its switch and cable unplugged. Dimensions follow the kit images. The upper hole on the fitted board may sit closer to the end.",
                rotation=[.08, 0, -.04], frameBounds=[[-4.1, -10.5, -3.5], [4.1, 19.5, 3.5]],
                actors=board_actors(), steps=[
                    step("Switch side", "The switch pins enter the three silver rings in the middle. The two bigger holes are for mounting. The three soldered pins at the wide end belong to the white connector underneath.", [face(front)]),
                    step("Turn the board over", "The three silver rings lead into the copper tubes on the other face. The small white connector stays on the board when its cable is unplugged.", [face(a) for a in np.linspace(front, back, 13)], 3.5),
                    step("Underside", "The three copper tubes project below the board. The white connector sits inside the wide end. Look along the cut edge to see the olive-coloured laminate inside the mounting holes.", [face(back)]),
                ])


def board_at(x, lift):
    u, v = footprint.EYE_UV[0]
    return translate(x-u, -v, gauge.SEAT+lift)


def gauge_pose(x, lift, tilt):
    # Tilt the entire bench to show the vertical lift, then square it to the
    # eye for the reading. The board never turns or shifts on its locating peg.
    rig = translate(0, 10, 0) @ rotate("x", -tilt) @ translate(0, -10, 0)
    return {"gauge": packed(rig), **{name: packed(rig @ board_at(x, lift)) for name in PARTS}}


def gauge_view():
    actors = {"gauge": dict(label="R88 printed four-peg gauge", color="#b64e3a", file=GAUGE_FILE),
              **board_actors()}
    tilt = 34
    first = lambda lift: gauge_pose(FIRST, lift, tilt)
    second = lambda lift: gauge_pose(SECOND, lift, tilt)
    full = [[-9, -11, -12], [56, 32, 13]]
    single = [[-8, -7, -8], [9, 30, 12]]
    detail = [[-6, 11.5, -1], [8, 28.3, 3]]
    straight = gauge_pose(FIRST, 0, 0)
    mark_step = "Compare the two end marks"
    return dict(label="R88 printed gauge · try the board", status="Physical fit trial", frameEachStep=True,
                note="Use the actual R88 gauge with the switch and cable unplugged. Hold it above the bench so the socket tubes can pass right through.",
                frameBounds=full, rotation=[0, 0, 0], actors=actors, annotationsByStep=True,
                annotations=[
                    dict(side="right", actor="gauge", point=[4.3, y, gauge.SEAT], step=mark_step,
                         title=label)
                    for y, label in zip(gauge.EDGE_MARKS, ("Shorter end · 23.70 mm", "Kit image · 26.20 mm"))
                ], steps=[
                    step("Find the smallest peg", "One to four notches identify 3.8, 4.1, 4.4 and 4.7 mm pegs. Place the hole at the rounded end over the one-notch peg. Line up the three socket tubes with the open slot.", [first(HIGH)], 3., full),
                    step("Lower the board", "Lower the board level until its edges rest on the seat. Stop if it binds. The socket tubes go through the slot and the white connector hangs past the end.", [first(HIGH), first(0)], 2.8, single),
                    step("Check the upper hole", "Keep the rounded-end hole on its peg and centre the three sockets along the slot. Look straight through the other hole. The recessed T is 18.15 mm from the peg. Check which way the real hole sits relative to its centre.", [gauge_pose(FIRST, 0, a) for a in np.linspace(tilt, 0, 13)], 3., single),
                    step(mark_step, "Keep the board still and compare its actual edge with both pointers. The near pointer shows a shorter stock-board comparison. The far pointer matches the kit image. Read the upper hole against the T separately.", [straight], 5., detail),
                    step("Lift clear before moving", "Lift the board straight off until all three copper tubes clear the gauge. Then move to the two-notch peg.", [gauge_pose(FIRST, 0, a) for a in np.linspace(0, tilt, 7)] + [first(z) for z in np.linspace(0, HIGH, 7)[1:]] + [gauge_pose(x, HIGH, tilt) for x in np.linspace(FIRST, SECOND, 7)[1:]], 4., full),
                    step("Try the next peg", "Lower the board gently. Continue to the larger pegs only while the real board seats freely. Record the closest fit that still lifts off easily.", [second(HIGH), second(0)], 2.5, [[8, -7, -8], [25, 30, 12]]),
                    step("Remove the board", "Lift straight up until the tubes clear, then move the board away. The red gauge is a bench tool and stays separate from the wand.", [second(0), second(HIGH), gauge_pose(-14, HIGH, tilt)], 3.5, [[-21, -11, -12], [56, 32, 13]]),
                ])


def load_export(file):
    mesh = trimesh.load_mesh(file)
    assert mesh.is_volume, file
    return mf.Manifold(mf.Mesh(np.asarray(mesh.vertices, dtype=np.float32),
                               np.asarray(mesh.faces, dtype=np.uint32)))


def audit(directory=OUT, *, connector_end=footprint.CONNECTOR_END, minimum_header_inset=.45):
    # Audit the reopened, downloadable bytes, including the previous release's
    # exact gauge. No reslice or modified copy of the printed part is involved.
    fixture = load_export(directory / GAUGE_FILE)
    r88 = json.loads((R88 / "exports/seating-check.json").read_text())
    gauge_hash = sha256((directory / GAUGE_FILE).read_bytes()).hexdigest()
    assert gauge_hash == r88["mesh_sha256"]["op1-fit-gauge.stl"]
    solids = {k: load_export(directory / (k+".stl")) for k in PARTS}
    overlap = {f"{a}/{b}": (solids[a] ^ solids[b]).volume() for a, b in combinations(PARTS, 2)}
    assert max(overlap.values()) < 1e-4, overlap
    moving = pcb.join(list(solids.values()))
    for u, v in footprint.EYE_UV:
        probe = pcb.tube(u, v, footprint.EYE_DIAMETER / 2 - .02, -4, 4)
        assert (moving ^ probe).volume() < 1e-6
    for v in footprint.SOCKET_V:
        assert (moving ^ pcb.tube(0, v, .56, -4, 4)).volume() < 1e-6
    header_bounds = np.array(solids["header"].bounding_box()).reshape(2, 3)
    header_inset = connector_end - header_bounds[1, 1]
    assert header_inset > minimum_header_inset
    # Socket barrels hang below the bottom. The free air over the bed is
    # physical setup, and is not implied by the printer or the gauge's STL.
    above_pegs = gauge.SEAT + HIGH + moving.bounding_box()[2] - fixture.bounding_box()[5]
    assert above_pegs > 0
    peaks = {}
    for x, dia in zip(gauge.STATIONS, gauge.DIAMETERS):
        hits = []
        for lift in np.linspace(0, HIGH, 36):
            positioned = moving.transform(board_at(x, lift)[:3])
            hits.append((fixture ^ positioned).volume())
        peaks[str(dia)] = round(max(hits), 6)
    assert peaks["3.8"] < 1e-4 and peaks["4.1"] < 1e-4 and peaks["4.7"] > .1, peaks
    # Where the gauge arrows meet the board, the tips sit OUTSIDE its outline
    # in the same view, and the laminate has clearance above the recessed T.
    mark_clearance = 4.3 - (footprint.WIDE_U[1] - footprint.EYE_UV[0][0])
    assert mark_clearance > .3
    return dict(
        mesh_intersections_max_mm3=round(max(overlap.values()), 7), peg_approach_max_intersection_mm3=peaks,
        peg_approach_samples_per_station=36, lateral_travel_clearance_above_pegs_mm=round(above_pegs, 3),
        header_inside_connector_end_mm=round(header_inset, 3), upper_eye_witness_from_peg_mm=gauge.UPPER_EYE,
        edge_marks_from_peg_mm=gauge.EDGE_MARKS, mark_tip_lateral_clearance_to_reference_mm=round(mark_clearance, 3),
        caveat="4.4 mm is size-on-size. The real board and print determine free fit. The T and edge pointers are independent comparisons on a level, centred board.",
        gauge_sha256=gauge_hash, physical_fit_verified=False)


def main():
    pcb.build()
    checks = audit()
    modules = {"op1_board": board_view(), "op1_gauge": gauge_view()}
    files = sorted({a["file"] for module in modules.values() for a in module["actors"].values()})
    hashes = {f: sha256((OUT / f).read_bytes()).hexdigest() for f in files}
    guide = dict(schema_version=2, units="mm", revision="R89", physical_fit_verified=False, modules=modules,
                 sources={"meshes_sha256": hashes}, print_components={"op1_board": [], "op1_gauge": [gauge.PART_NAME]})
    write_json(OUT / "reference-check.json", checks)
    write_json(OUT / "assembly-guide.json", guide)
    register_assembly(OUT / "assembly-guide.json", "r89", "R89 · OP1 board and printed fit gauge", make_current=True)
    print(json.dumps(checks, indent=2))


if __name__ == "__main__":
    main()
