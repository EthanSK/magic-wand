"""Build the R100 guide from fitted assembly-frame meshes and checked motion datums.

The guide reads the measured pivot, travel and export names from the R100 CAD
checks. Distances are mm, angles degrees. Slider withdrawal is along +X.
Run after the final meshes and their click/open travel checks are available.
"""
import argparse
import hashlib
import json
import math
from os.path import relpath
from pathlib import Path
import struct

import numpy as np

LABEL = "R100 · raised touch paddle"
INSERT = "Slide in the paddle stop"
REMOVE = "Pull out the paddle stop"
SWING = "Lift and lower the paddle"
PRESS = "Press and release the touch pad"
OLD_PRESS = "Press the lower half of the pad"
SLIDER = "paddle_stop"
# The paddle mesh itself is already in its new assembled position. These older
# components need the datum shift applied on the world side of their local poses.
BOARD_PARTS = {
    "sensor", "electrode", "flat_electrode", "connector", "gravity_plug",
    "sensor_lead", "post_bar", "clip_left", "clip_right",
}
MOVED = BOARD_PARTS | {"hinge_pin", "pin_clip"}
IDENTITY = [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.]


def build(exports, hardware, data):
    base = hardware / "carbon-rod-holders-r95-op1-seat/exports"
    xiao = hardware / "carbon-rod-holders-r99-xiao-right-ground-relief/exports"
    post = hardware / "carbon-rod-holders-r96-op1-click/exports/models/OP1_Connector_End_Post.stl"
    guide = read_json(base / "assembly-guide.json")
    modules = guide["modules"]
    modules["xiao"] = read_json(xiao / "assembly-guide.json")["modules"]["xiao"]
    geometry = data["meshes"]
    replaced = {"cap": geometry["paddle"], "carrier": geometry["carrier"]}
    released = geometry["carrier_release"]
    press = np.asarray(data["press_angle_and_plunger_drop_mm"], dtype=float)
    assert press.ndim == 2 and press.shape[1] == 2 and len(press) >= 2
    assert np.isfinite(press).all() and (press[0] == [0, 0]).all()
    assert (np.diff(press[:, 0]) > 0).all() and (np.diff(press[:, 1]) >= 0).all() and press[-1, 1] > 0
    assert 0 < data["open_deg"] < 90 and 0 < press[-1, 0] < 10
    assert data["slider_withdrawal_x_mm"] > 0 and data["shift_y_mm"] > 0
    assert len(data["pivot_yz_mm"]) == 2 and np.isfinite(data["pivot_yz_mm"]).all()

    for name, module in modules.items():
        for actor, record in module["actors"].items():
            for field in ("file", "morphFile"):
                if field not in record:
                    continue
                old_path = (xiao if name == "xiao" else base) / record[field]
                path = old_path
                if field == "file" and actor in replaced:
                    path = exports / replaced[actor]
                elif field == "morphFile" and actor == "carrier":
                    path = exports / released
                elif field == "file" and actor == "connector_locator":
                    path = post
                record[field] = relpath(path.resolve(strict=True), exports)

        if "carrier" in module["actors"]:
            module["status"] = LABEL
            for mark in module.get("annotations", []):
                if mark["actor"] == "connector_locator":
                    # Annotation coordinates are local to the actor, in the assembly-
                    # frame STL. Anchor the arrow on R96's actual shortened post top.
                    mark["point"] = post_top_anchor(post)
                    mark["title"] = "Short connector-end post · 4.70 mm"
        if name in ("dfr", "pin_hinge"):
            prepare_hinge(module, data, press, service=name == "pin_hinge")
        if name == "key":
            # completeKeys adopts these bounds for the new, longer full assembly.
            module["frameBounds"][1][1] += data["shift_y_mm"]
            if "socket_shields" in data:
                module["note"] += (" Guide the lower-right socket under its brow. The two upper "
                                   "sockets fit behind their side lips. Keep the solder and tape "
                                   "inside the shield when seating each socket.")

    # The full-rod viewer locates the installed key assembly by the final click
    # step. The XIAO module here is the already released R99 board and R83 keeper.
    mount = next(m for m in modules["whole"]["rodMounts"] if m["id"] == "keys")
    assert mount["lastStep"] == OLD_PRESS
    mount["lastStep"] = PRESS
    modules["finger_rest"]["note"] = data["finger_rest_caption"]
    modules["finger_rest"]["steps"][0]["caption"] = data["finger_rest_caption"]
    guide.update(revision="R100", physical_fit_verified=False)
    guide["print_components"]["keys"] = data["printed_parts"]
    guide["optional_components"]["note"] = (
        "Reuse the two OP1 board posts. The kit supplies a standard hinge pin, a centre clip "
        "and one spare, the touch-board post bar and both flat board clips."
    )
    verify(guide, exports, data["slider_withdrawal_x_mm"])
    files = {rec[field] for m in modules.values() for rec in m["actors"].values()
             for field in ("file", "morphFile") if field in rec}
    guide["sources"] = {
        "r95_guide_sha256": digest(base / "assembly-guide.json"),
        "r99_xiao_guide_sha256": digest(xiao / "assembly-guide.json"),
        "meshes_sha256": {f: digest(exports / f) for f in sorted(files)},
    }
    return guide


def measured_inputs(exports, *, require_all_checks=True):
    """Read the author's measured stop and plunger travel, not the earlier estimated stroke."""
    checks = read_json(exports / "author-checks.json")
    facts = read_json(exports / "raised100.json")
    assert checks["facts"] == {k: v for k, v in facts.items() if k != "written"}
    if require_all_checks and (not checks["passes"] or checks["failed"]):
        raise ValueError("R100 author checks incomplete: " + ", ".join(checks["failed"]))
    viewer, stroke = facts["viewer"], checks["press"]
    guide_data = facts["guide"]
    assert guide_data["bar"]["start_offset_mm"] == [checks["bar_way_in"]["travel_mm"], 0, 0]
    assert guide_data["paddle_turns"]["about_the_line_yz_mm"] == facts["pivot_yz_mm"]
    assert set(guide_data["r95_guide_meshes_reused_moved_by_mm"]) == MOVED
    assert all(offset == viewer["move_mm"] for offset in guide_data["r95_guide_meshes_reused_moved_by_mm"].values())
    shields = facts["terminal_bumps"]["keys"]
    assert set(shields) == {"2", "3", "4"}
    assert set(viewer["actors_moved_by_shift"]) == MOVED
    assert viewer["move_mm"] == [0, facts["shift_mm"], 0]
    assert viewer["paddle_turns_about_yz_mm"] == facts["pivot_yz_mm"]
    rows = [[r["deg"], r["plunger_pushed_mm"]] for r in stroke["rows"]]
    assert rows[-1] == [stroke["stop_deg"], stroke["plunger_pushed_at_stop_mm"]]
    # A deliberately open paddle is shown at 49 degrees, the last tested
    # three-degree sweep sample with at least a further three-degree margin.
    # Measure this from the contact result if the checked range changes.
    stop_deg = checks["open_without_bar"]["first_contact"]["deg"]
    open_deg = stop_deg - 6
    assert 0 < open_deg < stop_deg
    stop_name = viewer["new_actor"]
    stop_file = stop_name + "-assembly.stl"
    meshes = dict(carrier=viewer["holder_file"], carrier_release=viewer["bent_catch_file"],
                  paddle=viewer["paddle_file"], slider=stop_file)
    assert set(meshes.values()) <= set(facts["written"])
    box = facts["written"][stop_file]["box_mm"]
    grip = [box[3] - 1, (box[1] + box[4]) / 2, box[5]]
    assert facts["finger_rest"]["on"]
    return dict(
        socket_shields=sorted(shields), meshes={actor: "models/" + name for actor, name in meshes.items()},
        press_angle_and_plunger_drop_mm=rows, open_deg=open_deg,
        slider_withdrawal_x_mm=checks["bar_way_in"]["travel_mm"], shift_y_mm=facts["shift_mm"],
        pivot_yz_mm=facts["pivot_yz_mm"], slider_grip_xyz_mm=grip,
        finger_rest_caption="The battery supports a fingertip on one side. The short, "
                            "rounded pad behind the upper key gives the other hand a place to rest.",
        printed_parts=["Key_Carrier", "Touch_Paddle", stop_name, "Hinge_Pin", "Pin_Clip",
                       "Pin_Clip_Spare", "DFR_Post_Bar", "DFR_Clip_Left", "DFR_Clip_Right"],
    )


def prepare_hinge(module, data, press, service):
    shift = data["shift_y_mm"]
    module["actors"]["cap"]["label"] = "Touch paddle"
    module["actors"][SLIDER] = {"file": data["meshes"]["slider"], "color": "#68ac89",
                                 "label": "Slide-in paddle stop"}
    module["note"] = ("Keep the two OP1 posts in place. Slide the stop in from the right "
                      "with the paddle lowered. Pull it out before lifting the paddle.")
    module["frameBounds"][1][1] += shift
    original = module["steps"]
    for step in original:
        if step["title"] in (SWING, OLD_PRESS):
            continue  # R95 travel used the old pivot and lever length.
        for frame in step["samples"]:
            for actor in MOVED.intersection(frame):
                frame[actor] = translated(frame[actor], y=shift)
            if "cap" in frame:
                assert np.allclose(np.asarray(frame["cap"]).reshape(3, 4)[:, :3], np.eye(3))
    pin_step = next(i for i, step in enumerate(original) if step["title"] == "Press in the pin clip")
    assert [s["title"] for s in original[pin_step + 1:pin_step + 3]] == [SWING, OLD_PRESS]
    rest = original[pin_step]["samples"][-1]
    latched = {**rest, SLIDER: IDENTITY}
    module["steps"] = [
        *original[:pin_step + 1],
        slider_step(rest, data["slider_withdrawal_x_mm"], withdraw=False),
        hinge_step(latched, data, press, opening=False),
    ]
    if service:
        module["steps"].extend([
            slider_step(rest, data["slider_withdrawal_x_mm"], withdraw=True),
            hinge_step(rest, data, press, opening=True),
            *original[pin_step + 3:],
        ])
    module["annotations"].append({
        "actor": SLIDER, "point": data["slider_grip_xyz_mm"], "side": "right",
        "step": INSERT, "title": "Paddle stop grip",
    })


def hinge_step(rest, data, press, opening):
    # Ethan wants the switch to click with the stop in, and the paddle to open
    # deliberately with it out. The two OP1 posts and the switch body stay put.
    assert (SLIDER not in rest) == opening
    frames = []
    for index in range(41):
        phase = math.sin(math.pi * index / 40) ** 2
        if index in (0, 40):
            frames.append(dict(rest))
            continue
        angle = -data["open_deg"] * phase if opening else press[-1, 0] * phase
        transform = hinge_rotation(angle, data["pivot_yz_mm"])
        frame = dict(rest)
        for actor in BOARD_PARTS | {"cap", "pin_clip"}:
            pose = np.asarray(rest[actor]).reshape(3, 4)
            rotated = transform[:, :3] @ pose
            rotated[:, 3] += transform[:, 3]
            frame[actor] = rotated.round(9).ravel().tolist()
        if not opening:
            drop = float(np.interp(angle, press[:, 0], press[:, 1]))
            frame["plunger"] = translated(rest["plunger"], z=-drop)
        frames.append(frame)
    return {
        "title": SWING if opening else PRESS, "duration": 3,
        "caption": ("With the stop out, raise the front of the paddle and lower it again. "
                    "The OP1 board stays on both posts." if opening else
                    "Press the gold touch face and release it. The paddle presses the OP1 button "
                    "while the stop stays in its guides."),
        "samples": frames,
    }


def slider_step(rest, travel, withdraw):
    # A rigid pose depicts the bar's straight path. Spring deflection at its tip
    # is a property of the printed part, independent of the direction of travel.
    frames = []
    for i in range(31):
        x = travel * ((i if withdraw else 30 - i) / 30)
        frames.append({**rest, SLIDER: translated(IDENTITY, x=x)})
    return {
        "title": REMOVE if withdraw else INSERT,
        "caption": ("Pull the grip straight out to the right until the stop clears both guides."
                    if withdraw else "Lower the paddle. Push the stop in from the right through both "
                    "guides and the openings beneath the paddle."),
        "duration": 2, "samples": frames,
    }


def hinge_rotation(degrees, pivot_yz):
    angle = math.radians(degrees)
    c, s = math.cos(angle), math.sin(angle)
    rotation = np.array([[1., 0., 0.], [0., c, -s], [0., s, c]])
    pivot = np.array([0., *pivot_yz])
    return np.column_stack((rotation, pivot - rotation @ pivot))


def translated(matrix, *, x=0., y=0., z=0.):
    result = list(matrix)
    for i, offset in ((3, x), (7, y), (11, z)):
        result[i] += offset
    return result


def verify(guide, exports, travel):
    for module in guide["modules"].values():
        actors = module["actors"]
        for actor in actors.values():
            for key in ("file", "morphFile"):
                if key in actor and not (exports / actor[key]).is_file():
                    raise FileNotFoundError(exports / actor[key])
        for step in module["steps"]:
            for pose in step["samples"]:
                for name, values in pose.items():
                    if name == "morphs":
                        for target, weight in values.items():
                            assert target in actors and ("morphFile" in actors[target] or "morphGeometries" in actors[target])
                            assert np.isfinite(weight).all()
                    else:
                        assert name in actors and len(values) == 12 and all(map(math.isfinite, values)), (step["title"], name)
        for mark in module.get("annotations", []):
            assert mark["actor"] in actors and np.isfinite(mark["point"]).all()
            assert not mark.get("step") or any(mark["step"] == s["title"] for s in module["steps"])
    module = guide["modules"]["pin_hinge"]
    carrier = module["actors"]["carrier"]
    assert stl_count(exports / carrier["file"]) == stl_count(exports / carrier["morphFile"])
    steps = {s["title"]: s["samples"] for s in module["steps"]}
    assert steps[INSERT][-1] == steps[PRESS][0] == steps[PRESS][-1] == steps[REMOVE][0]
    assert steps[SWING][0] == steps[SWING][-1] and all(SLIDER not in f for f in steps[SWING])
    for name, direction in ((INSERT, -1), (REMOVE, 1)):
        x = [pose[SLIDER][3] for pose in steps[name]]
        assert min(x) == 0 and max(x) == travel and (direction * np.diff(x) > 0).all()
    for title in (PRESS, SWING):
        frames = steps[title]
        stationary = {"carrier", "housing", "switch", "board", "hinge_pin", "rounded_locator", "connector_locator"}
        stationary |= {SLIDER} if title == PRESS else {"plunger"}
        for name in stationary:
            assert all(f[name] == frames[0][name] for f in frames)
        assert frames[20]["cap"] != frames[0]["cap"]
    assert steps[PRESS][20]["plunger"][11] < steps[PRESS][0]["plunger"][11]
    assert guide["modules"]["dfr"]["steps"][-1]["title"] == PRESS


def post_top_anchor(path):
    dtype = np.dtype([("normal", "<f4", 3), ("vertices", "<f4", (3, 3)), ("attribute", "<u2")])
    vertices = np.fromfile(path, dtype=dtype, offset=84)["vertices"].reshape(-1, 3)
    top = vertices[np.isclose(vertices[:, 2], vertices[:, 2].max(), atol=0.0001)]
    return np.unique(top, axis=0).astype(float).mean(axis=0).round(5).tolist()


def stl_count(path):
    with path.open("rb") as stream:
        stream.seek(80)
        count, = struct.unpack("<I", stream.read(4))
    assert path.stat().st_size == 84 + count * 50
    return count


def read_json(path):
    return json.loads(path.read_text())


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


if __name__ == "__main__":
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--register", action="store_true")
    args = parser.parse_args()
    exports = here / "exports"
    guide = build(exports, here.parent, measured_inputs(exports))
    guide["sources"]["r100_sha256"] = {p: digest(here / p) for p in (
        "design100.py", "check100.py", "exports/raised100.json", "exports/author-checks.json",
    )}
    target = exports / "assembly-guide.json"
    target.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    if args.register:
        import sys
        sys.path.insert(0, str(here.parent / "carbon-rod-holders/assembly"))
        from register_assembly import register_assembly
        register_assembly(target, "r100", LABEL, make_current=True, group_keys=True)
