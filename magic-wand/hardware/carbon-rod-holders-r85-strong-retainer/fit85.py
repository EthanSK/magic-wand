"""Locate the running clearance and check the latch and click through the slider's fore/aft play."""
from pathlib import Path
from itertools import product
import numpy as np
from plate85 import OUT
import design85 as d
import routes82 as prior
from assembly82 import lifted_corners

b, v = d.b, prior.v


def new_rail_overlap_material():
    stands = b.to_world(d.h69._mirror_u(d.post())) + b.to_world(d.land())
    return b.union(
        piece
        for piece in (stands - b.load(d.R82_LID)).decompose()
        if piece.volume() > 0.002
    )


def nearest_added_surface():
    added = d.frame(new_rail_overlap_material())
    fixed = d.frame(b.load(OUT / d.CARRIER))
    _, steps = prior.populated_module(OUT)
    model = np.array(b.board_matrix())[:, :3]
    choices = []
    for index, s in enumerate(steps["Fit the OP1 retainer"]):
        shift = model.T @ np.array(s["lid"]).reshape(3, 4)[:, 3]
        for sideways in (-0.2, 0.0, 0.34):
            at = shift + np.array([sideways, 0.0, 0.0])
            gap = added.translate(at).min_gap(fixed, 3)
            choices.append((gap, index, at))
    nominal = min((r for r in choices if abs(r[2][1]) < 0.001), key=lambda r: r[0])
    gap, index, offset = min(choices, key=lambda row: row[0])
    # Divide the measured region on the moving retainer, not the fixed part:
    # this identifies the feature that generated this actual limiting distance.
    target = added.translate(offset)
    lo, hi = np.array(target.bounding_box()).reshape(2, 3)
    for _ in range(27):
        axis = int(np.argmax(hi - lo))
        mid = (lo[axis] + hi[axis]) / 2
        upper = hi.copy()
        upper[axis] = mid
        piece = target ^ b.box(
            *(n for i in range(3) for n in (lo[i] - 0.00001, upper[i] + 0.00001))
        )
        if not piece.is_empty() and piece.min_gap(fixed, 3) < gap + 0.00002:
            hi = upper
        else:
            lo[axis] = mid
    return dict(
        clearance_mm=round(gap, 5),
        nominal_latch_clearance_mm=round(nominal[0], 5),
        slide_pose=index,
        slide_offset_board_mm=offset.round(5).tolist(),
        located_moving_xyz_board_frame=[
            (lo - offset).round(3).tolist(),
            (hi - offset).round(3).tolist(),
        ],
        located_world_board_frame=[lo.round(3).tolist(), hi.round(3).tolist()],
    )


def main():
    mesh, steps = prior.populated_module(OUT)
    rest = steps["Press the lower half of the pad"][0]
    fitted = {
        k: s.transform(prior.transform(rest, k)[:3])
        for k, s in mesh.items()
        if k in rest
    }
    keeper, paddle, carrier, board = (
        fitted[n] for n in ("lid", "cap", "carrier", "board")
    )
    uv = np.asarray(b.board_matrix())[:, :3]
    u, vaxis = uv[:, 0], uv[:, 1]

    def first(direction):
        return prior.first_contact(
            lambda t: (keeper.translate(vaxis * direction * t) ^ carrier).volume()
            > 0.000001,
            0.8,
        )

    forward, back = first(1), first(-1)
    assert 0.105 < forward < 0.145 and 0 < back < 0.5, (forward, back)
    # The inward run ends at the two arm tips. This slight intentional probe past
    # the limit identifies whether the tips or the new overlap actually stops it.
    touch = keeper.translate(vaxis * (forward + 0.012)) ^ carrier
    touch_bounds = [
        np.array(d.frame(section).bounding_box()).round(3).tolist()
        for section in touch.decompose()
        if section.volume() > 1e-7
    ]
    assert touch_bounds and all(q[1] > 7.9 for q in touch_bounds), touch_bounds
    rear = keeper.translate(-vaxis * (back + 0.012)) ^ carrier
    rear_bounds = [
        np.array(d.frame(s).bounding_box()).round(3).tolist()
        for s in rear.decompose()
        if s.volume() > 1e-7
    ]
    stop = prior.first_contact(
        lambda a: (prior.hinge.rotate(paddle, a) ^ fitted["switch"]).volume() > 0.001,
        4.0,
    )
    limits = [-0.20, 0.34]
    bounds = np.asarray(keeper.bounding_box()).reshape(2, 3)
    box = b.box(*(n for i in range(3) for n in (bounds[0, i] - 3, bounds[1, i] + 3)))
    parts = (
        "cap",
        "post_bar",
        "clip_left",
        "clip_right",
        "sensor",
        "electrode",
        "connector",
        "gravity_plug",
        "sensor_lead",
        "flat_electrode",
    )
    filled = b.union(fitted[n] ^ box for n in parts)
    operating = list(prior.operating_poses(filled, stop, limits))
    nominal_v = float(np.dot(prior.transform(rest, "lid")[:3, 3], vaxis))
    inserted = max(
        np.dot(prior.transform(s, "lid")[:3, 3], vaxis)
        for s in steps["Fit the OP1 retainer"]
    )
    assert abs(inserted - forward) < 0.002, (inserted, forward)
    rows = []
    for position in np.linspace(-back + 0.0001, forward - 0.0001, 7):
        moved = keeper.translate(vaxis * position)
        least = min(float(p.min_gap(moved, 3)) for _, _, p in operating)
        catches = lifted_corners(paddle, moved, limits)
        lifted = [
            float((moved.translate(u * s + [0, 0, 0.30]) ^ carrier).volume())
            for s in limits
        ]
        pcb = [
            (moved ^ board).volume(),
            (moved ^ board.translate((0, 0, 0.35))).volume(),
        ]
        rows.append(
            dict(
                v_mm=round(float(position), 5),
                centre_corner_gap_mm=round(least, 5),
                upward_catches_deg=[r["stop_deg"] for r in catches],
                rail_capture_at_0_30_lift_mm3=lifted,
                board_seat_and_lift_overlap_mm3=pcb,
            )
        )
        assert least > 0.05 and min(lifted) > 1 and pcb[0] < 0.01 and pcb[1] > 1, (
            position,
            least,
            lifted,
            pcb,
        )
    report = dict(
        assembly_guide_sha256=v.digest(OUT / "assembly-guide.json"),
        back_to_latch_contact_mm=back,
        forward_to_tip_stop_mm=forward,
        inward_stop_contacts_board_xyz=touch_bounds,
        outward_latch_contacts_board_xyz=rear_bounds,
        guide_seated_v_offset_mm=round(nominal_v, 5),
        guide_fully_inserted_v_offset_mm=round(float(inserted), 5),
        nearby_surfaces=nearest_added_surface(),
        play_checks=rows,
        physical_fit_verified=False,
    )
    v.write(OUT / "seated-fit.json", report)
    print(
        "End play and minimum clearance location",
        back,
        forward,
        report["nearby_surfaces"],
        flush=True,
    )


if __name__ == "__main__":
    main()
