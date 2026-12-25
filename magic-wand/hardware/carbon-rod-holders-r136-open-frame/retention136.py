"""Rigid-body retention and hinge play checks on the exact exported assembly."""
import itertools
import numpy as np
from design136 import NEW, OUT, Scene, box, sha
from fit136 import tilt, spindle, save


def displacement(obj,other,direction,limit):
    """Distance to first obstruction in a direction, up to a short fixed span."""
    assert (obj^other).volume()<1e-5
    def hit(mm):
        return (obj.translate(tuple(np.multiply(mm,direction)))^other).volume()>1e-5
    hi=next((n for n in np.arange(.05,limit+.001,.05) if hit(n)),None)
    assert hi is not None,direction
    lo=hi-.05
    for _ in range(10):
        mid=(hi+lo)*.5
        if hit(mid):
            hi=mid
        else:
            lo=mid
    return round(float(lo),4)


def check():
    sc=Scene(NEW,'pin_hinge')
    hold=sc.at('carrier')
    rail=sc.at('battery_rails')
    p=sc.at('hinge_pin')
    c=sc.at('pin_clip')
    engagement={}
    # Positive capture on both sides of the centre clip. With it out
    # the withdrawal path is covered by the full assembly sequence.
    for side in [-1,1]:
        dx=displacement(p,c,(side,0,0),2.)
        engagement['axial '+str(side)]=dx
        print('Axial movement before the pin meets the clip',side,dx,flush=True)
        assert dx<.6
    for name,a,b,vector in [('lift at toes',rail,hold,(0,0,1)),('rear withdrawal',rail,p,(0,1,0)),
                            ('pin vertical',p,hold,(0,0,1))]:
        move=displacement(a,b,vector,1.)
        print(name,move,flush=True)
        engagement[name]=move
    assert engagement['rear withdrawal']<1. and engagement['lift at toes']<.3
    # Insertion can take place in the middle of the gap. Measure a
    # real sliding offset instead of counting the seated feet as free air.
    mounted=rail.translate((0,0,.09))
    assert mounted.min_gap(p,1.)>.14
    separation=min(mounted.translate((0.,float(dy),0.)).min_gap(hold,1.) for dy in np.arange(0.,19.01,.25))
    print('Slide at +0.09',separation,flush=True)
    assert separation>.085
    # Test free click and return at off-centre positions, including
    # variation in how high the rail sits. Push a little to either side
    # as well as rolling about the button and yawing about the hinge.
    series=sc.mod['steps'][17]['samples']
    assert series[20]==series[60]
    axis=np.array([0.,*spindle(sc)])
    minima={}
    count=0
    for i in [20,25,30,35,40,45,50,55,60]:
        pose=series[i]
        cap=sc.at('cap',pose=pose)
        button=sc.at('plunger',pose=pose).bounding_box()
        roll_at=np.array([(button[0]+button[3])/2,(button[1]+button[4])/2,button[5]])
        for side,roll,yaw in itertools.product([-.04,.04],[-.35,.35],[-.08,.08]):
            moving=cap.transform(tilt(roll_at,roll,0)).transform(tilt(axis,0,yaw)).translate((side,0.,0.))
            for label,obstacle in [('rail seated low',rail.translate((0,0,-.02))),
                                   ('pin',p),('clip',c),('carrier',hold)]:
                d=moving.min_gap(obstacle,1.)
                minima[label]=min(minima.get(label,1.),d)
            count+=1
    print('Offset click and release',count,minima,flush=True)
    assert min(minima.values())>.015
    save(OUT/'retention.json',dict(assembly=sha(NEW),first_contacts_mm=engagement,
                                  rail_slide_gap_mm=round(float(separation),4),
                                  perturbed_stations=count,minimum_clearances_mm=minima,
                                  real_retention_verified=False))


if __name__=='__main__':
    check()
