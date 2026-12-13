"""Check the insertion envelope and full press with the slide and moving parts separately."""
import json
import numpy as np
from plate104 import OUT,write_json
from guide104 import MOVING
from check103 import actor, solid, d, overlap, gap, modules
from motion104 import box


def test():
    paddle,bar=[solid(OUT/'models'/f) for f in MOVING]
    carrier=solid(OUT/'key-carrier.stl')
    fixed=carrier^box(-17,50,25,34,7,17)
    plunger=actor('plunger')
    switch=actor('switch')-plunger.project().extrude(25)
    plug=actor('connector')
    post=actor('post_bar')
    a=modules['pin_hinge']
    motion=json.loads((OUT/'motion.json').read_text())['R104']
    guide=motion['vertical_bar_limits_mm']
    # The hand grip stays OUTSIDE the right guide. The wide spring tips
    # have to cross both guides but should not press against either moving loop.
    outer=bar.bounding_box()
    stem=bar^box(-16,12.5,25,34,7,16)
    x0,y0,z0,x1,y1,z1=stem.bounding_box()
    assert y0<28.2 and y1>30.6
    full=box(x0,13.4,y0,y1,z0,z1)
    # Conservatively bound a squeezed fork by a full, unsplit shaft in
    # the guides. Check the free fork separately against the moving assembly.
    shaft=(bar^box(-6,6,25,34,7,16)).bounding_box()
    core=box(x0,13.4,shaft[1],shaft[4],z0,z1)
    spare=stem-core
    assert spare.bounding_box()[3]<-13.4
    room=overlap(core,fixed)
    print('envelope',outer,stem.bounding_box(),shaft,room,flush=True)
    assert room<.001
    readings={'bar_mm':list(outer),'shaft_mm':list(shaft),
              'guides_intersection_compressed_mm3':room,
              'shoulder_projection_mm':round((y1-y0-shaft[4]+shaft[1])/2,4)}
    # Full travel through rest and pressed windows, including the connector.
    for name,body in [('paddle',paddle),('white_plug',plug),('post_bar',post)]:
        readings[name+'_to_uncompressed_sweep_mm']=min(gap(d.base.rotate(body,float(deg)),full.translate([0,0,off]))
                      for deg in np.linspace(0,.992,9) for off in guide)
    # The head and every other non-flexing feature must slide in from the right.
    # A flattened fork touching the guide wall is a fit bound, not a spring-force model.
    stiff=bar-spare
    readings['insert_guide_overlap_mm3']=max(overlap(fixed,stiff.translate([float(s),0,0]))
                                              for s in np.linspace(0,34,137))
    print('path',readings,flush=True)
    # Check the route used to seat the DFRobot's two posts before adding the bar.
    moving=a['actors']['post_bar']['file']
    part=solid(d.HERE.parent/'carbon-rod-holders-r102-rod-grip/exports'/moving)
    # The paddle and its post bar enter together, 52 mm to the side.
    # Evaluate the posts relative to the paddle, rather than a stationary world pose.
    poses=set()
    for step in (a['steps'][8], a['steps'][26]):
        for sample in step['samples']:
            frame=lambda name: np.vstack([np.asarray(sample[name][:12]).reshape(3,4), [0,0,0,1]])
            poses.add(tuple((np.linalg.inv(frame('cap')) @ frame('post_bar'))[:3].ravel()))
    assert len(poses)>=25
    rest=solid(d.HERE/'exports/models/Touch_Paddle-assembly.stl')
    added=(paddle^box(-11,11,22,33,6,20))-(rest^box(-11,11,22,33,6,20))
    readings['post_bar_sample_count']=len(poses)
    readings['post_bar_new_contact_mm3']=max(overlap(added,part.transform(np.asarray(pose[:12]).reshape(3,4).tolist()))
                                              for pose in poses)
    print('posts',readings['post_bar_sample_count'],readings['post_bar_new_contact_mm3'],flush=True)
    # Try slight registration errors at the forward end, separately from
    # any bar interference. Hinge bearing contact itself is intentional.
    perturbations=[[dx,dy,dz] for dx in [-.2,0,.2] for dy in [-.15,.15] for dz in [-.15,0]]
    nose=paddle ^ box(-11,11,-10,8.5,10,23)
    arms=paddle ^ box(-11,11,25.6,33.3,7,14.8)
    over=d.base.rotate(nose,.992)
    readings['case_at_full_press_mm']=gap(over,switch)
    # A low seating error brings the button to full stroke sooner. At
    # that point do not force another 0.15 mm through the switch body.
    def seated_press(s):
        angle=np.degrees(np.arcsin((.809+s[2])/46.719))
        return d.base.rotate(nose,float(angle)).translate(s)
    readings['case_worst_shift_mm']=min(gap(seated_press(s),switch) for s in perturbations)
    readings['case_past_travel_mm']=gap(d.base.rotate(nose,1.011),switch)
    readings['past_travel_limit']='No simultaneous forced overtravel and lateral offset assumed.'
    readings['shifted_loop_clearance_mm']=min(gap(d.base.rotate(arms,float(t)).translate(s),fixed)
                                         for s in perturbations for t in [0,.496,.992])
    readings['test_offsets_mm']=perturbations
    readings['physical_fit_verified']=False
    print('case',readings['case_at_full_press_mm'],readings['case_worst_shift_mm'],readings['shifted_loop_clearance_mm'],flush=True)
    write_json(OUT/'insertion.json',readings)
    assert all(readings[name+'_to_uncompressed_sweep_mm']>.1 for name in ['paddle','white_plug','post_bar'])
    assert readings['insert_guide_overlap_mm3']<.001 and readings['post_bar_new_contact_mm3']<.001
    assert readings['case_worst_shift_mm']>0 and readings['shifted_loop_clearance_mm']>.1


if __name__=='__main__':
    test()
