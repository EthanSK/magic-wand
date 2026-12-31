"""Prove both native Studio passes against the complete assembly, then bind one job."""
from pathlib import Path
from zipfile import ZipFile
import sys
import numpy as np
from design148 import H,GUIDE,OUT,sha,read,hinge
import plate148 as p
from plate148 import PLATE,LAYOUT,FIXTURES,checks,key_kit,unpack,pose
from audit136 import section,verify118,save,material
from audit139 import CABLE,coordinates
from audit140 import review,badges
from audit141 import details
from tracks137 import study
from mass104 import count
import tracks146
import audit147 as x

def printed_speeds(file):
    """Check executable speeds. The profile head can miss object and height overrides."""
    with ZipFile(file) as z:
        program=z.read('Metadata/plate_1.gcode').decode()
    caps={'Outer wall':23, 'Inner wall':33, 'Overhang wall':15, 'Bridge':15}
    phases={'bed':{},'base':{},'body':{}}
    feed=0
    layer=0
    printing=False
    role=''
    for line in program.splitlines():
        if line.startswith('; CHANGE_LAYER'):
            layer+=1
            printing=False
        elif line.startswith('; start printing object, unique label id:'):
            printing=True
            role=''
        elif line.startswith('; stop printing object'):
            printing=False
        elif line.startswith('; FEATURE: '):
            role=line[11:].strip()
        if not line.startswith(('G1 ', 'G2 ', 'G3 ')):
            continue
        move=line.split(';',1)[0]
        if ' F' in move:
            feed=float(move.split(' F',1)[1].split()[0])/60
        if not printing or role not in caps or ' E' not in move:
            continue
        if not (' X' in move or ' Y' in move) or float(move.split(' E',1)[1].split()[0])<=0:
            continue
        phase='bed' if layer==1 else 'base' if layer<=4 else 'body'
        speeds=phases[phase]
        speeds[role]=max(speeds.get(role,0),feed)
        cap=15 if phase=='bed' else 35 if phase=='base' else caps[role]
        assert 0<feed<=cap+.01, (role,feed,layer)
    assert layer==304 and set(phases['body'])==set(caps)
    assert all({'Outer wall','Inner wall'}<=row.keys() for row in phases.values())
    return phases

def inspect(v,roles,ids,parts,folder):
    print('Reviewing',folder.name,flush=True)
    file=folder/'Complete.gcode.3mf'
    stats=review(v,roles,ids,parts,folder,guide=GUIDE)
    stats['sections']=study(file,LAYOUT,GUIDE,deposited=(v,roles,ids))
    stats['paddle']=details(v,roles,ids,parts,include_accessories=False)
    stats['marks']=badges(v,roles,ids,folder,plate=p)
    stats['wire_clips']=tracks146.assess(v,roles,ids[p.CARRIER],parts[p.CARRIER])
    u,y,_,r,_=coordinates(v,roles,ids,parts,CABLE)
    cfg=read(next(H.glob('carbon-rod-holders-r22-*/parameters.json')))['cable_clip']
    rod=(np.hypot(u,y)-r).min()
    core=(np.hypot(u-cfg['centres_mm'],y)-r).min()
    assert rod>3.85 and core>cfg['layout']['outer_radius_mm']+.5*cfg['conductor_od_mm']
    stats['cable_clip_radii_mm']=[round(float(n),4) for n in [rod,core]]
    fit=x.xiao_fit(v,roles,ids,parts,spares=x.SPARES,keeper_check=x.keeper)
    assert len(fit['locks'])==2*len(x.PLUGS)
    _,model,_,_=unpack(LAYOUT)
    positions={n:pose(it)[:2,3] for n,it in zip(p.NAMES,model.find("{*}build"),strict=True)}
    tabs={n:x.footprints(material(v,roles,ids[n]),positions[n],folder/(n+'.png')) for n in x.PLUGS}
    frame=read(LAYOUT.with_suffix('.frame.json'))
    stamp=x.stamp(v,roles,ids,{**frame,'development':frame['development']['xiao']},folder)
    stats.update(xiao=fit,tabs=tabs,xiao_mark=stamp,xiao_support=x.contact(v,roles,ids,parts,folder))
    from tracks148 import guards
    stats['guard_seats']=guards(v,roles,ids,parts,folder)
    return stats

def audit(work):
    frame=read(LAYOUT.with_suffix('.frame.json'))
    fit=OUT/'fit.json'
    assert read(fit)['guide']==sha(GUIDE)==frame['guide']
    assert frame['layout_sha256']==sha(LAYOUT) and frame['parent_layout_sha256']==sha(p.CORE)
    assert frame['xiao_layout_sha256']==sha(p.SENSE)
    assert all(sha(PLATE/e['source'])==e['source_sha256'] for e in frame['parts'].values())
    for name,digest in read(GUIDE)['sources']['meshes_sha256'].items():
        assert sha(OUT/name)==digest
    names=key_kit.plan(GUIDE,scope=p.SCOPE)
    assert names==frame['names']==p.NAMES and len(names)==19
    checks.NAMES=verify118.NAMES=names
    settings=checks.check_layout(LAYOUT,FIXTURES)
    motion=verify118.motion_settings(LAYOUT)
    report=dict(layout=sha(LAYOUT),guide=sha(GUIDE),locked=hinge(GUIDE),physical_fit_verified=False)
    for tag in ('primary','reopened'):
        f=work/tag/'Complete.gcode.3mf'
        assert verify118.motion_settings(f,motion['profile'])==motion
        data=section(f,settings,frame,recipe=p,guide=GUIDE,review=inspect)
        data['filament']=count(f)
        data['minimum_gap']=min(data['full_width_gaps'].values())
        data['wall_bridge_speeds_mm_s']=printed_speeds(f)
        for name in x.PLUGS:
            assert data['parts'][name]['layers']==12
        report[tag]=data
        save(f.parent/'checked.json',data)
    for name in names:
        a,b=(report[tag]['parts'][name] for tag in ('primary','reopened'))
        assert a['layers']==b['layers']
        for field in ('contact_mm2','second_layer_join_mm2','with_brim_mm2'):
            assert abs(a[field]-b[field])<max(.5,.02*a[field]),(name,field,a,b)
    assert abs(report['primary']['filament']['model_g']-report['reopened']['filament']['model_g'])<.05
    proofs=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),fit]
    save(proofs[0],report)
    package=checks.package(work/'primary/Complete.gcode.3mf',PLATE/p.KIT,set(names),proofs)
    kit=key_kit.check(GUIDE,[package],scope=p.SCOPE)
    assert kit['plates'][0]['gcode']==report['primary']['gcode_sha256']
    assert read(PLATE/'print-only.json')['reviewed_reports_sha256']=={q.name:sha(q) for q in proofs}
    save(PLATE/'kit.json',kit)
    key_kit.check(GUIDE,[package],scope=p.SCOPE,receipt=PLATE/'kit.json')
    print('Checked',kit['plates'][0]['sha256'])

if __name__=='__main__':
    audit(Path(sys.argv[1]))
