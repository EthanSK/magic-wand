"""R111 Sense keeper lock: two pegs that drop in behind the wire clip, and the holder that carries them.

Plugging the USB cable in pushes the sliding wire clip (the keeper) back out of
the XIAO holder, the way it went in.  Only friction held it.  The wish is for
something slotted in across its way out, like the clips that hold the touch
board on: a separate piece that can be taken out again.

What the fitted parts allow.  A stop has to bear on a face of the holder that
looks toward the USB end.  At its rear the R102 holder has none within reach:
every face there looks backward or is a 45 degree chamfer, and a stop on a
chamfer is pushed off it by the very load it is there to take.  So the holder
gets material added, and nothing taken away:

1. A visor behind each groove roof, carried back 6.75 mm over the keeper's
   side tab, with a small triangular web down to the outer wall at its root.
   The keeper slides under the visors exactly as it slides into the grooves.
2. A slot down through each visor, just behind where the tab's rear face
   stops when the keeper is home.
3. A flat tapered peg for each slot.  Pushed down, it wedges in the visor (not
   against the keeper) and hangs behind the tab.  The keeper can then come
   back 0.15 mm and no further; the load goes through the peg into the visor
   and from there into the groove roof and outer wall.

The pegs are outside the wires: both are further out than the keeper's own
paws, above the battery pair and beside the nine top leads.  The keeper is
the R107 one, unchanged.  The board seat, grooves, rod rings and USB end of
the holder are the R102 ones, unchanged.

Coordinates are the fitted holder's: X across the board, +Y toward USB, +Z
above the rod, rod through X = Z = 0.

Not sliced, printed or fitted.  Sizes below are drawn sizes.

— Claude Fable 5.2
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
box, gap, along_x = r110.box, r110.gap, r110.along_x
GUIDE = HARDWARE / 'carbon-rod-holders-r110-level-keys' / 'exports' / 'assembly-guide.json'
r110.GUIDE = GUIDE
R102 = HARDWARE / 'carbon-rod-holders-r102-rod-grip' / 'exports'
R107 = HARDWARE / 'carbon-rod-holders-r107-wire-keeper' / 'exports'
EXPORTS = HERE / 'exports'
HOLDER, KEEPER, PEG = 'XIAO_Rod_Holder', 'XIAO_Near_Keeper', 'XIAO_Keeper_Lock_Peg'
ROUND = mf.JoinType.Round
LAYER, PETG = 0.20, 1.27e-3

# ---------------------------------------------------------------- the fitted parts, as measured on their meshes
LIFT = 3.30                             # the keeper's file is this much lower than the keeper is fitted
NEAR = -5.00                            # the holder's near face: the grooves start here and the keeper comes in from behind it
ROOF = (10.90, 14.60, 15.45, 16.45)     # a groove's roof at that face: X from, X to, underside, top
WALL_FROM = 13.00                       # the outer wall under it is full width from this height up
TAB = (10.20, 13.00, 12.65, 15.25)      # the keeper's side tab behind the holder: X from, X to, bottom, top
LIP = -8.00                             # the tab's rear face with the keeper home; its own stop lets it go 0.05 further in
CROWN = 13.30                           # the widest part of the keeper, which passes through here on the way in
SLIDE_FROM = -12.0                      # where the keeper is set down before it is slid in, as R107

# ---------------------------------------------------------------- 1. the visor and its web
UNDER = 15.55                           # visor underside: 0.10 above the groove roof, so the keeper never rubs on it
TOP = 17.35                             # visor top: 1.8 mm for the peg to sit in
INNER = 9.90                            # its inner edge: still 0.5 mm outside the keeper's paws, 4 mm outside the wires
RAMP = 1.00                             # it grows to full size over this length, at 45 degrees, so it prints without support
END = -11.75                            # its rear end.  The keeper's ears are behind this when it is set down
WEB_X = (13.65, 14.60)                  # the triangular web under the visor's outer edge, on top of the outer wall; clear of the keeper at its loosest
WEB_END = -8.40                         # it runs out here, so the rear lower corner of the tab can still be reached

# ---------------------------------------------------------------- 2 and 3. the slot and the peg
SLOT_X = (10.95, 13.55)                 # leaves a 1.05 mm strip of visor each side of the slot
MIDDLE = -9.14                          # middle plane of slot and peg along the rod
HALF = 1.02                             # half the slot's length at the visor's underside
TAPER = float(np.tan(np.radians(5.)))   # each face leans 5 degrees: the peg wedges in the slot and stays put
PEG_X = (11.05, 13.45)                  # 0.10 mm clear of the slot each side
TIP = 12.85                             # the peg's tip at the drawn seat, 0.2 above the tab's lower edge
STAND = 0.80                            # its head stands this far above the visor at the drawn seat: room to seat lower in a slot that prints large
HEAD = (0.90, 0.70)                     # head thickness, and how far it overhangs front and back for a fingernail
NOSE = 0.35                             # 45 degree lead on the tip
BEVEL = 0.15                            # every edge of the two flat faces is cut back, so a squashed first layer cannot bind in the slot


def exact(points):
    """A convex solid with its corners on the STL's number grid."""
    return mf.Manifold.hull_points(np.float32(points).astype(float))


def both(shape):
    return shape + shape.mirror((1, 0, 0))


def half(z):
    """Half the slot's length along the rod at height z; the seated peg is the same size."""
    return HALF + TAPER * (z - UNDER)


def visor():
    # Starts as the groove roof's own outline on the near face and grows
    # inward and upward at 45 degrees: the holder prints USB end down, so
    # this is the top of the print and every layer stands on the one before.
    x0, x1, _, z1 = ROOF
    root = [(x, NEAR, z) for x in (x0, x1) for z in (UNDER, z1)]
    body = [(x, y, z) for x in (INNER, x1) for y in (NEAR - RAMP, END) for z in (UNDER, TOP)]
    return exact(root + body)


def web():
    # The keeper pushes on the peg below the visor, which tries to fold the
    # visor down about its root.  The web gives the root depth.  It tapers
    # away toward the back so the tab's rear corner is not walled in.
    return exact([(x, y, z) for x in WEB_X for y, z in ((NEAR, WALL_FROM), (NEAR, UNDER + .05), (WEB_END, UNDER + .05), (WEB_END, UNDER))])


def slot():
    points = []
    for z in (UNDER - .25, TOP + .25):
        points += [(x, MIDDLE + s * half(z), z) for x in SLOT_X for s in (-1., 1.)]
    return exact(points)


def horn():
    return visor() + web() - slot()


def bevelled(outline):
    """A flat piece with this (Y, Z) outline between the peg's two faces, its face edges cut back."""
    inner = mf.CrossSection([outline]).offset(-BEVEL, mf.JoinType.Miter, 4.).to_polygons()[0]
    x0, x1 = PEG_X
    return exact([(x, y, z) for x in (x0, x1) for y, z in inner] + [(x, y, z) for x in (x0 + BEVEL, x1 - BEVEL) for y, z in outline])


def peg(face_allowance=0.):
    # One flat wedge, the same front to back and left to right, so it cannot
    # be put in the wrong way round and one print fits both sides.  It is
    # drawn to print lying on a flat face: the lines then run round its
    # outline and it is strongest the way the keeper pushes it.
    head = TOP + STAND
    def stem(z):
        return half(z)-face_allowance
    shank = [(MIDDLE - stem(TIP) + NOSE, TIP), (MIDDLE + stem(TIP) - NOSE, TIP), (MIDDLE + stem(TIP + NOSE), TIP + NOSE),
             (MIDDLE + stem(head), head + .05), (MIDDLE - stem(head), head + .05), (MIDDLE - stem(TIP + NOSE), TIP + NOSE)]
    reach = half(head) + HEAD[1]
    cap = [(MIDDLE - reach, head), (MIDDLE + reach, head), (MIDDLE + reach, head + HEAD[0]), (MIDDLE - reach, head + HEAD[0])]
    return bevelled(shank) + bevelled(cap)


def overhangs(shape, start):
    """Layers above `start` (print height) with area that has nothing within 45 degrees below it."""
    rows, below = [], shape.slice(start - LAYER / 2)
    for z in np.arange(start + LAYER / 2, float(shape.bounding_box()[5]), LAYER):
        here = shape.slice(float(z))
        bare = here - below.offset(LAYER + .02, ROUND, 2., 16)
        if bare.area() > .02:
            rows.append((round(float(z), 2), round(float(bare.area()), 3), [np.round(p.bounds(), 2).tolist() for p in bare.decompose() if p.area() > .01]))
        below = here
    return rows


def first(test, lo, hi, steps=22):
    """Least value between lo (clear) and hi (touching) at which test reports contact."""
    assert not test(lo) and test(hi), 'the search does not bracket a contact'
    for _ in range(steps):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if test(mid) else (mid, hi)
    return round(hi, 3)


def build():
    doc = json.loads(GUIDE.read_text())
    module = doc['modules']['xiao']
    home = next(i for i, s in enumerate(module['steps']) if s['title'] == 'Check the grip')
    actors = module['actors']
    assert actors['holder']['file'].endswith('r102-rod-grip/exports/%s-assembly.stl' % HOLDER) and actors['keeper']['file'].endswith('r107-wire-keeper/exports/%s-assembly.stl' % KEEPER)
    grip = json.loads((R102 / 'grip102.json').read_text())
    old_file, keeper_file = R102 / ('%s-assembly.stl' % HOLDER), R107 / ('%s-assembly.stl' % KEEPER)
    assert r110.digest(old_file) == grip['written']['%s-assembly.stl' % HOLDER]['sha256'], 'the holder is not the R102 one'
    old, keeper = r108.load(old_file), r108.load(keeper_file).translate((0, 0, LIFT))
    around = {n: r110.actor(doc, n, 'xiao', home) for n, a in actors.items() if 'file' in a and n not in ('holder', 'keeper', 'rod')}

    # What the drawing relies on, read back from the two meshes.
    section = old.transform([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0]]).slice(-NEAR - .05)
    roof = (section ^ mf.CrossSection.square((6., 1.)).translate((9.5, ROOF[2] + .02))).bounds()
    tab = (keeper ^ box((TAB[0] + .4, -9., 12.), (14., NEAR - .02, 16.))).bounding_box()
    assert abs(float(old.bounding_box()[1]) - NEAR) < 1e-4 and np.allclose(roof, [ROOF[0], ROOF[2] + .02, ROOF[1], ROOF[3]], atol=.01), roof
    assert np.allclose([tab[1], tab[2], tab[3], tab[5]], [LIP, TAB[2], TAB[1], TAB[3]], atol=.01), tab
    wing = lambda s: old ^ box((min(s * 9.5, s * 14.7), NEAR, 10.), (max(s * 9.5, s * 14.7), -2., 17.))
    lopsided = float((wing(1.) - wing(-1.).mirror((1, 0, 0))).volume() + (wing(-1.).mirror((1, 0, 0)) - wing(1.)).volume())
    assert lopsided < 1e-3, lopsided

    horns = both(horn())
    new = old + horns
    right = peg()
    pegs = right + right.translate((-(PEG_X[0] + PEG_X[1]), 0, 0))
    assert abs(float((pegs - both(right)).volume())) < 1e-6, 'the peg is not the same left and right'
    added, lost = new - old, old - new
    axes, shift = np.asarray(grip['xiao_holder']['print_pose']['axes'], float), np.asarray(grip['xiao_holder']['print_pose']['shift_mm'], float)
    bed = lambda s: s.transform(np.column_stack([axes, shift]))
    flat = [[0, 1, 0, -MIDDLE], [0, 0, 1, -TIP], [1, 0, 0, -PEG_X[0]]]
    (EXPORTS / 'models').mkdir(parents=True, exist_ok=True)
    # The holder is written in its fitted pose only.  Turned onto the bed its
    # corners land between the STL's numbers and the old mesh's slivers do not
    # survive the rounding; R102 turned it corner by corner for that reason.
    files = {'exports/models/%s-assembly.stl' % HOLDER: new, 'exports/models/%s-assembly.stl' % PEG: right, 'exports/models/%s-SOURCE-REQUIRES-PREPARATION.stl' % PEG: right.transform(flat)}
    for name, shape in files.items():
        r108.save(HERE / name, shape)

    # The keeper's whole way in and out, as loose in its grooves as it can be.
    floats = [(dx, dz) for dx in (-.30, 0., .30) for dz in (-.10, 0., .20)]
    slide = [keeper.translate((dx, float(dy), dz)) for dy in np.linspace(SLIDE_FROM - 2., .05, 58) for dx, dz in floats]
    down = [keeper.translate((0, SLIDE_FROM, float(dz))) for dz in np.linspace(0., 18., 19)]
    # The peg from 9 mm up to its seat, and beyond it to where its head lands.
    drop = [right.translate((0, 0, float(t))) for t in np.linspace(9., .02, 91)]
    back = first(lambda d: (keeper.translate((0, -d, 0)) ^ pegs).volume() > 1e-6, 0., 1.)
    held = keeper.translate((0, -back, 0))
    nose = float((keeper ^ box((10.3, -1.6, 13.), (11.7, 0., 16.))).bounding_box()[4])
    enters = first(lambda d: (keeper.translate((0, -d, 0)) ^ right.translate((0, 0, TAB[3] - TIP - NOSE))).volume() > 1e-6, 0., 2.)
    stiff = lambda b, t: round(b * t * t / 6, 2)
    y_under = (MIDDLE + half(UNDER), MIDDLE - half(UNDER))
    printed = overhangs(bed(new), float(bed(old).bounding_box()[5]))
    report = {
        'revision': 'R111', 'physical_fit_verified': False, 'sliced': False,
        'asked': 'a positive removable stop across the keeper\'s way out, carrying the USB plug\'s push into the holder, clear of the wires',
        'why_the_holder_changes': 'behind its near face the R102 holder has only backward-looking faces and 45 degree chamfers; a stop needs a face that looks toward the USB end, so one is added behind each groove roof',
        'frame': 'the fitted holder\'s: X across the board, +Y toward USB, +Z above the rod, rod through X = Z = 0',
        'parts': {
            'holder': {'file': 'exports/models/%s-assembly.stl' % HOLDER, 'pose': 'identity (the R102 holder\'s own pose)', 'replaces': 'R102 %s-assembly.stl' % HOLDER, 'r102_sha256': r110.digest(old_file),
                       'print_file': 'not written here: turn the assembly file as below', 'print_pose': {'axes': axes.tolist(), 'shift_mm': shift.tolist(), 'reading': 'print = axes @ assembly + shift, exactly as R102: USB end on the bed',
                                                                                                                'height_mm': round(float(bed(new).bounding_box()[5]), 3), 'r102_height_mm': round(float(bed(old).bounding_box()[5]), 3)}},
            'keeper': {'file': 'R107 %s-assembly.stl, unchanged' % KEEPER, 'pose': 'translate 0 0 %.2f, as in the R110 guide' % LIFT, 'sha256': r110.digest(keeper_file)},
            'peg': {'file': 'exports/models/%s-assembly.stl' % PEG, 'count': 2, 'pose_right': 'identity: exported seated behind the +X tab', 'pose_left': 'translate %.2f 0 0 (the same part; it is symmetric)' % -(PEG_X[0] + PEG_X[1]),
                    'approach': 'straight down: translate 0 0 +9 to 0', 'print_file': 'exports/models/%s-SOURCE-REQUIRES-PREPARATION.stl' % PEG, 'print_to_assembly_is_the_inverse_of': flat,
                    'print_pose': 'lying on one flat face, 2.4 mm tall, so the printed lines run round the wedge outline'}},
        'holder': {'added_mm3': round(float(added.volume()), 2), 'added_grams_at_1p27': round(float(added.volume()) * PETG, 3), 'removed_mm3': round(float(lost.volume()), 6),
                   'changed_in_front_of_the_near_face_mm3': round(float((added ^ box((-20., NEAR + .001, -10.), (20., 30., 25.))).volume()), 6), 'pieces': len(new.decompose()),
                   'box': np.round(new.bounding_box(), 3).tolist(), 'r102_box': np.round(old.bounding_box(), 3).tolist(), 'wings_mirror_each_other_within_mm3': round(lopsided, 6),
                   'not_touched': ['both rod rings and their lead-ins', 'the board seat and its side rails', 'both grooves, their roofs, floors and closed ends', 'the USB end', 'the centre ramp under the wires'],
                   'visor': {'x': [INNER, ROOF[1]], 'y': [END, NEAR], 'z': [UNDER, TOP], 'underside_above_groove_roof': round(UNDER - ROOF[2], 2), 'grows_at_45_degrees_over_mm': RAMP,
                             'web': {'x': list(WEB_X), 'from_z': WALL_FROM, 'runs_out_at_y': WEB_END}, 'mirrored': 'the same at -X'},
                   'slot': {'x': list(SLOT_X), 'y_at_underside': [round(v, 3) for v in y_under[::-1]], 'y_at_top': [round(MIDDLE - half(TOP), 3), round(MIDDLE + half(TOP), 3)], 'each_face_leans_degrees': 5.0,
                            'strip_each_side_mm': [round(SLOT_X[0] - INNER, 2), round(ROOF[1] - SLOT_X[1], 2)], 'visor_behind_it_mm': [round(MIDDLE - half(TOP) - END, 2), round(MIDDLE - half(UNDER) - END, 2)]}},
        'peg': {'volume_mm3': round(float(right.volume()), 2), 'grams_each_at_1p27': round(float(right.volume()) * PETG, 3), 'box_seated': np.round(right.bounding_box(), 3).tolist(), 'pieces': len(right.decompose()),
                'width_mm': round(PEG_X[1] - PEG_X[0], 2), 'thick_mm': {'tip': round(2 * half(TIP), 3), 'at_the_tab_top': round(2 * half(TAB[3]), 3), 'at_visor_underside': round(2 * half(UNDER), 3), 'at_visor_top': round(2 * half(TOP), 3)},
                'head': {'stands_above_visor_mm': STAND, 'thick_mm': HEAD[0], 'overhangs_front_and_back_mm': HEAD[1], 'top_z': round(TOP + STAND + HEAD[0], 2)},
                'room_in_slot_each_side_mm': round(PEG_X[0] - SLOT_X[0], 2), 'face_edges_cut_back_mm': BEVEL,
                'seat': 'the two leaning faces of the peg meet the two leaning faces of the slot; it does not press on the keeper',
                'a_slot_printed_0.1_mm_short_seats_it_higher_by_mm': round(.1 / (2 * TAPER), 2), 'a_slot_printed_long_lets_it_drop_until_its_head_lands_mm': STAND},
        'lock': {'keeper_comes_back_before_it_meets_the_pegs_mm': back, 'where': 'the upper rear edge of each side tab, on the peg\'s front face just under the visor',
                 'ears_still_in_their_grooves_then_mm': round(nose - back - NEAR, 2), 'keeper_must_come_back_to_leave_the_grooves_mm': round(nose - NEAR, 2),
                 'tab_width_on_each_peg_mm': round(TAB[1] - PEG_X[0], 2), 'peg_below_the_tab_top_mm': round(TAB[3] - TIP, 2),
                 'lifting': 'the ears stay under the groove roofs as long as the keeper cannot slide back, so it cannot lift clear either',
                 'held_keeper_inside_holder_mm3': round(float((held ^ new).volume()), 6), 'r107_seated_keeper_inside_r102_holder_mm3': round(float((keeper ^ old).volume()), 6),
                 'load_path': 'board and wires, keeper, tab rear edge, peg, slot rear wall, the two strips beside the slot, groove roof and web, holder'},
        'fits': {'keeper_slide': {'poses': len(slide), 'from_y': SLIDE_FROM - 2., 'floats': 'sideways 0.30 both ways, down 0.10, up 0.20', 'most_keeper_inside_the_new_material_mm3': round(max(float((k ^ added).volume()) for k in slide), 6),
                                  'least_room_to_the_new_material_mm': round(min(float(k.min_gap(added, 2.)) for k in slide), 3), 'crown_to_web_mm': round(WEB_X[0] - CROWN, 2), 'tab_top_to_visor_mm': round(UNDER - TAB[3], 2)},
                 'keeper_set_down_at_y': {'y': SLIDE_FROM, 'least_room_to_the_new_material_mm': round(min(float(k.min_gap(added, 3.)) for k in down), 3), 'ear_noses_behind_the_visor_end_by_mm': round(END - (nose + SLIDE_FROM), 2)},
                 'peg_drop': {'poses': len(drop), 'most_inside_holder_mm3': round(max(float((p ^ new).volume()) for p in drop), 6), 'most_inside_home_keeper_mm3': round(max(float((p ^ keeper).volume()) for p in drop), 6),
                              'seated_inside_holder_mm3': round(float((right ^ new).volume()), 6), 'pushed_0.3_past_its_seat_inside_holder_mm3': round(float((right.translate((0, 0, -.3)) ^ new).volume()), 4),
                              'tip_passes_the_tab_with_the_keeper_this_far_from_home_mm': enters, 'then': 'the lead on the tip and the 5 degree face bring the keeper the rest of the way home as the peg goes down'},
                 'seated_peg_to': {'keeper_home': gap(pegs, keeper), 'keeper_at_its_own_stop': gap(pegs, keeper.translate((0, .05, 0))), **{n: gap(pegs, s) for n, s in around.items()}},
                 'new_holder_material_to': {n: gap(added, s) for n, s in around.items()}},
        'sizes_not_strength': {'peg_at_the_visor_underside': {'section_mm': [round(PEG_X[1] - PEG_X[0], 2), round(2 * half(UNDER), 2)], 'modulus_mm3': stiff(PEG_X[1] - PEG_X[0], 2 * half(UNDER))},
                               'peg_held_over_mm': round(TOP - UNDER, 2), 'tab_edge_below_the_visor_mm': round(UNDER - TAB[3], 2),
                               'two_strips_beside_the_slot': {'section_mm': [round(SLOT_X[0] - INNER + ROOF[1] - SLOT_X[1], 2), round(TOP - UNDER, 2)], 'modulus_mm3': stiff(SLOT_X[0] - INNER + ROOF[1] - SLOT_X[1], TOP - UNDER)},
                               'visor_behind_the_slot': {'section_mm': [round(TOP - UNDER, 2), round(MIDDLE - half(TOP) - END, 2)], 'span_mm': round(SLOT_X[1] - SLOT_X[0], 2)},
                               'root_on_the_near_face': 'groove roof %.1f x %.1f with the web %.2f x %.2f under its outer edge' % (ROOF[1] - ROOF[0], ROOF[3] - UNDER, WEB_X[1] - WEB_X[0], UNDER - WALL_FROM),
                               'note': 'no force, stiffness or strength is claimed'},
        'printing': {'holder': {'pose': 'as R102, USB end on the bed; the visors are the last %.2f mm of the print' % (NEAR - END), 'layer_mm': LAYER,
                                'layers_with_area_over_nothing': [{'print_height': z, 'area_mm2': a, 'boxes_print_xy': b} for z, a, b in printed],
                                'expected': 'only the slot\'s rear wall, a %.1f mm bridge between the two strips; the visor and web grow at 45 degrees or less' % (SLOT_X[1] - SLOT_X[0])},
                     'peg': {'pose': 'flat', 'height_mm': round(PEG_X[1] - PEG_X[0], 2), 'layers': round((PEG_X[1] - PEG_X[0]) / LAYER, 1)}},
        'order': ['fit the board, wires and keeper as R107: set the keeper down at least 12 mm behind its seat and slide it home', 'push one peg down through each visor slot until it is snug; either way round',
                  'if a peg will not start, the keeper is not home: push the keeper in and try again'],
        'release': ['pull both pegs up by their heads, or push their tips up from underneath', 'slide the keeper back as before; its side tabs come out from under the visors after 3.75 mm and can be pinched from there'],
        'limits': ['the holder is a new print and the board has to be moved into it; the fitted holder cannot take the pegs', 'the pegs are held by their taper only: nothing snaps',
                   'the keeper\'s side tabs are under the visors when it is home, so its first few millimetres out are by pushing on the strap or the paws',
                   'the slot\'s rear wall prints as a short bridge and is the face that takes the load', 'the push of a USB plug was not measured'],
        'pieces': {n: len(s.decompose()) for n, s in files.items()}, 'box': {n: np.round(s.bounding_box(), 3).tolist() for n, s in files.items()},
        'volume': {n: round(float(s.volume()), 2) for n, s in files.items()} | {'r102 holder': round(float(old.volume()), 2), 'r107 keeper': round(float(keeper.volume()), 2)},
        'sha256': {n: r110.digest(HERE / n) for n in files},
    }
    (EXPORTS / 'sense111.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


if __name__ == '__main__':
    for key, value in build().items():
        print(key, json.dumps(value))
