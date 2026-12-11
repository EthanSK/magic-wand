"""R101 XIAO keeper: the R83 sliding keeper with sprung outer rails on its two ears and a
catch that drops in sooner and holds through more lift. Keeper only: the R99 holder is not
touched. Run this file to export the keeper and write exports/manifest101.json; then
check101.py. Nothing here has been sliced, printed or fitted.

Ethan: "It would be nice if the thing that clips into the [XIAO] holder had a bit more, like,
I don't know, bendy, outwards friction on the clips, because right now it falls out, I
think." Then: "It doesn't even clip onto the holder thing like it's meant to because it
bends up" and "It needs a bit of redesign, I dunno."

What is known is only what the two models say (measured on the meshes by GPT-6.2 Astra):
the ears are rigid and 0.20 mm clear of the groove walls, so nothing but the centre catch
holds the keeper in; that catch overlaps its stop by 0.26 mm, the ears can rise 0.20 mm in
their grooves, and the tooth only drops behind the stop in the last 0.19 mm of travel.
Which of these, if any, is what Ethan sees on his printed keeper is not known.

Three local changes, all inside the R83 outline except two small crowns inside the grooves:

1. Sprung rails (Ethan's "bendy, outwards friction on the clips"). A slit along each ear
   leaves its outer 0.9 mm as a rail rooted behind the holder and free at the front. A low
   rounded crown on the rail stands 0.10 mm past the groove wall, so each rail is bent in
   by that much and presses outward. It is friction, not a second lock; it works from the
   last 3.4 mm of travel on, so a keeper that is not fully home is held too. It pushes
   sideways only: nothing is added that lifts the keeper or presses on the board.

2. The tooth's rear face is 0.25 mm further forward. The tooth can only drop when the whole
   of it has passed the stop; any part still on the crest holds the tongue up. Now it drops
   0.44 mm before home instead of 0.19, and a keeper held that much short is latched with
   its tongue relaxed, not left bent up on the crest. The cost is said plainly: the keeper
   can come back 0.44 mm before the stop, where it was 0.19. The rails hold it home.

3. A land on the tooth's tip side, one print layer (0.2 mm) deeper. The tongue bends from
   its root, so its tip side is already higher when the tooth clears the crest: the land
   costs no extra bend. If the whole keeper sits high in its grooves and the shallow rear
   face slips over the stop, the land is still below the crest and stops the keeper 0.94 mm
   back. It does not help if only the tongue is pushed up while the ears stay down.
   The tooth's own underside is drawn on its print layer (9.75, where R83's 9.80 is taken
   to print already), so tooth and land slice as drawn: 11 and 12 layers from the bed face.

Not changed: the paws over the board's corners, the tongue (8.2 x 2.0 x 1.2 mm), the
tooth's bite as it prints, the nail tab, the open 13 mm over the wires, the open right band, the strap
between the sides (its two hidden ends are 1.6 mm shorter, under the rails' roots), the ear
thickness and the height the keeper sits at (R84: 3.30 mm above this file's frame).

Coordinates as R17 to R83: X across the board, +Y toward USB, +Z above the board, mm.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r84-raised-xiao'))
import design84 as r84  # noqa: E402

r83, r25, h, h17, h19, latch = r84.r83, r84.r25, r84.h, r84.h17, r84.h19, r84.latch
KEEPER = r83.KEEPER
LIFT = r84.LIFT                          # 3.30: the keeper is installed this much higher than this file's frame (R84)
R83_KEEPER = r84.R83_KEEPER
R83_KEEPER_SHA = '94e8d294c2c931e6883e1be54726cd9ffce96098de4b3a7915bdad72954738ef'
R99_HOLDER = HERE.parent / 'carbon-rod-holders-r99-xiao-right-ground-relief' / 'exports' / 'XIAO_Rod_Holder-assembly.stl'
R99_HOLDER_SHA = 'd24e05ed9b6a7061cfe532bb146cecd423ec45224a041df487cbccf771abeaeb'
PLATE = latch.RET['plate_z_mm']          # 10.35 to 11.95: the keeper's plate; its top face is the face on the print bed
GROOVE = latch.RET['groove']             # back wall X 13.2, floor 10.25, ceiling 12.15, closed end Y -0.3, roof from X 10.9 out
MOUTH_Y = latch.RET['post']['full_y_mm'][0]      # -5.0: the holder's near face, where the grooves start
EAR_OUT = latch.RET['tab_x_mm'][1]       # 13.0: the ear's outer edge, 0.20 mm inside the groove wall
TG = latch.TG                            # the spring tongue and its tooth, as R18 to R83

# ------------------------------------------------------------------ 1. sprung outer rails
# Ethan: "a bit more ... bendy, outwards friction on the clips". Each ear keeps its inner part rigid (it still guides the
# keeper under the groove's roof and stops on the groove's closed end) and gives its outer edge to a rail that can bend.
RAIL_W = 0.90                            # the rail: two printed lines wide, the plate's full 1.6 mm deep
SLIT_W = 0.60                            # the slit that frees it; the rail bends in 0.10 mm, so 0.5 is always left
SLIT_OUT = EAR_OUT - RAIL_W              # 12.10
SLIT_IN = SLIT_OUT - SLIT_W              # 11.50: the rigid part of the ear is X 10.6 to 11.5, of which 10.9 to 11.5 is under the roof
SLIT_END_Y = -6.60                       # centre of the slit's round end; the slit reaches Y -6.90, 1.9 mm behind the holder
RAIL_ROOT_Y = SLIT_END_Y - SLIT_W / 4    # -6.75: where the rail is taken to start bending
RAIL_TIP_Y = -0.80                       # the rail stops 0.3 short of the ear's nose, so only the rigid part meets the groove's closed end
CROWN_OUT = GROOVE['back_x_mm'] + 0.10   # 13.30: the crown's top, 0.10 mm past the groove wall. That 0.10 is the whole preload
CROWN_Y = (-2.05, -1.75)                 # the crown's flat top
CROWN_LEAD_Y, CROWN_TRAIL_Y = -1.15, -2.95       # where its two slopes meet the rail: 27 degrees in front (it enters the groove mouth first), 18 behind
CROWN_ROUND = 0.12
TIP_IN = 0.25                            # the rail's tip is drawn in this much, so the tip itself leads into the mouth with room
BED_RELIEF = 0.20                        # the crown's edge on the print bed is cut back 45 degrees over one layer: a squashed first layer cannot add to the preload
NOSE_EASE = 0.20                         # chamfer on the rigid part's new outer front corner
STRAP_END = SLIT_IN - 0.10               # 11.40: the strap under each side now ends here, or it would tie the rail's root to the plate below
RAIL_FULL = 0.30                         # the rail's inward movement at the crown when the drawn bend is fully applied (see rail_flex)
# ------------------------------------------------------------------ 2 and 3. the catch
TOOTH_BACK = -0.20                       # the tooth's rear face (R83: -0.45). The holder's stop face is at Y -0.64
STOP_Y, CREST_Z, STOP_ROOT_Z = r25.STOP_Y, r25.STOP_TOP_Z, r25.STOP_ROOT_Z       # -0.64, 10.06, 9.78: the holder's stop, unchanged
PLAY = TOOTH_BACK - STOP_Y               # 0.44: how far before home the tooth drops, and how far the latched keeper can come back
# The keeper prints top face down in 0.2 mm layers, so the tooth's underside can only lie on a layer plane. R83 draws it at 9.80,
# which is 2.15 mm from the bed face: between two planes. A slicer that samples each layer at its middle prints that as 2.2 (9.75).
# R101 draws the tooth where it is taken to print already, and the land exactly one layer below it, so the slice is the drawing.
LAYER = 0.20
TOOTH_Z = PLATE[1] - 11 * LAYER          # 9.75: eleven layers from the bed face (R83 drawn: 9.80)
LAND_X = (0.45, TG['tooth_x_mm'][1])     # the tip side of the tooth. 0.45 is where the bent tongue is 0.2 mm higher than at the tooth's root-side edge
LAND_Y = (0.30, TG['tooth_y_mm'][1])     # in front of the ridge's end (Y 0.20): nothing of the holder is under it when seated
LAND_Z = PLATE[1] - 12 * LAYER           # 9.55: twelve layers, one below the tooth
LAND_PLAY = LAND_Y[0] - STOP_Y           # 0.94: where the land's rear face meets the stop if the shallow face has slipped over it


def _ccw(points):
    p = np.asarray(points, float)
    area = 0.5 * float(np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]))
    return p if area > 0 else p[::-1]


def _plate(section, z0=None, z1=None):
    z0, z1 = PLATE[0] if z0 is None else z0, PLATE[1] if z1 is None else z1
    return mf.Manifold.extrude(section, z1 - z0).translate((0., 0., z0))


def _both(shape):
    return shape + shape.mirror((1, 0, 0))


def rail_cuts():
    """What is taken from the +X ear and its shoulder to free the rail (plan outlines through the plate)."""
    slit = mf.CrossSection.square((SLIT_W, 0. - SLIT_END_Y)).translate((SLIT_IN, SLIT_END_Y)) + mf.CrossSection.circle(SLIT_W / 2, 48).translate(((SLIT_IN + SLIT_OUT) / 2, SLIT_END_Y))
    # The rail's front: it ends at RAIL_TIP_Y, and its outer face runs in to the tip from where the crown's front slope starts.
    tip = mf.CrossSection([_ccw([(EAR_OUT, CROWN_LEAD_Y), (EAR_OUT + .2, CROWN_LEAD_Y), (EAR_OUT + .2, -.40), (SLIT_OUT - .10, -.40), (SLIT_OUT - .10, RAIL_TIP_Y), (EAR_OUT - TIP_IN, RAIL_TIP_Y)])])
    nose = mf.CrossSection([_ccw([(SLIT_IN - NOSE_EASE, -.49), (SLIT_IN + .01, -.50 - NOSE_EASE), (SLIT_IN + .01, -.49)])])
    return slit + tip + nose


def crown():
    """The +X rail's crown: the only part of the keeper that touches a groove wall. Rounded, with a longer slope
    behind than in front, and cut back at the bed face."""
    # Its foot is drawn 0.6 mm into the rail, so the rounding takes the two top corners and leaves each slope running out flush with the rail's face.
    outline = mf.CrossSection([_ccw([(EAR_OUT - .60, CROWN_TRAIL_Y), (EAR_OUT, CROWN_TRAIL_Y), (CROWN_OUT, CROWN_Y[0]), (CROWN_OUT, CROWN_Y[1]), (EAR_OUT, CROWN_LEAD_Y), (EAR_OUT - .60, CROWN_LEAD_Y)])])
    outline = outline.offset(-CROWN_ROUND, mf.JoinType.Round, 2., 32).offset(CROWN_ROUND, mf.JoinType.Round, 2., 32)
    relief = mf.CrossSection([_ccw([(CROWN_OUT - BED_RELIEF, PLATE[1] + .01), (CROWN_OUT + .01, PLATE[1] + .01), (CROWN_OUT + .01, PLATE[1] - BED_RELIEF - .01)])])
    return _plate(outline) - r83._along_y(relief, CROWN_TRAIL_Y - .1, CROWN_LEAD_Y + .1)


def keeper(old=None):
    """The R83 keeper with sprung rails, the tooth's rear face moved forward and a deeper land on its tip side.
    Ethan's keeper "falls out" and "bends up" instead of clipping; see the header for what each change is for."""
    old = old or h.h22.read(R83_KEEPER)
    tooth = TG['tooth_x_mm']
    # The catch. Only tooth below the tongue's underside is cut; the tongue itself keeps its 1.2 mm.
    shape = old - h.box(tooth[0] - .1, tooth[1] + .1, TG['tooth_y_mm'][0] - .05, TOOTH_BACK, TG['tooth_bottom_z_mm'] - .1, TG['thin_from_z_mm'])
    shape += h.box(*tooth, TOOTH_BACK, TG['tooth_y_mm'][1], TOOTH_Z, TG['tooth_bottom_z_mm'] + .05)        # the tooth's underside onto its layer plane
    shape += h.box(*LAND_X, *LAND_Y, LAND_Z, TOOTH_Z + .05)
    # The rails. The strap's ends are cut back first, so nothing below the plate holds a rail's root.
    shape -= _both(h.box(STRAP_END, EAR_OUT + .1, r83.STRAP_Y[0] - .1, r83.STRAP_Y[1] + .1, r83.STRAP_Z[0] - .05, PLATE[0]))
    shape -= _both(_plate(rail_cuts(), PLATE[0] - .05, PLATE[1] + .05))
    shape += _both(crown())
    shape = shape.simplify(.0001)
    pieces = sorted(shape.decompose(), key=lambda s: -abs(s.volume()))
    assert shape.status() == mf.Error.NoError and all(abs(s.volume()) < 1e-4 for s in pieces[1:]), [round(abs(float(s.volume())), 4) for s in pieces]
    return pieces[0]


# ------------------------------------------------------------------ how it bends, as drawn
def tongue_lift(points):
    """R25's drawn tongue bend (a point-load cantilever from the root at X -6.6, with the nail tab), Z movement at blend 1:
    0.40 mm at the tooth's root-side edge. The changed tooth and the land lie inside the same tongue, so it applies as it is."""
    return r25.lift(points)


def _beam(s, a):
    s = np.clip(s, 0., None)
    return np.where(s <= a, s ** 2 * (3 * a - s) / (2 * a ** 3), 1 + 1.5 * (s - a) / a)


RAIL_ARM = sum(CROWN_Y) / 2 - RAIL_ROOT_Y        # 4.85: root to the crown's middle


def rail_flex(points):
    """The drawn bend of both rails, X movement at blend 1: each rail swings in about its root as a point-load
    cantilever loaded at its crown, RAIL_FULL at the crown. Everything else stays where it is."""
    p = np.asarray(points, float)
    x, y = p[:, 0], p[:, 1]
    inside = (np.abs(x) >= SLIT_OUT - 1e-3) & (y > RAIL_ROOT_Y)
    d = np.zeros_like(p)
    d[:, 0] = -np.sign(x) * RAIL_FULL * _beam(y - RAIL_ROOT_Y, RAIL_ARM) * inside
    return d


def posed(mesh, tongue=0., rail=0., move=(0., 0., 0.)):
    """The keeper with its tongue and rails bent by the two drawn blends, then moved."""
    v = np.asarray(mesh.vertices, float)
    v = v + tongue * tongue_lift(v) + rail * rail_flex(v)
    solid = mf.Manifold(mf.Mesh(np.asarray(v, np.float32), np.asarray(mesh.faces, np.uint32)))
    assert solid.status() == mf.Error.NoError, solid.status()
    return solid.translate(tuple(float(q) for q in move))


def holder():
    """The R99 holder, unchanged, brought down into this file's frame (it is exported 3.30 mm higher)."""
    return h.h22.read(R99_HOLDER).translate((0., 0., -LIFT))


# ------------------------------------------------------------------ export
def export(out=OUT):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    assert digest(R83_KEEPER) == R83_KEEPER_SHA, 'the R83 keeper mesh is not the one measured'
    assert digest(R99_HOLDER) == R99_HOLDER_SHA, 'the R99 holder mesh is not the one measured'
    made = h.h22.export_new(KEEPER, keeper(), out)
    manifest = dict(
        revision='R101', part=KEEPER, physical_fit_verified=False, sliced=False,
        files=dict(assembly=f'{KEEPER}-assembly.stl', print_pose=f'{KEEPER}-SOURCE-REQUIRES-PREPARATION.stl'),
        frames=dict(assembly_file='the R17 to R83 frame, as the R83 keeper file: X across the board, +Y toward USB, +Z above the board',
                    installed_offset_mm=[0., 0., LIFT], installed_note='R84 and later holders carry the board and keeper 3.30 mm higher: add this to the assembly file',
                    print_pose='top face on the bed, as R25 and R83', print_to_assembly=made['print_to_assembly']),
        record=made, built_from=dict(r83_keeper_sha256=R83_KEEPER_SHA, fits_r99_holder_sha256=R99_HOLDER_SHA, holder_changed=False),
        source_sha256={name: digest(HERE / name) for name in ('design101.py',)})
    (out / 'manifest101.json').write_text(json.dumps(manifest, indent=2) + '\n')
    return manifest


if __name__ == '__main__':
    record = export()
    print(json.dumps(dict(files=record['files'], volume_mm3=round(record['record']['volume_mm3'], 2), box_mm=np.round(record['record']['bounds_mm'], 3).tolist(),
                          print_height_mm=round(record['record']['print_height_mm'], 3), assembly_sha256=record['record']['assembly_stl_sha256'], print_sha256=record['record']['stl_sha256']), indent=1), flush=True)
