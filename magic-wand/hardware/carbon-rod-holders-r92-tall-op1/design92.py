"""R92 removable upright-printed OP1 locating posts, in the existing board frame (mm)."""
import sys
from pathlib import Path

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MODELS = OUT / "models"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r91-dual-op1"))
import design91 as base

b = base.b
EYES = base.EYES
SEAT = base.SEAT
R = base.DIAMETER / 2
HEIGHTS = (6.4, 3.0)
NAMES = ("OP1_Rounded_End_Post", "OP1_Connector_End_Post")
# Orient spring roots towards already-deposited layers on the rear-down carrier.
T = np.array([0.89, -0.456])
T /= np.linalg.norm(T)
N = np.array([-T[1], T[0]])
ROOT = -7.7
LATCH_TRAVEL = 0.48
CARRIER = "Key_Carrier"
ROOF = 6.70
CLIP_Z = 5.38
CLIP_T = 1.20
GROOVE_R = 1.32
BUTTON_R = 1.73
BUTTON_Z = 4.55
STEM_R = 1.66
SEAM_FLATS = (2.08, 1.78)
POST_LEAD = 0.44


def cylinder(lo, hi, radius, end=None):
    return mf.Manifold.cylinder(
        hi - lo, radius, radius if end is None else end, 96
    ).translate((0, 0, lo))


def keyed(lo, hi, radius, flat):
    return cylinder(lo, hi, radius) - b.box(-3, 3, flat, 4, lo - 0.1, hi + 0.1)


def post(index):
    # Both board holes use the original 4.70 mm gauge. A tapered entry, short
    # root relief and recessed connector-facing seam keep the locating arcs clean.
    h = HEIGHTS[index]
    shoulder = SEAT - 0.64
    shaft = keyed(ROOF - 0.025, shoulder + 0.1, STEM_R, 1.15)
    shoulder_cone = cylinder(shoulder, SEAT, STEM_R, R - 0.17)
    lower = cylinder(SEAT, SEAT + 0.36, R - 0.17, R)
    band = cylinder(SEAT + 0.36, SEAT + h - POST_LEAD, R)
    lead = cylinder(SEAT + h - POST_LEAD, SEAT + h, R, R - 0.38)
    # A flat would give the slicer two convex corners on the working rim.
    # The shallow V supplies one concave seam inside the nominal circle.
    flat = SEAM_FLATS[index]
    notch = b.prism_xy(
        [(-0.72, 3), (-0.64, flat), (0, flat - 0.23), (0.64, flat), (0.72, 3)],
        shoulder - 0.02,
        SEAT + h + 0.1,
    )
    relief = b.box(-3, 3, flat, 4, shoulder - 0.02, SEAT + h + 0.1)
    head = (shoulder_cone + lower + band + lead) - notch - relief
    # This button and the integral finger keep the post in the fixed holder even with the PCB
    # and paddle removed. The broad end starts the upright print on its own brim.
    button = cylinder(BUTTON_Z, CLIP_Z - 0.28, 1.20, BUTTON_R)
    button += cylinder(CLIP_Z - 0.28, CLIP_Z - 0.10, BUTTON_R)
    button -= b.box(-3, 3, 1.15, 4, BUTTON_Z - 0.1, ROOF)
    neck = cylinder(CLIP_Z - 0.12, ROOF, GROOVE_R)
    # The D-shaped journal keeps the seam relief facing the plastic header.
    # The wider flange lands on a flat shoulder just below the board surface.
    flange = cylinder(SEAT - 0.38, SEAT - 0.14, 2.49) - notch - relief
    return (button + neck + shaft + head + flange).translate((*EYES[index], 0))


def lane(index, points, low, high):
    poly = [np.asarray(EYES[index]) + t * T + n * N for t, n in points]
    return mf.CrossSection([poly]).extrude(high - low).translate((0, 0, low))


def arm(index):
    # A single finger on the fixed carrier snaps behind each button. The simple
    # naked post drops in from above; the hood and PCB never hold the post in.
    return lane(
        index,
        [
            (ROOT - 1.0, -2.99),
            (2.1, -2.99),
            (2.40, -2.65),
            (2.32, -1.94),
            (0.94, -1.84),
            (0.65, -1.38),
            (-0.65, -1.38),
            (-1.32, -1.87),
            (ROOT - 1.0, -1.87),
        ],
        CLIP_Z,
        CLIP_Z + CLIP_T,
    )


def anchor(index):
    body = lane(
        index,
        [
            (ROOT - 1.4, -3.45),
            (ROOT + 0.04, -3.45),
            (ROOT + 0.04, -1.47),
            (ROOT - 1.4, -1.47),
        ],
        CLIP_Z,
        8.16,
    )
    # Back the underside of the fixed root from an earlier, buried terrace.
    # On the rear-down build the square end otherwise began with a 1.54 mm
    # one-ended curl beside the rounded-end post.
    seed = lane(
        index,
        [(-14.3, -3.45), (-13.9, -3.45), (-13.9, -1.47), (-14.3, -1.47)],
        7.72,
        8.16,
    )
    return mf.Manifold.batch_hull([body, seed])


def flex(index, travel):
    def bend(vertices):
        moved = vertices.copy()
        station = (moved[:, :2] - EYES[index]) @ T
        ratio = np.clip((station - ROOT) / (-ROOT), 0, 1)
        moved[:, :2] -= travel * (ratio**2 * (3.0 - ratio) / 2)[:, None] * N
        return moved

    return arm(index).refine_to_length(0.26).warp_batch(bend)


def pocket(index):
    bore = keyed(ROOF - 0.16, SEAT + 0.05, STEM_R + 0.17, 1.32)
    cone = cylinder(SEAT - 0.84, SEAT - 0.38, STEM_R + 0.17, 2.12)
    flange = cylinder(SEAT - 0.38, SEAT + 0.02, 2.63)
    if index == 0:
        # Merge the little unbacked shelf between the counterbore and the old
        # catch relief into the open recess, outside the loaded flange land.
        flange = mf.Manifold.batch_hull([flange, flange.translate((-1.0, -0.24, 0))])
    under = cylinder(BUTTON_Z - 0.18, ROOF, BUTTON_R + 0.24)
    # The underside of the beam is open for access. Its free span cannot weld
    # to the adjacent frame. The outer concave corner is rooted in solid stock.
    gap = lane(
        index,
        [(ROOT, -3.93), (3.16, -3.93), (3.16, -1.04), (ROOT, -1.04)],
        CLIP_Z - 0.34,
        CLIP_Z + CLIP_T + 0.36,
    )
    return (bore + cone + flange + under).translate((*EYES[index], 0)) + gap


def straight_board_rise(rise):
    # Align both holes before the taller post meets the lower PCB face.
    return float(
        np.interp(rise, [0, 6.6, 8.2, 16], [0, 0, base.ENTRY_OFFSET, base.ENTRY_OFFSET])
    )


def carrier():
    fixed, catch = base.carrier()
    fixed -= base.union(base.peg(*eye) for eye in EYES)
    fixed -= base.union(pocket(i) for i in range(2))
    # The connected plug now descends centred before meeting the tall post.
    # Ease only the near lip of its existing shelf by the required 0.40 mm.
    fixed -= b.box(-3.72, 4.25, 13.03, 17.18, 7.04, 12.5)
    # Bring the exposed outer end of the lip in from the unchanged side wall.
    # The diagonal web is entirely outside the moving plug and ends below the PCB.
    fixed += b.prism_xy(
        [
            (2.91, 12.30),
            (3.10, 12.99),
            (5.86, 16.95),
            (6.60, 16.95),
            (6.82, 14.35),
            (4.88, 12.01),
        ],
        6.80,
        SEAT - 0.025,
    )
    for i in range(2):
        fixed += anchor(i) + arm(i)
    # The rounded-end ramp crosses a shallow hollow in the old underside.
    # Keep its outside shell solid across this buried sub-bead air pocket.
    exterior, *internal = sorted(fixed.decompose(), key=lambda part: -part.volume())
    for pocket_wall in internal:
        lo = np.asarray(pocket_wall.bounding_box())[:3]
        hi = np.asarray(pocket_wall.bounding_box())[3:]
        if abs(pocket_wall.volume()) < 1e-6 and np.min(hi - lo) < 0.001:
            continue
        assert (
            -0.03 < pocket_wall.volume() < 0
            and np.all(lo > [-14, -4.4, 7.4])
            and np.all(hi < [-12.8, -3.7, 7.8])
        ), (pocket_wall.volume(), lo, hi)
    return exterior, catch


def print_shapes():
    fixed, catch = carrier()
    return {
        CARRIER: b.to_world(fixed + catch),
        **{name: b.to_world(post(i)) for i, name in enumerate(NAMES)},
    }


def main():
    MODELS.mkdir(parents=True, exist_ok=True)
    for name, shape in print_shapes().items():
        pieces = sorted(shape.decompose(), key=lambda p: -p.volume())
        assert all(abs(p.volume()) < 0.0001 for p in pieces[1:]), (
            name,
            [p.volume() for p in pieces],
        )
        dest = MODELS / ("key-carrier.stl" if name == CARRIER else name + ".stl")
        b.save_closed(dest, pieces[0])
        print(dest.name, round(pieces[0].volume(), 3), flush=True)


if __name__ == "__main__":
    main()
