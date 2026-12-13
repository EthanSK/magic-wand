"""Independent movement checks on exported solids and on the installed R102 guide."""
from pathlib import Path
import json
import math
import numpy as np
import trimesh
import design103 as d

mf=d.mf
GUIDE = d.HERE.parent / 'carbon-rod-holders-r102-rod-grip/exports/assembly-guide.json'
modules=json.loads(GUIDE.read_text())['modules']
hinge=modules['pin_hinge']
rest=hinge['steps'][16]['samples'][-1]


def solid(path):
    mesh=trimesh.load_mesh(path,process=False)
    data=mf.Mesh(mesh.vertices.astype('float32'),mesh.faces.astype('uint32'))
    data.merge()
    shape=mf.Manifold(data)
    assert not shape.is_empty() and shape.status()==mf.Error.NoError, path
    return shape


def actor(name,source=hinge,pose=rest):
    obj=solid(GUIDE.parent/source['actors'][name]['file'])
    return obj.transform(np.asarray(pose[name]).reshape(3,4).tolist())


def overlap(a,b):
    return round(abs((a^b).volume()),6)


def gap(a,b):
    return round(float(a.min_gap(b,5)),5)


def check():
    p,bar=[solid(d.MODELS/(n+'-assembly.stl')) for n in ('Touch_Paddle','Lift_Stop_Bar')]
    assert len(p.decompose())==len(bar.decompose())==1
    holder=actor('carrier')
    old=actor('cap')
    print('paddle volumes',old.volume(),p.volume(), flush=True)
    lever=d.base
    rotating=['sensor','post_bar','connector','clip_left','clip_right','gravity_plug']
    static=['switch','board','plug','housing','connector_locator','rounded_locator']
    parts={name:actor(name) for name in static+rotating}
    hard=mf.Manifold.compose([parts[k] for k in static])
    face=actor('flat_electrode').bounding_box()[5]
    assert abs(p.bounding_box()[5]-face)<.01
    tested={'physical_fit_verified':False,'lip_height_error_mm':p.bounding_box()[5]-face,
            'lip_to_board_edge_mm':gap(d.lip(),parts['sensor'])}
    print(tested,flush=True)
    for n in rotating:
        delta=overlap(p,parts[n])-overlap(old,parts[n])
        print(n,'change in overlap',delta,flush=True)
        assert delta<.001,n
    angles=np.linspace(0,.992,23)
    press=[]
    for a in angles:
        part=lever.rotate(p,float(a))
        press.append([float(a),gap(part,holder),gap(part,bar),gap(part,bar.translate([0,0,.10])),
                      overlap(part,holder),overlap(part,bar),overlap(part,hard)])
    tested['press'] = press
    print('full press',press[-1],'min',np.min(press,axis=0),'max',np.max(press,axis=0),flush=True)
    assert max(max(row[-3:]) for row in press)<.002
    assert min(row[3] for row in press)>.30
    assert min(row[1] for row in press)>.08
    # Use the button and the underside of the actual touch board separately.
    # There is less space under the white connector than under the plastic.
    button=actor('plunger')
    check_points=[]
    for a in (0.,.496,.992):
        tip=lever.rotate(p,a)
        stroke=46.719*math.sin(math.radians(a))
        moved=button.translate((0,0,-stroke))
        clear=min(gap(lever.rotate(parts[k],a),bar.translate((0,0,.10))) for k in rotating)
        check_points.append(dict(angle_deg=a,travel_mm=round(stroke,4),plunger_gap_mm=gap(tip,moved),
                                 plunger_contact_mm3=overlap(tip,moved),lowest_rider_to_stop_mm=clear))
        assert clear>.25 and gap(tip,moved)<.01 and overlap(tip,moved)<.001
    tested["button_and_wired_board"]=check_points
    assert overlap(lever.rotate(p,.992),button)>2
    # The low thumb area must remain outside the vertical path of the PCB.
    assert tested["lip_to_board_edge_mm"]>.5
    assert lever.SLOT_FIT>.0 and (bar.bounding_box()[0] < -lever.EAR_X[1])
    # Test the actual raised window at the extremes of its vertical play.
    tested['stop_lift_mm']=[]
    for offset in [-.18,0,.10]:
        low,high=0,4
        for _ in range(12):
            a=(low+high)/2
            if overlap(lever.rotate(p,-a),bar.translate([0,0,offset]))>1e-5:high=a
            else:low=a
        tested['stop_lift_mm'].append(round(33.929*math.sin(math.radians(high)),3))
    print('lift at pad',tested['stop_lift_mm'],flush=True)
    assert .5<min(tested['stop_lift_mm']) and max(tested['stop_lift_mm'])<1.4
    tested['service_overlap_mm3']=max(overlap(lever.rotate(p,-float(a)),holder) for a in np.linspace(0,52,53))
    print('service',tested['service_overlap_mm3'],flush=True)
    assert tested['service_overlap_mm3']<.001
    # During fitting and removal only the spring barbs touch the two fixed ears.
    # The full-width uncompressed fork must always clear both moving windows.
    travel=mf.Manifold.hull_points(np.array([[x,y,z] for x in [-14.45,12.8]
                                for y in [27.99,30.81] for z in [11.3,12.5]]))
    tested['insertion_gap_mm']=min(gap(lever.rotate(p,a),travel.translate([0,0,off]))
                                 for a in [0,.992] for off in [-.18,.1])
    tested['bar_installed_mm3']=overlap(bar,holder)
    print('insertion',tested['insertion_gap_mm'],tested['bar_installed_mm3'],flush=True)
    assert tested['insertion_gap_mm']>.12 and tested['bar_installed_mm3']<.001
    # Compare moving a matched group within the existing seat, without
    # interpreting contacts with its original locating holes as free space.
    tested['fixed_interface_trials_mm3']={str(dy):{k:overlap(parts[k].translate((0,dy,0)),holder)
                for k in static} for dy in [0,1,3,5,10.6]}
    # Upper-edge leverage is independent of vertical play. Both sides share a rigid pivot.
    tested['rigid_press']= {name:dict(travel_mm=round((42.9-y)*math.sin(math.radians(.992)),3),
                force_per_switch_force=round(46.719/(42.9-y),3)) for name,y in
                [('high',15.5305),('middle',8.9705),('low',2.4105),('lip',-4)]}
    (d.OUT/'motion.json').write_text(json.dumps(tested,indent=2)+'\n')
    print(tested['fixed_interface_trials_mm3'],tested['rigid_press'],flush=True)


if __name__=='__main__':
    check()
