"""Check rigid assembly and service paths, anchored to the fitted R123 cradle."""
from design125 import *
from motion123 import seating
from kit111 import save
import subprocess


def qualify():
    prior, doc = map(read,(GUIDE,NEW))
    for key,mod in doc['modules'].items():
        for k,actor in mod['actors'].items():
            if 'file' in actor:
                path = CHANGES.get(k, GUIDE.parent/prior['modules'][key]['actors'][k]['file'])
                assert (OUT/actor['file']).resolve()==path.resolve()
        for index,step in enumerate(mod['steps']):
            for here,before in zip(step['samples'],prior['modules'][key]['steps'][index]['samples'],strict=True):
                for k,v in here.items():
                    if k not in CLIPS:
                        assert before[k]==v
    subprocess.run(['node',H/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW], check=True)
    scene = Scene(NEW,'pin_hinge')
    sensor,bar,paddle = (scene.at(k) for k in ['sensor','post_bar','cap'])
    old = Scene(GUIDE,'pin_hinge')
    root = box((-15,0,0),(15,33,TOP-.64))
    assert ((bar-old.at('post_bar'))^root).volume() < .0001
    assert ((old.at('post_bar')-bar)^root).volume() < .0001
    before,after = seating(old),seating(scene)
    print(before,after,flush=True)
    assert min(after['board_twist_deg'])>.05 and max(after['board_twist_deg'])<=max(before['board_twist_deg'])+.01
    assert after['post_to_board_mm']>.07
    for distance in np.arange(0.,6.1,.05):
        assert (bar^sensor.translate((0,0,distance))).volume()<1e-5
        assert (bar.translate((0,0,-distance))^paddle).volume()<1e-5
    result = {}
    for tag in CLIPS:
        cap = scene.at(tag)
        # Examine both directions in both the mechanism and the combined assembly.
        for m in ('pin_hinge','dfr'):
            steps = doc['modules'][m]['steps']
            for step in [steps[11]]+([steps[24]] if len(steps)>24 else []):
                for s in step['samples']:
                    c = scene.at(tag,pose=s)
                    for other in ('sensor','post_bar','cap'):
                        assert (c^scene.at(other,pose=s)).volume()<.00002
        overlap = []
        for t in np.linspace(0,1,241):
            c = cap.transform(travel(t)[:3])
            overlap.append(max((c^bar).volume(),(c^sensor).volume()))
        assert max(overlap)<.00002,max(overlap)
        # Real undercuts. Trying to lift straight up catches the head.
        # Pulling back without tilting engages the hole rim.
        lift = (bar^cap.translate((0,0,.5))).volume()
        pull = (sensor^cap.translate((0,-.55,0))).volume()
        assert min(lift,pull)>.02,(lift,pull)
        result[tag] = dict(samples=len(overlap),peak_overlap_mm3=max(overlap),
            straight_lift_interference_mm3=lift,straight_pull_interference_mm3=pull)
    for i in [17,19]:
        for s in scene.mod['steps'][i]['samples']:
            for k in CLIPS:
                c=scene.at(k,pose=s)
                for other in ('carrier','hinge_pin','paddle_stop','switch'):
                    if other in s:
                        fixed=scene.at(other,pose=s)
                        if c.bounding_box()[2] < fixed.bounding_box()[5]:
                            assert (c^fixed).volume()<1e-5
    print(result,flush=True)
    save(OUT/'fit.json',dict(guide=sha(NEW),prior=before,now=after,
          old_under_head_play_mm=round(23.10-old.at('clip_right').bounding_box()[5],3),
          new_under_head_play_mm=round(HEAD-LIP,3),total_height_mm=HEIGHT,
          cap_seat_depth_mm=DROP,release_angle_deg=TILT,retention=result,
          shank_root_and_click_unchanged=True,physical_fit_verified=False))
    if '--register' in sys.argv:
        register_assembly(NEW,'r125',LABEL,make_current=True,group_keys=True)


if __name__=='__main__':
    qualify()
