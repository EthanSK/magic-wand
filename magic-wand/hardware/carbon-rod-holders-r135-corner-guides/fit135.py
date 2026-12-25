"""Check the actual paddle, reference board and every relevant relative guide pose."""
import numpy as np
import trimesh
from design135 import OUT, PRIOR, NEW, CHANGES, read, sha, Scene, r108, M, outline, GAP
from design125 import box
from hinge129 import verify
from kit111 import save
from fit134 import movement
import yaw111
import offaxis111


def sources():
    now,old=read(NEW),read(PRIOR)
    assert now['sources']['parent_guide_sha256']==sha(PRIOR)
    for file,digest in now['sources']['meshes_sha256'].items():
        assert sha(OUT/file)==digest
    for name,module in now['modules'].items():
        parent=old['modules'][name]
        assert module['steps']==parent['steps']
        for k,a in module['actors'].items():
            if 'file' in a:
                src=CHANGES.get(k,PRIOR.parent/parent['actors'][k]['file'])
                assert (OUT/a['file']).resolve()==src.resolve()
    for path in CHANGES.values():
        mesh=trimesh.load_mesh(path)
        assert mesh.is_volume and mesh.is_watertight and len(mesh.split())==1


def relative(scene,extra,include_board=True):
    """Test the moving guides in paddle coordinates, including service with the battery out. — GPT-6.3 Astra"""
    poses={}
    for step in scene.mod['steps']:
        for f in step['samples']:
            if 'cap' not in f:
                continue
            def matrix(k):
                t=np.eye(4)
                t[:3]=np.array(f[k]).reshape(3,4)
                return t
            inverse=np.linalg.inv(matrix('cap'))
            for k in ('carrier','clip_left','clip_right','connector','post_bar','gravity_plug','paddle_stop','sensor_lead','sensor'):
                if k in f and (include_board or k!='sensor'):
                    tr=(inverse@matrix(k))[:3].round(7)
                    poses.setdefault(k,{})[tr.tobytes()]=tr
    gaps={}
    for k,group in poses.items():
        src=scene.part(k)
        gaps[k]=round(min(extra.min_gap(src.transform(t),4.) for t in group.values()),4)
    print('Insertion, service and removal',gaps,flush=True)
    assert all(v>(.13 if k=='sensor' else .18) for k,v in gaps.items()),gaps
    return gaps


def fit():
    sources()
    donor=read(PRIOR.parent/'fit.json')
    assert sha(PRIOR)==donor['guide']
    p=Scene(NEW,'press')
    rest={k:p.at(k,-1) for k,v in p.mod['actors'].items() if 'file' in v}
    orig=Scene(PRIOR,'press')
    cap,old=rest['cap'],orig.at('cap',-1)
    growth=cap.volume()-old.volume()
    assert (old-cap).volume()<.003 and 0<growth<25
    extra=(cap-old)^box((-14.,19.,16.),(14.,29.,21.))
    print('Added',extra.bounding_box(),growth,extra.volume(),flush=True)
    assert abs(extra.volume()-growth)<.01 and extra.bounding_box()[1]>=19
    upright=cap^box((-14.,19.,19.302),(14.,30.,22.))
    assert len(upright.decompose())==4
    board=rest['sensor']
    x,y=board.bounding_box()[3:5]
    gaps={}
    # The actual corner radius isn't measured. Test plausible board profiles
    # against the upright walls only, excluding the intentional seating plane.
    for radius in (1.75,1.9,2.,2.25,2.5):
        proxy=outline(x,y,radius).extrude(1.6).translate((0,0,19.30))
        gaps[str(radius)]=round(proxy.min_gap(upright,.5),4)
    assert abs(gaps['2.0']-GAP)<.004 and gaps['1.75']>.02
    print('Growth and radius sensitivity',growth,gaps,flush=True)
    # Clear every added surface throughout the motion. The tiny overlap
    # below the seat is intentional. Only test upright walls against the PCB.
    moving=Scene(NEW,'pin_hinge')
    routes=relative(moving,upright)
    # Check the braces too against everything except the board seating plane.
    braces=extra^box((-14.,19.,16.),(14.,30.,19.299))
    assert braces.volume()>0
    result=dict(guide=sha(NEW),physical_fit_verified=False,spacing_mm=verify(NEW),
                added_volume_mm3=round(growth,4),radius_to_gap_mm=gaps,guide_gaps_mm=routes)
    result['brace_gaps_mm']=relative(moving,braces,False)
    from fit134 import REF
    from design129 import hinge_frame
    from design125 import solid
    rail_diff=rest['carrier']-solid(hinge_frame(Scene(REF,'pin_hinge').at('carrier')))
    rails=M.compose([m for m in rail_diff.decompose() if m.volume()>.002])
    assert len(rails.decompose())==2
    result['movement']=movement(p,rest,rails,donor['movement']['limit_degrees'])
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
