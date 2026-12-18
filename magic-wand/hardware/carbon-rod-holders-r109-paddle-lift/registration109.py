"""Measure whether the two physical sides have different room to move."""
import json
import numpy as np
from plate109 import OUT, DONOR
from motion104 import box
from check103 import solid, gap, d, overlap


def measure(guide):
    view=json.loads(guide.read_text())['modules']['pin_hinge']
    pose=view['steps'][16]['samples'][-1]

    def get(k):
        piece=solid(guide.parent/view['actors'][k]['file'])
        return piece.transform(np.array(pose[k]).reshape(3,4))

    p,h,bar,board,button,chip,clip,pin=map(get,(
        'cap','carrier','paddle_stop','board','plunger','sensor','pin_clip','hinge_pin'))
    centred={}
    for name,part in [('paddle',p),('sensor',chip),('pin',pin),('plunger',button)]:
        lo,hi=part.bounding_box()[::3]
        centred[name]=round(float((hi+lo)/2),4)
    assert all(abs(centred[k])<.001 for k in ('paddle','sensor','pin'))
    values={}
    for station,limits in [('barrel',(39,48,6,19)),('fins',(25,34,6,14.5))]:
        sides={}
        for side in (-1,1):
            sub=p^box(*sorted([side*22,0]),*limits)
            lo,hi=0,1.
            for _ in range(13):
                mid=(lo+hi)/2
                if overlap(sub.translate([side*mid,0,0]),h)>.00001:
                    hi=mid
                else:
                    lo=mid
            sides[str(side)]=round(lo,4)
        assert abs(sides['-1']-sides['1'])<.005
        values[station]=sides
    # Check the extremes that the hinge could drift to. Do not treat a
    # resting side gap as evidence the OP1 guides are centring the paddle.
    room=min(values['barrel'].values())
    ends=[]
    for side in (-1,1):
        at=p.translate([side*room,0,0])
        row=dict(side=side,board=gap(at,board),stop=gap(at,bar),clip=gap(at,clip))
        assert min(row[k] for k in ('board','stop','clip'))>0
        ends.append(row)
    return dict(centre_x_mm=centred,travel_to_first_interference_mm=values,
                neutral_board_clearance_mm=gap(p,board),at_drift_limit_mm=ends)


if __name__=='__main__':
    result=dict(baseline=measure(DONOR),updated=measure(OUT/'assembly-guide.json'),
                actual_alignment_verified=False)
    print(result)
    (OUT/'registration.json').write_text(json.dumps(result,indent=1)+'\n')
