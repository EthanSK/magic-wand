"""R109: two small replaceable parts. The lift-stop bar lets the touch paddle rise a little further
before it is caught, and the hinge-pin clip sits a little lower on the pin. Paddle, holder, pin, keys
and the OP1 board's place are not touched. Run this file to write
exports/models/Lift_Stop_Bar-assembly.stl, exports/Pin_Clip-assembly.stl and exports/design109.json,
each in the frame of the file it replaces (R105's bar, R108's clip). Not sliced, printed or fitted.

1. The bar. Fitted, the touch paddle still felt held down too tightly: close, but rigid, and wanting
   more wiggle room higher in its range. When the paddle is lifted, the sill of each of its two loops
   comes up under the bar and is caught there. This is R105's bar with its underside raised one layer
   (0.20) over each sill, and nothing else changed. Each sill travels 0.20 further before it meets the
   bar, which is about 0.45 mm more lift at the middle of the pad, both for the bar lying on the deck
   and for the bar pushed up against the ears. The sills, the loops and the click are the paddle's own
   and are as they were; the bar's top, its plan, its fork, barbs and grip are as they were, so it
   slides in, locks and sits on the deck as before.
2. The clip. Asked for: lower down on the pin for more grip, in preference to simply thicker. The pin
   stays where it is; the grip, its two ends and its underside sit 0.30 further on (toward the legs'
   tips), so the top edge is 0.32 inside the back of the holder. The seat round the waist, the stop
   and the solid middle are R108's, about the pin. The slots that free the legs come down with the
   grip, so the plastic over them is still 1.28 deep; that makes each leg 0.30 shorter and stiffer, so
   the mouth is 0.06 wider than R108's to keep the push, the pull and the stretch of the plastic about
   where R108 has them. R108 has not been tried yet: this is not a tighter clip. The legs' tips stay
   where R108 has them: 0.30 further forward they came within 0.5 mm of the touch board's plug.

Clip coordinates are R108's: about the pin's axis, y across the clip, z along it from the legs' tips
(-) to the grip (+). In the holder that z is level, pointing to the back; lower on the pin is forward.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import numpy as np

HERE = Path(__file__).resolve().parent
HARDWARE = HERE.parent
sys.path.insert(0, str(HARDWARE / 'carbon-rod-holders-r108-hinge-clip'))
import design108 as r108        # noqa: E402  (the parent clip; read, never changed)

mf = r108.mf
OUT = HERE / 'exports'
BAR, CLIP = 'Lift_Stop_Bar-assembly.stl', r108.CLIP
R105 = HARDWARE / 'carbon-rod-holders-r105-touch-clearance' / 'exports' / 'models'
BAR_PARENT_SHA = 'ad060a5b366f31c4813c6dcae4c933b071f59bf38bb77fb6e5876967d3c3401e'

# ------------------------------------------------------------------ 1. the bar
DECK_TOP = 11.12                 # the bar lies on the deck: its underside
BAR_TOP = 12.32                  # and its top where it passes the loops and the ears: 1.20 thick
BAR_RISE = 0.28                  # it can rise this far, to the roofs of the ears' slots (12.60)
SILL_X = (8.36, 10.33)           # each loop's sill, either side (click104.LOOP_X); its top is 10.60, 0.52 under the bar
RELIEF = 0.20                    # the underside is raised this much over each sill: one printed layer. The bar is 1.00 thick there
RELIEF_X = (7.85, 10.75)         # flat part of the relief. It covers the sill with the paddle 0.25 to either side and the bar 0.17 either
#                                  way along its slots, and ends inside the pocket the loop hangs in (7.50 to 10.95), so the bar bears on
#                                  the deck and under the ears exactly as before. Its two ends slope at 45 degrees so a sill cannot hook on one.
PIVOT = (42.9, 12.7)             # the pin's line in the holder: Y, Z
PAD_ARM = 33.929                 # from the pin to the middle of the pad
PRESS = 0.992 + 0.184            # a full click and its follow-through, degrees (click104)

# ------------------------------------------------------------------ 2. the clip
LOWER = 0.30                     # the grip sits this much further on the pin. Its top edge is then 0.32 inside the back of the holder
MOUTH = 0.78                     # half the mouth (R108: 0.75): each leg springs out 0.17 over the waist, on a leg 0.30 shorter
MOVED = ('SHOULDER', 'TOP', 'TAPER_TOP', 'POCKET_TOP')           # the grip, the legs' roots and the two slots come down together; the seat,
#                                  the stop and the mouth's corners stay about the pin, and so do the tips (see the plug, above)


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


# ------------------------------------------------------------------ the bar
def relief():
    """What is taken from the bar's underside over the two sills (assembly frame)."""
    (x0, x1), z, d = RELIEF_X, DECK_TOP, RELIEF
    outline = mf.CrossSection([[(x0 - d - .3, z - .3), (x1 + d + .3, z - .3), (x1, z + d), (x0, z + d)]])
    one = mf.Manifold.extrude(outline, 6.).transform([[1, 0, 0, 0], [0, 0, -1, 32.4], [0, 1, 0, 0]])          # carried across the bar, Y 26.4 to 32.4
    return one + one.mirror((1., 0., 0.))


def bar(parent):
    low = np.array(parent.bounding_box())
    assert abs(low[2] - DECK_TOP) < 1e-3 and abs(low[1] - 27.30) < .02, low           # R105's bar, lying on the deck
    shape = parent - relief()
    pieces = shape.decompose()
    assert shape.status() == mf.Error.NoError and len(pieces) == 1
    return shape


def turn(shape, degrees):
    """About the pin's line. Positive lowers the front: a press."""
    return shape.translate((0., -PIVOT[0], -PIVOT[1])).rotate((float(degrees), 0., 0.)).translate((0., PIVOT[0], PIVOT[1]))


def box(x0, x1, y0, y1, z0, z1):
    return mf.Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))


def free_lift(loops, stop):
    """Lift at the middle of the pad when a sill first meets the bar: bar on the deck, and bar up against the ears."""
    out = []
    for rise in (0., BAR_RISE):
        held = stop.translate((0., 0., rise))
        lo, hi = 0., 8.
        assert (turn(loops, -hi) ^ held).volume() > 1e-3, 'the bar no longer catches the loops'
        for _ in range(14):
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if (turn(loops, -mid) ^ held).volume() > 1e-5 else (mid, hi)
        out.append(dict(deg=round(hi, 3), at_pad_middle_mm=round(PAD_ARM * float(np.sin(np.radians(hi))), 3)))
    return out


def bar_numbers(parent, shape):
    paddle = r108.load(R105 / 'Touch_Paddle-assembly.stl')
    loops = paddle ^ box(-11, 11, 25.8, 33.2, 7, 14.8)
    near = paddle ^ box(-16, 16, 22, 36, 8, 20)
    gap = lambda a, c: round(float(a.min_gap(c, 4.)), 3)
    pressed = turn(near, PRESS)
    zone = box(RELIEF_X[0], RELIEF_X[1], 26., 33., DECK_TOP - 1, BAR_TOP + 1)
    was, now = free_lift(loops, parent), free_lift(loops, shape)
    caught = lambda stop: round(float((turn(loops, -8.) ^ stop.translate((0., 0., BAR_RISE))).volume()), 3)
    return dict(
        relief=dict(depth_mm=RELIEF, flat_x_mm=[list(RELIEF_X), [-RELIEF_X[1], -RELIEF_X[0]]], ends='45 degrees', bar_thick_there_mm=round(float((shape ^ zone).bounding_box()[5] - (shape ^ zone).bounding_box()[2]), 3),
                    removed_mm3=round(float(parent.volume() - shape.volume()), 3), each_sill_x_mm=list(SILL_X)),
        free_lift=dict(r105=was, r109=now, gain_at_pad_middle_mm=[round(n['at_pad_middle_mm'] - w['at_pad_middle_mm'], 3) for w, n in zip(was, now)], order='bar on the deck, bar up against the ears'),
        bar_to_paddle_mm=dict(at_rest_bar_on_deck=dict(r105=gap(parent, near), r109=gap(shape, near)),
                              full_press_bar_up=dict(r105=gap(parent.translate((0., 0., BAR_RISE)), pressed), r109=gap(shape.translate((0., 0., BAR_RISE)), pressed))),
        loops_still_caught_mm3=dict(r105=caught(parent), r109=caught(shape), note='what a loop lifted 8 degrees would have to pass through'),
        unchanged='top, plan, fork, barbs, grip, the thin middle under the plug, and every face that bears on the deck or under the ears',
        printed='flat, underside on the bed as before. Each relief is one layer high and 2.9 mm long: the second layer bridges it, along the bar')


# ------------------------------------------------------------------ the clip
def clip_outline():
    """R108's own outline, drawn with the outside and the slots LOWER further on and the mouth at MOUTH. R108's module is put back as it was."""
    lowered = {name: getattr(r108, name) - LOWER for name in MOVED}
    lowered['MOUTH'] = MOUTH
    kept = {name: getattr(r108, name) for name in lowered}
    try:
        for name, value in lowered.items():
            setattr(r108, name, value)
        outline = r108.section()
    finally:
        for name, value in kept.items():
            setattr(r108, name, value)
    assert len(outline.to_polygons()) == 1
    return outline


def pin_clip():
    """In R108's file frame: the pin's axis has not moved."""
    t = r108.T
    return mf.Manifold.extrude(clip_outline(), t).transform([[0, 0, 1, -t / 2], [1, 0, 0, r108.AXIS], [0, 1, 0, r108.PIN_Z]])


def clip_numbers(new, parent):
    """R108's own measurements (check108.py), on this clip beside R108's recorded figures. Stiffness and friction are assumed there."""
    out = dict(lower_on_the_pin_mm=LOWER, mouth_mm=2 * MOUTH, r108_mouth_mm=2 * r108.MOUTH, leg_opening_to_pass_mm=round(r108.WAIST_R - MOUTH, 3),
               box_mm=[round(float(v), 3) for v in new.bounding_box()], r108_box_mm=[round(float(v), 3) for v in parent.bounding_box()],
               top_edge_inside_the_back_of_the_holder_mm=round(47.05 - (r108.PIN_Z + r108.TOP - LOWER + 26.63), 3),
               about_the_pin_mm=dict(tips_z=round(r108.TIP - (LOWER if 'TIP' in MOVED else 0.), 3), shoulder_z=round(r108.SHOULDER - LOWER, 3), top_z=round(r108.TOP - LOWER, 3), slot_top_z=round(r108.POCKET_TOP - LOWER, 3),
                                     left_over_each_slot=round(r108.TOP - r108.POCKET_TOP, 3), middle_stop_z=round(r108.WAIST_R + r108.OVER, 3)))
    try:
        import check108 as c108
        was = json.loads((r108.OUT / 'clip108.json').read_text())['clips']['r108']
        _, now = c108.mechanics(new)
        brief = lambda m: dict(middle_depth_mm=m['section_mm']['middle_depth'], over_each_slot_mm=m['section_mm']['least_depth_over_the_cut'], thinnest_anywhere_mm=m['section_mm']['thinnest_anywhere'],
                               travel_before_the_mouth_holds_mm=m['catch_mm']['travel_before_the_mouth_holds'], travel_before_the_middle_stops_mm=m['catch_mm']['travel_before_the_middle_stops'],
                               leg_stiffness_n_per_mm=m['spring']['leg_stiffness_n_per_mm'], pull_to_remove_n=m['spring']['pull_to_remove_n'], push_to_fit_n=m['spring']['push_to_fit_n'],
                               stretch_as_the_waist_passes_percent={k: v['percent'] for k, v in m['spring']['strain_as_the_waist_passes'].items()},
                               where_yz={k: v['at_yz'] for k, v in m['spring']['strain_as_the_waist_passes'].items()})
        out['model'] = dict(r108=brief(was), r109=brief(now), assumed=dict(stiffness_mpa=c108.E, friction=c108.MU))
        c108.TRAVEL = (-4.3, 1.05)                         # the paddle now lifts to about 3.9 degrees
        travel = dict(r82=(was['catch_mm']['travel_before_the_mouth_holds'], was['catch_mm']['travel_before_the_middle_stops']),
                      r108=(now['catch_mm']['travel_before_the_mouth_holds'], now['catch_mm']['travel_before_the_middle_stops']))
        fitted = c108.installed(new, parent, travel)       # its labels are one revision behind here: 'r82' is R108's clip, 'r108' is this one
        out['in_the_holder'] = dict(r108=fitted['clips']['r82'], r109=fitted['clips']['r108'])
    except Exception as err:                               # a missing older module on this runner: the parts are written all the same
        out['not_measured_here'] = repr(err)[:300]
    return out


def export():
    (OUT / 'models').mkdir(parents=True, exist_ok=True)
    assert digest(R105 / BAR) == BAR_PARENT_SHA
    old_bar, old_clip = r108.load(R105 / BAR), r108.load(r108.OUT / CLIP)
    new_bar, new_clip = bar(old_bar), pin_clip()
    assert new_clip.status() == mf.Error.NoError and len(new_clip.decompose()) == 1
    r108.save(OUT / 'models' / BAR, new_bar)
    r108.save(OUT / CLIP, new_clip)
    report = dict(revision='R109', physical_fit_verified=False, sliced=False,
                  written={'models/' + BAR: dict(sha256=digest(OUT / 'models' / BAR), volume_mm3=round(float(new_bar.volume()), 2), parent='R105 ' + BAR_PARENT_SHA),
                           CLIP: dict(sha256=digest(OUT / CLIP), volume_mm3=round(float(new_clip.volume()), 2), parent='R108 ' + digest(r108.OUT / CLIP))},
                  not_changed='Touch_Paddle (R105), key carrier (R106), Hinge_Pin (R61), the OP1 board seat and posts, keys',
                  bar=bar_numbers(old_bar, new_bar), clip=clip_numbers(new_clip, old_clip), source_sha256={'design109.py': digest(Path(__file__)), 'design108.py': digest(Path(r108.__file__))})
    (OUT / 'design109.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


if __name__ == '__main__':
    made = export()
    for key in ('written', 'bar', 'clip'):
        print(key, json.dumps(made[key]), flush=True)
