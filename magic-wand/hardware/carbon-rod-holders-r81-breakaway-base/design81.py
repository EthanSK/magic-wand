"""R81 throw-away base for the rear-down key holder: five separate petals, each held to the
holder by one or two small webs that snap when the petal is folded back.

Only the disposable base changes. The holder is the R79 carrier, byte for byte, in the same
pose; every other part of the plate goes through R80's builder untouched.

What happened. On the R80 full plate a large working piece of the hinge tore off while the
base was being removed. Ethan: far too strongly connected; he wants much thinner
connections and an easy release. There is no measurement of the break and no proof of
which step did it. Six fins joined the R80 holder to one stiff C-shaped sheet.
Three of the largest fins under the holder were designed 1.26 mm wide and 4.8 mm tall.
Their measured release sections are in the slice comparison. The fins spanned a 1.5 mm gap. Removing the print from the bed or
bending a wing could load the hinge. The fracture surface and force were not recorded.

What R81 does.
* Webs. At six stations (R80's, three of them moved by 0.3 mm) the only plastic that
  reaches the holder is a web 0.84 mm wide (two lines) and 1.6 mm tall under the holder,
  1.0 mm tall on the two shoulders beside the hinge. It is narrowest and lowest at the
  holder's face, the intended release point. The six designed sections total 7.1 mm2.
  The force needed to release the printed webs has not been measured.
* Shoulder tongues. The two shoulder webs start 0.4 mm above the bed, because the rim's
  rounded corner is not there lower down. Their first layer was sliced over nothing and
  its lines turned back to the pier. A tongue of the pier, two layers thick, now lies on
  the bed under each of them and stops 0.7 mm short of the release face: the web's lines
  are laid on plastic and cross 1.16 mm at most to the holder. The tongue never touches
  the holder and folds away with its petal.
* Petals. The sheet is cut into five pieces by 1.2 mm slits. Each carries one station (the
  two close stations under the right rim share one). Nothing joins the petals to each
  other, so no wing can lever on a web that is not its own. Each petal keeps a 1.2 mm
  thick foot and a rib behind its web: that is the handle. Pushing the rib's end back,
  away from the holder, folds the petal about its web to promote release. Nothing has to
  press or lever against the hinge.
* Windows. Beside every web the sheet is cut back to 4 mm from the holder for 3.8 mm each
  side, so flush cutters reach the web from the flat rear face instead, with a jaw either
  side of it. The 1.5 mm gap is kept only across the web itself, 1.7 mm wide.
* Standing up while printing. The sheet keeps 95 % of its area, now in five pieces of 230
  to 890 mm2, each stuck to the plate on its own. The webs are five to eight layers tall
  and stand between the holder and a rigid pier to resist rocking during printing. R53 lost its holder with two
  one-layer tabs, 1.2 mm2 in all. R81 has six times that section in taller webs, and a
  third of R80's. Where between those two the limit lies is not known.
* The base stays on R80's footprint. Sheet, moat and kept-clear routes are drawn by the
  same code from R80's own fins; petals, feet and ribs lie on that sheet and are no taller
  than 2.4 mm; each web stands where an R80 fin stood, within 0.15 mm at its sides.

Coordinates are the bed frame of panel54: print X = assembly X, print Y = assembly Z, bed at
Z = 0, rod axis at the origin.
 — Claude Fable 5.2"""
from pathlib import Path
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
for folder in ('carbon-rod-holders-r79-hinge-release', 'carbon-rod-holders-r55-easy-release', 'carbon-rod-holders-r54-reinforced-base'):
    if str(HERE.parent / folder) not in sys.path:
        sys.path.insert(0, str(HERE.parent / folder))
import panel54 as p54  # noqa: E402
import panel55  # noqa: E402

RELEASE = 'R81'                  # options['holder_release']: marks the panel this file builds
CARRIER_SHA256 = 'eddb105e09b4b98dcc0debe4a36cfcf9b0d2bc4ced842432bda41f55d219e3d8'      # the R79 holder, unchanged

# ------------------------------------------------------------------ webs: the only plastic that reaches the holder
WEB = 0.84                       # two 0.42 mm lines at the holder's face (R80: 1.26 under the holder, 0.84 on the shoulders)
WEB_AT_PIER = 1.26               # the web widens to three lines at its pier, so the face end is the weak end
WEB_RISE = 0.20                  # and is one layer taller there
WEB_FACE = 0.30                  # the web keeps its smallest section this far out from the face
UNDER, SHOULDER = 1.60, 1.00     # web height at the face: eight layers under the holder, five beside the hinge (R80: 4.8 and 1.8)
# The six stations are R80's, with three small moves. The key plate's rear rim is rounded, and at
# X 17 its top face does not exist in the first four layers: R80's shoulder fins hung partly in air.
# The shoulder webs stand at X 16.7 (just outside the open hinge bay) and start two layers up, where the face is there to meet them.
# The inner station under the right rim moves 0.3 mm away from the bearing's side.
SHOULDER_FROM = 0.40             # the two shoulder webs start two layers above the bed and bridge the 1.5 mm gap
STATIONS = (
    dict(key='left shoulder', face='+y', at=-16.7, height=SHOULDER, bottom=SHOULDER_FROM),
    dict(key='right shoulder', face='+y', at=16.7, height=SHOULDER, bottom=SHOULDER_FROM),
    dict(key='left end', face='-y', at=-19.0, height=UNDER),
    dict(key='left rail', face='-y', at=-8.0, height=UNDER),
    dict(key='right rim, inner', face='-y', at=12.7, height=UNDER),
    dict(key='right rim, outer', face='-y', at=16.3, height=UNDER),
)
FACE_SPREAD = 0.95               # the most the holder's face may wander, over a web's height, round the rim's corner
# A raised web's first layer was printed over nothing: the slice turned its lines back to the pier, up to 2.67 mm unbacked.
# A tongue of the pier now lies on the bed under each raised web, so that layer is laid on plastic almost to the holder.
TONGUE_TOE = 0.70                # the tongue stops this far outboard of the web's release face: outside the cutting planes at 0.24 and 0.35.
#                                  At 0.50 the toe met the rim's rounded underside when its petal was folded square (0.00 mm at 90 degrees); at 0.70 it clears by 0.11
TONGUE_WIDE = WEB_AT_PIER        # 1.26 at the pier: three lines on the bed, under the web's own width there
TONGUE_TOE_WIDE = 0.90           # two lines at the toe, under the web's two; narrower there to stand further from the rounded rim
TONGUE_CLEAR = 0.60              # the least the tongue may stand from the holder anywhere, so its first layer cannot fuse to the rounded rim
FREE_SPAN = 1.50                 # the most a web line may run with nothing under it, from the tongue's toe to the holder
# ------------------------------------------------------------------ pier, rib and foot: the rigid handle behind each web
PIER_OVER = 0.80                 # the pier stands this much taller than its web
PIER_NOSE = 0.80                 # its top slopes down to the web over this length, so a folded petal clears the holder
BAY_DEPTH = 4.00                 # beside each web the sheet stops this far from the holder's face
BAY_HALF = 4.20                  # and this far either side of the web's middle: 3.8 mm clear for a cutter jaw
# ------------------------------------------------------------------ petals
SLIT = 1.20                      # open width between petals
SPLIT_Y = 9.00                   # the two end slits run along the middle of the key plate's rear rim
SPLIT_X = (-13.5, 7.5)           # the two slits under the holder: between the left stations, and under the wire lane
ORPHAN = 15.0                    # mm2: a piece of sheet without a station bigger than this is an error
# ------------------------------------------------------------------ historical section measurements
R80_NATIVE_MM2 = {'+y at -17': 1.26, '-y at -19': 1.57, '+y at 17': 1.31, '-y at -8': 5.68, '-y at 13': 5.66, '-y at 16.3': 5.34}
R53_TABS_MM2 = 1.2               # two one-layer tabs: the holder left its panel


def panel_options(old_carrier_panel):
    """R80's carrier panel with R81's stations. Sheet size, thickness, moat, keep-clear boxes
    and pier width (fin_thickness) pass through; `ties` and `holder_release` are replaced."""
    keep = {key: value for key, value in old_carrier_panel.items() if key != 'ties'}
    ties = [dict(face=s['face'], at=s['at'], height=s['height'], bottom=s.get('bottom', 0.), web=WEB, key=s['key']) for s in STATIONS]
    # R80's own fins are kept as `moat_ties`: panel54 draws the sheet and its 1.5 mm moat from them, so both stay exactly R80's.
    return dict(keep, ties=ties, moat_ties=[dict(tie) for tie in old_carrier_panel['ties']], holder_release=RELEASE)


def _union(shapes, empty):
    shapes = list(shapes)
    return type(empty).batch_boolean(shapes, mf.OpType.Add) if shapes else empty


def _root(sections, tie, origin, moat):
    """The holder's real face under one web, layer by layer over the web's own height and width.
    panel54._root looks 1.15 mm either side and from the bed up; a web is 0.84 mm wide."""
    if tie['face'][1] != 'y':
        raise ValueError('R81 webs stand on the two long faces only')
    out, tangent = p54._frame(tie['face'])
    along = origin[0] + tie['at']
    strip = p54._box(along - WEB / 2 - .05, -500, along + WEB / 2 + .05, 500)
    bottom = float(tie.get('bottom', 0.))
    faces, whole = [], []
    for z, section in sections:
        here = section ^ strip
        if here.is_empty():
            continue
        reach = float((np.concatenate(here.to_polygons()) @ out).max())
        whole.append(reach)
        if bottom < z < bottom + tie['height']:
            faces.append(reach)
    if len(faces) != round(tie['height'] / (sections[1][0] - sections[0][0])) or max(faces) - min(faces) > FACE_SPREAD:
        raise ValueError(f'No sound holder face for the web at {tie}: {faces}')
    # The pier's nose stands a moat away from the furthest the holder reaches here at any height the sheet was drawn for.
    return dict(out=out, tangent=tangent, station=along * np.abs(tangent), inner=min(faces), outer=max(faces), height=float(tie['height']), bottom=bottom,
                tie=tie, start=max(whole) + moat)


def _layout(body, options):
    panel = panel55.settings(options)
    reference = dict(panel, ties=[dict(tie) for tie in panel['moat_ties']])
    lay = p54.layout54(body, reference)                               # R80's sheet, moat and kept-clear routes, from R80's own fins
    origin = np.array(panel.get('origin', (0., 0.)), float)
    top = max(tie['height'] for tie in reference['ties'])
    sections = p54._sections(body, top + lay['layer'], lay['layer'])
    lane = p54._box(origin[0] + p54.WIRE_LANE[0], origin[1] + p54.WIRE_LANE[1], origin[0] + p54.WIRE_LANE[2], origin[1] + p54.WIRE_LANE[3])
    roots = []
    for tie in panel['ties']:
        root = _root(sections, tie, origin, lay['moat'])
        crossing = p54._oriented(root, root['inner'] - p54.OVERLAP, root['start'], WEB_AT_PIER / 2)
        if (crossing ^ (lay['clear'] + lane)).area() > 1e-6:
            raise ValueError(f'The web at {tie} would cross a route that must stay open')
        roots.append(root)
    lay['roots'] = roots
    return panel, lay, origin


def slits(lay, origin):
    """The four cuts that make five petals: one along each end of the rear rim, two under the holder."""
    x0, y0, x1, y1 = (float(v) for v in lay['outline'].bounds())
    ox, oy = float(origin[0]), float(origin[1])
    half = SLIT / 2
    boxes = [p54._box(x0 - 1, oy + SPLIT_Y - half, ox - 10., oy + SPLIT_Y + half), p54._box(ox + 10., oy + SPLIT_Y - half, x1 + 1, oy + SPLIT_Y + half)]
    boxes += [p54._box(ox + x - half, y0 - 1, ox + x + half, oy + 3.) for x in SPLIT_X]
    return _union(boxes, mf.CrossSection())


def web(root):
    """One web. Ethan wants much thinner connections that release easily: this is the whole
    connection. Its smallest section, WEB wide and the station's height tall, is at the
    holder's face; it grows a line wider and a layer taller toward the pier."""
    low, high = root['bottom'], root['bottom'] + root['height']
    face = p54._solid(p54._oriented(root, root['inner'] - p54.OVERLAP, root['outer'] + WEB_FACE, WEB / 2), low, high)
    pier = p54._solid(p54._oriented(root, root['start'] - .02, root['start'] + .01, WEB_AT_PIER / 2), low, high + WEB_RISE)
    return mf.Manifold.batch_hull([face, pier])


def tongue(root):
    """Bed-backed strip under a raised web: part of the pier and its petal, from the bed up to
    the web's underside, from the pier's nose to TONGUE_TOE short of the release face. It
    never reaches the holder and folds away with the petal."""
    toe = p54._oriented(root, root['outer'] + TONGUE_TOE, root['outer'] + TONGUE_TOE + .02, TONGUE_TOE_WIDE / 2)
    heel = p54._oriented(root, root['start'] - .02, root['start'] + .30, TONGUE_WIDE / 2)       # 0.3 mm inside the pier's nose
    return p54._solid(mf.CrossSection.batch_hull([toe, heel]), 0, root['bottom'])


def base81(body, options):
    """The disposable base alone, its webs, and what was built: petals, stations and layout."""
    panel, lay, origin = _layout(body, options)
    wide = float(panel.get('fin_thickness', 1.7))                     # pier and rib width, as R80's fins
    foot_half, foot_top = lay['foot']
    roots = lay['roots']
    windows = _union([p54._oriented(r, r['inner'] - .2, r['outer'] + BAY_DEPTH, BAY_HALF) for r in roots], mf.CrossSection())
    sheet = lay['sheet'] - windows - slits(lay, origin)
    pieces = [piece for piece in sheet.decompose() if piece.area() > .05]
    away = p54._solid(lay['keep_out'], -1, 60)
    owners = {}
    for index, root in enumerate(roots):
        far = root['outer'] + BAY_DEPTH
        spot = root['out'] * (far + 3.) + root['station']
        probe = p54._box(spot[0] - .2, spot[1] - .2, spot[0] + .2, spot[1] + .2)
        found = [k for k, piece in enumerate(pieces) if (piece ^ probe).area() > .01]
        if len(found) != 1:
            raise ValueError(f"No petal under the handle of the station at {root['tie']}")
        owners.setdefault(found[0], []).append(index)
    stray = [piece for k, piece in enumerate(pieces) if k not in owners]
    if any(piece.area() > ORPHAN for piece in stray):
        raise ValueError('A piece of the sheet has no station: it would print loose')
    petals, webs, tongues = [], [], []
    for k, members in sorted(owners.items(), key=lambda item: min(item[1])):
        parts = [p54._solid(pieces[k], 0, lay['thickness'])]
        for index in members:
            root = roots[index]
            far, half, tall = root['outer'] + BAY_DEPTH, wide / 2, root['bottom'] + root['height'] + PIER_OVER
            foot = p54._oriented(root, far, far + lay['reach'] + 2., foot_half) ^ pieces[k]
            # The pier's top slopes down toward the web: folded back, the petal turns about the web and this corner must not meet the holder.
            nose = p54._solid(p54._oriented(root, root['start'] - .01, root['start'] + .01, half), 0, root['bottom'] + root['height'] + WEB_RISE)
            shaft = p54._solid(p54._oriented(root, root['start'] + PIER_NOSE, far + .3, half), 0, tall)
            rib = p54._buttress(root, far, lay['reach'], half, tall, foot_top)
            handle = (p54._solid(foot, 0, foot_top) + mf.Manifold.batch_hull([nose, shaft]) + rib) - away
            parts.append(handle)
            if root['bottom'] > 0:
                under = tongue(root)                                    # inside the moat on purpose, so it is not trimmed by the kept-clear zone
                tongues.append(dict(station=index, solid=under, rooted_in_the_pier_mm3=float((under ^ handle).volume())))
                parts.append(under)
            webs.append(web(root))
        solid = mf.Manifold.batch_boolean(parts, mf.OpType.Add)
        petals.append(dict(stations=members, plan=pieces[k], solid=solid))
    base = mf.Manifold.batch_boolean([p['solid'] for p in petals] + webs, mf.OpType.Add)
    return base, webs, dict(panel=panel, lay=lay, origin=origin, petals=petals, roots=roots, pier_width=wide, tongues=tongues)


def carrier_panel(body, options):
    """Holder joined to its R81 base as one solid, after the checks that nothing but a web touches it."""
    base, webs, built = base81(body, options)
    combined = body + base
    if len([s for s in combined.decompose() if abs(s.volume()) > 1e-6]) != 1:
        raise ValueError('A petal is not joined to the holder')
    every = mf.Manifold.batch_boolean(webs, mf.OpType.Add)
    if float(((base - every) ^ body).volume()) > .02:
        raise ValueError('Base material other than a web enters the holder')
    for one, root in zip(webs, built['roots']):
        if float((one ^ body).volume()) < .5 * WEB * root['height'] * p54.OVERLAP:
            raise ValueError(f"The web at {root['tie']} is not rooted in the holder")
    if float((base ^ panel55._hinge_zone(built['panel'])).volume()) > 1e-6:
        raise ValueError('Base material inside the hinge bay')
    raised = [index for index, root in enumerate(built['roots']) if root['bottom'] > 0]
    if sorted(row['station'] for row in built['tongues']) != raised:
        raise ValueError('A raised web has no tongue under it')
    for row in built['tongues']:
        root = built['roots'][row['station']]
        if row['rooted_in_the_pier_mm3'] < .05 or float(row['solid'].min_gap(body, 3.)) < TONGUE_CLEAR:
            raise ValueError(f"The tongue under the web at {root['tie']} is loose or too near the holder")
        # Every line of the web must be backed to within FREE_SPAN of the holder, at the deepest the face lies under this web.
        if root['outer'] + TONGUE_TOE - root['inner'] > FREE_SPAN:
            raise ValueError(f"The web at {root['tie']} runs too far over nothing")
    if len(built['petals']) != len(SPLIT_X) + 3:
        raise ValueError(f"Expected five petals, built {len(built['petals'])}")
    return combined


def panel_builder(body, options):
    """Drop-in for the plate writer. The R81 carrier panel is built here; every other row goes
    to R80's builder (plate77.panel_builder, as full80.layout uses) unchanged."""
    if options.get('holder_release') == RELEASE:
        return carrier_panel(body, options)
    import plate79
    return plate79.old.previous.panel_builder(body, options)


# ------------------------------------------------------------------ what to measure, and the removal check
def _xy(root, a):
    return [round(float(v), 3) for v in root['out'] * a + root['station']]


def stations(body, options):
    """Each release station in the bed frame: where the web meets the holder, the section there,
    and the box in which a slice should find that section and nothing else."""
    _, _, built = base81(body, options)
    rows = []
    for index, root in enumerate(built['roots']):
        tie, out = root['tie'], root['out']
        face, tall = root['outer'], root['height']
        box = sorted((_xy(root, face - .05), _xy(root, face + WEB_FACE)))
        half = np.abs(root['tangent']) * (WEB / 2 + .45)
        section = WEB * tall
        petal = next(k for k, p in enumerate(built['petals']) if index in p['stations'])
        rows.append(dict(
            key=tie.get('key'), face=tie['face'], at_mm=tie['at'], petal=petal + 1,
            web_meets_holder_at_xy=_xy(root, face), outward=[int(v) for v in out], release_plane_at=round(float(face), 3),
            web_mm=dict(wide_at_face=WEB, tall_at_face=round(tall, 2), wide_at_pier=WEB_AT_PIER, tall_at_pier=round(tall + WEB_RISE, 2), layers=round(tall / built['lay']['layer'])),
            release_section_mm2=round(section, 3),
            # A slice should show the web, and only the web, in this box: XY corners and the Z range.
            measure_box=dict(x=[round(box[0][0] - float(half[0]), 3), round(box[1][0] + float(half[0]), 3)], y=[round(box[0][1] - float(half[1]), 3), round(box[1][1] + float(half[1]), 3)],
                             z=[round(root['bottom'], 2), round(root['bottom'] + tall, 2)]),
            holder_face_wanders_over_the_web_mm=round(float(root['outer'] - root['inner']), 2), starts_above_the_bed_mm=round(root['bottom'], 2),
            tongue_under_the_web=None if not root['bottom'] else dict(
                toe_at_xy=_xy(root, face + TONGUE_TOE), toe_outboard_of_the_release_face_mm=TONGUE_TOE, runs_to_the_pier_nose_at_xy=_xy(root, root['start']),
                wide_mm=dict(at_the_toe=TONGUE_TOE_WIDE, at_the_pier=TONGUE_WIDE), z_mm=[0., round(root['bottom'], 2)], length_in_the_moat_mm=round(float(root['start'] - face - TONGUE_TOE), 3),
                web_unbacked_from_toe_to_holder_mm=dict(first_web_layer=round(float(face + TONGUE_TOE - root['inner']), 3), limit=FREE_SPAN),
                nearest_holder_mm=next(round(float(t['solid'].min_gap(body, 3.)), 3) for t in built['tongues'] if t['station'] == index),
                rooted_in_the_pier_mm3=next(round(t['rooted_in_the_pier_mm3'], 3) for t in built['tongues'] if t['station'] == index)),
            pier_nose_at_xy=_xy(root, root['start']), moat_at_the_web_mm=round(float(root['start'] - face), 2),
            cutter_window=dict(from_face_mm=BAY_DEPTH, clear_each_side_of_the_web_mm=round(BAY_HALF - WEB / 2, 2), reached_from='the flat rear face, or from above'),
            fold_axis=dict(through_xy=_xy(root, face), along=[int(abs(v)) for v in root['tangent']], z_mm=round(root['bottom'] + tall / 2, 2), handle_end_xy=_xy(root, face + BAY_DEPTH + built['lay']['reach']))))
    return rows


def fold(shape, root, degrees):
    """A petal turned about the line where its web meets the holder, handle end going back past
    the bed plane, away from the holder."""
    if root['tie']['face'][1] != 'y':
        raise ValueError('Fold check written for stations on the two long faces')
    pivot = np.array([0., float(root['outer'] * root['out'][1]), root['bottom'] + root['height'] / 2])
    return shape.translate(tuple(-pivot)).rotate((-float(root['out'][1]) * float(degrees), 0, 0)).translate(tuple(pivot))


def release_sweep(body, options, angles=range(5, 91, 5)):
    """The removal route, checked: every petal, without its webs, folded back in steps to 90
    degrees against the whole holder. The route is free when no pose enters the holder. — Claude Fable 5.2"""
    _, _, built = base81(body, options)
    rows = []
    for number, petal in enumerate(built['petals'], 1):
        root = built['roots'][petal['stations'][0]]
        hits = [(a, float((fold(petal['solid'], root, a) ^ body).volume())) for a in angles]
        gaps = [float(fold(petal['solid'], root, a).min_gap(body, 3.)) for a in angles]
        rows.append(dict(petal=number, stations=[built['roots'][i]['tie'].get('key') for i in petal['stations']], poses=len(hits), folded_to_deg=max(angles),
                         most_inside_the_holder_mm3=round(max(v for _, v in hits), 5), nearest_to_the_holder_mm=round(min(gaps), 3),
                         first_angle_inside_deg=next((a for a, v in hits if v > 1e-4), None)))
    return rows


SEQUENCE = (
    'Let the plate cool to room temperature. Do not pry at the holder.',
    'Take the plate off and flex it gently under the petals, not under the holder. The petals and the holder come off together, or a petal stays on the plate and its web lets go: either is fine.',
    'Hold the holder by its body, not by the hinge end.',
    'Fold back the two small petals beside the hinge first: push the end of the raised rib away from the holder until the web snaps.',
    'Do the same with the three petals under the holder. The petal under the right rim has two webs and takes a little more.',
    'A web that bends without snapping: fold it the other way once, or reach it with flush cutters through the window from the flat rear face.',
    'Trim any stub flush. No stub is in a pin hole, the rod bore, the wire lane or the hinge bay.',
)


def report(body, options):
    base, webs, built = base81(body, options)
    lay, rows = built['lay'], stations(body, options)
    every = mf.Manifold.batch_boolean(webs, mf.OpType.Add)
    first = (body + base).slice(lay['layer'] / 2)
    sheet = base.slice(lay['layer'] / 2)
    total = round(sum(r['release_section_mm2'] for r in rows), 2)
    petals = []
    for number, petal in enumerate(built['petals'], 1):
        mine = [rows[i] for i in petal['stations']]
        bed = float(petal['solid'].slice(lay['layer'] / 2).area())
        others = [q['solid'] for k, q in enumerate(built['petals'], 1) if k != number]
        petals.append(dict(petal=number, stations=[r['key'] for r in mine], on_the_bed_mm2=round(bed, 1), webs=len(mine), release_section_mm2=round(sum(r['release_section_mm2'] for r in mine), 2),
                           nearest_other_petal_mm=round(min(float(petal['solid'].min_gap(o, 5.)) for o in others), 2),
                           box_xy=[round(float(v), 1) for v in petal['plan'].bounds()]))
    return dict(
        revision='R81', physical_print=False, sliced=False, break_force_measured=False,
        holder_first_layer_mm2=round(float(lay['bed'].area()), 1), base_first_layer_mm2=round(float(sheet.area()), 1), first_layer_pieces=len([s for s in first.decompose() if s.area() > .01]),
        base_solids_without_the_holder=len([s for s in base.decompose() if abs(s.volume()) > 1e-6]), base_volume_mm3=round(float(base.volume()), 1),
        stations=rows, petals=petals,
        nominal_release_section_mm2=dict(r81=total, r53_tabs=R53_TABS_MM2),
        r80_native_surface_contact_mm2=dict(sum_at_six_stations=round(sum(R80_NATIVE_MM2.values()), 2), by_station=R80_NATIVE_MM2),
        nothing_else_touches=dict(base_without_webs_in_the_holder_mm3=round(float(((base - every) ^ body).volume()), 5), base_without_webs_to_the_holder_mm=round(float((base - every).min_gap(body, 5.)), 3),
                                  nearest_is='a tongue under a shoulder web' if built['tongues'] else 'a pier nose',
                                  in_the_hinge_bay_mm3=round(float((base ^ panel55._hinge_zone(built['panel'])).volume()), 6),
                                  web_volume_in_the_holder_mm3=[round(float((w ^ body).volume()), 3) for w in webs]),
        removal=dict(sequence=list(SEQUENCE), fold_back_check=release_sweep(body, options)),
        physical_limits='Bed grip, printed release force and hinge strength require a physical trial.')


def carrier_body():
    """The R79 holder in its R80 print pose, and R80's carrier panel: for this file's own run only."""
    from hashlib import sha256
    import plate79
    row = next(r for r in plate79.parts() if r['name'] == 'Key_Carrier')
    if sha256(Path(row['source']).read_bytes()).hexdigest() != CARRIER_SHA256:
        raise ValueError('The holder is not the R79 carrier')
    return plate79.b.load(row['source']).transform(row['assembly_to_print'][:3]), row['panel']


if __name__ == '__main__':
    import json
    holder, old = carrier_body()
    new = panel_options(old)
    carrier_panel(holder, new)
    print(json.dumps(report(holder, new), indent=1))
