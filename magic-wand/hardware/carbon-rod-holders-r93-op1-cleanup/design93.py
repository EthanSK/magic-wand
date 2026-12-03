"""R93: both OP1 locating posts are the small R92 post, and two leftovers of the retired
slide-in retainer come off the cradle and the deck beside the OP1 board. Board frame and
units as R92 (u across the OP1 board, v along it, z up, mm).

Ethan, with the printed R92 in his hand: the mechanism works, but the big bottom post is
ugly: "they should both be the same size as the small one". And: "the thing slotting over
the key bit, the OP1, from the DFRobot cradle, that doesn't need to have the line sticking
out. We can get rid of any unnecessary weird lines and crevices from previous iterations
around that area and the OP1's board area."

What changes.
1. Posts. The rounded-end post is no longer 6.4 mm tall. Both posts are the R92 connector-
   end post, the one that printed upright and works: 4.70 mm gauge, 3.00 mm above the seat,
   the same foot, snap button, D journal, flange and recessed seam. post() takes that one
   shape and only moves it to the other hole, so the two cannot drift apart. The new
   rounded-end post lies wholly inside the old tall one, so it goes into the R92 holder as
   printed and clears everything the tall one cleared. Only the two posts need printing.
2. Cradle (CAD only, nothing to print). Under the hood that slots over the mouse switch the
   R77 cradle still carries the two hook legs, each with an outward foot, that R69 gave it
   for the slide-in retainer's lips. That retainer went in R86 and nothing has touched the
   legs since. These are verified protrusions in CAD. The thin strand removed from the old
   physical print remains unidentified. cradle() takes both legs off back to the
   plain hood wall. The click contact inside the hood, the hood's guide lands, the beams,
   ribs, hinge and wire exit are not touched.
3. Deck (CAD only). R85 and R86 cut the retainer's right-hand rail off 0.21 mm above the
   old retainer seat, so its footprint still stands as a low strip beside the OP1 board,
   with the rail's end stop behind it. carrier() shaves that footprint down to the old
   seat, and only if what stands there is that 0.21 mm stump and nothing else; otherwise
   it cuts nothing and says so in NOTES. Everything else on the holder is R92's, including
   both post pockets and springs.

What does not change. The holder a post is pressed into, the board's seat, edge guides,
catch finger, three socket holes, connector opening, the board's way in and out
(straight_board_rise is R92's on purpose: it was checked with the taller post and the
shorter one only leaves more room), the click and the hood's swing.

Looked for in the sources but not changed: see STRAY_LINE_CANDIDATES for the line Ethan
sees just right of the bottom-left key opening. None of this is a claim of physical fit.
 — Claude Fable 5.2"""
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MODELS = OUT / "models"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r92-tall-op1"))
import design92 as r92  # noqa: E402

base, b, mf = r92.base, r92.b, r92.mf
h69 = base.former.r86.old.h69            # the R69 hinge module: it owns the cradle's hook legs

# ------------------------------------------------------------------ kept from R92, under the same names
# The R92 measuring scripts (motion92, locators92, guide92, plate92) read these from the design
# module. They are R92's own objects, so an R93 copy of those scripts needs no other change.
EYES, SEAT, R = r92.EYES, r92.SEAT, r92.R
NAMES, CARRIER = r92.NAMES, r92.CARRIER
T, N, ROOT, LATCH_TRAVEL = r92.T, r92.N, r92.ROOT, r92.LATCH_TRAVEL
ROOF, CLIP_Z, CLIP_T = r92.ROOF, r92.CLIP_Z, r92.CLIP_T
GROOVE_R, BUTTON_R, BUTTON_Z, STEM_R, POST_LEAD = r92.GROOVE_R, r92.BUTTON_R, r92.BUTTON_Z, r92.STEM_R, r92.POST_LEAD
cylinder, keyed, lane = r92.cylinder, r92.keyed, r92.lane
arm, anchor, flex, pocket = r92.arm, r92.anchor, r92.flex, r92.pocket
straight_board_rise = r92.straight_board_rise

# ------------------------------------------------------------------ 1. posts
SMALL = 1                                # R92's connector-end post: the small one Ethan wants at both ends
HEIGHTS = (r92.HEIGHTS[SMALL],) * 2      # 3.00 and 3.00 above the seat (R92: 6.40 and 3.00)
SEAM_FLATS = (r92.SEAM_FLATS[SMALL],) * 2  # 1.78 and 1.78 (R92: 2.08 and 1.78). The recessed seam stays; it only sits 0.30 mm
#                                          deeper at the rounded end now. With R92's 4.76 mm example hole that lets the board
#                                          come 0.005 mm further toward the short end before the rim bears: 0.039 against 0.034


def post(index):
    """Either locating post. Ethan wants the two knobs to match the small one, so there is one
    shape: R92's connector-end post, moved to whichever hole is asked for. Its flat still faces
    the white connector at both ends, as the D-shaped hole in the holder already asks."""
    small = r92.post(SMALL)
    du, dv = np.subtract(EYES[index], EYES[SMALL])
    return small.translate((float(du), float(dv), 0.0))


# ------------------------------------------------------------------ 2. cradle (CAD only)
R77_CRADLE = HERE.parent / "carbon-rod-holders-r77-even-keys" / "exports" / "Touch_Paddle-assembly.stl"
CRADLE = "Touch_Paddle"
LEG_V, LEG_U = h69.LEG_V, h69.LEG_U                      # the hook legs: v -3.30 to 0.90, u 3.60 to 4.55 each side
FOOT_TIP, LEG_BOTTOM = h69.FOOT_TIP_U, h69.LEG_BOTTOM_Z  # outward foot to u 5.75; underside at z 12.90
SLEEVE_IN = b.BODY_X + b.SLEEVE_GAP                      # 3.40: the hood wall's inner face
SLEEVE_RIM = b.SLEEVE_RIM                                # 14.60: the hood wall's lower rim everywhere else
THIN_WALL = SLEEVE_IN + b.SLEEVE_WALL - 0.50 + 0.001     # 4.101: the wall's outer face beside the legs, as R58 thinned it and R69 cleaned it
THIN_FROM_V = -3.25                                      # that thinner stretch of wall begins here (hinge69.old_flanges); in front of it the wall is 4.60
LEG_SHOULDER_TOP = 15.35                                 # where each leg ran into the wall (hinge69.hook_legs)
RIM_BEVEL = 0.55                                         # the hood's entry bevel inside its rim (build53.sleeve_parts)
SKIN = 0.002                                             # every cut stands this far off the face it meets, so no surface is left only touching


def hook_legs():
    """What comes off the right-hand side of the cradle, in the board frame: one hook leg with its
    foot. Ethan: the hood over the OP1 key does not need the line sticking out. Three cuts put the
    hood wall back as it is beside the leg: everything hanging below the rim, the shoulder where the
    leg stood proud of the thin wall, and the little the leg filled of the rim's inside bevel."""
    v0, v1 = LEG_V
    # Starts 0.10 inside the leg's own inner face (3.60), not in the hood's cavity: nothing inside the hood is touched.
    below = b.box(LEG_U[0] - 0.10, FOOT_TIP + 0.20, v0 - 0.15, v1 + 0.15, LEG_BOTTOM - 0.50, SLEEVE_RIM + SKIN)
    shoulder = b.box(THIN_WALL + SKIN, FOOT_TIP + 0.20, max(v0, THIN_FROM_V) + SKIN, v1 + 0.15, SLEEVE_RIM - 0.05, LEG_SHOULDER_TOP + 0.10)
    bevel = b.prism_xz(
        [(SLEEVE_IN - 0.01, SLEEVE_RIM - 0.01), (SLEEVE_IN + RIM_BEVEL + SKIN, SLEEVE_RIM - 0.01), (SLEEVE_IN - 0.01, SLEEVE_RIM + RIM_BEVEL + SKIN)],
        v0 - 0.02,
        v1 + 0.02,
    )
    return below + shoulder + bevel


def cradle():
    """The R77 touch cradle without its two hook legs. Nothing is added. The legs only ever met the
    slide-in retainer, which is gone, so the click, the hood's fit over the switch and the swing are
    as they were; the cradle just has nothing sticking out under the hood."""
    old = b.load(R77_CRADLE)
    cut = b.to_world(h69._mirror_u(hook_legs()))
    pieces = sorted((old - cut).simplify(0.0005).decompose(), key=lambda p: -p.volume())
    assert all(abs(p.volume()) < 1e-4 for p in pieces[1:]), [p.volume() for p in pieces]
    removed = float(old.volume() - pieces[0].volume())
    # Two legs of 2.56 mm2 below the rim, 4.2 mm long, with their shoulders and bevel corners: 23.9 mm3.
    # Much more means a cut reached something that is not a leg; much less, that the legs are not where R69 put them.
    assert 21.0 < removed < 27.0, ("hook legs", removed)
    return pieces[0]


# ------------------------------------------------------------------ 3. deck beside the OP1 board (CAD only)
TRIM_RAIL_FEET = True
RAIL_SEAT_Z = b.LID_Z[0]                                 # 11.15: the old retainer seat, the floor the footprints stand on
RAIL_STUMP = 0.21                                        # R85 and R86 cut the rails off this far above that floor
# On the +u side only: the left-hand deck already stands 0.20 mm above the seat, so the left rail left nothing proud.
# (u0, u1, v0, v1): the rail wall (7.53 to 8.55, from v 1.60), then its end stop and print ramp behind it (from v 8.72;
# R87 already took the part of that foot inboard of u 6.71). Each box is drawn wider than what it removes.
RAIL_FEET = ((7.40, 8.70, 1.50, 8.80), (6.60, 8.70, 8.30, 12.60))
# The line Ethan sees "just to the right of the bottom left key hole" is not settled from the sources alone. Candidates, all
# left as they are (world frame unless said):
STRAY_LINE_CANDIDATES = (
    dict(feature="R91 board-edge catch finger's relief slot and its pointed tail (design91.carrier: space, plan, ramp)",
         bounds_mm=dict(u=(-6.01, -2.70), v=(-11.15, 6.00), z=(7.82, 12.82)), face="top, open from above, along the OP1 board's left edge",
         why="the room the catch finger bends into as the board goes in; the 3.6 mm pointed tail was a print fix for a curled end. In use, so it stays",
         looks_like="a 1 mm slit beside the board's left edge, ending in a thin point past the board's rounded end; 4 to 8 mm right of the key opening"),
    dict(feature="R77 lower-left key seat graft (design77.carrier, lower_seat)", bounds_mm=dict(x=(-12.05, -11.55), y=(-8.80, 8.65)),
         face="top, between deck and key plate top",
         why="the seat is the right-hand seat copied 42 mm across; the copy box runs 0.5 mm past the seat zone, so a strip of the "
             "right bank's rounded outer edge lands against the centre deck",
         looks_like="one straight line parallel to the key opening's right edge, about 2 mm from it, the full depth of the seat"),
    dict(feature="R92 rounded-end spring root ramp (design92.anchor(0)) and the open lane round that spring (design92.pocket(0))",
         bounds_mm=dict(x=(-14.3, -9.0), y=(-5.0, -0.9), z=(5.38, 8.16)), face="underside, and through the key opening",
         why="print backing for the spring's fixed root; it is in use and stays",
         looks_like="a diagonal bar running from the rounded-end post toward the key opening"),
    dict(feature="old retainer seat edge on the left (board frame u -7.53, v 1.6 to 21, a 0.20 mm step down toward the board)",
         bounds_mm=dict(u=-7.53), face="top, beside the OP1 board",
         why="left over from the slide-in retainer's channel; levelling it means re-planing the deck, which needs a look at the mesh first",
         looks_like="a faint straight step parallel to the OP1 board, nearer the board than the key"),
)


NOTES = {}                                               # what the guarded deck trim found, printed by main() for the checker


def rail_feet():
    """The right-hand rail's footprint and end-stop foot, above the old retainer seat (board frame)."""
    return b.union(b.box(u0, u1, v0, v1, RAIL_SEAT_Z + SKIN, RAIL_SEAT_Z + 0.40) for u0, u1, v0, v1 in RAIL_FEET)


def carrier():
    """R92's holder with the retired rail's footprint shaved flush. Ethan asked for the leftover
    lines beside the OP1 board to go; this one is plainly a leftover (0.21 mm of a rail that R86
    removed) and carries nothing. The post pockets, springs, seat and catch are R92's, untouched."""
    fixed, catch = r92.carrier()
    NOTES["rail_footprint"] = "left as R92: TRIM_RAIL_FEET is off"
    if TRIM_RAIL_FEET:
        feet = fixed ^ rail_feet()
        found = not feet.is_empty()
        top = float(feet.bounding_box()[5]) if found else RAIL_SEAT_Z
        shaved = float(feet.volume()) if found else 0.0
        pieces = sorted((fixed - rail_feet()).decompose(), key=lambda p: -p.volume())
        # About 2.8 mm3, nowhere taller than the 0.21 mm stump, and the holder stays one piece. Anything else standing
        # here is not the rail: then nothing is cut, the holder stays exactly R92's, and the note says what was found.
        plain = found and top <= RAIL_SEAT_Z + RAIL_STUMP + 0.04 and shaved < 6.0 and all(abs(p.volume()) < 1e-4 for p in pieces[1:])
        if plain:
            fixed = pieces[0]
        NOTES["rail_footprint"] = dict(shaved_flush=plain, stood_up_to_z_mm=round(top, 3), volume_mm3=round(shaved, 3))
    return fixed, catch


# ------------------------------------------------------------------ export
FILES = {CARRIER: "key-carrier.stl", CRADLE: "Touch_Paddle-assembly.stl"}


def print_shapes():
    """As R92: the holder and the two posts, in the assembly frame. Of these only the posts are new
    plastic for the holder Ethan already has; the holder here differs from his by the rail shave."""
    fixed, catch = carrier()
    return {
        CARRIER: b.to_world(fixed + catch),
        **{name: b.to_world(post(i)) for i, name in enumerate(NAMES)},
    }


def reference_shapes():
    """CAD-only parts for the viewer and a later whole print: the cleaned cradle."""
    return {CRADLE: cradle()}


def checks():
    """What the header promises about the posts, as arithmetic on the shapes themselves."""
    small, was_tall, now = r92.post(SMALL), r92.post(1 - SMALL), post(1 - SMALL)
    outside = float((now - was_tall).volume())           # the new rounded-end post must lie inside the old tall one
    same = abs(float(now.volume() - small.volume()))
    assert outside < 1e-3 and same < 1e-3 and abs(float(post(SMALL).volume() - small.volume())) < 1e-3, (outside, same)
    return dict(post_volume_mm3=round(float(small.volume()), 3), r92_tall_post_volume_mm3=round(float(was_tall.volume()), 3),
                new_rounded_end_post_outside_the_r92_tall_post_mm3=round(outside, 6), heights_above_seat_mm=HEIGHTS,
                gauge_diameter_mm=2 * R, seam_flats_mm=SEAM_FLATS)


def main():
    MODELS.mkdir(parents=True, exist_ok=True)
    print(checks(), flush=True)
    for name, shape in {**print_shapes(), **reference_shapes()}.items():
        pieces = sorted(shape.decompose(), key=lambda p: -p.volume())
        assert all(abs(p.volume()) < 0.0001 for p in pieces[1:]), (
            name,
            [p.volume() for p in pieces],
        )
        dest = MODELS / FILES.get(name, name + ".stl")
        b.save_closed(dest, pieces[0])
        print(dest.name, round(pieces[0].volume(), 3), flush=True)
    print(NOTES, flush=True)


if __name__ == "__main__":
    main()
