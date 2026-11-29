"""Check the slide against the fitted keys and both raised-paddle stops."""
from itertools import product
import numpy as np
from routes82 import OUT,b,v,transform,hinge,first_contact,populated_module


def slide_against_keys(new,steps):
    """Check both slide directions against the mounted switches, sockets and keycap travel.

    The animation moves the slide on a straight line. Each interval's
    conservative lower bound is its smaller endpoint clearance minus half
    the interval length. Subdivide any interval whose bound is inconclusive.
    """
    import design77
    module = v.read(OUT/'assembly-guide.json')['modules']['key']
    final = module['steps'][-1]['samples'][-1]
    carrier = np.linalg.inv(transform(final,'carrier'))
    targets = {n:b.load(OUT/a['file']).transform((carrier @ transform(final,n))[:3])
               for n,a in module['actors'].items() if n.startswith(('switch_','socket_'))}
    caps = {n:poses for n,poses in design77.spaces().items() if n.endswith('cap_travel')}
    assert len(targets)==8 and len(caps)==4
    for label,poses in caps.items():
        targets[label] = b.union(poses)
    matrices = [transform(s,'lid') for s in steps['Fit the OP1 retainer']]
    assert all(np.allclose(mat[:3,:3],np.eye(3)) for mat in matrices)
    translations = np.unique(np.round([mat[:3,3] for mat in matrices],7),axis=0)
    start,end = max(((a,c) for a in translations for c in translations),key=lambda pair:np.linalg.norm(pair[0]-pair[1]))
    unit = (end-start)/np.linalg.norm(end-start)
    assert np.linalg.norm(np.cross(translations-start,unit),axis=1).max()<5e-5
    rows = {}
    for name,target in targets.items():
        cache = {}
        def clearance(t):
            if t not in cache:
                cache[t] = float(new.translate(start+t*(end-start)).min_gap(target,20.))
            return cache[t]
        def bound(lo,hi):
            lower = min(clearance(lo),clearance(hi)) - .5*(hi-lo)*np.linalg.norm(end-start)
            if lower>.05:
                return lower
            if hi-lo<.0001:
                raise ValueError(f'{name} meets the OP1 retainer at {lo}–{hi}: lower bound {lower} mm')
            mid=(lo+hi)/2
            return min(bound(lo,mid),bound(mid,hi))
        value=bound(0,1)
        rows[name]=dict(guaranteed_clearance_at_least_mm=round(value,4),evaluated_poses=len(cache))
    return rows


def lifted_corners(paddle, keeper, limits):
    """At the lateral limits, each corner must still catch on a real retaining lip."""
    feet = {}
    for side,lo,hi in [('left',-6.25,-3.75),('right',3.75,6.25)]:
        feet[side] = paddle ^ b.to_world(b.box(lo,hi,-4.,1.6,11.8,15.35))
        assert feet[side].volume()>1
    station = np.array([0.,b.STATION[1],b.FREE_TOP-.8])
    u = np.asarray(b.board_matrix())[:,0]
    rows=[]
    for offset,roll,slide in product((-.2,.2),(-.8,.8),limits):
        lid = keeper.translate(u*slide)
        def contacts(a):
            result={}
            for name,foot in feet.items():
                moved=hinge.rotate(foot,-a).translate(-station).rotate((0.,roll,0.)).translate(station+[offset,0,0])
                result[name]=float((moved^lid).volume())
            return result
        angle=first_contact(lambda a:sum(contacts(a).values())>.0005,4.)
        then=contacts(angle+.12)
        assert 0<angle<3.0 and max(then.values())>.001, (offset,roll,slide,angle,then)
        rows.append(dict(hinge_offset_mm=offset,paddle_roll_deg=roll,retainer_shift_mm=slide,
                         stop_deg=round(angle,4),engaged_feet=[n for n,value in then.items() if value>.001]))
    return rows


def check_press_examples(fitted):
    """Separate a worst-case foot-to-lip stress test from rigidly possible click examples."""
    import plate80
    old = b.load(plate80.OUT/'OP1_Lid_Stop-assembly.stl')  # The slider fitted to R81.
    paddle, slider, carrier = (fitted[name] for name in ('cap', 'lid', 'carrier'))
    station = np.array([0., b.STATION[1], b.FREE_TOP-.8])
    u = np.asarray(b.board_matrix())[:,0]
    fit = v.read(OUT/'fit.json')

    def overlap(a,b):
        return round(abs(float((a^b).volume())),6)

    def pose(press, roll, shift, slide):
        moved = hinge.rotate(paddle,press).translate(-station).rotate((0.,roll,0.)).translate(station+[shift,0.,0.])
        keeper = slider.translate(u*slide)
        old_keeper = old.translate(u*slide)
        return dict(press_deg=round(float(press),5),
                    r82_gap_mm=round(float(moved.min_gap(keeper,3.)),6),
                    r81_gap_mm=round(float(moved.min_gap(old_keeper,3.)),6),
                    r81_paddle_into_slider_mm3=overlap(moved,old_keeper),
                    paddle_into_carrier_mm3=overlap(moved,carrier),
                    paddle_into_pin_mm3=overlap(moved,fitted['hinge_pin']),
                    slider_into_carrier_mm3=overlap(keeper,carrier))

    # These independent offsets reproduce the smallest gap in the toolpath audit.
    stress = pose(0.,.8,-.20,.34)
    audit_gap = min(row['clearance_mm'] for row in fit['centre_corner_clearances'].values())
    assert abs(stress['r82_gap_mm']-audit_gap)<1e-5
    assert stress['paddle_into_carrier_mm3']>.9 and stress['slider_into_carrier_mm3']>.07
    examples = []
    for roll, shift, slide in [(0.,0.,0.),(0.,-.16,.32),(.45,-.08,.32),(-.45,.08,-.18)]:
        samples = [pose(angle,roll,shift,slide) for angle in np.linspace(0.,fit['centre_case_stop_deg'],13)]
        feasible = [s for s in samples if max(s['paddle_into_carrier_mm3'],s['paddle_into_pin_mm3'],
                                               s['slider_into_carrier_mm3'])<=.000001]
        assert len(feasible)==len(samples), (roll,shift,slide,samples)
        examples.append(dict(roll_deg=roll,hinge_shift_mm=shift,retainer_shift_mm=slide,
                             tested=len(samples),clear_of_rigid_seats_and_pin=len(feasible),
                             smallest_r82_gap_in_those_poses=min(feasible,key=lambda s:s['r82_gap_mm'])))
    return dict(fit_report_sha256=v.digest(OUT/'fit.json'),physical_fit_verified=False,
                independently_combined_rest_case=dict(roll_deg=.8,hinge_shift_mm=-.20,retainer_shift_mm=.34,
                      facing_surfaces=['sloped top of left paddle foot','underside of left anti-lift lip'],**stress),
                sampled_press_examples=examples)


def run(press_examples=False):
    mesh,steps=populated_module(OUT)
    rest=steps['Press the lower half of the pad'][0]
    fitted=lambda name:mesh[name].transform(transform(rest,name)[:3])
    if press_examples:
        posed = {name:fitted(name) for name in ('cap','lid','carrier','hinge_pin')}
        v.write(OUT/'press-examples.json',check_press_examples(posed))
        return
    data=v.read(OUT/'retainer82.json')
    q=data['click']['retainer_side_float_in_the_holder_mm']
    report=dict(assembly_guide_sha256=v.digest(OUT/'assembly-guide.json'),
                fitted_keys_through_slide=slide_against_keys(mesh['lid'],steps),
                anti_lift_at_extremes=lifted_corners(fitted('cap'),fitted('lid'),[-q['toward_minus_u'],q['toward_plus_u']]),
                physical_fit_verified=False)
    v.write(OUT/'assembly-fit.json',report)


if __name__=='__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--press-examples',action='store_true',help='compare constrained examples after packaging')
    run(parser.parse_args().press_examples)
