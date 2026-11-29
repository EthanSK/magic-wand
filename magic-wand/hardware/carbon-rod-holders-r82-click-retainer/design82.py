"""R82: increase clearance around the paddle feet, reinforce the sliding OP1 retainer and
move its disposable pad connection. Narrow the hinge-pin clip mouth slightly. Run this file to export both
and write retainer82.json. Nothing else changes: the R77 paddle, R79 holder, R80 post bar,
R59 board clips and the hinge pin are used as printed.

What the retainer is for. It is the flat U that slides under the paddle, round the OP1
click switch, and under two rails of the holder. Its plate holds the small OP1 switch
board down in its seat. Its two posts each carry a lip over one of the paddle's feet (the
flat ends of the two short legs under the paddle), so the paddle cannot be lifted off.
It does nothing for the click itself.

On the assembled R81, the R80 retainer broke during removal or handling. Insertion
felt awkward and the paddle clicked more freely with the slider removed. The fracture
origin and any rubbing surface have not been identified on the physical parts.

What the files show.
* The pad was joined to the retainer by two 3.1 mm wide ties on its two sides, at the
  middle of its length. That is where each side is weakest: the pocket for the foot cuts
  the plate through, leaving a 0.9 mm post. Pulling those ties sideways can load the posts. R69's retainer had the same ties but a floor under the foot that tied each
  side together; R80 opened that floor.
* The retainer is free to shift 0.20 to 0.34 mm sideways in the holder. Each foot's tip
  was 0.55 mm from its post and 0.70 mm from the lip's edge. With the retainer to one side
  and the paddle's own 0.16 mm of side play, a foot can rub its post during a press on the printed assembly, depending on print variation. That was never in the earlier checks, which held the retainer dead centre.
* Below a foot there is 0.92 to 0.98 mm at full click (R80's open floor). The model shows less clearance beside the feet than underneath them.

What R82 does, with the paddle untouched.
* Posts stand back. Beside each foot the post's face moves from 6.30 to 6.75 mm from the
  centre line, and the plate's edge there is cut down to a 0.3 mm ledge the foot never
  reaches. To keep its strength the post grows outward above the plate instead, to
  7.80 mm, on a 45 degree underside. Foot to post: 1.00 mm (0.55).
* Lips. Same height over the foot and same 45 degree face, so the paddle lifts exactly as
  far as before. The edge stands 0.95 mm from the leg (0.70) and covers 0.25 mm of the
  foot (0.50); with the retainer hard to one side the far lip covers 0.45 to 0.59 mm.
  With the retainer hard to either side and the paddle pressed square, on a corner or
  too far, nothing is nearer than 0.33 mm (R69 and R80: 0.07).
* Strength. Post and lip make one hood, 4.87 mm2 in section beside the foot (R69 and
  R80: 4.27 at their thinnest), and a solid pillar joins each hood to the plate in front
  of the foot.
* Sliding in. The end of each lip that meets the foot first is ramped up 0.5 mm over
  1.0 mm as well as cut back in plan.
* The pad. PAD_OPTIONS asks for one narrow tie on the front bridge, the strongest part,
  and none on the sides.

Pin clip. Ethan: it comes out a bit easily; a tiny bit tighter. The clip's two legs spring
over the pin's 1.9 mm waist through a 1.70 mm mouth, and the waist could travel 0.98 mm in
the slot before the mouth even began to hold. R82: mouth 1.60 mm, and the mouth sits
closer, 0.30 mm of free travel, which is still more than the paddle's play on the pin.
Pin, bore, groove and the clip's outside are unchanged.

About the OP1 board's holes. The model has the board's own fixings and the switch's three
socket holes; none is free and in reach of the paddle without a new part through the
board into the holder. Not adopted here; see `board_holes` in the report.

Board frame as hinge69: u across the OP1 board, v along it (the retainer slides in toward
+v), z up. Nothing here is a claim of physical fit.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r80-board-posts'))
import design80 as r80  # noqa: E402

b, m, h, h69, r61 = r80.b, r80.m, r80.h, r80.h69, r80.r61
LID, CLIP = r80.LID, 'Pin_Clip-assembly.stl'           # 'OP1_Lid_Stop-assembly.stl' and the R61 clip's file name
R80_LID, R61_CLIP = r80.OUT / LID, r61.OUT / CLIP
REUSED = dict(r80.REUSED, DFR_Post_Bar=r80.OUT / r80.POST_BAR, Hinge_Pin=r61.OUT / 'Hinge_Pin-assembly.stl')

# ------------------------------------------------------------------ retainer (board frame)
LEG_V = h69.LEG_V                                      # the paddle's legs: -3.30 to 0.90 along the board
FOOT_TIP, LEG_FACE = h69.FOOT_TIP_U, h69.LEG_U[1]      # 5.75 and 4.55: the foot's tip and the leg's outer face
PLATE_TOP, POST_TOP = b.LID_Z[1], h69.POST_TOP_Z       # 12.35 and 15.05
HALF = b.LID_HALF                                      # 7.20: the plate's edge, which the holder's seat sets
STEM_IN = 6.75                   # post face beside the foot (R69/R80: 6.30). Ethan's mushy click: the foot was 0.55 from it and the retainer floats 0.34
LEDGE_TOP = b.LID_Z[0] + 0.30    # under that face the plate's edge stays as a 0.3 mm ledge. At 0.5 a leaning over-press brought the foot's tip to 0.16 mm above it
HOOD_OUT = 7.80                  # above the plate the post grows outward to here, on a 45 degree underside, for the section it gave up inside
HOOD_EDGE = 0.40                 # chamfer on its outer top edge, under the paddle's side skirt
LIP_TIP = 5.50                   # lip edge (R69/R80: 5.25): 0.95 from the leg, 0.25 over the foot. With the retainer hard to one side the far lip covers 0.45 to 0.59
PILLAR = 0.65                    # each hood runs this far past the front of its pocket as a solid pillar on the plate
LEAD = 0.50                      # plan cut-back on the lip end that meets the foot first (as R80)
RAMP = (1.00, 0.50)              # and that end's underside rises this much over this length
TINE_MIN = r80.TINE_MIN          # 4.20 mm2: the keeper rule's figure with margin for the slice
# What to ask of the print pad. The R80 ties, 3.1 mm wide on both sides at mid length, pulled on the two posts.
PAD_OPTIONS = dict(size=[29, 39], ties=[[0, -1]], tie_width=1.6,
                   why='one narrow tie on the front bridge, the widest solid part; none on the sides, where the pockets are',
                   removal='hold the retainer by its front bridge and peel the pad away from that edge; do not pull on the two posts')
PRINT = dict(orientation='plate down, as R69 to R80', supports=False, steepest_overhang_deg=45)

# ------------------------------------------------------------------ pin clip (about the pin axis, as build57.pin_clip)
WAIST_R = m.WAIST[1]             # 0.95: the pin's waist, unchanged
SLOT = 0.975                     # half width of the clip's slot round the waist, unchanged
MOUTH = 0.80                     # half width of the mouth (R57 to R81: 0.85). Ethan asked for a tiny bit tighter: 0.15 a side to spring over, was 0.10
RAMP_TOP, LAND = -0.475, 0.55    # where the slot starts to close toward the mouth (was -1.15), and the mouth's length (unchanged)
ENTRY = (1.05, -2.66)            # the open end, unchanged; the lead-in to the mouth is longer and shallower
CLIP_T = m.CLIP_T                # 1.2


def _face(u):
    """Underside of the lip: hinge69's line, LIFT_GAP above the foot's own 45 degree face."""
    return h69.LEG_BOTTOM_Z + h69.FOOT_EDGE + (FOOT_TIP - u) + h69.LIFT_GAP


def notch():
    """R80's pocket and open floor, with the pocket's outer wall cut back above a low ledge.
    The foot's tip passed 0.55 mm from that wall near full click; the retainer's own side
    float could close most of it."""
    v0, v1 = LEG_V[0] - r80.POCKET_END[0], LEG_V[1] + r80.POCKET_END[1]
    side = b.box(h69.FOOT_TIP_U + h69.NOTCH_CLEAR - .01, STEM_IN, v0, v1, LEDGE_TOP, PLATE_TOP + 1)
    return r80.lid_notch() + h69._mirror_u(side)


def post():
    """One hood, right-hand side: post and lip as a single section over the whole pocket, a
    solid pillar in front of it, and an eased end where the foot comes in."""
    v0, v1 = LEG_V[0] - r80.POCKET_END[0], LEG_V[1] + r80.POCKET_END[1]
    out = [(HALF, PLATE_TOP - .01), (HALF, PLATE_TOP), (HOOD_OUT, PLATE_TOP + HOOD_OUT - HALF), (HOOD_OUT, POST_TOP - HOOD_EDGE), (HOOD_OUT - HOOD_EDGE, POST_TOP), (LIP_TIP, POST_TOP)]
    hood = b.prism_xz([(STEM_IN, PLATE_TOP - .01)] + out + [(LIP_TIP, _face(LIP_TIP)), (STEM_IN, _face(STEM_IN))], v0, v1 + .01)     # 0.01 onto the full plate behind, as R80's post
    hood += b.prism_xz([(LIP_TIP, PLATE_TOP - .01)] + out, v0 - PILLAR, v0 + .01)
    # Ethan found the retainer hard to slide in. The lip end that reaches the foot first is cut back in plan and lifted underneath.
    hood -= b.prism_xy([(LIP_TIP - .01, v1 - LEAD), (LIP_TIP - .01, v1 + .03), (LIP_TIP + LEAD, v1 + .03)], 0, 40)
    length, rise = RAMP
    a, c = LIP_TIP - .05, STEM_IN + .01
    wedge = [(a, v1 - length, _face(a)), (c, v1 - length, _face(c)), (a, v1 + .03, _face(a)), (c, v1 + .03, _face(c)), (a, v1 + .03, _face(a) + rise * 1.03), (c, v1 + .03, _face(c) + rise * 1.03)]
    return hood - mf.Manifold.hull_points(np.array(wedge, float))


def lid():
    plain = r61.prior.old.n.lid_plain()
    return (plain - b.to_world(notch())) + b.to_world(h69._mirror_u(post()))


def clip_cavity():
    land_top = RAMP_TOP - 2 * (SLOT - MOUTH)                                   # the same 27 degree closing face as before
    right = [(SLOT, .85), (SLOT, RAMP_TOP), (MOUTH, land_top), (MOUTH, land_top - LAND), ENTRY]
    left = [(-y, z) for y, z in right[::-1]]
    return left + [(-.3, 1.25), (-.3, 3.35), (.3, 3.35), (.3, 1.25)] + right


def pin_clip():
    """The R61 clip with its slot refilled and cut again to the tighter mouth. Outside, grip and
    slit are the old file's, so it drops into the same well and is pinched out the same way."""
    old = b.load(R61_CLIP)
    put = lambda shape: shape.translate((0, r61.AXIS, m.PIN_Z))
    fill = put(b.prism_yz([(-1.0, -2.60), (1.0, -2.60), (1.0, -.20), (-1.0, -.20)], -CLIP_T / 2, CLIP_T / 2))
    ring = clip_cavity()
    return (old + fill) - put(b.prism_yz(ring[::-1], -1, 1))


def parts():
    one = h.h70.previous.one_piece
    return {LID: one(lid(), 'R82 retainer', limit=.001), CLIP: one(pin_clip(), 'R82 pin clip', limit=.001)}


# ------------------------------------------------------------------ gauges
def _hardware():
    import hinge_fit64 as fit
    fit.k.old.configure_new_op1()
    return fit, fit.k.q.hardware()


def float_study(lids, paddle, bar, carrier, fit, hw):
    """The paddle through lift, click and a leaning over-press, with each retainer centred and
    hard to either side of its seat. Gaps are to the retainer only. — Claude Fable 5.2"""
    k, vol = fit.k, fit.vol
    rot = h.rotate
    M = np.asarray(b.board_matrix())
    U = M[:, 0]
    stop = k.onset(lambda a: vol(rot(paddle, a), hw['switch']) > .001, 0, 4, 24)
    front = (paddle ^ b.box(-40, 40, -40, 26., -20, 40)) + bar
    station = np.array([0., b.STATION[1], b.FREE_TOP - .8])

    def lean(shape, roll, shift, heel):
        tilt = np.degrees(heel / (h.AXIS - station[1]))
        return shape.translate(-station).rotate((tilt, roll, 0)).translate(station + np.array([shift, 0, 0]))

    reference = lids['r80']
    side = lambda sign: next((round(float(t), 2) for t in np.arange(0, 1.001, .02) if vol(reference.translate(tuple(U * sign * float(t))), carrier) > .002), 1.0)
    floats = dict(toward_plus_u=side(1), toward_minus_u=side(-1))
    shifts = (-floats['toward_minus_u'], 0., floats['toward_plus_u'])
    out = dict(retainer_side_float_in_the_holder_mm=floats, full_click_deg=round(float(stop), 4), paddle_side_play_used_mm=.16)
    for name, lid_ in lids.items():
        rows = []
        for s in shifts:
            moved = lid_.translate(tuple(U * s))
            lift = k.first_true(lambda a: vol(rot(paddle, -a), moved) > .00001, list(np.linspace(0, 6, 241)))
            poses = [('rest', front), ('half click', rot(front, stop / 2)), ('full click', rot(front, stop)), ('quarter degree past', rot(front, stop + .25)),
                     ('half lift', rot(front, -lift / 2)), ('nine tenths of the lift', rot(front, -lift * .9))]
            poses += [('full click, pressed on the %s corner' % label, lean(rot(front, stop), roll, shift, 0.)) for label, roll, shift in (('right', .45, .16), ('left', -.45, -.16))]
            poses += [('past full click, leaning %s, hinge end lifted' % label, lean(rot(front, stop + .25), roll, shift, .35)) for label, roll, shift in (('right', .8, .2), ('left', -.8, -.2))]
            gaps = {label: round(float(q.min_gap(moved, 3.)), 3) for label, q in poses}
            # The lips are meant to meet the feet at the top of the lift; the press is where nothing should be near.
            press = min(value for label, value in gaps.items() if 'lift' not in label or 'hinge end' in label)
            rows.append(dict(retainer_shifted_mm=round(float(s), 2), lips_stop_the_lift_at_deg=round(float(lift), 3), gap_mm=gaps, least_gap_through_the_press_mm=press,
                             into_the_retainer_mm3=max(round(vol(q, moved), 5) for _, q in poses)))
        out[name] = dict(cases=rows, least_gap_through_the_press_mm=min(r['least_gap_through_the_press_mm'] for r in rows),
                         least_gap_at_rest_and_plain_click_mm=min(min(r['gap_mm'][label] for label in ('rest', 'half click', 'full click')) for r in rows),
                         most_overlap_mm3=max(r['into_the_retainer_mm3'] for r in rows),
                         lift_stop_range_deg=[min(r['lips_stop_the_lift_at_deg'] for r in rows), max(r['lips_stop_the_lift_at_deg'] for r in rows)])
    return out


def slide_check(new, old, carrier, paddle, hw):
    """The retainer's own path from the R80 guide (25 poses in, 25 out): what R82 adds to the
    part against the holder, the OP1 parts and the paddle at rest, centred and to each side."""
    guide = json.loads((r80.OUT / 'assembly-guide.json').read_text())['modules']['pin_hinge']
    samples = [s for step in guide['steps'] if step['title'] in ('Fit the OP1 retainer', 'Remove the OP1 retainer') for s in step['samples']]
    added = new - old
    U = np.asarray(b.board_matrix())[:, 0]
    fixed = dict(holder=carrier, paddle_at_rest=paddle, op1_board=hw['board'], switch=hw['switch'], other_op1_parts=b.union(hw[n] for n in ('sockets', 'housing', 'plug', 'terminals')))
    worst = {name: 0. for name in fixed}
    for sample in samples:
        pose = np.array(sample['lid'], float).reshape(3, 4)
        for s in (-.3, 0., .3):
            moved = added.transform(pose.tolist()).translate(tuple(U * s))
            for name, shape in fixed.items():
                worst[name] = max(worst[name], float((moved ^ shape).volume()))
    return dict(poses=len(samples), side_offsets_mm=[-.3, 0., .3], added_mm3=round(float(added.volume()), 3), removed_mm3=round(float((old - new).volume()), 3),
                new_material_into_mm3={name: round(value, 5) for name, value in worst.items()})


def retainer_numbers(new, old, r69):
    frame = lambda s: s.transform(np.linalg.inv(np.vstack([np.asarray(b.board_matrix()), [0, 0, 0, 1]]))[:3].tolist())

    def tine(shape):
        body = frame(shape).rotate((90, 0, 0))
        out = {}
        for side, u0 in (('left', -HOOD_OUT - .05), ('right', 3.59)):
            rows = [(float((body.slice(float(v)) ^ r80._rect(u0, u0 + HOOD_OUT - 3.54, -17., -10.8)).area()), round(float(v), 2)) for v in np.arange(-4.5, 2.001, .05)]
            out[side] = dict(least_mm2=round(min(rows)[0], 3), at_station_mm=min(rows)[1], beside_the_foot_mm2=round(min(a for a, v in rows if -3.3 <= v <= .9), 3))
        return out

    def layers(shape):
        """Plate down on the bed: any island that starts on nothing, and the widest step out over the layer below."""
        local = frame(shape).translate((0, 0, -b.LID_Z[0]))
        below, loose, step = None, [], 0.
        for i in range(int(round(float(local.bounding_box()[5]) / .2))):
            section = local.slice(.2 * (i + .5))
            if below is not None:
                loose += [round(.2 * i, 1) for piece in section.decompose() if piece.area() > .02 and (piece ^ below.offset(.21, mf.JoinType.Round)).area() < 1e-4]
                for d in np.arange(.05, .61, .05):
                    if (section - below.offset(float(d), mf.JoinType.Round)).area() < .01:
                        step = max(step, round(float(d), 2))
                        break
            below = section
        return dict(layers=int(round(float(local.bounding_box()[5]) / .2)), islands_starting_on_nothing=loose, widest_step_over_the_layer_below_mm=step)

    return dict(tine_section=dict(r69=tine(r69), r80=tine(old), r82=tine(new), keeper_rule_mm2=round(.95 * r80.TINE_R59, 3)),
                beside_each_foot_mm=dict(post_face=dict(r80=round(h69.POST_U[0] - FOOT_TIP, 2), r82=round(STEM_IN - FOOT_TIP, 2)), lip_edge_to_leg=dict(r80=round(h69.LIP_TIP_U - LEG_FACE, 2), r82=round(LIP_TIP - LEG_FACE, 2)),
                                         lip_over_foot=dict(r80=round(FOOT_TIP - h69.LIP_TIP_U, 2), r82=round(FOOT_TIP - LIP_TIP, 2)), lip_above_foot=dict(r80=h69.LIFT_GAP, r82=h69.LIFT_GAP)),
                hood=dict(post_face_u_mm=STEM_IN, outer_u_mm=HOOD_OUT, plate_edge_u_mm=HALF, top_z_mm=POST_TOP, lip_edge_u_mm=LIP_TIP, ledge_top_z_mm=LEDGE_TOP, front_pillar_mm=PILLAR,
                          lip_entry=dict(plan_cut_back_mm=LEAD, underside_rises_mm=RAMP[1], over_mm=RAMP[0])),
                printed=dict(PRINT, **layers(new)), box_mm=[round(float(v), 2) for v in frame(new).bounding_box()], r80_box_mm=[round(float(v), 2) for v in frame(old).bounding_box()],
                solids=len(new.decompose()))


def clip_numbers(new, old, paddle):
    def travel(ring):
        """How far the waist moves toward the mouth before the slot's closing face touches it."""
        cavity = mf.CrossSection([np.array(ring)])
        cavity = cavity if cavity.area() > 0 else mf.CrossSection([np.array(ring[::-1])])
        waist = mf.CrossSection.circle(WAIST_R, 180)
        return next((round(float(t), 3) for t in np.arange(0, 1.5, .005) if (waist.translate((0., -float(t))) - cavity).area() > 1e-4), None)

    old_ring = [(-1.05, -2.66), (-.85, -1.95), (-.85, -1.40), (-SLOT, -1.15), (-SLOT, .85), (-.3, 1.25), (-.3, 3.35), (.3, 3.35), (.3, 1.25), (SLOT, .85), (SLOT, -1.15), (.85, -1.40), (.85, -1.95), (1.05, -2.66)]
    seat = lambda shape: h.rotate(shape.translate((0, h.AXIS - r61.AXIS, h.KEEPER_Z - m.PIN_Z)), h.h70.h64.CLIP_ANGLE)
    lever = 3.35 + 1.1                                                            # from the slit's end to the mouth
    strain = lambda give: round(3 * (1.95 - SLOT) * give / (2 * lever ** 2), 4)
    pin = h.pin()
    return dict(waist_mm=2 * WAIST_R, slot_mm=2 * SLOT, mouth_mm=dict(r61=1.70, r82=2 * MOUTH), each_leg_springs_out_mm=dict(r61=round(WAIST_R - .85, 2), r82=round(WAIST_R - MOUTH, 2)),
                waist_travel_before_the_mouth_holds_mm=dict(r61=travel(old_ring), r82=travel(clip_cavity())), paddle_fore_aft_play_on_the_pin_mm=h.h70.RADIAL_GAP,
                leg_bending_strain_at_the_snap=dict(r61=strain(WAIST_R - .85), r82=strain(WAIST_R - MOUTH), printed='flat, legs bend in the printed plane'),
                added_mm3=round(float((new - old).volume()), 3), removed_mm3=round(float((old - new).volume()), 4),
                outside_unchanged_box_mm=dict(r61=[round(float(v), 3) for v in old.bounding_box()], r82=[round(float(v), 3) for v in new.bounding_box()]),
                seated=dict(into_the_pin_mm3=dict(r61=round(float((seat(old) ^ pin).volume()), 5), r82=round(float((seat(new) ^ pin).volume()), 5)),
                            into_the_paddle_mm3=dict(r61=round(float((seat(old) ^ paddle).volume()), 5), r82=round(float((seat(new) ^ paddle).volume()), 5)),
                            to_the_pin_mm=round(float(seat(new).min_gap(pin, 2.)), 3)),
                pull_out_estimate='the closing face keeps its 27 degree slope, so the pull to free the clip grows about as the spring-out: half as much again', measured=False)


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    made = parts()
    for name, shape in made.items():
        b.save_closed(OUT / name, shape)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    new, old, r69 = b.load(OUT / LID), b.load(R80_LID), b.load(h.OUT / h.LID)
    clip, old_clip = b.load(OUT / CLIP), b.load(R61_CLIP)
    paddle, carrier, bar = b.load(REUSED['Touch_Paddle']), b.load(REUSED['Key_Carrier']), b.load(REUSED['DFR_Post_Bar'])
    fit, hw = _hardware()
    frame = lambda s: s.transform(np.linalg.inv(np.vstack([np.asarray(b.board_matrix()), [0, 0, 0, 1]]))[:3].tolist())
    fixings = [[round(float(v), 2) for v in frame(piece).bounding_box()] for piece in hw['fasteners'].decompose() if piece.volume() > .01]
    sockets = [[round(float(v), 2) for v in frame(piece).bounding_box()] for piece in hw['terminals'].decompose() if piece.volume() > .01]
    report = dict(
        revision='R82', physical_fit_verified=False, sliced=False, written={name: digest(OUT / name) for name in made},
        replaces=dict(retainer=digest(R80_LID), pin_clip=digest(R61_CLIP)), reused={name: dict(file=str(Path(path).relative_to(HERE.parent)), sha256=digest(path)) for name, path in REUSED.items()},
        retainer=retainer_numbers(new, old, r69), click=float_study(dict(r69=r69, r80=old, r82=new), paddle, bar, carrier, fit, hw),
        slide=slide_check(new, old, carrier, paddle, hw), pad=PAD_OPTIONS, pin_clip=clip_numbers(clip, old_clip, paddle),
        board_holes=dict(modelled_board_fixings_board_frame_boxes=fixings, modelled_switch_terminals_board_frame_boxes=sockets,
                         reading='The fixings are the board\'s own; the terminals are the switch\'s electrical legs in its socket. Using either to hold the paddle would need a new part through the board into the holder.',
                         adopted=False),
        not_known=['which surface made the click mushy on the printed parts', 'where the R80 retainer broke', 'the force to free the clip', 'the real side float of the printed retainer'])
    print(json.dumps(report, indent=1), flush=True)
    r, c, p = report['retainer'], report['click'], report['pin_clip']
    assert r['solids'] == 1 and not r['printed']['islands_starting_on_nothing'] and r['printed']['widest_step_over_the_layer_below_mm'] <= .25
    assert all(side['least_mm2'] >= TINE_MIN for side in r['tine_section']['r82'].values()), r['tine_section']['r82']
    assert c['r82']['most_overlap_mm3'] == 0 and c['r82']['least_gap_through_the_press_mm'] >= c['r80']['least_gap_through_the_press_mm'] + .15
    # At rest the nearest surface is the lip over the foot, the intended lift stop; a press moves away from it.
    assert c['r82']['least_gap_at_rest_and_plain_click_mm'] >= .30 > c['r80']['least_gap_at_rest_and_plain_click_mm']
    # The lips must stop the lift where R80's did, centred and with the retainer to either side.
    assert all(abs(now - was) < .03 for now, was in zip(c['r82']['lift_stop_range_deg'], c['r80']['lift_stop_range_deg'])), 'the upper catch moved'
    assert max(report['slide']['new_material_into_mm3'].values()) < .01, report['slide']
    assert p['seated']['into_the_pin_mm3']['r82'] == 0 and p['seated']['into_the_paddle_mm3']['r82'] <= p['seated']['into_the_paddle_mm3']['r61'] + 1e-4
    # The only plastic taken from the old clip is the longer lead-in below the mouth.
    assert p['removed_mm3'] < .15 and p['outside_unchanged_box_mm']['r61'] == p['outside_unchanged_box_mm']['r82']
    assert p['paddle_fore_aft_play_on_the_pin_mm'] < p['waist_travel_before_the_mouth_holds_mm']['r82'] < p['waist_travel_before_the_mouth_holds_mm']['r61']
    assert p['leg_bending_strain_at_the_snap']['r82'] < .02
    report['passes'] = True
    (OUT / 'retainer82.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


if __name__ == '__main__':
    build()
