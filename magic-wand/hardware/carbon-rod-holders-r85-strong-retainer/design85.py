"""R85: a reinforced sliding OP1 retainer, and the holder with its two
retainer rails starting later to make room for that. Run this file to export both and write
retainer85.json. The R77 paddle, R80 post bar, R59 board clips, the hinge pin and the R82
pin clip are used as printed; the holder is the R79 holder less two small cuts.

Ethan, with the R82 retainer in his hand: "the slidey thing that clips into the ... that
holds the OP1 in place, it's so weak. It's got such a weak point that could just snap so
easily. There should be none of that." No photograph says which point he means, so every
part of the load path was looked at again.

What the retainer is. A flat U, 1.2 mm thick, that slides in under the paddle: a front
bridge, and two arms that pass round the OP1 switch and under the holder's two rails. The
arms hold the small OP1 board down. Beside the switch each side carries a hood whose lip
hangs over one of the paddle's feet, so the paddle cannot be lifted off. The left arm also
carries the sprung latch that clicks into the left rail.

What was weak in R82, measured on its file.
* Where each arm leaves its hood. Under each foot the plate is cut right through (the open
  floor Ethan needed for a free click), so along the foot only the hood and a strip of
  plate 0.45 mm wide under it join the front of the part to its arm. The hood stops where
  the rail begins, 0.65 mm behind the foot, and the arm carries on as flat plate. Every
  cross-section there looked full (4.2 mm2 or more, which is what the earlier checks
  measured), but the plastic that runs straight through from hood to arm was only that
  strip and a 0.3 mm ledge: 0.68 mm2, at a square corner. Bending an arm, or lifting the
  paddle against the lips, works that strip like a hinge.
* The lips ran the whole length of each foot, so a lifted paddle met them first at the
  front, 4.9 mm in front of the rail that holds the retainer down.
* The hood itself was a 0.45 mm web at plate level, easy to flex sideways.
* The latch slit and its relief ended in square corners on the arm's rigid edge.

What R85 does.
* Hoods become blocks. Each hood is carried outward to 8.4 mm from the centre line (7.8)
  from 0.4 mm above the bed, on a 45 degree underside, and forward along the side of the
  bridge as a shoulder that slopes down to the plate. 6.6 mm2 runs straight through beside
  the foot (4.7). Nothing moves toward the foot: the face beside it stays at 6.75, the
  ledge at 0.3, the floor under it open.
* Arm roots, with a matching holder. The neck was there because the holder's rails began
  0.7 mm behind the foot, so hood and arm could only meet end to end. A first R85 widened
  the neck; Astra's slice still found one road carrying it. So the holder changes too: this
  file also exports the R79 holder with the front 1.95 mm of its two rails taken off (they
  begin at v 3.55, not 1.60; nothing else on it is touched). Each hood now runs back over
  its arm for 1.5 mm, beside and above the arm's outer edge, and tapers away in height and
  in plan. From the foot to the rail 2.92 mm2 runs straight through (R82: 0.68), with a
  section modulus of 0.97 mm3 up and down (0.127) and 0.63 sideways (0.057). The inside
  corner is also filled at 45 degrees. The retainer and the holder go together.
* Lips only over the rear of each foot (from v -0.6 back). The lip's height over the foot,
  its 45 degree face, its edge and its eased entry are R82's. In front of it the same
  section carries on as a roof 0.3 mm higher, which a lifted foot does not reach. A lifted
  paddle now meets the lips at the rear of the foot, beside the overlap, not at its front.
  It is stopped about 0.07 degree later than on R82.
* Bridge. A 0.4 mm land behind the grip rib, between the two shoulders.
* Latch. The slit's anchored end and the corner where its relief meets the arm are rounded
  (0.3 mm). The spring strip, its bump and its travel are unchanged.

What stays as it was. Behind the overlap each arm is the plain R53 arm, 3.6 x 1.2 mm: it
has to pass under its rail and under the paddle's feet on the way in. The thinnest rigid
section in the CAD model is now the 2.05 x 1.2 mm edge beside the latch slit, whose width is the
latch's travel. See `limits` in retainer85.json.

The gap the model shows between the OP1 board's right edge and the holder (1.6 mm) is not
used for anything: the board's width is a photo estimate and the real board may fill it.

Board frame as hinge69: u across the OP1 board, v along it (the retainer slides in toward
+v), z up. Nothing here is a claim of physical fit or of strength in the hand.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r82-click-retainer'))
import design82 as r82  # noqa: E402

r80, b, h, h69, r61 = r82.r80, r82.b, r82.h, r82.h69, r82.r61
LID = r82.LID                                           # 'OP1_Lid_Stop-assembly.stl', the name every plate since R70 uses
R82_LID, R80_LID = r82.OUT / LID, r82.R80_LID
R82_SHA = '8be792c2557f1990f56521649f80af068ef749f6e232692862f3a4b7ee18f1cf'     # the retainer in the R84 kit
REUSED = r82.REUSED
CARRIER = Path(REUSED['Key_Carrier']).name               # the holder's file name, as R79's: R85 exports a matching holder with later rail noses

# ------------------------------------------------------------------ kept from R82 (board frame)
LEG_V, FOOT_TIP = r82.LEG_V, r82.FOOT_TIP                # the paddle's legs, -3.30 to 0.90 along the board; foot tip 5.75
PLATE_Z = b.LID_Z                                        # 11.15 to 12.35: the plate. Its underside is the bed, and the board's datum
PLATE_TOP, POST_TOP = r82.PLATE_TOP, r82.POST_TOP        # 12.35 and 15.05
HALF = r82.HALF                                          # 7.20: the plate's edge, which the holder's rails set
STEM_IN, LEDGE_TOP = r82.STEM_IN, r82.LEDGE_TOP          # 6.75 and 11.45: the face beside the foot and the low ledge under it. Ethan's free click: not moved
LIP_TIP, PILLAR, LEAD, RAMP = r82.LIP_TIP, r82.PILLAR, r82.LEAD, r82.RAMP        # lip edge 5.50, front pillar, and the eased end where the foot comes in
POCKET_V = (LEG_V[0] - r80.POCKET_END[0], LEG_V[1] + r80.POCKET_END[1])          # -4.45 to 1.55: the pocket round each foot, as R80 and R82
RAIL_START, RAIL_WALL, RAIL_LIP = b.RAIL_START, b.RAIL_WALL, b.RAIL_LIP          # the holder's rails: from v 1.6, wall from 7.35, lip from 5.6 at z 12.47
# ------------------------------------------------------------------ R85: the hoods become blocks
BLOCK_OUT = 8.40                 # outer face (R82: 7.80). The paddle's side rib comes no nearer than 9.0, and the holder is only floor out here
BLOCK_EDGE = 0.60                # chamfer on the outer top edge, toward that rib
UNDER_Z = PLATE_Z[0] + 0.40      # the block grows outward from the plate's edge on a 45 degree underside that starts here (R82: from the plate's top).
#                                  The holder's deck beside the left arm stands 0.2 mm above the plate's underside, and the retainer floats 0.34 sideways
SHOULDER_FROM = -7.60            # each block runs forward along the side of the bridge to here, its top sloping down at 45 degrees from the pillar
# ------------------------------------------------------------------ R85: the arm roots
EASE = dict(from_v=1.05, to_u=6.25, top_z=PLATE_Z[0] + 1.40)       # the inside corner between hood and arm, filled at 45 degrees from 0.15 mm behind the leg.
#                                  It stops 0.35 mm under where a foot at rest passes on the way in, and the foot is never beside it when the retainer is home
# The first R85 only widened the neck where each arm left its hood, and Astra's slice showed one road still carrying it. The neck exists
# because the holder's rail began 0.7 mm behind the foot, so hood and arm could only meet end to end. The rails' noses now begin later
# (a local cut on the holder, below), and each hood runs back over its arm for 1.5 mm and is one piece with it across the arm's whole edge.
NOSE = 3.55                      # where the holder's two rails begin now (R53 to R79: 1.60). 5.05 mm of rail is left over the right arm, 13.75 over the left.
#                                  At 3.35 Astra's two slices left about 0.12 mm of bead gap (0.10 conservatively) at a nose with the retainer pushed fully home
#                                  (+0.12) and hard to one side (-0.20): too little for a slide Ethan has found hard. Astra's CAD probe gives 0.19 mm at 3.55
NOSE_LEAD = 0.51                 # the plan lead-in at the front of each rail wall, as the R79 holder had it: from 8.03 to the wall at 7.52
OVERLAP = dict(to_v=3.05, out=8.15, top=13.95, edge=0.40, taper_from=2.30)   # the hood's run over the arm: inside Astra's measured clear band
#                                  (|u| 6.90 to 8.20, v to 3.05, z to 13.95). Its top slopes down at 45 degrees to meet the arm 0.50 mm in front of the new
#                                  nose, and its outer wing closes in plan to the arm's edge, so the arm leaves it without a step
# ------------------------------------------------------------------ R85: where a lifted paddle meets the lips
LIP_FROM = -0.60                 # the lips start here (R82: -4.00). The paddle's lift is stopped at the rear of each foot, 4.15 mm ahead of the R85 rail nose (R82: 4.90 mm)
ROOF_RISE = 0.30                 # in front of that the lip's section stays as a roof, for the block's stiffness, this much higher over the foot so the foot never loads it
# ------------------------------------------------------------------ R85: bridge and latch
LAND = dict(half=5.60, v=(-7.70, -5.30), rise=0.40)      # a low land behind the grip rib (which stays 0.6 mm high)
SLIT = dict(u=(-HALF + .95, -HALF + 1.55), v=(b.DETENT[0] - 7.2, b.DETENT[0] + 1.4), radius=0.30)     # the R53 latch slit, 4.0 to 12.6; its ends are rounded
PAD_OPTIONS = dict(r82.PAD_OPTIONS, why='one narrow tie on the front bridge, as R82; none on the arms, blocks or shoulders',
                   removal='hold the retainer by its bridge and blocks and peel the pad away from the front edge; do not pull on the two arms')
PRINT = dict(orientation='plate down, as R69 to R82', supports=False, steepest_overhang_deg=45)
SPAN = 0.50                      # two cross-sections this far apart: what is in both runs straight through


def _block_shell():
    """Outer side of a block, right-hand side, in (u, z): out from the plate's edge at 45 degrees, up, and a chamfered top.
    It starts 0.02 mm inside the plate so the two are one solid, not two that touch."""
    return [(HALF - .02, PLATE_TOP - .01), (HALF - .02, UNDER_Z - .02), (BLOCK_OUT, UNDER_Z + BLOCK_OUT - HALF), (BLOCK_OUT, POST_TOP - BLOCK_EDGE), (BLOCK_OUT - BLOCK_EDGE, POST_TOP)]


def post():
    """One side's hood, right-hand side. Ethan's slidey thing has to take handling without a
    weak point: the hood is a block now, with a sloped shoulder along the bridge, a lip over
    only the rear of the foot, and filled corners where the arm leaves it. The faces the foot
    can come near are R82's, so the click stays as free as it was."""
    v0, v1 = POCKET_V
    shell = _block_shell()
    # Beside the foot: from the R82 face outward. Nothing is added inboard of 6.75.
    block = b.prism_xz([(STEM_IN, PLATE_TOP - .01)] + shell + [(STEM_IN, POST_TOP)], v0, v1 + .01)
    # In front of the pocket: R82's pillar, and a shoulder standing on the bridge, sloping down so nothing ends in a step.
    front = b.prism_xz([(LIP_TIP, PLATE_TOP - .01)] + shell + [(LIP_TIP, POST_TOP)], SHOULDER_FROM, v0 + .01)
    top = v0 - PILLAR
    front -= b.prism_yz([(top, POST_TOP), (top - 4., POST_TOP - 4.), (top - 4., POST_TOP + 1.), (top, POST_TOP + 1.)], LIP_TIP - 1., BLOCK_OUT + 1.)
    # The lip: R82's section, height over the foot and eased entry, but only over the rear of the foot.
    lip = b.prism_xz([(LIP_TIP, r82._face(LIP_TIP)), (STEM_IN + .02, r82._face(STEM_IN + .02)), (STEM_IN + .02, POST_TOP), (LIP_TIP, POST_TOP)], LIP_FROM, v1 + .01)
    lip -= b.prism_xy([(LIP_TIP - .01, v1 - LEAD), (LIP_TIP - .01, v1 + .03), (LIP_TIP + LEAD, v1 + .03)], 0, 40)
    length, rise = RAMP
    a, c = LIP_TIP - .05, STEM_IN + .03
    wedge = [(a, v1 - length, r82._face(a)), (c, v1 - length, r82._face(c)), (a, v1 + .03, r82._face(a)), (c, v1 + .03, r82._face(c)),
             (a, v1 + .03, r82._face(a) + rise * 1.03), (c, v1 + .03, r82._face(c) + rise * 1.03)]
    lip -= mf.Manifold.hull_points(np.array(wedge, float))
    # In front of the lip the same section carries on as a roof over the front of the foot, raised so that a lifted foot meets the lip and never the roof.
    high = lambda u: r82._face(u) + ROOF_RISE
    roof = b.prism_xz([(LIP_TIP, high(LIP_TIP)), (STEM_IN + .02, high(STEM_IN + .02)), (STEM_IN + .02, POST_TOP), (LIP_TIP, POST_TOP)], v0 - .01, LIP_FROM + .01)
    # Arm root, inside: the square corner where the hood's face met the arm is filled, from the pocket's floor to just over the plate.
    e = EASE
    ease = b.prism_xy([(STEM_IN + .02, e['from_v']), (STEM_IN + .02, v1 + .01), (e['to_u'], v1 + .01)], LEDGE_TOP - .03, e['top_z'])
    return block + front + lip + roof + ease + overlap()


def overlap():
    """Where the arm leaves its hood, right-hand side. The independent checks located a weak junction here: hood and arm met end
    to end through one strip. The hood now runs back over the arm, beside and above its outer edge, and
    tapers away in height and in plan, so the arm joins at its own full section. Its inner face is the
    hood's (6.75), which already passes the foot on the way in; nothing is added over the foot's path."""
    o, v1 = OVERLAP, POCKET_V[1]
    section = [(STEM_IN, PLATE_TOP - .01), (HALF - .02, PLATE_TOP - .01), (HALF - .02, UNDER_Z - .02), (o['out'], UNDER_Z + o['out'] - HALF),
               (o['out'], o['top'] - o['edge']), (o['out'] - o['edge'], o['top']), (STEM_IN, o['top'])]
    end, t = o['to_v'], o['taper_from']
    upper = b.prism_xz(section, v1 - .2, end + .01)
    upper -= b.prism_yz([(end - 5., PLATE_TOP + 5.), (end, PLATE_TOP), (end + 1., PLATE_TOP), (end + 1., PLATE_TOP + 6.), (end - 5., PLATE_TOP + 6.)], STEM_IN - 1., o['out'] + 1.)
    # Beside the arm, at the arm's own level, the wing carries on a little further and closes to the arm's edge.
    wing = b.prism_xz([(HALF - .02, UNDER_Z - .02), (o['out'], UNDER_Z + o['out'] - HALF), (o['out'], PLATE_TOP), (HALF - .02, PLATE_TOP)], v1 - .2, t + o['out'] - HALF + .01)
    return (upper + wing) - b.prism_xy([(o['out'] + .1, t - .1), (HALF, t + o['out'] - HALF), (HALF, end + 1.), (o['out'] + .1, end + 1.)], PLATE_Z[0] - 1., POST_TOP)


def rail_cut():
    """What comes off the holder, in the assembly frame: the front of both rails, lip and wall, above the deck,
    and the plan lead-in at the new noses."""
    deck = PLATE_Z[0] + .21                               # the deck beside the left arm is at 11.35; on the right a 0.2 mm footprint of the wall stays
    nose = b.box(RAIL_LIP[0] - .1, 8.70, RAIL_START - .1, NOSE, deck, 14.5)
    wall = 7.52
    lead = b.prism_xy([(wall - .01, NOSE - .01), (wall + NOSE_LEAD, NOSE - .01), (wall - .01, NOSE + NOSE_LEAD)], deck, RAIL_LIP[1])
    return b.to_world(h69._mirror_u(nose + lead))


def carrier():
    """The R79 holder with the front 1.95 mm of its two retainer rails taken off, and the same plan lead-in
    cut again at the new noses. Nothing else on the holder is touched and nothing is added. The arms are
    still under 5.05 and 13.75 mm of rail, and the latch notch (at v 11.2) is where it was. — Claude Fable 5.2"""
    return b.load(REUSED['Key_Carrier']) - rail_cut()


def features():
    """Everything R85 puts on the R82-notched plate, in the assembly frame."""
    return b.to_world(h69._mirror_u(post())) + b.to_world(land()) + b.to_world(latch_corners())


def land():
    """The bridge is what the fingers hold. A low land behind the grip rib, between the shoulders."""
    return b.box(-LAND['half'], LAND['half'], LAND['v'][0] - .01, LAND['v'][1], PLATE_TOP - .01, PLATE_TOP + LAND['rise'])


def latch_corners():
    """The latch slit ended in two square corners on the arm's rigid edge. Both are rounded; the
    spring strip, its bump, its 0.6 mm of travel and its free end are not touched. Returns the
    two fillets to add (each drawn as its own outline, so no surface is left only touching)."""
    (u0, u1), (v0, v1), r = SLIT['u'], SLIT['v'], SLIT['radius']
    arc = lambda cu, cv, a0, a1: [(cu + r * np.cos(np.radians(a)), cv + r * np.sin(np.radians(a))) for a in np.linspace(a0, a1, 25)]
    # The anchored end: a full round across the 0.6 mm slit.
    root = [(u0 - .01, v0 - .01), (u1 + .01, v0 - .01), (u1 + .01, v0 + r)] + arc((u0 + u1) / 2, v0 + r, 360., 180.) + [(u0 - .01, v0 + r)]
    # The far end: the corner between the arm's rigid edge and the arm's tail, behind the spring strip's free end.
    far = [(u1 + .01, v1 - r), (u1 + .01, v1 + .01), (u1 - r, v1 + .01)] + arc(u1 - r, v1 - r, 90., 0.)
    return b.prism_xy(root, *PLATE_Z) + b.prism_xy(far, *PLATE_Z)


def lid():
    plain = r61.prior.old.n.lid_plain()                   # the R53 plate, rails' fit and left spring latch
    body = (plain - b.to_world(r82.notch())) + features()                                # R82's pockets, ledges and open floors, exactly
    return body.simplify(.0005)                           # faces that share a plane leave slivers a few millionths wide; they must not reach the file


def parts():
    return {LID: h.h70.previous.one_piece(lid(), 'R85 retainer', limit=.001)}


# ------------------------------------------------------------------ gauges
_INV = np.linalg.inv(np.vstack([np.asarray(b.board_matrix()), [0, 0, 0, 1]]))[:3].tolist()
frame = lambda shape: shape.transform(_INV)


def _strip_modulus(section):
    """Section modulus about the section's own horizontal axis, from 0.02 mm strips (section in (u, -z))."""
    if section.area() < 1e-6:
        return 0.
    x0, y0, x1, y1 = (float(v) for v in section.bounds())
    rows = [(y + .01, float((section ^ r80._rect(x0 - 1., x1 + 1., y, y + .02)).area())) for y in np.arange(y0, y1, .02)]
    area = sum(a for _, a in rows)
    mid = sum(y * a for y, a in rows) / area
    inertia = sum(a * (y - mid) ** 2 for y, a in rows)
    return inertia / max(y1 - mid, mid - y0)


def load_path(shape):
    """Along each side, front to arm tip: the cross-section, and the part of it that runs straight
    through SPAN of length. A full-looking section beside an abrupt change of shape shows up as a
    small straight-through figure; that is how the R82 arm roots were missed. — Claude Fable 5.2"""
    body = frame(shape).rotate((90, 0, 0))                # slicing at v then gives (u, -z)
    out = {}
    for side, (u0, u1), end in (('left', (-12., 0.), b.TINE_END[0]), ('right', (0., 12.), b.TINE_END[1])):
        window = r80._rect(u0, u1, -17., -10.)
        rows = []
        for v in np.arange(b.LID_FRONT + .3, end - .45, .05):
            here = body.slice(float(v)) ^ window
            through = (body.slice(float(v - SPAN / 2)) ^ window) ^ (body.slice(float(v + SPAN / 2)) ^ window)
            rows.append((round(float(v), 2), float(here.area()), float(through.area()), through))
        zone = lambda v0, v1: [r for r in rows if v0 <= r[0] <= v1]
        least = lambda picked, k: dict(mm2=round(min(r[k] for r in picked), 3), at_v_mm=min(picked, key=lambda r: r[k])[0])
        root = min(zone(POCKET_V[1] - .5, NOSE + .5), key=lambda r: r[2])          # from the rear of the foot to just under the R85 rail nose: both the old junction and the new one
        out[side] = dict(bridge=least(zone(-9., -5.3), 2), beside_the_foot=least(zone(POCKET_V[0], LEG_V[1]), 2),
                         arm_root=dict(straight_through_mm2=round(root[2], 3), at_v_mm=root[0], section_modulus_mm3=round(_strip_modulus(root[3]), 4),
                                       sideways_section_modulus_mm3=round(_strip_modulus(root[3].rotate(90.)), 4)),
                         arm=least(zone(NOSE + .5, end - .5), 2), least_plain_cross_section=least(rows, 1), least_straight_through=least(rows, 2))
        if side == 'left':
            (s0, s1), spine = SLIT['v'], r80._rect(SLIT['u'][1] - .001, 0., -17., -10.)
            picked = [(v, float((body.slice(float(v)) ^ spine).area())) for v in np.arange(s0 + .05, s1, .05)]
            out[side]['rigid_spine_beside_the_latch_slit_mm2'] = round(min(a for _, a in picked), 3)
    return out


def printed(shape):
    """Plate down on the bed: any island that starts on nothing, and the widest step out over the layer below."""
    local = frame(shape).translate((0, 0, -PLATE_Z[0]))
    count = int(round(float(local.bounding_box()[5]) / .2))
    below, loose, step = None, [], 0.
    for i in range(count):
        section = local.slice(.2 * (i + .5))
        if below is not None:
            loose += [round(.2 * i, 1) for piece in section.decompose() if piece.area() > .02 and (piece ^ below.offset(.21, mf.JoinType.Round)).area() < 1e-4]
            for d in np.arange(.05, .61, .05):
                if (section - below.offset(float(d), mf.JoinType.Round)).area() < .01:
                    step = max(step, round(float(d), 2))
                    break
        below = section
    return dict(PRINT, layers=count, islands_starting_on_nothing=loose, widest_step_over_the_layer_below_mm=step)


def slide_error(lids, paddle, bar, fit, hw, floats):
    """The retainer left short of home and hard to either side, with the paddle at rest, clicked and
    over-pressed leaning: nothing sets the slide to a tenth, so the new corner fills are tried there too."""
    k, vol, rot = fit.k, fit.vol, h.rotate
    M = np.asarray(b.board_matrix())
    U, V = M[:, 0], M[:, 1]
    stop = k.onset(lambda a: vol(rot(paddle, a), hw['switch']) > .001, 0, 4, 24)
    front = (paddle ^ b.box(-40, 40, -40, 26., -20, 40)) + bar
    station = np.array([0., b.STATION[1], b.FREE_TOP - .8])

    def lean(shape, roll, shift, heel):
        tilt = np.degrees(heel / (h.AXIS - station[1]))
        return shape.translate(-station).rotate((tilt, roll, 0)).translate(station + np.array([shift, 0, 0]))

    poses = [('rest', front), ('full click', rot(front, stop)), ('quarter degree past', rot(front, stop + .25))]
    poses += [('full click, pressed on the %s corner' % label, lean(rot(front, stop), roll, shift, 0.)) for label, roll, shift in (('right', .45, .16), ('left', -.45, -.16))]
    poses += [('past full click, leaning %s, hinge end lifted' % label, lean(rot(front, stop + .25), roll, shift, .35)) for label, roll, shift in (('right', .8, .2), ('left', -.8, -.2))]
    out = {}
    for name, lid_ in lids.items():
        rows = {}
        for short in (0., .3, .5):
            gaps, into = [], 0.
            for s in (-floats['toward_minus_u'], 0., floats['toward_plus_u']):
                moved = lid_.translate(tuple(U * s - V * short))
                gaps += [float(q.min_gap(moved, 3.)) for _, q in poses]
                into = max(into, max(vol(q, moved) for _, q in poses))
            rows['%.1f mm short of home' % short] = dict(least_gap_mm=round(min(gaps), 3), most_overlap_mm3=round(float(into), 5))
        out[name] = rows
    return out


def seated(new, old, carrier, paddle, bar, hw, floats, click):
    """What R85 adds to the part, where the retainer sits and on its way in: against the holder, the
    paddle at rest and the OP1 parts, centred and hard to either side."""
    U = np.asarray(b.board_matrix())[:, 0]
    # The new plastic itself, from the drawing, less the R82 part: comparing the two files leaves skins a few millionths thick all over the plate.
    # The latch fillets are left out here: they lie in the plate's own thickness, on the holder's seat as the plate does.
    stands = b.to_world(h69._mirror_u(post())) + b.to_world(land())
    added = b.union(piece for piece in (stands - old).decompose() if piece.volume() > .002)
    fillets = b.to_world(latch_corners()) - old
    fixed = dict(holder=carrier, paddle_and_post_bar_at_rest=paddle + bar, op1_board=hw['board'], switch=hw['switch'],
                 other_op1_parts=b.union(hw[n] for n in ('sockets', 'housing', 'plug', 'terminals', 'fasteners')))
    shifts = (-floats['toward_minus_u'], 0., floats['toward_plus_u'])
    here = {name: dict(new_material_into_mm3=round(max(float((added.translate(tuple(U * s)) ^ shape).volume()) for s in shifts), 5),
                       new_material_nearest_mm=round(min(float(added.translate(tuple(U * s)).min_gap(shape, 3.)) for s in shifts), 3)) for name, shape in fixed.items()}
    guide = json.loads((r80.OUT / 'assembly-guide.json').read_text())['modules']['pin_hinge']
    samples = [s for step in guide['steps'] if step['title'] in ('Fit the OP1 retainer', 'Remove the OP1 retainer') for s in step['samples']]
    way = {name: 9. for name in fixed}
    for sample in samples:
        pose = np.array(sample['lid'], float).reshape(3, 4)
        for s in shifts:
            moved = added.transform(pose.tolist()).translate(tuple(U * s))
            for name, shape in fixed.items():
                way[name] = min(way[name], float(moved.min_gap(shape, 3.)) if float((moved ^ shape).volume()) < 1e-6 else 0.)
    lifted = lambda lid_: round(float((lid_ ^ hw['board'].translate((0, 0, .35))).volume()), 2)
    # A lifted paddle has to meet the lips, at the rear of each foot, and never the roof in front of them.
    v0 = POCKET_V[0]
    roof = new ^ b.to_world(h69._mirror_u(b.box(LIP_TIP - .1, STEM_IN - .02, v0, LIP_FROM - .05, PLATE_TOP + .6, POST_TOP + .1)))
    lips = new ^ b.to_world(h69._mirror_u(b.box(LIP_TIP - .1, STEM_IN - .02, LIP_FROM, POCKET_V[1] + .1, PLATE_TOP + .6, POST_TOP + .1)))
    lift = []
    for case in click['r85']['cases']:
        s, angle = case['retainer_shifted_mm'], case['lips_stop_the_lift_at_deg']
        up = h.rotate(paddle, -angle)
        lift.append(dict(retainer_shifted_mm=s, lift_stopped_at_deg=angle, foot_to_lip_mm=round(float(up.min_gap(lips.translate(tuple(U * s)), 3.)), 3),
                         foot_to_roof_mm=round(float(up.min_gap(roof.translate(tuple(U * s)), 3.)), 3)))
    return dict(side_offsets_mm=[round(s, 2) for s in shifts], new_material_mm3=round(float(added.volume()), 2), where_it_sits=here, at_the_top_of_the_lift=lift,
                latch_fillets=dict(mm3=round(float(fillets.volume()), 3), into_the_holder_mm3=round(max(float((fillets.translate(tuple(U * s)) ^ carrier).volume()) for s in shifts), 5),
                                   into_the_board_mm3=round(float((fillets ^ hw['board']).volume()), 5)), on_its_way_in_and_out=dict(poses=len(samples), new_material_nearest_mm={k_: round(v, 3) for k_, v in way.items()}),
                board_lifted_0_35_mm_is_caught_mm3=dict(r82=lifted(old), r85=lifted(new)), board_seated_into_the_retainer_mm3=round(float((new ^ hw['board']).volume()), 5))


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    assert digest(R82_LID) == R82_SHA, 'the R82 retainer file changed'
    made = parts()
    for name, shape in made.items():
        b.save_closed(OUT / name, shape)
    b.save_closed(OUT / CARRIER, carrier())
    new, old, r80lid = b.load(OUT / LID), b.load(R82_LID), b.load(R80_LID)
    paddle, bar = b.load(REUSED['Touch_Paddle']), b.load(REUSED['DFR_Post_Bar'])
    carrier_, old_carrier = b.load(OUT / CARRIER), b.load(REUSED['Key_Carrier'])
    fit, hw = r82._hardware()
    click = r82.float_study(dict(r80=r80lid, r82=old, r85=new), paddle, bar, carrier_, fit, hw)
    floats = click['retainer_side_float_in_the_holder_mm']
    box = lambda shape: [round(float(v), 2) for v in frame(shape).bounding_box()]
    U = np.asarray(b.board_matrix())[:, 0]
    shifts = (-floats['toward_minus_u'], 0., floats['toward_plus_u'])
    taken = [piece for piece in (old_carrier ^ rail_cut()).decompose() if piece.volume() > .01]        # from the cut itself: comparing the two files leaves skins along every face
    held = lambda lid_, body: [round(float((lid_.translate(tuple(U * s + np.array([0, 0, .30]))) ^ body).volume()), 2) for s in shifts]
    sits = lambda lid_, body: [round(float((lid_.translate(tuple(U * s)) ^ body).volume()), 4) for s in shifts]
    holder = dict(
        file=CARRIER, sha256=digest(OUT / CARRIER), made_from=dict(file=str(Path(REUSED['Key_Carrier']).relative_to(HERE.parent)), sha256=digest(REUSED['Key_Carrier'])),
        rails_begin_at_v_mm=dict(r79=RAIL_START, r85=NOSE), rail_left_over_each_arm_mm=dict(right=round(b.TINE_END[1] - NOSE, 2), left=round(b.TINE_END[0] - NOSE, 2)), latch_notch_v_mm=b.DETENT[0],
        pieces_taken=[dict(mm3=round(float(p.volume()), 3), box_mm=box(p)) for p in taken], added='nothing: the holder is the R79 file less this cut',
        volume_mm3=dict(r79=round(float(old_carrier.volume()), 1), r85=round(float(carrier_.volume()), 1)), solids=len(carrier_.decompose()),
        retainer_lifted_0_30_mm_is_caught_by_the_rails_mm3=dict(side_offsets_mm=[round(s, 2) for s in shifts], r82_in_the_r79_holder=held(old, old_carrier), r85_in_the_r85_holder=held(new, carrier_)),
        # The side offsets are the first steps at which the R80 retainer touched the holder, so a little overlap at the two ends is how they were found.
        seated_retainer_into_the_holder_mm3=dict(r82_in_the_r79_holder=sits(old, old_carrier), r85_in_the_r85_holder=sits(new, carrier_)))
    report = dict(
        revision='R85', physical_fit_verified=False, strength_verified=False, sliced=False, written={LID: digest(OUT / LID), CARRIER: digest(OUT / CARRIER)}, replaces=dict(retainer=R82_SHA, holder=holder['made_from']['sha256']),
        holder=holder,
        reused={name: dict(file=str(Path(path).relative_to(HERE.parent)), sha256=digest(path)) for name, path in REUSED.items() if name != 'Key_Carrier'},
        ethan='the slidey thing that holds the OP1 in place is so weak; it has such a weak point that could snap so easily; there should be none of that',
        kept_from_r82=dict(post_face_u_mm=STEM_IN, ledge_top_z_mm=LEDGE_TOP, plate_edge_u_mm=HALF, lip_edge_u_mm=LIP_TIP, lip_above_foot_mm=h69.LIFT_GAP, foot_tip_u_mm=FOOT_TIP,
                           pocket_v_mm=list(POCKET_V), open_floor='R82 notch() is cut unchanged', lip_entry=dict(plan_cut_back_mm=LEAD, underside_rises_mm=RAMP[1], over_mm=RAMP[0]),
                           plate_z_mm=list(PLATE_Z), top_z_mm=POST_TOP, latch='spring strip, bump, slit width and free end'),
        changed=dict(block_outer_u_mm=dict(r82=r82.HOOD_OUT, r85=BLOCK_OUT), block_underside_starts_z_mm=dict(r82=PLATE_TOP, r85=UNDER_Z), block_top_chamfer_mm=dict(r82=r82.HOOD_EDGE, r85=BLOCK_EDGE),
                     shoulder_along_the_bridge_from_v_mm=SHOULDER_FROM, lips_from_v_mm=dict(r82=round(POCKET_V[0] - PILLAR, 2), r85=LIP_FROM),
                     lift_meets_the_lip_this_far_in_front_of_the_rail_nose_mm=dict(r82=round(RAIL_START - LEG_V[0], 2), r85=round(NOSE - LIP_FROM, 2)),
                     roof_in_front_of_the_lip_is_higher_by_mm=ROOF_RISE,
                     arm_root=dict(inside_corner_fill=EASE, hood_runs_over_the_arm=OVERLAP, overlap_of_hood_and_full_arm_mm=round(OVERLAP['to_v'] - POCKET_V[1], 2),
                                   overlap_ends_in_front_of_the_rail_nose_by_mm=round(NOSE - OVERLAP['to_v'], 2)),
                     bridge_land=LAND, latch_slit_corner_radius_mm=SLIT['radius']),
        load_path=dict(span_mm=SPAN, reading='straight-through is the area common to two cross-sections SPAN apart, per side', r82=load_path(old), r85=load_path(new),
                       plain_arm=dict(mm2=round((HALF - b.LID_SLOT) * (PLATE_Z[1] - PLATE_Z[0]), 3), section_modulus_mm3=round((HALF - b.LID_SLOT) * (PLATE_Z[1] - PLATE_Z[0]) ** 2 / 6, 4))),
        click=click, slide_error=slide_error(dict(r82=old, r85=new), paddle, bar, fit, hw, floats), fit=seated(new, old, carrier_, paddle, bar, hw, floats, click),
        printed=printed(new), box_mm=box(new), r82_box_mm=box(old), volume_mm3=dict(r82=round(float(old.volume()), 1), r85=round(float(new.volume()), 1)), solids=len(new.decompose()), pad=PAD_OPTIONS,
        limits=['each arm is still 1.2 mm thick under its rail and must pass under the paddle\'s feet on the way in, so behind the overlap it is the plain R53 arm',
                'the holder changes with the retainer: an R85 retainer does not go into an R79 holder (its overlap meets the old rail noses), and an R82 retainer in an R85 holder is held by %.2f mm less rail' % (NOSE - RAIL_START),
                'the rigid edge beside the latch slit is still 2.05 x 1.2 mm, now the thinnest rigid section on the part; the slit\'s width is the latch\'s travel',
                'pushed home, the retainer now stops on the arm tips\' end stops (0.12 mm), not on the hoods against the rail noses',
                'the 1.6 mm the model shows between the board\'s right edge and the holder is not used: the board\'s width is a photo estimate'],
        not_known=['which point Ethan found weak', 'the force to break any section, in the hand or printed', 'the real side float and slide position of the printed retainer',
                   'how the lips share a real lift between the two feet'])
    (OUT / 'retainer85.json').write_text(json.dumps(report, indent=2) + '\n')          # written before the asserts, not yet marked as passing, so a failed run can be read
    c, lp, f = report['click'], report['load_path'], report['fit']
    summary = dict(sha256=report['written'], holder=holder, load_path={k_: lp[k_] for k_ in ('r82', 'r85', 'plain_arm')}, floats=floats,
                   click={n: {k_: c[n][k_] for k_ in ('least_gap_through_the_press_mm', 'least_gap_at_rest_and_plain_click_mm', 'most_overlap_mm3', 'lift_stop_range_deg')} for n in ('r82', 'r85')},
                   slide_error=report['slide_error'], fit=f, printed=report['printed'], box_mm=report['box_mm'], volume_mm3=report['volume_mm3'], solids=report['solids'])
    print(json.dumps(summary, indent=1), flush=True)
    p = report['printed']
    assert report['solids'] == 1 and not p['islands_starting_on_nothing'] and p['widest_step_over_the_layer_below_mm'] <= .25
    # Free click: nothing nearer the paddle than R82 through any press, centred or hard to a side, home or short of home.
    assert c['r85']['most_overlap_mm3'] == 0 and c['r85']['least_gap_through_the_press_mm'] >= c['r82']['least_gap_through_the_press_mm'] - .005, 'the press came nearer'
    assert c['r85']['least_gap_at_rest_and_plain_click_mm'] >= c['r82']['least_gap_at_rest_and_plain_click_mm'] - .005
    for short, row in report['slide_error']['r85'].items():
        assert row['most_overlap_mm3'] == 0 and row['least_gap_mm'] >= report['slide_error']['r82'][short]['least_gap_mm'] - .005, (short, row)
    # The lips still stop the lift, a little later than R82 because they meet the foot nearer the hinge.
    for now, was in zip(c['r85']['lift_stop_range_deg'], c['r82']['lift_stop_range_deg']):
        assert was - .03 < now < was + .12, 'the upper catch moved more than the shorter lip explains'
    # Nothing new touches the holder, the paddle at rest or the OP1 parts, seated or sliding; the board is held as before.
    assert max(row['new_material_into_mm3'] for row in f['where_it_sits'].values()) < .001 and min(f['on_its_way_in_and_out']['new_material_nearest_mm'].values()) > .10, f
    # The holder: only the two rail noses are gone, nothing is added, and the rails still catch a lifted retainer at every side offset.
    assert len(holder['pieces_taken']) == 2 and holder['solids'] == 1 and abs(holder['volume_mm3']['r79'] - holder['volume_mm3']['r85'] - sum(p['mm3'] for p in holder['pieces_taken'])) < .2, holder
    assert all(p['box_mm'][1] >= RAIL_START - .11 and p['box_mm'][4] <= NOSE + NOSE_LEAD + .02 and 5.5 < min(abs(p['box_mm'][0]), abs(p['box_mm'][3])) and max(abs(p['box_mm'][0]), abs(p['box_mm'][3])) < 8.6
               for p in holder['pieces_taken']), holder['pieces_taken']
    seat = holder['seated_retainer_into_the_holder_mm3']
    assert min(holder['retainer_lifted_0_30_mm_is_caught_by_the_rails_mm3']['r85_in_the_r85_holder']) > 1., holder
    assert all(now <= was + .002 for now, was in zip(seat['r85_in_the_r85_holder'], seat['r82_in_the_r79_holder'])) and seat['r85_in_the_r85_holder'][1] < .001, seat
    assert f['board_lifted_0_35_mm_is_caught_mm3']['r85'] >= f['board_lifted_0_35_mm_is_caught_mm3']['r82'] - .01 and f['board_seated_into_the_retainer_mm3'] == 0
    assert f['latch_fillets']['into_the_holder_mm3'] < .001 and f['latch_fillets']['into_the_board_mm3'] == 0
    assert all(row['foot_to_lip_mm'] < .03 and row['foot_to_roof_mm'] >= .15 for row in f['at_the_top_of_the_lift']), f['at_the_top_of_the_lift']
    # The load path: every straight-through figure at least R82's, and the arm roots well over it.
    for side in ('left', 'right'):
        was, now = lp['r82'][side], lp['r85'][side]
        # From the foot to the rail nose nothing may be thinner than the rigid edge beside the latch slit (2.46 mm2, 0.49 mm3), which Astra set as the measure.
        spine = (SLIT['u'][1] + b.LID_SLOT) * (PLATE_Z[1] - PLATE_Z[0])
        assert now['arm_root']['straight_through_mm2'] >= spine and now['arm_root']['section_modulus_mm3'] >= spine * (PLATE_Z[1] - PLATE_Z[0]) / 6, (side, was['arm_root'], now['arm_root'])
        assert now['arm_root']['sideways_section_modulus_mm3'] >= 5 * was['arm_root']['sideways_section_modulus_mm3'], (side, was['arm_root'], now['arm_root'])
        assert now['beside_the_foot']['mm2'] >= 1.4 * was['beside_the_foot']['mm2'] and now['bridge']['mm2'] >= was['bridge']['mm2'] and now['arm']['mm2'] >= was['arm']['mm2'] - .005
    report['passes'] = True
    (OUT / 'retainer85.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


if __name__ == '__main__':
    build()
