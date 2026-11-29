"""R83 XIAO holder and keeper for the board as Ethan actually wired it: the keeper no longer
has a bar across the wires, and the USB opening is a rounded recess sized for the seated cable plug.
Run this file to export both parts and write wired83.json.

Both parts are the fitted R25 pair (printed as the R42 XIAO job) with local edits. The rod
rings, cradle, side walls, wire routes, corner guides, grooves, the catch ridge, the keeper's
ears, corner paws, spring tongue, tooth and nail tab are R25's, untouched.

Keeper. Ethan: with all the wires attached he cannot get the clip on and over; the wires
bulge too much to bring it behind them; it needs just a little more room, a few
millimetres higher. His photo shows the leads gathered into one bundle that leaves over
the near end of the board, with loops standing above the board there. That is exactly
where the R25 keeper has its crossbar: a flat plate 26 mm wide, only 0.3 mm above the
board, that has to slide in from behind.

Why not a taller bar. The keeper prints top face down, and its spring tongue has to lie on
that face to print without support. Nothing on the keeper can therefore stand higher than
the tongue. A raised arch over the wires would need supports under the whole part; raising
the tongue with it would need the catch ridge on the holder raised too, which in the
holder's print would be a 3 mm overhang.

What R83 does instead: the middle 13 mm of the crossbar is removed, so nothing at all is
above the wires there, at any height. The two sides are joined by a strap that sits behind
the holder and one plate thickness lower, in the height band of the board itself, where no
lead leaves a pad. Top-side leads pass over it, the underside battery leads pass under it.
The corner paws still hold the board's two bare corners exactly as before, and the tongue,
tooth, tab and ears are unchanged, so it latches and releases as R25 did.

Just beyond the board's end the keeper still had a band right across. Its left part is the
spring tongue and stays. Its right part was plain plate and is removed too: between the
tongue's free end and the right paw there is now a 4.9 mm way out at any height, for
leads that return low.

Assumed, not measured: the bundle leaves between the two corner paws (13 mm wide). A lead
on the tongue's side (X -6.6 to 1.6) has to pass over it, 1.9 mm above the board for the
2 mm it is long, or under it, or go round to the open right side. A lead soldered so
that it leaves straight over a corner paw is still in the way.

USB mouth. Ethan: make the hole match the USB, slightly rounded, instead of the massive
hole. A mouth the size of the socket was drawn first and failed one check: pushing the
plug in pushes the board 0.424 mm back, and the reference cable moulding (12.6 x 6.7 mm,
not Ethan's cable, which is unmeasured) then needs to come 0.274 mm inside the holder's
front face. Only 0.33 mm lies between that and the board's furthest reach, so no printable
wall fits round the socket there. The mouth is therefore shaped to the plug: 13.6 mm wide
(the window was 15.2), lower corners R 0.7, made by a 0.6 mm frame on the front face, and
inside it the roof's front is set back 0.4 mm so the moulding goes into the face instead
of stopping on it, wherever the board sits. R25's own roof stopped the same moulding.

Coordinates as R17 to R25: X across the board, +Y toward USB, +Z above the board, mm.
Nothing here is a claim of physical fit.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r25-keeper-release'))
import catch25 as r25  # noqa: E402

h = r25.h
h17, h19, latch = h.h22.h18.h17, h.h22.h19, r25.old_latch
HOLDER, KEEPER = r25.HOLDER, r25.KEEPER
R25_SHA = dict(XIAO_Rod_Holder='24cf0b4639c0963936af27d730aed54b8829489130458068c6db7b242c1c9225', XIAO_Near_Keeper='e2011d0460def13d454df6219e4410851127471df108780e0c79bd5267e19d60')
PLATE = latch.RET['plate_z_mm']                         # 10.35 to 11.95: the keeper's plate
PAW_IN = latch.RET['finger_x_mm'][0]                    # 6.8: inner edge of each corner paw
BOARD_TOP = 10.05

# ------------------------------------------------------------------ keeper: nothing above the wires
OPEN_HALF = 6.50                 # the crossbar is removed between these: 13 mm, the whole width between the two paws less 0.3 a side
OPEN_TO_Y = -1.30                # up to here, 0.4 behind the spring tongue, which stays
STRAP_Y = (-8.00, -5.20)         # the strap that joins the two sides instead: behind the holder, whose near face is at Y -5.0
STRAP_Z = (PLATE[0] - 1.60, PLATE[0])     # 8.75 to 10.35: one plate thickness lower, in the board's own height band
STRAP_EDGE = 0.40                # chamfer on the strap's two upper edges, where the leads lie over it
SHOULDER_FRONT = -5.00           # each side's plate is carried back from here over the strap's ends, so strap and plate share a face
# The front band still crossed the whole width just beyond the board's end. Its left part is the spring tongue and has to stay.
# Its right part, from the tongue's free end to the right paw, was plain plate: it is removed, so a low return lead has a
# 4.9 mm wide way out at any height. Astra's gauge lead (1 mm, X 3.95, 1.5 mm over the board) met that plate on the way in.
BAND_OPEN_X = (1.65, 6.55)       # tongue ends at 1.60 (tab at 1.57); the right paw starts at 6.80
BAND_OPEN_Y = (-1.40, 3.20)
GAUGE_LEAD = dict(x=3.95, y=(-6.0, -3.6), z=11.55, diameter=1.0)     # the low return lead used as a go gauge for the keeper's way in
# ------------------------------------------------------------------ holder: USB mouth
RIM = dict(width=8.94, height=3.21, radius=1.25, centre_x=-.01, bottom_z=BOARD_TOP)      # the socket's outer rim, from the Seeed STEP
BEZEL = 0.60                     # thickness of the front frame: three layers on the bed
FRONT_Y = 23.40                  # the holder's front face
WINDOW = dict(half=7.35, z=(7.45, 13.75))   # the old open window, taken 0.05 into its walls so the frame is fused all round
ROOF = 13.70                     # the window's roof underside, unchanged behind the recess
FLOAT = dict(side=.31, toward_usb=.371, away=.424, lift=.30)     # how far the board can sit from nominal
PLUG = dict(x=6.30, z=(8.10, 14.80), y=(23.55, 45.0))           # the reference cable moulding, 12.6 x 6.7 mm, with the board at nominal; it moves with the board
# Pushing the plug in pushes the board back to its stop, 0.424 mm, and the moulding's face comes with it: to Y 23.126, which is
# 0.274 mm inside the old front face. Between there and the board's furthest reach (22.626 plus the 0.174 mm kept) is 0.33 mm:
# no printable wall fits round the socket in that. So the mouth is shaped to the plug instead: the moulding goes into the face.
PORT_CLEAR = 0.50                # room round the reference moulding, all round: 0.19 mm is left at a side when the board sits 0.31 mm that way (0.40 left 0.02 at a corner)
PORT_CORNER = 0.70               # corner radius of the mouth's two lower corners. The reference moulding is a square-cornered box that also shifts 0.31 mm sideways; a larger radius (2.0 was tried) cuts its corner by 0.08 mm3
RECESS = 0.40                    # how far the roof's front is set back inside the mouth: two layers, 0.126 mm behind the moulding's deepest face


def _both(shape):
    return shape + shape.mirror((1, 0, 0))


def keeper(old=None):
    """R25's keeper with the middle of its crossbar taken out and a low strap behind the holder.
    Ethan needs room for the wired bundle over the near end; this leaves it open to the sky."""
    old = old or h.h22.read(r25.OUT / f'{KEEPER}-assembly.stl')
    opened = old - h.box(-OPEN_HALF, OPEN_HALF, -9., OPEN_TO_Y, 0., 30.)
    opened -= h.box(*BAND_OPEN_X, *BAND_OPEN_Y, 0., 30.)                  # the plain right half of the front band: room for low leads
    # Carry each side's plate back over the strap, so the strap is printed onto a full face, not onto the ear's tip alone.
    shoulders = _both(h.box(OPEN_HALF, 13.0, STRAP_Y[0], SHOULDER_FRONT, *PLATE))
    strap = h.box(-13.0, 13.0, *STRAP_Y, *STRAP_Z)
    prism = h.h22.h18.prism_yz
    e = STRAP_EDGE
    # Round the two edges the leads bend over; they are at the top of the strap between the two sides.
    strap -= prism([(STRAP_Y[0] - .01, STRAP_Z[1] - e), (STRAP_Y[0] - .01, STRAP_Z[1] + .01), (STRAP_Y[0] + e, STRAP_Z[1] + .01)], -OPEN_HALF, OPEN_HALF)
    strap -= prism([(STRAP_Y[1] + .01, STRAP_Z[1] - e), (STRAP_Y[1] + .01, STRAP_Z[1] + .01), (STRAP_Y[1] - e, STRAP_Z[1] + .01)], -OPEN_HALF, OPEN_HALF)
    return (opened + shoulders + strap).simplify(.0001)


def mouth_section():
    """The mouth in (X, Z): the reference cable moulding with room round it, its two lower corners
    rounded. It runs up through the roof's front, so the moulding's top has somewhere to go too."""
    half, z0 = PLUG['x'] + PORT_CLEAR, PLUG['z'][0] - PORT_CLEAR
    box = mf.CrossSection.square((2 * half, 30.)).translate((-half, z0))
    return box.offset(-PORT_CORNER, mf.JoinType.Round).offset(PORT_CORNER, mf.JoinType.Round, 2., 64)


def _along_y(section, y0, y1):
    """An (X, Z) outline carried from y0 to y1."""
    return mf.Manifold.extrude(section, y1 - y0).transform([[1, 0, 0, 0], [0, 0, -1, y1], [0, 1, 0, 0]])


def bezel():
    wall = h.box(-WINDOW['half'], WINDOW['half'], FRONT_Y - BEZEL, FRONT_Y, *WINDOW['z'])
    return wall - _along_y(mouth_section(), FRONT_Y - BEZEL - .1, FRONT_Y + .1)


def holder(old=None):
    """R25's holder with a rounded mouth the shape of the USB plug. Ethan wants the hole to match the
    USB and look finished, and the cable must still go fully home wherever the board sits. A frame
    on the front face narrows the window to the plug; inside the mouth the roof's front is set back
    two layers, so the plug's moulding enters the face instead of stopping on it."""
    old = old or h.h22.read(r25.OUT / f'{HOLDER}-assembly.stl')
    recess = _along_y(mouth_section(), FRONT_Y - RECESS, FRONT_Y + .1)
    return ((old + bezel()) - recess).simplify(.0001)


# ------------------------------------------------------------------ checks
def socket_shell():
    """The socket's metal shell as the STEP gives its rim, from 5.8 mm behind the board's end to its front."""
    r = RIM
    box = mf.CrossSection.square((r['width'], r['height'])).translate((r['centre_x'] - r['width'] / 2, r['bottom_z']))
    section = box.offset(-r['radius'], mf.JoinType.Round).offset(r['radius'], mf.JoinType.Round, 2., 64)
    usb = h17.component_box('usb_c').bounding_box()
    return _along_y(section, float(usb[1]), float(usb[4]))


def _print_islands(shape, to_print, layer=.2):
    """In the print pose: islands that start on nothing, and the longest span printed over air between two supports."""
    local = shape.transform(np.asarray(to_print)[:3, :4].tolist())
    below, loose, bridges = None, [], []
    for i in range(int(round(float(local.bounding_box()[5]) / layer))):
        section = local.slice(layer * (i + .5))
        if below is not None:
            air = section - below.offset(.25, mf.JoinType.Round)
            for piece in air.decompose():
                if piece.area() > .15:
                    x0, y0, x1, y1 = piece.bounds()
                    bridges.append(dict(print_z_mm=round(layer * i, 1), size_mm=[round(float(x1 - x0), 2), round(float(y1 - y0), 2)]))
            loose += [round(layer * i, 1) for piece in section.decompose() if piece.area() > .05 and (piece ^ below.offset(.25, mf.JoinType.Round)).area() < 1e-4]
        below = section
    return dict(layers=int(round(float(local.bounding_box()[5]) / layer)), islands_starting_on_nothing=loose, printed_over_air=bridges[:12])


def keeper_checks(body, new, old, made):
    board = h19.board_outline()
    paths = r25.motions()
    routes = r25.compare_routes(body, new, paths, r25.lift)
    was = r25.compare_routes(body, old, paths, r25.lift)
    blocked = h.vol(body ^ new.translate((0., -r25.FREE_PULL_MM - .14, 0.)))
    sky = h.box(-OPEN_HALF, OPEN_HALF, -9., OPEN_TO_Y, STRAP_Z[1] + .001, 40.)
    travel = latch.route()
    strap = new ^ h.box(-14, 14, STRAP_Y[0] - .1, STRAP_Y[1] + .05, STRAP_Z[0] - .1, STRAP_Z[1] + .001)
    slide = [float(strap.translate((0., -float(t), 0.)).min_gap(body, 3.)) for t in np.linspace(0., travel, 25)]
    tooth = h.box(*latch.TG['tooth_x_mm'], *latch.TG['tooth_y_mm'], latch.TG['tooth_bottom_z_mm'] - .1, latch.TG['thin_from_z_mm'] + .05)
    band = h.box(*BAND_OPEN_X, *BAND_OPEN_Y, 0., 30.)
    front = h.box(-14, 14, OPEN_TO_Y + .001, 10., 0., 30.) - band      # the two paws, the tongue, its tooth and tab: what must not change
    comps = {name: h17.component_box(name) for name in h17.XO['components']}
    g = GAUGE_LEAD
    lead = mf.Manifold.cylinder(g['y'][1] - g['y'][0], g['diameter'] / 2, g['diameter'] / 2, 32).rotate((-90, 0, 0)).translate((g['x'], g['y'][0], g['z']))

    def way_in(shape):
        """Most of the gauge lead the keeper passes through while it is pushed on, tongue flexing as drawn."""
        mesh = h.mesh(shape)
        return round(max(h.vol(lead ^ r25.deformed(mesh, blend, r25.lift).translate((0., y, 0.))) for y, blend in paths['insert']), 4)
    return dict(
        solids=len(new.decompose()), box_mm=[round(float(v), 2) for v in new.bounding_box()], r25_box_mm=[round(float(v), 2) for v in old.bounding_box()],
        above_the_wires=dict(open_x_mm=[-OPEN_HALF, OPEN_HALF], from_y_mm='behind the keeper', to_y_mm=OPEN_TO_Y, keeper_material_above_z_10_35_mm3=round(h.vol(new ^ sky), 6),
                             r25_material_there_mm3=round(h.vol(old ^ sky), 3), height_limit='none: nothing of the keeper or holder is above this strip'),
        strap=dict(y_mm=list(STRAP_Y), z_mm=list(STRAP_Z), span_between_the_sides_mm=2 * OPEN_HALF, to_the_holder_through_the_slide_mm=round(min(slide), 3), slide_poses=len(slide),
                   under_the_strap_free_below_z_mm=STRAP_Z[0], board_z_mm=[8.80, BOARD_TOP], shared_face_with_each_side_mm2=round((13.0 - OPEN_HALF) * (STRAP_Y[1] - STRAP_Y[0]), 2)),
        latch=dict(unchanged_in_front_of_the_cut_mm3=round(h.vol((new ^ front) - (old ^ front)) + h.vol((old ^ front) - (new ^ front)), 6), tooth_unchanged_mm3=round(h.vol(tooth ^ (new - old)) + h.vol(tooth ^ (old - new)), 6),
                   path_overlap_mm3=dict(r83=routes, r25=was), poses={name: len(p) for name, p in paths.items()}, straight_pull_is_blocked_mm3=round(blocked, 4),
                   seated_into_the_holder_mm3=round(h.vol(body ^ new), 6), seated_into_the_board_mm3=round(h.vol(board ^ new), 6),
                   into_board_components_mm3=round(max(h.vol(new ^ c) for c in comps.values()), 6)),
        front_band=dict(open_x_mm=list(BAND_OPEN_X), open_width_mm=round(BAND_OPEN_X[1] - BAND_OPEN_X[0], 2), keeper_material_there_mm3=round(h.vol(new ^ band), 6), r25_material_there_mm3=round(h.vol(old ^ band), 3),
                        still_across_x_mm=dict(left_paw_and_tongue=[-latch.RET['finger_x_mm'][1], latch.TG['x_mm'][1]], right_paw=[BAND_OPEN_X[1], latch.RET['finger_x_mm'][1]]),
                        tongue_top_above_the_board_mm=round(PLATE[1] - BOARD_TOP, 2), tongue_underside_above_the_board_mm=round(latch.TG['thin_from_z_mm'] - BOARD_TOP, 2),
                        gauge_lead=dict(GAUGE_LEAD, above_the_board_mm=round(GAUGE_LEAD['z'] - BOARD_TOP, 2), keeper_through_it_on_the_way_in_mm3=dict(r25=way_in(old), r83=way_in(new)),
                                        nearest_at_rest_mm=round(float(new.min_gap(lead, 5.)), 3))),
        corner_paws=dict(unchanged=True, underside_z_mm=PLATE[0], above_the_board_mm=round(PLATE[0] - BOARD_TOP, 2), x_mm=latch.RET['finger_x_mm'], tip_y_mm=latch.RET['finger_tip_y_mm']),
        changed_mm3=dict(removed=round(h.vol(old - new), 2), added=round(h.vol(new - old), 2)),
        printed=dict(pose='top face on the bed, as R25', **_print_islands(new, np.linalg.inv(np.asarray(made['print_to_assembly'])))))


def holder_checks(new, old, keeper_, made):
    board, shell, box = h19.board_outline(), socket_shell(), h17.component_box('usb_c')
    added = new - old
    poses = [np.asarray(p)[:3, :4] for p in h17.insertion_poses()]
    floats = [(dx, dy, dz) for dx in (-FLOAT['side'], 0., FLOAT['side']) for dy in (-FLOAT['away'], 0., FLOAT['toward_usb']) for dz in (0., FLOAT['lift'])]
    worst = dict(board=0., socket_rim=0., old_viewer_box=0.)
    gaps = []
    for pose in poses:
        for shift in floats:
            for name, solid in (('board', board), ('socket_rim', shell), ('old_viewer_box', box)):
                worst[name] = max(worst[name], h.vol(added ^ solid.transform(pose.tolist()).translate(shift)))
        gaps.append(float(shell.transform(pose.tolist()).min_gap(added, 3.)))
    seated = [float(shell.translate(shift).min_gap(added, 3.)) for shift in floats]
    plug = h.box(-PLUG['x'], PLUG['x'], *PLUG['y'], *PLUG['z'])
    mouth = mouth_section().bounds()
    # The moulding rides with the board: every side shift, every lift, and from hard back (where pushing the plug in puts it) to hard forward.
    seats = [(dx, dy, dz) for dx in (-FLOAT['side'], 0., FLOAT['side']) for dy in (-FLOAT['away'], -.30, -.15, 0., FLOAT['toward_usb']) for dz in (0., FLOAT['lift'])]
    into = lambda shape: max(h.vol(shape ^ plug.translate(shift)) for shift in seats)
    hard_back = [shift for shift in seats if shift[1] == -FLOAT['away']]
    return dict(
        solids=len(new.decompose()), added_mm3=round(h.vol(added), 3), removed_mm3=round(h.vol(old - new), 3), box_unchanged=bool(np.allclose(new.bounding_box(), old.bounding_box(), atol=.001)),
        mouth=dict(shaped_to='the reference cable moulding, 12.6 x 6.7 mm', width_mm=round(float(mouth[2] - mouth[0]), 2), bottom_z_mm=round(float(mouth[1]), 2), lower_corner_radius_mm=PORT_CORNER, room_round_the_moulding_mm=PORT_CLEAR,
                   x_mm=[round(float(mouth[0]), 2), round(float(mouth[2]), 2)], top='open through the roof front for the 0.4 mm recess; the roof continues behind it at Z 13.70', r25_window_width_mm=15.20,
                   socket_rim_mm=[RIM['width'], RIM['height']], socket_rim_to_the_mouth_sides_mm=round(float(mouth[2]) - RIM['centre_x'] - RIM['width'] / 2, 2)),
        bezel=dict(y_mm=[FRONT_Y - BEZEL, FRONT_Y], thick_mm=BEZEL, board_end_at_most_y_mm=round(22.255 + FLOAT['toward_usb'], 3), board_end_to_bezel_mm=round(FRONT_Y - BEZEL - 22.255 - FLOAT['toward_usb'], 3),
                   socket_front_y_mm=round(float(box.bounding_box()[4]), 3), socket_stands_proud_mm=round(float(box.bounding_box()[4]) - FRONT_Y, 3)),
        recess=dict(depth_mm=RECESS, face_y_mm=round(FRONT_Y - RECESS, 3), moulding_face_with_the_board_hard_back_y_mm=round(PLUG['y'][0] - FLOAT['away'], 3),
                    moulding_face_to_the_recess_mm=round(PLUG['y'][0] - FLOAT['away'] - (FRONT_Y - RECESS), 3), roof_depth_left_mm=round(FRONT_Y - RECESS - 22.0, 2), roof_depth_r25_mm=round(FRONT_Y - 22.0, 2)),
        loading=dict(poses=len(poses), board_positions=len(floats), new_wall_into_mm3={k: round(v, 6) for k, v in worst.items()}, socket_rim_to_the_new_wall_mm=dict(through_loading=round(min(gaps), 3), seated_at_every_float=round(min(seated), 3)),
                     note='the old viewer box is 0.99 mm deeper than the rim; that part is mounting behind the mouth, so its row is context only'),
        cable=dict(reference_moulding_mm=PLUG, board_positions=len(seats), moulding_into_the_holder_at_any_board_position_mm3=dict(r25=round(into(old), 4), r83=round(into(new), 6)),
                   moulding_to_the_holder_mm=dict(board_nominal=round(float(plug.min_gap(new, 3.)), 3), board_hard_back=round(min(float(plug.translate(shift).min_gap(new, 3.)) for shift in hard_back), 3)),
                   measured_cable=False),
        keeper_into_the_new_wall_mm3=round(h.vol(keeper_ ^ added), 6),
        printed=dict(pose='front face on the bed, as R25: the frame is the first three layers; the roof inside the mouth starts two layers up as a bridge between its two ends',
                     **_print_islands(new, np.linalg.inv(np.asarray(made['print_to_assembly'])))))


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    sources = {name: r25.OUT / f'{name}-assembly.stl' for name in (HOLDER, KEEPER)}
    for name, path in sources.items():
        if digest(path) != R25_SHA[name]:
            raise ValueError(f'{name} is not the fitted R25 mesh')
    old_body, old_keeper = (h.h22.read(sources[name]) for name in (HOLDER, KEEPER))
    made = {name: h.h22.export_new(name, shape, OUT) for name, shape in ((HOLDER, holder(old_body)), (KEEPER, keeper(old_keeper)))}
    body, clip = (h.h22.read(OUT / f'{name}-assembly.stl') for name in (HOLDER, KEEPER))
    report = dict(revision='R83', physical_fit_verified=False, sliced=False, parts=made, built_from=R25_SHA,
                  keeper=keeper_checks(body, clip, old_keeper, made[KEEPER]), holder=holder_checks(body, old_body, clip, made[HOLDER]),
                  assumptions=['the bundle leaves over the near end between the two corner paws', 'leads soldered to the top face rise at least 1.9 mm before they cross the spring tongue, or pass to its right',
                               'the cable moulding is no larger than the 12.6 x 6.7 mm kept clear since R17', 'board float as R20: 0.31 mm a side'],
                  not_known=['the count, thickness and lay of the fitted leads', 'where the R25 keeper actually met the wires', 'the fit of Ethan\'s cable in the new mouth', 'printed latch force'])
    print(json.dumps(report, indent=1), flush=True)
    k, f = report['keeper'], report['holder']
    assert k['solids'] == 1 and f['solids'] == 1 and f['box_unchanged']
    assert k['above_the_wires']['keeper_material_above_z_10_35_mm3'] == 0 and k['front_band']['keeper_material_there_mm3'] == 0
    assert k['front_band']['gauge_lead']['keeper_through_it_on_the_way_in_mm3']['r83'] == 0 < k['front_band']['gauge_lead']['keeper_through_it_on_the_way_in_mm3']['r25']
    assert max(k['latch']['path_overlap_mm3']['r83'].values()) < .002 and k['latch']['straight_pull_is_blocked_mm3'] > .08
    assert k['latch']['unchanged_in_front_of_the_cut_mm3'] < .001 and k['latch']['tooth_unchanged_mm3'] < .001
    assert max(k['latch'][key] for key in ('seated_into_the_holder_mm3', 'seated_into_the_board_mm3', 'into_board_components_mm3')) < .002
    assert k['strap']['to_the_holder_through_the_slide_mm'] >= .15 and not k['printed']['islands_starting_on_nothing']
    assert f['loading']['new_wall_into_mm3']['board'] == 0 and f['loading']['new_wall_into_mm3']['socket_rim'] == 0
    assert f['loading']['socket_rim_to_the_new_wall_mm']['seated_at_every_float'] >= .12 and f['bezel']['board_end_to_bezel_mm'] > .1
    # The plug must go fully home wherever the board sits, not only at nominal: the board is pushed hard back as the plug goes in.
    assert f['cable']['moulding_into_the_holder_at_any_board_position_mm3']['r83'] == 0 and f['cable']['moulding_to_the_holder_mm']['board_hard_back'] >= .10
    assert f['keeper_into_the_new_wall_mm3'] == 0 and not f['printed']['islands_starting_on_nothing']
    report['passes'] = True
    (OUT / 'wired83.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


if __name__ == '__main__':
    build()
