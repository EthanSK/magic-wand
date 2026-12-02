"""Measure the narrow board edge and animate its integral, sloping snap catch."""
from collections import defaultdict

import numpy as np
import design91 as d
from spring_view87 import TRIANGLE


def fraction(v):
    x = np.clip((d.CATCH_ROOT - v) / (d.CATCH_ROOT - d.CATCH_HEAD), 0.0, 1.0)
    return x * x * (3.0 - x) / 2.0


def profile(thickness):
    catch = d.edge_catch() ^ d.b.box(-7, -2, -8, 3.0, 8.0, 13.0)
    rows = []
    for rise in np.arange(0, 2.51, 0.025):
        # For this straight portion of board the edge is constant at u=-3.20.
        # Consider the two laminate faces AND all bends of the actual surface
        # between them, including the variable-height ramp into the beam.
        bottom = d.SEAT + rise
        intersect = catch ^ d.b.box(-7, 0, -9, 4, bottom, bottom + thickness)
        if intersect.is_empty():
            needed = 0.0
        else:
            pts = intersect.to_mesh().vert_properties[:, :3].astype(float)
            needed = max(0.0, float(np.max((pts[:, 0] + 3.205) / fraction(pts[:, 1]))))
        rows.append((round(float(rise), 4), round(needed, 7)))
    return np.asarray(rows)


def viewer_target():
    path = d.TARGET
    raw = path.read_bytes()
    faces = np.frombuffer(raw[84:], dtype=TRIANGLE).copy()
    points, idx = np.unique(
        faces["vertices"].reshape(-1, 3), axis=0, return_inverse=True
    )
    idx = idx.reshape(-1, 3)
    transform = np.asarray(d.b.board_matrix())
    local = (points - transform[:, 3]) @ transform[:, :3]
    # Cut the triangle adjacency at the fixed root. Only the connected finger
    # moves; identical Z heights on the nearby PCB seat do not select its mesh.
    free = local[:, 1] < d.CATCH_ROOT - 1e-4
    adj = defaultdict(set)
    for face in idx[np.any(free[idx], axis=1)]:
        vv = face[free[face]]
        for i in vv:
            adj[i].update(vv)
    todo = [
        int(np.argmin(np.linalg.norm(local - [-2.92, d.CATCH_HEAD, 11.52], axis=1)))
    ]
    reached = set()
    while todo:
        i = todo.pop()
        if i not in reached:
            reached.add(i)
            todo.extend(adj[i] - reached)
    ids = np.asarray(sorted(reached))
    coords = local[ids]
    assert (
        len(ids) > 10
        and coords[:, 0].min() > -5.1
        and coords[:, 1].min() > -7
        and coords[:, 2].min() > 8.5
    ), coords.min(axis=0)
    pts = points.copy()
    pts[ids] -= (d.CATCH_MOTION * fraction(coords[:, 1]))[:, None] * transform[:, 0]
    faces["vertices"] = pts[idx]
    changed = np.any(np.any(pts[idx] != points[idx], axis=2), axis=1)
    triangles = faces["vertices"][changed].astype(float)
    vector = np.cross(
        triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]
    )
    faces["normal"][changed] = vector / np.maximum(
        np.linalg.norm(vector, axis=1)[:, None], 1e-15
    )
    target = d.MODELS / "key-carrier-release.stl"
    target.write_bytes(raw[:84] + faces.tobytes())
    return target


def apply(guide):
    target = viewer_target()
    curve = profile(0.80)
    for module in guide["modules"].values():
        if "op1_barrels" not in module["actors"]:
            continue
        module["actors"]["carrier"]["morphFile"] = "models/" + target.name
        for step in module["steps"]:
            for frame in step["samples"]:
                if "board" in frame:
                    rise = frame["board"][11] - d.SEAT
                    motion = np.interp(rise, curve[:, 0], curve[:, 1], right=0.0)
                    frame.setdefault("morphs", {})["carrier"] = round(
                        float(motion) / d.CATCH_MOTION, 7
                    )
