"""R102 rod grip: the XIAO holder's two spring rings hold the 8 mm rod a little tighter,
and the key holder's one spring ring a touch tighter. Nothing else on either part changes.
Run this file to write the four meshes and exports/grip102.json; then check102.py.
This script covers CAD only. See print-xiao and print-keys under exports for
the two independent slice reports. Torque and physical fit are unverified.

The fitted XIAO holder rotated on the rod. The key holder still held position.
Allow for wear at both ends, with a smaller preventive step at the key end.

How each part holds the rod (read off the two fitted meshes, see check102.py):

  XIAO holder (R99). Two open rings, each split by a 28 degree gap underneath, with a bore
  that is 7.90 mm when relaxed: 0.10 mm smaller than the rod, so the ring springs open on
  it. Lands at Y -4.75 to -2.85 and Y 20.05 to 23.15, a 0.25 mm lead-in chamfer at each end.
  Between and around them the holder is relieved to 8.4 mm and does not touch the rod.

  Key holder (R100). One open ring of the same kind, 7.80 mm relaxed, land Y 9.25 to 12.35.
  Behind it are a thin lead-in skirt (7.80), an 8.0 mm rear ring and an 8.55 mm sleeve.

What R102 does: only the relaxed bore of those three spring lands is made smaller.

  XIAO holder   7.90 -> 7.82 mm   it turned on the rod, so "a little tighter"
  key holder    7.80 -> 7.76 mm   no slip seen there, so "just a tad", half the XIAO step

The XIAO rings stay looser on paper than the key holder's ring, the starting point
that held in the fitted trial. Each ring's outside, its gap, its width and where
it joins the holder are as they were, so the ring is the same spring opened a little further.

What is deliberately left alone: the rod's centre line; every lead-in chamfer's outer rim
(8.4 and 8.3 mm), to preserve the entry for sliding the rod in end first; both lead-in skirts; the key
holder's 8.0 mm rear ring and its sleeve; the XIAO holder's 8.4 mm relief. No passage that
cannot flex is made smaller. Board clips, hinge, paddle, slide-in stop, keeper, catch, wire
and USB openings are not touched: no vertex outside the three lands and their chamfers moves.

How it is made. The fitted meshes are not rebuilt. Each source STL is read (SHA-256 checked)
and written again with the same triangles in the same order; only corners on a spring land
or its two chamfers move, straight toward the rod's centre line. So the key holder and its
bent-catch viewer copy still match corner for corner, as R95's recipe left them.

Frame as the source files: the rod runs along Y through X = Z = 0, mm.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
HARDWARE = HERE.parent
R99 = HARDWARE / 'carbon-rod-holders-r99-xiao-right-ground-relief' / 'exports'
R100 = HARDWARE / 'carbon-rod-holders-r100-raised-touch-hinge' / 'exports' / 'models'
ROD = 8.00                               # the carbon rod's nominal diameter; actual rod diameter not measured here

# ------------------------------------------------------------------ the three spring lands
# Each land: where its full bore runs along the rod, its relaxed radius in the fitted part, and the radius R102 gives it.
# The XIAO grip turned. Tighten the key end only a tad to keep it adjustable.
LEAD = 0.25                              # every land ends in a 45 degree lead-in chamfer this long; its outer rim does not move
XIAO_LANDS = (dict(name='near ring', y=(-4.75, -2.85), radius=3.95, to=3.91),
              dict(name='far ring', y=(20.05, 23.15), radius=3.95, to=3.91))
KEY_LANDS = (dict(name='split ring', y=(9.25, 12.35), radius=3.90, to=3.88),)
# The XIAO holder also exists laid on its print bed (R22's export: front face down). In that file a point (X, Y, Z) of the
# assembly lies at (X - min X, Z - min Z, max Y - Y); the three offsets are read from the R99 assembly file itself.
PRINT_AXES = np.array([[1., 0., 0.], [0., 0., 1.], [0., -1., 0.]])

PARTS = {
    'XIAO_Rod_Holder-assembly.stl': dict(source=R99 / 'XIAO_Rod_Holder-assembly.stl', sha256='d24e05ed9b6a7061cfe532bb146cecd423ec45224a041df487cbccf771abeaeb', lands=XIAO_LANDS, pose='assembly'),
    'XIAO_Rod_Holder-SOURCE-REQUIRES-PREPARATION.stl': dict(source=R99 / 'XIAO_Rod_Holder-SOURCE-REQUIRES-PREPARATION.stl', sha256='628aa21cd166ab59fa38e17519d989b2c2699a1c7e9012ec86402a808fb24810', lands=XIAO_LANDS, pose='print'),
    'key-carrier.stl': dict(source=R100 / 'key-carrier.stl', sha256='61ca4eb1279242b7edbe8de72a66a77b8d0678d31ae493fe19c63b716702c651', lands=KEY_LANDS, pose='assembly'),
    'key-carrier-release.stl': dict(source=R100 / 'key-carrier-release.stl', sha256='e5b9deecc86ff7fd99eb273b9365c22140370d743dd4479e7df6a7270251de0d', lands=KEY_LANDS, pose='assembly'),
}
STL = np.dtype([('normal', '<f4', (3,)), ('v', '<f4', (3, 3)), ('attr', '<u2')])


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def read_stl(path):
    """A binary STL as (its 80 byte header, its triangles in file order)."""
    raw = Path(path).read_bytes()
    count = int(np.frombuffer(raw, '<u4', 1, 80)[0])
    assert len(raw) == 84 + count * STL.itemsize, f'{path} is not a plain binary STL'
    return raw[:80], np.frombuffer(raw, STL, count, 84).copy()


def write_stl(path, header, triangles):
    Path(path).write_bytes(header + np.uint32(len(triangles)).tobytes() + triangles.tobytes())


def pull_in(points, lands):
    """How far each point moves, as (n, 3) in the assembly frame: straight toward the rod's centre line, and only
    for points on a spring land or its lead-in chamfers.

    On the land the bore comes in by the whole step. Past each end of the land the step fades evenly to nothing
    over the chamfer's length. So the chamfer's outer rim stays where the rod first meets it, the chamfer stays a
    straight cone, a little steeper, the rounded tips beside the gap follow it, and where a lead-in skirt starts
    behind a ring the skirt is exactly as it was. Only what lies within a chamfer's reach of the bore is moved."""
    points = np.asarray(points, float)
    x, y, z = points.T
    r = np.hypot(x, z)
    step = np.zeros(len(points))
    for land in lands:
        (y0, y1), radius = land['y'], land['radius']
        near = (y > y0 - LEAD) & (y < y1 + LEAD) & (r < radius + LEAD)
        assert not np.any(near & (r < radius - .01)), f"something stands inside the {land['name']}'s bore"
        along = np.clip(1. - np.maximum(y0 - y, y - y1) / LEAD, 0., 1.)       # 1 on the land, 0 a chamfer length beyond either end
        step = np.maximum(step, (radius - land['to']) * along * near)
    move = np.zeros_like(points)
    live = step > 1e-6                   # under a nanometre is rounding of a rim corner's place, not a move: rims stay exactly as stored
    move[live, 0] = -step[live] * x[live] / r[live]
    move[live, 2] = -step[live] * z[live] / r[live]
    return move


FLAT = 1e-5                              # mm2: a stored triangle smaller than this has no dependable facing (the fitted meshes hold some of no area at all)


def keep_facing(corners, move, lands):
    """The moves, with any triangle that the pull-in turned over set facing the way it was stored. Returns the
    moves and what was done.

    Found on the key holder during independent review: one sliver on the first chamfer (triangle 4515, 0.00004 mm2) has a
    corner lying on the straight edge between a rim corner, which stays, and a land corner 5.6 degrees further
    round, which takes the whole step. Each corner moves toward the centre line from where it is, so the corner in
    between crossed that edge by 0.07 micrometres and the sliver faced backward. Fixed here: that one chamfer corner
    still moves straight toward the centre line, but by the amount at which the sliver has its stored area again
    and faces the same way (0.2 micrometres more). Every triangle sharing the corner shares the new place.

    What this cannot do: a corner that may only move toward the centre line cannot put such a sliver back in the
    chamfer's own surface (that needs 0.2 micrometres sideways). It faces the right way again but stands at an angle;
    grip102.json records the angle. Nothing is repaired unless a stored triangle of real size has turned over."""
    tri = corners.reshape(-1, 3, 3)
    out = np.array(move, float)
    mv = out.reshape(-1, 3, 3)                                               # a view: writing out writes mv
    facing = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])          # along each stored triangle's outward normal, twice its area long
    whole = max(land['radius'] - land['to'] for land in lands)
    turn = lambda a, b: float(np.degrees(np.arccos(np.clip(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)), -1., 1.))))
    repairs = []
    for _ in range(8):
        now = np.cross(tri[:, 1] + mv[:, 1] - tri[:, 0] - mv[:, 0], tri[:, 2] + mv[:, 2] - tri[:, 0] - mv[:, 0])
        over = np.flatnonzero(np.any(mv != 0., axis=(1, 2)) & (np.linalg.norm(facing, axis=1) > 2 * FLAT) & (np.einsum('ij,ij->i', facing, now) < 0.))
        if not len(over):
            return out, repairs
        t = int(over[0])
        fading = [k for k in range(3) if np.any(mv[t, k] != 0.) and not any(land['y'][0] <= tri[t, k, 1] <= land['y'][1] for land in lands)]
        assert len(fading) == 1, f'triangle {t} turned over and has {len(fading)} chamfer corners: not the case this repair was written for'
        k = fading[0]
        spot = tri[t, k].copy()
        inward = -np.array([spot[0], 0., spot[2]]) / np.hypot(spot[0], spot[2])
        moved = tri[t] + mv[t]

        def normal(amount):
            p = moved.copy()
            p[k] = spot + amount * inward
            return np.cross(p[1] - p[0], p[2] - p[0])
        base, rate = normal(0.), normal(1.) - normal(0.)                     # the normal is straight-line in the amount
        a, b, c = rate @ rate, 2. * (base @ rate), base @ base - facing[t] @ facing[t]
        assert b * b > 4. * a * c, f'triangle {t} cannot have its stored area again'
        roots = [(-b + sign * np.sqrt(b * b - 4. * a * c)) / (2. * a) for sign in (1., -1.)]
        good = [amount for amount in roots if 0. <= amount <= whole and normal(amount) @ facing[t] > 0.]
        assert good, f'triangle {t} cannot be set facing as stored by moving its chamfer corner toward the centre line'
        was = float(np.linalg.norm(mv[t, k]))
        amount = min(good, key=lambda q: abs(q - was))
        repairs.append(dict(triangle=t, corner=k, stored_corner_mm=[round(float(v), 6) for v in spot], moved_toward_the_centre_line_mm=dict(by_the_even_fade=round(was, 7), repaired=round(float(amount), 7)),
                            area_mm2=dict(stored=round(float(np.linalg.norm(facing[t]) / 2), 8), turned_over=round(float(np.linalg.norm(now[t]) / 2), 8), repaired=round(float(np.linalg.norm(normal(amount)) / 2), 8)),
                            turned_from_stored_deg=dict(turned_over=round(turn(facing[t], now[t]), 2), repaired=round(turn(facing[t], normal(amount)), 2)),
                            limit='moving only toward the centre line, this sliver cannot come nearer than 54 degrees to its stored facing'))
        out[np.all(corners == spot, axis=1)] = amount * inward
    raise AssertionError('triangles kept turning over')


def print_shift():
    """Where R22's export put the XIAO holder on the bed: the offsets that make its lowest corner the origin."""
    _, triangles = read_stl(PARTS['XIAO_Rod_Holder-assembly.stl']['source'])
    return -(triangles['v'].reshape(-1, 3).astype(float) @ PRINT_AXES.T).min(axis=0)


def tightened(triangles, lands, pose):
    """The same triangles with the spring lands pulled in. Corners that do not move keep their exact stored numbers."""
    out = triangles.copy()
    stored = triangles['v'].copy().reshape(-1, 3)                            # every corner as stored, one row each
    corners = stored.astype(float)
    place = (corners - print_shift()) @ PRINT_AXES if pose == 'print' else corners      # every corner in the assembly frame
    move, repairs = keep_facing(place, pull_in(place, lands), lands)
    if pose == 'print':
        move = move @ PRINT_AXES.T
    moved = np.any(move != 0., axis=1)
    stored[moved] = (corners[moved] + move[moved]).astype(np.float32)
    out['v'] = stored.reshape(-1, 3, 3)
    changed = moved.reshape(-1, 3).any(axis=1)
    assert changed.any() and not np.array_equal(out['v'], triangles['v']), 'no corner moved'
    a, b, c = (out['v'][changed, i].astype(float) for i in range(3))
    normal = np.cross(b - a, c - a)
    length = np.linalg.norm(normal, axis=1)
    fresh = out['normal'][changed]
    fresh[length > 0] = (normal[length > 0] / length[length > 0, None]).astype(np.float32)
    out['normal'][changed] = fresh
    return out, int(moved.sum()), int(changed.sum()), repairs


def facts(lands):
    rows = []
    for land in lands:
        rows.append(dict(name=land['name'], land_y_mm=list(land['y']), lead_in_chamfers_y_mm=[[land['y'][0] - LEAD, land['y'][0]], [land['y'][1], land['y'][1] + LEAD]],
                         relaxed_bore_mm=dict(before=round(2 * land['radius'], 3), after=round(2 * land['to'], 3)), radius_mm=dict(before=land['radius'], after=land['to']),
                         smaller_than_the_nominal_rod_by_mm=dict(before=round(ROD - 2 * land['radius'], 3), after=round(ROD - 2 * land['to'], 3)),
                         chamfer_rim_diameter_mm=dict(before=round(2 * (land['radius'] + LEAD), 3), after=round(2 * (land['radius'] + LEAD), 3)),
                         chamfer_deg_from_the_rod=dict(before=45.0, after=round(float(np.degrees(np.arctan2(LEAD + land['radius'] - land['to'], LEAD))), 1))))
    return rows


def export(out=OUT):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    written = {}
    for name, part in PARTS.items():
        assert digest(part['source']) == part['sha256'], f"{part['source'].name} is not the fitted mesh R102 was drawn on"
        header, triangles = read_stl(part['source'])
        new, corners, changed, repairs = tightened(triangles, part['lands'], part['pose'])
        write_stl(out / name, header, new)
        written[name] = dict(source=str(part['source'].relative_to(HARDWARE)), source_sha256=part['sha256'], sha256=digest(out / name), pose=part['pose'], triangles=int(len(new)),
                             triangles_changed=changed, corners_moved=corners, triangle_order='as the source file', triangles_set_facing_as_stored=repairs)
    report = dict(
        revision='R102', physical_fit_verified=False, sliced=False, nominal_rod_mm=ROD,
        xiao_holder=dict(files=['XIAO_Rod_Holder-assembly.stl', 'XIAO_Rod_Holder-SOURCE-REQUIRES-PREPARATION.stl'], spring_lands=facts(XIAO_LANDS),
                         print_pose=dict(axes=PRINT_AXES.tolist(), shift_mm=[round(float(v), 6) for v in print_shift()], reading='print = axes @ assembly + shift; R22\'s export, front face on the bed')),
        key_holder=dict(files=['key-carrier.stl', 'key-carrier-release.stl'], spring_lands=facts(KEY_LANDS),
                        release_copy='the same corners move by the same amounts in both files, so the bent catch still differs from the holder only at the catch'),
        not_changed=['the rod centre line (X = Z = 0)', 'every chamfer rim, both lead-in skirts, the key holder\'s 8.0 mm rear ring and 8.55 mm sleeve, the XIAO holder\'s 8.4 mm relief',
                     'each ring\'s outside, gap, width and root', 'everything that is not a rod ring'],
        written=written, source_sha256={'design102.py': digest(HERE / 'design102.py')})
    (out / 'grip102.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


if __name__ == '__main__':
    made = export()
    print(json.dumps(dict(written={k: dict(sha256=v['sha256'], triangles=v['triangles'], triangles_changed=v['triangles_changed'], corners_moved=v['corners_moved']) for k, v in made['written'].items()},
                          xiao=[(row['name'], row['relaxed_bore_mm']) for row in made['xiao_holder']['spring_lands']], key=[(row['name'], row['relaxed_bore_mm']) for row in made['key_holder']['spring_lands']]), indent=1), flush=True)
