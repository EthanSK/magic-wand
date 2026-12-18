"""R110 level keys: three changes to the R106 carrier and the R105 paddle.

1. The four key mounts rise 1.05 mm so the resting keycap rims meet the touch
   face and its lip.  Each bank moves as one rigid block: switch plate, socket
   seat, push-fit collars, hoods and side wall together.
2. The battery-side index guard gets the outer lobe the other side already
   has, as one wider finger rest.
3. The touch board returns 9.58 mm toward the click end.  The long bare pad
   in front of it becomes a lip under a millimetre deep.

The R109 lift-stop bar and pin clip, the hinge line, the loops and the click
tip are untouched.  Coordinates are the assembly's: rod along Y, +Z up.

— Claude Fable 5.2
"""
from pathlib import Path
import hashlib
import json
import sys

sys.dont_write_bytecode = True
import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
HARDWARE = HERE.parent
sys.path.insert(0, str(HARDWARE / 'carbon-rod-holders-r108-hinge-clip'))
import design108 as r108        # noqa: E402

mf = r108.mf
GUIDE = HARDWARE / 'carbon-rod-holders-r109-paddle-lift' / 'exports' / 'assembly-guide.json'
CARRIER = HARDWARE / 'carbon-rod-holders-r106-socket-fit' / 'exports' / 'key-carrier.stl'
PADDLE = HARDWARE / 'carbon-rod-holders-r105-touch-clearance' / 'exports' / 'models' / 'Touch_Paddle-assembly.stl'
EXPORTS = HERE / 'exports'

PIVOT = (42.9, 12.7)            # hinge pin line (Y, Z), unchanged
TOUCH_FACE = 20.97              # electrode face and the old lip
CAP_RIM = 19.92                 # resting keycap rim before this revision (3 mm caps, estimated)
RAISE = round(TOUCH_FACE - CAP_RIM, 3)
SPLIT = 5.25                    # below this nothing moves: guards, battery rail and its pad
RIGHT_FROM = 13.20              # bank edges: clear of the click-board plug opening on this side,
LEFT_FROM = -11.00              # and inside the lower-left socket's inner end on this one
BANK_TOP = 26.95                # stops short of the lift-stop bar and its ears
LAP = 0.03
ROOT_TOP = 7.20                 # just under the carrier's underside (7.27)
# Plan boxes round what hangs below the banks and must not move: four fork
# roots, the two inward-branch roots and the battery rail with its pad.
ROOTS = ((12.9, -6.8, 17.3, 0.7), (25.5, -6.8, 30.6, 0.7), (-17.3, -6.8, -10.9, 0.7), (-30.6, -6.8, -25.5, 0.7),
         (-15.6, 8.4, -10.9, 15.9), (12.9, 15.6, 16.0, 21.6), (-20.8, 20.0, -14.0, 27.1))

GUARD_ZONE = ((15.6, 4.75, -2.), (28.4, 10.70, 3.4))    # the complete side's two-lobed loop
GUARD_DROP = 1.30               # the copy sits this much lower, clear of the upper-left socket's way up
SOCKET_WAY = ((-30.08, 9.70), (-16.93, 16.55))          # that socket's footprint

ROOF_TOP = 19.30                # the board lies on this face
BOARD_EDGE = 1.8305             # R100..R109 lower edge of the touch board
BACK = 9.58                     # the board and its fittings return this far toward the click end
FENCE_GAP = 0.10                # room between the lip and the board edge
SKIN = 0.40                     # roof left under the board, two layers
BOARD_GROUP = ('sensor', 'electrode', 'flat_electrode', 'connector', 'gravity_plug', 'post_bar', 'clip_left', 'clip_right')
KEY_GROUP = ('socket_0', 'switch_0', 'socket_2', 'switch_2', 'socket_3', 'switch_3', 'socket_4', 'switch_4')


def box(lo, hi):
    """Corners on the STL's own number grid, so a face meant to lie on an
    existing face lies exactly on it."""
    lo, hi = np.float32(lo).astype(float), np.float32(hi).astype(float)
    return mf.Manifold.hull_points(np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]))


def both(lo, hi):
    return box(lo, hi) + box((-hi[0], lo[1], lo[2]), (-lo[0], hi[1], hi[2]))


def along_x(section, x0, x1):
    """A (Y, Z) outline run along X."""
    return mf.Manifold.extrude(section, float(x1 - x0)).transform([[0, 0, 1, float(x0)], [1, 0, 0, 0], [0, 1, 0, 0]])


def turn(shape, degrees):
    """Positive presses the click end down, negative lifts it."""
    return shape.translate((0, -PIVOT[0], -PIVOT[1])).rotate((degrees, 0, 0)).translate((0, PIVOT[0], PIVOT[1]))


def guard_lobe(carrier):
    # Seen from underneath, one index guard has a loop with a lobe to each
    # side of its middle and the battery-side one only leans inward: its
    # outer lobe was left open as a way in for a socket.  Copy the complete
    # loop across.  It lands 1.3 mm lower than a true mirror image, because
    # here (and only here) a socket sits just above the loop and still has to
    # come straight up past it.  Forks, roots and the inward branch stay.
    lo, hi = GUARD_ZONE
    lobe = (carrier ^ box(lo, hi)).mirror((1., 0., 0.)).translate((0, -GUARD_DROP, 0))
    # The copy ends where the other side's branch leaves the loop.  Round that
    # end over like the rest of the rail, so nothing square meets the finger.
    x0, y0, z0, x1, y1, z1 = lobe.bounding_box()
    middle, radius = (z0 + z1) / 2, (z1 - z0) / 2 + .02
    nose = mf.CrossSection.square((20., 10.)).translate((y1 - radius - 20., middle - 5.)) + mf.CrossSection.circle(radius, 96).translate((y1 - radius, middle))
    return lobe ^ along_x(nose, x0 - 1., x1 + 1.)


def on_grid(shape, rise=0.):
    """The same solid with every corner on the STL's number grid, moved up by
    rise first.  Faces that end level with existing ones then meet exactly
    instead of a millionth apart."""
    mesh = shape.to_mesh()
    points = np.asarray(mesh.vert_properties, np.float64)[:, :3].copy()
    points[:, 2] += rise
    out = mf.Manifold(mf.Mesh(vert_properties=points.astype(np.float32), tri_verts=np.asarray(mesh.tri_verts, np.uint32)))
    assert out.status() == mf.Error.NoError, out.status()
    return out


def banks(lap=0.):
    right = box((RIGHT_FROM - lap, -11., SPLIT), (34., BANK_TOP + lap, 30.))
    left = box((-34., -11., SPLIT), (LEFT_FROM + lap, BANK_TOP + lap, 30.))
    return (right + left) - mf.Manifold.batch_boolean([box((x0, y0, 0.), (x1, y1, ROOT_TOP)) for x0, y0, x1, y1 in ROOTS], mf.OpType.Add)


def raise_keys(carrier, tell=None):
    # Keycaps should sit level with the touch face.  Lowering the paddle that
    # far runs into the click switch, so the keys come up instead: everything
    # in a bank above SPLIT lifts as one piece, so a socket meets exactly the
    # seat, collars and side entry it has now.  The finger-guard roots and the
    # battery rail hang from the same underside; they keep their shape and
    # height and only grow a short straight top to reach it again.
    lifted = on_grid(carrier ^ banks(LAP), RAISE)
    fixed = on_grid(carrier - banks())
    tops = []
    for x0, y0, x1, y1 in ROOTS:
        under = carrier ^ box((max(x0, RIGHT_FROM - LAP) if x0 > 0 else x0, y0, ROOT_TOP - .5), (min(x1, LEFT_FROM + LAP) if x1 < 0 else x1, min(y1, BANK_TOP + LAP), ROOT_TOP + .5))
        tops.append(mf.Manifold.extrude(under.slice(ROOT_TOP).offset(-.02, mf.JoinType.Miter), RAISE + .04).translate((0, 0, ROOT_TOP - .02)))
    result = fixed + lifted + on_grid(mf.Manifold.batch_boolean(tops, mf.OpType.Add))
    # The holder prints standing on its hinge end, so the raised plates' far
    # end would be a flat 1 mm shelf facing the bed.  Slope it at 45 degrees
    # back to the old top instead; it ends before the lift-stop bar.
    foot, crown = 11.13, 11.12 + RAISE + .03
    slope = mf.CrossSection([[(BANK_TOP + LAP + .01 - (crown - foot), crown), (BANK_TOP + LAP + .01, foot), (BANK_TOP + LAP + .01, crown)]])
    result = on_grid(result - along_x(slope, RIGHT_FROM - .2, 34.) - along_x(slope, -34., LEFT_FROM + .2))
    if tell:
        tell('fixed', fixed), tell('lifted', lifted), tell('fixed+lifted', fixed + lifted), tell('all', result)
    return result


def tight(name, shape):
    mesh = shape.to_mesh()
    back = trimesh.Trimesh(np.asarray(mesh.vert_properties, np.float32)[:, :3], np.asarray(mesh.tri_verts), process=True)
    print('   stage %-14s closed after rounding: %s, pieces %d' % (name, back.is_watertight, len(shape.decompose())), flush=True)
    if not back.is_watertight:
        edges, count = np.unique(back.edges_sorted, axis=0, return_counts=True)
        odd = back.vertices[edges[count != 2]]
        print('     open edges', len(odd), 'box', np.round(odd.reshape(-1, 3).min(0), 3).tolist(), np.round(odd.reshape(-1, 3).max(0), 3).tolist())
        for a, b in odd[:14]:
            print('      ', np.round(a, 4).tolist(), np.round(b, 4).tolist())


def key_carrier(tell=None):
    old = r108.load(CARRIER)
    lobe = guard_lobe(old)
    if tell:
        tell('old', old), tell('old+lobe', old + lobe)
    return old, lobe, raise_keys(old + lobe, tell)


def paddle():
    old = r108.load(PADDLE)
    # The post-bar seat (two cross walls and a rib each side, plus a notch in
    # each rail) is the only thing that places the board along the paddle.
    # Lift it out of the frame beside the lift-stop loops and set it BACK
    # toward the click end; the loops, beams and hinge barrel stay put.
    walls = old ^ (box((-8.62, 23.0, 16.5), (8.62, 26.4, 20.)) + box((-8.36, 26.39, 16.5), (8.36, 29.0, 20.)))
    rear = (old ^ box((6.6, 27.0, 15.), (8.3, 29.5, 20.))).bounding_box()
    notch = both((8.6, 24.0, 15.31), (9.3, 27.9, 19.29)) - old
    taller = notch.translate((0, 0, -17.3)).scale((1, 1, 1.2)).translate((0, 0, 17.3))
    frame = old - (box((-8.6, 23.0, 16.5), (8.6, 26.4, 20.)) + box((-8.36, 26.39, 16.5), (8.36, 29.0, 20.)))
    frame += both((8.6, 24.0, 15.3), (9.3, 27.9, 19.3))                       # plain rail where the bar ends sat
    frame += walls.translate((0, -BACK, 0))
    frame += both((8.3, rear[1] - BACK + .01, rear[2]), (8.62, rear[4] - BACK - .01, rear[5]))   # rear wall reaches the rail again
    frame -= taller.translate((0, -BACK, 0))

    # The long bare pad in front of the board goes.  What stays is the first
    # 0.8 mm of the printed ridge: its rounded nose, cut where the board edge
    # now sits, so a thumb pushing up on the lower edge is already on the pad.
    face = BOARD_EDGE - BACK - FENCE_GAP
    frame -= box((-11., face, ROOF_TOP), (11., 2.6, 22.))
    # Under the board the roof keeps two layers between the pad and the click
    # switch; the old ceiling was cut higher because the lip sat on top of it.
    plan = mf.Manifold.extrude(old.slice(19.2).offset(-.05, mf.JoinType.Miter), 1.).translate((0, 0, 18.5))
    frame += box((-10.4, -7.95, ROOF_TOP - SKIN), (10.4, 1.05, 19.2)) ^ plan
    return old, frame, round(face, 4)


# ---- numbers for the handover -------------------------------------------------

def actor(doc, name, module, step):
    part = doc['modules'][module]
    pose = np.asarray(part['steps'][step]['samples'][-1][name], float).reshape(3, 4)
    mesh = trimesh.load_mesh(GUIDE.parent / part['actors'][name]['file'], process=True)
    shape = mf.Manifold(mf.Mesh(vert_properties=np.asarray(mesh.vertices, np.float32), tri_verts=np.asarray(mesh.faces, np.uint32)))
    if shape.status() != mf.Error.NoError or shape.volume() <= 0:
        shape = mf.Manifold.hull_points(np.asarray(mesh.vertices, float))
    return shape.transform(pose)


def gap(a, b, reach=6.):
    return round(float(a.min_gap(b, reach)), 3)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def picture(shape, z, x0, x1, y0, y1, step):
    xs, ys = np.arange(x0 + step / 2, x1, step), np.arange(y1 - step / 2, y0, -step)
    pts = np.stack(np.meshgrid(xs, ys), -1).reshape(-1, 2)
    hit = np.zeros(len(pts), bool)
    for ring in shape.slice(float(z)).to_polygons():
        ring = np.asarray(ring)
        for (ax, ay), (bx, by) in zip(ring, np.roll(ring, -1, 0)):
            if ay != by:
                hit ^= ((ay > pts[:, 1]) != (by > pts[:, 1])) & (pts[:, 0] < ax + (pts[:, 1] - ay) * (bx - ax) / (by - ay))
    for row, y in zip(hit.reshape(len(ys), len(xs)), ys):
        print('%6.2f %s' % (y, ''.join('#' if v else '.' for v in row)))


def build():
    doc = json.loads(GUIDE.read_text())
    old_paddle, new_paddle, face = paddle()
    old_carrier, lobe, new_carrier = key_carrier(tight if 'stages' in sys.argv else None)
    (EXPORTS / 'models').mkdir(parents=True, exist_ok=True)
    r108.save(EXPORTS / 'models' / 'Touch_Paddle-assembly.stl', new_paddle)
    r108.save(EXPORTS / 'key-carrier.stl', new_carrier)

    hinge = {n: actor(doc, n, 'pin_hinge', 16) for n in doc['modules']['pin_hinge']['steps'][16]['samples'][-1]
             if n in doc['modules']['pin_hinge']['actors'] and n not in ('carrier', 'cap', 'rod', 'sensor_lead')}
    keys = {n: actor(doc, n, 'key', -1) for n in KEY_GROUP + ('battery',)}
    back, up = (lambda s: s.translate((0, -BACK, 0))), (lambda s: s.translate((0, 0, RAISE)))
    seats = {n: {'inside_before': round((old_carrier ^ keys[n]).volume(), 3), 'inside_after': round((new_carrier ^ up(keys[n])).volume(), 3),
                 'gap_before': gap(old_carrier, keys[n]), 'gap_after': gap(new_carrier, up(keys[n]))} for n in KEY_GROUP}
    board = {n: {'inside_before': round((old_paddle ^ hinge[n]).volume(), 3), 'inside_after': round((new_paddle ^ back(hinge[n])).volume(), 3),
                 'gap_before': gap(old_paddle, hinge[n]), 'gap_after': gap(new_paddle, back(hinge[n]))} for n in BOARD_GROUP}
    group = back(mf.Manifold.batch_boolean([hinge[n] for n in BOARD_GROUP], mf.OpType.Add))
    still = {n: s for n, s in hinge.items() if n not in BOARD_GROUP + ('hinge_pin', 'pin_clip', 'plunger')}
    travel = {}
    for angle in (0., 1.011, 1.2, -3.):
        g, p, o = turn(group, angle), turn(new_paddle, angle), turn(old_paddle, angle)
        travel['%.3f' % angle] = {'board_group_to': {n: gap(g, s) for n, s in still.items()} | {'carrier': gap(g, new_carrier)},
                                  'paddle_to': {n: gap(p, s) for n, s in still.items()} | {'carrier': gap(p, new_carrier)},
                                  'r105_paddle_to': {n: gap(o, s) for n, s in still.items()} | {'carrier': gap(o, old_carrier)}}
    way = box((SOCKET_WAY[0][0], SOCKET_WAY[0][1], -8.), (SOCKET_WAY[1][0], SOCKET_WAY[1][1], 5.6))
    report = {
        'key_raise': RAISE, 'split_z': SPLIT, 'bank_edges_x': [LEFT_FROM, RIGHT_FROM], 'bank_top_y': BANK_TOP,
        'switch_top_z': round(16.92 + RAISE, 3), 'estimated_cap_rim_z': round(CAP_RIM + RAISE, 3), 'touch_face_z': TOUCH_FACE,
        'guard_lobe': {'copied_from_zone': GUARD_ZONE, 'set_lower_by': GUARD_DROP, 'volume': round(lobe.volume(), 2),
                       'box': np.round(lobe.bounding_box(), 3).tolist(), 'added_volume': round((lobe - old_carrier).volume(), 2),
                       'to_upper_left_socket_way_up': gap(lobe, way), 'to_lower_left_socket_raised': gap(lobe, up(keys['socket_0'])),
                       'to_battery': gap(lobe, keys['battery'])},
        'battery': {'inside_before': round((old_carrier ^ keys['battery']).volume(), 3), 'inside_after': round((new_carrier ^ keys['battery']).volume(), 3),
                    'gap_before': gap(old_carrier, keys['battery']), 'gap_after': gap(new_carrier, keys['battery'])},
        'board_back': BACK, 'board_edge_y': round(BOARD_EDGE - BACK, 4), 'active_pad_y': [round(2.411 - BACK, 3), round(15.53 - BACK, 3)],
        'lip': {'front_y': -8.65, 'face_y': face, 'printed_depth': round(face + 8.65, 4), 'to_board_edge': round(BOARD_EDGE - BACK + 8.65, 4),
                'crest_z': round(float(new_paddle.bounding_box()[5]), 3), 'roof_skin_under_board': SKIN},
        'actor_moves': {'translate_0_0_plus_raise': list(KEY_GROUP) + ['keycaps'], 'translate_0_minus_back_0': list(BOARD_GROUP) + ['sensor_lead (plug end)']},
        'key_seats': seats, 'board_fittings': board, 'travel': travel,
        'carrier_neighbours_inside_before_after': {n: [round((old_carrier ^ s).volume(), 3), round((new_carrier ^ s).volume(), 3)] for n, s in hinge.items() if n not in BOARD_GROUP},
        'pieces': {'carrier_before': len(old_carrier.decompose()), 'carrier_after': len(new_carrier.decompose()), 'paddle_after': len(new_paddle.decompose())},
        'volume': {'carrier': [round(old_carrier.volume(), 1), round(new_carrier.volume(), 1)], 'paddle': [round(old_paddle.volume(), 1), round(new_paddle.volume(), 1)]},
        'box': {'carrier': np.round(new_carrier.bounding_box(), 3).tolist(), 'paddle': np.round(new_paddle.bounding_box(), 3).tolist()},
        'sha256': {'exports/key-carrier.stl': digest(EXPORTS / 'key-carrier.stl'),
                   'exports/models/Touch_Paddle-assembly.stl': digest(EXPORTS / 'models' / 'Touch_Paddle-assembly.stl')},
    }
    (EXPORTS / 'design110.json').write_text(json.dumps(report, indent=1) + '\n')
    return report, new_carrier


if __name__ == '__main__':
    report, carrier = build()
    for key, value in report.items():
        if key != 'travel':
            print(key, json.dumps(value))
    for angle, row in report['travel'].items():
        for who, gaps in row.items():
            print(angle, who, sorted((v, k) for k, v in gaps.items())[:5])
    if 'look' in sys.argv:
        picture(carrier, 1.5, -30, -13, 1, 12, .25)
