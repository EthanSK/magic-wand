"""R106. A push fit for the four underside sockets on the R105 carrier.

Ethan wants a slight push to seat the black sockets and a secure fit during
repeated presses. The moulded collars should grip independently of the metal
contacts. This script writes the carrier and the geometry report. See fit.json
for the independent slice review. No physical socket measurements yet.

In the guide, each 2.90 mm collar has at least 0.11 mm radial clearance
at the reference section of its R105 hole. A tapered rib can yield locally
without closing the solder pocket or shrinking the whole opening.

What R106 adds: thin ribs running up the hole's wall, each ending 0.05 to 0.06 mm inside the collar's
own surface. A rib is a narrow wedge, so it gives where a full ring would bind: that is the
"spongy" edge, in a shape this printer can make. The inner collar gets four, two each side, a little
above and below its middle, so they centre it as well as grip it. The outer collar gets two, on the
side facing the inner collar only: its other side is the pocket for the solder tab and its wire, and
is left open. Each rib starts with a 45 degree lead-in at the underside of the plate, and the
collar only meets it in about the last 0.7 mm of the socket's straight push up, after the sideways
part of its way in is over. Above the collar's straight band the holes are as they were, so the switch's pins
go down through them as before.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design100 as r100

b, mf, r95 = r100.b, r100.mf, r100.r95
HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
SOURCE = HERE.parent / 'carbon-rod-holders-r105-touch-clearance' / 'exports' / 'key-carrier.stl'
SOURCE_SHA = 'cacc2c90edec1e69e9c95c24a57a23f2045891447432c391c084d89a6fd48800'
SOCKET = HERE.parent / 'carbon-rod-holders-r22-integrated-guard' / 'exports' / 'guide' / 'choc_hotswap_socket.stl'      # the guide's illustrative socket

# ------------------------------------------------------------------ the sockets, as the R105 guide seats them
SOCKETS = {0: ((-21.0, 0.0), False), 2: ((21.0, 0.0), False), 3: ((-21.0, 17.95), True), 4: ((21.0, 17.95), False)}    # key: (where, turned half round). 2 is D6
SEAT_Z = 8.87
COLLARS = dict(inner=(0.00616, 5.92394), outer=(5.00616, 3.72394))       # each collar's axis in the socket's own frame (GPT-6.3 Astra, on the mesh)
COLLAR_R, BAND = 1.45, (7.40, 8.10)                                      # 2.90 across where it is straight; above 8.10 it tapers to its top at 8.65

# ------------------------------------------------------------------ the ribs
# Ethan: "pushed in a bit with some force". Each rib's tip is this far inside the collar's surface. Less on the outer collar,
# which is pushed from one side only.
GRIP = dict(inner=0.06, outer=0.05)
TIP = 0.08                       # the wedge's point is this far inside the tip circle, which leaves a tip about 0.2 mm wide
SIDES = (20.0, -20.0)            # each rib is this many degrees above or below the middle of the hole's side. The holder prints hinge end
#                                  down, so these two sides are upright walls in the print and each rib's underside is a 45 degree slope
RIB_TOP = 8.12                   # just past the top of the collar's straight band
LEAD = 0.20                      # the 45 degree lead-in at the foot of each rib
ROOT = 0.35                      # how far a rib is carried into the wall behind it
FAR = 0.75                       # no rib where the wall is further than this from the collar: that side is open on purpose


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def axis(key, which):
    (ox, oy), turned = SOCKETS[key]
    x, y = COLLARS[which]
    return (ox - x, oy - y) if turned else (ox + x, oy + y)


def wall(section, c, deg):
    """From a collar's axis out along one direction to the first plastic (mm), on a level cut."""
    local = section.translate((-c[0], -c[1])).rotate(-deg)
    ray = mf.CrossSection.square((3.0, 0.04)).translate((0.2, -0.02))
    hits = [float(p.bounds()[0]) for p in (local ^ ray).decompose() if p.area() > 1e-6]
    return min(hits) if hits else None


def underside(part, c, deg, r):
    """The plate's underside just behind the hole's wall on that direction."""
    x, y = c[0] + r * np.cos(np.radians(deg)), c[1] + r * np.sin(np.radians(deg))
    for piece in (part ^ b.box(x - .03, x + .03, y - .03, y + .03, 6.6, 8.6)).decompose():
        box = piece.bounding_box()
        if box[2] < 7.9 < box[5]:
            return float(box[2])
    return None


def rib(c, deg, tip_r, reach, foot):
    """One rib: a 90 degree wedge pointing at the collar from the hole's side, its two faces at 45 degrees to the print's
    layers, cut back to the tip circle and given its lead-in."""
    turn = np.radians(deg)
    ax, ay = c[0] + (tip_r - TIP) * np.cos(turn), c[1] + (tip_r - TIP) * np.sin(turn)
    k = (reach + ROOT - (tip_r - TIP)) * 1.2 + 0.5
    if np.cos(turn) > 0:
        wedge = [(ax, ay), (ax + k, ay - k), (ax + k, ay + k)]
    else:
        wedge = [(ax, ay), (ax - k, ay + k), (ax - k, ay - k)]
    plan = mf.CrossSection([wedge]) ^ mf.CrossSection.circle(reach + ROOT, 96).translate((c[0], c[1]))
    solid = mf.Manifold.extrude(plan, RIB_TOP - foot - 0.02).translate((0., 0., foot + 0.02))
    core = mf.Manifold.cylinder(3.0, tip_r, tip_r, 96).translate((c[0], c[1], 6.5))
    lead = mf.Manifold.cylinder(LEAD + 0.05, tip_r + LEAD + 0.05, tip_r, 96).translate((c[0], c[1], foot - 0.05))
    return solid - core - lead


def build(body):
    level = body.slice(7.90)
    ribs, rows = [], []
    for key in SOCKETS:
        inner, outer = axis(key, 'inner'), axis(key, 'outer')
        part = body ^ b.box(min(inner[0], outer[0]) - 4, max(inner[0], outer[0]) + 4, min(inner[1], outer[1]) - 4, max(inner[1], outer[1]) + 4, 6.0, 9.2)
        toward_inner = 0.0 if inner[0] > outer[0] else 180.0
        for which, c, middles in (('inner', inner, (0.0, 180.0)), ('outer', outer, (toward_inner,))):
            for middle in middles:
                for side in SIDES:
                    deg = (middle + side) % 360.0
                    reach = wall(level, c, deg)
                    foot = underside(part, c, deg, reach + 0.20) if reach is not None else None
                    row = dict(socket=key, collar=which, at_deg=deg, clear_before_mm=None if reach is None else round(reach - COLLAR_R, 3), plate_underside_z=None if foot is None else round(foot, 3))
                    if reach is None or reach - COLLAR_R > FAR or foot is None or not 7.30 < foot < 7.60:
                        rows.append(dict(row, made=False))
                        continue
                    shape = rib(c, deg, COLLAR_R - GRIP[which], reach, foot)
                    ribs.append(shape)
                    rows.append(dict(row, made=True, tip_inside_collar_mm=GRIP[which], rib_mm3=round(float((shape - body).volume()), 4)))
    return b.union(ribs), rows


def export():
    OUT.mkdir(parents=True, exist_ok=True)
    assert digest(SOURCE) == SOURCE_SHA, 'the R105 holder is not the one R106 was drawn on'
    body = b.load(SOURCE)
    ribs, rows = build(body)
    new = body + ribs
    pieces = sorted(new.decompose(), key=lambda s: -abs(s.volume()))
    assert all(abs(s.volume()) < 1e-3 for s in pieces[1:]), [round(float(s.volume()), 4) for s in pieces[1:6]]
    new = pieces[0]
    path = OUT / 'key-carrier.stl'
    r95.save_carrier(path, new)
    after = new.slice(7.95)
    for row in rows:
        if row['made']:
            row['clear_after_mm'] = round(wall(after, axis(row['socket'], row['collar']), row['at_deg']) - COLLAR_R, 3)
    collars = {}
    for key in SOCKETS:
        for which in COLLARS:
            c = axis(key, which)
            band = lambda r: mf.Manifold.cylinder(BAND[1] - BAND[0], r, r, 96).translate((c[0], c[1], BAND[0]))
            collars['%d %s' % (key, which)] = dict(ribs=sum(1 for r in rows if r['made'] and r['socket'] == key and r['collar'] == which),
                                                   collar_band_into_holder_mm3=round(float((band(COLLAR_R) ^ new).volume()), 4),
                                                   deeper_than_meant_mm3=round(float((band(COLLAR_R - max(GRIP.values()) - 0.012) ^ new).volume()), 5))
    try:                                                 # the guide's socket, seated: the ribs must meet its two collars and nothing else of it
        raw = b.load(SOCKET)
        seated = {}
        for key, ((ox, oy), turned) in SOCKETS.items():
            posed = (raw.rotate((0., 0., 180.)) if turned else raw).translate((ox, oy, SEAT_Z))
            both = b.union([mf.Manifold.cylinder(2.0, COLLAR_R + 0.02, COLLAR_R + 0.02, 96).translate((*axis(key, which), 7.0)) for which in COLLARS])
            seated[str(key)] = dict(ribs_into_socket_mm3=round(float((ribs ^ posed).volume()), 4), ribs_into_anything_but_its_collars_mm3=round(float((ribs ^ (posed - both)).volume()), 5))
    except Exception as error:                           # the illustrative mesh is not always a clean solid
        seated = dict(not_checked=str(error)[:120])
    report = dict(
        revision='R106', candidate=True, physical_fit_verified=False, sliced=False, socket_sizes_measured=False,
        source=dict(file='carbon-rod-holders-r105-touch-clearance/exports/key-carrier.stl', sha256=SOURCE_SHA),
        written={path.name: dict(sha256=digest(path), volume_mm3=round(float(new.volume()), 2), added_mm3=round(float(new.volume() - body.volume()), 3))},
        target=dict(collar_radius_mm=COLLAR_R, collar_straight_band_z_mm=list(BAND), rib_tip_inside_collar_mm=GRIP, rib_tip_about_mm_wide=0.2, rib_top_z_mm=RIB_TOP, lead_in_mm=LEAD,
                    rib_directions='each collar side at +-20 degrees from the X axis through the collar; inner collar both sides, outer collar the side facing the inner collar',
                    axes='the ribs squeeze across X (side to side of the holder) and steady the collar along Y; the socket still goes straight up Z for its last 1.25 mm',
                    contact='rib tips on the two black plastic collars only; no change to the holes above Z 8.12, to the plate underside, the tab pockets or the terminals',
                    print_pose='hinge end down (print-up is -Y): every rib is on an upright side of its hole, with a 45 degree underside'),
        ribs=rows, collars=collars, seated_guide_socket=seated,
        to_try_by_hand=['each socket goes home with a firm push and no tool, and sits flat under the plate', 'a seated socket does not drop when the holder is shaken or tapped with no switch in',
                        'each switch still plugs in and reads with the socket seated', 'with the switch out, the socket can be pulled straight out by its plastic housing without loading the wires or contacts',
                        'D6 stays seated through repeated presses without tape', 'no rib is left as a loose shaving in a socket contact'],
        source_sha256={'design106.py': digest(Path(__file__))})
    (OUT / 'design106.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


if __name__ == '__main__':
    made = export()
    print('written', made['written'], flush=True)
    for row in made['ribs']:
        print(row, flush=True)
    print('collars', made['collars'], flush=True)
    print('socket', made['seated_guide_socket'], flush=True)
