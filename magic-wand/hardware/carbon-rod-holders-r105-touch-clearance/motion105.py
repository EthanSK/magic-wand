"""Measure the exported parts at both bar limits, not just at the rest pose."""
import json
import numpy as np
from kit105 import OUT, prev
from guide105 import PRIOR, MOVING
from check103 import actor, solid, overlap, gap, modules, d
from motion104 import scan, alignment, box
from fit104 import route


def check():
    old = solid(PRIOR/'key-carrier.stl')
    carrier = solid(OUT/'key-carrier.stl')
    paddle, bar = [solid(OUT/'models'/n) for n in MOVING]
    report = {'physical_fit_verified':False}
    for name,part in zip(('carrier','paddle','bar'),(carrier,paddle,bar)):
        components = part.decompose()
        print(name,part.volume(),len(components),flush=True)
        assert len(components)==1
    off=[]
    for sign in (-1,1):
        lo,hi=0,1.
        assert overlap(carrier,bar.translate([0,0,sign*hi]))>.001
        for _ in range(12):
            mid=(lo+hi)/2
            if overlap(carrier,bar.translate([0,0,sign*mid]))>1e-5:hi=mid
            else:lo=mid
        off.append(sign*round(lo,4))
    report['R104'] = json.loads((PRIOR/'motion.json').read_text())['R104']
    new = report['R105'] = scan(paddle,carrier,bar,off,'R105')
    previous = solid(PRIOR/'models'/MOVING[0])
    new['paddle_overlap_added_mm3'] = {k:overlap(paddle,actor(k))-overlap(previous,actor(k))
        for k in ['post_bar','sensor','connector','clip_left','clip_right','gravity_plug','sensor_lead']}
    new['swing_open_overlap_mm3']=max(overlap(d.base.rotate(paddle,-float(a)),carrier) for a in range(53))
    probe=new['button_alignment']=alignment(paddle)
    # Check the same two offsets at slightly more than full click.
    tip=paddle ^ box(-11,11,-10,8.5,10,23)
    plunger=actor('plunger')
    case=actor('switch') - plunger.project().extrude(25)
    for angle in (.992,1.011):
        at=d.base.rotate(tip,angle)
        probe[str(angle)]={'nominal_mm':gap(at,case),'worst_shift_mm':
            min(gap(at.translate([x,y,0]),case) for x in (-.2,0,.2) for y in (-.15,0,.15))}
    print('alignment',probe,flush=True)
    prev.write_json(OUT/'motion.json',report)
    assert max(new['paddle_overlap_added_mm3'].values())<.002
    assert new['swing_open_overlap_mm3']<.001
    assert .4<min(new['pad_free_lift_mm'])<=max(new['pad_free_lift_mm'])<2.5
    assert new['maximum_plunger_gap_mm']<.01
    m = new['min_clearances_mm']
    assert min(m[k] for k in m if k not in ('contact_overlap_mm3','plunger_gap'))>0
    assert min(m[k] for k in ('fin_to_pocket','connector_to_stop_high','paddle_to_stop_high'))>.42
    assert m['fin_with_lateral_shift']>.15
    # The .01 mm R104 contact probe can miss a rounded end at the beginning
    # of a shifted stroke. Test available travel directly instead of assuming
    # rigid contact at a prescribed angle. Preserve every missed probe above.
    button_at_click = plunger.translate([0,0,-.809])
    shifted=[]
    for dx in (-.2,0,.2):
        for dy in (-.15,0,.15):
            def nose(deg):
                return d.base.rotate(tip,deg).translate([dx,dy,0])
            lo,hi=.90,1.011
            assert overlap(nose(hi),button_at_click)>0
            for _ in range(14):
                mid=(lo+hi)/2
                if overlap(nose(mid),button_at_click)>0:hi=mid
                else:lo=mid
            shifted.append(dict(offset_mm=[dx,dy],angle_deg=round(hi,6),
                case_gap_mm=gap(nose(hi),case),rest_gap_mm=gap(nose(0),plunger)))
    probe['angles_to_reach_full_stroke']=shifted
    print('Reach at .809',shifted,flush=True)
    assert probe['poses']==153 and probe['min_case_clearance_mm']>0
    assert max(t['angle_deg'] for t in shifted)<1.011
    assert min(t['case_gap_mm'] for t in shifted)>.10
    assert probe['1.011']['worst_shift_mm']>.1
    assert probe['max_nominal_overlap_mm3']<.002
    assert max(row['contact_overlap_mm3'] for row in new['samples'])<.002

    # Check the solid guide, spring and all bearing surfaces on the way in.
    fixed = carrier ^ box(-17,50,25,34,7,17)
    stem=bar ^ box(-16,12.5,25,34,7,16)
    x0,y0,z0,x1,y1,z1=stem.bounding_box()
    shaft = (bar ^ box(-6,6,25,34,7,16)).bounding_box()
    core=box(x0,13.4,shaft[1],shaft[4],z0,z1)
    spare=stem-core
    assert spare.bounding_box()[3]<-13.4 and overlap(core,fixed)<.001
    full=box(x0,13.4,y0,y1,z0,z1)
    run={}
    for name,body in [('paddle',paddle),('white_plug',actor('connector')),('post_bar',actor('post_bar'))]:
        run[name]=min(gap(d.base.rotate(body,float(a)),full.translate([0,0,dz]))
                      for a in np.linspace(0,.992,9) for dz in off)
    stiff=bar-spare
    new['stiff_core_intersection_mm3']=max(overlap(fixed,stiff.translate([float(x),0,0]))
                                          for x in np.linspace(0,34,137))
    new['bar_envelope_mm']=run
    print('bar',run,new['stiff_core_intersection_mm3'],flush=True)
    assert min(run.values())>.1 and new['stiff_core_intersection_mm3']<.001
    # Interrogate added material in the actual upper bridge, both slots and OP1
    # shelf. Do not infer board pull-off force from a clean swept-volume test.
    local=box(-18,18,-17,41,4,23)
    added=(carrier^local)-(old^local)
    checks=new['new_contacts']={}
    for module,seq in [('key',{'socket_0':[1],'socket_2':[2],'socket_3':[3],'socket_4':[3],
                                **{f'switch_{k}':[5] for k in (0,2,3,4)},'battery':[6]}),
                        ('dfr',{'plug':[2,3,4,5],'board':[4,5],'housing':[4,5],'sockets':[4,5],
                                'rounded_locator':[0],'connector_locator':[1],'switch':[7],
                                'terminals':[7],'hinge_pin':[14],'pin_clip':[15]})]:
        for key,steps in seq.items():
            checks[key]=route(added,modules[module],key,steps)
            print('added',key,checks[key],flush=True)
    new['board_intersection_mm3']=overlap(carrier,actor('board'))
    prev.write_json(OUT/'motion.json',report)
    assert all(cnt and v<.001 for cnt,v in checks.values()),checks


if __name__=='__main__':

    check()
