"""R100: the touch board and its hinge sit 10.6 mm further up the holder, and a slide-in
bar stops the paddle lifting with a sticky thumb. Assembly frame as R53 to R95: the rod runs
along Y through X = Z = 0, +Z is up toward the thumb, +Y is the top of the four-key holder, mm.
Run this file to write the three changed parts into exports/models; it slices nothing.

Ethan: "the whole DFRobot holder mechanism needs to be ... hinged further up such that the
actual touchpad area is like in the middle, I think, of the button so you can hold it from
the top or the bottom ... the whole holder needs to extend up a little bit just at the top
where the hinge thing will be ... just shift that bit up." His thumb rests "more towards the
top ... where the current DFRobot holder holes go through". Of the paddle lifting: "bringing
back the slidey thing, just making sure it doesn't affect the click, just so it can't really
hinge up if you have the slidey thing in. It's more to prevent it hinging up, like sticking
to your finger". And for the left hand: the battery is "a nice space for the tip of my
finger" in the right hand, but "there's nothing on the right side for that. Maybe there
should be a bump there".

What moves (SHIFT, 10.60 mm toward +Y): the touch board, its post bar and clips, its plug and
leads, the paddle's frame under it, the hinge pin and its clip, and the hinge seat on the
holder. The gold pad then runs from Y 2.41 to 15.53: its middle is half way between the two
key rows, and its top edge reaches where Ethan says his thumb rests (the old post holes, Y
15.3). 10.6 is the least move that does both.

What does not move: the OP1 mouse switch, its board, both posts and the hooked seat (R95's,
with R96's short top post). The paddle still clicks that switch, so its front end stays
exactly where it was: the roof and hood over the switch, with R93's one click bump. Between
that front end and the moved frame the paddle's two side rails are simply 10.6 mm longer
(paddle()). The 10.5 mm of bare paddle now showing below the touch board is that roof. It is
the only thing that presses the switch, so it stays; nothing else is added at the bottom, and
the lower finger guard is as it was.

The holder (carrier()). The hinge seat is R95's own printed seat (cheeks, bores, clip slot,
pin approaches), carried 10.6 mm back onto a short balcony behind the old rear face. Where it
stood is flat deck. Nothing in the OP1 seat, the key sockets, the rod bore and collet, or the
battery bay is touched.

The slide-in bar (slider()). A flat bar pushed in from the right, behind the top right key,
through two small ears on the holder. Each paddle rail has a fin hanging under it with a
window the bar passes through. At rest and through the whole click the bar touches nothing:
each window is 0.45 mm clear under the bar and 0.55 mm over it. Lift the paddle and the
windows' lower edges meet the bar after 0.45 mm there, about 1.1 mm at the middle of the pad.
Pull the bar out and the paddle swings open as before. The bar holds nothing else: the OP1
board is kept by its own hook and posts.

The fingertip rest (finger_rest()). A low rounded pad under the deck on the +X side, behind
the top right key, where the battery bay sits on the other side. A trial shape from Ethan's
description, not from a measured hand; FINGER_REST switches it off.

The three bumps (terminal_hood()). Ethan sees solder and wire ends standing out past the
shell at both right keys and the upper left: "give it like little bumps where the black slot
key holder things attach ... two bumps on the right and one on the left". One small rounded
bump on the shell's side over each of those three solder tabs, 2.3 mm proud, open underneath.
The shell is no wider anywhere else and no key moves.

The index-finger guard is not changed. Ethan: "it would be nice if like the top bits of the
index finger guard holder thing was smoother and less rough ... that's where my index finger
almost kind of pulls down from the top side". check100 looks for a sharp edge on those rails
and finds none on the hinge-end or deck-side skins (every rail is a round tube; the largest
step anywhere, where two tubes of slightly different radius meet under the right fork's
crown, is about one print layer at most and faces the front), so there is nothing in the
model to blend. PRINT says how a seam can be kept off those skins as the model stands.

Costs, plainly. The thumb now works a shorter arm than the switch (34 mm against 46.7), so a
click needs about 1.38 times the switch's own force at the middle of the pad, where R95 needed
about 1.07. The lift stop is 13.5 mm from the pin, so its 0.45 mm is about 1.6 mm at the
paddle's tip. The holder can no longer stand on its old rear face to print: see PRINT.
Nothing here has been sliced, printed or fitted. — Claude Fable 5.2"""
import json
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MODELS = OUT / "models"
for folder in ("carbon-rod-holders-r95-op1-seat", "carbon-rod-holders-r96-op1-click"):
    sys.path.insert(0, str(HERE.parent / folder))
import design95 as r95  # noqa: E402
import design96 as r96  # noqa: E402

r93, r92, base, b, mf = r95.r93, r95.r92, r95.base, r95.b, r95.mf
h69 = r93.h69                            # the R69 hinge: pin line, cheeks, barrel
stock = base.former.old                  # design85: frame() takes an assembly-frame shape into the OP1 board frame

# ------------------------------------------------------------------ the move
# Ethan: "hinged further up such that the actual touchpad area is like in the middle". The gold pad's middle goes from
# Y -1.63 to Y 8.97, half way between the key rows at Y 0 and Y 17.95. Measured on the R95 fitted guide by GPT-6.2 Astra.
SHIFT = 10.60
UP = (0.0, SHIFT, 0.0)
OLD_AXIS, PIN_Z = h69.AXIS, h69.KEEPER_Z                 # 32.3 and 12.7: R69's pin line
AXIS = OLD_AXIS + SHIFT                                  # 42.9: the pin line now
PIVOT = np.array([0.0, AXIS, PIN_Z])
OLD_REAR = 36.45018                                      # R95's rear face, the face it printed on
REAR = OLD_REAR + SHIFT                                  # 47.05: the balcony's rear face, the same 4.15 behind the pin as before
PLUNGER = (float(b.STATION[0]), float(b.STATION[1]))     # (0.4, -3.819): the OP1 switch's plunger, which stays where it is
PAD_Y = (-8.18949 + SHIFT, 4.93051 + SHIFT)              # the gold pad now: 2.41 to 15.53
ARMS = dict(switch=AXIS - PLUNGER[1], pad_middle=AXIS - sum(PAD_Y) / 2, was_switch=OLD_AXIS - PLUNGER[1], was_pad_middle=OLD_AXIS - (sum(PAD_Y) / 2 - SHIFT))
PLUNGER_TRAVEL = ARMS["was_switch"] * np.tan(np.radians(1.3077831506729125))     # 0.825 mm: R95's fit review stops the press at 1.3078 degrees on the old arm
PRESS_STOP_DEG = float(np.degrees(np.arctan(PLUNGER_TRAVEL / ARMS["switch"])))    # 1.011 degrees: the same plunger travel on the longer arm
SEAT, CARRIER, NAMES = r95.SEAT, r95.CARRIER, r95.NAMES
DECK_TOP, DECK_UNDER = 11.12, 7.27                       # the flat deck behind the key block, and its underside (design63.DECK)
# What rides up with the touch board in the R95 guide, for whoever builds the R100 viewer: each takes UP, and turns about PIVOT.
MOVED_ACTORS = ("sensor", "electrode", "flat_electrode", "connector", "gravity_plug", "sensor_lead", "post_bar", "clip_left", "clip_right", "hinge_pin", "pin_clip")


def rotate(shape, degrees):
    """The paddle (or anything riding on it) turned about the new pin line. Positive lowers the front: a press."""
    return shape.translate(tuple(-PIVOT)).rotate((float(degrees), 0.0, 0.0)).translate(tuple(PIVOT))


def _along_y(section, y0, y1):
    """An (X, Z) outline carried from y0 to y1."""
    return mf.Manifold.extrude(section, y1 - y0).transform([[1, 0, 0, 0], [0, 0, -1, y1], [0, 1, 0, 0]])


def _section_at_y(shape, y):
    """The shape's (X, Z) outline on the plane Y = y."""
    return shape.transform([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0]]).slice(-float(y))


def _both(shape):
    return shape + shape.mirror((1, 0, 0))


def _join(body, extra):
    """Add a new block to a body it overlaps. Two things went wrong with plain boxes on this many-times-cut
    holder, both seen in sections and measured: one large box left a two-sided sheet inside the solid along
    half its underside (105 mm2), and a block that only touched the body kept the touching faces as a sheet.
    So every block here overlaps what it joins by 0.3 mm or more, and is cut into small facets first.
    check100.stray_sheets looks for any sheet that is left."""
    return body + extra.refine_to_length(2.0)


# ------------------------------------------------------------------ the slide-in bar and what it meets
# Ethan: "it can't really hinge up if you have the slidey thing in ... just making sure it doesn't affect the click".
# The bar goes in behind the top right key, the furthest forward a bar can be pushed in from the side, so it is as far from
# the pin as it can be. It lies under the touch board's white connector, which sets how high it may be.
BAR_Y = (28.20, 30.60)                   # the bar, fore and aft: 2.4 mm wide, its middle 13.5 mm in front of the pin
BAR_Z = (11.30, 12.50)                   # 1.2 mm thick: 0.18 above the deck, 0.65 under the connector (0.39 at full press)
BAR_ARM = AXIS - sum(BAR_Y) / 2          # 13.5
LIFT_GAP = 0.45                          # each window's lower edge is this far under the bar at rest: the paddle's free lift there
PRESS_ROOM = 0.55                        # each window's upper edge is this far over the bar at rest; a full click uses 0.24 of it
FIN_X = (8.60, 10.05)                    # each fin hangs under a side rail (rails are X 8.6 to 10.6) and the start of its beam
FIN_WEB, FIN_BAR = 1.10, 1.10            # plastic in front of and behind each window, and under it
POST_BAR_WAY = (9.25, 27.75)             # each fin's inner front corner is left out inside |X| 9.25 and in front of Y 27.75 (the window's front edge): see fins()
WINDOW_Y = (BAR_Y[0] - 0.45, BAR_Y[1] + 0.45)            # 3.3 long: the bar's forked tip is 2.9 across its barbs
WINDOW_Z = (BAR_Z[0] - LIFT_GAP, BAR_Z[1] + PRESS_ROOM)  # 10.85 to 13.05
FIN_Y = (WINDOW_Y[0] - FIN_WEB, WINDOW_Y[1] + FIN_WEB)   # 26.65 to 32.15
FIN_Z = (WINDOW_Z[0] - FIN_BAR, 15.40)                   # 9.75 up into the rail's underside (15.30)
POCKET = dict(x=(8.05, 10.60), y=(FIN_Y[0] - 0.60, FIN_Y[1] + 0.60), floor=9.00)     # room in the deck for each fin through a click and an opening swing; 1.7 mm of deck is left under it
EAR_X = (11.00, 13.40)                   # each ear: just outside the paddle (rails to 10.6, touch board to 11.0)
EAR_Y, EAR_TOP = (BAR_Y[0] - 0.90, BAR_Y[1] + 0.90), 13.90      # its front is 0.6 mm behind where a 17.5 mm keycap on the top row would end
SLOT_FIT = 0.10                          # the bar's slot in each ear is this much bigger at the sides and on top; the bar slides on the deck
BAR_REACH = 13.90                        # the bar's barbs stand this far out at -X, 0.5 past the left ear
HEAD = dict(x=(EAR_X[1] + 0.15, 17.40), y=EAR_Y, z=(BAR_Z[0], 13.70))               # the grip, on the right, behind the top right key
SLIDER = "Lift_Stop_Bar"


def fins():
    """Two fins under the paddle's side rails, each with a window for the bar. Ethan's thumb must not be
    able to lift the paddle with the bar in, and must not feel the bar when it clicks: so each window is
    taller than the bar both ways. In the paddle's upside-down print each fin is a wall standing on its
    rail and the window's stop edge is a 3.3 mm bridge."""
    fin = b.box(*FIN_X, *FIN_Y, *FIN_Z) - b.box(FIN_X[0] - 0.5, FIN_X[1] + 0.5, *WINDOW_Y, *WINDOW_Z)
    # The rigid two-post bar still has to go straight up into the paddle, as it always has. Its ends come up past the inner
    # front corner of each fin (Astra's sweep of the real bar: it reaches |X| 9.05 and Y 27.30 there, and met only these
    # two corners). So that corner is left out of each fin over its whole height: 0.20 mm clear of the bar at the side and
    # 0.45 in front of the window. It stops at the window's front edge rather than short of it, which would leave a 0.25 mm
    # sliver. What is left in front of the window is the outer 0.80 mm of the fin; the window's stop edge keeps its full width.
    fin -= b.box(FIN_X[0] - 0.5, POST_BAR_WAY[0], FIN_Y[0] - 0.5, POST_BAR_WAY[1], FIN_Z[0] - 0.5, FIN_Z[1] + 0.5)
    return _both(fin)


def ears():
    """Two small ears on the deck, either side of the paddle, with a slot the bar slides through. Each
    grows from the deck on a 45 degree back, the way the hinge cheeks do, because the holder prints
    rear face down. The slot has no floor of its own: the bar slides on the deck."""
    y0, y1 = EAR_Y
    rise = EAR_TOP - DECK_TOP
    profile = [(y0, DECK_TOP - 0.40), (y0, EAR_TOP), (y1, EAR_TOP), (y1 + rise, DECK_TOP), (y1 + rise, DECK_TOP - 0.40)]
    ear = b.prism_yz(profile, *EAR_X)
    slot = b.box(EAR_X[0] - 0.5, EAR_X[1] + 0.5, BAR_Y[0] - SLOT_FIT, BAR_Y[1] + SLOT_FIT, DECK_TOP, BAR_Z[1] + SLOT_FIT)
    return _both(ear - slot)


@lru_cache(maxsize=None)
def slider(barbs=True):
    """The slide-in bar in its fitted place (assembly frame). Push it in from the right until its two
    barbs click out past the left ear; pull the grip to take it out. It meets only the two ears and the
    deck, and, when the paddle is lifted, the two fins. Without barbs it is the bar as it passes a slot,
    its two prongs squeezed together: the shape to use when checking its way in."""
    y0, y1 = BAR_Y
    z0, z1 = BAR_Z
    mid, tip = (y0 + y1) / 2, -BAR_REACH - 0.55
    bar = b.box(tip, HEAD["x"][0] + 0.30, y0, y1, z0, z1)
    slit = b.box(tip - 1.0, -EAR_X[0] + 2.5, mid - 0.30, mid + 0.30, z0 - 0.1, z1 + 0.1)     # two prongs 6.5 mm long; each closes 0.25 to pass a slot
    nose = b.prism_xy([(tip - 0.01, y0 - 0.01), (tip + 0.45, y0 - 0.01), (tip - 0.01, y0 + 0.45)], z0 - 0.1, z1 + 0.1)   # lead-in on the tip's two outer corners
    body = bar - slit - nose - nose.mirror((0, 1, 0)).translate((0, 2 * mid, 0))
    if barbs:
        barb = b.prism_xy([(-EAR_X[1] - 0.05, y1 - 0.01), (-BAR_REACH + 0.20, y1 + 0.25), (-BAR_REACH - 0.25, y1 - 0.01)], z0, z1)
        body += barb + barb.mirror((0, 1, 0)).translate((0, 2 * mid, 0))
    return body + b.box(*HEAD["x"], *HEAD["y"], *HEAD["z"])


# ------------------------------------------------------------------ the paddle
PADDLE = "Touch_Paddle"
CUT_Y = 9.50                             # between the hood's back (Y 7.4) and the post bar's seat (Y 12.2) only the two side rails cross


@lru_cache(maxsize=1)
def paddle():
    """The R93 paddle with its two side rails 10.6 mm longer. Ethan wants the touch pad higher up the
    holder; the switch it clicks has not moved. So the front end (roof, hood and the one click bump over
    the switch) stays exactly where R93 has it, and everything behind the cut (post bar seat, connector
    window, beams, barrel) goes up by SHIFT with the touch board. Then the two fins for the slide-in bar."""
    old = r93.cradle()
    front = old ^ b.box(-20, 20, -30, CUT_Y + 0.01, 0, 40)
    rear = (old ^ b.box(-20, 20, CUT_Y - 0.01, 60, 0, 40)).translate(UP)
    rails = _section_at_y(old, CUT_Y)
    assert 15.0 < rails.area() < 17.0 and len(rails.decompose()) == 2, ("the cut is not through two plain rails", rails.area())
    body = front + _along_y(rails, CUT_Y - 0.005, CUT_Y + SHIFT + 0.005) + rear
    body = _join(body, fins())
    pieces = sorted(body.decompose(), key=lambda p: -abs(p.volume()))
    assert all(abs(p.volume()) < 1e-3 for p in pieces[1:]), [round(float(p.volume()), 4) for p in pieces]
    return pieces[0]


# ------------------------------------------------------------------ the holder
HINGE_ZONE = (-13.70, 13.70, 27.25, OLD_REAR + 0.02, DECK_UNDER + 0.03, 17.0)   # R95's whole hinge seat with the deck slab under it: cheeks, barrel trough
#                  (from Y 27.65), clip slot and the clip's scoop under it, pin approaches, print flares, and 0.4 mm of plain deck in front
FILL_FROM = 8.18                         # at the old place the deck is filled level from here up: 0.6 mm into the slab under the old trough floor (8.95)
KEEL = dict(x=(-2.00, 2.00), z=6.40)     # the clip's scoop reaches the slab's underside on the centre line: a low keel under the balcony keeps
#                  1 mm of plastic there. The rod collet's flange (radius 5.9, at the old rear face) passes 0.5 under it
FINGER_REST = True
REST = dict(x=(9.00, 15.00), y=(28.30, OLD_REAR), z=3.70, ease=1.20)      # inside the corridor Astra found empty (X 9 to 15, Y 28 to 34, under the deck) and on to the old rear face


def finger_rest():
    """Ethan, holding it in his left hand: "there's nothing on the right side" where the battery gives his
    right hand's fingertip a rest. A low rounded pad under the deck on that side, behind the top right key
    and behind the OP1 lead's way down. Its size and place are a first guess to try in the hand."""
    (x0, x1), (y0, y1), z0, e = REST["x"], REST["y"], REST["z"], REST["ease"]
    core = b.box(x0 + e, x1 - e, y0 + e, y1, z0, DECK_UNDER + 0.30)
    root = b.box(x0, x1, y0, y1, z0 + e, DECK_UNDER + 0.30)
    return mf.Manifold.batch_hull([core, root])


# ------------------------------------------------------------------ three small bumps over the outer solder tabs
# Ethan: "we need to make the shell holder just a tiny bit wider or just give it like little bumps where the black slot
# key holder things attach ... the metal bits, the wires where they solder onto the black key slot holders. Because with
# solder coming out, it comes out, which is kind of bad ... that's two bumps on the right and one on the left, because the
# bottom left one is like more inside ... We can just do little bumps there or something".
# Each of those three sockets ends in a solder tab 0.08 mm outside the shell's side (X 30.08 against 30.00), just under the
# shell's edge, so anything soldered to it stands proud of the holder. The lower left socket is turned the other way and
# stops at X -25.07. So: one small rounded bump on the shell's side over each of the three tabs. The shell is no wider
# anywhere else, and no key, socket seat or guard rail moves.
HOOD_TABS = {2: (1, 2.884, 4.564), 3: (-1, 13.386, 15.066), 4: (1, 20.834, 22.514)}     # key: (side, the tab's Y range), measured on the R95 guide's socket meshes by GPT-6.2 Astra
TAB_END, TAB_Z = 30.08, (5.95, 7.45)     # how far out each tab reaches and its height, same source
HOOD_OUT = 32.30                         # the bump's outer face: 2.3 mm proud of the shell, 2.2 past the bare tab, 1.6 past the old 0.6 mm solder allowance
HOOD_IN = 31.45                          # inside face of the lip that hangs beside the tab: 1.37 mm of room past the tab's end for solder and a wire end.
#                                          The old allowance was 0.6; Ethan's real joints have not been measured, so this is a guess with margin
HOOD_ROOT = 29.50                        # the bump starts this far inside the shell's side wall (which is solid from X 28.8 to 30.0): 0.5 mm of overlap, not a butt joint
HOOD_TOP = 10.20                         # where the shell's side wall ends and its top corner starts to round over; a keycap's lowest edge is 1.77 above
LIP_Z = 6.00                             # the lip's lower edge. The tab is Z 5.95 to 7.45. The underside is open below this: wires bend, tape and come away downward
POCKET_TOP = 8.30                        # ceiling over the tab, inside the lip: 0.85 above the tab's top
DOOR_TOP = 7.35                          # lower right key only: nothing of its bump below this, 0.05 above the shell's own underside and 0.30 over the sliding socket (see terminal_hood)
POCKET_PAST = 0.10                       # the pocket's closed hinge end is this far into the slope. Astra measured 0.196 to 0.206 mm there to the soldered
#                                          sockets' allowance; this makes it 0.30 without moving the bump's outline, its lip or its root
SIDE_ROOM = 1.00                         # the pocket is this much longer than the tab at each end (the old allowance beside a tab was 0.8)
HOOD_RAMP, HOOD_CAP = 3.20, 2.00         # the hinge-end slope (43 degrees at its steepest, because the holder prints rear face down) and the shorter slope at the front
HOOD_ROUND = 0.55                        # every outside corner of the bump is rounded this much, the lip's lower edge too


def terminal_hood(key):
    """One bump (assembly frame): a brow growing out of the shell's side wall above the tab, with a lip hanging
    from its outer edge beside the tab. Ethan's solder "comes out" past the shell; with the bump there the
    shell is the outermost thing again and the joint sits in a pocket that is open underneath and toward the
    front of the holder.

    How each socket goes in decides how much lip there can be (design77.spaces(), checked in check100):
    the two upper sockets come up from below, 1 mm outboard until 2 mm under their seat, then in and up.
    Their solder passes under the lip's lower edge, so they get the lip. The lower right socket slides in
    sideways from +X, 1.8 mm under its seat, straight through where a lip would hang. So its bump is the
    brow alone, cut off level with the shell's own underside: the socket slides in under it as it always did."""
    side, tab0, tab1 = HOOD_TABS[key]
    y0, y1 = tab0 - SIDE_ROOM, tab1 + SIDE_ROOM
    corners = [(HOOD_ROOT, 7.60), (HOOD_IN, LIP_Z), (HOOD_OUT, LIP_Z), (HOOD_OUT, HOOD_TOP - 1.00), (30.60, HOOD_TOP), (HOOD_ROOT, HOOD_TOP)]
    outline = mf.CrossSection([corners]).offset(-HOOD_ROUND, mf.JoinType.Round, 2.0, 32).offset(HOOD_ROUND, mf.JoinType.Round, 2.0, 32)
    # Both ends taper to a sliver inside the shell wall, so the bump grows out of the wall rather than starting in the air.
    seed = lambda y: b.box(HOOD_ROOT, HOOD_ROOT + 0.10, y - 0.02, y + 0.02, 7.75, HOOD_TOP - 0.20)
    body = _along_y(outline, y0, y1)
    body += mf.Manifold.batch_hull([_along_y(outline, y1 - 0.02, y1), seed(y1 + HOOD_RAMP)])      # hinge end: printed first, so it slopes
    body += mf.Manifold.batch_hull([_along_y(outline, y0, y0 + 0.02), seed(y0 - HOOD_CAP)])       # front end: printed last, just rounded off
    body -= b.box(20.0, HOOD_IN, y0 - HOOD_CAP - 1.0, y1 + POCKET_PAST, 0.0, POCKET_TOP)          # room for the joint: open below and toward the front, closed by the slope behind
    if key == 2:
        body -= b.box(20.0, 40.0, y0 - HOOD_CAP - 1.0, y1 + HOOD_RAMP + 1.0, 0.0, DOOR_TOP)       # the lower right socket's way in from the side
    pieces = sorted(body.decompose(), key=lambda s: -abs(s.volume()))
    assert all(abs(s.volume()) < 1e-3 for s in pieces[1:]), (key, [round(float(s.volume()), 4) for s in pieces])
    return pieces[0] if side > 0 else pieces[0].mirror((1, 0, 0))


@lru_cache(maxsize=1)
def _built():
    fixed, catch = r95.carrier()                         # R95's holder and its hooked OP1 catch, board frame
    world = b.to_world(fixed)
    x0, x1, y0, y1, z0, _ = HINGE_ZONE
    # 1. The hinge seat, as R95 printed it, carried back by SHIFT. Nothing in it is redrawn, so the paddle's barrel, the pin
    #    and the pin clip meet exactly the shapes they met before, the same distances above the print bed.
    seat = world ^ b.box(*HINGE_ZONE)
    seat -= b.box(x0 - 0.1, x1 + 0.1, y0 - 0.1, OLD_AXIS - 4.45, DECK_TOP, 20.0)    # in front of the cheeks only flat deck is carried, not the ends of the key block's low walls
    seat = seat.translate(UP)
    # 2. Where the seat stood: flat deck, level with the deck in front of it. The clip's scoop under the old trough is filled.
    world -= b.box(x0, x1, y0, y1, DECK_TOP, 20.0)                      # the old cheeks and flares, down to the deck's own level
    world = _join(world, b.box(x0 - 0.30, x1 + 0.30, y0 - 0.30, OLD_REAR, FILL_FROM, DECK_TOP))       # the old trough, sockets, bores and pin approaches, filled level
    world = _join(world, b.box(-1.25, 1.25, 31.2, OLD_REAR + 0.30, 6.90, FILL_FROM + 0.50))
    # 3. The balcony: Ethan's "extend up a little bit just at the top where the hinge thing will be". A short neck of full
    #    deck behind the old rear face, then the carried seat with a skin closing its underside, and the keel.
    world = _join(world, b.box(x0, x1, OLD_REAR - 0.30, y0 + SHIFT + 0.30, DECK_UNDER, DECK_TOP))
    world = _join(world, seat)
    world = _join(world, b.box(x0, x1, OLD_REAR - 0.30, REAR, DECK_UNDER, DECK_UNDER + 0.35))
    world = _join(world, b.box(*KEEL["x"], OLD_REAR - 0.30, REAR, KEEL["z"], DECK_UNDER + 0.30))
    # 4. The slide-in bar's two ears, and room in the deck for the paddle's two fins.
    p = POCKET
    world -= _both(b.box(*p["x"], *p["y"], p["floor"], DECK_TOP + 3.0))
    world = _join(world, ears())
    # 5. The left hand's fingertip rest.
    if FINGER_REST:
        world = _join(world, finger_rest())
    # 6. The three bumps over the outer solder tabs.
    for key in HOOD_TABS:
        world = _join(world, terminal_hood(key))
    pieces = sorted(world.decompose(), key=lambda s: -abs(s.volume()))
    loose = [(round(float(s.volume()), 4), [round(float(v), 2) for v in s.bounding_box()]) for s in pieces[1:] if abs(s.volume()) > 1e-3]
    assert not loose, loose
    return stock.frame(pieces[0]), catch


def carrier():
    """The R100 holder and its OP1 side catch, board frame, as (fixed, catch): the same pair R95 gives.
    The catch is R95's, untouched, so R95's bent-catch viewer copy recipe still applies (see export)."""
    return _built()


# ------------------------------------------------------------------ how it could be printed
# R95 stood on its rear face (machine Z = 36.45 - Y). The balcony now reaches 10.6 mm further, so that face no longer
# touches the bed. The pose proposed keeps R95's rotation, with the balcony's rear face on the bed: then the hinge seat is
# built exactly as R95's was, the same heights above the bed, and the pin throat is the one that already printed.
# What that leaves hanging: everything that used to start on the bed around the balcony (rod ring and collet socket, the
# battery bay's walls, the wing tips, the fingertip rest) now starts 10.6 mm up. check100 lists those islands.
PRINT = dict(
    holder=dict(pose="R95's rotation; machine Z = %.5f - assembly Y; the balcony's rear face (X -13.7 to 13.7, Z 6.4 to 15.2) on the bed" % REAR,
                bed_plane_assembly_y=REAR, old_bed_plane_assembly_y=OLD_REAR, raised_by_mm=SHIFT,
                needs="a breakaway base 10.6 mm tall under the old rear-face islands, in the manner of the R81 breakaway base: one riser per island, each "
                      "the island's own outline, parted from it by the usual release gap. Sites are all on the old rear face plane (assembly Y 36.45), "
                      "outside the balcony: nothing touches the hinge ears, the pin bores or the bar's ears",
                side_bumps="each of the three bumps grows out of the shell's side wall on a slope of 43 degrees or less from its hinge end, which prints first; "
                           "its pocket and the lower right bump's cut-off underside are upright walls in this pose. No support is meant under them",
                guard_rails="not changed. Each rail is a round tube (flats 15 to 21 degrees apart). In this pose every layer through a rail is a closed loop with a side that "
                            "faces into the guard's own opening, away from the hinge end and from the finger: a seam painted there needs no change to the model",
                not_done_here="the base is not modelled and nothing is sliced; Astra prepares and checks the plate"),
    paddle=dict(pose="as R93: upside down, touch board seat on the bed", note="54.85 mm long now; the two fins stand up from the rails and each window's stop edge is a 3.3 mm bridge"),
    slider=dict(pose="flat, as modelled, underside on the bed", note="1.2 mm thick; prongs 0.9 mm wide"))


# ------------------------------------------------------------------ export
FILES = {CARRIER: "key-carrier.stl", PADDLE: "Touch_Paddle-assembly.stl", SLIDER: "Lift_Stop_Bar-assembly.stl"}
RELEASE = r95.RELEASE                    # key-carrier-release.stl: the viewer's bent-catch copy of the holder


def assembly_shapes():
    """The three changed parts in the assembly frame. Reused unchanged: both OP1 posts (R93's lower, R96's short
    upper), the hinge pin and its clip, the post bar and the two clips, all the bought parts."""
    fixed, catch = carrier()
    return {CARRIER: b.to_world(fixed + catch), PADDLE: paddle(), SLIDER: slider()}


def facts():
    return dict(
        revision="R100", physical_fit_verified=False, sliced=False, shift_mm=SHIFT, pivot_yz_mm=[AXIS, PIN_Z], old_pivot_yz_mm=[OLD_AXIS, PIN_Z],
        rear_face_y_mm=REAR, old_rear_face_y_mm=OLD_REAR, gold_pad_y_mm=[round(v, 3) for v in PAD_Y], key_row_centres_y_mm=[0.0, 17.95],
        switch_plunger_xy_mm=list(PLUNGER), arms_from_pin_mm={k: round(float(v), 3) for k, v in ARMS.items()},
        thumb_force_per_switch_force=dict(r100=round(float(ARMS["switch"] / ARMS["pad_middle"]), 3), r95=round(float(ARMS["was_switch"] / ARMS["was_pad_middle"]), 3)),
        press=dict(plunger_travel_mm=round(float(PLUNGER_TRAVEL), 4), stop_deg=round(PRESS_STOP_DEG, 4), r95_stop_deg=1.3078),
        lift_stop=dict(bar_y_mm=list(BAR_Y), bar_z_mm=list(BAR_Z), arm_from_pin_mm=round(float(BAR_ARM), 2), free_lift_at_bar_mm=LIFT_GAP, room_over_bar_mm=PRESS_ROOM,
                       free_lift_at_pad_middle_mm=round(float(LIFT_GAP * ARMS["pad_middle"] / BAR_ARM), 2), free_lift_at_switch_mm=round(float(LIFT_GAP * ARMS["switch"] / BAR_ARM), 2)),
        viewer=dict(actors_moved_by_shift=list(MOVED_ACTORS), move_mm=list(UP), paddle_turns_about_yz_mm=[AXIS, PIN_Z], unmoved="the OP1 switch, board, posts, plug and lead; the keys; the rod",
                    new_actor=SLIDER, paddle_file=FILES[PADDLE], holder_file=FILES[CARRIER], bent_catch_file=RELEASE),
        reused_unchanged=["OP1 posts (R93 lower, R96 upper)", "Hinge_Pin", "Pin_Clip", "DFR_Post_Bar", "DFR_Clip_Left", "DFR_Clip_Right"],
        finger_rest=dict(on=FINGER_REST, box_mm=dict(x=list(REST["x"]), y=list(REST["y"]), z=[REST["z"], DECK_UNDER]), measured_hand=False),
        terminal_bumps=dict(
            keys={str(k): dict(side="+X" if s > 0 else "-X", tab_y_mm=[t0, t1], bump_y_mm=[round(t0 - SIDE_ROOM - HOOD_CAP, 3), round(t1 + SIDE_ROOM + HOOD_RAMP, 3)],
                               shape="brow and side lip" if k != 2 else "brow only: its socket slides in sideways under it") for k, (s, t0, t1) in HOOD_TABS.items()},
            outer_face_x_mm=HOOD_OUT, shell_side_x_mm=30.0, tab_end_x_mm=TAB_END, tab_z_mm=list(TAB_Z), lip_inner_face_x_mm=HOOD_IN, room_past_the_tab_end_mm=round(HOOD_IN - TAB_END, 2),
            lip_lower_edge_z_mm=LIP_Z, top_z_mm=HOOD_TOP, ceiling_over_the_tab_z_mm=POCKET_TOP, lower_right_underside_z_mm=DOOR_TOP, underside="open",
            lower_left_key="no bump: its socket is turned the other way and stops at X -25.07", real_solder_and_wire_measured=False),
        guide=dict(
            frame="assembly frame as R95's guide: the rod along Y through X = Z = 0, +Z toward the thumb, +Y the hinge end, -X the battery side, mm. "
                  "Each exported mesh is at its fitted place, so its fitted pose is the identity",
            files=dict(holder=FILES[CARRIER], holder_with_bent_catch=RELEASE, paddle=FILES[PADDLE], lift_stop_bar=FILES[SLIDER]),
            r95_guide_meshes_reused_moved_by_mm={name: list(UP) for name in MOVED_ACTORS},
            r95_guide_meshes_reused_in_place="the OP1 switch, board, plug and lead, the keys, sockets and battery, the rod",
            posts=dict(lower="OP1_Rounded_End_Post: R93's, 3.00 mm above the seat, as fitted", upper="OP1_Connector_End_Post: R96's, 1.50 mm above the seat"),
            paddle_turns=dict(about_the_line_yz_mm=[AXIS, PIN_Z], along="X", press="a positive turn about +X: the front edge goes down", lift_and_open="a negative turn",
                              r95_line_yz_mm=[OLD_AXIS, PIN_Z], measured_angles="author-checks.json: press.stop_deg, lift_with_bar, open_without_bar"),
            bar=dict(fitted_pose="identity", goes_in="from +X toward -X, after the paddle, the hinge pin and the pin clip", start_offset_mm=[34.0, 0.0, 0.0], travel_mm=34.0,
                     lies_y_mm=list(BAR_Y), z_mm=list(BAR_Z), grip_x_mm=list(HEAD["x"]), tip_x_mm=round(-BAR_REACH - 0.55, 2),
                     held_by="two barbs that spring out past the left ear's outer face at X %.2f" % -EAR_X[1], comes_out="pull the grip toward +X; then the paddle opens as in R95"),
            contacts_mm=dict(switch_plunger_xy=list(PLUNGER), lift_stop="each fin's window lower edge (X +-8.60 to 10.05, Y 27.75 to 31.05, Z 10.85) rises to the bar's underside (Z 11.30)",
                             measured_contact_boxes="author-checks.json: for_the_guide")),
        print_proposal=PRINT)


def export(folder=MODELS):
    """Write the holder, its bent-catch viewer copy, the paddle and the bar into folder, and the facts beside them."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    written = {}
    for name, shape in assembly_shapes().items():
        pieces = sorted(shape.decompose(), key=lambda p: -abs(p.volume()))
        assert all(abs(p.volume()) < 1e-3 for p in pieces[1:]), (name, [round(float(p.volume()), 4) for p in pieces[1:6]])
        dest = folder / FILES[name]
        (r95.save_carrier if name == CARRIER else b.save_closed)(dest, pieces[0])
        written[dest.name] = dict(volume_mm3=round(float(pieces[0].volume()), 2), box_mm=[round(float(v), 3) for v in pieces[0].bounding_box()])
    written[r95.catch_release(folder).name] = "bent-catch copy of " + FILES[CARRIER] + ", by R95's recipe at R91's 0.66 mm stroke"
    report = dict(facts(), written=written)
    (folder.parent / "raised100.json").write_text(json.dumps(report, indent=2) + "\n")
    return report


def main(folder=MODELS):
    report = export(folder)
    print(json.dumps(dict(written=report["written"], arms=report["arms_from_pin_mm"], press=report["press"], lift_stop=report["lift_stop"]), indent=1), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:2])
