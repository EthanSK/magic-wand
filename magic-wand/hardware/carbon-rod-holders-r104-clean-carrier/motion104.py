"""Independent clearance checks against the exported meshes, in mm, without printer control."""
from pathlib import Path
import math
import numpy as np
from plate104 import OUT, H, write_json
from check103 import actor, modules, solid, gap, overlap, d, mf
from guide104 import PRIOR

def box(*dims):
    return d.b.box(*dims)


def scan(paddle, carrier, stop, offsets, label):
    # The actual pivot fixes position and force ratio. Do not use play to achieve a click.
    pivot = d.base.rotate
    arms = paddle ^ box(-11,11,25.8,33.2,7,14.8)
    local = carrier ^ box(-14,14,24,35,6,16)
    tip = paddle ^ box(-11,11,-11,8,10,23)
    board = actor('board')
    button = actor('plunger')
    # The guide draws the fixed case as a closed box. Even the moving
    # button passes through that box. Keep all case material outside
    # the plunger's actual projected footprint, with no extra margin.
    shell = actor('switch')
    switch = shell - button.project().extrude(25)
    assert overlap(shell,button.translate([0,0,-.809]))>2
    pin = actor('hinge_pin')
    connector = actor('connector')
    fitted = {k:actor(k) for k in ['connector_locator','rounded_locator','plug','housing']}
    assert abs(paddle.bounding_box()[-1]-actor('flat_electrode').bounding_box()[-1])<.005
    assert overlap(stop,carrier)<.001
    # The small contact face must drive the switch, even though its area
    # is deliberately smaller than the old case-wide land. Measure contact
    # with the moving button over the stroke, not volume inside an unmoved one.
    swept = overlap(pivot(paddle,.992),button)
    print(label, 'button swept volume',swept,flush=True)
    assert swept>0
    print(label,'trials',offsets,flush=True)
    rows=[]
    for theta in np.linspace(0,.992,17):
        turn = lambda body: pivot(body,float(theta))
        moving = turn(paddle)
        feet = turn(arms)
        nose = turn(tip)
        plunger = button.translate([0,0,-46.719*math.sin(math.radians(theta))])
        metrics={
            'angle':float(theta),
            'contact_area_mm2':overlap(nose,plunger.translate([0,0,.025]))/.025,
            'contact_overlap_mm3':overlap(nose,plunger),
            'fin_to_pocket':gap(feet,local),
            'fin_with_lateral_shift': min(gap(feet.translate([x,0,0]),local) for x in (-.25,.25)),
            'fin_with_fore_aft_shift': min(gap(feet.translate([0,y,0]),local) for y in (-.2,.2)),
            'fin_with_vertical_shift':gap(feet.translate([0,0,-.2]),local),
            'plunger_gap':gap(nose,plunger),'switch_body':gap(nose,switch),'unsplit_switch_proxy':gap(nose,shell),
            'board':gap(moving,board), 'carrier':gap(moving,carrier),
            'pin':gap(moving,pin),
            'other_fixed':min(gap(moving,s) for s in fitted.values()),
        }
        for key, dz in zip(('low','high'),offsets):
            bar = stop.translate([0,0,dz])
            metrics['paddle_to_stop_'+key] = gap(moving,bar)
            metrics['connector_to_stop_'+key] = gap(turn(connector),bar)
        rows.append(metrics)
    minima={key:min(r[key] for r in rows) for key in rows[0] if key!='angle'}
    maximum=max(r['plunger_gap'] for r in rows)
    print(label,'minima',minima,'plunger max',maximum,flush=True)
    # Measure the first possible contact of the bar with the lower sill, with
    # the bar resting on its guides and with it pressed against their roof.
    lifts=[]
    for off in offsets:
        bar = stop.translate((0,0,off))
        lo,hi=0,8
        assert overlap(pivot(arms,-hi),bar)>.001
        for _ in range(13):
            mid=(lo+hi)*.5
            if overlap(pivot(arms,-mid),bar)>1e-5:
                hi=mid
            else:
                lo=mid
        lifts.append(round(33.929*math.sin(math.radians(hi)),3))
    print(label,'lift at centre',lifts,flush=True)
    return dict(min_clearances_mm=minima, maximum_plunger_gap_mm=maximum, pad_free_lift_mm=lifts,
                samples=rows, vertical_bar_limits_mm=offsets)


def alignment(paddle):
    """Test first contact with the rounded button at every sampled offset.

    The .025 mm volume/depth proxy changes with probe depth and tip width.
    It cannot determine click force. Test for contact directly with a
    smaller .010 mm approach, including a grid of assembly errors.
    """
    nose = paddle ^ box(-11,11,-10,8.5,10,23)
    button = actor('plunger')
    fixed = actor('switch') - button.project().extrude(25)
    trials = []
    for theta in np.linspace(0,.992,17):
        tip = d.base.rotate(nose,float(theta))
        target = button.translate([0,0,-46.719*math.sin(math.radians(theta))])
        for x in (-.20,0,.20):
            for y in (-.15,0,.15):
                at = tip.translate([x,y,0])
                trials.append((gap(at,target),overlap(at,target),
                               overlap(at,target.translate([0,0,.01])),gap(at,fixed)))
    worst_gap, penetration, drive, margin = zip(*trials)
    return dict(poses=len(trials),across_mm=.20,along_mm=.15,
                max_gap_mm=max(worst_gap),max_nominal_overlap_mm3=max(penetration),
                min_intersection_after_0p01_mm3=min(drive),min_case_clearance_mm=min(margin))


def main():
    old_p, old_bar=[solid(PRIOR/'models'/(n+'-assembly.stl')) for n in ('Touch_Paddle','Lift_Stop_Bar')]
    old_c=actor('carrier')
    data={'physical_fit_verified':False}
    data['R103']=scan(old_p,old_c,old_bar,[-.18,.10],'R103')
    p, bar=[solid(OUT/'models'/(n+'-assembly.stl')) for n in ('Touch_Paddle','Lift_Stop_Bar')]
    c=solid(OUT/'key-carrier.stl')
    for name,mesh in [('carrier',c),('paddle',p),('bar',bar)]:
        print(name,mesh.volume(),len(mesh.decompose()),flush=True)
    # Bound the free bar by the actual solid guides, including the grip and deck.
    off=[]
    for sign in (-1,1):
        lo,hi=0,1.
        assert overlap(c,bar.translate([0,0,sign*hi]))>.001
        for _ in range(12):
            mid=(lo+hi)/2
            if overlap(c,bar.translate([0,0,sign*mid]))>1e-5:hi=mid
            else:lo=mid
        off.append(sign*round(lo,4))
    new=data['R104']=scan(p,c,bar,off,'R104')
    new['paddle_overlap_added_mm3']={k:round(overlap(p,actor(k))-overlap(old_p,actor(k)),5) for k in
            ['post_bar','sensor','connector','clip_left','clip_right','gravity_plug','sensor_lead']}
    new['swing_open_overlap_mm3']=max(overlap(d.base.rotate(p,-float(a)),c) for a in np.linspace(0,52,53))
    new['ideal_lever']={name:dict(travel_mm=round((42.9-y)*math.sin(math.radians(.992)),3),
             force_per_switch_force=round(46.719/(42.9-y),3)) for name,y in
             [('high',15.5305),('middle',8.9705),('low',2.4105),('lip',-4)]}
    print(new['paddle_overlap_added_mm3'],new['swing_open_overlap_mm3'],flush=True)
    probe=new['button_alignment']=alignment(p)
    print('button alignment',probe,flush=True)
    old_area=data['R103']['min_clearances_mm']['contact_area_mm2']
    ratio=new['min_clearances_mm']['contact_area_mm2']/old_area
    new['contact_area_comparison']=dict(probe_depth_mm=.025,ratio_to_previous=round(ratio,5),
        initial_target_fraction=.85,met_initial_target=bool(ratio>.85),
        limitation='Intersection volume divided by test depth, not physical pressure or force.')
    write_json(OUT/'motion.json',data)
    m=new['min_clearances_mm']
    assert max(new['paddle_overlap_added_mm3'].values())<.002
    assert new['swing_open_overlap_mm3']<.001
    assert .4 < min(new['pad_free_lift_mm']) <= max(new['pad_free_lift_mm']) < 2.5
    assert new['maximum_plunger_gap_mm']<.01
    for key in m:
        if key not in ('plunger_gap','contact_overlap_mm3'):
            assert m[key]>0,key
    assert min(m[k] for k in ('fin_to_pocket','connector_to_stop_high','paddle_to_stop_high'))>.42
    assert m['fin_with_lateral_shift']>.15
    # Keep the original area comparison visible, including a missed target.
    # What matters for the click is whether the tip stays over the moving
    # button and off the case throughout the stroke, even with misalignment.
    assert probe['poses']==153 and probe['max_gap_mm']<.01
    assert probe['min_intersection_after_0p01_mm3']>0 and probe['min_case_clearance_mm']>0
    assert probe['max_nominal_overlap_mm3']<.002
    assert max(row['contact_overlap_mm3'] for row in new['samples'])<.002


if __name__=='__main__':
    main()
