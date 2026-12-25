"""Audit exported solids and poses, independently of the printable plate."""
import itertools
import subprocess
import numpy as np
import trimesh
from design136 import (OUT,PRIOR,NEW,CHANGES,SADDLE,Scene,read,sha,PAIR,box,relief,
                       M,REAR_RADIUS,CELL,END,MOUTH,rotate_up,first_lift,START,LEAVE)
from design125 import CY
from design111 import PIVOT
from hinge129 import verify
from kit111 import save
from play135 import first_contact
from offaxis111 import tilt, scan, spindle


def sources():
    doc,old=read(NEW),read(PRIOR)
    assert read(PRIOR.parent/'fit.json')['guide']==sha(PRIOR)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    assert 'paddle_stop' not in str(doc) and 'Lift_Stop_Bar' not in str(doc)
    assert 'Battery_Rails' in doc['print_components']['keys']
    for rel,digest in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/rel)==digest,rel
    for name,m in doc['modules'].items():
        for k,a in m['actors'].items():
            if 'file' not in a:
                continue
            target=SADDLE if k=='battery_rails' else CHANGES.get(k,PRIOR.parent/old['modules'][name]['actors'][k]['file'])
            assert (OUT/a['file']).resolve()==target.resolve()
        for s in m['steps']:
            assert all(set(f)-{'morphs'}<=set(m['actors']) for f in s['samples'])
    for file in (*CHANGES.values(),SADDLE):
        mesh=trimesh.load_mesh(file)
        assert mesh.is_volume and mesh.is_watertight and len(mesh.split())==1,file
    return verify(NEW)


def installed(path):
    s=Scene(path,'press')
    return {k:s.at(k,-1) for k,o in s.mod['actors'].items() if 'file' in o}


def mass(old,new):
    # Non-overlapping cuts. The line between two zones can run through a rib.
    zones={'hinge_end_and_rails':box((-36,24,-8),(36,45,31)),
           'rod_and_finger_side':box((-36,-22,-8),(36,24,6.42)),
           'upper_diagonals':PAIR(box((13.7,9.20,6.42),(36,24,15))),
           'key_surrounds':PAIR(box((13.7,-22,6.42),(36,9.20,15)))}
    def breakdown(rest,rails):
        main=rest['carrier']
        parts={name:(region^main).volume() for name,region in zones.items()}
        parts['central_deck']=main.volume()-sum(parts.values())
        if rails:
            parts['hinge_end_and_rails']+=rest['battery_rails'].volume()
        parts['holder_total']=sum(parts.values())
        for nm in ('carrier','battery_rails','cap','paddle_stop','hinge_pin'):
            parts[nm]=rest[nm].volume() if nm in rest else 0.
        parts['changed_set']=sum(parts[k] for k in ['holder_total','cap','paddle_stop','hinge_pin'])
        return {k:round(v*.00127,5) for k,v in parts.items()}
    pre=breakdown(old,False)
    post=breakdown(new,True)
    windows,holes=relief()
    assert (new['carrier']^(windows+holes)).volume()<.001
    assert len((old['carrier']^holes).decompose())==4
    return dict(model='Full solid PETG at 1.27 g per cm3, no print aids',before_g=pre,after_g=post,
                savings_g={k:round(pre[k]-post[k],5) for k in pre},
                window_g=round((old['carrier']^windows).volume()*.00127,4),
                diamond_g=round((old['carrier']^holes).volume()*.00127,4))


def ring_checks(a,b):
    # Radial opening in actual STL cross sections, rod running along Y.
    def stations(body):
        section=body.rotate((90.,0.,0.))
        def bore(y):
            points=np.vstack(section.slice(y).to_polygons())
            return round(float(np.linalg.norm(points,axis=1).min()*2),4)
        return {str(y):bore(y) for y in [9.01,9.3,9.6,10.,12.2,15.,20.,29.06,29.3,29.6,31.,32.,32.4,32.8,34.,36.]}
    before,after=stations(a),stations(b)
    assert 8.31<after['9.01']<8.42 and after['32.8']>8.5
    for y in ['9.6','10.0','12.2','15.0','20.0','34.0','36.0']:
        assert abs(before[y]-after[y])<.01,y
    for y in ['29.6','31.0','32.0']:
        assert abs(after[y]-2*REAR_RADIUS)<.01 and abs(before[y]-8.)<.01,y
    for lo,mid,hi in [('10.0','9.3','9.01'),('31.0','29.3','29.06'),('32.0','32.4','32.8')]:
        assert after[lo]<after[mid]<after[hi]
    # No bridge across the expansion gap, even in the relaxed state.
    splits=[]
    for lo,hi in [(9.,12.36),(29.05,35.97)]:
        def gap(part):
            jaws=(part^box((-1.45,lo,-6.),(1.45,hi,-3.50))).decompose()
            left,right=sorted(p.bounding_box() for p in jaws)
            return right[0]-left[3]
        assert gap(b)>1.25 and abs(gap(a)-gap(b))<.005
        splits.append(round(gap(b),4))
    return dict(before_diameter_mm=before,after_diameter_mm=after,split_mm=splits,slip_torque_tested=False)


def preserved(old,new):
    # Only the rod bore and open windows may change below the pivot.
    rings=ring_checks(old['carrier'],new['carrier'])
    rims=box((-4.4,8.95,-4.4),(4.4,9.55,4.4))+box((-4.4,29.,-4.4),(4.4,32.85,4.4))
    box_low=box((-35,-22,-6),(35,24.99,27))-rims
    delta=(old['carrier']^box_low)-(new['carrier']^box_low)
    windows,holes=relief()
    assert (delta-(windows+holes)).volume()<.006
    assert ((new['carrier']^box_low)-old['carrier']).volume()<.006
    for k in ('cap','hinge_pin'):
        band=(box((-15,-10,7),(15,25.83,25)) if k=='cap'
              else box((-10.25,35.,10.),(10.25,41.,16.)))
        a,b=[r[k]^band for r in (old,new)]
        assert (a-b).volume()+(b-a).volume()<.008,k
    # R135 seat, board and all four guide faces are unchanged.
    top=box((-14,-10,18.8),(14,31,23))
    for a,b in [(new,old),(old,new)]:
        assert ((a['cap']^top)-b['cap']).volume()<.008
    sensor=new['sensor']
    band=box((-15.,-12.,19.302),(15.,31.,20.898))
    board=sensor^band
    wall=new['cap']^band
    side=[first_contact(board,wall,'side_mm',d,CY) for d in [-1,1]]
    assert max(side)<.143,side
    return dict(rod=rings,side_play_per_direction_mm=side,unchanged_centre_groove_mm=20.5,
                op1_seats_unchanged=True,guides=4)


def cells(rest):
    a=rest['battery_rails']
    result={}
    x0=END+.25
    for length in range(22,28):
        x1=x0+length
        blank=box((x0,CELL[1]-5.9,CELL[2]-1.95),(x1,CELL[1]+5.9,CELL[2]+1.95))
        # The union of all positions traversed between fitted and free.
        track=box((x0,CELL[1]-5.9,CELL[2]-1.95),(x1+34,CELL[1]+5.9,CELL[2]+1.95))
        gap=track.min_gap(a,1.)
        assert gap>.18,gap
        upper=blank.bounding_box()[5]
        lower=blank.bounding_box()[2]
        # Measure the outer 4 mm at either end, including any projection.
        # Count only material supporting both a front and rear 2 mm strip.
        seats={}
        for label,x in [('blind',x0),('entrance',x1-4.)]:
            for edge,y in [('front',29.1),('rear',38.7)]:
                for face,z in [('bed',lower-.38),('roof',upper+.25)]:
                    zone=box((x,y,z),(x+4.,y+2.,z+.05))
                    seats[label+' '+edge+' '+face]=round((a^zone).volume()/.05,4)
        print(length,seats,flush=True)
        assert min(seats.values())>1.,seats
        result[str(length)]=dict(edge_patches_mm2=seats,nominal_path_clearance_mm=round(gap,4),
                                 projection_mm=round(x1-MOUTH,4))
    # Lead envelope follows the exposed end out through the mouth.
    corridor=box((x0+22,CELL[1]-4.,CELL[2]-1.45),(23.,CELL[1]-1.3,CELL[2]+1.45))
    gap=corridor.min_gap(a,2.)
    assert gap>.40,gap
    return dict(lengths_mm=result,wire_corridor_mm=round(gap,4),pack_measured=False)


def service():
    scene=Scene(NEW,'pin_hinge')
    minima={}
    def check(obj,other,label):
        gap=obj.min_gap(other,1.)
        if gap<.0001:
            assert (obj^other).volume()<.00005,(label,(obj^other).volume())
        minima[label]=min(minima.get(label,1.),round(gap,5))
    for i,step in enumerate(scene.mod['steps']):
        action=step['title']
        if action in (START,LEAVE):
            tests=('battery_rails',['cap','carrier','sensor','sensor_lead','gravity_plug','connector'])
        elif action in ('Slide in the hinge pin','Withdraw the hinge pin'):
            tests=('hinge_pin',['battery_rails','carrier','cap','sensor_lead'])
        elif action in ('Press in the pin clip','Pull out the pin clip'):
            tests=('pin_clip',['battery_rails','sensor_lead'])
        elif action in ('Lower the paddle','Lift out the paddle'):
            tests=('cap',['carrier'])
        else:
            continue
        subject,targets=tests
        # Half millimetre rail steps. The axle translates along its own
        # axis, so its full cylindrical envelope is checked as well.
        for f in step['samples']:
            item=scene.at(subject,pose=f)
            for k in targets:
                check(item,scene.at(k,pose=f),subject+' / '+k)
    assert minima['battery_rails / carrier']>.015
    assert min(v for k,v in minima.items() if k!='battery_rails / carrier')>.12,minima
    print('Service',minima,flush=True)
    return minima


def motion(rest):
    # Sweep the actual rendered samples, including full click and the release.
    scene=Scene(NEW,'press')
    frames=scene.mod['steps'][0]['samples']
    assert frames[0]==frames[-1]
    axis=np.array([0.,*spindle(Scene(NEW,'pin_hinge'))])
    assert np.allclose(axis[1:],PIVOT,rtol=0.,atol=.0002)
    rails=rest['battery_rails']
    limit=first_lift(rest['cap'],rails)
    # Capture on each side. Further rotation must meet both shelves.
    stops=[]
    for sign in [-1,1]:
        stop=rails^box((min(0.,sign*16),26.,18.),(max(0.,sign*16),41.,21.))
        angle=first_lift(rest['cap'],stop)
        assert abs(angle-limit)<.01
        contact=rest['cap'].transform(rotate_up(angle+.3)[:3])^stop
        assert contact.volume()>.01,contact.volume()
        stops.append(round(angle,4))
    # This is a sensitivity check, not a printer error budget. The shelf
    # sits on two lands on each side. Include take-up of the .02 mm gap.
    scenarios={}
    for scenario,dz in [('low',-.12),('nominal',0.),('high',.20)]:
        roof=rails.translate((0,0,dz))
        a=first_lift_extended(rest['cap'],roof)
        end=(rotate_up(a)@np.array([0.,-7.45,19.3,1.]))[2]-19.3
        scenarios[scenario]=dict(relative_shift_mm=dz,angle_deg=round(a,4),
                                 end_lift_mm=round(end,4))
    gaps={}
    thumb=M.cylinder(14.,4.5,4.5,64).translate((0.,20.,rest['sensor'].bounding_box()[5]))
    # Use the entire occupied battery region, including play and the
    # exposed end. A lead corridor reaches through the open right-hand end.
    zone=box((END,28.8,CELL[2]-2.16),(15.4,41.1,CELL[2]+2.16))
    lead=box((END+22.,CELL[1]-4.,CELL[2]-1.45),(25.,CELL[1]-1.3,CELL[2]+1.45))
    for f in frames:
        t=np.array(f['cap']).reshape(3,4)
        for name in ('cap','sensor','connector','sensor_lead','gravity_plug','post_bar','clip_left','clip_right','thumb'):
            moving=(thumb if name=='thumb' else rest[name]).transform(t)
            for label,fixed in [('rail',rails),('cell',zone),('lead',lead)]:
                key=label+' / '+name
                gap=moving.min_gap(fixed,1.6)
                gaps[key]=min(gaps.get(key,1.6),round(gap,5))
                if key=='rail / cap' and t[1,2]<=0.:
                    gaps['click gap']=min(gaps.get('click gap',1.6),round(gap,5))
    print('Motion',scenarios,gaps,flush=True)
    assert gaps['click gap']>.20
    assert gaps['rail / cap']>0
    assert min(v for k,v in gaps.items() if k!='rail / cap')>.18
    return dict(frames=len(frames),first_stop_degrees=stops,stack_variation=scenarios,
                minima_mm=gaps)


def first_lift_extended(obj,roof):
    lo,hi=0.,5.5
    assert obj.min_gap(roof,1.)>.08
    for _ in range(15):
        m=.5*(lo+hi)
        moved=obj.transform(rotate_up(m)[:3])
        if (moved^roof).volume()>1e-6:
            hi=m
        else:
            lo=m
    assert lo<5.45
    return lo


def rocking():
    # Twist about the axle centre and roll about the click point. Find the
    # first contact at three heights, with each side loaded independently.
    s=Scene(NEW,'pin_hinge')
    p=s.mod['steps'][17]['samples']
    assert s.mod['steps'][17]['title']=='Press and release the touch pad'
    axis=np.array([0.,*spindle(s)])
    fixed={k:s.at(k) for k in ['carrier','battery_rails','hinge_pin','rounded_locator','connector_locator','switch']}
    results={}
    for label,f in [('rest',p[0]),('half',p[30]),('down',p[40]),('release',p[50])]:
        shape=s.at('cap',pose=f)
        b=s.at('plunger',pose=f).bounding_box()
        pivot=np.array([(b[0]+b[3])/2,(b[1]+b[4])/2,b[5]])
        for mode,centre in [('roll',pivot),('yaw',axis)]:
            for sign in (-1,1):
                def first(angle):
                    a=angle*sign
                    part=shape.transform(tilt(centre,a if mode=='roll' else 0.,a if mode=='yaw' else 0.))
                    return next((k for k,v in fixed.items() if (part^v).volume()>.00001),None)
                assert first(0.) is None
                hi=next(x for x in np.arange(.2,4.21,.2) if first(x))
                lo=hi-.20
                for _ in range(10):
                    mid=(lo+hi)/2
                    if first(mid):
                        hi=mid
                    else:
                        lo=mid
                results[f'{label} {mode} {sign}']=[round(float(lo),4),first(hi)]
    print('Rock',results,flush=True)
    return results


def fit():
    pre,r=installed(PRIOR),installed(NEW)
    result=dict(guide=sha(NEW),physical_fit_verified=False,spacing_mm=sources(),
                mass=mass(pre,r),preserved=preserved(pre,r),battery=cells(r),service=service())
    result['motion']=motion(r)
    result['rocking']=rocking()
    offsets=list(itertools.product([0.],[0.],[-.35,0.,.35],[-.12,0.,.12]))
    sweep=scan(NEW,offsets)
    print('Off-centre click',sweep,flush=True)
    assert min(sweep['minima'].values())>0 and sweep['max_button_gap_mm']<.025
    result['travel']=sweep
    save(OUT/'fit.json',result)


if __name__=='__main__':
    fit()
