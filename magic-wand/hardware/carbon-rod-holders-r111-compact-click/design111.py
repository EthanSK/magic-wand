"""R111 compact click: a shorter holder, a freer click and posts that cannot push through.

Built on the R110 carrier and the R105 paddle (through R110's paddle recipe):

1. The hinge seat, pin, clip and the paddle's barrel come 5 mm down the rod, to
   sit straight behind the lift-stop bar.  The bar has to stay above the top
   edge of the upper keycaps to slide out to the right, so this is as close to
   the old length as the present lift stop allows.
2. More room where the click could bind: the hinge runs with 0.22 mm instead
   of 0.16 (cut from the holder), the raised key plates stop further from the
   bar, the bar's window is taller, and the lift stop is re-timed for its
   shorter lever.
3. The lip in front of the touch board is a solid 1.1 mm at its foot, flush
   with the paddle's front face.  R110's 0.8 mm foot thinned to a knife edge at the ends.
4. Both click-board posts get a head wider than the board's hole.  They go in
   after the board, straight down, and stop on it.
5. The battery sits 1.8 mm nearer the click end, and its outer rail is short;
   the corner of the holder that only carried that rail is gone.
6. The bar whose two posts go up through the paddle and the touch board is
   new.  The old one had a thin sprung finger on each post that had to be
   squeezed through the paddle, and it was printed standing up, so the posts
   were small stacks of layers; two of them snapped going in.  This one is a
   rigid bar with two solid posts, drawn to print lying down.  It passes
   through the paddle with room all round and is placed by pads and rails
   beside the bar, not by the holes.  Neck and head above the board are the
   old ones, so the same flat clips slide on.
7. The hood around the click switch stands 2.25 mm off the switch case all
   round (was 0.62), so a paddle pressed off centre has more room before a
   wall can rub.  The click tip and the roof over the switch are untouched.
8. The lip's ends stop short on full-thickness paddle with rounded corners,
   and a small gusset ties the lip down to the hood wall where no switch is
   beneath it.  The roof is no thicker anywhere over the switch.

Coordinates are the assembly's: rod along Y, +Z up.

Initial layout by Claude Fable 5.2. Final switch relief and post tolerances by Codex.
"""
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True
import numpy as np

HERE = Path(__file__).resolve().parent
HARDWARE = HERE.parent
sys.path.insert(0, str(HARDWARE / 'carbon-rod-holders-r110-level-keys'))
import design110 as r110        # noqa: E402

mf, r108 = r110.mf, r110.r108
box, both, along_x, on_grid, gap = r110.box, r110.both, r110.along_x, r110.on_grid, r110.gap
R110_OUT = HARDWARE / 'carbon-rod-holders-r110-level-keys' / 'exports'
r110.GUIDE = R110_OUT / 'assembly-guide.json'           # actors and poses as R110 assembled them
EXPORTS = HERE / 'exports'
STAGES = 'stages' in sys.argv
ROUND = mf.JoinType.Round

DECK_TOP, DECK_UNDER = 11.12, 7.27
OLD_PIVOT = (42.9, 12.7)                # hinge line (Y, Z) from R100 to R110
DOWN = 5.00                             # the hinge comes this far toward the click end
PIVOT = (OLD_PIVOT[0] - DOWN, OLD_PIVOT[1])
OLD_END = 47.05
SEAT_FROM = 38.45                       # front wall of the barrel trough: the hinge seat is everything behind it
PLUNGER_Y = -3.819
OLD_CLICK, OLD_STOP = 0.992, 1.011      # degrees about the old hinge line

BACK = 9.28                             # touch board from its R105 place; R110 used 9.58
SILL_TOP = 10.90                        # paddle loops under the bar (was 10.60)
WINDOW_TOP = 13.90                      # and over it (was 13.60)
BAR_FRONT, BAR_UNDER, BAR_FLOAT = 28.20, 11.32, 0.28    # the R109 bar's working edge, its relieved underside, its play in the ears
PAD_MIDDLE = 8.9705 - BACK

AXIAL, RADIAL = 0.22, 0.22              # hinge running room, sideways and around (both were 0.16)
LIP_FRONT, LIP_TOP, LIP_ROUND = -8.65, 20.95, 0.55      # the lip starts at the paddle's own front face
PLATE_END = 26.50                       # raised key plates are back at deck height from here

RAIL_END = 27.40                        # the outer battery rail ends here
SHOULDER = (-13.90, RAIL_END + .25)     # the holder's left corner behind the upper key is cut back to this
BATTERY_DOWN = 1.80

HEAD_UNDER = 11.00                      # click-board top is 10.97
HEAD_REACH, HEAD_ROOM = 0.80, 0.25      # how far the head goes past the 4.70 gauge, and what it leaves to its neighbours
POSTS = {'rounded_locator': ('OP1_Rounded_End_Post', 12.20, 0.30), 'connector_locator': ('OP1_Connector_End_Post', 11.70, 0.20)}
ABOVE_BOARD = ('switch', 'op1_barrels', 'sockets', 'terminals', 'op1_tails')
BOARD_GROUP = r110.BOARD_GROUP

HOLE = (7.75, 25.93 - BACK)             # the touch board's two mounting holes, 15.5 apart (3.0 nominal, never measured)
BAR_Z = (15.90, 17.70)                  # the post bar lies under the paddle's floor, as it always has
BOARD_Z = (19.30, 20.90)
LAYER = 0.20
LAND_R = 1.40                           # leave 0.10 radial at the board on the stepped shank
POST_HALF = 1.05                        # half width of the post across the bar
POST_Y = (-1.14, 1.26)                  # its front and rear faces from the hole axis: 12 layers apart
LEAD = 0.40                             # the post narrows to the clip neck over the board's last 0.4 mm
ROOT = 0.30                             # 45 degree skirt where each post leaves the bar
ROUTE = 0.42                            # room in front of and behind everything that passes up through the paddle
SEAT = 0.12                             # room each side of the bar where the paddle locates it
PAD_Z = 16.60                           # the locating pads hang this far down beside the bar
BAY = 2.25                              # room between the paddle's hood and the click switch's case (was 0.62)
BAY_TOP = 18.78                         # the relief runs up to just under the old ceiling, higher than the case ever stands in the hood
LEANS = {'sideways_mm': 0.16, 'along_mm': 0.15, 'roll_deg': 0.35, 'yaw_deg': 0.20}      # test leans, not measured play
TIE_UNDER = 18.05                       # underside of the gusset that ties the lip to the hood wall
LIP_END = 9.75                          # the lip stops here each side, half a millimetre deep


def turn(shape, degrees):
    """Positive presses the click end down, negative lifts it."""
    return shape.translate((0, -PIVOT[0], -PIVOT[1])).rotate((degrees, 0, 0)).translate((0, PIVOT[0], PIVOT[1]))


def scaled(old_degrees):
    """The angle about the new hinge that moves the click tip as far as old_degrees did about the old one."""
    old_arm, arm = OLD_PIVOT[0] - PLUNGER_Y, PIVOT[0] - PLUNGER_Y
    return float(np.degrees(np.arcsin(np.sin(np.radians(old_degrees)) * old_arm / arm)))


def stage(name, shape):
    if STAGES:
        r110.tight(name, shape)
        for piece in sorted(shape.decompose(), key=lambda p: p.volume())[:-1]:
            print('     loose piece', round(piece.volume(), 4), np.round(piece.bounding_box(), 3).tolist())
    return shape


def solid(shape):
    """The R110 mesh carries a seam along |X| 12.7.  A cut across it leaves
    flakes with no volume, and closing the seat up against the deck seals one
    hairline bubble.  Keep the real body only."""
    keep = [piece for piece in on_grid(shape).decompose() if piece.volume() > 1e-3]
    return keep[0] if len(keep) == 1 else mf.Manifold.compose(keep)


def round_part(points):
    """Centre and radius of the round part of an outline that also has a flat."""
    rel = points - (points.min(0) + points.max(0)) / 2
    spread = np.linalg.norm(rel, axis=1)
    keep = points[rel @ rel[spread.argmin()] / (spread * spread.min()) < .5]       # everything more than 60 degrees round from the flat
    cx, cy, k = np.linalg.lstsq(np.c_[2 * keep, np.ones(len(keep))], (keep ** 2).sum(1), rcond=None)[0]
    return np.array([cx, cy]), float(np.sqrt(k + cx * cx + cy * cy))


def eased_ways():
    """Nudges that together sweep the paddle AXIAL to each side and RADIAL all round the hinge line."""
    around = [(float(RADIAL * np.cos(a)), float(RADIAL * np.sin(a))) for a in np.radians(np.arange(0., 360., 30.))]
    return [(side, y, z) for side in (-AXIAL, 0., AXIAL) for y, z in around] + [(-AXIAL, 0., 0.), (AXIAL, 0., 0.)]


def exact(points):
    """A convex block through these corners, on the STL's own number grid."""
    return mf.Manifold.hull_points(np.float32(points).astype(float))


def prism(section, z0, z1):
    """A convex plan outline between two heights, on the STL's number grid."""
    ring = np.asarray(section.to_polygons()[0], float)
    return exact(np.concatenate([np.c_[ring, np.full(len(ring), z)] for z in (z0, z1)]))


def post_plan():
    # The post is printed lying on its rear face, so its length runs along
    # the printed lines instead of across them.  Lying down, a round section
    # comes out as a stack of 0.2 mm steps whose outer corners stand proud of
    # the circle that was drawn.  Draw the section a half layer shallower
    # above and below the axis, and the printed corners land on LAND_R.  The
    # first layer is drawn narrower still, for the way it spreads on the bed.
    rows = []
    for y in np.linspace(POST_Y[0], POST_Y[1], 131):
        wide = np.sqrt(LAND_R ** 2 - (abs(y) + LAYER / 2) ** 2)
        first = POST_Y[1] - LAYER
        if y > first:
            start, bed = np.sqrt(LAND_R ** 2 - (first + LAYER / 2) ** 2), np.sqrt((LAND_R - .06) ** 2 - POST_Y[1] ** 2)
            wide = start - (start - bed) * (y - first) / (LAYER / 2)
        rows.append((min(POST_HALF, float(wide)), float(y)))
    return mf.CrossSection([rows + [(-x, y) for x, y in rows[::-1]]])


def post_seat(body):
    # Two posts were snapped pushing the old bar up through the paddle.  Its
    # sprung fingers had to be squeezed through holes with about a tenth of a
    # millimetre to spare, and a string of filament in a hole that size is
    # enough to jam one.  The posts should now drop through with room all
    # round and nothing to squeeze.  So the holes only let the posts pass,
    # and the bar itself is placed by four small pads beside it, clear of
    # anything a post tip goes near.
    cx, cy = HOLE
    floor = (body ^ box((6., cy - 2.5, 17.), (8.4, cy - 1.7, 19.6))).bounding_box()
    block = (body ^ box((5., cy - 4., 18.), (8.5, cy + 4., 19.))).bounding_box()      # the floor either side, inboard of the rail
    rail = float((body ^ box((8.9, cy - .5, 16.5), (11., cy + .5, 17.5))).bounding_box()[0])
    under, top = float(floor[2]), float(floor[5])
    assert abs(under - BAR_Z[1]) < 1e-3 and abs(top - BOARD_Z[0]) < 1e-3 and abs(block[0] - 5.9) < .02 and abs(rail - 9.25) < .02, (floor, block, rail)
    body += both((6.2, cy - 1.75, under), (9.35, cy + 1.75, top))                 # the old holes closed, and the floor flat again over the bar ends
    x0, x1, y0, y1 = block[0] + .45, rail - .05, cy + POST_Y[0] - ROUTE, cy + POST_Y[1] + ROUTE
    plan = mf.CrossSection.square((x1 - x0, y1 - y0)).translate((x0, y0)).offset(-.4, ROUND).offset(.4, ROUND, 2., 32)
    hole = prism(plan, under, top + .7)
    # A slope on the front and rear edges underneath, so a post tip that
    # arrives a little off is steered in.  Not on the outer side: the rail
    # carries the click there and should not be notched.
    for at, way in ((y0, -1.), (y1, 1.)):
        hole += exact([(x, y, z) for x in (x0 + .1, 8.55) for y, z in ((at - way * .05, under), (at + way * .4, under), (at - way * .05, under + .45))])
    hole += exact([(x, y, z) for y in (y0 + .3, y1 - .3) for x, z in ((x0 + .05, under), (x0 - .15, under), (x0 + .05, under + .2))])
    # The bar bears upward on the strip inboard of each hole.  A sill under
    # that strip gives it a millimetre to sit on, sloped on top so it prints
    # without support with the paddle upside down.
    sill = exact([(x, y, z) for y in (block[1] + .3, block[4] - .3) for x, z in ((block[0] + .2, under), (block[0] + .2, under + .6), (block[0], under + .6), (block[0] - .6, under))])
    # Pads: one in front of the bar and one behind it at each end, SEAT from
    # the bar and inboard of where the posts pass.  Their lower edges slope,
    # so the bar finds its own place over the last millimetre.
    pads = []
    for near, far, way in ((cy + POST_Y[0] - SEAT, block[1] + .3, -1.), (cy + POST_Y[1] + SEAT, block[4] - .3, 1.)):
        pads.append(exact([(x, y, z) for x in (block[0] - .6, x0) for y, z in ((near, under), (near, PAD_Z + .35), (near + way * .35, PAD_Z), (far, PAD_Z), (far, under))]))
    extra = sill + pads[0] + pads[1]
    body = body - hole - hole.mirror((1., 0., 0.)) + extra + extra.mirror((1., 0., 0.))
    return body, {'hole_x': [round(float(x0), 3), round(float(x1), 3)], 'hole_y': [round(y0, 3), round(y1, 3)], 'hole_was_x': [6.42, 9.08], 'hole_was_y': [round(cy - 1.47, 3), round(cy + 1.48, 3)],
                  'floor_z': [round(under, 3), round(top, 3)], 'rail_face_x': round(rail, 3), 'pads_x': [round(float(block[0]) - .6, 3), round(float(x0), 3)],
                  'pad_faces_y': [round(cy + POST_Y[0] - SEAT, 3), round(cy + POST_Y[1] + SEAT, 3)], 'pads_z': [PAD_Z, round(under, 3)], 'bar_bears_on_x': [round(float(block[0]) - .6, 3), round(float(x0) - .15, 3)]}


def post_bar(old, rail):
    # One plain bar with two solid posts: no sprung finger, nothing thinner
    # than the clip neck.  Each post is as thick as the board's hole allows
    # where it passes the board, so the board cannot rock, and it touches a
    # tight hole only along narrow printed corners that give, never on a
    # broad face that wedges.  Above the board the neck and head are the
    # ones the flat clips already fit.
    cx, cy = HOLE
    (z0, z1), top, end = BAR_Z, BOARD_Z[1], rail - SEAT
    front, rear = POST_Y
    lens = post_plan()
    cell = box((cx - 2.5, cy - 2.5, top + .02), (cx + 2.5, cy + 2.5, 40.))
    neck = (old.slice(22.) ^ mf.CrossSection.square((5., 5.)).translate((cx - 2.5, cy - 2.5))).translate((-cx, -cy))
    slab = lambda section, a, b: mf.Manifold.extrude(section, b - a).translate((0, 0, a))
    hull = mf.Manifold.batch_hull
    wide = lens.offset(ROOT, ROUND, 2., 32) ^ mf.CrossSection.square((2 * POST_HALF + ROOT + .25, rear - front)).translate((-POST_HALF - ROOT, front))
    post = slab(lens, z1 - .5, top - LEAD) + hull([slab(lens, top - LEAD - .01, top - LEAD), slab(neck, top - .01, top)]) + slab(neck, top - .01, top + .1)
    post += hull([slab(wide, z1 - .5, z1), slab(lens, z1 + ROOT - .01, z1 + ROOT)])
    post += (old ^ cell).translate((-cx, -cy, 0))
    post = post.translate((cx, 0, 0))
    # Corners eased where the ends enter the rails, and the face that lies on
    # the bed drawn a little small so its spread first layer is not oversize.
    ring = lambda e, lo, hi: [(-e, lo), (e, lo), (e, hi - .3), (e - .3, hi), (-e + .3, hi), (-e, hi - .3)]
    base = mf.Manifold.hull_points(np.array([(x, y, z) for y, r in ((rear, ring(end - .12, z0 + .12, z1 - .12)), (rear - LAYER, ring(end, z0, z1)), (front, ring(end, z0, z1))) for x, z in r]))
    made = on_grid((base + post + post.mirror((1., 0., 0.))).translate((0, cy, 0)))
    above = lambda s: s ^ box((-20., 0., top + .03), (20., 40., 40.))
    return made, {'above_the_board_differs_from_r80_mm3': round((above(made) - above(old)).volume() + (above(old) - above(made)).volume(), 5), 'bar_end_x': round(end, 3),
                  'bar_y': [round(cy + front, 3), round(cy + rear, 3)], 'bar_z': list(BAR_Z), 'post_top_z': round(float(made.bounding_box()[5]), 3), 'pieces': len(made.decompose()), 'volume': round(made.volume(), 2), 'r80_volume': round(old.volume(), 2)}


def switch_bay(body, switch, face):
    # Under the roof the paddle has a hood that follows the click switch's
    # case, 0.62 mm from it on both long sides.  A thumb pressing off centre
    # swings the click end sideways, and once a hood wall leans on the case it
    # drags on the way down and may not come back up.  The click should feel
    # free with the thumb anywhere on the pad, so the hood now stands BAY
    # from the case all round.  The roof over the switch and the click tip are
    # not touched, so the strike is the same.
    foot = switch.project()
    clear = foot.offset(BAY, ROUND, 2., 48)
    slab = lambda section, a, b: mf.Manifold.extrude(section, b - a).translate((0, 0, a))
    # In a diagonal press the front of the hood swings 1.65 mm before the
    # hinge reaches its stop. Keep that arc clear, with room for translation.
    # A short, two-line rib stiffens the roof upside down on the print bed.
    # Build from the roof outline instead of leaving slivers of the old skirt.
    body -= slab(clear - foot, 12., BAY_TOP)
    footprint = body.slice(18.35)
    wall = (foot.offset(BAY + .90, ROUND, 2., 48) - clear) ^ footprint
    wall = wall.offset(-.34, ROUND, 2., 32).offset(.34, ROUND, 2., 32)
    body += slab(wall, 16.40, 18.40)
    # The lip crosses the hood on nothing but the roof skin, which cannot be
    # thicker where the switch is underneath.  In the front left corner there
    # is no switch underneath, so tie the lip down to the hood wall there.
    edge = body.slice(19.1).offset(-.02, mf.JoinType.Miter)
    tie = (mf.CrossSection.square((17., face - .05 - LIP_FRONT)).translate((-8.5, LIP_FRONT)) - clear) ^ edge
    tie = tie.offset(-.2, ROUND).offset(.2, ROUND, 2., 32)
    body += slab(tie, TIE_UNDER, 19.05)
    return body, {'room_to_switch_case': BAY, 'was': 0.62, 'relieved_below_z': BAY_TOP, 'roof_and_tip': 'unchanged', 'stiffening_rib_mm2': round(wall.area(), 2),
                  'rib_bounds': [np.round(piece.bounds(), 2).tolist() for piece in wall.decompose()], 'lip_tie_area_mm2': round(tie.area(), 2), 'lip_tie_bounds': [np.round(p.bounds(),2).tolist() for p in tie.decompose()], 'lip_tie_z': [TIE_UNDER, 18.9]}


def paddle(switch):
    r110.BACK = BACK
    _, body, face = r110.paddle()        # R105 paddle, board seat BACK toward the click end, lip cut where the board edge sits
    body, seat = post_seat(body)
    body, bay = switch_bay(body, switch, face)
    seat['hood'] = bay
    # The lip.  R110 left a ridge that stood 0.35 mm back from the front face
    # with a hairline groove at its foot: under half a millimetre of wall, so
    # it peeled off like a support.  It should read as part of the paddle and
    # survive a thumbnail.  Carry the front face straight up into it, 1.1 mm
    # deep at the foot, and round the top front edge for the lap of the thumb.
    # Its two ends ran out to knife edges along the paddle's cut corners,
    # which is where a peel starts.  End it while it is still half a
    # millimetre deep, with a rounded end, on the thick part of the paddle.
    edge = body.slice(19.1).offset(-.02, mf.JoinType.Miter) ^ mf.CrossSection.square((2 * LIP_END, 12.)).translate((-LIP_END, face - .05 - 12.))
    plan = mf.Manifold.extrude(edge.offset(-.25, ROUND).offset(.25, ROUND, 2., 32), 3.).translate((0, 0, 18.6))
    nose = [(LIP_FRONT + LIP_ROUND * (1 - np.cos(a)), LIP_TOP - LIP_ROUND * (1 - np.sin(a))) for a in np.linspace(0., np.pi / 2, 13)]
    lip = along_x(mf.CrossSection([([(LIP_FRONT, 19.0)] + nose + [(face + .5, LIP_TOP), (face + .5, 19.0)])[::-1]]), -11., 11.) ^ plan
    assert lip.volume() > 20., lip.volume()
    body += lip
    # Lift stop.  The loops still pass under and over the same bar, but the
    # hinge is 5 mm nearer, so the same gap would let the pad rise far more.
    # A taller sill keeps the free lift at the pad about where R109 put it; a
    # taller window keeps the bar well clear on the way down.
    body += both((8.40, 27.60, 10.55), (10.30, 31.40, SILL_TOP))
    body -= both((8.00, 27.72, 13.50), (10.75, 31.28, WINDOW_TOP))
    # Front (roof, board seat, loops) stays; barrel and beam ends move with
    # the hinge.  A short solid gusset replaces the long beams between them.
    front = body ^ box((-12., -10., 0.), (12., 32.52, 25.))
    rear = (body ^ box((-12., 37.85, 0.), (12., 48., 25.))).translate((0, -DOWN, 0))
    ties = []
    for side in (1., -1.):
        span = sorted((side * 0., side * 11.))
        upright = front ^ box((span[0], 31.30, 14.0), (span[1], 32.52, 19.3))
        stub = rear ^ box((span[0], 37.85 - DOWN, 13.0), (span[1], 38.30 - DOWN, 19.4))
        ties.append(mf.Manifold.batch_hull([upright, stub]))
    return on_grid(front + rear + ties[0] + ties[1]), face, seat


def key_carrier(moving):
    old = r108.load(R110_OUT / 'key-carrier.stl')
    # The raised key plates ended 0.3 mm in front of the lift-stop bar with a
    # sloped face that prints as an overhang.  Anything hanging off that face
    # tips the bar, and the bar is what the paddle clears least when pressed.
    # Finish the slope at the switch's own edge and leave the bar 0.8 mm of flat deck.
    flush, crown = float(np.float32(DECK_TOP)), DECK_TOP + r110.RAISE + .08
    wedge = lambda x0, x1: mf.Manifold.hull_points(np.float32([(x, y, z) for x in (x0, x1) for y, z in (
        (PLATE_END - (crown - flush), crown), (PLATE_END, flush), (27.05, flush), (27.05, crown))]).astype(float))
    body = stage('plates', old - wedge(13.0, 34.) - wedge(-34., -10.8))

    # Battery: only the rod-side rail needs to be long.  Keep the outer rail
    # from its start to RAIL_END and carry its own loading end forward, so the
    # pack still enters the shape it always has.
    hang = (-20.9, -14.0)
    reach = (body ^ box((hang[0], 30., -1.5), (hang[1], 38., DECK_UNDER))).bounding_box()[4]
    entry = (body ^ box((hang[0], reach - 2.6, -1.5), (hang[1], reach + .2, DECK_UNDER + .03))).translate((0, RAIL_END - reach, 0))
    body = body - box((hang[0], RAIL_END - 2.58, -1.5), (hang[1], 40., DECK_UNDER)) + on_grid(entry)
    # With the rail short, the left corner behind the upper key carries
    # nothing.  Cut it back to the hinge neck, rounded where a palm meets it.
    x, y = SHOULDER
    outer = (body ^ box((-45., y - 3., 8.6), (-20., y - 1., 10.6))).bounding_box()[0]
    corner = mf.CrossSection.square((40., 40.)).translate((x - 40., y)).offset(-1., ROUND, 2., 48).offset(1., ROUND, 2., 48)
    body -= mf.Manifold.extrude(corner, 40.).translate((0, 0, -10.))
    body -= box((outer - 1., y - 1.5, -8.), (outer + 1.5, y + .5, 22.)) - mf.Manifold.cylinder(32., 1.5, 1.5, 64).translate((outer + 1.5, y - 1.5, -9.))
    body = stage('shoulder', on_grid(body))

    # Hinge seat: everything behind the trough's front wall is one unit
    # (cheeks, barrel trough, clip pocket, rear wall, the slab under them).
    # Set it DOWN the rod, straight behind the bar's ears and the pockets the
    # paddle's loops drop into, and end the holder with it.
    # Every plane two pieces share below is a number that binary holds
    # exactly, and the move is a whole 5 mm, so the pieces meet with no
    # slivers between them.
    taken, start, join = SEAT_FROM + .08125, SEAT_FROM - DOWN + .1125, 36.5
    side = (body ^ box((-20., 40., 8.), (20., 41., 9.))).bounding_box()            # the slab's own side walls
    seat = (body ^ box((-14.5, taken, -20.), (14.5, OLD_END + .5, 30.))).translate((0, -DOWN, 0))
    seat -= box((-15., 30., -20.), (15., join, 7.42))       # under the old deck its floor is the old deck's own
    body = body ^ box((-60., -60., -30.), (60., join, 40.))
    body -= box((-10.9, start, 7.57), (10.9, 37., 40.)) + box((side[0], 34.5, 7.57), (side[3], 37., 40.))
    # The deck in front had two gabled pockets left from an older trough.  Fill
    # what is left of them, so the trough starts at one plain wall.
    body += box((-6.5, 31.6, 8.2), (6.5, start, DECK_TOP - .02))
    body = stage('seat', solid(body + seat))
    # Running room.  The paddle's barrel and end collars ran 0.16 mm from the
    # seat; a printed bore with a whisker left in it closes that.  The holder
    # is the thick side, so the room is cut out of it and the paddle's thin
    # collars keep their walls.
    back, before = moving ^ box((-12., SEAT_FROM - DOWN - .75, 0.), (12., 50., 25.)), body.volume()
    for way in eased_ways():
        body -= back.translate(way)
    # Each collar ends in a sharp rim, and nudging a sharp rim only scores a
    # hairline.  Open the floor it faces with a plain round pocket instead.
    rim = (back ^ box((8.3, PIVOT[0] - 3.2, 0.), (9., PIVOT[0] + 3.2, 25.))).bounding_box()
    assert 8.5 < rim[3] < 8.7 and 5.2 < rim[5] - rim[2] < 5.4, rim
    disc = mf.CrossSection.circle((rim[5] - rim[2]) / 2 + RADIAL, 96).translate(PIVOT)
    body -= along_x(disc, rim[3] - .3, rim[3] + AXIAL) + along_x(disc, -rim[3] - AXIAL, -rim[3] + .3)
    if STAGES:
        print('   easing takes', round(before - body.volume(), 3), 'of', round(before, 1), 'collar ends at', round(rim[3], 3), 'radius', round((rim[5] - rim[2]) / 2, 3))
    return old, stage('eased', solid(body)), round(float(reach), 3), [round(float(side[0]), 3), round(float(side[3]), 3)]


def outline(shapes, slab, step=.05):
    """Points every `step` along the plan outline of what the shapes have inside the slab."""
    rows = [np.zeros((0, 2))]
    for shape in shapes:
        for ring in (shape ^ slab).project().to_polygons():
            ring = np.asarray(ring, float)
            for a, b in zip(ring, np.roll(ring, -1, 0)):
                count = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
                rows.append(a + (b - a) * np.linspace(0, 1, count, endpoint=False)[:, None])
    return np.concatenate(rows)


def post(old, neighbours, top, bevel):
    # The post went into the holder first and the board was lowered over its
    # 4.70 knob, so nothing could be wider than the board's hole, and a firm
    # push sent the knob down through it.  Turn the order round: board first,
    # then the post down through the board, with a head that lands on the
    # board.  Below the head it is the same post (gauge, cone, D journal, snap
    # button), except that its thin flange is trimmed to the gauge so it
    # passes the hole.  The D journal already fixes which way the post faces,
    # so the head can be wide where there is room and flat toward the click
    # switch and the solder beside it.
    ring = np.asarray(old.slice(10.8).to_polygons()[0])
    centre, gauge = round_part(ring)
    reach = gauge + HEAD_REACH
    slab = box((centre[0] - 7, centre[1] - 7, HEAD_UNDER - .1), (centre[0] + 7, centre[1] + 7, 30.))   # all the way up: the post comes straight down
    rel = outline(neighbours, slab) - centre
    far = np.linalg.norm(rel, axis=1)
    flats = []
    for _ in range(80):
        bad = far < reach + HEAD_ROOM
        for normal, at in flats:
            bad &= rel @ normal < at + HEAD_ROOM - 1e-6
        if not bad.any():
            break
        nearest = np.flatnonzero(bad)[np.argmin(far[bad])]
        flats.append((rel[nearest] / far[nearest], float(far[nearest]) - HEAD_ROOM))
    # The click switch overhangs the hole on the side the gauge already has
    # its flat, so the head has a flat there too and bears on the rest.
    assert all(at >= gauge - .2 for _, at in flats), (gauge, [round(at, 3) for _, at in flats])
    around = np.radians(np.arange(360.))
    width = np.full(360, reach)
    for normal, at in flats:
        facing = np.cos(around) * normal[0] + np.sin(around) * normal[1]
        width = np.where(facing > 1e-9, np.minimum(width, at / np.maximum(facing, 1e-9)), width)
    plan = mf.CrossSection.circle(reach, 128)
    for normal, at in flats:
        plan ^= mf.CrossSection.square((20., 40.)).translate((at - 20., -20.)).rotate(float(np.degrees(np.arctan2(normal[1], normal[0]))))
    plan = plan.offset(-.3, ROUND, 2., 48).offset(.3, ROUND, 2., 48).translate(tuple(centre))
    lift = lambda section, z: np.c_[np.asarray(section.to_polygons()[0], float), np.full(len(section.to_polygons()[0]), z)]
    head = mf.Manifold.hull_points(np.concatenate([lift(plan, HEAD_UNDER), lift(plan, top - bevel), lift(plan.offset(-bevel, ROUND, 2., 48), top)]))
    stem = old ^ mf.Manifold.cylinder(HEAD_UNDER + 5., gauge + .005, gauge + .005, 128).translate((float(centre[0]), float(centre[1]), -5.))
    made = on_grid(stem + head)
    across = np.linalg.norm(np.asarray(plan.to_polygons()[0]) - centre, axis=1)
    return made, {'centre_xy': np.round(centre, 3).tolist(), 'gauge_radius': round(gauge, 3), 'head_radius_most': round(float(across.max()), 3), 'head_radius_least': round(float(across.min()), 3),
                  'flats_toward_degrees': [round(float(np.degrees(np.arctan2(n[1], n[0]))), 1) for n, _ in flats], 'flats_at_radius': [round(at, 3) for _, at in flats],
                  'degrees_of_hole_rim_under_head': {'by_0.2_or_more': int((width >= 2.38 + .2).sum()), 'by_0.5_or_more': int((width >= 2.38 + .5).sum())}, 'pieces': len(made.decompose()),
                  'head_z': [HEAD_UNDER, top], 'flange_trimmed_mm3': round(old.volume() - (old ^ box((-50, -50, HEAD_UNDER + .02), (50, 50, 50))).volume() - stem.volume(), 3),
                  'head_to_neighbours': min(gap(made ^ box((-50, -50, HEAD_UNDER - .01), (50, 50, 50)), s) for s in neighbours)}


def closing(a, b, lo, hi, away):
    """Angle between lo and hi at which a (turning) first meets b; away is the sign of the turn."""
    for _ in range(18):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if turn(a, away * mid).min_gap(b, 1.) > 1e-3 else (lo, mid)
    return round(lo, 3)


def lean(shape, press, sideways=0., along=0., roll=0., yaw=0.):
    """The pressed paddle shifted and leaned about the middle of the hinge line."""
    return shape.translate((0, -PIVOT[0], -PIVOT[1])).rotate((press, 0, 0)).rotate((0, roll, 0)).rotate((0, 0, yaw)).translate((sideways, PIVOT[0] + along, PIVOT[1]))


def off_axis(moving, scene, strokes):
    # A thumb never presses dead centre.  Shift and lean the paddle every way
    # at once by the test amounts and see what each part of it comes nearest
    # to, at rest and through the click.  The click tip is listed apart from
    # the hood: the tip is meant to end a hair above the switch case.
    import itertools
    near = moving ^ box((-12., -10., 0.), (12., 14., 25.))
    tip_zone = box((-1.6, -5.6, 0.), (2.4, -2., 18.93))
    pieces = {'click_tip': near ^ tip_zone, 'hood_and_roof': near - tip_zone, 'whole_paddle': moving}
    ways = [(0., 0., 0., 0.)] + list(itertools.product(*[(-v, v) for v in LEANS.values()]))
    arm, rows = PIVOT[0] - PLUNGER_Y, {}
    for label, stroke in strokes.items():
        press, row = float(np.degrees(np.arcsin(stroke / arm))), {}
        for who, piece in pieces.items():
            targets = {n: s for n, s in scene.items() if (who == 'whole_paddle') == (n in ('carrier', 'bar', 'hinge_pin', 'pin_clip'))}
            posed = [lean(piece, press, *way) for way in ways]
            for n, s in targets.items():
                gaps = [float(p.min_gap(s, 3.)) for p in posed]
                if min(gaps) < 2.:
                    worst = int(np.argmin(gaps))
                    row['%s_to_%s' % (who, n)] = {'square': round(gaps[0], 3), 'leaning': round(gaps[worst], 3), 'worst_lean': dict(zip(LEANS, ways[worst]))}
        rows[label] = {'tip_travel_mm': stroke, 'degrees': round(press, 3), **row}
    return rows


def swing(moving, scene, press):
    """How far the click end can swing round before the paddle meets anything, and what it meets."""
    out = {}
    for side in (1., -1.):
        for yaw in np.arange(.1, 2.55, .1):
            posed = lean(moving, press, yaw=side * float(yaw))
            met = [n for n, s in scene.items() if posed.min_gap(s, .5) < .01]
            if met:
                out['click_end_toward_plus_x' if side > 0 else 'click_end_toward_minus_x'] = {'yaw_degrees': round(float(yaw), 1), 'click_tip_moves_sideways_mm': round(float(np.radians(yaw)) * (PIVOT[0] - PLUNGER_Y), 2), 'meets': met}
                break
    return out


def bending(section):
    """Area and the two bending moduli of one plan outline: mm2 and mm3."""
    ring = np.asarray(max(section.decompose(), key=lambda s: s.area()).to_polygons()[0], float)
    x, y = ring[:, 0], ring[:, 1]
    u, v = np.roll(x, -1), np.roll(y, -1)
    cross = x * v - u * y
    area = cross.sum() / 2
    cx, cy = ((x + u) * cross).sum() / (6 * area), ((y + v) * cross).sum() / (6 * area)
    across = ((y * y + y * v + v * v) * cross).sum() / 12 - area * cy * cy
    along = ((x * x + x * u + u * u) * cross).sum() / 12 - area * cx * cx
    return {'area_mm2': round(float(abs(area)), 2), 'modulus_for_a_push_along_the_bar_mm3': round(float(abs(along) / np.abs(x - cx).max()), 2),
            'modulus_for_a_push_across_the_bar_mm3': round(float(abs(across) / np.abs(y - cy).max()), 2)}


def post_route(bar, old_bar, pad, old_pad, sensor, clips, moved):
    """Old_pad is the R110 paddle, whose board sat `moved` further toward the click end."""
    cx, cy = HOLE
    tips = bar ^ box((-20., 0., BAR_Z[1] + ROOT + .05), (20., 40., 40.))
    drops = np.arange(0., 8.45, .1)
    route = {}
    for label, (dx, dy) in {'bar_centred': (0., 0.), 'bar_hard_to_one_side': (SEAT, 0.), 'bar_hard_forward': (0., -SEAT), 'bar_hard_back': (0., SEAT), 'bar_hard_into_a_corner': (SEAT, SEAT)}.items():
        gaps = [float(tips.translate((dx, dy, -float(t))).min_gap(pad, 1.)) for t in drops]
        route[label] = {'least_room_round_the_posts_mm': round(min(gaps), 3), 'with_the_bar_this_far_below_its_seat_mm': round(float(drops[int(np.argmin(gaps))]), 1),
                        'most_bar_inside_paddle_mm3': round(max(float((bar.translate((dx, dy, -float(t))) ^ pad).volume()) for t in drops), 6)}
    old_route = max(float((old_bar.translate((0, -moved, -float(t))) ^ old_pad).volume()) for t in drops)
    cell = mf.CrossSection.square((5., 5.)).translate((cx - 2.5, cy - 2.5))
    slide, fit = np.arange(0., 8.05, .1), {}
    for n, clip in clips.items():
        now = [float((bar ^ clip.translate((0, -float(t), 0))).volume()) for t in slide]
        was = [float((old_bar ^ clip.translate((0, -float(t), 0))).volume()) for t in slide]
        fit[n] = {'seated_inside_bar_mm3': round(now[0], 5), 'most_while_sliding_on_mm3': round(max(now), 4), 'r80_most_while_sliding_on_mm3': round(max(was), 4),
                  'most_difference_from_r80_mm3': round(float(np.abs(np.array(now) - np.array(was)).max()), 5), 'head_over_a_lifted_clip_mm3': round(float((bar ^ clip.translate((0, 0, .95))).volume()), 4),
                  'clip_to_paddle': gap(clip, pad)}
    return {'through_the_paddle': route, 'r80_bar_through_r110_paddle_most_inside_mm3': round(old_route, 5),
            'in_the_board': {'hole_mm': 3.0, 'hole_measured': False, 'bar_inside_board_mm3': round(float((bar ^ sensor).volume()), 6), 'r80_bar_inside_board_mm3': round(float((old_bar ^ sensor).volume()), 5),
                             'room_as_drawn_mm': gap(bar, sensor), 'shank_corner_target_diameter_mm': 2 * LAND_R, 'shank_radial_target_mm': round(1.5 - LAND_R, 3),
                             'full_section_z': [BOARD_Z[0], BOARD_Z[1] - LEAD], 'full_section_left_under_a_board_lifted_0.8_mm': round(BOARD_Z[1] - LEAD - BOARD_Z[0] - .8, 2),
                             'inside_board_lifted_0.8_mm3': round(float((bar ^ sensor.translate((0, 0, .8))).volume()), 6)},
            'flat_clips': fit,
            'sections': {'new_post_in_the_paddle_and_board': bending(bar.slice(18.6) ^ cell), 'r80_rigid_body_in_the_board': bending(old_bar.slice(19.8) ^ cell), 'r80_rigid_body_in_the_paddle': bending(old_bar.slice(18.6) ^ cell),
                         'clip_neck_both': bending(bar.slice(22.) ^ cell), 'note': 'section sizes only; no strength is claimed'}}


def build():
    doc = json.loads(r110.GUIDE.read_text())
    part = lambda n, module='pin_hinge', step=16: r110.actor(doc, n, module, step)
    still = {n: part(n) for n in ('switch', 'board', 'housing', 'plug', 'op1_wire', 'terminals', 'sockets', 'op1_barrels', 'op1_tails', 'plunger', 'paddle_stop')}
    new_paddle, face, seat = paddle(still['switch'])
    old_carrier, carrier, rail_reach, slab = key_carrier(new_paddle)
    old_paddle = r108.load(R110_OUT / 'models' / 'Touch_Paddle-assembly.stl')
    posts, heads = {}, {}
    for name, (label, top, bevel) in POSTS.items():
        posts[name], heads[label] = post(part(name), [still[n] for n in ABOVE_BOARD] + [carrier], top, bevel)
    board_move = round(9.58 - BACK, 3)                  # against the R110 guide
    board = {n: part(n).translate((0, board_move, 0)) for n in BOARD_GROUP}
    old_bar = board.pop('post_bar')
    hole = (mf.CrossSection.square((5., 5.)).translate((HOLE[0] - 2.5, HOLE[1] - 2.5)) - board['sensor'].slice(20.)).bounds()
    assert abs(hole[0] + hole[2] - 2 * HOLE[0]) < .01 and abs(hole[1] + hole[3] - 2 * HOLE[1]) < .01 and abs(hole[2] - hole[0] - 3.) < .01, hole
    post_bar_, bar_facts = post_bar(old_bar, seat['rail_face_x'])
    (EXPORTS / 'models').mkdir(parents=True, exist_ok=True)
    files = {'exports/key-carrier.stl': carrier, 'exports/models/Touch_Paddle-assembly.stl': new_paddle, 'exports/models/DFR_Post_Bar-assembly.stl': post_bar_}
    files.update({'exports/models/%s.stl' % POSTS[n][0]: s for n, s in posts.items()})
    for name, shape in files.items():
        r108.save(HERE / name, shape)

    bar = still.pop('paddle_stop')
    plunger = still.pop('plunger')
    group = mf.Manifold.batch_boolean(list(board.values()), mf.OpType.Add) + post_bar_
    hinge = {n: part(n).translate((0, -DOWN, 0)) for n in ('hinge_pin', 'pin_clip')}
    battery = part('battery', 'key', -1).translate((0, -BATTERY_DOWN, 0))
    beside = {}
    for name in doc['modules']['key']['actors']:
        other = part(name, 'key', -1)
        if 'batter' not in name and 'carrier' not in name and other.volume() < 3000 and battery.min_gap(other, 3.) < 3.:
            beside[name] = [gap(battery.translate((0, BATTERY_DOWN, 0)), other), gap(battery, other)]
    arm, lever = PIVOT[0] - PLUNGER_Y, PIVOT[0] - BAR_FRONT
    lift = {'bar_on_deck': closing(new_paddle, bar, 0., 9., -1), 'bar_up_in_its_slots': closing(new_paddle, bar.translate((0, 0, BAR_FLOAT)), 0., 9., -1)}
    angles = {'click': scaled(OLD_CLICK), 'stop_by_design': scaled(OLD_STOP), 'tip_meets_switch_case': closing(new_paddle, still['switch'], 0., 3., 1), 'old_1.2_equivalent': scaled(1.2)}
    world = dict(still, carrier=carrier, bar=bar, **posts, **hinge)
    travel = {}
    for label, angle, lifted in [('rest', 0., 0.), ('click', angles['click'], 0.), ('stop', angles['stop_by_design'], 0.), ('over', angles['old_1.2_equivalent'], 0.),
                                 ('lift_bar_down', -lift['bar_on_deck'], 0.), ('lift_bar_up', -lift['bar_up_in_its_slots'], BAR_FLOAT)]:
        p, g = turn(new_paddle, angle), turn(group, angle)
        scene = dict(world, bar=bar.translate((0, 0, lifted)))
        travel[label] = {'degrees': round(angle, 3), 'paddle_to': {n: gap(p, s) for n, s in scene.items()}, 'board_group_to': {n: gap(g, s) for n, s in scene.items()}}
    rear = lambda s, y: s ^ box((-12, y - 5., 0), (12, 60, 25))
    strokes = {'rest': 0., 'click': round(float(np.sin(np.radians(angles['click'])) * arm), 3), 'old_1.2_equivalent': round(float(np.sin(np.radians(angles['old_1.2_equivalent'])) * arm), 3)}
    leaning = off_axis(new_paddle, dict(world, plunger=plunger), strokes)
    hard = {n: s for n, s in world.items() if n not in ('op1_wire',)}
    report = {
        'hinge_down_the_rod': DOWN, 'pivot_yz': list(PIVOT), 'old_pivot_yz': list(OLD_PIVOT), 'carrier_end_y': OLD_END - DOWN, 'old_carrier_end_y': OLD_END, 'r95_end_y': 36.45,
        'what_stops_it_there': 'the lift-stop bar must stay above the upper keycaps (Y 26.2) to slide out to the right; its ears and the loop pockets end at Y 33.4 and the hinge seat now starts at 33.5',
        'lift_stop': {'bar': 'R109 Lift_Stop_Bar, same file and pose', 'bar_offset': [0, 0, 0], 'contact_y': BAR_FRONT, 'lever_mm': round(lever, 3), 'old_lever_mm': round(OLD_PIVOT[0] - BAR_FRONT, 3),
                      'sill_top_z': SILL_TOP, 'window_top_z': WINDOW_TOP, 'gap_to_bar_underside': round(BAR_UNDER - SILL_TOP, 3), 'bar_slides_over_sill_with': round(DECK_TOP - SILL_TOP, 3),
                      'free_lift_degrees': lift, 'free_lift_at_pad_middle_mm': {k: round(float(np.sin(np.radians(v)) * (PIVOT[0] - PAD_MIDDLE)), 3) for k, v in lift.items()},
                      'holder_meets_paddle_at_lift_degrees': closing(new_paddle, carrier, 0., 14., -1)},
        'click': {'plunger_y': PLUNGER_Y, 'lever_mm': round(arm, 3), 'old_lever_mm': round(OLD_PIVOT[0] - PLUNGER_Y, 3), 'degrees': {k: round(v, 3) for k, v in angles.items()},
                  'tip_travel_mm': {k: round(float(np.sin(np.radians(v)) * arm), 3) for k, v in angles.items()}, 'tip_to_plunger_at_rest': gap(new_paddle, plunger)},
        'hinge_running_room': {'before': gap(rear(old_paddle, OLD_PIVOT[0]), old_carrier), 'after': gap(rear(new_paddle, PIVOT[0]), carrier), 'asked': {'sideways': AXIAL, 'around': RADIAL},
                               'cut_from': 'the holder', 'pin_to_holder': gap(hinge['hinge_pin'], carrier), 'clip_to_holder': gap(hinge['pin_clip'], carrier),
                               'pin_inside_holder_mm3': round((hinge['hinge_pin'] ^ carrier).volume(), 3), 'pin_inside_r110_holder_mm3': round((part('hinge_pin') ^ old_carrier).volume(), 3),
                               'clip_inside_holder_mm3': round((hinge['pin_clip'] ^ carrier).volume(), 3), 'clip_inside_r110_holder_mm3': round((part('pin_clip') ^ old_carrier).volume(), 3)},
        'raised_plates_end_y': PLATE_END, 'plate_end_to_bar_head': round(27.3 - PLATE_END, 3), 'hinge_slab_side_walls_x': slab,
        'touch_board': {'back_from_r105': BACK, 'move_against_r110_guide': [0, board_move, 0], 'board_edge_y': round(r110.BOARD_EDGE - BACK, 4), 'pad_middle_y': round(PAD_MIDDLE, 4),
                        'lip': {'front_y': -8.65, 'face_y': face, 'depth': round(face + 8.65, 4), 'was': 0.80, 'crest_z': round(float(new_paddle.bounding_box()[5]), 3), 'roof_under_board': r110.SKIN,
                                'ends_at_x': [-LIP_END, LIP_END], 'depth_at_its_ends': 0.5, 'ends': 'rounded, on the full-thickness paddle; they used to run out to knife edges at X 10.3',
                                'tie': {k: v for k, v in seat['hood'].items() if k.startswith('lip_tie')},
                                'why_not_more': 'the click switch is under the middle of the lip, 0.5 mm below the roof at full click'}},
        'touch_posts': {'file': 'exports/models/DFR_Post_Bar-assembly.stl', 'pose': 'identity: exported seated, in assembly coordinates, for the board at its R111 place',
                        'replaces': 'R80 DFR_Post_Bar (guide pose translate 0 1.02 0, which would be 0 %.2f 0 here)' % (1.02 + board_move),
                        'what_changed': ['no sprung finger and no slot: one rigid bar with two solid posts', 'post section in the paddle and board 2.10 x 2.40 with shank corners on a 2.80 circle (R80: 2.54 x 1.57 rigid body plus a 0.55 finger)',
                                         'nothing has to be squeezed through the paddle: the holes are 2.85 x 3.24 (were 2.66 x 2.95) with sloped lower edges', 'the bar is placed by four pads beside it and by the rails at its ends, not by the holes',
                                         'the bar bears upward on a sill inboard of each hole', 'neck and head above the board are the R80 ones, so the R59 flat clips fit as before',
                                         'drawn to be printed lying on its rear face, so the printed lines run the length of each post'],
                        'print': {'lying_on': 'its rear face, the one toward the hinge (Y %.2f)' % (HOLE[1] + POST_Y[1]), 'layer_mm': LAYER, 'why': 'upright, every post is a stack of small layers and snaps across them',
                                  'section_drawn_for_this': 'half a layer shallower than the circle above and below the axis, so the printed step corners land on it; printed upright it would be 0.1 mm slack fore and aft'},
                        'bar': bar_facts, 'paddle_seat': {k: v for k, v in seat.items() if k != 'hood'}, 'room': {'route_front_and_back_mm': ROUTE, 'seat_each_side_mm': SEAT},
                        'order': ['hold the bare paddle upside down and drop the bar in, posts through the two holes, until it sits between the pads', 'turn it over holding the bar up, lower the touch board onto the posts',
                                  'slide each flat clip on from the lower end as before'],
                        'held_by': 'the two flat clips only: nothing grips the paddle or the board, so until the clips are on the bar must be held in', **post_route(post_bar_, old_bar, new_paddle, old_paddle, board['sensor'], {n: board[n] for n in ('clip_left', 'clip_right')}, board_move),
                        'to_board_fittings': {n: gap(post_bar_, s) for n, s in board.items()}},
        'hood': dict(seat['hood'], click_tip='unchanged: same face, same place over the plunger', skirt_depth='short ribs start at Z 16.40, with the centre cleared for the switch'),
        'off_axis': {'test_leans': LEANS, 'about': 'the middle of the hinge line; every combination of all four, both ways', 'cases': leaning,
                     'click_end_swings_until': {'at_rest': swing(new_paddle, hard, 0.), 'at_click': swing(new_paddle, hard, angles['click'])}},
        'posts': {'order': ['seat the click board flat in the holder with its plug, with no posts in the holder', 'push each post straight down through its board hole into the holder, flat of its journal toward the white connector as before, until it snaps and the head sits on the board'],
                  'to_take_the_board_out': 'push each post back up from under the holder first', 'pose': 'identity, assembly coordinates', 'head_underside_z': HEAD_UNDER, 'board_top_z': 10.97, 'board_hole_radius': 2.38,
                  'print': 'head down on the bed', 'heads': heads,
                  'to_neighbours': {POSTS[n][0]: {k: gap(s, v) for k, v in dict(still, carrier=carrier).items()} for n, s in posts.items()}},
        'battery': {'move': [0, -BATTERY_DOWN, 0], 'outer_rail_y': [20.5, RAIL_END], 'outer_rail_was_to_y': rail_reach, 'left_corner_cut': {'x_below': SHOULDER[0], 'y_above': SHOULDER[1]},
                    'inside_carrier_mm3': {'r110_place_r110_carrier': round((old_carrier ^ part('battery', 'key', -1)).volume(), 3), 'new_place': round((carrier ^ battery).volume(), 3),
                                           'one_mm_further': round((carrier ^ battery.translate((0, -1., 0))).volume(), 3)},
                    'to_r110_guide_parts_before_and_after': beside, 'to_click_parts_after': {n: gap(battery, s) for n, s in still.items() if battery.min_gap(s, 3.) < 3.},
                    'front_end_to_carrier': gap(battery ^ box((-30., 0., -5.), (0., 13.2, 10.)), carrier),
                    'bare_past_the_cut_corner': {'x': [round(float(battery.bounding_box()[0]), 2), SHOULDER[0]], 'y': [SHOULDER[1], round(float(battery.bounding_box()[4]), 2)]},
                    'box': np.round(battery.bounding_box(), 2).tolist(), 'past_carrier_end': round(float(battery.bounding_box()[4]) - (OLD_END - DOWN), 2)},
        'actor_moves_against_r110_guide': {'translate_0_minus_%.2f_0' % DOWN: ['hinge_pin', 'pin_clip'], 'translate_0_plus_%.2f_0' % board_move: [n for n in BOARD_GROUP if n != 'post_bar'],
                                           'translate_0_minus_%.2f_0' % BATTERY_DOWN: ['battery'], 'new_file_identity_pose': ['key carrier', 'paddle', 'DFR_Post_Bar'] + [POSTS[n][0] for n in POSTS],
                                           'unchanged': ['paddle_stop', 'sockets', 'key switches', 'click board, switch and plug']},
        'travel': travel,
        'pieces': {n: len(s.decompose()) for n, s in files.items()}, 'box': {n: np.round(s.bounding_box(), 3).tolist() for n, s in files.items()},
        'volume': {n: round(s.volume(), 1) for n, s in files.items()} | {'r110 carrier': round(old_carrier.volume(), 1), 'r110 paddle': round(old_paddle.volume(), 1)},
        'sha256': {n: r110.digest(HERE / n) for n in files},
    }
    (EXPORTS / 'design111.json').write_text(json.dumps(report, indent=1) + '\n')
    return report, files


if __name__ == '__main__':
    report, files = build()
    for key, value in report.items():
        if key == 'travel':
            for label, row in value.items():
                print(label, row['degrees'], 'paddle', sorted((v, k) for k, v in row['paddle_to'].items())[:7], '| board group', sorted((v, k) for k, v in row['board_group_to'].items())[:4])
        elif key == 'off_axis':
            for label, row in value['cases'].items():
                print('lean', label, row['tip_travel_mm'], sorted((v['leaning'], v['square'], k) for k, v in row.items() if isinstance(v, dict))[:9])
            print('swing', json.dumps(value['click_end_swings_until']))
        elif key not in ('sha256', 'actor_moves_against_r110_guide', 'what_stops_it_there'):
            print(key, json.dumps(value))
