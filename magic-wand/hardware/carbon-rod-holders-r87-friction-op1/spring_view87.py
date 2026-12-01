"""Animate the nominal lateral OP1 peg motion without changing the printable STL."""
from collections import defaultdict
from hashlib import sha256

import numpy as np

TRIANGLE = np.dtype([("normal", "<f4", 3), ("vertices", "<f4", (3, 3)), ("attribute", "<u2")])
TARGET = "models/key-carrier-seated.stl"


def seated_mesh(source, target, cfg, board_matrix, stroke):
    raw = source.read_bytes()
    faces = np.frombuffer(raw[84:], dtype=TRIANGLE).copy()
    assert len(faces) == int.from_bytes(raw[80:84], "little")
    world, indices = np.unique(faces["vertices"].reshape(-1, 3), axis=0, return_inverse=True)
    indices = indices.reshape(-1, 3)
    transform = np.asarray(board_matrix)
    local = (world - transform[:, 3]) @ transform[:, :3]
    eye_u, eye_v = cfg["eye_uv"]
    root = eye_v + cfg["spring_run"]
    # Cut the mesh connectivity at the fixed root plane. Start at the peg and
    # walk just its component. The other side of the cavity remains stationary.
    free = local[:, 1] < root - 1e-5
    adjacent = defaultdict(set)
    for face in indices[np.any(free[indices], axis=1)]:
        free_vertices = face[free[face]]
        for vertex in free_vertices:
            adjacent[vertex].update(free_vertices)
    seed_xyz = [eye_u + cfg["bias_u"], eye_v, cfg["seat_z"] + cfg["grip_band"]]
    pending = [int(np.argmin(np.linalg.norm(local - seed_xyz, axis=1)))]
    spring = set()
    while pending:
        vertex = pending.pop()
        if vertex not in spring:
            spring.add(vertex)
            pending.extend(adjacent[vertex] - spring)
    selected = np.asarray(sorted(spring))
    # A path into the fixed wall would invalidate the morph on a revision.
    xyz = local[selected]
    assert xyz[:, 0].min() > cfg["spring_lane_u"] - 1.4
    assert xyz[:, 0].max() < eye_u + cfg["bias_u"] + cfg["peg_diameter"]/2 + .01
    assert xyz[:, 2].min() >= cfg["beam_z"][0] - .01
    assert xyz[:, 2].max() <= cfg["seat_z"] + cfg["lead_height"] + cfg["grip_band"] + .01
    # Same clamped cantilever profile as design87.flex_fraction. Keep the
    # printable mesh's vertex order, including duplicated STL facet vertices.
    span = cfg["spring_run"] - 4.15
    x = np.clip((root - xyz[:, 1]) / span, 0., 1.)
    fractions = x*x*(3.-x)/2.
    moved = world.copy()
    moved[selected] -= (stroke * fractions)[:, None] * transform[:, 0]
    faces["vertices"] = moved[indices]
    affected = np.any(np.any(moved[indices] != world[indices], axis=2), axis=1)
    points = faces["vertices"][affected].astype(float)
    normals = np.cross(points[:, 1] - points[:, 0], points[:, 2] - points[:, 0])
    normals /= np.maximum(np.linalg.norm(normals, axis=1)[:, None], 1e-15)
    faces["normal"][affected] = normals
    target.write_bytes(raw[:84] + faces.tobytes())
    return dict(unique_vertices=len(world), spring_vertices=len(selected), affected_facets=int(affected.sum()),
                spring_bounds_uvz_mm=[xyz.min(axis=0).round(4).tolist(), xyz.max(axis=0).round(4).tolist()],
                nominal_stroke_mm=round(stroke, 6))


def refine(samples):
    # The peg engages only in the last millimetre. Sample the original straight
    # travel more finely so the viewer interpolates the contact onset correctly.
    refined = []
    for first, last in zip(samples, samples[1:]):
        assert first.keys() == last.keys() and first["morphs"] == last["morphs"]
        refined.append(first)
        for i in range(1, 16):
            pose = dict(first, morphs=dict(first["morphs"]))
            for actor in first:
                if actor != "morphs" and first[actor] != last[actor]:
                    a, b = np.asarray(first[actor]), np.asarray(last[actor])
                    pose[actor] = (a + (b-a) * i / 16).round(9).tolist()
            refined.append(pose)
    return [*refined, samples[-1]]


def apply_spring(guide, out, cfg, deflection, board_matrix, paths):
    # These sections come from the rounded peg on the exported carrier. The
    # first touch occurs below the tip and reverses as the board is removed.
    heights = [entry["board_rise_mm"] for entry in deflection]
    travel = [entry["minus_u_mm"] for entry in deflection]
    assert heights[0] == 0 and np.all(np.diff(heights) > 0) and travel[-1] == 0
    stroke = max(travel)
    assert stroke > 0
    target = out / TARGET
    stats = seated_mesh(out / "models/key-carrier.stl", target, cfg, board_matrix, stroke)
    paths[TARGET] = sha256(target.read_bytes()).hexdigest()
    for module in guide["modules"].values():
        if module["actors"].get("board", {}).get("file") != "board-local.stl":
            continue
        module["actors"]["carrier"]["morphFile"] = TARGET
        for step in module["steps"]:
            if step["title"] in ("Press the OP1 board onto the peg", "Lift the OP1 board off the peg"):
                step["samples"] = refine(step["samples"])
            for pose in step["samples"]:
                board = pose.get("board")
                weight = np.interp(board[11], heights, travel, right=0.) / stroke if board else 0.
                pose.setdefault("morphs", {})["carrier"] = round(weight, 8)
    return stats
