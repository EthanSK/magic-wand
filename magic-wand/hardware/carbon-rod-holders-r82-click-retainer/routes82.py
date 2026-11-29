"""Prove free click travel and inspect the fit against the loose parts' actual native toolpaths."""
from itertools import product
import math

import numpy as np
from plate82 import OUT, full80
from routes80 import transform
from fit80 import first_contact
import design61
import fit57

b, v = full80.previous.b, full80.v
hinge = full80.previous.posts


def populated_module(folder):
    module = v.read(folder/'assembly-guide.json')['modules']['pin_hinge']
    steps = {step['title']:step['samples'] for step in module['steps']}
    mesh = {name:b.load(folder/actor['file']) for name,actor in module['actors'].items() if 'file' in actor}
    return mesh,steps


def relative_poses(steps, names, moving, fixed):
    poses = {}
    for title in names:
        for sample in steps[title]:
            mat = np.linalg.inv(transform(sample,fixed)) @ transform(sample,moving)
            poses.setdefault(mat[:3].round(7).tobytes(),mat[:3])
    return list(poses.values())


def relative_sweep(mesh, steps, names, moving, fixed):
    return [mesh[moving].transform(m) for m in relative_poses(steps,names,moving,fixed)]


def operating_poses(paddle, stop, retainer_float):
    """Centre and all combinations of corner lean, hinge side play and retainer float.

    Heel rise and the extra 0.25 degree of travel match the earlier fit study.
    Include both side-engaged limits of the retainer in the holder rails.
    """
    m = np.asarray(b.board_matrix())
    axis_u = m[:,0]
    station = np.array([0.,b.STATION[1],b.FREE_TOP-.8])
    heel_max = math.degrees(.35/(hinge.AXIS-station[1]))
    for angle in np.linspace(0.,stop,13):
        yield 'centre', float(angle), hinge.rotate(paddle,float(angle))
        travel_fraction = angle/stop
        for roll,dx,loose in product((-.8,.8),(-.2,.2),retainer_float):
            # Board-local u float is relative to a fixed keeper. In this
            # frame it acts in the opposite direction on the moving paddle.
            displacement = np.array([dx,0.,0.])-float(loose)*axis_u
            shape = hinge.rotate(paddle,float(angle+.25*travel_fraction)).translate(-station)
            shape = shape.rotate((heel_max*travel_fraction,roll,0.)).translate(station+displacement)
            yield f'roll {roll:+.1f}, hinge {dx:+.2f}, slide {loose:+.2f}', float(angle), shape


def check(folder, points, labels, frame, retainer_float):
    mesh, steps = populated_module(OUT)
    press_title = 'Press the lower half of the pad'
    insertion = ['Fit the OP1 retainer','Remove the OP1 retainer']
    rest = steps[press_title][0]
    fitted = {name:shape.transform(transform(rest,name)[:3]) for name,shape in mesh.items() if name in rest}
    paddle, keeper = fitted['cap'],fitted['lid']
    stop = first_contact(lambda a:(hinge.rotate(paddle,a)^fitted['switch']).volume()>.001,4.)
    catch = first_contact(lambda a:(hinge.rotate(paddle,-a)^keeper).volume()>.001,6.)
    assert .3<stop<3. and .3<catch<6.
    board = fitted['board']
    seated_board_overlap = (board ^ keeper).volume()
    lifted_board_overlap = (board.translate((0,0,.35)) ^ keeper).volume()
    assert seated_board_overlap<.01 and lifted_board_overlap>1., (seated_board_overlap,lifted_board_overlap)
    # Verify each end of the rail play still gives a positive catch on
    # lifting. The wire, pin and PCB are left stationary during this test.
    up_stops = {}
    axis_u = np.asarray(b.board_matrix())[:,0]
    for shift in retainer_float:
        displaced = keeper.translate(axis_u*shift)
        up_stops[str(shift)] = round(first_contact(lambda a:(hinge.rotate(paddle,-a)^displaced).volume()>.001,5.),4)
        assert .3<up_stops[str(shift)]<3.0, (shift,up_stops)
    # Crop every moving component to the full retainer neighbourhood before
    # applying each roll and shift. A three-millimetre margin exceeds its
    # greatest displacement over this stroke, including the hinge play.
    bounds = keeper.bounding_box()
    roi = b.box(*(d for i in range(3) for d in (bounds[i]-3.,bounds[i+3]+3.)))
    moving = ('cap','post_bar','clip_left','clip_right','sensor','electrode','connector',
              'gravity_plug','sensor_lead','flat_electrode')
    feet = b.union([fitted[name]^roi for name in moving])
    assert feet.volume()>35
    sweeps = {'whole_paddle_during_click_and_return':relative_sweep(mesh,steps,[press_title],'cap','lid'),
              'whole_paddle_during_retainer_fit_and_removal':relative_sweep(mesh,steps,insertion,'cap','lid')}
    corner, clearances = [], {}
    for label, angle, shape in operating_poses(feet,stop,retainer_float):
        gap = float(shape.min_gap(keeper,4.))
        row = clearances.get(label)
        if row is None or gap<row['clearance_mm']:
            clearances[label] = dict(clearance_mm=gap,angle_deg=round(angle,4))
        corner.append(shape)
    assert min(entry['clearance_mm'] for entry in clearances.values())>0.05,clearances
    sweeps['rolled_paddle_with_retainer_and_hinge_play'] = corner
    pose = np.asarray(frame['OP1_Lid_Stop']['assembly_to_machine'])
    local_keeper = mesh['lid']
    bounds = local_keeper.bounding_box()
    window = b.box(*(d for i in range(3) for d in (bounds[i]-1.,bounds[i+3]+1.)))
    retainer_checked = {}
    for name, poses in sweeps.items():
        blocked = []
        checked_samples = nearby = 0
        for start in range(0,len(poses),5):
            batch = [p^window for p in poses[start:start+5]]
            row = v.check_routes({name:batch},pose,points,labels)[name]
            nearby = max(nearby,row['nearby_samples'])
            checked_samples += row['checked_in_combined_route']
            blocked.extend({**issue,'pose':issue['pose']+start} for issue in row['obstructed_poses'])
        retainer_checked[name] = dict(poses=len(poses),nearby_samples=nearby,
                                      checked_in_combined_route=checked_samples,obstructed_poses=blocked)
    clip_centred = fit57.rod(design61.AXIS,fit57.m.PIN_Z,fit57.m.WAIST[1]-.08,-.64,.64)
    clip_routes = {'seated_pin_waist': [clip_centred]}
    checked = {'OP1_Lid_Stop':retainer_checked}
    for name in ('Pin_Clip','Pin_Clip_Spare'):
        checked[name] = v.check_routes(clip_routes,np.array(frame[name]['assembly_to_machine']),points,labels)
    return dict(parts=checked,centre_case_stop_deg=round(stop,5),designed_upward_catch_deg=round(catch,5),
                centre_corner_clearances=clearances,retainer_u_float_limits_mm=retainer_float,
                total_corner_poses=len(corner), anti_lift_stop_deg_at_side_limits=up_stops,
                seated_board_overlap_mm3=round(seated_board_overlap,4),
                board_lifted_0_35_mm_overlap_with_keeper_mm3=round(lifted_board_overlap,4),
                physical_fit_verified=False)
