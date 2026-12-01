"""Independent clearance and retention checks against the fitted R85 component meshes."""
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r85-strong-retainer"))
from plate85 import OUT as R85
from routes82 import b, v, transform, hinge, first_contact, populated_module

OUT = HERE / "exports"
CARRIER = OUT / "models/key-carrier.stl"
MOVING = ("cap", "post_bar", "sensor", "electrode", "flat_electrode", "clip_left",
          "clip_right", "connector", "sensor_lead", "gravity_plug")


def intrusion(moving, fixed):
    return max(0., float((moving ^ fixed).volume()))


def check():
    meshes, steps = populated_module(R85)
    rest = steps["Press the lower half of the pad"][0]
    fitted = {name: mesh.transform(transform(rest, name)[:3])
              for name, mesh in meshes.items() if name in rest}
    fixed = b.load(CARRIER)
    pad = b.union([fitted[name] for name in MOVING])
    # During a mouse click the paddle can move without carrying the centre clip.
    # During a wider opening its barrel slot carries the clip around the groove.
    fixed_assembly = b.union([fixed, fitted["hinge_pin"], fitted["pin_clip"],
                              fitted["rod"], fitted["board"], fitted["sockets"],
                              fitted["housing"], fitted["plug"], fitted["op1_wire"]])
    stop = first_contact(lambda angle: intrusion(hinge.rotate(fitted["cap"], angle),
                                                fitted["switch"]) > .001, 4.)
    assert 1.2 < stop < 1.4, stop
    station = np.array([0., b.STATION[1], b.FREE_TOP - .8])
    settings = [(0., 0.), (0., -.16), (0., .16), (.45, -.08), (-.45, .08)]
    press = []
    for roll, side in settings:
        overlaps = []
        for angle in np.linspace(0., stop, 17):
            moving = hinge.rotate(pad, angle).translate(-station).rotate((0., roll, 0.)).translate(station + [side, 0., 0.])
            overlaps.append(intrusion(moving, fixed_assembly))
        press.append(dict(roll_deg=roll, side_mm=side, max_overlap_mm3=max(overlaps)))
    # Opening lifts away from the switch. Hold the real hinge axis and test the
    # board, plug, rod and rigid hardware while moving the dressed paddle.
    lift = []
    fixed_while_open = b.union([fixed, fitted["hinge_pin"], fitted["rod"], fitted["board"],
                                fitted["sockets"], fitted["housing"], fitted["plug"], fitted["op1_wire"]])
    opening_angles = np.linspace(0., 40., 81)
    clip_poses = {}
    for angle in opening_angles:
        # The clip sits around the circular waist, with angular play inside the
        # barrel slot. Verify both direct rotation and a little initial lag.
        clip_poses[angle] = [hinge.rotate(fitted["pin_clip"], -max(0., angle-lag))
                             for lag in (0., 4.)]
    clip_stationary_overlap = max(intrusion(clip, fixed_while_open)
                                  for clips in clip_poses.values() for clip in clips)

    for side in (-.16, 0., .16):
        overlaps = []
        for angle in opening_angles:
            moving = hinge.rotate(pad, -angle).translate([side, 0., 0.])
            overlap = max(intrusion(moving, clip) for clip in clip_poses[angle])
            overlaps.append(max(overlap, intrusion(moving, fixed_while_open)))
        i = int(np.argmax(overlaps))
        lift.append(dict(side_mm=side, worst_angle_deg=i/2., max_overlap_mm3=overlaps[i]))
    # Positive controls: reproduce both the intentional slider lip and the old
    # shoulders catching an opened paddle before crediting their removal.
    old_lip = intrusion(hinge.rotate(pad, -2), fitted["lid"])
    old_shoulder = intrusion(hinge.rotate(pad, -15), fitted["carrier"])
    assert old_lip > .1 and old_shoulder > .05, (old_lip, old_shoulder)
    board = fitted["board"]
    seated = intrusion(board, fixed)
    hold = {}
    for side in (-1, 1):
        bounds = sorted((side*2., side*8.))
        window = b.to_world(b.box(*bounds, 1., 10., 10.8, 13.2))
        feature = fixed ^ window
        hold[str(side)] = [round(intrusion(board.translate([0,0,h]), feature), 5)
                           for h in (0., .10, .50, .90)]
    result = dict(carrier_sha256=v.digest(CARRIER), reference_guide_sha256=v.digest(R85/"assembly-guide.json"),
                  press_stop_deg=stop, press_poses_per_offset=17, press=press,
                  opening_poses_per_offset=81, opening_deg=40, opening=lift,
                  clip_lag_deg=[0,4], clip_vs_fixed_mm3=clip_stationary_overlap,
                  r85_lip_at_two_deg_mm3=old_lip, r85_shoulders_at_15_deg_mm3=old_shoulder,
                  seated_board_overlap_mm3=seated, capture_at_lift_0_010_050_090mm_mm3=hold,
                  physical_fit_verified=False)
    print(result, flush=True)
    assert clip_stationary_overlap < .001, clip_stationary_overlap
    assert max(r["max_overlap_mm3"] for r in press + lift) < .001, (press, lift)
    assert seated < .001 and all(x[0] < .001 and x[2] > .05 and x[3] > .15 for x in hold.values()), (seated,hold)
    v.write(OUT/"motion86.json", result)


if __name__ == "__main__":
    check()
