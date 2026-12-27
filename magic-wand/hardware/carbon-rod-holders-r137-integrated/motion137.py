"""Test the fitted stack, assembly path and working click from the guide. Dimensions in mm."""
from itertools import product
from math import ceil
import numpy as np

from design137 import inward, RISE, Scene, NEW, OUT, M, box, BED, END, FRONT, BACK, ROOF
from design136 import read, sha, rotate_up, CELL
from fit136 import installed, spindle, tilt, first_lift_extended, cells, scan, save
from retention136 import displacement
from fit126 import op1_entry, seated_lead, routes
from guide137 import OVER, DOWN, UP, AWAY, CLICK


def minimum(table, key, d):
    table[key]=min(table.get(key, 2.), round(d,5))


def insertion(rest,guide=NEW):
    s=Scene(guide,'pin_hinge')
    assert s.mod['steps'][17]['title']==CLICK
    assert not any('battery' in f for step in s.mod['steps'] for f in step['samples'])
    lo={}
    poses={}
    for step in s.mod['steps']:
        name=step['title']
        poses[name]=step['samples']
    # Match the disassembly frames to the installation frames, including the
    # intermediate motion. A hidden battery or a jump here would defeat the test.
    moving=['cap','sensor','connector','gravity_plug','sensor_lead','clip_left','clip_right','post_bar']
    seating='Seat the paddle under the rails'
    for enter,leave in [(OVER,AWAY),(DOWN,UP),(seating,'Free the paddle')]:
        for a,b in zip(poses[enter],reversed(poses[leave]),strict=True):
            assert all(np.allclose(a[k],b[k],atol=.0001) for k in moving)
    for enter,leave in [(OVER,DOWN),(DOWN,seating),(seating,'Slide in the hinge pin')]:
        for k in moving:
            assert np.allclose(poses[enter][-1][k],poses[leave][0][k],atol=.0001),k
    hold=rest['carrier']
    targets={name:rest[name] for name in ('carrier','switch','connector_locator','rounded_locator','board','op1_tails')}
    # Check every animated pose against a common rigid transform, then
    # sample the actual motion more densely than the display needs.
    # There is a small yaw about the hinge during the last stroke.
    travel=inward()
    checks=0
    for title in [OVER,DOWN,seating]:
        track=poses[title]
        height=track[0]['cap'][11]
        for progress,f in zip(np.linspace(0.,1.,len(track)),track):
            m=np.reshape(f['cap'],(3,4))
            for name in moving:
                basis=np.vstack([np.array(poses[seating][-1][name]).reshape(3,4),[0,0,0,1]])
                assert np.allclose(m@basis,np.reshape(f[name],(3,4)),atol=.000005),(title,name)
            if title==OVER:
                assert np.allclose(m[2],[0.,0.,1.,height])
            else:
                ref=travel(1.,(height-RISE)*(1-progress)) if title==DOWN else travel(1-progress)
                assert np.allclose(m,ref,atol=.000005)
        if title==OVER:
            lowest=min(s.at(k,pose=track[0]).bounding_box()[2] for k in moving)
            highest=max(body.bounding_box()[5] for body in targets.values())
            assert lowest>highest+.2,(lowest,highest)
            minimum(lo,'over the rails',lowest-highest)
            continue
        intervals=ceil((height-RISE)/.13) if title==DOWN else 48
        for t in np.linspace(1.,0.,intervals+1):
            pose=travel(1.,t*(height-RISE)) if title==DOWN else travel(t)
            checks+=1
            for name in moving:
                shape=rest[name].transform(pose)
                for k,body in targets.items():
                    a,b=shape.bounding_box(),body.bounding_box()
                    if any(a[i]>b[i+3]+1. or a[i+3]<b[i]-1. for i in range(3)):
                        continue
                    minimum(lo,name+' / '+k,shape.min_gap(body,1.))
            assert (rest['cap'].transform(pose)^rest['plunger']).volume()<1e-5
    print('Paddle route',checks,lo,flush=True)
    assert min(lo.values())>.11,lo
    for action,k,others in [('Slide in the hinge pin','hinge_pin',['carrier','cap','sensor_lead']),
                            ('Press in the pin clip','pin_clip',['carrier','sensor_lead'])]:
        for f in poses[action]:
            item=s.at(k,pose=f)
            for other in others:
                minimum(lo,k+' / '+other,item.min_gap(rest[other],1.))
    # The solid full-diameter cylinder contains every position of the grooved
    # pin in straight insertion from the right. Limit it to the swept X range.
    pin=rest['hinge_pin']
    y,z=spindle(s)
    x0=pin.bounding_box()[0]
    drum=M.cylinder(64,1.5,1.5,96).rotate((0,90,0)).translate((x0,y,z))
    for name in ['carrier','cap']:
        minimum(lo,'pin sweep / '+name,drum.min_gap(rest[name],1.))
    print('Assembly',lo,flush=True)
    assert min(lo.values())>.105,lo
    return dict(stations=checks,minima_mm=lo,pack_fitted_last=True)


def overhead(rest,guide=NEW,limits=(.5,1.6)):
    """Use the fixed carrier itself, with no dummy empty rail, for every test."""
    s=Scene(guide,'press')
    frames=s.mod['steps'][0]['samples']
    assert frames[0]==frames[-1]
    stop=[]
    cap,carrier=rest['cap'],rest['carrier']
    for sign in (-1.,1.):
        block=box((min(0.,sign*15.),26.,16.7),(max(0.,sign*15.),41.,22.))
        tip=carrier^block
        angle=first_lift_extended(cap,tip)
        assert limits[0]<angle<limits[1],angle
        hit=cap.transform(rotate_up(angle+.3)[:3])^tip
        stop.append(dict(angle_deg=round(angle,4),contact_mm3=round(hit.volume(),5)))
        assert hit.volume()>.008
    print('Stops',stop,flush=True)
    assert abs(stop[0]['angle_deg']-stop[1]['angle_deg'])<.02
    variation={}
    for dz in (-.12,0.,.20):
        bound=carrier^box((-15.,26.,16.7),(15.,42.,27.))
        angle=first_lift_extended(cap,bound.translate((0,0,dz)))
        up=(rotate_up(angle)@np.array([0.,-7.45,19.3,1.]))[2]-19.3
        variation[str(dz)]=dict(angle_deg=round(angle,4),end_lift_mm=round(up,4))
    # Occupied envelope, including all of the slot's vertical and lateral
    # tolerance, a projecting end, and the two wires leaving the short pack.
    zone=box((END,FRONT,BED),(15.4,BACK,ROOF))
    lead=box((END+22.,CELL[1]-4.,CELL[2]-1.45),(25.,CELL[1]-1.3,CELL[2]+1.45))
    thumb=M.cylinder(14.,4.5,4.5,64).translate((0.,20.,rest['sensor'].bounding_box()[5]))
    gaps={}
    for f in frames:
        for name in ['thumb','cap','sensor','gravity_plug','connector','sensor_lead','post_bar','clip_left','clip_right']:
            moving=thumb.transform(np.array(f['cap']).reshape(3,4)) if name=='thumb' else s.at(name,pose=f)
            for key,fixed in [('frame',carrier),('battery',zone),('leads',lead)]:
                d=moving.min_gap(fixed,1.6)
                minimum(gaps,key+' / '+name,d)
                if name=='cap' and key=='frame' and f['cap'][6]<=0.:
                    minimum(gaps,'click',d)
    print('Clearances',gaps,flush=True)
    assert gaps['frame / cap']>0. and gaps['click']>.175
    assert min(v for k,v in gaps.items() if k!='frame / cap')>.17
    return dict(stops=stop,stop_variation_mm=variation,minimum_clearance_mm=gaps,frames=len(frames))


def retention(rest,guide=NEW):
    s=Scene(guide,'pin_hinge')
    p,c=rest['hinge_pin'],rest['pin_clip']
    h=rest['carrier']
    engagement={}
    for side in [-1,1]:
        dx=displacement(p,c,(side,0,0),2.)
        engagement['pin to clip '+str(side)]=dx
        assert dx<.6
        cap=rest['cap']
        shift=displacement(cap,h,(side,0,0),1.)
        engagement['barrel to side '+str(side)]=shift
        assert .125<shift<.35
        overlap=(cap.translate((side*(shift+.08),0,0))^h)
        engagement['bearing contact volume at +0.08 '+str(side)]=round(overlap.volume(),5)
        assert overlap.volume()>.22
    # How far could the paddle rise AND slide along the entry slope
    # if both the pin and the barrel took up all of their free play?
    direction=(0.,-2**-.5,2**-.5)
    slide=displacement(p,h,direction,1.)+displacement(cap,p,direction,1.)
    assert slide<.40,slide
    engagement['diagonal play bound mm']=round(slide,4)
    engagement['pin vertical']=displacement(p,h,(0,0,1),1.)
    axis=np.array([0.,*spindle(s)])
    minima={}
    count=0
    for f in s.mod['steps'][17]['samples'][20::5]:
        cap=s.at('cap',pose=f)
        b=s.at('plunger',pose=f).bounding_box()
        pivot=np.array([(b[0]+b[3])/2,(b[1]+b[4])/2,b[5]])
        for side,roll,yaw in product([-.04,.04],[-.35,.35],[-.08,.08]):
            moving=cap.transform(tilt(pivot,roll,0)).transform(tilt(axis,0,yaw)).translate((side,0.,0.))
            for label,fixed in [('pin',p),('clip',c),('carrier',h),('housing',rest['switch'])]:
                minimum(minima,label,moving.min_gap(fixed,1.))
            count+=1
    print('Bearing',engagement,'tilt',minima,flush=True)
    assert min(minima.values())>.015
    return dict(first_contacts=engagement,tilted_poses=count,minimum_clearance_mm=minima,
                hand_tested=False)


def test(guide=NEW,limits=(.5,1.6)):
    """Use one assembly for installation, fit, travel and return. GPT-6.3 Astra."""
    rest=installed(guide)
    result=dict(guide=sha(guide),hand_fit_verified=False)
    result['assembly']=insertion(rest,guide)
    result['lift']=overhead(rest,guide,limits)
    result['play']=retention(rest,guide)
    dfr=Scene(guide,'dfr')
    result['plug']=op1_entry(dfr)
    result['routed_lead']=seated_lead(dfr,[rest['carrier'],rest['cap']])
    fixed=['sensor','cap','post_bar','clip_left','clip_right','gravity_plug','connector','sensor_lead']
    result['sockets']=routes(dfr,Scene(guide,'key'),rest,{k:rest[k] for k in fixed},entry=False)
    result['off_centre']=check=scan(guide,list(product([0.],[0.],[-.35,0.,.35],[-.12,0.,.12])))
    assert min(check['minima'].values())>0 and check['max_button_gap_mm']<.025,check
    print('Travel',check['minima'],flush=True)
    save(guide.parent/'motion.json',result)
    return result


if __name__=='__main__':
    test()
