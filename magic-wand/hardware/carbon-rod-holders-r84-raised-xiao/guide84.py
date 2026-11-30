"""Compose the raised XIAO and its connected wire route into the current complete wand guide. — GPT-6.2 Astra"""
from copy import deepcopy
from os.path import relpath
from pathlib import Path
import json
import sys

import numpy as np

import design84 as d
from plate84 import digest, read, write
from service84 import boardmat, branch_paths, poses


UPSTREAM = d.r83.OUT / "assembly-guide.json"
GUIDE = d.OUT / "assembly-guide.json"


def rebase(module):
    for actor in module["actors"].values():
        for field in ("file", "morphFile"):
            if field in actor:
                actor[field] = relpath((UPSTREAM.parent / actor[field]).resolve(strict=True), d.OUT)


def translate(y=0.0, z=0.0):
    mat = np.eye(4)[:3].copy()
    mat[:, 3] = (0.0, y, z)
    return mat.ravel().tolist()


def wire_mesh(centres):
    """Create the same ordered cross-sections for both ends of every displayed bend. — GPT-6.2 Astra"""
    tangent = np.gradient(centres, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    normal = np.cross(tangent, [0.44, 0.80, -0.40])
    assert np.min(np.linalg.norm(normal, axis=1)) > 0.2
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    other = np.cross(tangent, normal)
    angle = np.arange(8) * np.pi / 4
    vertices = centres[:, None] + 0.5 * (
        np.cos(angle)[None, :, None] * normal[:, None] + np.sin(angle)[None, :, None] * other[:, None]
    )
    return vertices.reshape(-1, 3)


def wire_motion(actors):
    positions = [branch_paths(boardmat(y, z, a), sy) for y, z, a, sy in poses]
    weight_frames = [{} for _ in poses]
    for n, name in enumerate(positions[0]):
        actor = "battery_branch_" + str(n + 1)
        samples = np.array([wire_mesh(row[name]) for row in positions])
        count = len(samples[0]) // 8
        faces = []
        for ring in range(count - 1):
            for i in range(8):
                lo = ring * 8 + i
                nxt = ring * 8 + (i + 1) % 8
                faces.extend([[lo, nxt, nxt + 8], [lo, nxt + 8, lo + 8]])
        for i in range(1, 7):
            faces.extend([[0, i + 1, i], [(count - 1) * 8, (count - 1) * 8 + i, (count - 1) * 8 + i + 1]])
        chosen = [0, len(poses) - 1]
        while True:
            best = (0.0, None)
            for lo, hi in zip(chosen, chosen[1:]):
                delta = np.linspace(0, 1, hi - lo + 1)[:, None, None]
                errors = np.linalg.norm(
                    samples[lo : hi + 1] - ((1 - delta) * samples[lo] + delta * samples[hi]), axis=2
                )
                wi = int(np.unravel_index(np.argmax(errors), errors.shape)[0])
                if np.max(errors) > best[0]:
                    best = float(np.max(errors)), lo + wi
            if best[0] <= 0.012:
                break
            chosen = sorted([*chosen, best[1]])
        actors[actor] = dict(
            label="Example battery lead " + str(n + 1),
            color="#b9634d",
            geometry=dict(vertices=samples[0].round(5).tolist(), faces=faces),
            morphGeometries=[dict(vertices=samples[i].round(5).tolist()) for i in chosen[1:]],
        )
        for index in range(len(poses)):
            hi = int(np.clip(np.searchsorted(chosen, index), 1, len(chosen) - 1))
            u = (index - chosen[hi - 1]) / (chosen[hi] - chosen[hi - 1])
            weights = np.zeros(len(chosen))
            weights[hi - 1], weights[hi] = 1 - u, u
            weight_frames[index][actor] = weights[1:].round(8).tolist()
    return weight_frames


def mesh_file(name, shape):
    path = d.OUT / "guide" / name
    path.parent.mkdir(exist_ok=True)
    d.h.mesh(shape).export(path)
    return relpath(path, d.OUT)


def build():
    guide = read(UPSTREAM)
    for module in guide["modules"].values():
        rebase(module)
    mod = guide["modules"]["xiao"]
    actors = mod["actors"]
    actors["holder"]["file"] = d.HOLDER + "-assembly.stl"
    actors["battery_wiring"].update(
        label="Wrapped lower wires (example)", file=mesh_file("wrapped-lower-wires.stl", d._sleeve(True))
    )
    wire_weights = wire_motion(actors)
    fixed = deepcopy(mod["steps"][0]["samples"][0])

    def pose_sample(base, index):
        y, z, a, sy = poses[index]
        sample = deepcopy(base)
        board = boardmat(y, z, a).flatten().round(8).tolist()
        for key in actors:
            if key == "board" or key.startswith("board_") or key == "top_wiring":
                sample[key] = board
        sample["battery_wiring"] = translate(sy, d.LIFT - 0.40)
        for key, weights in wire_weights[index].items():
            sample[key] = translate()
            sample.setdefault("morphs", {})[key] = weights
        sample["keeper"][11] += d.LIFT
        return sample

    count = len(poses)
    load = [pose_sample(fixed, i) for i in range(count)]
    for step in mod["steps"]:
        if step["title"] == "Lay In the Board":
            step["samples"] = load
            step.pop("checks", None)
            step[
                "caption"
            ] = "Hold the USB end slightly lower. Guide the wrapped wires in through the open back, beside the rod. Slide the board forward and lower it onto the corner seats."
        elif step["title"] == "Lift the Board Out":
            step["samples"] = list(reversed(load))
            step.pop("checks", None)
            step[
                "caption"
            ] = "Lift the back of the board slightly. Slide the board and its wires out together through the open back."
        else:
            step["samples"] = [pose_sample(frame, count - 1) for frame in step["samples"]]
    latch = guide["modules"]["xiao_latch"]
    section = d.h.box(-0.45, 0.45, -7.5, 3.8, 8.0 + d.LIFT, 13.5 + d.LIFT)
    body = d.h.h22.read(d.OUT / (d.HOLDER + "-assembly.stl"))
    latch["actors"]["holder"]["file"] = mesh_file("holder-latch-section.stl", body ^ section)
    for step in latch["steps"]:
        for frame in step["samples"]:
            frame["keeper"][11] += d.LIFT
    guide["revision"] = "R84"
    guide["physical_fit_verified"] = False
    old = read(UPSTREAM)
    for name, mod in old["modules"].items():
        if name not in ("xiao", "xiao_latch"):
            rebase(mod)
            assert guide["modules"][name] == mod, name
    assets = {
        record[field]
        for mod in guide["modules"].values()
        for record in mod["actors"].values()
        for field in ("file", "morphFile")
        if field in record
    }
    guide["sources"] = dict(
        upstream_guide_sha256=digest(UPSTREAM),
        generator_sha256=digest(__file__),
        service_sha256=digest(d.HERE / "service84.py"),
        design_sha256=digest(d.HERE / "design84.py"),
        meshes_sha256={f: digest(d.OUT / f) for f in sorted(assets)},
    )
    GUIDE.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    return GUIDE


if __name__ == "__main__":
    path = build()
    if "--current" in sys.argv:
        from guide76 import register_assembly

        report = read(d.OUT / "review.json")
        assert report["assembly_guide_sha256"] == digest(path) and report["print_trial_qualified"]
        register_assembly(path, "r84", "R84 · Raised XIAO holder", make_current=True, group_keys=True)
