"""R107 XIAO keeper: one piece, no catch, and a broad smooth strap that the top wires go under.
Keeper only: the R102 holder is not touched. Run this file to export the keeper and write
exports/manifest107.json; then check107.py. Not sliced, printed or fitted.

Ethan: "We don't need the center catch going in ... The clipping thing doesn't really work anyway.
It doesn't clip on to the shell ... I think it's just too, like fragile to print perfectly and also
in real life anyway." And what does work for him: "I'm putting the wires coming out of the top of
the Seeed Studio board side. They're coming up ... and then I'm clipping and I'm going under the
clip ... It takes some force, but that upwards force actually really very well keeps it attached,
much better than any clip would have ... it's obviously not designed around this idea. So maybe
design it deliberately around this idea."

So the keeper is drawn round that:

1. The strap. A flat bar right across, just behind the board's end (it is not over the board or
   its shield), 3.7 mm broad and 1.0 mm thick over the wires. Its underside is 0.90 mm above the
   board's top face over the middle 11.8 mm, then slopes down to the two sides. The wires leave
   the board's top, come down the 2.6 mm between the board's end and the strap, and pass under
   it. Nothing of the holder is under the strap except the low ramp on the centre line, so the
   wires are bent down, not pinched, and it is their own spring that pushes the keeper up against
   the two groove roofs. The strap's front and rear lower edges are rounded, so it rides over the
   wires going in and nothing sharp bears on them.

2. No catch. The spring tongue, its tooth, the deeper land and the nail tab are gone, and so is
   the low strap behind the holder (the wires went over that one). What holds the keeper is the
   wires' push and R101's two sprung rails in the grooves, which are kept as they were.

3. A stop that is not the thin ear tips. A small block under each ear's root meets the holder's
   near face when the keeper is home, 0.05 mm past the drawn seat; the ears' noses then still have
   0.15 mm to the grooves' closed ends.

4. Something to pull. The same block runs back under each shoulder with a lip across its rear,
   so each side tab is 2.6 mm deep to pinch, with a nail edge behind it. Pulling straight back
   takes it out: there is nothing to unlatch.

The two ears with their rails and crowns, and the tips of the two corner paws, are cut from the
R101 keeper as it is. The rest of each paw is redrawn to the same size, with a rounded corner where
it meets the strap.

Not known: how stiff Ethan's nine leads are, how high they stand, and so how hard they push.
STRAP_LAYERS is the one number to change if the printed strap is too easy or too hard on them.

Coordinates as R17 to R101: X across the board, +Y toward USB, +Z above the board, mm. The
installed keeper sits 3.30 mm higher (R84).
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

import design101 as r101

mf, h, r83 = r101.mf, r101.h, r101.r83
HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
KEEPER, LIFT = r101.KEEPER, r101.LIFT
R101_KEEPER = HERE.parent / 'carbon-rod-holders-r101-flex-keeper' / 'exports' / f'{KEEPER}-assembly.stl'
R101_KEEPER_SHA = 'd8979b471d6f464f1a375cc6def347bf17fe32b6a369e27b577eec2c155fc535'
R102_HOLDER = HERE.parent / 'carbon-rod-holders-r102-rod-grip' / 'exports' / 'XIAO_Rod_Holder-assembly.stl'
ROUND_JOIN = mf.JoinType.Round
F = lambda v: float(np.float32(v))          # a number as the R101 mesh stores it, so new faces lie exactly on its faces

PLATE = (F(10.35), F(11.95))     # the keeper's plate, as R17 to R101; its top face is the face on the print bed
LAYER = 0.20
BOARD_TOP = 10.05
HOLDER_NEAR_Y = r101.MOUTH_Y     # -5.0: the holder's near face, where the grooves start

# ------------------------------------------------------------------ the two ears, from R101
EAR_FROM = 10.20                 # everything of the R101 keeper outside this, at plate height, is kept as it is: ear, sprung rail, crown, shoulder

# ------------------------------------------------------------------ 1. the strap the wires go under
# Ethan: "that upwards force actually really very well keeps it attached". The strap is where that push is taken.
STRAP_Y = (F(-5.0), F(-1.3))     # from the holder's near face to 2.6 mm behind the board's end (Y 1.30)
STRAP_LAYERS = 5                 # the strap's thickness over the wires, in print layers from the bed face: 1.0 mm
UNDER = PLATE[1] - STRAP_LAYERS * LAYER      # 10.95: its underside, 0.90 above the board's top. R101's tongue was at 10.75 but bent up under the wires
CHANNEL_HALF = 5.90              # the underside is level out to here: 11.8 mm, for nine leads side by side with room over
CHEEK = 6.50                     # and has sloped down to the sides' own underside by here
LEAD_FRONT = (1.00, 0.70)        # the lower front edge is rounded this far back and this far up: it meets the wires first on the way in
LEAD_REAR = (0.70, 0.60)         # the lower rear edge, where the wires leave
# ------------------------------------------------------------------ the corner paws, as R17 to R101
PAW_X, PAW_Y = (6.80, 9.40), (-3.00, 3.00)
TIP_FROM = 2.00                  # in front of this each paw is the R101 mesh itself, so what lies over the board's corners is what was checked before
ROUND = 0.30                     # every plan corner, as R18
FILLET = 0.80                    # where each paw meets the strap, and where the strap meets each shoulder
# ------------------------------------------------------------------ 3 and 4. the stop and the grip under each shoulder
BLOCK_Z = PLATE[0] - 5 * LAYER   # 9.35: the block's underside, 1.0 below the plate
STOP_Y = HOLDER_NEAR_Y - 0.05    # -5.05: its front face. The holder's near face is at -5.00
BLOCK_X = (EAR_FROM, 11.40)      # under the ear's rigid part only: R101's rail (X 12.1 out) and its slit are not tied down
GRIP_Y = (-8.00, -7.25)          # the lip across the rear, behind the end of the rail's slit (-6.90)


def _sq(x0, x1, y0, y1):
    return mf.CrossSection.square((x1 - x0, y1 - y0)).translate((x0, y0))


def _along_x(section, x0, x1):
    """A (Y, Z) outline carried from x0 to x1."""
    return mf.Manifold.extrude(section, x1 - x0).transform([[0, 0, 1, x0], [1, 0, 0, 0], [0, 1, 0, 0]])


def ears(old=None):
    """Both ears of the R101 keeper, with their sprung rails, crowns and shoulders, and the tips of its two paws,
    untouched. The cut plane under them is the plate's own underside, so the old low strap is left behind."""
    old = old or h.h22.read(R101_KEEPER)
    side = h.box(EAR_FROM, 14., -9., 4., PLATE[0], 12.5) + h.box(PAW_X[0] - .15, PAW_X[1] + .15, TIP_FROM - .10, 4., PLATE[0], 12.5)
    return old ^ (side + side.mirror((1, 0, 0)))


def plan():
    """The new middle in plan: the strap right across, the two paws, and the rounded corners between."""
    y0, y1 = STRAP_Y
    parts = [_sq(-10.9, 10.9, y0, y1)]
    for s in (1., -1.):
        flip = lambda a, b: tuple(sorted((s * a, s * b)))
        parts.append(_sq(*flip(*PAW_X), *PAW_Y))
        # Ethan's wires pass between the paws: the corner where a paw meets the strap is a 0.8 mm round, not a notch.
        cx = PAW_X[0] - FILLET
        parts.append(_sq(*flip(cx, PAW_X[0] + .05), y1 - .05, y1 + FILLET) - mf.CrossSection.circle(FILLET, 64).translate((s * cx, y1 + FILLET)))
        # The side tabs are what is pulled: the corner where each joins the strap is rounded the same.
        cx = EAR_FROM - FILLET
        parts.append(_sq(*flip(cx, EAR_FROM + .2), y0 - FILLET, y0 + .05) - mf.CrossSection.circle(FILLET, 64).translate((s * cx, y0 - FILLET)))
    outline = mf.CrossSection.batch_boolean(parts, mf.OpType.Add)
    outline = outline.offset(ROUND, ROUND_JOIN, 2., 32).offset(-2 * ROUND, ROUND_JOIN, 2., 32).offset(ROUND, ROUND_JOIN, 2., 32)
    outline = outline ^ _sq(-EAR_FROM - .10, EAR_FROM + .10, -9., 4.)
    return outline - _sq(PAW_X[0] - .30, PAW_X[1] + .30, TIP_FROM, 4.) - _sq(-PAW_X[1] - .30, -PAW_X[0] + .30, TIP_FROM, 4.)     # the paws' tips are R101's own


def underside():
    """The strap's underside from its rear face to its front face, (Y, Z): rounded up at both edges, level between."""
    (y0, y1), (ar, hr), (af, hf) = STRAP_Y, LEAD_REAR, LEAD_FRONT
    t = np.linspace(0., np.pi / 2, 9)
    rear = [(y0 + ar - ar * np.cos(a), UNDER + hr - hr * np.sin(a)) for a in t]
    front = [(y1 - af + af * np.sin(a), UNDER + hf - hf * np.cos(a)) for a in t]
    return [(y0 - .01, UNDER + hr)] + rear + front + [(y1 + .01, UNDER + hf)]


def channel():
    """What is taken from under the strap: the room for the wires. Level between the cheeks, and each cheek
    a straight slope from the level part down to the side's own underside."""
    top = underside()
    low = PLATE[0] - 1.0
    middle = mf.CrossSection([[(top[0][0], low), (top[-1][0], low)] + top[::-1]])
    assert middle.area() > 1., 'the channel section is inside out'
    cut = [_along_x(middle, -CHANNEL_HALF, CHANNEL_HALF)]
    for (ya, za), (yb, zb) in zip(top, top[1:]):
        if yb - ya < 1e-6:
            continue
        inner = mf.CrossSection([[(ya, low), (yb, low), (yb, zb), (ya, za)]])
        outer = mf.CrossSection([[(ya, low), (yb, low), (yb, PLATE[0] - .001), (ya, PLATE[0] - .001)]])
        wedge = mf.Manifold.batch_hull([_along_x(inner, CHANNEL_HALF - .01, CHANNEL_HALF), _along_x(outer, CHEEK, CHEEK + .01)])
        cut += [wedge, wedge.mirror((1, 0, 0))]
    return mf.Manifold.batch_boolean(cut, mf.OpType.Add)


def blocks():
    """Under each shoulder: a stop that meets the holder's near face, carried back as a grip with a lip across
    its rear. Ethan needs it to come out easily for service and not to be pushed in too far."""
    top = PLATE[0] + .05
    one = h.box(*BLOCK_X, GRIP_Y[0], STOP_Y, BLOCK_Z, top) + h.box(EAR_FROM, r101.EAR_OUT, *GRIP_Y, BLOCK_Z, top)
    return one + one.mirror((1, 0, 0))


def keeper(old=None):
    middle = mf.Manifold.extrude(plan(), PLATE[1] - PLATE[0]).translate((0., 0., PLATE[0])) - channel()
    shape = (ears(old) + middle + blocks()).simplify(.0001)
    pieces = sorted(shape.decompose(), key=lambda s: -abs(s.volume()))
    assert shape.status() == mf.Error.NoError and all(abs(s.volume()) < 1e-4 for s in pieces[1:]), [round(abs(float(s.volume())), 4) for s in pieces]
    return pieces[0]


def holder():
    """The R102 holder, unchanged, brought down into this file's frame (it is exported 3.30 mm higher)."""
    return h.h22.read(R102_HOLDER).translate((0., 0., -LIFT))


def export(out=OUT):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    assert digest(R101_KEEPER) == R101_KEEPER_SHA, 'the R101 keeper mesh is not the one the ears are taken from'
    made = h.h22.export_new(KEEPER, keeper(), out)
    manifest = dict(
        revision='R107', part=KEEPER, physical_fit_verified=False, sliced=False,
        files=dict(assembly=f'{KEEPER}-assembly.stl', print_pose=f'{KEEPER}-SOURCE-REQUIRES-PREPARATION.stl'),
        frames=dict(assembly_file='the R17 to R101 frame, as the R101 keeper file: X across the board, +Y toward USB, +Z above the board',
                    installed_offset_mm=[0., 0., LIFT], installed_note='R84 and later holders carry the board and keeper 3.30 mm higher: add this to the assembly file',
                    print_pose='top face on the bed, as R25, R83 and R101', print_to_assembly=made['print_to_assembly']),
        record=made, built_from=dict(r101_keeper_sha256=R101_KEEPER_SHA, fits_r102_holder_sha256=digest(R102_HOLDER), holder_changed=False),
        source_sha256={name: digest(HERE / name) for name in ('design107.py',)})
    (out / 'manifest107.json').write_text(json.dumps(manifest, indent=2) + '\n')
    return manifest


if __name__ == '__main__':
    record = export()
    print(json.dumps(dict(files=record['files'], volume_mm3=round(record['record']['volume_mm3'], 2), box_mm=np.round(record['record']['bounds_mm'], 3).tolist(),
                          print_height_mm=round(record['record']['print_height_mm'], 3), assembly_sha256=record['record']['assembly_stl_sha256'], print_sha256=record['record']['stl_sha256'],
                          holder_sha256=record['built_from']['fits_r102_holder_sha256']), indent=1), flush=True)
