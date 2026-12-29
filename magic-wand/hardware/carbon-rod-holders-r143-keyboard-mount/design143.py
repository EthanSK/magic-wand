"""Add the keyboard mount to the complete R142 Wand and show how it is used.

The guide carries every earlier module unchanged. The new keyboard module places
the selected keyboard layout on the full tube. The handheld views stay unchanged.

python design143.py             build the parts, check the motion, write the guide
python design143.py --register  make R143 current in Wand Assembly

The key modules are checked against R142, part by part and pose by pose. The
locked hinge check in hinge129.py needs shapely, so run it on this guide separately.
— Claude Opus 5.6
"""
from hashlib import sha256
from pathlib import Path
import json
import os
import subprocess
import sys

import manifold3d as mf
import numpy as np
import trimesh

import keyboard143 as board
import mount143 as model

HERE = Path(__file__).resolve().parent
H = HERE.parent
from keyboard_profile import current
OUT = current.output
HAND = current.hand
SPLIT = current.split_controls
AWAY = current.hook_away
SHAPES = OUT / 'guide'
NEW = OUT / 'assembly-guide.json'
ASSEMBLY = H / 'carbon-rod-holders/assembly'
[PRIOR] = H.glob('carbon-rod-holders-r142-*/exports/assembly-guide.json')
REVISION = current.revision
LABEL = f'{REVISION} · Keyboard mount' + (' · Left rest' if HAND < 0 else '')
sys.path.append(str(ASSEMBLY))
from register_assembly import register_assembly

LAP = 8.                # the keyboard leans towards you on a lap, in degrees
# On the split Wand the XIAO is opposite the keys. Rotate the complete
# Wand so the keys come towards the user and the XIAO points away.
AIM, TIP = (-55. if SPLIT else 40.), 4.
ENTRY = -28. if SPLIT else 25.  # insert the ball clear of the rest
CLEAR = 58.             # height it is held at before it goes in
# Turning each module about its own origin puts the ball's distance from the
# controls into every lead between them. — Claude Opus 5.6
EXTRA_LEAD = -model.WAND_Y if SPLIT else 0.
PIVOT = model.PIVOT


def read(path):
    return json.loads(path.read_text())


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


def write(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + '\n')


# ---- Transforms. Clip coordinates become the scene by leaning the keyboard. — Claude Opus 5.6
def shift(x=0., y=0., z=0.):
    m = np.eye(4)
    m[:3, 3] = x, y, z
    return m


def spin(axis, degrees):
    m = np.eye(4)
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    i, j = [(1, 2), (2, 0), (0, 1)]['xyz'.index(axis)]
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


SCENE = spin('x', LAP)


def held(turn, tilt=0., up=0., beside=(0., 0.)):
    """Where the ball puts the Wand, from R142 rod coordinates to clip coordinates.

    Turn 0 parks parallel to the rear edge on the chosen side. A positive turn
    swings the keys away from you. A positive tilt raises the keys. — Claude Opus 5.6
    """
    seat = shift(*(PIVOT + [*beside, up]))
    # Rotate the fitted layout, including the sleeve. Never mirror the controls.
    heading = turn if HAND > 0 else 180. - turn
    return seat @ spin('z', heading) @ spin('y', -tilt) @ spin('z', -90.) @ shift(0., -model.WAND_Y, model.LIFT)


def flat12(m, digits=5):
    """Row-major pose. Five digits place every part within .01 mm. — Claude Opus 5.6"""
    m = np.asarray(m, float)
    return [round(float(v), 3 if k % 4 == 3 else digits) + 0. for k, v in enumerate(m[:3].ravel())]


def inherit():
    """Carry every existing mesh and pose, including the interchangeable grips. — Claude Opus 5.6"""
    assert read(PRIOR.parent / 'assembly-fit.json')['guide'] == sha(PRIOR)
    doc = read(PRIOR)
    table = doc['sources']['meshes_sha256']
    hashes = {}
    trials = [t['module'] for t in doc['gripTrials'] if 'module' in t]
    for module in [*doc['modules'].values(), *trials]:
        for actor in module['actors'].values():
            for field in ('file', 'morphFile'):
                if field in actor:
                    path = (PRIOR.parent / actor[field]).resolve(strict=True)
                    local = os.path.relpath(path, OUT)
                    if local not in hashes:
                        hashes[local] = sha(path)
                    assert hashes[local] == table[actor[field]]
                    actor[field] = local
    assert sorted(hashes.values()) == sorted(table.values())
    assert not doc['physical_fit_verified']
    doc.update(revision=REVISION, sources=dict(parent_guide_sha256=sha(PRIOR), meshes_sha256=hashes))
    return doc


def on_xiao_side(name):
    return name.startswith(('xiao_', 'cable_'))


def wand():
    """Use the fitted modules from R142, positioned for the selected keyboard."""
    parts = json.loads(subprocess.check_output(['node', HERE / 'whole143.mjs', PRIOR], stderr=subprocess.DEVNULL))
    if SPLIT:
        # Ethan wants the XIAO opposite the two-key holder across the joint.
        # Only this keyboard layout omits the lower grip and rounded end plug.
        del parts['grip_sleeve'], parts['plug_end']
    for name, item in parts.items():
        part = item['part']
        for field in ('file', 'morphFile'):
            if field in part:
                part[field] = os.path.relpath((PRIOR.parent / part[field]).resolve(strict=True), OUT)
        item['pose'] = np.vstack([np.reshape(item['pose'], (3, 4)), [0., 0., 0., 1.]])
        if SPLIT and name != 'rod':
            # Turn both modules together to keep the USB end pointing out and
            # the leads facing in. Preserve the axes and spacing within each.
            assert name.startswith('keys_') or on_xiao_side(name), name
            origin = model.WAND_Y if on_xiao_side(name) else 0.
            item['pose'] = shift(y=origin) @ spin('z', 180.) @ item['pose']
    return parts


# The spring shapes for the viewer. Each target is drawn at twice the travel, so
# the tongue and the jaws can move together and their shares never pass one. — Claude Opus 5.6
def springs(points, free, faces):
    def soup(shape):
        return np.round(shape[faces].reshape(-1, 3), 3).tolist()
    tongue = 2. * model.BITE
    return [dict(vertices=soup(model.flex(points, model.BITE - tongue, -model.PRE))),
            dict(vertices=soup(model.flex(points, model.BITE, -model.PRE + 2. * model.SPREAD)))]


def bend(tongue=model.BITE, jaws=0.):
    """Shares for a tongue pushed down this far, and jaws opened this far past their seat. — Claude Opus 5.6"""
    return [round(float(tongue) / (2. * model.BITE), 5), round(float(jaws + model.PRE) / (2. * model.SPREAD), 5)]


def opening(up):
    """How far the ball holds the jaws apart at a height above its seat. — Claude Opus 5.6"""
    a = np.radians(model.CATCH)
    off = up - model.BALL * np.sin(a)
    if up <= 0. or off > model.BALL * np.sqrt(.5):
        return 0. if up <= 0. else -model.PRE
    return max(np.sqrt(model.BALL**2 - off**2) - model.BALL * np.cos(a), -model.PRE)


def ease(t):
    t = np.clip(t, 0., 1.)
    return t * t * (3. - 2. * t)


def part(t, a, b):
    return float(ease((t - a) / (b - a)))


def tail_dip(turn):
    """Raise the buttons slightly so the tail passes under the end of the hook. — Claude Opus 5.6"""
    return float(np.interp(turn, [0., .5, 2.5, 12., 17.], [0., .7, 1.3, 1.3, 0.]))


def swing(points):
    """Poses through (turn, tilt) corners, with the tail dipping at the hook. — Claude Opus 5.6"""
    out = []
    for (a, p), (b, q) in zip(points, points[1:]):
        n = max(4, int(np.ceil(max(abs(b - a) / 1.25, abs(q - p) / 1.25))))
        for t in np.linspace(0., 1., n + 1)[bool(out):]:
            s = float(ease(t))
            turn = a + (b - a) * s
            # The hook is only in the way near the rest, whichever way it opens.
            out.append((turn, max(p + (q - p) * s, tail_dip(abs(turn))) if abs(turn) < 17. else p + (q - p) * s))
    return out


def release_rest():
    """From parked to the insertion angle, with the ball still between the jaws."""
    if AWAY or not SPLIT:
        # The tube leaves by the mouth in the direction it already has to turn.
        # The ball never lifts. — Claude Opus 5.6
        return [(t, p, 0.) for t, p in swing([(0., 0.), (ENTRY, 0.)])]
    # R144's hook opens towards the user. Slip out of its mouth before turning
    # back over the crown. Stay below the height that takes the ball past
    # the jaw tips. Retrace the same path to park.
    rise = 2.
    assert rise < model.BALL * np.sin(np.radians(model.CATCH))
    mouth = 10.
    path = [(t, p, 0.) for t, p in swing([(0., 0.), (mouth, 0.)])]
    for u in np.linspace(0., 1., 56)[1:]:
        lift = part(u, 0., .25) - part(u, .73, 1.)
        turn = mouth + (ENTRY - mouth) * part(u, .19, .96)
        path.append((turn, tail_dip(mouth) * (1. - part(u, 0., .25)) - 11.6 * lift, rise * lift))
    return path


def box(lo, hi):
    """A camera box around a clip-coordinate region, in the scene. — Claude Opus 5.6"""
    ends = np.array([[HAND * x, y, z, 1.] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]) @ SCENE.T
    return [np.round(ends[:, :3].min(0), 1).tolist(), np.round(ends[:, :3].max(0), 1).tolist()]


CLIP_BOX = box((-78., -62., -8.), (78., 52., 62.))
TAIL_BOX = (box((-300., -45., 38.), (42., 178., 156.)) if SPLIT else
            box((-215., -115., 40.), (30., 45., 160.)))
JOINT_BOX = box((-88., -58., -6.), (88., 58., 92.))
WHOLE_BOX = box((-190., -125., -5.), (345., 95., 85.))
AIM_BOX = (box((-170., -270., -5.), (245., 173., 96.)) if SPLIT else
           box((-170., -140., -5.), (275., 225., 95.)))
FREE_BOX = (box((-170., -310., -5.), (245., 215., 220.)) if SPLIT else
            box((-170., -140., -5.), (300., 260., 215.)))


def keyboard(doc, mount):
    """The keyboard component: fit the clip, fit the Wand, type, point and lift it out. — Claude Opus 5.6"""
    points, free, faces = mount
    SHAPES.mkdir(exist_ok=True)
    near, rest, names = board.caps()
    files = {}
    for name, solid in (('case', board.case()), ('caps', rest), ('caps-f6-f7', near), ('cap-names', names), ('lead', board.lead())):
        p, f = model.corners(solid.simplify(.01))
        path = SHAPES / f'keyboard-{name}.stl'
        trimesh.Trimesh(p, f, process=False).export(path)
        files[name] = f'guide/{path.name}'

    whole = wand()
    actors = dict(
        case=dict(label='Apple keyboard (reference shape)', file=files['case'], color='#aab3c0'),
        caps=dict(label='Keys (reference)', file=files['caps'], color='#eef1f5'),
        caps_near=dict(label='F6 and F7, free to press (reference)', file=files['caps-f6-f7'], color='#a5d3ff'),
        cap_names=dict(label='Key names (reference)', file=files['cap-names'], color='#5b6678'),
        lead=dict(label='Charging lead (reference)', file=files['lead'], color='#8492a8'),
        mount=dict(label='Printed keyboard clip, socket and hook', file='Keyboard_Mount-assembly.stl', color='#ff7352',
                   morphGeometries=springs(points, free, faces)),
        ball=dict(label='Printed sleeve and ball', file='Wand_Ball-assembly.stl', color='#ffd24a'),
    )
    weights = {}
    for name, item in whole.items():
        record = dict(item['part'])
        if 'weights' in record:
            weights[name] = record.pop('weights')
        actors[name] = record

    desk = {k: flat12(SCENE) for k in ('case', 'caps', 'caps_near', 'cap_names')}

    def frame(mount_at=np.eye(4), shape=None, lead=0., rod=None, ball=None, plug=None, electronics=0.):
        """One pose. Anything left out is not in view yet. — Claude Opus 5.6"""
        out = dict(desk, mount=flat12(SCENE @ mount_at), morphs=dict(mount=shape or bend()))
        if lead is not None:
            out['lead'] = flat12(SCENE @ shift(0., lead))
        if rod is not None:
            for name, item in whole.items():
                extra = plug if name == 'plug_end' and plug is not None else np.eye(4)
                if electronics and on_xiao_side(name):
                    extra = shift(y=-electronics)
                out[name] = flat12(SCENE @ rod @ extra @ item['pose'], 7 if name == 'rod' else 5)
            seat = shift(0., model.WAND_Y, -model.LIFT)
            out['ball'] = flat12(SCENE @ rod @ (np.eye(4) if ball is None else ball) @ seat)
            out['morphs'].update(weights)
        return out

    # 1. The thick rear edge pushes the tongue down, then the lip climbs onto the deck.
    slide = []
    for t in np.linspace(0., 1., 61):
        off = 62. * (1. - part(t, 0., .72))
        lift = model.SLOPE * off if off <= 5.4 else max(0., model.SLOPE * 5.4 * (1. - (off - 5.4) / 3.))
        # The pad edge nearest the hinge moves less than its centre. Open far
        # enough to clear it too. Found and fixed by GPT-6.3 Astra.
        push = model.BITE * float(np.clip((model.REACH - off) / 5.6, 0., 1.)) + lift / model.tongue_lift(-35.)
        lead = None if t < .74 else 38. * (1. - part(t, .76, 1.))
        slide.append(frame(shift(0., off, lift), bend(push, -model.PRE), lead))

    # 2. Slide the sleeve on before the right-hand modules occupy the tube.
    high = held(ENTRY, up=CLEAR)
    fit = []
    for t in np.linspace(0., 1., 66):
        if SPLIT:
            # The tube ends 170 mm past the pivot. Start the sleeve beyond
            # that end and the cable clip beyond the sleeve. Never pass through
            # a fitted board, clip or rest.
            ball = shift(y=-196. * (1. - part(t, .04, .56)))
            travel = 145. * (1. - part(t, .56, .98))
            fit.append(frame(shape=bend(jaws=-model.PRE), rod=high, ball=ball, electronics=travel))
        else:
            out, aside = part(t, .02, .15) - part(t, .86, .98), part(t, .15, .25) - part(t, .76, .86)
            ball = shift(0., -196. * (1. - part(t, .36, .76)), -46. * (1. - part(t, .22, .34)))
            fit.append(frame(shape=bend(jaws=-model.PRE), rod=high, ball=ball, plug=shift(0., -32. * out, 42. * aside)))

    # 3. Straight down, with the tail beside the hook. The last part goes slowly.
    press = []
    for t in np.linspace(0., 1., 46):
        up = CLEAR + (9.5 - CLEAR) * part(t, 0., .5) if t < .5 else 9.5 * (1. - (t - .5) / .4)
        up = max(up, 0.)
        press.append(frame(shape=bend(jaws=opening(up)), rod=held(ENTRY, up=up)))

    def mounted(poses):
        return [frame(rod=held(t, p, up), shape=bend(jaws=opening(up))) for t, p, up in poses]

    release = release_rest()
    park = mounted(reversed(release))
    start = (ENTRY if SPLIT else 0., 0.)
    aim = swing([start, (AIM, TIP), (AIM - 7., 1.), (AIM + 7., -5.), (AIM + 3., 7.), (AIM, TIP)])
    turns = (release[:-1] if SPLIT else []) + [(t, p, 0.) for t, p in aim]
    turn = mounted(turns)
    lift = []
    for t in np.linspace(0., 1., 46):
        up = 9.5 * t / .35 if t < .35 else 9.5 + 95. * part(t, .35, 1.)
        free_hand = part(t, .4, 1.)
        lift.append(frame(shape=bend(jaws=opening(up)),
                          rod=held(AIM + np.copysign(22., AIM) * free_hand, TIP + 7. * free_hand, up, (HAND * 24. * free_hand, 26. * free_hand))))

    def step(title, caption, seconds, samples, start, end=None):
        out = dict(title=title, caption=caption, duration=seconds, samples=samples, frameBounds=start)
        return dict(out, transitionTo=end) if end else out

    # Each layout tells you how its own hook, joint and leads behave. — Claude Opus 5.6
    if AWAY:
        say = dict(
            fit='Slide the ball onto the bare tube from the right, then the cable clip and the XIAO holder, with USB-C facing out. '
                f'The leads to the XIAO need about {EXTRA_LEAD:.0f} mm more length than on the handheld Wand.',
            press='Point the XIAO away from you. Press the ball down between the jaws. '
                  'If the joint feels loose, loop a small rubber band around both jaws, above the ledges.',
            park='Swing the keys to the left and lift them slightly. The tube slides under the hook and rests parallel to the keyboard.',
            turn='Lift the keys slightly to free the tube, then swing them towards you. The XIAO swings away and the ball stays seated.')
    elif SPLIT:
        say = dict(
            fit='Slide the ball onto the bare tube from the right. Keep the two-key holder on the left. '
                'Slide the cable clip and XIAO holder onto the right, with USB-C facing out.',
            press='Point the XIAO away from you. Press the ball down between the jaws.',
            park='Raise the XIAO over the hook. Slip the tube underneath so the keys rest on the left, parallel to the keyboard.',
            turn='Ease the tube out from under the hook. Lift the XIAO over it and swing the keys towards you.')
    else:
        say = dict(
            fit='Pull out the rounded plug. Slide the ball onto the bare tube with the ball underneath, '
                'then refit the plug.',
            press='Turn the tail towards you so it misses the hook. Press the ball down between the jaws.',
            park='Swing the tail under the hook. The hook is there to hold the Wand while you type.',
            turn='Raise the grip slightly and swing the tail towards you. The ball lets you turn and tilt the Wand.')
    steps = [
        step('Slide the clip onto the rear edge',
             'Line up the three points around F6 and F7. Hold the tongue down and slide the clip on until it stops. '
             'Check the charging lead fits through the opening.', 5., slide, CLIP_BOX),
        step('Up next · Fit the Wand', 'Hold the Wand above the mount.', 2., [slide[-1], fit[0]], CLIP_BOX, TAIL_BOX),
        step('Fit the Wand', say['fit'], 6.5, fit, TAIL_BOX),
        step('Press the ball into the socket', say['press'], 4., press, TAIL_BOX, JOINT_BOX),
        step('Rest the Wand to type', say['park'], 3., park, JOINT_BOX, WHOLE_BOX),
        step('Turn the Wand to point', say['turn'], 6., turn, WHOLE_BOX, AIM_BOX),
        step('Lift the Wand out', 'Hold the keyboard and pull the Wand straight up. The ball stays on the Wand.', 4., lift, AIM_BOX, FREE_BOX),
    ]
    titles = [s['title'] for s in steps]
    doc['modules']['keyboard'] = dict(
        label='Keyboard mount', status='Concept · Unprinted',
        note='The keyboard is a reference shape. Check the space behind F6 and F7, the port and the thickness on yours before printing.',
        stagedActors=True, annotationsByStep=True, frameBounds=WHOLE_BOX, rotation=[.93, 0., HAND * .42],
        # Finished poses for still pictures, as [step, sample].
        stills=dict(park=[titles.index('Rest the Wand to type'), len(park) - 1], aim=[titles.index('Turn the Wand to point'), len(turn) - 1]),
        annotations=[
            dict(side='right', actor='mount', point=[model.PITCH, -3.45 if current.short_fork else -4.6, model.REAR + 1.], step=titles[0], title='Points sit between the keys'),
            dict(side='left', actor='mount', point=[-26., -38., 0.], step=titles[0], title='Springy tongue grips underneath'),
            dict(side='left' if HAND > 0 else 'right', actor='mount', point=[HAND * -55., PIVOT[1], model.RAIL + 6.8], step='Rest the Wand to type', title='Hook holds the tail'),
            # The ledge on the front jaw, just under where the band goes.
            *([dict(side='left', actor='mount', point=[HAND * 4., PIVOT[1] - 11.1, PIVOT[2] - 6.], step='Press the ball into the socket',
                    title='Ledge for a rubber band')] if current.band_ledge else []),
        ],
        actors=actors, steps=steps)
    doc['print_components']['keyboard'] = ['Keyboard_Mount', 'Wand_Ball']
    table = doc['sources']['meshes_sha256']
    for actor in actors.values():
        for field in ('file', 'morphFile'):
            if field in actor:
                table[actor[field]] = sha(OUT / actor[field])
    return whole, turns


# ---- Checks on the real shapes — Claude Opus 5.6
class Room:
    """The Wand against the mount and the keyboard, in clip coordinates. — Claude Opus 5.6"""

    def __init__(self, whole, mount):
        points, _, faces = mount
        self.points, self.faces = points, faces
        self.mount = model.remade(points, faces)
        near, rest, _ = board.caps()
        self.board = board.case() + near + rest
        self.lead = board.lead()
        self.caps = near + rest
        spot = trimesh.load_mesh(OUT / 'Wand_Ball-assembly.stl')
        self.ball = model.remade(spot.vertices, spot.faces).translate((0., model.WAND_Y, -model.LIFT))
        self.tube = mf.Manifold.cylinder(500., 4., 4., 64).rotate((-90., 0., 0.)).translate((0., -325., 0.))
        self.parts = {}
        for name, item in whole.items():
            if name == 'rod':
                continue
            record = item['part']
            mesh = (trimesh.load_mesh(OUT / record['file']) if 'file' in record else
                    trimesh.Trimesh(record['geometry']['vertices'], record['geometry']['faces']))
            self.parts[name] = trimesh.transform_points(mesh.vertices, item['pose'])
        self.hulls = {name: mf.Manifold.hull_points(p) for name, p in self.parts.items()}
        if 'grip_sleeve' in self.parts:
            # Check the optional handheld grips only where they actually fit.
            turned = np.diag([-1., 1., -1., 1.])
            for i, path in enumerate(sorted((H / 'carbon-rod-holders-r138-grip-lengths/exports').glob('R138_*/Lower_Grip-assembly.stl'))):
                g = trimesh.load_mesh(path)
                self.hulls[f'grip {i}'] = mf.Manifold.hull_points(trimesh.transform_points(g.vertices, turned))

    def overlap(self, at, up=0., solids=('mount', 'board', 'lead')):
        """Shared volume of the Wand with each fixed thing at one pose, in cubic mm.

        The ball is meant to touch the jaws, so their shared skin is set aside. — Claude Opus 5.6
        """
        fixed = dict(board=self.board, lead=self.lead)
        fixed['mount'] = self.mount if not up else model.remade(model.flex(self.points, 0., opening(up)), self.faces)
        fixed['mount'] -= mf.Manifold.sphere(model.BALL + (.12 if up else .03), 160).translate(tuple(PIVOT + [0., 0., up]))
        out = {}
        for name in solids:
            for key, solid in dict(self.hulls, ball=self.ball, tube=self.tube).items():
                v = (solid.transform(at[:3]) ^ fixed[name]).volume()
                if v > .02:
                    out[f'{key} / {name}'] = round(v, 3)
        return out

    def limit(self, turn, sign):
        """How far the Wand tilts at one turn before anything touches, in half degrees. — Claude Opus 5.6"""
        for tilt in np.arange(0., 40.1, .5):
            if self.overlap(held(turn, sign * tilt)):
                return float(max(tilt - .5, 0.)), self.overlap(held(turn, sign * tilt))
        return 40., {}


def checks(whole, turns, mount):
    room = Room(whole, mount)
    # The seated clip against the bare keyboard, including the caps pushed fully down.
    seated = dict(case=(room.mount ^ board.case()).volume(), caps=(room.mount ^ room.caps).volume(),
                  pressed_caps=(room.mount ^ room.caps.translate((0., 0., -1.2))).volume(), lead=(room.mount ^ room.lead).volume())
    assert max(seated.values()) < .05, seated
    gap = room.mount.min_gap(room.caps, 5.)
    lead_gap = room.mount.min_gap(room.lead, 8.)
    problems = {}
    for name, poses in (('press', [(ENTRY, 0., u) for u in np.r_[np.linspace(CLEAR, 9.5, 12), np.linspace(9.5, 0., 14)]]),
                        ('park', reversed(release_rest())), ('turn', turns)):
        for turn, tilt, up in poses:
            hit = room.overlap(held(turn, tilt, up), up)
            if hit:
                problems[f'{name} {turn:.1f} {tilt:.1f} {up:.1f}'] = hit
    if SPLIT:
        # Test the actual mesh extents along the tube, not just actor origins.
        # Positive distance is on the hook / XIAO side in the keyboard view.
        spans = {}
        for group, prefix in (('holder', 'keys_'), ('clip', 'cable_'), ('xiao', 'xiao_')):
            depths = np.concatenate([model.WAND_Y - points[:, 1] for name, points in room.parts.items()
                                     if name.startswith(prefix)])
            spans[group] = [round(float(depths.min()), 2), round(float(depths.max()), 2)]
        assert spans['holder'][1] < -model.LONG / 2
        assert spans['clip'][0] > -model.END and spans['xiao'][0] > spans['clip'][1]
        assert spans['xiao'][1] < model.WAND_Y + 325.
    room_to_tilt = {}
    for turn in ((-20., -40., AIM, -60., -90.) if SPLIT else (20., 40., 60., 90.)):
        (raised, a), (lowered, b) = room.limit(turn, 1.), room.limit(turn, -1.)
        room_to_tilt[f'{turn:g}'] = dict(tip_up_deg=raised, stopped_by=sorted(a), tip_down_deg=lowered, then_by=sorted(b))
    parked = room.hulls
    low = min((np.asarray(s.transform(held(0.)[:3]).bounding_box())[2] for s in parked.values()))
    return dict(**({'axial_extents_from_ball_mm': spans} if SPLIT else {}),
                **({'extra_lead_mm': EXTRA_LEAD} if AWAY else {}),
                **({'fork_sweep': board.fork_clearance(room.mount)} if current.short_fork else {}),
                cap_clearance_mm=round(gap, 2), lead_clearance_mm=round(lead_gap, 2), wand_hits=problems,
                tilt_room=room_to_tilt, lowest_part_while_typing_mm=round(float(low), 1),
                caps_top_mm=round(model.REAR + model.RISE, 1), estimates=model.estimates())


def build():
    parts, points, free, faces = model.export()
    doc = inherit()
    whole, turns = keyboard(doc, (points, free, faces))
    result = checks(whole, turns, (points, free, faces))
    assert not result["wand_hits"], result["wand_hits"]
    NEW.write_text(json.dumps(doc, separators=(',', ':'), allow_nan=False) + '\n')
    shown = json.loads(subprocess.check_output(['node', HERE / 'verify143.mjs', PRIOR, NEW, 'split' if SPLIT else 'stock'], text=True))
    write(current.geometry, dict(
        revision=REVISION, physical_fit_verified=False, designed_by=current.designer, guide=sha(NEW), parts=parts,
        assumed_keyboard_mm=dict(width=model.WIDE, depth=model.DEEP, front=model.FRONT, rear=model.REAR, key_pitch=model.PITCH,
                                 key_gap=model.GAP, deck_behind_f_keys=model.LEDGE, cap_height=model.RISE,
                                 f6_f7_gap_right_of_centre=model.CENTRE, port_height=model.PORT[1], plug=model.PLUG),
        ball_on_rod_y_mm=model.WAND_Y, viewer=shown, **result))
    print(json.dumps(dict(result, viewer=shown), indent=1))


def register():
    assert read(current.geometry)['guide'] == sha(NEW)
    assert all(sha(OUT / k) == v for k, v in read(NEW)['sources']['meshes_sha256'].items())
    assert read(ASSEMBLY / 'catalog.json')['current'] in (f'r{current.number-1}', REVISION.lower())
    register_assembly(NEW, REVISION.lower(), LABEL, make_current=True, group_keys=True)
    assert read(current.geometry)['guide'] == sha(NEW)


if __name__ == '__main__':
    if '--register' in sys.argv:
        register()
    else:
        build()
