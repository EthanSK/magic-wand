"""Build the actual Wand Assembly, including the push-in motion underneath."""
from copy import deepcopy
from hashlib import sha256
import json
import os
import sys

import numpy as np

from clips146 import H, NEW, OUT, DONOR, PART, PRIOR, REVISION, r108, M
from leads146 import STAGES, keys, tube, cable

VIEWER = H / 'carbon-rod-holders/assembly'
sys.path.insert(0, str(VIEWER))
from register_assembly import register_assembly
from tempfile import NamedTemporaryFile
from hinge129 import verify as long_hinge

STATUS = 'R146 · Two keys and wire clips'
LABEL = 'R146 · Key wire clips + keyboard mount'


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text())


def inherit():
    before = sha(PRIOR)
    assert read(PRIOR.parent/'geometry145.json')['guide'] == before
    doc = read(PRIOR)
    table = doc['sources']['meshes_sha256']
    seen, hashes = {}, {}
    trials = [t['module'] for t in doc['gripTrials'] if 'module' in t]
    for mod in [*doc['modules'].values(), *trials]:
        for actor in mod['actors'].values():
            for field in ('file', 'morphFile'):
                if field not in actor:
                    continue
                old = actor[field]
                original = (PRIOR.parent/old).resolve(strict=True)
                if old not in seen:
                    seen[old] = sha(original)
                    assert table[old] == seen[old], old
                current = PART if original == DONOR.resolve() else original
                rel = os.path.relpath(current, OUT)
                hashes[rel] = sha(PART) if current == PART else seen[old]
                actor[field] = rel
                if current == PART:
                    actor['label'] = 'Two-key holder with wire clips and battery rails'
                    if mod.get('status', '').startswith('R141'):
                        mod['status'] = STATUS
    assert seen == table and PART.name in hashes and not doc['physical_fit_verified']
    doc.update(revision=REVISION, sources=dict(parent_guide_sha256=before, meshes_sha256=hashes))
    return doc


def model(doc, filename, shape, label, color):
    directory = OUT/'guide'
    directory.mkdir(exist_ok=True)
    path = directory/filename
    r108.save(path, shape)
    name = os.path.relpath(path, OUT)
    doc['sources']['meshes_sha256'][name] = sha(path)
    return dict(file=name, label=label, color=color)


def fixtures(doc, fitted):
    """These wires and small solder fillets are visual references, never plate parts."""
    parts, moving = {}, {}
    curves = [dict(keys(fitted, state)) for state in STAGES]
    for key, line in curves[-1].items():
        _, index, role = key.split('_')
        name = ('Left' if index == '0' else 'Right') + ' key ' + role
        color = '#343a49' if role == 'ground' else '#52ceef'
        parts[key] = model(doc, key+'.stl', cable(line), name, color)
        # Use a constant ring and index order for the entire animation.
        vertices, faces = tube(line, n=10)
        base = dict(vertices=vertices.astype(float).round(4).tolist(), faces=faces.tolist())
        targets = []
        for pose in curves[:-1]:
            v, same = tube(pose[key], n=10)
            assert np.array_equal(same, faces)
            targets.append(dict(vertices=v.astype(float).round(4).tolist()))
        moving[key] = dict(geometry=base, morphGeometries=targets, label=name, color=color)
        foot = M.sphere(.76,24).scale((1.,1.,.70)).translate(line[0]+[0.,0.,.17])
        joint = key.replace('lead_', 'solder_')
        parts[joint] = model(doc, joint+'.stl', foot, name+' joint (example)', '#b2b6c3')
    return parts, moving


def detail(press, moving):
    sample = deepcopy(press['steps'][0]['samples'][0])
    actors = {**press['actors'], **moving}
    # The wire is installed before the battery and the rod. The final view
    # includes the battery and the complete press and release for clearance.
    def motion(start, end, number):
        path = []
        for t in np.linspace(start, end, number):
            frame = deepcopy(sample)
            frame.pop('battery', None)
            weights = np.maximum(1.-abs(np.arange(len(STAGES)-1)-t),0.).round(6).tolist()
            frame['morphs'].update({key: weights for key in moving})
            path.append(frame)
        return path
    last = len(STAGES)-1
    seated = motion(last, last, 1)
    steps = [
        dict(title='Find the two clips on each side',
             caption='Each key has two wires. The blue line shows the signal wire and the dark line shows ground. Both go through both clips on that side.',
             duration=1.7, samples=seated),
        dict(title='Take the wires out',
             caption='Feed in slack from the hinge end. Ease the wires towards the holder, then out through the two side openings. Leave the solder joints still.',
             duration=3.5, samples=motion(last,0,61)),
        dict(title='Slip the wires back in',
             caption='Make a shallow S with the loose wires. The clip near the key opens towards the rod. The clip near the hinge opens the other way.',
             duration=2.6, samples=motion(0,2,31)),
        dict(title='Settle the wires behind the lips',
             caption='Straighten each pair along the holder. Leave the wires side by side, with slack at each end. Keep any splice outside the clips.',
             duration=2.9, samples=motion(2,last,46)),
        {**deepcopy(press['steps'][0]), 'title':'Check that the touchpad clicks freely',
         'caption':'Fit the battery last. Check that the touchpad springs back and that the cables stay clear of the rod and the moving parts.'},
    ]
    return dict(label='Wire clips underneath', status=STATUS,
                note='Fit the wires with the holder off the rod and the battery disconnected. The routes and colours are examples.',
                rotation=[-.30, float(np.pi), -.08], frameBounds=[[-19,10,0],[19,49,12]],
                actors=actors, stagedActors=True, steps=steps,
                helperActions=[dict(id='key-wires', hideLabel='Hide key wires',
                                    showLabel='Show key wires', actors=list(moving))])


def build():
    doc = inherit()
    mods = doc['modules']
    press, key = mods['press'], mods['key']
    parts, moving = fixtures(doc, press['steps'][0]['samples'][0])
    # The actual key sequence supplies the whole-Wand and assembled views.
    for owner, prefix in [('press',''), ('key',''), ('keyboard','keys_')]:
        mod = mods[owner]
        mod['actors'].update({prefix+k:v for k,v in parts.items()})
        for step in mod['steps']:
            for f in step['samples']:
                if prefix+'carrier' not in f:
                    continue
                if owner == 'key' and step is not mod['steps'][-1]:
                    continue
                f.update({prefix+k:f[prefix+'carrier'] for k in parts})
    assert key['steps'][-1]['title']=='Slide in the battery'
    fitted = deepcopy(key['steps'][-2]['samples'][-1])
    fitted.update({k:fitted['carrier'] for k in parts})
    key['steps'].insert(-1, dict(
        title='Tuck the key wires into the clips', duration=2.8,
        caption='Tuck each pair under the two clips on its side. Choose Wire clips underneath to see how the wires go in.',
        samples=[fitted]))
    mods['wire_clips'] = detail(press, moving)
    with NamedTemporaryFile('w', dir=OUT, delete=False) as f:
        json.dump(doc, f, separators=(',',':'), allow_nan=False)
        f.write('\n')
    os.chmod(f.name, 0o644)
    os.replace(f.name, NEW)
    print('Locked hinge', long_hinge(NEW))
    print('Guide', sha(NEW), len(doc['sources']['meshes_sha256']), 'files')


def publish():
    assert read(VIEWER/'catalog.json')['current'] in ('r145','r146')
    long_hinge(NEW)
    assert read(OUT/'fit.json')['guide'] == sha(NEW)
    before = sha(NEW)
    register_assembly(NEW, REVISION.lower(), LABEL, make_current=True, group_keys=True)
    assert before == sha(NEW)


if __name__ == '__main__':
    if sys.argv[1:] == ['--register']:
        publish()
    else:
        build()
