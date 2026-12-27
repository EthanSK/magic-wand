"""Measure first contact and the printed return allowance on R139. GPT-6.3 Astra."""
from itertools import product

import numpy as np

from design139 import NEW, PRIOR, OUT, read, sha
from design137 import PIVOT, Scene, box
from design136 import rotate_up
from fit136 import installed, save, tilt
from guide137 import CLICK
from offaxis111 import centre


def travel_frames():
    """Use the actual release and click samples, including the highest lift."""
    scene = Scene(NEW, 'pin_hinge')
    [step] = [s for s in scene.mod['steps'] if s['title']==CLICK]
    poses = {}
    for frame in step['samples']:
        poses[tuple(frame['cap'])] = frame
    for frame in sorted(poses.values(), key=lambda f:f['cap'][6], reverse=True):
        matrix = np.reshape(frame['cap'], (3, 4))
        button = scene.at('plunger', pose=frame)
        pivot = centre(button)
        pivot[2] = button.bounding_box()[5]
        yield matrix, pivot


def first_hit(solid, other, vector, maximum=.35):
    """Find when a forced offset reaches the guide. No spring or wear model."""
    def contact(d):
        return (solid.translate(tuple(vector*d)) ^ other).volume() > 1.e-6
    assert not contact(0.)
    upper = next((i for i in np.arange(.025,maximum+.001,.025) if contact(i)), None)
    if upper is None:
        return maximum
    lower = upper-.025
    for _ in range(8):
        mid = (lower+upper)/2
        if contact(mid):
            upper = mid
        else:
            lower = mid
    return round(float(lower), 4)


def guide_window(rest):
    """Bound extra motion after roll and yaw. Touching a side is the end of play."""
    nose = box((-14.,-12.,8.), (14.,11.,23.))
    lead = rest['cap'] ^ nose
    # The entire switch-facing part is unchanged. Old and new parts differ
    # at the stop only. Use the same test for both fitted guides.
    old = installed(PRIOR)['cap'] ^ nose
    assert (lead-old).volume()+(old-lead).volume() < .001
    shell = rest['switch']
    axis = np.array([0.,*PIVOT])
    switch_centre = centre(rest['plunger'])
    top = rest['plunger'].bounding_box()[5]
    offsets = list(product([-.35,.35],[-.12,.12])) + [(0.,0.)]
    rows = []
    press = [(m,c) for m,c in travel_frames() if m[1,2] <= 0.]
    assert len(press) == 21
    for index,(pose,pivot) in enumerate(press):
        assert np.allclose(pivot[:2],switch_centre[:2])
        for roll,yaw in offsets:
            moving = lead.transform(pose).transform(tilt(pivot,roll,0.)).transform(tilt(axis,0.,yaw))
            limits = {}
            for coordinate,sign in product(['X','Y'],[-1,1]):
                # Test each perpendicular direction independently.
                name = coordinate + ('-' if sign<0 else '+')
                direction = np.array([sign,0.,0.]) if coordinate=='X' else np.array([0.,sign,0.])
                limits[name] = first_hit(moving,shell,direction)
            rows.append(dict(step=index, press_mm=round(float(top-pivot[2]),5), roll=roll,
                             yaw=yaw, travel_mm=limits))
    return rows


def heel_margin():
    """Combine calculated closure with the two real slices. No pad thickness assumption."""
    fit = read(OUT/'fit.json')
    results = read(OUT/'plate/checks.json')
    previous = read(OUT/'heel-comparison.json')
    assert fit['guide']==results['guide']==sha(NEW)
    assert previous['checks']==sha(OUT/'plate/checks.json')
    new_min = min(row['normal_mm'] for tag in ('primary','reopened')
                  for row in results[tag]['holder']['heel_gap'].values())
    old_min = min(row['normal_mm'] for row in previous['previous'].values())
    # Combine the smallest path clearance on either side with the greatest
    # nominal closure. This deliberately assumes all errors act together.
    # Rectangles enclosing the beads are wider at their corners. A negative
    # reserve flags a case to try by hand, not proof of physical interference.
    spec = fit['return']
    limit = min(spec['closure_cases'],key=lambda r:r['new_mm'])
    d = spec['clearance_mm'] - limit['new_mm']
    return dict(previous_paths_mm=old_min, current_paths_mm=new_min,
                stress_pose=limit, maximum_model_closure_mm=round(d,5),
                combined_path_reserve_mm=round(new_min-d,5))


def at_release(rest, margin):
    """Separate a raised hinge from moving the entire switch and board together."""
    shoulders = rest['carrier'] ^ box((-15.,26.,16.7),(15.,42.,27.))
    pivot = np.array([0.,*PIVOT])
    tip = centre(rest['plunger'])
    tip[2] = rest['plunger'].bounding_box()[5]
    nominal = rest['cap'].min_gap(shoulders,1.)
    def pose(dy,dz,roll,yaw):
        # Shifting the hinge does not move the unpressed button. Find the
        # pitch which leaves the nominal tip at the original switch height.
        lo,hi = -1.,1.
        for i in range(23):
            angle = (lo+hi)/2.
            mat = rotate_up(angle)
            if (mat@np.r_[tip,1.])[2]+dz > tip[2]:
                hi = angle
            else:
                lo = angle
        assert abs((mat@np.r_[tip,1.])[2]+dz-tip[2])<1.e-5
        moved = rest['cap'].transform(mat[:3]).translate((0.,dy,dz))
        return moved.transform(tilt(tip,roll,0.)).transform(tilt(pivot,0.,yaw))
    rows = []
    for d in [0.,.05,.10,.15]:
        for roll,yaw in product([-.35,.35],[-.12,.12]):
            cap = pose(d,d,roll,yaw)
            gap = cap.min_gap(shoulders,1.)
            rows.append(dict(dy_and_dz_mm=d, roll=roll,yaw=yaw, shoulder_mm=round(gap,5),
                             path_reserve_mm=round(margin['current_paths_mm']+gap-nominal,5),
                             button_gap_mm=round(cap.min_gap(rest['plunger'],1.),5),
                             shell_interference_mm3=round((cap^rest['switch']).volume(),6)))
    return rows


def report():
    """Preserve sensitivity and uncertainty separately from the nominal checks."""
    rest = installed(NEW)
    window = guide_window(rest)
    assert len(window)==105
    summary = {}
    for key,rows in [('straight',[r for r in window if r['roll']==0]), ('including_tilt',window)]:
        summary[key] = {axis:min(rows, key=lambda r:r['travel_mm'][axis])
                        for axis in rows[0]['travel_mm']}
        assert all(row['travel_mm'][axis]>0 for axis,row in summary[key].items())
    margin = heel_margin()
    data = dict(guide=sha(NEW), checks=sha(OUT/'plate/checks.json'), physical_fit_verified=False,
                heel=margin, stable_button=at_release(rest,margin),
                switch_first_contact=summary, sampled_poses=len(window),
                search_limit_mm=.35)
    print(data['heel'],flush=True)
    save(OUT/'tolerance.json', data)


if __name__=='__main__':
    report()
