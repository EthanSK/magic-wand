"""Exercise insertion, service, click and lateral motion on the exported meshes."""
import json
import numpy as np
import interfaces111
import yaw111
from design112 import OUT, LOOP, CASE_GAP, FREE, LIP_DEPTH, Scene, box, both, cheeks
from verify111 import read, key_digest
from check103 import gap, overlap

GUIDE=OUT/'assembly-guide.json'


def features(guide=GUIDE):
    scene=Scene(guide,'pin_hinge')
    deck,arm=scene.at('carrier'),scene.at('cap')
    # The moving loop has no floor. The independent battery rail is below
    # the battery, which never enters the deck's open-ended passage.
    x0,x1,y0,y1=LOOP
    space=both((x0+.01,y0+.01,1.61),(x1-.01,y1-.01,11.11))
    assert overlap(deck,space)==0
    # The lip must reach both board corners at its original working height.
    board=scene.at('sensor').bounding_box()
    crest=arm.slice(19.55).bounds()
    assert crest[0]<=board[0]+.02 and crest[2]>=board[3]-.02
    assert abs(crest[3]-crest[1]-LIP_DEPTH)<.002 and .09<board[1]-crest[3]<.11
    # Compare opposite shoulders above the battery carrier, below the stop.
    wing=box((-34,27,7.28),(-13.65,36.45,11.12))
    left=deck^wing
    right=deck.mirror((1.,0.,0.))^wing
    assert left.volume()>80 and abs(left.volume()-right.volume())<.001
    # Look section by section for detached downward remnants, even if
    # they join the rest of the plate at their top.
    hood=arm^box((-11.1,-11,11.),(11.1,8.25,18.))
    areas=[]
    for z in np.arange(13.7,17.70,.05):
        layer=[s.area() for s in hood.slice(z).decompose()]
        assert layer and min(layer)>1.,(z,layer)
        areas.extend(layer)
    case=scene.at('switch')
    assert abs(gap(arm,case)-CASE_GAP)<.01
    stationary=['board','switch','rounded_locator','connector_locator','housing','sockets',
                'op1_wire','op1_tails','op1_barrels','terminals','plug']
    rails=cheeks()
    gaps={k:gap(rails,scene.at(k)) for k in stationary}
    assert min(gaps.values())>2.
    travel=scene.mod['steps'][17]['samples']
    near=min(gap(rails,scene.at('cap',pose=p)) for p in travel)
    assert near>=FREE-.005,near
    return dict(guide_travel_gap_mm=near,guide_to_fixed_parts_mm=gaps,slot_obstruction_mm3=0,
                lip_xy_mm=np.round(crest,4).tolist(),wing_each_mm3=round(left.volume(),3),
                minimum_skirt_section_mm2=round(min(areas),4))


def run(out=OUT):
    guide=out/'assembly-guide.json'
    info=features(guide)
    print('Local sections',info,flush=True)
    fit=interfaces111.run(guide)
    fit['local']=info
    (out/'fit.json').write_text(json.dumps(fit,indent=2,allow_nan=False)+'\n')
    yaw111.GUIDE=guide
    contacts=yaw111.measure()
    results=dict(key_modules_sha256=key_digest(read(guide)),physical_fit_verified=False,
                 probe_step_deg=.2,probe_limit_deg=2.6,contacts=contacts)
    (out/'yaw.json').write_text(json.dumps(results,indent=2,allow_nan=False)+'\n')
    for label,contact in contacts.items():
        # The actuator approaches the plunger through the shell. This gap
        # includes its tip, unlike the separate rim measurement above.
        assert contact['first']=='carrier' and contact['gaps_mm']['switch']>0,(label,contact)
        assert .30<contact['limits_deg']['carrier']<.75,(label,contact)


if __name__=='__main__':
    run()
