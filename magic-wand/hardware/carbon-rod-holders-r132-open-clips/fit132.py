"""Exercise both clips, the click, battery service and the six complete grips on exported STLs."""
import json
import subprocess
import numpy as np
import trimesh
from design132 import H,OUT,NEW,PRIOR,CLIPS,CHANGES,read,sha,Scene,r108
from design125 import CX,CY,TOP,box
from design123 import OUT as SEAT
from design131 import HERE as GRIPS, PRIOR as BASE
from hinge129 import verify
from fit129 import service, press, seated_lead, insertion, PRIOR as REF
from check103 import gap
from kit111 import save
from motion120 import lift
import yaw111
import offaxis111
import open132 as spring


def verify_sources():
    now,old = read(NEW),read(PRIOR)
    assert now['sources']['parent_guide_sha256']==sha(PRIOR)
    for file,digest in now['sources']['meshes_sha256'].items():
        assert sha(OUT/file)==digest
    for m,mod in now['modules'].items():
        donor = old['modules'][m]
        for k,actor in mod['actors'].items():
            if 'file' in actor:
                ref = CHANGES.get(k,PRIOR.parent/donor['actors'][k]['file'])
                assert (OUT/actor['file']).resolve()==ref.resolve()
        for step,before in zip(mod['steps'],donor['steps'],strict=True):
            for sample,pose in zip(step['samples'],before['samples'],strict=True):
                for k,v in pose.items():
                    if k not in CLIPS:
                        assert sample[k]==v
    for path in CHANGES.values():
        m = trimesh.load_mesh(path)
        assert m.is_volume and m.is_watertight and len(r108.load(path).decompose())==1
    subprocess.run(['node',GRIPS/'verify-views.mjs',BASE,NEW],stdout=subprocess.DEVNULL,check=True)
    return [g['name'] for g in now['gripTrials']]


def fit():
    record = dict(guide=sha(NEW),physical_fit_verified=False,
                  grip_views=verify_sources(),spacing_mm=verify(NEW))
    s,previous = Scene(NEW,'pin_hinge'),Scene(PRIOR,'pin_hinge')
    old,new = previous.at('cap'),s.at('cap')
    band = box((-10.,-9.,11.),(10.,8.,17.55))
    before,after = (gap(p^band,s.at('switch')) for p in (old,new))
    print('Side gap',before,after,flush=True)
    assert .035 < after-before < .045
    zone = box((-6.,-8.,12.8),(8.,4.,18.95))
    assert (new-old).volume()<.01 and ((old-new)-zone).volume()<.01
    assert 0 < old.volume()-new.volume() < 4
    record['guide_mm'] = dict(before=before,after=after)
    anchor,board = s.at('post_bar'),s.at('sensor')
    record['clips'] = {}
    for key,sign in zip(CLIPS,(-1,1)):
        seated = s.at(key)
        predicted = spring.clip().translate((sign*CX,CY,TOP))
        assert (seated-predicted).volume()+(predicted-seated).volume()<.001
        result = spring.check(anchor,board,sign)
        for name in ('dfr','pin_hinge'):
            scene = Scene(NEW,name)
            for index in ([11] if name=='dfr' else [11,24]):
                frames = scene.mod['steps'][index]['samples']
                for t,f in zip(np.linspace(0.,1.,len(frames)),frames):
                    off = spring.travel(t if index==11 else 1-t)[1,3]
                    placed = scene.at(key,pose=f)
                    rel = np.array(f['post_bar']).reshape(3,4)
                    assert np.allclose(rel[:,:3],np.eye(3))
                    assert np.allclose(placed.bounding_box(),
                        seated.translate(rel[:,3]+[0,off,0]).bounding_box(),atol=.002)
                    for k in ('sensor','cap','connector','gravity_plug','sensor_lead'):
                        if k in f and 'file' in scene.mod['actors'].get(k,{}):
                            assert (scene.at(k,pose=f)^placed).volume()<.00003
        record['clips'][key] = result
    print('Both paths',record['clips'],flush=True)
    scene = Scene(NEW,'press')
    fixed = {k:scene.at(k,-1) for k,v in scene.mod['actors'].items() if 'file' in v}
    ref = Scene(REF,'pin_hinge')
    fixed['rod'] = ref.at('rod')
    record['press'] = press(scene,fixed)
    record['battery'] = service(Scene(NEW,'key'),fixed)
    record['lead_gaps_mm'] = seated_lead(scene,[fixed[n] for n in ('carrier','battery','rod','gate')])
    record['hardware'] = insertion(ref,s,fixed['carrier'])
    print('Battery',record['battery'],flush=True)
    # Same axle and travel stop, including service with the stop raised.
    record['lift'] = lift(s,read(SEAT/'fit.json')['hinge']['limits'])
    yaw111.GUIDE = NEW
    yaw = yaw111.measure()
    assert all(row['first']=='switch' for row in yaw.values())
    record['yaw'] = yaw
    limit = min(v['limits_deg']['switch'] for v in yaw.values())-.035
    assert limit>.04
    sweep = offaxis111.scan(NEW,[(0.,0.,0.,i*limit) for i in (-1,0,1)])
    assert min(sweep['minima'].values())>0 and sweep['max_button_gap_mm']<.01,sweep
    record['travel'] = sweep
    print('Off-axis',sweep,flush=True)
    save(OUT/'fit.json',record)


if __name__=='__main__':
    fit()
