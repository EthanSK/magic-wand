"""R108 hinge-pin clip: the flat clip that springs over the hinge pin's waist from behind the touch
paddle's barrel, redrawn so its middle is the strongest part of it and its two legs are the spring.
Clip only: pin, paddle and holder are not touched. Same file, frame and name as the R82 clip. Run
this file to write exports/Pin_Clip-assembly.stl and exports/manifest108.json; then check108.py,
which puts this clip and the R82 clip through the same measurements and is where every figure
below comes from. Forces there rest on an assumed stiffness and friction for printed PETG.
Not sliced, printed or fitted.

The fitted clip was reported to break in its middle and pull off too readily.
Preserve deliberate removal while keeping the grip steady.

What the R82 file shows (the printed break has not been looked at). Its two legs are 1.65 mm
wide beside a 0.6 mm slit, so they hardly bend: the clip opens by bending the little bridge over
the slit's square end, 0.78 mm deep. And where R59 lowered one end of the grip, the slit's corner
is 0.33 mm from the step in the top edge, and the clip hinges about that neck. In the model the
legs open with about 0.3 N, which is all that holds the clip on, and opening them the 0.15 mm a
side the waist needs stretches the plastic at that corner about 3.5 per cent.

R108, in the same box:
* The middle is solid from the pin's stop to the top edge, 3.06 mm deep (R82: 0.78). The legs
  have a narrow section of about 0.84 mm. The centre stop itself is 0.60 mm wide.
* Each leg is a spring 0.97 mm wide at its root and 0.85 beside the pin, freed by a 0.68 mm slot
  with a round end; 1.28 mm of plastic is left over each slot. A leg opens 0.20 mm for the waist
  to pass. That stretches the leg's root about 1.8 per cent and the plastic over the slot about
  1.5, at round ends, not at a corner.
* The mouth is 1.50 mm (R82: 1.60) for the pin's 1.90 mm waist, on legs about three and a half
  times as stiff: about 1.3 N to pull off and 1 N to push on in the model (R82: 0.3 and 0.2).
* The waist sits in a close cage: 0.06 mm of travel before the mouth holds it (R82: 0.30) and
  0.12 before the middle stops it (R82: 0.32). The clip stays within 0.2 mm of home, where R82
  could slide 0.6 mm in and out, and its top edge stays level with the back of the holder.
* The grip is one height all along. R59 lowered its upper end 0.45 mm for the touch board's plug
  when the clip went in from the top beside the board, and that step made the 0.33 mm neck. Fitted
  from behind, the filled step is 2.4 mm from the plug and 2.8 mm from its lead as modelled.
Outside, the legs' roots, both ends of the grip, the two square corners under it and the top edge
are R82's, so it goes in and is pulled out the same way: push it in from behind until it is level,
hook a nail behind the grip to take it out.

Profile coordinates are about the pin's axis, as build57.pin_clip: y across the clip, z along it
from the legs' tips (-) to the grip (+). Installed, z points to the back of the holder.
 — Claude Fable 5.2"""
from hashlib import sha256
from pathlib import Path
import json
import sys

sys.dont_write_bytecode = True

import manifold3d as mf
import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
CLIP = 'Pin_Clip-assembly.stl'                   # the R61 and R82 clip's file name
R82_CLIP = HERE.parent / 'carbon-rod-holders-r82-click-retainer' / 'exports' / CLIP     # only measured here, never changed
ROUND = mf.JoinType.Round

# ------------------------------------------------------------------ kept from R57 to R82 (build57, build59, design61, design82)
# This file stands alone: the older sources are quoted here, and build() checks them against the R82 mesh itself.
AXIS, PIN_Z = 40.30, 16.27       # the pin's axis in the clip file's frame: design61.AXIS and build57.PIN_Z
T = 1.20                         # build57.CLIP_T: six layers, printed flat
WAIST_R = 0.95                   # build57.WAIST: the pin's waist, 1.5 long
SEAT_HALF = 0.975                # design82.SLOT: half the slot round the waist
LEG_OUT = 1.95                   # the legs' outer faces, 0.62 inside the paddle's slot walls
TIP = -2.65                      # the legs' tips
SHOULDER = 3.08                  # underside of the grip, where a nail hooks (build53.SEAT_Z + 0.05 above the old paddle top)
TOP = 4.13                       # the top edge (build59.GRIP_REAR 1.05 above the shoulder): level with the back of the holder when the clip is home
WING_DOWN = 3.30                 # the grip's long end (it points down at the holder's keel when installed)
# ------------------------------------------------------------------ the spring: two legs
# Keep the fragile middle intact. Move the bend into the legs.
W_WAIST = 0.82                   # a leg's width at the pin; it widens to LEG_OUT - SEAT_HALF = 0.975 at its root
TAPER_TOP = 2.60                 # where the leg reaches its full width
BOSS = 0.30                      # half width of the solid middle that comes down between the legs
POCKET_TOP = 2.85                # top of the round-ended slot that frees each leg; TOP - POCKET_TOP = 1.28 is left over it
# ------------------------------------------------------------------ the catch: mouth and cage
# Increase pull-off resistance while keeping the grip accessible.
MOUTH = 0.75                     # half the mouth (R82: 0.80, R61: 0.85): each leg springs out 0.20 over the waist
CAGE = 0.05                      # the mouth's corners stand this far off the seated waist
LAND = 0.35                      # length of the mouth
ENTRY = 1.10                     # half the opening at the tips: 0.15 wider than the waist each side, a 12 degree lead-in
FACE_TOP = -0.25                 # where the face above the mouth meets the slot wall
OVER = 0.12                      # the middle stops the waist this far past home (R82: 0.32)
# ------------------------------------------------------------------ the grip
WING_UP = 2.40                   # the grip's short end, as R82: it leaves the same ledge for a nail
ROUND_OUT, ROUND_IN = 0.12, 0.25                 # every outside corner, and every inside corner between the legs (the two slots end in a full round).
#                                                  The two corners under the grip stay square for a nail, as R82.
PRINT = dict(orientation='flat, as R57 to R82: the profile on the bed', layers=round(T / .2), supports=False, note='legs bend in the printed plane, along the perimeters')


def corner_z():
    """Height of the mouth's two corners: CAGE off the seated waist."""
    return -float(np.sqrt((WAIST_R + CAGE) ** 2 - MOUTH ** 2))


def section():
    """The clip's outline (y, z) about the pin axis."""
    c, s = corner_z(), SEAT_HALF
    out = s + W_WAIST
    body = mf.CrossSection([[(-out, TIP), (out, TIP), (out, c), (LEG_OUT, TAPER_TOP), (LEG_OUT, SHOULDER), (WING_DOWN, SHOULDER), (WING_DOWN, TOP),
                             (-WING_UP, TOP), (-WING_UP, SHOULDER), (-LEG_OUT, SHOULDER), (-LEG_OUT, TAPER_TOP), (-out, c)]])
    stop = WAIST_R + OVER
    # The way in, the mouth, and the cage round the seated waist up to the middle's stop.
    cage = mf.CrossSection([[(-ENTRY, TIP - .1), (ENTRY, TIP - .1), (MOUTH, c - LAND), (MOUTH, c), (s, FACE_TOP), (s, stop),
                             (-s, stop), (-s, FACE_TOP), (-MOUTH, c), (-MOUTH, c - LAND)]])
    # One slot each side of the middle frees a leg up to POCKET_TOP. Its end is a full round: nothing sharp where the leg starts.
    rp = (s - BOSS) / 2
    slot = mf.CrossSection.square((s - BOSS, POCKET_TOP - rp - stop + .05)).translate((BOSS, stop - .05)) + mf.CrossSection.circle(rp, 64).translate(((s + BOSS) / 2, POCKET_TOP - rp))
    assert body.area() > 20 and cage.area() > 4 and slot.area() > .8, 'an outline is inside out'
    # Inside corners are rounded on a plain block cut by the cage and slots, and the body then takes its own
    # outside from that: so the rounding reaches every corner between the legs and none of the outside ones.
    block = mf.CrossSection.square((8., TOP - TIP + 1.05)).translate((-4., TIP - .05))
    cut = (block - cage - slot - slot.mirror((1., 0.))).offset(ROUND_IN, ROUND, 2., 48).offset(-ROUND_IN, ROUND, 2., 48)
    return (body ^ cut).offset(-ROUND_OUT, ROUND, 2., 48).offset(ROUND_OUT, ROUND, 2., 48)


def load(path):
    mesh = trimesh.load_mesh(path)
    solid = mf.Manifold(mf.Mesh(np.asarray(mesh.vertices, np.float32), np.asarray(mesh.faces, np.uint32)))
    assert solid.status() == mf.Error.NoError, (path, solid.status())
    return solid


def save(path, shape):
    """Written beside the target first, read back and checked, and only then put in its place."""
    mesh = shape.to_mesh()
    out = trimesh.Trimesh(np.asarray(mesh.vert_properties)[:, :3], np.asarray(mesh.tri_verts), process=False)
    draft = path.with_name('draft-' + path.name)
    out.export(draft)
    back = trimesh.load_mesh(draft)
    good = back.is_watertight and abs(back.volume - float(shape.volume())) < 1e-3
    if good:
        draft.replace(path)
    else:
        draft.unlink()
    assert good, (path.name, back.is_watertight, float(back.volume), float(shape.volume()))


def pin_clip():
    """The outline, T thick about the centre plane, in the clip file's frame."""
    assert len(section().to_polygons()) == 1
    return mf.Manifold.extrude(section(), T).transform([[0, 0, 1, -T / 2], [1, 0, 0, AXIS], [0, 1, 0, PIN_Z]])


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    shape = pin_clip()
    assert shape.status() == mf.Error.NoError and len(shape.decompose()) == 1
    save(OUT / CLIP, shape)
    digest = lambda path: sha256(Path(path).read_bytes()).hexdigest()
    old = load(R82_CLIP)
    # The quoted frame and outline are R82's: its box is X +-0.6, Y 37.90 to 43.60, Z 13.62 to 20.40.
    was = np.array(old.bounding_box())
    assert np.allclose(was, [-T / 2, AXIS - 2.40, PIN_Z + TIP, T / 2, AXIS + WING_DOWN, PIN_Z + TOP], atol=.011), was
    made = dict(revision='R108', part='Pin_Clip', physical_fit_verified=False, sliced=False, file=CLIP, sha256=digest(OUT / CLIP), replaces=dict(revision='R82', sha256=digest(R82_CLIP)),
                frame='the R61 to R82 clip file frame: pin axis along X through Y %.2f, Z %.2f; legs toward -Z' % (AXIS, PIN_Z),
                box_mm=[round(float(v), 3) for v in shape.bounding_box()], r82_box_mm=[round(float(v), 3) for v in old.bounding_box()],
                volume_mm3=round(float(shape.volume()), 2), r82_volume_mm3=round(float(old.volume()), 2), printed=PRINT,
                profile_about_the_pin_mm=dict(thick=T, tips_z=TIP, shoulder_z=round(SHOULDER, 3), top_z=round(TOP, 3), legs_outer_y=LEG_OUT, grip_y=[-WING_UP, WING_DOWN], mouth=2 * MOUTH,
                                              slot=2 * SEAT_HALF, waist=2 * WAIST_R, mouth_corner_z=round(corner_z(), 3), middle_stop_z=WAIST_R + OVER, slot_top_z=POCKET_TOP),
                source_sha256={'design108.py': digest(HERE / 'design108.py')})
    (OUT / 'manifest108.json').write_text(json.dumps(made, indent=1) + '\n')
    return made


if __name__ == '__main__':
    print(json.dumps(build(), indent=1), flush=True)
