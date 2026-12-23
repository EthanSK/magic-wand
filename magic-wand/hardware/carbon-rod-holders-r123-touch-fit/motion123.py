"""Independent checks on the exported, assembled surfaces, in millimetres."""
import sys
import subprocess
import json
import numpy as np
import design123 as part
from design121 import NEW as REFERENCE, OUT as OLD, Scene, read, sha, box, register_assembly
from verify111 import key_digest
from check103 import gap
from check115 import openings, key_stroke
from offaxis111 import scan
import yaw111
from motion120 import interfaces, lift


def check_export():
    doc, base = read(part.NEW), read(part.GUIDE)
    assert doc['revision'] == 'R123' and base['revision'] == 'R122'
    assert doc['sources']['parent_guide_sha256'] == sha(part.GUIDE)
    assert sum(doc['print_components'].values(), []) == part.NAMES
    assert doc['modules'].keys() == base['modules'].keys()
    for name, digest in doc['sources']['meshes_sha256'].items():
        assert sha(part.OUT/name) == digest
    for name, mod in doc['modules'].items():
        ref = base['modules'][name]
        assert mod['steps'] == ref['steps']
        assert mod['actors'].keys() == ref['actors'].keys()
        for actor, row in mod['actors'].items():
            for k in ('file','morphFile'):
                if k not in row:
                    continue
                target = part.GUIDE.parent/ref['actors'][actor][k]
                if k == 'file':
                    target = part.CHANGES.get(actor, target)
                assert (part.OUT/row[k]).resolve() == target.resolve()
    subprocess.run(['node',part.H/'carbon-rod-holders-r111-compact-click/view111.mjs',part.NEW],check=True)
    return key_digest(doc)


def play(moving, fixed):
    """One axis at a time to first interference. No force or rocking model."""
    def travel(direction):
        a, b = 0., .55
        for _ in range(14):
            mid = (a+b)/2
            if (moving.translate(direction*mid)^fixed).volume() > 1e-6:
                b = mid
            else:
                a = mid
        assert .01 < a < .54
        return round(a, 4)
    return {k:[travel(s*n) for s in (-1,1)] for k,n in zip('xy',np.eye(3))}


def twist(board, bar):
    """Free rotation of the PCB about the hole midpoint, posts fixed."""
    y = 16.65
    limits = []
    for sign in (-1,1):
        low,high = 0.,4.
        for _ in range(14):
            angle = (low+high)*.5
            tilted = board.translate((0,-y,0)).rotate((0.,0.,sign*angle)).translate((0,y,0))
            if (tilted^bar).volume() > 1e-6:
                high = angle
            else:
                low = angle
        assert 0 < low < 3.95
        limits.append(round(low,4))
    return limits


def seating(scene):
    bar, sensor, cap = (scene.at(k) for k in ['post_bar','sensor','cap'])
    return dict(board_on_posts_mm=play(bar,sensor), bar_in_paddle_mm=play(bar,cap),
                post_to_board_mm=gap(bar,sensor), board_twist_deg=twist(sensor,bar))


def save(name, report):
    (part.OUT/(name+'.json')).write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')


def measure():
    sig = check_export()
    sc, old = [Scene(g,'pin_hinge') for g in (part.NEW,REFERENCE)]
    cap, switch = sc.at('cap'), sc.at('switch')
    for name in part.CHANGES:
        assert len(sc.at(name).decompose()) == 1
    # Bound both switch guides, the touch end and the small contact oval.
    zone = box((-12.,-10.,8.),(12.,11.,21.))
    a,b = cap^zone,old.at('cap')^zone
    diff = abs((a-b).volume()) + abs((b-a).volume())
    assert diff < .002, diff
    faces = box((-10.,-9.,11.),(10.,8.,17.55))
    side = gap(cap^faces,switch)
    assert abs(side-gap(old.at('cap')^faces,switch)) < .002
    baseline, now = seating(old),seating(sc)
    print('Insertion fit',baseline,now,flush=True)
    assert now['post_to_board_mm'] > .07
    assert sum(now['board_twist_deg']) < sum(baseline['board_twist_deg'])
    for axis in 'xy':
        assert sum(now['board_on_posts_mm'][axis]) < sum(baseline['board_on_posts_mm'][axis])
    keys = key_stroke(part.NEW)
    assert all(v['deck_mm']>1.4 and v['paddle_mm']>.55 for v in keys.values())
    windows = openings(part.NEW)
    print('Stop',windows,flush=True)
    assert len(windows) == 2
    for current, prior in zip(windows,openings(REFERENCE)):
        assert current['lower_wall_mm'] >= prior['lower_wall_mm']
        assert current['over_bar_mm'] == prior['over_bar_mm']
        assert .45 <= current['under_bar_mm'] < prior['under_bar_mm']
    yaw111.GUIDE = part.NEW
    yaw = yaw111.measure()
    reference = read(OLD/'yaw.json')['contacts']
    assert set(yaw) == set(reference)
    for name,row in yaw.items():
        assert row['first'] == 'switch'
        assert abs(row['limits_deg']['switch']-reference[name]['limits_deg']['switch']) < .002
    angle = min(r['limits_deg']['switch'] for r in yaw.values()) - .035
    assert angle > .04
    near = scan(part.NEW,[(0.,0.,0.,sign*angle) for sign in (-1,1)])
    assert min(near['minima'].values()) > 0 and near['max_button_gap_mm'] < .01
    fit = interfaces(part.NEW,side)
    assert fit['key_modules_sha256'] == sig and min(fit['off_axis']['minima'].values()) > 0
    historical = read(OLD/'fit.json')
    for x,y in zip(fit['hinge']['limits'],historical['hinge']['limits']):
        assert 2 < x['catch_deg'] < y['catch_deg'] and x['cap_to_stop_mm'] > .20
    assert abs(fit['off_axis']['full_travel_mm']-historical['off_axis']['full_travel_mm']) < .002
    loaded = lift(sc,fit['hinge']['limits'])
    save('fit',fit)
    save('yaw',dict(key_modules_sha256=sig,contacts=yaw,physical_fit_verified=False))
    save('guide-check',dict(guide=sha(part.NEW),mesh=sha(part.PADDLE),side_gap_mm=side,
         keys=keys,windows=windows,near_stop=near,retained_lift=loaded,
         previous=baseline,current=now,contact_zone_change_mm3=round(diff,6),physical_fit_verified=False))


if __name__ == '__main__':
    if '--register' in sys.argv:
        sig = check_export()
        assert sig == read(part.OUT/'fit.json')['key_modules_sha256'] == read(part.OUT/'yaw.json')['key_modules_sha256']
        check = read(part.OUT/'guide-check.json')
        assert check['guide'] == sha(part.NEW) and check['mesh'] == sha(part.PADDLE)
        register_assembly(part.NEW,'r123',part.LABEL,make_current=True,group_keys=True)
    else:
        measure()
