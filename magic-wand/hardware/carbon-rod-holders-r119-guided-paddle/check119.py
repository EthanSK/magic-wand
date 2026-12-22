"""Compare the actual exported paddle with R118, including yaw about the axle."""
import subprocess
from design119 import *
import check115
import interfaces111
import yaw111
from verify111 import key_digest
from offaxis111 import spindle, tilt
from check103 import gap, overlap


def sweep():
    # Use the historical R114 reference for the unchanged tall slide windows.
    check115.NEW = NEW
    check115.GUIDE = prior.design115.GUIDE
    local = check115.local()
    result = interfaces111.run(NEW)
    result['local'] = local
    (OUT/'fit.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    yaw111.GUIDE = NEW
    contacts = yaw111.measure()
    yaw = dict(key_modules_sha256=key_digest(read(NEW)),physical_fit_verified=False,
               probe_step_deg=.2,probe_limit_deg=2.6,contacts=contacts)
    (OUT/'yaw.json').write_text(json.dumps(yaw,indent=2,allow_nan=False)+'\n')


def verify():
    guide = read(NEW)
    signature = key_digest(guide)
    assert read(OUT/'design119.json')['guide']==sha(NEW)
    assert sha(GUIDE)==guide['sources']['parent_guide_sha256']
    for f,digest in guide['sources']['meshes_sha256'].items():
        assert sha(OUT/f)==digest
    for key,mod in guide['modules'].items():
        prev=read(GUIDE)['modules'][key]
        assert mod['steps']==prev['steps']
        for name,actor in mod['actors'].items():
            if 'file' not in actor: continue
            a=(OUT/actor['file']).resolve()
            b=(GUIDE.parent/prev['actors'][name]['file']).resolve()
            assert a==(PADDLE if name=='cap' else b)
    assert sorted(sum(guide['print_components'].values(),[]))==NAMES
    subprocess.run(['node',H/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW],check=True)
    fit=read(OUT/'fit.json')
    yaw=read(OUT/'yaw.json')
    assert signature==fit['key_modules_sha256']==yaw['key_modules_sha256']
    test=fit['off_axis']
    assert not fit['hinge']['peak_overlaps_mm3']
    assert test['poses']==525 and test['full_travel_mm']>.80
    assert min(test['minima'].values())>0 and test['minima']['rim']>.075
    assert test['max_button_gap_mm']<.006 and test['minima']['contact']>.18
    sc=Scene(NEW,'pin_hinge')
    old=Scene(GUIDE,'pin_hinge')
    p,prev=sc.at('cap'),old.at('cap')
    sw=sc.at('switch')
    # Extract only material at switch height. This excludes the working oval.
    def walls(part):
        return part ^ prior.box((-10.,-9.,15.25),(10.,8.,17.55))
    delta=p-prev
    assert (prev-p).volume()<.001
    sides=sorted((s for s in delta.decompose() if s.volume()>.1),key=lambda s:s.bounding_box()[0])
    assert len(sides)==2
    for side in sides:
        assert side.bounding_box()[2]>15.29 and side.volume()>25
        assert gap(side,sc.at('plunger'))>.95
    assert all(gap(walls(obj),sw)>.48 for obj in (p,prev))
    assert gap(walls(prev),sw)>2 and gap(walls(p),sw)<.6
    assert abs(p.volume()-prev.volume())<80
    assert check115.openings(GUIDE)==check115.openings(NEW)
    poses=sc.mod['steps'][17]['samples']
    rest=poses[0]
    down=min(poses,key=lambda f:f['plunger'][11])
    mid=min(poses,key=lambda f:abs(f['plunger'][11]-(rest['plunger'][11]+down['plunger'][11])/2))
    axis=np.array([0,*spindle(sc)])
    old_yaw=read(GUIDE.parent/'yaw.json')['contacts']
    limits={}
    for name, probe in yaw['contacts'].items():
        # Deliberate contact must first occur on the selected switch side,
        # never the roof, button cap, switch ends or OP1 retaining posts.
        angle=probe['limits_deg']['switch']
        old_angle=old_yaw[name]['limits_deg']['carrier']
        assert probe['first']=='switch' and .45<angle<old_angle*.6,(name,probe)
        pose={'rest':rest,'middle':mid,'click':down}[name.split('_')[0]]
        sense=-1 if name.endswith('left') else 1
        mat=tilt(axis,0,sense*(angle+.02))
        touch=sc.at('cap',pose=pose).transform(mat) ^ sw
        assert touch.volume()>.00001
        assert touch.bounding_box()[5]<=17.501 and touch.bounding_box()[2]<17.
        assert overlap(sc.at('cap',pose=pose).transform(tilt(axis,0,sense*(angle-.04))),sw)<1e-6
        reach=axis[1]-sc.at('plunger').bounding_box()[1]
        limits[name]=dict(angle_deg=angle,before_deg=old_angle,side_contact_bounds=touch.bounding_box(),
                          arc_mm=round(reach*np.sin(np.deg2rad(angle)),3))
    # Nearly at the side stop, test the entire press again, both directions.
    angle=min(v['angle_deg'] for v in limits.values())-.08
    edge=interfaces111.scan(NEW,[(0,0,0,z) for z in [-angle,angle]])
    assert edge['minima']['rim']>0 and edge['minima']['contact']>.1
    assert edge['minima']['case']>0 and edge['max_button_gap_mm']<.01
    out=dict(guide=sha(NEW),physical_fit_verified=False,
             side_gap_mm=gap(walls(p),sw),prior_gap_mm=gap(walls(prev),sw),
             sides_mm3=[s.volume() for s in sides],limits=limits,near_stop=edge)
    print(json.dumps(out),flush=True)
    (OUT/'guide-check.json').write_text(json.dumps(out,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    if '--verify-only' not in sys.argv:
        sweep()
    verify()
    if '--register' in sys.argv:
        register_assembly(NEW,'r119',LABEL,make_current=True,group_keys=True)
        assert sha(NEW)==read(OUT/'guide-check.json')['guide']
