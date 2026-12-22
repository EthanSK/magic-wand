"""Check the exported holder through press, release, retained lift and service."""
import sys
from pathlib import Path
import json
import subprocess
import numpy as np
HERE=Path(__file__).resolve().parent
H=HERE.parent
sys.path.insert(0,str(H/'carbon-rod-holders-r119-guided-paddle'))
import design120 as part
from design119 import axes,Scene,sha,read,prior
from offaxis111 import tilt,spindle,scan
from check103 import gap,overlap
from verify111 import key_digest
from check115 import openings,key_stroke
import interfaces111 as iface
import yaw111


def check_model():
    doc=read(part.NEW)
    assert doc['revision']=='R120'
    source=read(part.GUIDE)
    assert sha(part.GUIDE)==doc['sources']['parent_guide_sha256']
    assert source['revision']=='R119'
    for f,h in doc['sources']['meshes_sha256'].items():
        assert sha(part.OUT/f)==h
    for key,mod in doc['modules'].items():
        prev=source['modules'][key]
        assert mod['steps']==prev['steps'],key
        for name,actor in mod['actors'].items():
            if 'file' not in actor:continue
            a=(part.OUT/actor['file']).resolve()
            b=(part.GUIDE.parent/prev['actors'][name]['file']).resolve()
            assert a==(part.PADDLE if name=='cap' else b),(key,name)
    assert sum(doc['print_components'].values(),[])==['Touch_Paddle']
    subprocess.run(['node',H/'carbon-rod-holders-r111-compact-click/view111.mjs',part.NEW],check=True)
    return key_digest(doc)


def lift(sc,limits):
    # A sticky thumb can take the paddle right up to the slide. Check
    # whether each guide still overlaps its long face there and on return.
    py,pz=spindle(sc)
    sw=sc.at('switch')
    b,c,half=axes(sw)
    m=np.eye(3)
    m[:2,:2]=b.T
    board=np.c_[m,[*(-b.T@c),0.]]
    top=sw.bounding_box()[5]
    seats=[sc.at(k) for k in ('rounded_locator','connector_locator','board')]
    paddle=sc.at('cap')
    side_boxes=[prior.box((min(a*2,a*5),-2.,10.),(max(a*2,a*5),2.,top)) for a in (-1,1)]
    def rotation(deg):
        t=np.deg2rad(-deg)
        u,v=np.cos(t),np.sin(t)
        return [[1,0,0,0],[0,u,-v,py*(1-u)+pz*v],[0,v,u,pz*(1-u)-py*v]]
    results=[]
    for a in np.linspace(0,max(r['catch_deg'] for r in limits),25):
        current=paddle.transform(rotation(a))
        rel=current.transform(board)
        walls=[rel ^ block for block in side_boxes]
        results.append(dict(angle_deg=round(float(a),5),side_overlap_mm=[
            round(max(0.,top-s.bounding_box()[2]),4) for s in walls],
            switch_gap_mm=gap(current,sw),seat_gaps_mm=[gap(current,x) for x in seats]))
    assert min(r['switch_gap_mm'] for r in results)>0
    assert min(min(r['seat_gaps_mm']) for r in results)>.3
    assert min(min(r['side_overlap_mm']) for r in results)>.05
    return results


def measure():
    signature=check_model()
    sc=Scene(part.NEW,'pin_hinge')
    before=Scene(part.GUIDE,'pin_hinge')
    p,sw=sc.at('cap'),sc.at('switch')
    assert len(p.decompose())==1 and p.volume()>0
    lower=prior.box((-10.,-9.,11.),(10.,8.,17.55))
    side=gap(p^lower,sw)
    assert .08<side<.30,side
    keys=key_stroke(part.NEW)
    assert all(v['deck_mm']>1.4 and v['paddle_mm']>.55 for v in keys.values())
    windows=openings(part.NEW)
    for a,b in zip(openings(part.GUIDE),windows):
        assert b['lower_wall_mm']>=a['lower_wall_mm'] and b['over_bar_mm']>=a['over_bar_mm']
        assert b['under_bar_mm']>.40
    print('Side, keys, slide eyes',side,keys,windows,flush=True)
    # The carrier still allows some shift at the pin. The new guide
    # constrains which combinations of shift and yaw can reach the button.
    # Use the unchanged full-service checks and explicitly measure the
    # side limits on the exported mesh before sweeping up to those limits.
    yaw111.GUIDE=part.NEW
    yaw=yaw111.measure()
    axis=np.array([0,*spindle(sc)])
    poses=sc.mod['steps'][17]['samples']
    down=min(poses,key=lambda f:f['plunger'][11])
    mid=min(poses,key=lambda f:abs(f['plunger'][11]-(poses[0]['plunger'][11]+down['plunger'][11])/2))
    old=read(part.GUIDE.parent/'yaw.json')['contacts']
    for name,row in yaw.items():
        assert row['first']=='switch',row
        a=row['limits_deg']['switch']
        assert 0<a<old[name]['limits_deg']['switch']*.65
        sign=-1 if name.endswith('left') else 1
        pose={'rest':poses[0],'middle':mid,'click':down}[name.split('_')[0]]
        body=sc.at('cap',pose=pose)
        mark=body.transform(tilt(axis,0,sign*(a+.015)))^sw
        assert mark.volume()>.000001 and mark.bounding_box()[2]<17.2
        assert overlap(body.transform(tilt(axis,0,sign*(a-.025))),sw)<1e-6
        row['side_contact_bounds']=list(mark.bounding_box())
    angle=min(v['limits_deg']['switch'] for v in yaw.values())-.035
    assert angle>.04
    save('yaw',dict(key_modules_sha256=signature,contacts=yaw,physical_fit_verified=False))
    near=scan(part.NEW,[(0.,0.,0.,sign*angle) for sign in (-1,1)])
    print('Near side stops',near,flush=True)
    assert min(near['minima'].values())>0 and near['max_button_gap_mm']<.01
    fit=interfaces(part.NEW,side)
    save('fit',fit)
    loaded=lift(sc,fit['hinge']['limits'])
    save('guide-check',dict(guide=sha(part.NEW),mesh=sha(part.PADDLE),side_gap_mm=side,
        previous_mm=gap(before.at('cap')^lower,sw),windows=windows,keys=keys,
        retained_lift=loaded,near_stop=near,physical_fit_verified=False))


def save(name,data):
    (part.OUT/(name+'.json')).write_text(json.dumps(data,allow_nan=False,indent=2)+'\n')


def interfaces(src,side):
    # Check tilt, shift, roll and combinations near both stops. Fit the
    # *combined* displacement within the measured lateral travel: adding
    # full shift to full yaw drives a rigid guide through the switch.
    from itertools import product
    from offaxis111 import trials
    offsets=trials(.14)
    # A rotation at the pin shifts the pad by up to 0.78 mm per degree.
    # Reserve 0.06 mm for change through the arc and 0.03 mm for roll.
    # Keep the full 0.15 mm fore-aft test as an independent case.
    adjusted=[]
    for x,y,roll,yaw in offsets:
        amount=abs(x)*.94+abs(y)*.351+abs(roll)*.09+abs(yaw)*.78
        k=min(1.,(side-.06)/max(.001,amount))
        adjusted.append((x*k,y*k,roll*k,yaw*k))
    adjusted.extend((0.,dy,roll,0.) for dy,roll in product((-.15,.15),(-.35,.35)))
    original=iface.trials
    try:
        iface.trials=lambda _:adjusted
        fit=iface.run(src)
    finally:
        iface.trials=original
    test=fit['off_axis']
    assert test['stations']==21 and test['full_travel_mm']>.80
    assert test['minima']['contact']>.06 and test['max_button_gap_mm']<.01
    assert not fit['hinge']['peak_overlaps_mm3']
    assert min(test['minima'][k] for k in ('rounded_locator','connector_locator'))>.4
    fit['checked_offsets_mm_deg']=adjusted
    return fit


if __name__=='__main__':
    if '--register' in sys.argv:
        sig=check_model()
        assert sig==read(part.OUT/'fit.json')['key_modules_sha256']==read(part.OUT/'yaw.json')['key_modules_sha256']
        chk=read(part.OUT/'guide-check.json')
        assert chk['guide']==sha(part.NEW) and chk['mesh']==sha(part.PADDLE)
        prior.register_assembly(part.NEW,'r120',part.LABEL,make_current=True,group_keys=True)
    else:
        measure()
