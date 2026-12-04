"""R94: the whole OP1 board mounting moves a tiny bit toward the board's rounded end, and the
thin strip above the connector-end post hole gets thicker. Board frame and units as R92 and
R93 (u across the OP1 board, v along it toward the white connector, z up, mm).

Ethan, looking at the printed R93 holder: "Just a tiny bit. Move all the holes for the OP1
board just down a tiny bit." What bothers him is the wafer-thin strip left above the upper
round opening, the connector-end post hole. "Down" is toward the rounded end of the board,
away from the white connector: -v.

What moves, all together by MOUNT_SHIFT, so the bought board, its two holes, its three switch
sockets and its connector still meet the same shapes at the same distances:
  both post holes (D-shaped bore, cone, counterbore, room under the snap button), both snap
  fingers with their roots, both posts; the three socket holes; the board's recess, seats and
  pedestals; the two edge guides with their feet; the nose stop; the nail recess; the side
  catch with its slot; the connector opening with its sill and the sill's diagonal tie.
Nothing in that list is redrawn. R91's and R92's own builders are run as they are on the old
holder stock carried the other way (stock_carried_back), and the result is carried back. So
each of those shapes is exactly R93's, MOUNT_SHIFT away from where it was.

What gets thicker. The strip is the wall between the flat of the connector-end post hole and
the near lip of the connector opening. In R93 it is 0.46 mm, and the white plug's front face
sits 0.245 mm beyond the lip. Both sides of the strip belong to the board (its hole, its
plug), so moving the board cannot thicken it by itself: strip plus plug gap is always
0.705 mm. The strip grows only by what the lip gives up in front of the plug. WEB_GAIN is
that amount: the lip follows the board by 0.10 mm less than everything else. Strip 0.56 mm,
plug gap 0.145 mm (nominal, from the R92 guide's plug). The same 0.56 could be had with
SHIFT_V = 0; the shift is here because Ethan asked for the holes to move.

What stays where it was: the holder's stock, finger grip, hinge, rod passage, outer key
sockets, the R93 rail shave, and the paddle (R93's cleaned cradle, not exported again).

What follows from the move and is not hidden: the mouse switch rides on the board, so it and
its plunger sit MOUNT_SHIFT away under an unmoved paddle. Away from the hood's rear wall, so
the hood only gains room; the click contact lands 0.2 mm off where it did. And R91's small
relief of the retired rail's end stop (design91 rear_wall) rides along too; it still takes the
whole stop off.

None of this is a claim of physical fit; nothing here has been sliced.
 — Claude Fable 5.2"""
import struct
import sys
from contextlib import contextmanager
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
stock = base.former.old                  # design85: its frame() is how R87 and R91 bring the old holder stock into the board frame

# ------------------------------------------------------------------ the move
SHIFT_V = -0.20                          # Ethan: "just down a tiny bit". Along the board, toward its rounded end, mm
MOUNT_SHIFT = (0.0, SHIFT_V, 0.0)        # the same move as a board-frame vector: every mounted shape and actor takes it
MOUNT_SHIFT_WORLD = tuple(float(x) for x in np.asarray(b.board_matrix(), float)[:, :3] @ MOUNT_SHIFT)   # assembly frame: (-0.0700, -0.1873, 0)
WEB_GAIN = 0.10                          # how much thicker the strip above the connector-end post hole gets; the plug gap gives it up


def mount_matrix():
    """Mounted-board frame to assembly frame: R53's board frame carried by MOUNT_SHIFT. In this
    frame every R91, R92 and R93 board dimension (holes, sockets, connector, catch) reads as before."""
    matrix = np.asarray(b.board_matrix(), float).copy()
    matrix[:, 3] += matrix[:, :3] @ MOUNT_SHIFT
    return matrix.tolist()


def mounted(shape):
    """A shape drawn where R93 had it (board frame), carried with the board."""
    return shape.translate(MOUNT_SHIFT)


@contextmanager
def stock_carried_back(shift):
    """While this is open, the old holder stock comes into the board frame carried the other way.
    R91's builder then cuts its seat, sockets, connector opening and catch at its own numbers, and
    carrying the result back by shift leaves the stock where it always was and those shapes moved.
    Only design85.frame is stood in for, and it is put back however the block ends."""
    plain = stock.frame
    stock.frame = lambda shape: plain(shape).translate(tuple(-float(x) for x in shift))
    try:
        yield
    finally:
        stock.frame = plain


# ------------------------------------------------------------------ kept from R93, under the same names
# The measuring and guide scripts read these from the design module. Sizes and heights are R93's own objects.
# Everything placed at a board hole is carried by MOUNT_SHIFT, so a copy of those scripts that says
# "import design94 as d" measures at the moved holes. One call must change: d.base.bend_catch becomes d.bend_catch.
SEAT, R = r93.SEAT, r93.R
NAMES, CARRIER, CRADLE = r93.NAMES, r93.CARRIER, r93.CRADLE
HEIGHTS, SEAM_FLATS, SMALL = r93.HEIGHTS, r93.SEAM_FLATS, r93.SMALL
T, N, ROOT, LATCH_TRAVEL = r93.T, r93.N, r93.ROOT, r93.LATCH_TRAVEL
ROOF, CLIP_Z, CLIP_T = r93.ROOF, r93.CLIP_Z, r93.CLIP_T
GROOVE_R, BUTTON_R, BUTTON_Z, STEM_R, POST_LEAD = r93.GROOVE_R, r93.BUTTON_R, r93.BUTTON_Z, r93.STEM_R, r93.POST_LEAD
cylinder, keyed = r93.cylinder, r93.keyed            # drawn about the origin; the caller places them at EYES
straight_board_rise = r93.straight_board_rise        # the board's way down is R92's: it is measured from the seated board, which moved
cradle = r93.cradle                                  # the paddle is R93's, unmoved
EYES = tuple((u + MOUNT_SHIFT[0], v + MOUNT_SHIFT[1]) for u, v in r93.EYES)   # the two post holes: (-0.15, -7.10) and (-0.15, 11.05), still 18.15 apart


def post(index):
    """Either locating post: R93's own solid (4.70 mm gauge, 3.00 mm above the seat), carried with the board."""
    return mounted(r93.post(index))


def lane(index, points, low, high):
    return mounted(r92.lane(index, points, low, high))


def arm(index):
    return mounted(r92.arm(index))


def anchor(index):
    return mounted(r92.anchor(index))


def flex(index, travel):
    return mounted(r92.flex(index, travel))


def pocket(index):
    return mounted(r92.pocket(index))


def bend_catch(catch, stroke):
    """R91's catch bend for the carried catch: bent about its own root, which moved with it."""
    return mounted(base.bend_catch(catch.translate(tuple(-x for x in MOUNT_SHIFT)), stroke))


# ------------------------------------------------------------------ the holder
# R92's two shapes at the connector opening that R92 wrote inline (design92.carrier), restated here because the lip is
# the one place R94 changes. same_as_r93_when_unmoved() proves the restating: with no move and no gain this is R93's holder.
POCKET_FLAT = 1.32                       # the post hole's flat from its centre (design92.pocket): the strip's other face
R92_LIP_FRONT = 13.03                    # the near lip of the connector opening, 1.78 from the post hole's centre
R92_LIP_BOX = (-3.72, 4.25, 17.18, 7.04, 12.5)           # u0, u1, far v, z0, z1 of R92's lip cut
R92_LIP_TIE = [(2.91, 12.30), (3.10, 12.99), (5.86, 16.95), (6.60, 16.95), (6.82, 14.35), (4.88, 12.01)]   # diagonal tie from the lip's outer end to the side wall
R92_LIP_TIE_Z = (6.80, SEAT - 0.025)
R91_PLUG_FRONT = base.specimen.HEADER_ROW - 2.12         # 12.98: R91's bulk plug clearance. Below the sill (z under 7.04) it is the strip's face, and stays
PLUG_FRONT_FROM_HOLE = 2.025             # the seated white plug's front face from the post hole's centre (locators92; Astra's R93 actor: 13.275)
HIDDEN_VOID_LIMIT = 0.05                 # mm3. R92 found one buried air pocket of under 0.03 where the rounded-end root ramp crosses a hollow
NOTES = {}


@lru_cache(maxsize=None)
def _mount(shift, gain):
    """The holder with its OP1 mounting carried by shift and its strip thicker by gain, before R93's
    rail shave. Order and shapes are R92's carrier(), on R91's carrier()."""
    with stock_carried_back(shift):
        fixed, catch = base.carrier()                    # R91: recess, seats, three socket holes, connector opening, guides, nail recess, catch
    fixed -= base.union(base.peg(*eye) for eye in r92.EYES)          # R92: the integral pegs come off for the removable posts
    fixed -= base.union(r92.pocket(i) for i in range(2))
    # The strip Ethan finds wafer-thin is what this cut leaves behind the post hole's flat. R92 put the lip at 13.03 so the
    # plugged-in board could come straight down; the plug's front passes at 13.275. gain is taken from that 0.245.
    # The strip's lowest 0.2 mm (old floor under the sill, z about 6.8 to 7.04) is faced by R91's plug clearance, not by
    # this cut. It stays 0.41 thick, as in R93: filling it would mean inventing a new ledge beside the snap finger.
    u0, u1, far, z0, z1 = R92_LIP_BOX
    fixed -= b.box(u0, u1, R92_LIP_FRONT + gain, far, z0, z1)
    fixed += b.prism_xy(R92_LIP_TIE, *R92_LIP_TIE_Z)
    for i in range(2):
        fixed += r92.anchor(i) + r92.arm(i)
    # As R92: keep the outside shell solid across any buried sub-bead air pocket, and say what was closed.
    exterior, *rest = sorted(fixed.decompose(), key=lambda part: -part.volume())
    hidden = [dict(volume_mm3=round(float(p.volume()), 5), box=[round(float(x), 3) for x in p.translate(shift).bounding_box()]) for p in rest]
    assert all(abs(h["volume_mm3"]) < HIDDEN_VOID_LIMIT for h in hidden), hidden
    return exterior.translate(shift), catch.translate(shift), tuple(str(h) for h in hidden if abs(h["volume_mm3"]) > 1e-6)


def _shave_rail(fixed):
    """R93's guarded shave of the retired rail's footprint, at the place R93 shaved it: the rail is
    old stock and does not move with the board. Same boxes, same test, same refusal (design93.carrier)."""
    feet = fixed ^ r93.rail_feet()
    found = not feet.is_empty()
    top = float(feet.bounding_box()[5]) if found else r93.RAIL_SEAT_Z
    shaved = float(feet.volume()) if found else 0.0
    pieces = sorted((fixed - r93.rail_feet()).decompose(), key=lambda p: -p.volume())
    plain = found and top <= r93.RAIL_SEAT_Z + r93.RAIL_STUMP + 0.04 and shaved < 6.0 and all(abs(p.volume()) < 1e-4 for p in pieces[1:])
    return (pieces[0] if plain else fixed), dict(shaved_flush=plain, stood_up_to_z_mm=round(top, 3), volume_mm3=round(shaved, 3))


def carrier(shift=MOUNT_SHIFT, gain=WEB_GAIN):
    """The R94 holder and its side catch, board frame. Ethan's move is MOUNT_SHIFT; his thicker strip is WEB_GAIN."""
    fixed, catch, hidden = _mount(tuple(float(x) for x in shift), float(gain))
    fixed, rail = _shave_rail(fixed) if r93.TRIM_RAIL_FEET else (fixed, "left as R92")
    NOTES.update(rail_footprint=rail, buried_air_pockets_closed=list(hidden))
    return fixed, catch


# ------------------------------------------------------------------ checks an author can run
def _span(shape, u, z0, z1, v0, v1):
    """Where a thin probe on the line (u, v0..v1), z0..z1 meets the shape: least and greatest v, or None."""
    hit = shape ^ b.box(u - 0.02, u + 0.02, v0, v1, z0, z1)
    if hit.is_empty():
        return None
    box = hit.bounding_box()
    return round(float(box[1]), 3), round(float(box[4]), 3)


def checks():
    """What the header promises, as arithmetic on the shapes themselves (board frame, as built)."""
    fixed, catch = carrier()
    u, v = EYES[SMALL]
    flat = v + POCKET_FLAT
    was_strip = R92_LIP_FRONT - r92.EYES[SMALL][1] - POCKET_FLAT       # 0.46
    strip = {name: _span(fixed, u, z0, z1, flat - 0.3, v + 2.6) for name, (z0, z1) in dict(foot_z_6p90=(6.88, 6.92), sill_z_7p20=(7.18, 7.22), sill_z_8p00=(7.98, 8.02), sill_z_9p20=(9.18, 9.22)).items()}
    for name, span in strip.items():
        # Under the sill the strip's face is R91's plug clearance, which only rode along: 0.41 as in R93. Above, R93's 0.46 plus the gain.
        want = R91_PLUG_FRONT - r92.EYES[SMALL][1] - POCKET_FLAT if name.startswith("foot") else was_strip + WEB_GAIN
        assert span and abs(span[0] - flat) < 0.002 and abs(span[1] - span[0] - want) < 0.002, (name, span, want)
    lip = strip["sill_z_8p00"][1]
    posts = [post(i) for i in range(2)]
    apart = float(np.linalg.norm(np.subtract(EYES[1], EYES[0])))
    assert abs(apart - float(np.linalg.norm(np.subtract(r93.EYES[1], r93.EYES[0])))) < 1e-9
    assert all(abs(float(p.volume() - r93.post(i).volume())) < 1e-3 for i, p in enumerate(posts))
    # Each post in its own pocket as in R93: the pocket moved with it, so nothing of the post is left inside the holder.
    bite = [round(float((fixed ^ p).volume()), 5) for p in posts]
    was = [round(float((r93.carrier()[0] ^ r93.post(i)).volume()), 5) for i in range(2)]
    assert all(abs(a - c) < 2e-3 for a, c in zip(bite, was)), (bite, was)
    return dict(shift_board_frame_mm=MOUNT_SHIFT, shift_assembly_frame_mm=[round(x, 5) for x in MOUNT_SHIFT_WORLD], web_gain_mm=WEB_GAIN,
                post_holes_uv_mm=EYES, post_hole_spacing_mm=round(apart, 4), pocket_flat_v_mm=round(flat, 3), lip_front_v_mm=lip,
                strip_v_spans_mm=strip, strip_thickness_mm=round(lip - flat, 3), r93_strip_thickness_mm=round(was_strip, 3),
                nominal_plug_front_v_mm=round(v + PLUG_FRONT_FROM_HOLE, 3), nominal_plug_gap_mm=round(v + PLUG_FRONT_FROM_HOLE - lip, 3),
                post_overlap_with_holder_mm3=dict(r94=bite, r93=was), notes=dict(NOTES), physical_fit_verified=False)


def same_as_r93_when_unmoved():
    """With no move and no gain this module must build R93's holder exactly: that is what makes the
    restated R92 lip shapes and the carried-stock route trustworthy. Returns the two differences in mm3."""
    mine, catch = carrier((0.0, 0.0, 0.0), 0.0)
    theirs, their_catch = r93.carrier()
    extra, missing = float((mine - theirs).volume()), float((theirs - mine).volume())
    catch_change = float((catch - their_catch).volume() + (their_catch - catch).volume())
    assert extra < 1e-3 and missing < 1e-3 and catch_change < 1e-6, (extra, missing, catch_change)
    return dict(extra_mm3=round(extra, 6), missing_mm3=round(missing, 6), catch_change_mm3=round(catch_change, 9))


# ------------------------------------------------------------------ export
FILES = {CARRIER: "key-carrier.stl"}
RELEASE = "key-carrier-release.stl"      # the viewer's morph target: the same triangles with the side catch bent out of the board's way


def print_shapes():
    """The holder and the two posts, assembly frame. The posts are R93's solids carried with the
    board, so printed R93 posts are these posts; only the holder is new plastic."""
    fixed, catch = carrier()
    return {
        CARRIER: b.to_world(fixed + catch),
        **{name: b.to_world(post(i)) for i, name in enumerate(NAMES)},
    }


def catch_release(folder):
    """The viewer's bent-catch copy of the holder just written to folder. This is R91's own recipe
    (catch91.viewer_target), read in the mounted-board frame so the catch's root, head and travel
    are R91's numbers although the catch has moved. Its guards against moving anything but the
    finger are R91's and still apply."""
    import catch91

    folder = Path(folder)
    mount = SimpleNamespace(TARGET=folder / FILES[CARRIER], MODELS=folder, CATCH_ROOT=base.CATCH_ROOT, CATCH_HEAD=base.CATCH_HEAD,
                            CATCH_MOTION=base.CATCH_MOTION, b=SimpleNamespace(board_matrix=mount_matrix))
    plain, catch91.d = catch91.d, mount
    try:
        return catch91.viewer_target()
    finally:
        catch91.d = plain


def save_carrier(path, shape):
    """Discard only facets that collapse under STL vertex merging."""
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
    a, b_index, c = mesh.faces.T
    keep = (a != b_index) & (b_index != c) & (c != a)
    assert not keep.all(), "The STL needs a topology repair beyond collapsed facets"
    facets = np.frombuffer(raw, dtype="V50", offset=84, count=count)
    # Keep original triangle coordinates and normals. The discarded facets
    # have repeated vertices in the receiving reader and enclose no volume.
    path.write_bytes(raw[:80] + struct.pack("<I", int(keep.sum())) + facets[keep].tobytes())
    closed = b.trimesh.load_mesh(path)
    assert closed.is_volume and np.array_equal(closed.bounds, mesh.bounds)
    assert abs(closed.volume - mesh.volume) < 1e-8


def export(folder=MODELS):
    """Write the moved holder, its bent-catch viewer copy and the two carried posts into folder.
    Nothing outside folder is written; R93's files and the paddle are left alone."""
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
