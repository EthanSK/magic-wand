"""R121 release checks in the fitted assembly, independent of the author probe."""
from pathlib import Path
import sys
import subprocess
import json
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.insert(0, str(H / 'carbon-rod-holders-r120-close-guide'))
import design121 as part
import design120 as ref
from design119 import read, sha, Scene, register_assembly
from verify111 import key_digest
from check103 import gap
from check115 import openings, key_stroke
from offaxis111 import scan
import yaw111
from motion120 import interfaces, lift


def check_export():
    current, previous = read(part.NEW), read(ref.NEW)
    assert current['revision'] == 'R121' and previous['revision'] == 'R120'
    assert current['sources']['parent_guide_sha256'] == sha(ref.NEW)
    assert sum(current['print_components'].values(), []) == ['Touch_Paddle']
    assert current['modules'].keys() == previous['modules'].keys()
    for name, size in current['sources']['meshes_sha256'].items():
        assert sha(part.OUT / name) == size
    for k, module in current['modules'].items():
        old = previous['modules'][k]
        assert module['steps'] == old['steps']
        assert module['actors'].keys() == old['actors'].keys()
        for n, actor in module['actors'].items():
            if 'file' in actor:
                expected = part.PADDLE if n == 'cap' else ref.OUT / old['actors'][n]['file']
                assert (part.OUT / actor['file']).resolve() == expected.resolve(), (k, n)
    subprocess.run(['node', H / 'carbon-rod-holders-r111-compact-click/view111.mjs', part.NEW], check=True)
    return key_digest(current)


def save(stem, data):
    (part.OUT / (stem + '.json')).write_text(json.dumps(data, indent=2, allow_nan=False) + '\n')


def measure():
    sig = check_export()
    sc = Scene(part.NEW, 'pin_hinge')
    cap, switch = sc.at('cap'), sc.at('switch')
    old = Scene(ref.NEW, 'pin_hinge').at('cap')
    assert len(cap.decompose()) == 1 and cap.volume() > old.volume()
    # Verify on the actual exported triangles that the old OP1 contact zone
    # and both guides match the part that stopped the sideways wobble.
    region = ref.box((-8., -10., 11.), (8., 5.15, 18.76))
    a, b = cap ^ region, old ^ region
    changed = abs((a - b).volume()) + abs((b - a).volume())
    print('Changed material in contact zone', changed, flush=True)
    faces = ref.box((-10., -9., 11.), (10., 8., 17.55))
    side = gap(cap ^ faces, switch)
    assert abs(side - gap(old ^ faces, switch)) < .002
    keys = key_stroke(part.NEW)
    assert all(v['deck_mm'] > 1.4 and v['paddle_mm'] > .55 for v in keys.values())
    windows = openings(part.NEW)
    assert windows == openings(ref.NEW) and len(windows) == 2
    yaw111.GUIDE = part.NEW
    yaw = yaw111.measure()
    reference = read(ref.OUT / 'yaw.json')['contacts']
    assert set(yaw) == set(reference)
    for name, row in yaw.items():
        assert row['first'] == 'switch'
        assert abs(row['limits_deg']['switch'] - reference[name]['limits_deg']['switch']) < .002
    angle = min(r['limits_deg']['switch'] for r in yaw.values()) - .035
    assert angle > .04
    near = scan(part.NEW, [(0., 0., 0., sign * angle) for sign in (-1, 1)])
    assert min(near['minima'].values()) > 0 and near['max_button_gap_mm'] < .01
    fit = interfaces(part.NEW, side)
    assert fit['key_modules_sha256'] == sig
    assert min(fit['off_axis']['minima'].values()) > 0
    loaded = lift(sc, fit['hinge']['limits'])
    save('fit', fit)
    save('yaw', dict(key_modules_sha256=sig, contacts=yaw, physical_fit_verified=False))
    save('guide-check', dict(guide=sha(part.NEW), mesh=sha(part.PADDLE), side_gap_mm=side,
         keys=keys, windows=windows, near_stop=near, retained_lift=loaded,
         contact_zone_change_mm3=round(changed, 6), physical_fit_verified=False))
    print('Nominal stroke and minimum gaps', fit['off_axis'], flush=True)


if __name__ == '__main__':
    if '--register' in sys.argv:
        sig = check_export()
        assert sig == read(part.OUT/'fit.json')['key_modules_sha256'] == read(part.OUT/'yaw.json')['key_modules_sha256']
        check = read(part.OUT/'guide-check.json')
        assert check['guide'] == sha(part.NEW) and check['mesh'] == sha(part.PADDLE)
        register_assembly(part.NEW, 'r121', part.LABEL, make_current=True, group_keys=True)
    else:
        measure()
