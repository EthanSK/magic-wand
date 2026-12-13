"""R104 key holder: the R102 holder with the leftover slits, ridges and marks taken off. No key,
socket, board, catch, hinge or rod fit is redrawn. Run this file to write the cleaned-only holder
and its bent-catch copy into exports/cleaned-only, and exports/clean104.json. click104.py takes
clean() from here, adds the paddle's pockets and the deck openings, and writes the final pair in
exports/. Not sliced, printed or fitted.

Remove the accidental bottom-left slit, ridges and legacy OP1 pads.
Protect the solder covers, catch flex cuts and both board supports.

What was found on the R102 mesh, and what is done about it (all in the frame of R53 to R102: the
rod along Y through X = Z = 0, +Z toward the thumb, +Y the hinge end, mm; deck Z 7.27 to 11.12):

1. The slit beside the bottom left key. R77 made that key's seat by copying the right-hand seat
   42 mm across. The copy brought the right bank's rounded outer edge with it, so the seat ended
   in a rounded edge in the middle of the deck with a through gap beside it (X -12.0 to -11.55,
   Y -8.8 to 8.65, wider at both faces and at the front corner). It is filled, corner included:
   the deck is one flat piece there now. The
   small pocket over that socket's solder tab is kept, at the height the deck beside it already
   gives it.

2. The raised line and wedge left of that slit. R77's copy stopped 0.02 mm above the deck, so
   whatever the old left bank had above the deck stayed, hovering over the new seat: a ridge up
   to 0.3 mm high all the way up the bank at X -12.7 and a wedge at the front. They are taken
   off, and the shallow groove beside the ridge on the upper bank is filled level.

3. Marks of the slide-in retainer that R86 retired. Its rails were cut off 0.24 mm above the
   deck and its seat lies 0.03 mm above and 0.1 mm below the deck in strips. Everything between
   the deck top and 0.38 mm above it on the centre deck is planed to the deck, and the two low
   strips beside the OP1 board are filled level. Anything taller is left exactly as it is.

4. The two pads beside the OP1 board's right edge. R95 lowered them to the board's seat, which
   left two seat-high islands on a floor 0.8 mm lower. Nothing rests on them (the board sits on
   its own seat and is located by the two posts), so they come down to that floor.

5. A 0.07 mm fin standing on the deck at X 12.7, the sliver of an old ramp just before the right
   ear, and paper-thin flakes of no volume inside the mesh at X +-12.7. Removed.

Looked at and left, because they are in use: the catch finger's two slots and its pointed tail,
its hook and run-in; the diagonal bar by the board's connector end and the step beside the top
right key (not identified, so not touched); every key and socket opening and the three solder
bumps; the old latch pass inside the upper left bank (roofed, not seen from outside; it is not
known if a lead uses it); the fin pockets, ears and hinge; everything under the deck. A faint
seam along the very front of the bottom left key (0.14 mm deep) is filled only where the old
front edge stands full height beside it.

How it is made: the R102 mesh is loaded (SHA-256 checked), blocks are added and cut, the largest
piece is saved by R95's own writer, and the bent-catch copy is made from the saved file by R91's
recipe, as R95 and R100 made theirs. The catch itself is not touched.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design100 as r100

b, mf, r95 = r100.b, r100.mf, r100.r95
HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
SOURCE = HERE.parent / 'carbon-rod-holders-r102-rod-grip' / 'exports' / 'key-carrier.stl'
SOURCE_SHA = '0e6b25917ee25bbaa55303e44938ac2fc8d497a0f64c28ed63fdcd692918ec45'
DECK_TOP, DECK_UNDER = r100.DECK_TOP, r100.DECK_UNDER     # 11.12 and 7.27
board = lambda u0, u1, v0, v1, z0, z1: b.to_world(b.box(u0, u1, v0, v1, z0, z1))      # a box given in the OP1 board's frame
ROUND = mf.JoinType.Round

# ------------------------------------------------------------------ 1. the slit beside the bottom left key
# Close the unwanted slit just to the right of the bottom-left key.
SLIT_X = (-13.15, -11.50)        # from inside the copied seat's rounded edge (just clear of the switch recess at -13.2) to inside the centre deck's wall at -11.55
SLIT_Y = (-8.82, 8.95)           # R77's copy box ran Y -8.8 to 8.65; 0.3 into the whole deck behind it
SLIT_FRONT = -6.60               # in front of this the deck's underside tapers up to the front edge: there the fill follows the centre deck's own section
CORNER = (-14.60, -7.25)         # the copied seat's rounded front corner: in front of Y -7.25 (the key opening ends at -7.06) the fill starts this far left, so no corner notch is left
TAB_Y, TAB_TOP = (1.95, 5.35), 8.70      # the pocket the centre deck already has over the bottom left socket's solder tab: the fill carries it across, no lower
# ------------------------------------------------------------------ 2. what hovers over the left bank
EAR_FACE = float(np.float32(r100.EAR_Y[0]))      # the front face of R100's two ears, as the mesh stores it: cuts end exactly on it, so the ears are not shaved and no film is left
assert abs(EAR_FACE - 27.30) < 1e-5, EAR_FACE
BANK_STRIP = (-15.20, -11.50, -9.30, EAR_FACE)   # X and Y of the ridge and the front wedge; it laps 0.05 onto the centre deck's strip and stops on the face of R100's left ear
OVER = 12.70                     # nothing that is taken stands higher than this
GROOVE = (-13.90, -12.50, 10.90, 26.85, 10.70)   # the shallow groove beside the ridge on the upper bank: X, Y, and how deep the fill starts
# ------------------------------------------------------------------ 3. the retired slider's marks on the centre deck
CENTRE = (-11.55, 12.60, -9.00, 25.95)           # the deck between the two key banks, up to the paddle's fin pockets
MARK_TOP = 11.50                 # the rails were cut at 11.36: all of their stubs end below this
TALL_ROOM = 0.60                 # round anything that goes on above MARK_TOP (hook, bar, stops), this much of deck is left as it is
KEEP = (lambda: board(-7.00, -2.40, -12.0, 9.6, 9.0, 13.0) + b.box(9.30, 12.75, 4.90, 14.10, 11.0, 13.0) + b.box(11.15, 12.75, 12.80, 22.90, 11.0, 13.0))
#                                  the catch and its slots; the bar by the connector end; the step beside the top right key
LOW_STRIPS = ((-9.80, -7.05, -9.6, 17.6), (6.55, 9.60, -9.6, 9.6))     # board frame u, v: the retainer seat's two low strips, 0.1 mm under the deck
STRIP_FROM = 10.84               # a strip is filled only where plastic already stands this high
FRONT_ROUND = -8.25              # the centre deck's front edge starts to round over in front of this: no fill there
# ------------------------------------------------------------------ 4. the two lowered pads right of the OP1 board
PAD_V, PAD_U1 = (-5.40, 9.25), 6.55              # along the board, and out to just short of the deck's wall (6.6)
PAD_Z = (9.402, 10.30)           # from just above the old floor (9.40) to just above the board's seat (10.20)
# ------------------------------------------------------------------ 5. the fin at X 12.7
FIN = (12.60, 12.75, -9.30, 9.60)
RAMP_STUB = (12.25, 12.75, 23.00, EAR_FACE)      # the twin, on the right, of the old cheek ramp's sliver that ends the left ridge; it stops on the face of R100's right ear
# ------------------------------------------------------------------ the front seam of the bottom left key
SEAM = (-29.55, -11.50, -8.84, -8.25, 10.90)     # filled only where the old front edge is at full height just in front (see front_seam)


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def along_x(section, x0, x1):
    """A (Y, Z) outline carried from x0 to x1."""
    return mf.Manifold.extrude(section, x1 - x0).transform([[0, 0, 1, x0], [1, 0, 0, 0], [0, 1, 0, 0]])


def section_yz(shape, x):
    return shape.transform([[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 0]]).slice(float(x))


def rect(a0, a1, b0, b1):
    return mf.CrossSection.square((a1 - a0, b1 - b0)).translate((a0, b0))


def slit_fill(body):
    """The gap beside the bottom left key, closed. Behind the front taper it is a plain block the deck's own
    thickness. At the front the centre deck's underside rises to its front edge, so there the block takes the
    centre deck's section, just inside its wall, and ends flush with it. The solder tab's pocket stays open."""
    block = b.box(*SLIT_X, SLIT_FRONT, SLIT_Y[1], DECK_UNDER, DECK_TOP)
    centre = section_yz(body, SLIT_X[1] + 0.05)
    front = along_x(centre ^ rect(SLIT_Y[0], SLIT_FRONT + 0.02, DECK_UNDER - 0.3, DECK_TOP + 0.005), *SLIT_X)
    corner = along_x(centre ^ rect(SLIT_Y[0], CORNER[1], DECK_UNDER - 0.3, DECK_TOP + 0.005), CORNER[0], SLIT_X[0] + 0.05)
    return (block + front + corner) - b.box(SLIT_X[0] - 0.1, SLIT_X[1] + 0.1, *TAB_Y, DECK_UNDER - 1.0, TAB_TOP)


def groove_fill():
    x0, x1, y0, y1, z0 = GROOVE
    return b.box(x0, x1, y0, y1, z0, DECK_TOP)


def front_seam(body):
    """R77's copied seat rounds over 0.14 mm just behind the old front edge, which leaves a faint groove along
    the key's front. It is filled level, but only along the stretch where the old edge in front of it stands
    at the deck's full height: where the old edge itself is rounded, there is no groove to fill."""
    x0, x1, y0, y1, z0 = SEAM
    standing = body ^ b.box(x0, x1, y0 - 0.05, y0 - 0.01, DECK_TOP - 0.03, DECK_TOP - 0.01)
    spans = []
    for piece in standing.decompose():
        lo, hi = float(piece.bounding_box()[0]), float(piece.bounding_box()[3])
        if hi - lo > 0.5:
            spans.append((lo, hi))
    return b.union([b.box(lo, hi, y0, y1, z0, DECK_TOP) for lo, hi in spans]), spans


def low_strips(body):
    """The retainer seat's two strips that lie 0.1 mm under the deck, raised to it. Only where plastic already
    stands within 0.3 mm of the deck top, and not within 0.15 mm of any edge, so no pocket or rounded edge is squared."""
    standing = body.slice(STRIP_FROM).offset(-0.15, ROUND)
    column = mf.Manifold.extrude(standing, DECK_TOP - STRIP_FROM).translate((0., 0., STRIP_FROM))
    zones = b.union([board(u0, u1, v0, v1, STRIP_FROM - 0.1, DECK_TOP + 0.1) for u0, u1, v0, v1 in LOW_STRIPS])
    return column ^ zones ^ b.box(CENTRE[0], CENTRE[1], FRONT_ROUND, CENTRE[3], STRIP_FROM - 0.1, DECK_TOP + 0.1)


def slider_marks(body):
    """Everything on the centre deck between the deck top and MARK_TOP: the retired slider's rail stubs and the
    film of its seat. What goes on above MARK_TOP is in use (the catch's hook, the bar by the connector, the
    board's stops), so it is left with TALL_ROOM of deck round it, and the named places in KEEP are not touched."""
    band = b.box(*CENTRE[:2], *CENTRE[2:], DECK_TOP, MARK_TOP)
    tall = body.slice(MARK_TOP + 0.02).offset(TALL_ROOM, ROUND)
    return band - mf.Manifold.extrude(tall, 1.2).translate((0., 0., DECK_TOP - 0.4)) - KEEP()


def pad_islands(body):
    """The two OP1 posts now retain the board. Remove the two old ridges,
    taken down to the floor beside the board. The cut starts just outside the board seat's own straight edge,
    which is found on the mesh, so the seat the board lies on is not shaved."""
    local = r100.stock.frame(body)
    edges = []
    for v in (1.5, 2.5, 3.5, 4.2):                                           # stations between the two pads, where only the seat's edge stands
        seat = local ^ b.box(2.0, 6.5, v - 0.05, v + 0.05, 9.95, 10.05)
        edges.append(float(seat.bounding_box()[3]))
    edge = float(np.median(edges))
    assert 3.0 < edge < 3.9 and max(edges) - min(edges) < 0.05, edges
    return board(edge + 0.002, PAD_U1, *PAD_V, *PAD_Z), edge


def clean(body):
    """The R104 holder from the R102 one, and what each step added or took (mm3)."""
    steps = {}

    def add(name, block, **more):
        nonlocal body
        new = r100._join(body, block)
        steps[name] = dict(added_mm3=round(float(new.volume() - body.volume()), 3), **more)
        body = new

    def cut(name, block, **more):
        nonlocal body
        new = body - block
        steps[name] = dict(removed_mm3=round(float(body.volume() - new.volume()), 3), **more)
        body = new

    source = body
    add('slit_beside_the_bottom_left_key_filled', slit_fill(source))
    add('groove_on_the_upper_left_bank_filled', groove_fill())
    seam, spans = front_seam(source)
    if spans:
        add('front_seam_of_the_bottom_left_key_filled', seam, along_x_mm=[[round(lo, 2), round(hi, 2)] for lo, hi in spans])
    add('retainer_seat_low_strips_filled', low_strips(source))
    cut('ridge_and_wedge_over_the_left_bank', b.box(*BANK_STRIP[:2], *BANK_STRIP[2:], DECK_TOP, OVER))
    cut('fin_at_x_12p7', b.box(*FIN[:2], *FIN[2:], DECK_TOP, OVER))
    cut('old_ramp_sliver_before_the_right_ear', b.box(*RAMP_STUB[:2], *RAMP_STUB[2:], DECK_TOP, OVER))
    cut('slider_marks_on_the_centre_deck', slider_marks(source))
    islands, edge = pad_islands(source)
    cut('lowered_pads_beside_the_op1_board', islands, board_seat_edge_u_mm=round(edge, 3))
    pieces = sorted(body.decompose(), key=lambda s: -abs(s.volume()))
    loose = [round(abs(float(s.volume())), 5) for s in pieces[1:]]
    assert all(v < 1e-3 for v in loose), loose
    steps['flakes_of_no_volume_dropped'] = len(pieces) - 1
    return pieces[0], steps


# ------------------------------------------------------------------ checks on the result
def things_above(shape, level):
    rows = []
    for piece in (shape ^ b.box(-40, 40, -20, 27.2, level, 20)).decompose():
        if abs(piece.volume()) > 0.002:
            rows.append(dict(mm3=round(float(piece.volume()), 3), box_mm=[round(float(q), 2) for q in piece.bounding_box()]))
    return sorted(rows, key=lambda r: -r['mm3'])


def top_openings(shape):
    """Every opening in the top face 0.07 mm under the deck top, inside the outline: [area mm2, x0, y0, x1, y1]."""
    inside = shape.project().offset(-0.4, ROUND) ^ rect(-30.5, 30.5, -9.0, 27.0)
    rows = []
    for hole in (inside - shape.slice(DECK_TOP - 0.07)).decompose():
        if hole.area() > 0.02:
            rows.append([round(float(hole.area()), 2)] + [round(float(q), 2) for q in hole.bounds()])
    return sorted(rows, reverse=True)


def checks(old, new, steps):
    import check100 as c100

    touched = (b.box(SLIT_X[0] - .05, SLIT_X[1] + .05, SLIT_Y[0] - .05, SLIT_Y[1] + .05, DECK_UNDER - .35, DECK_TOP + .05)
               + b.box(CORNER[0] - .05, SLIT_X[0], SLIT_Y[0] - .05, CORNER[1] + .05, DECK_UNDER - .35, DECK_TOP + .05)
               + b.box(RAMP_STUB[0] - .05, RAMP_STUB[1] + .05, RAMP_STUB[2] - .05, RAMP_STUB[3] + .05, DECK_TOP - .01, OVER + .05)
               + b.box(GROOVE[0] - .05, GROOVE[1] + .05, GROOVE[2] - .05, GROOVE[3] + .05, GROOVE[4] - .05, DECK_TOP + .05)
               + b.box(SEAM[0] - .05, SEAM[1] + .05, SEAM[2] - .05, SEAM[3] + .05, SEAM[4] - .05, DECK_TOP + .05)
               + b.box(BANK_STRIP[0] - .05, BANK_STRIP[1] + .05, BANK_STRIP[2] - .05, BANK_STRIP[3] + .05, DECK_TOP - .01, OVER + .05)
               + b.box(FIN[0] - .05, FIN[1] + .05, FIN[2] - .05, FIN[3] + .05, DECK_TOP - .01, OVER + .05)
               + b.box(CENTRE[0] - .01, CENTRE[1] + .01, CENTRE[2] - .01, CENTRE[3] + .01, STRIP_FROM - .05, MARK_TOP + .05)
               + board(3.0, PAD_U1 + .05, PAD_V[0] - .05, PAD_V[1] + .05, PAD_Z[0] - .05, PAD_Z[1] + .05))
    # Inside the named places the two holders are compared directly. Outside them the two are weighed slab by
    # slab along each axis: a stray cut or fill cannot balance itself in every slab of all three directions.
    old_in, new_in = old ^ touched, new ^ touched
    added, removed = new_in - old_in, old_in - new_in
    old_out, new_out = old - touched, new - touched
    low, high = np.array(old.bounding_box()[:3], float), np.array(old.bounding_box()[3:], float)
    drift = {}
    for axis, (name, step) in enumerate((('along_x', 6.), ('along_y', 6.), ('along_z', 2.))):
        rows = []
        for start in np.arange(np.floor(low[axis]) - 1., high[axis] + 1., step):
            slab = [-200., 200., -200., 200., -200., 200.]
            slab[2 * axis], slab[2 * axis + 1] = float(start), float(start + step)
            slab = b.box(*slab)
            rows.append([round(float(start), 1), round(float((new_out ^ slab).volume() - (old_out ^ slab).volume()), 4)])
        drift[name] = [row for row in rows if abs(row[1]) > 0.002]
    outside = dict(whole=round(float(new_out.volume() - old_out.volume()), 5), slabs_that_differ=drift)
    same_plastic = False
    if all(drift.values()):                                                  # where the first such difference lies, to 1/12 of a slab each way
        steps3 = (6., 6., 2.)
        cell = [drift[name][0][0] for name in ('along_x', 'along_y', 'along_z')]
        room = b.box(cell[0], cell[0] + 6., cell[1], cell[1] + 6., cell[2], cell[2] + 2.)
        was, now, fine = old_out ^ room, new_out ^ room, {}
        for axis, name in enumerate(('along_x', 'along_y', 'along_z')):
            rows = []
            for start in np.arange(cell[axis], cell[axis] + steps3[axis] - 1e-9, steps3[axis] / 12.):
                slab = [-200., 200., -200., 200., -200., 200.]
                slab[2 * axis], slab[2 * axis + 1] = float(start), float(start + steps3[axis] / 12.)
                slab = b.box(*slab)
                rows.append([round(float(start), 3), round(float((now ^ slab).volume() - (was ^ slab).volume()), 4)])
            fine[name] = [row for row in rows if abs(row[1]) > 0.0005]
        outside['first_difference_located'] = fine
        # A weight can differ with no plastic changed where a mesh touches itself (R77's copies do, under the old
        # ridge). So the spot is also cut level by level, every 0.01 mm: the same outline at every height means the
        # same plastic, and only then is the weight difference let through.
        if all(fine.values()):
            spot = rect(fine['along_x'][0][0] - 0.1, fine['along_x'][-1][0] + 0.6, fine['along_y'][0][0] - 0.1, fine['along_y'][-1][0] + 0.6)
            levels = np.arange(fine['along_z'][0][0] + 0.005, fine['along_z'][-1][0] + 2. / 12., 0.01)
            def unlike(z):                                                   # the two holders' own outlines at this height, less the named places' footprint there
                was, now = old.slice(z), new.slice(z)
                return float((((now - was) + (was - now)) - touched.slice(z) ^ spot).area())

            apart = max(unlike(float(z)) for z in levels)
            outside['outline_there_level_by_level'] = dict(levels=int(len(levels)), from_z=round(float(levels[0]), 3), to_z=round(float(levels[-1]), 3), largest_difference_mm2=round(apart, 5))
            same_plastic = apart < 0.002 and abs(outside['whole']) < 0.05 and all(len(rows) == 1 for rows in drift.values())
    change = float(new.volume() - old.volume())
    report = dict(volume_mm3=dict(r102=round(float(old.volume()), 3), r104=round(float(new.volume()), 3), added_in_the_named_places=round(float(added.volume()), 3),
                                  removed_in_the_named_places=round(float(removed.volume()), 3), change_not_in_those=round(change - float(added.volume() - removed.volume()), 3)),
                  changed_outside_the_named_places_mm3=outside,
                  box_mm=dict(r102=[round(float(q), 3) for q in old.bounding_box()], r104=[round(float(q), 3) for q in new.bounding_box()]))
    # The slit: is there still a way through, and is the tab's pocket still there?
    beside = b.box(-12.30, -11.60, SLIT_FRONT + 0.1, TAB_Y[0] - 0.05, DECK_UNDER + 0.05, DECK_TOP - 0.05) + b.box(-12.30, -11.60, TAB_Y[1] + 0.05, 8.6, DECK_UNDER + 0.05, DECK_TOP - 0.05)
    over = b.box(-12.30, -11.60, -8.2, 8.6, TAB_TOP + 0.05, DECK_TOP - 0.05)                # the gap everywhere but the tab's pocket and the tapered underside at the front
    pocket = b.box(-12.9, -11.6, TAB_Y[0] + 0.05, TAB_Y[1] - 0.05, DECK_UNDER + 0.05, TAB_TOP - 0.05)
    gap = beside + over
    report['slit'] = dict(open_mm3=dict(r102=round(float((gap - old).volume()), 3), r104=round(float((gap - new).volume()), 3)),
                          left_open_for_the_solder_tab_mm3=round(float((pocket - new).volume()), 3), of_that_pocket_mm3=round(float(pocket.volume()), 3),
                          through_from_above=bool(((new.project().offset(-0.4, ROUND) ^ rect(-13.6, -11.6, -8.2, 8.6)) - new.slice(DECK_TOP - 0.07)).area() > 0.01))
    report['standing_above_the_deck_top'] = dict(r102=things_above(old, DECK_TOP + 0.02), r104=things_above(new, DECK_TOP + 0.02))
    report['top_face_openings'] = dict(r102=top_openings(old), r104=top_openings(new))
    # Kept exactly: the catch, and everything the cuts were told to leave.
    kept = dict(catch_and_its_slots=board(-7.00, -2.40, -12.0, 9.6, 7.0, 13.0), hinge_ears_and_fin_pockets=b.box(-14, 14, 27.31, 48, 5, 17) + b.box(-11.4, 11.5, 26.0, 27.31, 5, 17),
                key_plate_openings=r100._both(b.box(13.95, 28.1, -7.2, 25.1, 8.5, DECK_TOP)), under_the_deck=b.box(-33, 33, -19, 48, -6, DECK_UNDER - 0.36),
                solder_bumps=r100._both(b.box(29.4, 32.4, -1, 27, 5.9, 10.3)))
    report['kept_exactly_mm3_changed'] = {k: round(float(((new ^ z) - (old ^ z)).volume() + ((old ^ z) - (new ^ z)).volume()), 5) for k, z in kept.items()}
    # New plastic against everything that moves past it or sits beside it.
    ref, skipped, module = c100.guide_solids()
    spaces = c100.r77.spaces()
    worst = lambda shapes: round(max((float((added ^ s).volume()) for s in shapes), default=0.), 5)
    posts = b.to_world(r100.r93.post(0)) + b.to_world(r100.r96.post(1))
    paddle = b.load(HERE.parent / 'carbon-rod-holders-r103-flush-paddle' / 'exports' / 'models' / 'Touch_Paddle-assembly.stl')
    bar = b.load(HERE.parent / 'carbon-rod-holders-r103-flush-paddle' / 'exports' / 'models' / 'Lift_Stop_Bar-assembly.stl')
    loading = []
    for index in (2, 3, 4, 5, 7):                                            # the R95 guide's own motions: plug, board on the plug, board down, mouse switch
        for name in ('plug', 'board', 'housing', 'switch'):
            solid, closed = c100.actor_solid('pin_hinge', name)
            if closed:
                loading += [solid.transform(c100.mat(sample[name])[:3].tolist()) for sample in module['steps'][index]['samples'][::4] if name in sample]
    report['new_plastic_into_mm3'] = dict(
        op1_parts_seated=worst(ref[k] for k in ('board', 'housing', 'plug', 'switch', 'plunger') if k in ref), op1_parts_on_their_way_in=worst(loading), poses_on_the_way_in=len(loading),
        both_posts=worst([posts]), r103_paddle_through_press_and_lift=worst(r100.rotate(paddle, a) for a in (-2.2, -1.0, 0., 0.5, 1.0, 1.3)), r103_lift_stop_bar=worst([bar]),
        key_spaces=worst(pose for poses in spaces.values() for pose in poses), key_space_poses=sum(len(p) for p in spaces.values()),
        nearest_to_r103_paddle_at_rest_mm=round(float(added.min_gap(paddle, 5.0)), 3))
    # The print pose R100 proposed (rear face down): anything that now starts in the air and did not before?
    now, was = c100.hanging(new, r100.REAR), c100.hanging(old, r100.REAR)
    fresh = [i for i in now if not any(c100.same_start(i, j) for j in was)]
    report['print_pose_rear_face_down'] = dict(hanging_starts=dict(r102=len(was), r104=len(now)), new_in_r104=fresh)
    failed = []
    outside['same_plastic_where_the_weights_differ'] = same_plastic
    weighs_other = abs(outside['whole']) > 0.01 or any(abs(d) > 0.01 for rows in drift.values() for _, d in rows)
    if (weighs_other and not same_plastic) or report['box_mm']['r102'] != report['box_mm']['r104']:
        failed.append('something changed outside the named places')
    if report['slit']['open_mm3']['r104'] > 0.02 or report['slit']['through_from_above'] or report['slit']['left_open_for_the_solder_tab_mm3'] < 0.5 * report['slit']['of_that_pocket_mm3']:
        failed.append('the slit is not closed, or the solder tab lost its pocket')
    if max(report['kept_exactly_mm3_changed'].values()) > 0.002:
        failed.append('a kept feature changed')
    if max(report['new_plastic_into_mm3'][k] for k in ('op1_parts_seated', 'op1_parts_on_their_way_in', 'both_posts', 'r103_paddle_through_press_and_lift', 'r103_lift_stop_bar', 'key_spaces')) > 0.002:
        failed.append('new plastic is in the way of a part')
    if fresh:
        failed.append('something new starts in the air in the print pose')
    report['steps'], report['failed'], report['passes'] = steps, failed, not failed
    return report


STAGE = OUT / 'cleaned-only'     # this file's own holder, before click104.py cuts its pockets and openings. The final pair in exports/ is click104.py's


def export():
    STAGE.mkdir(parents=True, exist_ok=True)
    assert digest(SOURCE) == SOURCE_SHA, 'the R102 holder is not the mesh R104 was drawn on'
    old = b.load(SOURCE)
    new, steps = clean(old)
    path = STAGE / 'key-carrier.stl'
    r95.save_carrier(path, new)
    release = r95.catch_release(STAGE)
    # The bent-catch copy must be the same triangles with only the catch moved.
    stl = np.dtype([('normal', '<f4', (3,)), ('v', '<f4', (3, 3)), ('attr', '<u2')])
    read = lambda p: np.frombuffer(Path(p).read_bytes(), stl, offset=84)
    rest, bent = read(path), read(release)
    assert len(rest) == len(bent), 'the bent-catch copy has other triangles'
    move = np.linalg.norm(bent['v'].astype(float) - rest['v'].astype(float), axis=2)
    where = rest['v'][move > 0].astype(float)
    report = checks(old, b.load(path), steps)
    report.update(revision='R104', physical_fit_verified=False, sliced=False, source=dict(file=str(SOURCE.relative_to(HERE.parent)), sha256=SOURCE_SHA),
                  stage='cleaned-only holder, written to exports/cleaned-only; the final holder in exports/ is written by click104.py from clean()',
                  written={STAGE.name + '/' + path.name: dict(sha256=digest(path), triangles=int(len(rest))), STAGE.name + '/' + release.name: dict(sha256=digest(release), triangles=int(len(bent)))},
                  bent_catch_copy=dict(recipe='R91 catch91.viewer_target through design95.catch_release, on the saved R104 file', corners_moved=int((move > 0).sum()), largest_move_mm=round(float(move.max()), 4),
                                       moved_box_mm=[round(float(q), 2) for q in np.r_[where.min(0), where.max(0)]]),
                  frame='as R53 to R102, no transform', source_sha256={'design104.py': digest(HERE / 'design104.py')})
    if not (0.6 < report['bent_catch_copy']['largest_move_mm'] < 0.7 and report['bent_catch_copy']['corners_moved'] > 30):
        report['failed'].append('the bent-catch copy is not R91\'s bend')
        report['passes'] = False
    (OUT / 'clean104.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


if __name__ == '__main__':
    made = export()
    for key in ('volume_mm3', 'changed_outside_the_named_places_mm3', 'slit', 'kept_exactly_mm3_changed', 'new_plastic_into_mm3', 'print_pose_rear_face_down', 'steps', 'written', 'bent_catch_copy'):
        print(key, made[key], flush=True)
    print('standing above the deck top, R102:', made['standing_above_the_deck_top']['r102'], flush=True)
    print('standing above the deck top, R104:', made['standing_above_the_deck_top']['r104'], flush=True)
    print('top openings R102:', made['top_face_openings']['r102'], flush=True)
    print('top openings R104:', made['top_face_openings']['r104'], flush=True)
    print('FAILED' if made['failed'] else 'passed', made['failed'], flush=True)
    sys.exit(0 if made['passes'] else 1)
