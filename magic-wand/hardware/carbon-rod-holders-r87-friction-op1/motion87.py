"""Audit the assembly guide against the exported carrier and corrected PCB."""
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r86-sliderless-op1"))
from motion86 import MOVING, b, first_contact, hinge, intrusion, populated_module, transform, v


def test_click(parts):
    paddle = b.union(parts[name] for name in MOVING)
    pin = parts["pin_clip"]
    fixed = b.union(parts[name] for name in ("carrier", "hinge_pin", "rod", "board",
                                              "sockets", "housing", "plug", "op1_wire"))
    angle = first_contact(lambda a: intrusion(hinge.rotate(parts["cap"], a), parts["switch"]) > .001, 4.)
    assert 1.2 < angle < 1.4, angle
    # A thinner or thicker specimen changes the absolute switch height. With
    # a freely pivoting paddle the stop angle changes too. Include that entire
    # extra arc in the collision check instead of assuming the nominal stroke.
    end_angles = {}
    for dz in (-.2, .2):
        body = parts["switch"].translate((0, 0, dz))
        end_angles[dz] = first_contact(lambda a: intrusion(hinge.rotate(parts["cap"], a), body) > .001, 4.)
    assert end_angles[.2] < angle < end_angles[-.2]
    pivot = np.array([0., b.STATION[1], b.FREE_TOP - .8])
    press = []
    for roll, shift in [(0., 0.), (0., -.16), (0., .16), (.45, -.08), (-.45, .08)]:
        worst = 0.
        for a in np.linspace(-.5, end_angles[-.2], 21):
            body = hinge.rotate(paddle, a).translate(-pivot).rotate((0., roll, 0.)).translate(pivot + [shift, 0., 0.])
            worst = max(worst, intrusion(body, fixed), intrusion(body, pin))
        press.append(dict(roll_deg=roll, shift_mm=shift, worst_overlap_mm3=worst))
    opening = []
    for a in np.linspace(0, 40., 81):
        body = hinge.rotate(paddle, -a)
        clips = [hinge.rotate(pin, -max(0., a-lag)) for lag in (0., 4.)]
        worst = max(intrusion(clip, fixed) for clip in clips)
        for side in (-.16, 0., .16):
            shift = body.translate((side, 0., 0.))
            worst = max(worst, intrusion(shift, fixed), *(intrusion(shift, clip) for clip in clips))
        opening.append(worst)
    assert max([r["worst_overlap_mm3"] for r in press] + opening) < .001, (press, max(opening))
    return dict(press_stop_deg=angle, switch_height_variation_stop_deg=end_angles,
                press=press, press_poses=105, opening_degrees=40.,
                opening_samples=81, lateral_offsets_mm=[-.16, 0., .16],
                pin_clip_lag_degrees=[0., 4.], opening_worst_mm3=max(opening))


def test_service(meshes, steps, fixed, design, nominal_stroke):
    # The spring is meant to touch the perimeter of a mounting hole in the
    # laminate. None of the loose plug, solder sockets or housing may rub it.
    names = {
        "Thread the white plug up from below": ("plug",),
        "Turn the plug upright above the holder": ("plug",),
        "Push the board onto the plug": ("plug", "housing", "sockets"),
        "Press the OP1 board onto the peg": ("plug", "housing", "sockets"),
        "Lift the OP1 board off the peg": ("plug", "housing", "sockets"),
        "Pull the board off the plug": ("plug", "housing", "sockets"),
        "Tip the plug so its lead hangs down": ("plug",),
        "Lower the plug back through the opening": ("plug",),
    }
    import design87
    cfg = design["config"]
    spring, _, _, _ = design87.arm_geometry(cfg)
    stationary = fixed - b.to_world(spring)
    arms = {0.: b.to_world(spring)}
    report = {}
    for title, actors in names.items():
        assert title in steps
        result = {}
        for actor in actors:
            checks = []
            for frame in steps[title]:
                if actor not in frame:
                    continue
                stroke = round(frame.get("morphs", {}).get("carrier", 0.) * nominal_stroke, 7)
                if stroke not in arms:
                    arms[stroke] = b.to_world(design87.bend_arm(spring, stroke, cfg))
                body = meshes[actor].transform(transform(frame, actor)[:3])
                overlap = intrusion(body, stationary) + intrusion(body, arms[stroke])
                checks.append((overlap, frame.get("board", [0.] * 12)[11], stroke))
            assert checks, (title, actor)
            worst, rise, stroke = max(checks)
            result[actor] = dict(poses=len(checks), worst_overlap_mm3=worst)
            assert worst < .001, (title, actor, worst, "board rise", rise, "spring deflection", stroke)
        report[title] = result
    return report


def main():
    meshes, steps = populated_module(OUT)
    rest = steps["Press the lower half of the pad"][0]
    fitted = {name: mesh.transform(transform(rest, name)[:3])
              for name, mesh in meshes.items() if name in rest}
    report = dict(carrier_sha256=v.digest(OUT / "models/key-carrier.stl"),
                  guide_sha256=v.digest(OUT / "assembly-guide.json"),
                  board_sha256=v.digest(OUT / "board-local.stl"),
                  sockets_sha256=v.digest(OUT / "sockets-local.stl"),
                  physical_fit_verified=False)
    design = v.read(OUT / "design87.json")
    assert design["carrier_sha256"] == report["carrier_sha256"]
    stroke = v.read(OUT / "assembly-guide.json")["spring_visualization"]["nominal_stroke_mm"]
    report["service"] = test_service(meshes, steps, fitted["carrier"] + fitted["rod"], design, stroke)
    report["click"] = test_click(fitted)
    v.write(OUT / "motion87.json", report)
    print("R87 motion checks passed", report["carrier_sha256"])


if __name__ == "__main__":
    main()
