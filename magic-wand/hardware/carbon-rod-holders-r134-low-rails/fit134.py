"""Check the exported assembly through the click, upward lift and cell service."""
import subprocess
import numpy as np
import trimesh
from design134 import OUT,NEW,PRIOR,CHANGES,read,sha,Scene,r108,CELL
from design125 import M,box
from design131 import HERE as GRIPS, PRIOR as BASE
from hinge129 import verify
from fit129 import seated_lead, insertion, PRIOR as REF
from kit111 import save
import yaw111
import offaxis111


def sources():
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
        assert 'gate' not in mod['actors']
        kept=[s for s in donor['steps'] if s['title'] not in ('Fit the battery stop','Remove the battery')]
        for step,before in zip(mod['steps'],kept,strict=True):
            for sample,pose in zip(step['samples'],before['samples'],strict=True):
                for k,v in pose.items():
                    if k not in ('battery','gate'):
                        assert sample[k]==v
    for path in CHANGES.values():
        m = trimesh.load_mesh(path)
        assert m.is_volume and m.is_watertight and len(r108.load(path).decompose())==1
    subprocess.run(['node',GRIPS/'verify-views.mjs',BASE,NEW,'--open-end'],stdout=subprocess.DEVNULL,check=True)
    return [g['name'] for g in now['gripTrials']]


def movement(scene,rest,added,limit):
    frames = scene.mod['steps'][0]['samples']
    assert frames[0]==frames[-1]
    stroke = max(frames[0]['plunger'][11]-f['plunger'][11] for f in frames)
    assert .8<stroke<.82
    thumb = M.cylinder(14.,4.5,4.5,64).translate((0,20.,rest['sensor'].bounding_box()[5]))
    assert rest['flat_electrode'].bounding_box()[4]<15.5 and rest['sensor'].bounding_box()[4]>24.5
    y,z = np.array(rest['hinge_pin'].bounding_box()).reshape(2,3).mean(0)[1:]
    moving = ('cap','sensor','gravity_plug','sensor_lead','connector','clip_left','clip_right','post_bar')
    def lifted(deg):
        u,v = np.cos(np.radians(deg)),np.sin(np.radians(deg))
        return [[1,0,0,0],[0,u,v,y*(1-u)-z*v],[0,-v,u,z*(1-u)+y*v]]
    minima = {}
    # Include the worst occupied corner nearest the thumb and button
    # when the battery rests against both inner walls of its pocket.
    low=rest['battery'].translate((0,-.25,-.25))
    targets=[('rails',added),('battery',rest['battery']),('corner',low)]
    for transform in [np.array(f['cap']).reshape(3,4) for f in frames]+[lifted(a) for a in np.linspace(0,limit,25)]:
        for k in (*moving,'thumb'):
            obj=(thumb if k=='thumb' else rest[k]).transform(transform)
            for name,target in targets:
                h = name+' / '+k
                minima[h] = min(minima.get(h,2.),obj.min_gap(target,2.))
    print('Moving parts',minima,flush=True)
    assert min(v for k,v in minima.items() if not k.startswith('corner'))>.25
    assert min(minima.values())>.18, min(minima,key=minima.get)
    return dict(press_frames=len(frames),lift_frames=25,limit_degrees=limit,
                switch_stroke_mm=round(stroke,4),min_gaps_mm={k:round(v,4) for k,v in minima.items()})


def service(rest):
    scene=Scene(NEW,'battery')
    cell=rest['battery']
    assert np.allclose(np.asarray(cell.bounding_box()).reshape(2,3).mean(0),CELL,atol=.001)
    assert cell.bounding_box()[1]>rest['sensor'].bounding_box()[4]
    assert cell.bounding_box()[2]>rest['sensor'].bounding_box()[5]
    gaps={}
    for step in scene.mod['steps']:
        for f in step['samples']:
            if 'battery' not in f:
                continue
            obj=scene.at('battery',pose=f)
            for name in ('cap','sensor','gravity_plug','sensor_lead','hinge_pin','pin_clip','rod','paddle_stop','carrier'):
                key='battery / '+name
                gaps[key]=min(gaps.get(key,1.5),obj.min_gap(rest[name],1.5))
    print('Service gaps',gaps,flush=True)
    assert min(gaps.values())>.18
    corridor=box((CELL[0]+13.5,CELL[1]-4.,CELL[2]-1.45),(22.,CELL[1]-1.3,CELL[2]+1.45))
    gaps['lead exit']=corridor.min_gap(rest['carrier'],2.)
    assert gaps['lead exit']>.35
    # Gauge several unmeasured lengths with a square-ended blank. In the
    # rear band each blank needs material both above and below at both ends.
    from rails134 import END, MOUTH
    for length in (22.,23.,24.,25.,26.,27.):
        x=END+.25
        blank=box((x,CELL[1]-5.9,CELL[2]-1.95),(x+length,CELL[1]+5.9,CELL[2]+1.95))
        assert blank.min_gap(rest['carrier'],1.)>.19
        for a,b in [(x,x+4.),(x+length-6.,x+length)]:
            for h in (-2.8,2.7):
                z=CELL[2]+h
                patch=rest['carrier'] ^ box((a,38.,z),(b,40.6,z+.1))
                assert patch.volume()>.125,(length,a,h,patch.volume())
        gaps[f'{length:g} mm blank vs mouth (+ exposed)']=x+length-MOUTH
    return {k:round(v,4) for k,v in gaps.items()}


def assembly_path(rail):
    scene=Scene(NEW,'pin_hinge')
    clearances={}
    for step in range(12,24):
        if step==17:
            continue
        for f in scene.mod['steps'][step]['samples']:
            for k in ('hinge_pin','paddle_stop','cap','connector','pin_clip','sensor','sensor_lead','gravity_plug'):
                if k not in f:
                    continue
                obj=scene.at(k,pose=f)
                key=str(step)+' / '+k
                clearances[key]=min(clearances.get(key,1.5),obj.min_gap(rail,1.5))
    print('Paddle entry',sorted(clearances.items(),key=lambda p:p[1])[:5],flush=True)
    assert min(clearances.values())>.18
    return {k:round(v,4) for k,v in clearances.items()}


def fit():
    donor=read(PRIOR.parent/'fit.json')
    assert sha(PRIOR)==donor['guide']
    result=dict(guide=sha(NEW),physical_fit_verified=False,grip_views=sources(),
                spacing_mm=verify(NEW), unchanged_clip_checks=donor['unchanged_clip_checks'])
    scene=Scene(NEW,'press')
    rest={k:scene.at(k,-1) for k,v in scene.mod['actors'].items() if 'file' in v}
    ref=Scene(REF,'pin_hinge')
    rest['rod']=ref.at('rod')
    old=Scene(PRIOR,'press').at('carrier',-1)
    body=rest['carrier']
    assert abs((old^rest['rod']).volume()-(body^rest['rod']).volume())<.002
    # Keep the actual printed additions. Ignore numerical flakes from
    # differencing coincident triangles on the unchanged lower carrier.
    from design129 import hinge_frame
    from design125 import solid
    bare=solid(hinge_frame(ref.at('carrier')))
    difference=body-bare
    pieces=[part for part in difference.decompose() if part.volume()>.002]
    assert pieces
    extra=M.compose(pieces)
    print('Added volume and bounds',extra.volume(),extra.bounding_box(),flush=True)
    assert abs(body.volume()-bare.volume()-extra.volume())<.01
    assert len(pieces)==2 and extra.bounding_box()[1]>27
    result['paddle_entry_mm']=assembly_path(extra)
    result['movement']=movement(scene,rest,extra,donor['movement']['limit_degrees'])
    result['service_mm']=service(rest)
    result['lead_gaps_mm']=seated_lead(scene,[rest[n] for n in ('carrier','battery','rod')])
    result['assembly']=insertion(ref,Scene(NEW,'pin_hinge'),body)
    yaw111.GUIDE=NEW
    yaw=yaw111.measure()
    assert all(row['first']=='switch' for row in yaw.values())
    result['yaw']=yaw
    limit=min(v['limits_deg']['switch'] for v in yaw.values())-.035
    assert limit>.04
    sweep=offaxis111.scan(NEW,[(0.,0.,0.,i*limit) for i in (-1,0,1)])
    assert min(sweep['minima'].values())>0 and sweep['max_button_gap_mm']<.01,sweep
    result['travel']=sweep
    print('Off-axis',sweep,flush=True)
    save(OUT/'fit.json',result)


if __name__=='__main__':
    fit()
