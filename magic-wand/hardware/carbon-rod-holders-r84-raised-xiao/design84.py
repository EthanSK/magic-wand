"""R84 XIAO holder: the board, its keeper slots and the USB end all sit 3.3 mm higher over the
rod, the space under the board is left open for the wires, and the outside end face has a
small rounded opening the size of the USB socket. Run this file to export the holder and
write raised84.json. The keeper is R83's, unchanged; it is not printed again.

Built from the fitted R25 holder mesh (the body R83 also started from). R83's sources and
exports are not touched.

Ethan, after printing R83: the hole where the USB goes is still massive, at the very end
where you plug it in; and the slots are still too low, they need to come up a good few
millimetres, about a third of a centimetre, because the cables come out under the board
there and are thick, about a centimetre. And of the opening: it needs to be just wide
enough that the USB plug actually goes in.

Raising it. Above Z 7.20 the R25 holder is two long side rails (board seats, walls, corner
guides, keeper posts and grooves, USB hoop) and the latch hill between them. Below it are
the rod rings, a deck over the rod and six sloping arms that carry the rails. Everything
above 7.20 moves up 3.3 mm as one piece, so board, keeper, latch and USB keep exactly the
fit they had with each other. Nothing under the board moves up with it: the deck and the
arms stay where they were, and the room under the board grows from 3.0 to 6.3 mm over the
deck, 14.6 mm wide between the rails. The rails are carried by the arms, each continued up
along its own 45 degree lean (so it prints as it did, hanging from the rail).

The wires' way out. The 10 mm Ethan estimates does not fit as a round bundle under the
board: over the rod there is 8.1 mm from its top to the board and 6.3 mm over the deck. A
joined bundle lies flat and leaves past the near end beside the rod. The first candidate
put a 3 mm fin on the centre line under the latch and carried the left near arm up whole;
Astra's joined test sleeve (10 x 3 mm, bending left) met both. Now the latch block stands
on a fin right of centre (X 0.7 to 1.5, with a wider foot on its right) and is corbelled
out over it at 45 degrees; the left near arm goes up only as a 1.4 mm web at its outer edge;
the loose top of that arm is gone and the lower inner edge of the board's rear-left seat
block is eased. From the left rail to X 0.7 nothing stands between deck and board, and
behind the board's end the way is open from X -10 to the latch. The sleeve as Astra drew
it lies within 0.1 to 0.24 mm of the board's underside and still meets the underside of
the rear-left seat, which is kept because it is that corner's only support. Laid 0.4 to 0.8 mm lower it runs clear
in one piece; raised84.json has both. It is a soft bundle that is tucked under the board's
rear-left corner by hand: no rigid 10 mm sleeve can come straight down past the latch.

USB end. The outside face is a 0.6 mm wall on the print bed with one opening, 10.14 x
4.15 mm with four R 1.58 corners, round the socket's 8.94 x 3.21 mm rim. That only works
if the board cannot slide or turn back when the plug is pushed in. The first candidate's
stops met only the board's rounded rear corners: turned 2.25 degrees and slid aside, one
corner slipped past its stop and the plug's moulding cut 0.09 mm into the face. Now each
stop reaches inboard past the end of the board's straight rear edge, so whichever side
tries to go back is held on the flat. The board is not squeezed: it has 0.10 mm behind and
0.345 mm in front, a 21.40 mm pocket for a 20.955 mm board. With the board hard back the
reference moulding still ends 0.05 mm outside the face; that is the whole margin, because
the stop's face has to lie on a print layer (see REAR_FACE_Y). Two small pads behind the
face stop the board 0.345 mm forward, with a sloped top to lead its nose down, so the board
itself stays 0.2 mm off the thin wall. Pushed forward against those pads while it is
lowered from 6 degrees to flat, the board comes in without any offset judged by eye.

Limits. The reference moulding (12.6 x 6.7 mm, its face 0.15 mm outside the holder's face
with the board at nominal) is not Ethan's cable. The sleeve is Astra's assumption, not a measurement of Ethan's wires. Print
layers of 0.2 mm from the bed are assumed for the stops. Nothing here has been sliced or
printed. Coordinates as R17 to R83: X across the board, +Y toward USB, +Z above the board, mm.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r83-wired-xiao'))
import design83 as r83  # noqa: E402

r25, h, h17, h19, latch = r83.r25, r83.h, r83.h17, r83.h19, r83.latch
HOLDER, KEEPER = r83.HOLDER, r83.KEEPER
R25_HOLDER_SHA = r83.R25_SHA[HOLDER]
R83_KEEPER = r83.OUT / f'{KEEPER}-assembly.stl'
R83_KEEPER_SHA = '94e8d294c2c931e6883e1be54726cd9ffce96098de4b3a7915bdad72954738ef'    # the printed R83 keeper, reused as it is

# ------------------------------------------------------------------ raising the board, its slots and the USB end
LIFT = 3.30                      # Ethan: "maybe like a third" of a centimetre
SPLIT_Z = 7.20                   # underside of the two side rails (the six arms are separate up to 7.18): all that locates board, keeper and USB is above this
DECK_Z = 5.50                    # inside the deck over the rod, where the latch fin's forward slope lands
FAR_FROM_Y = 20.5                # sections in front of this belong to the frame on the print bed
BOARD_Z = (8.80 + LIFT, 10.05 + LIFT)
# ------------------------------------------------------------------ one open way out for the joined lower loom
# Astra's test sleeve (two battery leads joined in one jacket, 10 x 3 mm where it leaves, bending left to pass beside the rod) met
# the centre latch fin and the left near arm. The fin now stands only right of centre, the latch block is corbelled out over it at
# 45 degrees, and the left near arm is carried up only by a 1.4 mm web at its outer edge. From the left rail to X 0.7 nothing stands
# between the deck and the board, and behind the board's end the way is open from X -10 to the latch.
# Found by GPT-6.2 Astra. Fixed by Claude Fable 5.2.
FIN_X = (0.70, 1.50)             # the latch fin under the latch block (first drawn -1.5 to 1.5)
FIN_FOOT = 2.30                  # lower down the fin widens to here on its right, the side away from the wires
CORBEL_TOP = 12.50               # the latch block's left underside rises at 45 degrees from the fin to here; the ridge floor is at 12.75
NEAR_LEFT_WEB = 1.40             # what is left of the left near arm's continuation, at its outer edge: three roads wide, still under the rail's own width
ARM_TOP_CUT = dict(x=(-10.0, -7.0), y=(-1.7, 2.6), z=(SPLIT_Z - .05, SPLIT_Z + .55))   # before the lift: the thin top of that arm, which reached in
#                  under the board's rear-left seat. With the arm gone beneath it, it was a loose 0.4 mm sheet across the wires' way out
SEAT_EASE = 0.46                 # 45 degree chamfer on the lower inner edge of the board's rear-left seat block; the seat's top is not touched
LOOM_DROP = (0., .40, .80, .80, .80, .80, .80)  # the same sleeve laid this much lower, station by station: unchanged at the leads, then under the
#                  rear-left seat (underside 11.10) and the shelf beside it. Its sections and its place in plan are Astra's
LOOM_SEAT_DY = 0.12              # Astra's seated board offset for the sleeve check
# ------------------------------------------------------------------ the board's fore-and-aft stops
LAYER = 0.20                     # assumed print layer, counted from the front face on the bed. Astra's slice decides; see REAR_FACE_Y
REAR_STOP = dict(x=(7.30, 8.65), y=(-.15, 1.313), z=(8.76, 9.78))     # before the lift: Astra's gauge on each rear corner seat (its Y face is replaced below)
# Those two contacts met only the board's rounded corners. Yawed 2.25 degrees and slid 0.31 mm aside, one corner slipped inboard
# of its stop and went back, and the plug's moulding came 0.09 mm into the end face. Found by GPT-6.2 Astra. Fixed by Claude Fable 5.2.
# Each stop now reaches inboard past the end of
# the board's straight rear edge (X 6.985), so the straight edge itself is held on whichever side tries to go back.
STOP_PAST_FLAT = 1.00            # how far inboard of the straight edge's end each stop reaches: the edge's end moves up to 0.64 mm inboard with side float and yaw
# The stop's face is the first layer of the stop to print, so it can only lie on a layer plane: 1.40 (0.10 mm into the board's
# nominal place) or 1.20 (0.10 mm behind it). The gauge's 1.313 would have printed as 1.40. 1.20 is chosen: the pocket between
# stops and pads is then 21.40 mm for a 20.955 mm board, and the plug's reference moulding still ends 0.05 mm outside the face.
# At 1.40 the moulding would have 0.25 mm but the pocket only 21.20, with no measurement of Ethan's board edge to justify it.
REAR_FACE_Y = 1.20
STOP_EASE = 0.60                 # the stop's inner top corner is cut at 45 degrees, so its first layer has no long corner in the air
SHELF_OUTER = 7.32               # a shelf under each stop grows from the seat block's inner face (X 7.30) at 45 degrees in plan, so it prints without support
SHELF_UNDER = dict(right=7.80, left=8.26)       # before the lift: the shelf's underside. Full seat depth on the right; thinner on the left, over the wires
FRONT_PAD = dict(x=(5.50, 6.90), z=(8.55, 10.00), forward=0.345, lead=0.20)  # before the lift: the board's bare front edge stops here, 0.345 mm forward of nominal: the pad is one more layer on the wall.
#                  At 0.25 the tilted board had only 0.06 mm to spare between the two sets of stops on its way in
BOARD_FRONT_Y = 22.255
# ------------------------------------------------------------------ the USB end face
FRONT_Y, FACE = 23.40, 0.60      # the holder's front face, and the wall on it: three layers on the bed
FACE_HALF, FACE_Z = 7.35, (6.90, 13.75 + LIFT)        # the wall spans the old window and runs down over the raised band
MOUTH = dict(width=10.14, height=4.15, radius=1.58, centre_x=-.01, bottom_z=9.55 + LIFT)   # Astra's four-corner gauge round the 8.94 x 3.21 rim
PLUG = r83.PLUG                  # the reference cable moulding, 12.6 x 6.7 mm; not Ethan's cable


def _slab(section, z0, z1):
    return mf.Manifold.extrude(section, z1 - z0).translate((0, 0, z0))


def _pieces(body):
    """What carries the rails, just under them: six arms, the latch hill and the two halves of the front frame. — Claude Fable 5.2"""
    arms, hill, far = [], [], []
    for piece in body.slice(SPLIT_Z - .02).decompose():
        if piece.area() < .05:
            continue
        x0, y0, x1, y1 = (float(v) for v in piece.bounds())
        (far if y0 > FAR_FROM_Y else hill if x0 < 0 < x1 else arms).append(piece)
    assert len(arms) == 6 and len(hill) == 1 and len(far) == 2, (len(arms), len(hill), len(far))
    return arms, hill[0], far


def raised(body):
    """The R25 holder with everything above the rails' underside lifted LIFT, and only its carriers
    made taller. Ethan needs the slots higher because thick wires leave under the board: the
    deck and arms under the board stay low, so the extra height is all room for them. — Claude Fable 5.2"""
    low = body ^ h.box(-40, 40, -40, 60, -40, SPLIT_Z - .005)             # just under the rails' own underside, so no zero-thickness skin of it is kept
    high = body ^ h.box(-40, 40, -40, 60, SPLIT_Z, 60)
    # Rear-left corner, where the joined wires leave: take away the loose top of the near arm, and ease the lower inner edge of
    # the board's seat block there. The board still rests on the same seat top; the wires get the corner under it.
    c = ARM_TOP_CUT
    high -= h.box(*c['x'], *c['y'], *c['z'])
    # (the block's front lip hangs 0.2 mm lower, to 7.60, so the cut starts below that)
    ease = [(-7.30 - SEAT_EASE, 7.50), (-7.20, 7.50), (-7.20, 7.80 + SEAT_EASE), (-7.30, 7.80 + SEAT_EASE), (-7.30 - SEAT_EASE, 7.80)]     # anticlockwise in (X, Z), before the lift
    ease = mf.CrossSection([np.array(ease)])
    assert ease.area() > .1, 'the seat ease is inside out'
    high = (high - r83._along_y(ease, -.75, 3.60)).translate((0, 0, LIFT))
    arms, hill, far = _pieces(body)
    parts = [low, high]
    for arm in arms:
        x0, y0, x1, y1 = (float(v) for v in arm.bounds())
        if x1 < 0 and y0 < 0:
            # Left near arm: the joined loom leaves under the rail here. Only a web at the arm's outer edge goes up to the rail.
            arm = arm ^ mf.CrossSection.square((NEAR_LEFT_WEB, 40.)).translate((x0, -20.))
        # Each arm hangs from its rail on a 45 degree lean toward the print bed. Carry that lean on up to the lifted rail.
        top = (arm + arm.translate((0., LIFT))).hull()
        parts.append(mf.Manifold.batch_hull([_slab(arm.hull(), SPLIT_Z - .02, SPLIT_Z), _slab(top, SPLIT_Z + LIFT, SPLIT_Z + LIFT + .02)]))
    for piece in far:
        parts.append(_slab(piece, SPLIT_Z - .02, SPLIT_Z + LIFT + .02))                 # on the bed: straight up
    # The latch hill grows from the deck on a 45 degree forward slope. The lifted crest needs the same slope under it, 3.3 mm higher.
    x0, yr, x1, yf = (float(v) for v in hill.bounds())
    top = SPLIT_Z + LIFT + .02
    low_z = SPLIT_Z - .02
    sink = .06                                                           # the fin's underside lies this far inside the old hill's slope, not on it
    fin = [(yr, low_z), (yf - sink, low_z), (yf - sink + low_z - DECK_Z, DECK_Z), (yf + top - DECK_Z, DECK_Z), (yf, top), (yr, top)]      # anticlockwise in (Y, Z)
    section = mf.CrossSection([np.array(fin)])
    assert section.area() > 1., 'the latch fin is inside out'
    fin = mf.Manifold.extrude(section, FIN_FOOT - FIN_X[0]).transform([[0, 0, 1, FIN_X[0]], [1, 0, 0, 0], [0, 1, 0, 0]])
    # The latch has to click as it did on the solid hill. The fin is only 0.8 mm under the block, so it is given a foot: on its
    # right it widens at 45 degrees to 1.6 mm. The left side stays a flat wall, for the wires.
    run = FIN_FOOT - FIN_X[1]
    shoulder = mf.CrossSection([np.array([(FIN_X[1], top), (FIN_FOOT + .05, top - run - .05), (FIN_FOOT + .05, top + .1), (FIN_X[1], top + .1)])])
    assert shoulder.area() > .1, 'the fin shoulder cut is inside out'
    parts.append(fin - r83._along_y(shoulder, yr - 1., yf + 8.))
    whole = mf.Manifold.batch_boolean(parts, mf.OpType.Add)
    # The lifted latch block overhangs the fin on its left. Its underside there is cut to a 45 degree corbel, so it prints
    # from the fin outward and the loom has the room beneath. The ridge and its floor (12.75 up) are not touched.
    base = SPLIT_Z + LIFT - .01
    corbel = [(FIN_X[0], base), (FIN_X[0] - (CORBEL_TOP - base), CORBEL_TOP), (-2.3, CORBEL_TOP), (-2.3, base)]
    cut = mf.CrossSection([np.array(corbel)])
    assert cut.area() > 1., 'the corbel cut is inside out'
    return whole - r83._along_y(cut, yr - .3, yf + .3)


def mouth_section():
    """The opening in (X, Z): four rounded corners round the socket's rim. Ethan wants the hole at the very end to match the USB. — Claude Fable 5.2"""
    m = MOUTH
    box = mf.CrossSection.square((m['width'], m['height'])).translate((m['centre_x'] - m['width'] / 2, m['bottom_z']))
    return box.offset(-m['radius'], mf.JoinType.Round).offset(m['radius'], mf.JoinType.Round, 2., 64)


def end_face():
    wall = h.box(-FACE_HALF, FACE_HALF, FRONT_Y - FACE, FRONT_Y, *FACE_Z)
    return wall - r83._along_y(mouth_section(), FRONT_Y - FACE - .1, FRONT_Y + .1)


def straight_rear_edge_end():
    """Where the board's straight rear edge ends and its corner begins, from the board outline itself. — Claude Fable 5.2"""
    points = np.vstack([np.asarray(ring) for ring in h19.board_outline().slice(9.4).to_polygons()])
    return round(float(points[points[:, 1] < points[:, 1].min() + .0005][:, 0].max()), 3)


def rear_stops():
    """Flat contacts behind the board's bare rear edge, from each corner seat inboard past the end of the straight
    edge: the board cannot slide back when the plug is pushed in, and cannot turn one corner back past a stop.
    Nothing presses on the board: it has 0.10 mm behind and 0.345 mm in front of its nominal place.

    Printed front face down, the face of a stop is the start of the stop, over the space the board will lie in.
    So a shelf grows first, under the board's level, from the seat block's inner face at 45 degrees in plan; the
    stop then starts as a lip standing on that shelf, not as a tongue in the air. — Claude Fable 5.2"""
    s = REAR_STOP
    assert abs((FRONT_Y - REAR_FACE_Y) / LAYER - round((FRONT_Y - REAR_FACE_Y) / LAYER)) < 1e-6, 'the stop face is not on a layer plane'
    inner = straight_rear_edge_end() - STOP_PAST_FLAT
    z0, z1 = s['z'][0] + LIFT, s['z'][1] + LIFT
    lip = mf.CrossSection([np.array([(inner, z0), (s['x'][1], z0), (s['x'][1], z1), (inner + STOP_EASE, z1), (inner, z1 - STOP_EASE)])])     # anticlockwise in (X, Z)
    plan = mf.CrossSection([np.array([(inner, s['y'][0]), (SHELF_OUTER, s['y'][0]), (SHELF_OUTER, REAR_FACE_Y + SHELF_OUTER - inner), (inner, REAR_FACE_Y)])])    # anticlockwise in (X, Y)
    assert lip.area() > 1. and plan.area() > 1., 'a rear stop is inside out'
    stop = r83._along_y(lip, s['y'][0], REAR_FACE_Y)
    shelf = lambda under: _slab(plan, under + LIFT, BOARD_Z[0])              # its top is the seat's own level: a little more seat under the board
    return stop + stop.mirror((1, 0, 0)) + shelf(SHELF_UNDER['right']) + shelf(SHELF_UNDER['left']).mirror((1, 0, 0))


def front_pads():
    """Two pads behind the end face, one more layer on the wall. The board's bare front edge meets them 0.345 mm
    forward of nominal, clear of the socket and of the thin wall; their sloped tops lead the board's nose down as
    it is laid in. Pushed forward against them while it is lowered, the board finds its own place. — Claude Fable 5.2"""
    p = FRONT_PAD
    y0, y1 = BOARD_FRONT_Y + p['forward'], FRONT_Y - FACE + .01
    z0, z1 = p['z'][0] + LIFT, p['z'][1] + LIFT
    profile = [(y0, z0), (y1, z0), (y1, z1), (y0 + p['lead'], z1), (y0, z1 - p['lead'])]
    section = mf.CrossSection([np.array(profile)])
    assert section.area() > .1, 'a front pad is inside out'
    pad = mf.Manifold.extrude(section, p['x'][1] - p['x'][0]).transform([[0, 0, 1, p['x'][0]], [1, 0, 0, 0], [0, 1, 0, 0]])
    return r83._both(pad)


def holder(old=None):
    old = old or h.h22.read(r25.OUT / f'{HOLDER}-assembly.stl')
    whole = (raised(old) + end_face() + rear_stops() + front_pads()).simplify(.0001)
    pieces = sorted(whole.decompose(), key=lambda s: -abs(s.volume()))
    assert sum(abs(s.volume()) for s in pieces[1:]) < .01, [round(abs(s.volume()), 4) for s in pieces[1:]]
    return pieces[0]


# ------------------------------------------------------------------ checks
def _travel(body, board, direction, limit=.8, step=.002):
    return next((round(float(t), 3) for t in np.arange(0., limit, step) if h.vol(board.translate(tuple(np.asarray(direction) * float(t))) ^ body) > 2e-4), limit)


PIVOT_Y = (1.300 + 22.255) / 2   # the board's centre, about which Astra's yaw counterexample turns it
COUNTEREXAMPLE = dict(yaw_deg=-2.25, dx=-.310, dy=.01644)             # legal on candidate one; the reference moulding then cut 0.090 mm into the end face


def registration(new):
    """Every board pose the holder alone permits, seated: yaw, side shift and fore-aft together. The fully
    seated reference moulding must stay clear of the holder in all of them. — Claude Fable 5.2"""
    board = h19.board_outline().translate((0, 0, LIFT))
    shell = r83.socket_shell().translate((0, 0, LIFT))
    plug = h.box(-PLUG['x'], PLUG['x'], *PLUG['y'], *PLUG['z']).translate((0, 0, LIFT))
    turn = lambda s, a: s.translate((0, -PIVOT_Y, 0)).rotate((0, 0, float(a))).translate((0, PIVOT_Y, 0))
    posed = lambda s, a, dx, dy: turn(s, a).translate((float(dx), float(dy), 0.))
    yaws, sides, slides = np.arange(-3.0, 3.01, .25), (-.31, -.155, 0., .155, .31), np.arange(-.14, .361, .02)
    legal, worst, rim = [], (9., None), (9., None)
    for a in yaws:
        for dx in sides:
            for dy in slides:
                if h.vol(posed(board, a, dx, dy) ^ new) > 2e-4:
                    continue
                at = (round(float(a), 2), dx, round(float(dy), 3))
                legal.append(at)
                gap = float(posed(plug, a, dx, dy).min_gap(new, 2.)) if h.vol(posed(plug, a, dx, dy) ^ new) < 1e-6 else 0.
                worst = min(worst, (gap, at))
                metal = float(posed(shell, a, dx, dy).min_gap(new, 2.)) if h.vol(posed(shell, a, dx, dy) ^ new) < 1e-6 else 0.
                rim = min(rim, (metal, at))
    c = COUNTEREXAMPLE
    return dict(straight_rear_edge_ends_at_x_mm=straight_rear_edge_end(), rear_stops_x_mm=[round(straight_rear_edge_end() - STOP_PAST_FLAT, 3), REAR_STOP['x'][1]],
                rear_stop_face_y_mm=REAR_FACE_Y, rear_stop_face_print_height_mm=round(FRONT_Y - REAR_FACE_Y, 3), assumed_layer_mm=LAYER,
                poses_tried=len(yaws) * len(sides) * len(slides), legal_poses=len(legal), legal_yaw_deg=[min(p[0] for p in legal), max(p[0] for p in legal)],
                legal_dy_mm=[min(p[2] for p in legal), max(p[2] for p in legal)],
                reference_moulding_least_gap_mm=round(worst[0], 3), at_yaw_dx_dy=worst[1], socket_shell_least_gap_mm=round(rim[0], 3), shell_at_yaw_dx_dy=rim[1],
                candidate_one_counterexample=dict(c, board_into_the_holder_mm3=round(h.vol(posed(board, c['yaw_deg'], c['dx'], c['dy']) ^ new), 4), now='not a pose the board can take'),
                keeper_and_wires_not_included='the holder alone decides what is legal here, which permits more than the assembled wand does')


def guided_entry(new):
    """The board tipped about its front lower edge and pushed forward against the front pads while it is lowered
    flat, as Astra measured it on candidate one: no offset has to be judged by eye. Each row is the board's place. — Claude Fable 5.2"""
    board, shell = h19.board_outline(), r83.socket_shell()
    front = new ^ h.box(-17, 17, 20.75, 24, 11.75, 17.6)
    rear = new ^ h.box(-17, 17, -2., 3.2, BOARD_Z[0] + .02, 15.5)           # what stands behind the board above its own seats
    rows = []
    for tilt in (6., 4.5, 3., 1.5, 0.):
        a = np.radians(-tilt)
        turn = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
        pivot = np.array([0., BOARD_FRONT_Y, 8.80])
        pose = np.c_[turn, pivot - turn @ pivot]
        place = lambda s, dy: s.transform(pose.tolist()).translate((0., float(dy), LIFT))
        lo, hi = -.4, .7
        assert h.vol(place(board, lo) ^ front) < 1e-6 < h.vol(place(board, hi) ^ front), 'the front pads do not bound the tipped board'
        for _ in range(14):
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if h.vol(place(board, mid) ^ front) > 1e-6 else (mid, hi)
        dy = lo - .02                                                        # 0.02 mm off the pads, so contact is not counted as a collision
        whole = pose.copy()
        whole[:, 3] += (0., dy, LIFT)
        rows.append(dict(tilt_deg=tilt, touches_the_front_pads_at_dy_mm=round(lo, 4), held_at_dy_mm=round(dy, 4), board_into_the_holder_mm3=round(h.vol(place(board, dy) ^ new), 6),
                         socket_shell_into_the_holder_mm3=round(h.vol(place(shell, dy) ^ new), 6), board_to_the_rear_stops_mm=round(float(place(board, dy).min_gap(rear, 4.)), 4),
                         board_transform_3x4=np.round(whole, 6).tolist()))
    return dict(pivot='the board\'s front lower edge, Y 22.255, Z 8.80 before the lift', transform='applied to the board as modelled before the lift; it includes the lift and the forward offset',
                centred='no yaw, no side offset', rows=rows)


def _sleeve(lowered):
    """Astra's joined test sleeve before the lift: x, y, z, width, thickness per station, hulled station to station.
    Lowered, each station sits LOOM_DROP below where it was drawn; the first stays where the battery leads are. — Claude Fable 5.2"""
    def station(x, y, z, w, t):
        ring = [(x + .5 * w * np.cos(a), y + f, z + .5 * t * np.sin(a)) for f in (-.03, .03) for a in np.linspace(0, 2 * np.pi, 48, endpoint=False)]
        return mf.Manifold.hull_points(np.array(ring))
    rows = [station(x, y, z - (LOOM_DROP[k] if lowered else 0.), w, t) for k, (x, y, z, w, t) in enumerate(SLEEVE)]
    return h.union([mf.Manifold.batch_hull([a, b]) for a, b in zip(rows, rows[1:])])


SLEEVE = [[-4.45, 4.2, 7.87, 3.45, 1.20], [-4.55, 2.4, 7.61, 6.00, 2.20], [-4.65, .35, 7.06, 10., 3.0], [-4.95, -1.85, 6.97, 10., 3.0],
          [-5.65, -4.95, 6.93, 10., 3.0], [-6.20, -8.05, 6.80, 10., 3.0], [-7.40, -14.0, 6.50, 10., 3.0]]      # Astra's assumed sleeve; not a measurement of Ethan's wires


def loom(new):
    """The joined sleeve seated with the board, as Astra drew it and laid lower by LOOM_DROP:
    one piece from the battery leads, under the board's rear-left seat and out past the near end beside the rod. — Claude Fable 5.2"""
    rod = mf.Manifold.cylinder(90, 4, 4, 96).rotate((-90, 0, 0)).translate((0, -40, 0))
    keeper = h.h22.read(R83_KEEPER).translate((0, 0, LIFT))
    row = lambda s: dict(into_the_holder_mm3=round(h.vol(s ^ new), 4), to_the_holder_mm=round(float(s.min_gap(new, 2.)), 3), to_the_rod_mm=round(float(s.min_gap(rod, 4.)), 3),
                         to_the_seated_keeper_mm=round(float(s.min_gap(keeper, 4.)), 3))
    seated = lambda lowered, dx=0., dy=LOOM_SEAT_DY: _sleeve(lowered).translate((dx, dy, LIFT))
    floats = {f'dx {dx:+.2f}, dy {dy:+.3f}': row(seated(True, dx, dy)) for dx in (-.31, 0., .31) for dy in (-.10, LOOM_SEAT_DY, .345)}
    hit = seated(False) ^ new
    slope = lambda k, lowered: round(float(np.degrees(np.arctan2(SLEEVE[k][2] - SLEEVE[k + 1][2] + ((LOOM_DROP[k + 1] - LOOM_DROP[k]) if lowered else 0.), SLEEVE[k][1] - SLEEVE[k + 1][1]))), 1)
    left = [dict(mm3=round(abs(float(s.volume())), 4), box_mm=[round(float(v), 2) for v in s.bounding_box()]) for s in hit.decompose() if abs(s.volume()) > .001]
    # Carried rigidly through the board's tilted loading poses the sleeve cannot come down: at 10 mm it is wider than the way
    # between the left rail and the latch, and it ends under the rear-left seat. It is a soft bundle that is tucked in.
    poses = [np.asarray(p)[:3, :4] for p in h17.insertion_poses()]
    rigid = max(h.vol(_sleeve(True).transform(p.tolist()).translate((0., LOOM_SEAT_DY, LIFT)) ^ new) for p in poses)
    return dict(sleeve='Astra\'s profile before the lift: x, y, z, width, thickness per station', profile=SLEEVE, lowered_by_mm_per_station=list(LOOM_DROP), seated_dy_mm=LOOM_SEAT_DY,
                descent_deg_station_to_station=dict(as_drawn=[slope(k, False) for k in range(len(SLEEVE) - 1)], lowered=[slope(k, True) for k in range(len(SLEEVE) - 1)]),
                as_astra_drew_it=row(seated(False)), as_drawn_still_meets=left, lowered_route=row(seated(True)), lowered_route_across_board_float=floats,
                lowered_route_carried_rigidly_through_loading_mm3=round(rigid, 3), battery_leads_included=False,
                reading='laid 0.4 mm lower at its second station and 0.8 mm from its third, the same sleeve runs clear in one piece; at the height drawn it still meets the underside of the '
                        'board\'s rear-left seat and the shelf under the left rear stop beside it. The seat is kept because it is that corner\'s only support')


def checks(new, old, made):
    up = (0., 0., LIFT)
    board = h19.board_outline().translate(up)
    shell = r83.socket_shell().translate(up)
    keeper = h.h22.read(R83_KEEPER).translate(up)
    lifted_old = (old ^ h.box(-40, 40, -40, 60, SPLIT_Z, 60)).translate(up)
    back, forward = _travel(new, board, (0, -1, 0)), _travel(new, board, (0, 1, 0))
    back_old = _travel(lifted_old, board, (0, -1, 0))
    added = end_face() + rear_stops() + front_pads()
    poses = [np.asarray(p)[:3, :4] for p in h17.insertion_poses()]

    def loaded(solid, pose, shift):
        return solid.translate((0, 0, -LIFT)).transform(pose.tolist()).translate((shift[0], shift[1], shift[2] + LIFT))

    # The board is laid in tilted and then lowered between stops at both ends. On the rigid R17 path, for each forward offset:
    # how near it passes the rear stops and the front pads and face, at 0.30 mm either side and lifted or not.
    rear, front = rear_stops() ^ h.box(-40, 40, -40, 60, BOARD_Z[0] + .02, 60), end_face() + front_pads()      # the stops' lips, without the shelves the board lies on
    # What was taken from the lifted part on purpose: the latch block's corbel, and the rear-left corner eased for the wires.
    meant = h.box(-2.31, FIN_X[0] + .01, -4.3, 2.3, SPLIT_Z + LIFT - .1, CORBEL_TOP + .01) + h.box(-10.01, -6.99, -1.75, 3.65, SPLIT_Z + LIFT - .1, 7.80 + SEAT_EASE + LIFT + .01)
    gone = lifted_old - new
    corridor = {}
    for dy in (.06, .09, .12, .15, .18, .21, .24):
        floats = [(dx, dy, dz) for dx in (-.30, 0., .30) for dz in (0., .30)]
        row = dict(to_rear_stops=9., to_front_pads_and_face=9., socket_rim_to_face=9., into_new_material_mm3=0.)
        for pose in poses:
            for shift in floats:
                moved, rim = loaded(board, pose, shift), loaded(shell, pose, shift)
                row['to_rear_stops'] = min(row['to_rear_stops'], float(moved.min_gap(rear, 3.)))
                row['to_front_pads_and_face'] = min(row['to_front_pads_and_face'], float(moved.min_gap(front, 3.)))
                row['socket_rim_to_face'] = min(row['socket_rim_to_face'], float(rim.min_gap(front, 3.)))
                row['into_new_material_mm3'] = max(row['into_new_material_mm3'], h.vol(added ^ moved) + h.vol(added ^ rim))
        corridor[f'{dy:.2f}'] = {k: round(v, 4) for k, v in row.items()}
    best = max(corridor, key=lambda k: min(corridor[k]['to_rear_stops'], corridor[k]['to_front_pads_and_face']))
    plug = h.box(-PLUG['x'], PLUG['x'], *PLUG['y'], *PLUG['z']).translate(up)
    seats = [(dx, dy, dz) for dx in (-.31, 0., .31) for dy in (-back, 0., forward) for dz in (0., .30)]
    paths = r25.motions()
    routes = r25.compare_routes(new, keeper, paths, r25.lift)
    under = h.box(-7.3, 7.3, -5., 20.5, 4.0, BOARD_Z[0])
    XZ = lambda s: s.transform([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0]])
    room = {}
    for y in (-4.0, -1.0, 2.0, 5.0, 8.5, 12.0, 16.0):
        free = (XZ(under).slice(-y) - XZ(new).slice(-y)) - mf.CrossSection.circle(4.0, 64)
        probe = lambda x: sum(float(piece.bounds()[3] - piece.bounds()[1]) for piece in (free ^ mf.CrossSection.square((.02, 30.)).translate((x - .01, 0.))).decompose())
        room[f'y_{y:g}'] = dict(free_mm2=dict(r84=round(float(free.area()), 1)), clear_height_mm=dict(at_x_0=round(probe(0.), 2), at_x_4=round(probe(4.), 2), at_x_6_5=round(probe(6.5), 2)))
    was = h.box(-7.3, 7.3, -5., 20.5, 4.0, 8.80)
    for y in (-4.0, -1.0, 2.0, 5.0, 8.5, 12.0, 16.0):
        free = (XZ(was).slice(-y) - XZ(old).slice(-y)) - mf.CrossSection.circle(4.0, 64)
        room[f'y_{y:g}']['free_mm2']['r25_and_r83'] = round(float(free.area()), 1)
    mouth = mouth_section().bounds()
    return dict(
        solids=len(new.decompose()), box_mm=[round(float(v), 2) for v in new.bounding_box()], r25_box_mm=[round(float(v), 2) for v in old.bounding_box()],
        lift=dict(mm=LIFT, split_z_mm=SPLIT_Z, board_z_mm=list(BOARD_Z), groove_floor_and_ceiling_z_mm=[round(10.25 + LIFT, 2), round(12.15 + LIFT, 2)], paw_underside_z_mm=round(10.35 + LIFT, 2),
                  taken_from_the_lifted_part_on_purpose_mm3=round(h.vol(gone), 3), lifted_part_changed_anywhere_else_mm3=round(h.vol(gone - meant), 5),
                  rod_top_to_board_mm=round(BOARD_Z[0] - 4.0, 2), deck_to_board_mm=round(BOARD_Z[0] - 5.8, 2)),
        room_under_the_board=dict(between_the_rails_mm=14.6, left_rail_to_the_latch_fin_mm=round(7.3 + FIN_X[0], 2), sections=room,
                                  reading='free area under the board between the rails, outside the 8 mm rod; a 10 mm round bundle does not fit under the board anywhere'),
        board_travel=dict(back_mm=dict(r84=back, lifted_r25=back_old), forward_mm=forward, pocket_mm=round(BOARD_FRONT_Y - 1.300 + back + forward, 3), board_mm=round(BOARD_FRONT_Y - 1.300, 3),
                          reference_moulding_ahead_of_the_face_at_nominal_mm=round(PLUG['y'][0] - FRONT_Y, 3), seated_into_the_holder_mm3=round(h.vol(new ^ board), 6)),
        loading=dict(poses=len(poses), board_positions_per_offset=6, by_forward_offset_mm=corridor, best_offset_mm=float(best), at_best=corridor[best],
                     reading='on the rigid path the board passes between both sets of stops over this range of offsets; pushed against the front pads it needs none set by eye, see guided_entry'),
        end_face=dict(y_mm=[FRONT_Y - FACE, FRONT_Y], thick_mm=FACE, mouth_mm=[MOUTH['width'], MOUTH['height']], mouth_corner_radius_mm=MOUTH['radius'], mouth_x_mm=[round(float(mouth[0]), 2), round(float(mouth[2]), 2)],
                      mouth_z_mm=[round(float(mouth[1]), 2), round(float(mouth[3]), 2)], socket_rim_mm=[8.94, 3.21], r83_printed_opening_width_mm=13.6,
                      board_front_to_face_mm=dict(nominal=round(FRONT_Y - FACE - BOARD_FRONT_Y, 3), board_fully_forward=round(FRONT_Y - FACE - BOARD_FRONT_Y - forward, 3)),
                      socket_rim_to_the_face_seated_mm=round(min(float(shell.translate((dx, dy, dz)).min_gap(end_face(), 3.)) for dx, dy, dz in seats), 3)),
        cable=dict(reference_moulding_mm=PLUG, board_positions=len(seats), moulding_into_the_holder_mm3=round(max(h.vol(new ^ plug.translate(s)) for s in seats), 6),
                   moulding_to_the_holder_mm=round(min(float(plug.translate(s).min_gap(new, 3.)) for s in seats), 3), measured_cable=False),
        keeper=dict(reused='R83 XIAO_Near_Keeper, unchanged; not printed again', sha256=R83_KEEPER_SHA, assembly_offset_mm=list(up), path_overlap_mm3=routes, poses={k: len(v) for k, v in paths.items()},
                    straight_pull_is_blocked_mm3=round(h.vol(new ^ keeper.translate((0., -r25.FREE_PULL_MM - .14, 0.))), 4), seated_into_the_holder_mm3=round(h.vol(new ^ keeper), 6),
                    seated_into_the_board_mm3=round(h.vol(board ^ keeper), 6)),
        printed=dict(pose='front face on the bed, as R25', **r83._print_islands(new, np.linalg.inv(np.asarray(made['print_to_assembly'])))))


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    source = r25.OUT / f'{HOLDER}-assembly.stl'
    assert digest(source) == R25_HOLDER_SHA and digest(R83_KEEPER) == R83_KEEPER_SHA, 'a source mesh changed'
    old = h.h22.read(source)
    made = h.h22.export_new(HOLDER, holder(old), OUT)
    new = h.h22.read(OUT / f'{HOLDER}-assembly.stl')
    report = dict(revision='R84', physical_fit_verified=False, sliced=False, parts={HOLDER: made}, built_from=dict(r25_holder=R25_HOLDER_SHA), holder=checks(new, old, made),
                  registration=registration(new), guided_entry=guided_entry(new), loom=loom(new),
                  not_known=['Ethan\'s cable and how far its moulding stands off the socket', 'the size, stiffness and lay of the real joined bundle', 'the length and edge finish of Ethan\'s board',
                             'printed fit of board, keeper and plug', 'where the slice puts the rear stops\' first layer, and how flat it comes out'])
    c = report['holder']
    (OUT / 'raised84.json').write_text(json.dumps(report, indent=2) + '\n')          # written before the asserts, marked as not passed, so a failed run can be read
    print(json.dumps(dict(sha256=made['assembly_stl_sha256'], board_travel=c['board_travel'], loading=c['loading']['by_forward_offset_mm'], best=c['loading']['best_offset_mm'],
                          cable=c['cable']['moulding_to_the_holder_mm'], end_face=c['end_face']['board_front_to_face_mm'], rim_to_face=c['end_face']['socket_rim_to_the_face_seated_mm'],
                          keeper=c['keeper']['path_overlap_mm3'], islands=c['printed']['islands_starting_on_nothing'], over_air=c['printed']['printed_over_air'],
                          lift=c['lift'], registration=report['registration'], loom={k: v for k, v in report['loom'].items() if k not in ('profile', 'sleeve', 'reading')},
                          entry=[{k: v for k, v in row.items() if k != 'board_transform_3x4'} for row in report['guided_entry']['rows']]), indent=1), flush=True)
    assert c['solids'] == 1 and c['lift']['lifted_part_changed_anywhere_else_mm3'] < .01, 'the lifted part changed outside the two intended cuts'
    # Board travel: 0.10 mm back to the rear stops' layer plane, 0.345 mm forward to the pads. Nothing squeezes it at nominal.
    assert .09 <= c['board_travel']['back_mm']['r84'] <= .104 and .3 <= c['board_travel']['forward_mm'] <= .36 and c['board_travel']['seated_into_the_holder_mm3'] < .002
    best = c['loading']['at_best']
    assert best['into_new_material_mm3'] == 0 and min(best['to_rear_stops'], best['to_front_pads_and_face']) >= .09, c['loading']
    # The reference moulding starts 0.15 mm outside the face at nominal and the board can go 0.10 mm back: 0.05 mm is all there is to keep.
    assert c['cable']['moulding_into_the_holder_mm3'] == 0 and c['cable']['moulding_to_the_holder_mm'] >= .04
    assert max(c['keeper']['path_overlap_mm3'].values()) < .002 and c['keeper']['straight_pull_is_blocked_mm3'] > .08
    assert max(c['keeper']['seated_into_the_holder_mm3'], c['keeper']['seated_into_the_board_mm3']) < .002
    assert not c['printed']['islands_starting_on_nothing']
    reg, way = report['registration'], report['loom']
    # The two failures measured on candidate one, kept as regressions. Found by GPT-6.2 Astra. Fixed by Claude Fable 5.2.
    assert reg['candidate_one_counterexample']['board_into_the_holder_mm3'] > .001, 'the yawed pose that let the plug cut the face is still legal'
    assert reg['reference_moulding_least_gap_mm'] >= .04 and reg['socket_shell_least_gap_mm'] > 0, reg
    assert way['lowered_route']['into_the_holder_mm3'] == 0 and way['lowered_route']['to_the_holder_mm'] >= .10 and way['lowered_route']['to_the_rod_mm'] >= .5, way['lowered_route']
    assert max(row['into_the_holder_mm3'] for row in way['lowered_route_across_board_float'].values()) == 0, way['lowered_route_across_board_float']
    for row in report['guided_entry']['rows']:
        assert row['board_into_the_holder_mm3'] < 1e-4 and row['socket_shell_into_the_holder_mm3'] < 1e-4 and row['board_to_the_rear_stops_mm'] >= .05, row
    report['passes'] = True
    (OUT / 'raised84.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


if __name__ == '__main__':
    build()
