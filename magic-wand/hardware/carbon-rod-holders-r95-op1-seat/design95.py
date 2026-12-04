"""R95: a plain OP1 board seat. The R94 move is undone, the two raised guide pads beside the
board come down to the seat, and the long side catch keeps only its hook end above the seat.
Board frame and units as R92 and R93 (u across the OP1 board, v along it toward the white
connector, z up, mm). Built on R93's holder; R94 is not used.

Ethan, looking at R94: "the edge of that top circle ... I just want that to be a bit thicker,
but ... it's just cosmetic ... undo any misunderstandings if they're worse now ... we don't
need the ridges any more to hold the board, maybe one little indentation for it to slot in,
but the main thing holding it is the things going through the holes."

1. The move is undone. R94 carried the whole mounting 0.20 mm down the board and thickened a
   ledge 0.84 mm below the seat, which is not the edge Ethan meant, and it cost 0.10 mm of the
   white plug's room. R95 stands on R93's datum again: post holes at (-0.15, -6.90) and
   (-0.15, 11.25), the connector lip at 13.03, the plug's 0.245 mm back.

2. The edge of the top circle is left as R93 has it, open. That edge is the rim of the
   connector-end post's counterbore (radius 2.63, at the seat). It reaches 2.63 from the hole's
   centre; the white plug's front face passes at 2.025 on the board's way down. A closed rim
   there would stand in the plug's path, and the counterbore cannot shrink without pinching
   the post's flange. So nothing is added: no tighter slot, no made-up clearance. The rim
   stays open toward the plug, which the requirement accepts as cosmetic.

3. The two guide pads on the board's right-hand side come down. R91 stood a rounded pad with
   a sloped foot at v -1.65 and at v 6.85, 0.72 mm proud of the seat, to steer the board's
   edge. The two posts through the board's holes do that now, so the pads are only ridges.
   guides_lowered() takes off what stands above the seat and nothing else: their stumps, the
   feet under the board's edge, the bearing lands and the sockets stay.

4. The long side catch keeps its hook and loses its rail. R91's catch is a 15 mm finger
   along the board's left edge, standing 0.58 mm above the seat for its whole length, with
   the hook that holds the board down at its free end. It is the one thing that holds the
   board down by itself, without the paddle, and that has been asked for from the start, so
   it stays a real catch. rail_lowered() brings the finger's top down to the seat from its
   root to the foot of R91's own printable run-in to the hook. What still stands proud is
   the hook and that run-in, about 6 mm at the board's rounded end: the "one little" thing
   for the board to slot under. The finger bends sideways exactly as before, about its
   unchanged root, in its unchanged slot.

What this costs, plainly. The finger is 1.65 mm tall where it was 2.23, so it is softer: by
simple beam arithmetic about a quarter less sideways force at the hook for the same travel,
with about the same bending strain. The hook's shape, overlap and travel are R91's. This is
arithmetic, not a test: how firmly the printed catch holds the board is for Ethan's hands.

Not changed: both posts (R93's 4.70 mm by 3.00 mm), their D-shaped holes, counterbores and
snap fingers, the 18.15 mm pitch, the three socket holes, the bearing under the switch, the
connector opening and the board's way in and out, the nose stop at the rounded end (a 1.1 mm
nub, left as the end cue), the R93 rail shave, the paddle, hinge, grip, rod and key sockets.

Nothing here has been run, sliced or fitted. — Claude Fable 5.2"""
import struct
import sys
from functools import lru_cache
from pathlib import Path
from types import SimpleNamespace

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MODELS = OUT / "models"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r93-op1-cleanup"))
import design93 as r93  # noqa: E402

r92, base, b, mf = r93.r92, r93.base, r93.b, r93.mf
former = base.former                     # design87: owns edge_land(), the guide pad R91 placed twice

# ------------------------------------------------------------------ kept from R93, under the same names
# The measuring and guide scripts read these from the design module. They are R93's own objects: R95 is on R93's datum.
EYES, SEAT, R = r93.EYES, r93.SEAT, r93.R
NAMES, CARRIER, CRADLE = r93.NAMES, r93.CARRIER, r93.CRADLE
HEIGHTS, SEAM_FLATS, SMALL = r93.HEIGHTS, r93.SEAM_FLATS, r93.SMALL
T, N, ROOT, LATCH_TRAVEL = r93.T, r93.N, r93.ROOT, r93.LATCH_TRAVEL
ROOF, CLIP_Z, CLIP_T = r93.ROOF, r93.CLIP_Z, r93.CLIP_T
GROOVE_R, BUTTON_R, BUTTON_Z, STEM_R, POST_LEAD = r93.GROOVE_R, r93.BUTTON_R, r93.BUTTON_Z, r93.STEM_R, r93.POST_LEAD
cylinder, keyed, lane = r93.cylinder, r93.keyed, r93.lane
arm, anchor, flex, pocket = r93.arm, r93.anchor, r93.flex, r93.pocket
post, cradle = r93.post, r93.cradle                  # both posts and the paddle are R93's, untouched
straight_board_rise = r93.straight_board_rise        # connector first, then straight down: R92's route
bend_catch = base.bend_catch                         # R91's bend, about R91's root: give it the catch carrier() returns
# For scripts written against R94: the move is undone, so these say "no move".
MOUNT_SHIFT = (0.0, 0.0, 0.0)
MOUNT_SHIFT_WORLD = (0.0, 0.0, 0.0)
mount_matrix = b.board_matrix
SKIN = r93.SKIN                                      # 0.002: cuts stand this far off a face they would otherwise only touch
R92_LIP_FRONT = 13.03                                # the connector opening's near lip (design92.carrier), kept: the plug's full 0.245
POCKET_FLAT = 1.32                                   # the post hole's flat from its centre (design92.pocket)
NOTES = {}

# ------------------------------------------------------------------ 3. the two guide pads on the +u side
TRIM_GUIDES = True
GUIDE_V = (-1.65, 6.85)                              # design91.carrier: the two loose edge guides' stations along the board
GUIDE_PROUD = 0.72                                   # design87.edge_land: its top above the seat (10.92)
R91_SIDE_FOOT = [(2.24, 9.12), (4.48, 9.12), (4.48, 10.80), (3.63, 10.80), (3.06, 10.13), (2.24, 10.13)]   # design91.carrier side_foot, (u, z)
R91_SIDE_FOOT_V = (5.35, 8.50)                       # along the board at the 6.85 guide; the other foot is the same shape 8.5 back
# (u0, u1, v0, v1) round each pad and its foot, drawn 0.2 wider than both. From just inside the foot's raised lip (3.32) to
# short of the old deck's wall (6.6). Only what stands above the seat inside these is taken.
GUIDE_BOXES = tuple((3.10, 6.20, v - 1.70, v + 1.85) for v in GUIDE_V)
GUIDE_SLACK = 0.08                                   # mm3 the holder may hold in the boxes beyond the pads and feet as R91 drew them


def guide_boxes():
    """Everything above the seat round the two guide pads (board frame)."""
    return b.union(b.box(u0, u1, v0, v1, SEAT + SKIN, SEAT + 1.0) for u0, u1, v0, v1 in GUIDE_BOXES)


def guides_as_r91():
    """The two pads and their feet as R91 drew them, before R91 trimmed them to the board's outline.
    Never added to anything: this is only the measure of how much may stand in the boxes."""
    config = former.config()
    config["outline"] = base.specimen.specimen_outline()
    pads = b.union(former.edge_land(config, v, 1, 0.50) for v in GUIDE_V)
    foot = b.prism_xz(R91_SIDE_FOOT, *R91_SIDE_FOOT_V)
    return pads + foot + foot.translate((0.0, GUIDE_V[0] - GUIDE_V[1], 0.0))


def guides_lowered(fixed):
    """Ethan: "we don't need the ridges any more to hold the board". The two pads beside the board's
    right-hand edge come down to the seat; the posts through the board's holes locate it now.
    Only the pads and feet are taken. If the boxes hold anything taller than a pad, or more plastic
    than R91's pads and feet account for, something else stands there: then nothing is cut, the
    holder stays R93's on this side, and the note says what was found."""
    own = guides_as_r91()
    # A box that held only part of a pad would leave a fin beside the cut. The pads as R91 drew them must lie wholly inside.
    spill = (own ^ b.box(-20.0, 20.0, -30.0, 30.0, SEAT + SKIN, SEAT + 2.0)) - guide_boxes()
    contained = spill.is_empty() or abs(float(spill.volume())) < 1e-4
    notes = []
    for (u0, u1, v0, v1), station in zip(GUIDE_BOXES, GUIDE_V):      # one pad at a time, so one refusal does not keep both
        box = b.box(u0, u1, v0, v1, SEAT + SKIN, SEAT + 1.0)
        standing = fixed ^ box
        found = not standing.is_empty()
        top = float(standing.bounding_box()[5]) if found else SEAT
        volume = float(standing.volume()) if found else 0.0
        allowed = float((own ^ box).volume())
        pieces = sorted((fixed - box).decompose(), key=lambda p: -p.volume())
        plain = (contained and found and top <= SEAT + GUIDE_PROUD + 0.03 and 1.0 < volume <= allowed + GUIDE_SLACK
                 and all(abs(p.volume()) < 1e-4 for p in pieces[1:]))
        if plain:
            fixed = pieces[0]
        notes.append(dict(station_v_mm=station, lowered_to_seat=plain, pads_wholly_in_boxes=contained, stood_up_to_z_mm=round(top, 3),
                          volume_mm3=round(volume, 3), r91_pad_and_foot_mm3=round(allowed, 3)))
    return fixed, notes


# ------------------------------------------------------------------ 4. the side catch: hook kept, rail lowered
TRIM_RAIL = True
CATCH_A, CATCH_C = base.CATCH_U - base.CATCH_WEB / 2, base.CATCH_U + base.CATCH_WEB / 2   # -4.98 and -3.56: the finger's two sides
HOOK_TOP = 12.50                                     # design91.edge_catch: the hook's top
HOOK_V = (base.CATCH_HEAD - 0.83, base.CATCH_HEAD + 0.83)                                 # -6.83 to -5.17: the hook itself
RUN_IN_FOOT = base.CATCH_HEAD + 4.08                 # -1.92: where R91's printable run-in from the hook lands on the finger
RUN_IN_SLOPE = (HOOK_TOP - (base.CATCH_TOP - 0.04)) / (4.0 - 0.83)                         # 0.555 up per mm: that run-in's own slope
RAIL_LOW = SEAT                                      # the finger's new top: level with the seat, nothing proud beside the board
# The lowered top meets R91's run-in by the same slope, so from the hook down to the seat is one ramp that a rear-down
# print grows a little at a time, as R91's does. It ends here; from here to the root the finger is at seat height.
RAIL_RAMP_END = RUN_IN_FOOT + (base.CATCH_TOP + SKIN - RAIL_LOW) / RUN_IN_SLOPE            # -0.87
ROOT_END = base.CATCH_ROOT + 2.2                     # 8.20: the far end of the finger's root block
RAIL_U = (CATCH_A - 0.45 - 0.30, CATCH_C + 0.40 + 0.30)                                    # across the finger and its root block, 0.3 over each side


def catch_rail():
    """What comes off the top of the catch (board frame): everything above the seat from the ramp's
    end to past the root block, and above the ramp between there and the run-in's foot. It starts
    SKIN above the finger's old top, so it enters that face cleanly and never touches R91's run-in."""
    outline = [(RUN_IN_FOOT, base.CATCH_TOP + SKIN), (RAIL_RAMP_END, RAIL_LOW), (ROOT_END + 0.30, RAIL_LOW),
               (ROOT_END + 0.30, HOOK_TOP + 0.5), (RUN_IN_FOOT, HOOK_TOP + 0.5)]
    return b.prism_yz(outline, *RAIL_U)


def rail_lowered(catch):
    """Ethan wants no long raised ridges, and the board must still be held down by the holder alone.
    So the catch keeps its hook, its run-in, its root, its width and its slot, and only its top comes
    down to the seat along the 9 mm between the run-in and the root. It is cut from the catch alone,
    so the holder's body is not touched. The finger is left 1.65 mm tall (was 2.23): softer, not
    weaker in bending strain. See the header for what that does to the holding force."""
    low = catch - catch_rail()
    was, now = catch.bounding_box(), low.bounding_box()
    # By construction: the hook end, the underside and both sides are R91's, and nothing of the catch is left above the seat behind the ramp.
    assert all(abs(float(p) - float(q)) < 1e-6 for p, q in zip(was, now)), (was, now)
    behind = low ^ b.box(RAIL_U[0], RAIL_U[1], RAIL_RAMP_END + 0.05, ROOT_END + 0.30, RAIL_LOW - 1.0, HOOK_TOP + 0.5)
    assert float(behind.bounding_box()[5]) <= RAIL_LOW + 1e-6, behind.bounding_box()
    note = dict(top_now_z_mm=RAIL_LOW, lowered_from_v_mm=round(RAIL_RAMP_END, 3), to_v_mm=ROOT_END, ramp_from_v_mm=RUN_IN_FOOT,
                removed_mm3=round(float(catch.volume() - low.volume()), 3), finger_height_mm=dict(was=round(base.CATCH_TOP - base.CATCH_BOTTOM, 3), now=round(RAIL_LOW - base.CATCH_BOTTOM, 3)))
    return low, note


# ------------------------------------------------------------------ the holder
@lru_cache(maxsize=1)
def _built():
    fixed, catch = r93.carrier()                     # R93's holder on R93's datum: R92's pockets, springs and full plug relief, R93's rail shave
    notes = dict(r93.NOTES)
    notes["guide_pads"] = "left as R93: TRIM_GUIDES is off"
    notes["catch_rail"] = "left as R93: TRIM_RAIL is off"
    if TRIM_GUIDES:
        fixed, notes["guide_pads"] = guides_lowered(fixed)
    if TRIM_RAIL:
        catch, notes["catch_rail"] = rail_lowered(catch)
    return fixed, catch, notes


def carrier():
    """The R95 holder and its side catch, board frame, as (fixed, catch). fixed is R93's with the two
    guide pads lowered; catch is R91's with its rail lowered. bend_catch(catch, stroke) bends this catch."""
    fixed, catch, notes = _built()
    NOTES.update(notes)
    return fixed, catch


# Where R95 differs from R93, for a targeted look (board frame, mm; b.to_world() takes a shape to the assembly frame).
AFFECTED = dict(
    guide_pads=[dict(u=(u0, u1), v=(v0, v1), z=(SEAT, SEAT + GUIDE_PROUD)) for u0, u1, v0, v1 in GUIDE_BOXES],
    catch_rail=dict(u=(CATCH_A - 0.45, CATCH_C + 0.40), v=(RUN_IN_FOOT, ROOT_END), z=(RAIL_LOW, base.CATCH_TOP)),
    kept_proud_hook_and_run_in=dict(u=(CATCH_A, -2.92), v=(HOOK_V[0], RAIL_RAMP_END), z=(RAIL_LOW, HOOK_TOP)),
    unchanged_from_r93="everything else, including both posts, their pockets and springs, the sockets, the connector opening and the paddle",
)


# ------------------------------------------------------------------ checks an author can run
def _span(shape, u, z0, z1, v0, v1):
    """Where a thin probe on the line (u, v0..v1), z0..z1 meets the shape: least and greatest v, or None."""
    hit = shape ^ b.box(u - 0.02, u + 0.02, v0, v1, z0, z1)
    if hit.is_empty():
        return None
    box = hit.bounding_box()
    return round(float(box[1]), 3), round(float(box[4]), 3)


def checks():
    """What the header promises, as arithmetic on the shapes themselves (board frame)."""
    fixed, catch = carrier()
    u, v = EYES[SMALL]
    strip = _span(fixed, u, 7.98, 8.02, v + 1.0, v + 2.6)
    # R93's datum and R92's lip are back: the ledge behind the post hole's flat is 12.57 to 13.03 again.
    assert strip and abs(strip[0] - (v + POCKET_FLAT)) < 0.002 and abs(strip[1] - R92_LIP_FRONT) < 0.002, strip
    box = [round(float(x), 3) for x in catch.bounding_box()]
    hook = catch ^ b.box(-7.0, -2.0, HOOK_V[0] - 0.1, HOOK_V[1] + 0.1, 8.0, 13.0)
    r91_hook = base.edge_catch() ^ b.box(-7.0, -2.0, HOOK_V[0] - 0.1, HOOK_V[1] + 0.1, 8.0, 13.0)
    assert abs(float(hook.volume() - r91_hook.volume())) < 1e-3, (hook.volume(), r91_hook.volume())      # the hook is R91's, untouched
    apart = float(np.linalg.norm(np.subtract(EYES[1], EYES[0])))
    return dict(datum="R93", post_holes_uv_mm=EYES, post_hole_spacing_mm=round(apart, 4), ledge_behind_post_flat_v_mm=strip, lip_front_v_mm=R92_LIP_FRONT,
                catch_box_mm=box, catch_volume_mm3=round(float(catch.volume()), 3), hook_volume_mm3=round(float(hook.volume()), 4),
                release_stroke_mm=base.CATCH_MOTION, affected=AFFECTED, notes=dict(NOTES), physical_fit_verified=False)


# ------------------------------------------------------------------ export
FILES = {CARRIER: "key-carrier.stl"}
RELEASE = "key-carrier-release.stl"      # the viewer's morph target: the same triangles with the side catch bent out of the board's way


def print_shapes():
    """The holder and the two posts, assembly frame. The posts are R93's solids; only the holder is new plastic."""
    fixed, catch = carrier()
    return {
        CARRIER: b.to_world(fixed + catch),
        **{name: b.to_world(post(i)) for i, name in enumerate(NAMES)},
    }


def catch_release(folder):
    """The viewer's bent-catch copy of the holder just written to folder: R91's own recipe
    (catch91.viewer_target) on the R95 mesh, in R93's board frame, at R91's full stroke
    (base.CATCH_MOTION, 0.66 mm at the hook, fading to nothing at the root). The catch still
    releases, so the morph stays; the hook is R91's, so R91's rise-to-travel curve still applies.
    The recipe's own guards against moving anything but the finger still apply."""
    import catch91

    folder = Path(folder)
    mount = SimpleNamespace(TARGET=folder / FILES[CARRIER], MODELS=folder, CATCH_ROOT=base.CATCH_ROOT, CATCH_HEAD=base.CATCH_HEAD,
                            CATCH_MOTION=base.CATCH_MOTION, b=SimpleNamespace(board_matrix=b.board_matrix))
    plain, catch91.d = catch91.d, mount
    try:
        return catch91.viewer_target()
    finally:
        catch91.d = plain


def save_carrier(path, shape):
    """As R94's export: R91's catch touches itself along one edge, which can leave facets that collapse
    when the STL reader merges corners. Discard only those; they enclose no volume."""
    try:
        b.save_closed(path, shape)
        return
    except ValueError as error:
        if str(error) != f"{path.stem} did not export as a closed solid":
            raise

    raw = path.read_bytes()
    count, = struct.unpack_from("<I", raw, 80)
    mesh = b.trimesh.load_mesh(path)
    assert count == len(mesh.faces) and len(raw) == 84 + count * 50
    first, second, third = mesh.faces.T
    keep = (first != second) & (second != third) & (third != first)
    assert not keep.all(), "The STL needs a topology repair beyond collapsed facets"
    facets = np.frombuffer(raw, dtype="V50", offset=84, count=count)
    path.write_bytes(raw[:80] + struct.pack("<I", int(keep.sum())) + facets[keep].tobytes())
    closed = b.trimesh.load_mesh(path)
    assert closed.is_volume and np.array_equal(closed.bounds, mesh.bounds)
    assert abs(closed.volume - mesh.volume) < 1e-8


def export(folder=MODELS):
    """Write the holder, its bent-catch viewer copy and the two posts into folder. Nothing outside
    folder is written; R93's and R94's files and the paddle are left alone."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    report = checks()
    written = {}
    for name, shape in print_shapes().items():
        pieces = sorted(shape.decompose(), key=lambda p: -p.volume())
        assert all(abs(p.volume()) < 0.0001 for p in pieces[1:]), (name, [p.volume() for p in pieces])
        dest = folder / FILES.get(name, name + ".stl")
        if name == CARRIER:
            save_carrier(dest, pieces[0])
        else:
            b.save_closed(dest, pieces[0])
        written[dest.name] = round(float(pieces[0].volume()), 3)
    written[catch_release(folder).name] = "bent-catch copy of " + FILES[CARRIER]
    return dict(written=written, **report)


def main(folder=MODELS):
    for key, value in export(folder).items():
        print(key, value, flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:2])
