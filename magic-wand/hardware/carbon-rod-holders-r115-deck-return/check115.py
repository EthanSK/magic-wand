"""Independent motion, tilt and clearance checks on the two exported parts."""
import json
import re
import numpy as np
from design115 import OUT, GUIDE, box, read, Scene, both
from check103 import overlap, gap
from verify111 import key_digest
from offaxis111 import tilt
import interfaces111
import yaw111

NEW = OUT/'assembly-guide.json'


def key_stroke(guide):
    # Same conservative rectangular envelope as the guide. Traverse the
    # whole stroke in one swept solid, also leaning towards the paddle.
    # Drift, tilt and the 3.5 mm stress stroke are sensitivity tests.
    src = (guide.parents[2]/'carbon-rod-holders/assembly/assembly-data.mjs').read_text()
    def value(name):
        return json.loads(re.search(r'const '+name+r' = ([^;]+);',src).group(1))
    a,b = np.array(value('CHOC_CAP_OUTLINE'))/2
    base = value('CHOC_STEM_TOP')
    cap = box((-a,-b,base),(a,b,base+value('CHOC_CAP_RISE')))
    key = Scene(guide,'key')
    sc = Scene(guide,'pin_hinge')
    deck = key.part('carrier') ^ box((-31,-10,11.),(31,10,18.))
    result = {}
    for idx,sign in [(0,1),(2,-1)]:
        m = np.array(key.mod['steps'][-1]['samples'][-1]['switch_'+str(idx)]).reshape(3,4)
        start = cap.transform(m)
        joint = m[:,3]+[0,0,base]
        for case,lean,shift in [('centred',0,0),('inward',3,.6)]:
            first = start.transform(tilt(joint,sign*lean,0)).translate((sign*shift,0,0))
            sweep = (first+first.translate((0,0,-3.5))).hull()
            deck_gap = gap(sweep,deck)
            presses = sc.mod['steps'][17]['samples']
            # Both the paddle and key can be pressed at once.
            paddle = min(gap(sweep,sc.at('cap',pose=p)) for p in presses)
            result[str(idx)+'_'+case] = dict(deck_mm=deck_gap,
                deck_overlap_mm3=round(overlap(sweep,deck),4),paddle_mm=paddle)
    return result


def openings(guide):
    sc = Scene(guide,'pin_hinge')
    pad,bar = sc.at('cap'),sc.at('paddle_stop')
    rows = []
    for side in [-1,1]:
        # Look through the central load-bearing part of each moving loop.
        # Read actual material heights, independent of source constants.
        x = side*9.35
        section = box((x-.80,28.21,8.),(x+.80,30.59,15.2))
        lower,upper = sorted((pad ^ section).decompose(),key=lambda s:s.bounding_box()[2])
        floor,roof = lower.bounding_box()[5],upper.bounding_box()[2]
        stick = (bar ^ section).bounding_box()
        rows.append(dict(side=side,opening_mm=round(roof-floor,3),
            lower_wall_mm=round(floor-lower.bounding_box()[2],3),
            under_bar_mm=round(stick[2]-floor,3),over_bar_mm=round(roof-stick[5],3)))
    return rows


def local():
    previous,changed = [openings(p) for p in (GUIDE,NEW)]
    print('Windows',previous,changed,flush=True)
    for old,new in zip(previous,changed):
        assert new['lower_wall_mm']>=old['lower_wall_mm']>=1.59
        assert new['opening_mm']>=3.59 and new['under_bar_mm']>.80
        assert new['over_bar_mm']>old['over_bar_mm']
    sc = Scene(NEW,'pin_hinge')
    # The key platforms stand 1.05 mm above the central deck. Compare
    # the entire area to the pre-guide solid, including the raised seat.
    patch = both((10.70,-3.75,10.84),(12.36,6.29,16.6))
    face = sc.at('carrier') ^ patch
    original = Scene(NEW.parents[2]/'carbon-rod-holders-r111-compact-click/exports/assembly-guide.json','pin_hinge')
    before = original.at('carrier') ^ patch
    assert (face-before).volume()+(before-face).volume()<.001
    assert face.bounding_box()[5]<12.18
    rim = sc.at('cap') ^ box((-11,-10,11.),(11,7.61,17.69))
    assert abs(sc.at("sensor").bounding_box()[1]-sc.at("cap").bounding_box()[1])<.001
    sections = [s for z in np.arange(15.34,17.70,.05) for s in rim.slice(z).decompose()]
    assert min(s.area() for s in sections)>12. and len(sections)==96
    print('Rim',rim.bounding_box(),flush=True)
    before,after = [key_stroke(p) for p in (GUIDE,NEW)]
    print('Keys',before,after,flush=True)
    assert all(v['deck_mm']>1.4 and v['paddle_mm']>.55 for v in after.values())
    assert all(before[k]['deck_mm']<after[k]['deck_mm'] for k in before)
    return dict(old_windows=previous,windows=changed,old_keys=before,keys=after,
                min_wall_area_mm2=round(min(s.area() for s in sections),4))


def run():
    report = local()
    result = interfaces111.run(NEW)
    result['local'] = report
    assert not result['hinge']['peak_overlaps_mm3']
    assert result['off_axis']['minima']['contact']>0
    (OUT/'fit.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    yaw111.GUIDE = NEW
    contacts = yaw111.measure()
    yaw = dict(key_modules_sha256=key_digest(read(NEW)),physical_fit_verified=False,
               probe_step_deg=.2,probe_limit_deg=2.6,contacts=contacts)
    (OUT/'yaw.json').write_text(json.dumps(yaw,indent=2,allow_nan=False)+'\n')
    for k,probe in contacts.items():
        assert probe['first']=='carrier' and probe['gaps_mm']['switch']>0,(k,probe)


if __name__=='__main__':
    run()
