"""Check the real G-code twice. Project each bead into fitted part coordinates."""
from pathlib import Path
from hashlib import sha256
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import numpy as np
from design126 import EYES, SHIFT, TRACK, OUT, GUIDE, read, sha, save
from plate126 import PLATE, LAYOUT, NAMES, KIT
from audit108 import check, checks
from paths118 import program, material
from paths106 import CENTRES, RADIUS


def audit(work,plate,names,kit,review):
    root=plate.parent
    guide=root/'assembly-guide.json'
    fit=root/'fit.json'
    assert read(fit)['guide']==sha(guide)
    assert sorted(sum(read(guide)['print_components'].values(),[]))==sorted(names)
    stages={s:work/s/'Complete.gcode.3mf' for s in ('primary','reopened')}
    # A previous complete check in the same scratch job is reusable only
    # for the very same plate, parts and native archives.
    cache=work/'evidence.json'
    frame=plate/'layout.frame.json'
    if not cache.exists():
        save(cache,check(plate,names,*stages.values()))
    rec=read(cache)
    assert read(frame)==rec['frame'] and rec['frame']['layout_sha256']==sha(plate/'layout.3mf')
    for f in rec['frame']['parts'].values():
        assert f['source_sha256']==sha(plate/f['source'])
    rec['guide']=sha(guide)
    for stage,file in stages.items():
        entry=rec[stage]
        assert entry['archive']==sha(file)
        assert read(file.parent/'machine.json')['machine']['passed']
        raw,ids=program(file)
        assert sorted(ids)==sorted(names) and sha256(raw.encode()).hexdigest()==entry['gcode_sha256']
        v,roles,_=checks.q.extrusion_points(raw,.06)
        entry['openings']=review(v,roles,ids,rec['frame']['parts'])
        entry['views']={name:sha(file.parent/name) for name in ['plate_1.png','top_1.png']}
        del v
    save(plate/'checks.json',rec)
    files=[plate/'checks.json',frame,fit]
    dest=checks.package(stages['primary'],plate/kit,set(names),files)
    final=read(plate/'print-only.json')
    assert final['reviewed_reports_sha256']=={p.name:sha(p) for p in files}
    assert final['sha256']==sha(dest) and final['gcode_bytes_unchanged']
    with ZipFile(dest) as z:
        assert z.testzip() is None
        objs=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(o.get('name') for o in objs)==sorted(names)
        assert all(o.get('skipped')=='false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==rec['primary']['gcode_sha256']
    print(dest.name,sha(dest))


def grove(v,roles,ids,frame):
    results={}
    for name in NAMES:
        report={}
        for kind,p in paths(v,roles,ids[name],frame[name]):
            x,y,z,r=p.T
            info={}
            if name==NAMES[0]:
                info=holder(p,kind,SHIFT)
                u=(z>14.34)&(z<17.94)
                info['guide_radius']=radius(p,EYES[0],u)
                info['stop_radius']=radius(p,TRACK[:2],(z>7.75)&(z<14.3))
                info['wire_core']=int(((np.hypot(x+7.6,y-3.5)<1.26+r)&(z<6.1)).sum())
                if kind!='brim':
                    assert info['wire_core']==0,info
            elif name==NAMES[4]:
                info['guide_radius']=radius(p,EYES[1],(z>14.34)&(z<17.94))
            elif name==NAMES[1]:
                info['shoe_holes']=[radius(p,xy,z>18.9) for xy in EYES]
                if kind=='part':
                    tip=(abs(x-.4)<.53)&(abs(y+3.82)<.44)
                    info['button_stack']=np.unique(np.round(z[tip],2)).tolist()
                    assert len(info['button_stack'])==8,info
            elif kind=='part' and name in (NAMES[2],NAMES[6],NAMES[7],NAMES[5]):
                c=TRACK[:2] if name==NAMES[5] else EYES[0]
                d=np.hypot(x-c[0],y-c[1])+r
                heights=np.unique(np.round(z,3))
                info['min_shaft_radius']=round(min(float(d[np.abs(z-level)<.001].max()) for level in heights),4)
                assert info['min_shaft_radius']>.73
            report[kind]=info
        print(name,report,flush=True)
        for kind in ('part','support'):
            for key,value in report.get(kind,{}).items():
                if key in ('guide_radius','stop_radius'):
                    assert value>.65 if kind=='part' else value>1.04
                if key=='shoe_holes':
                    assert min(value)>1.1
        results[name]=report
    return results


def paths(v,roles,idx,part):
    m=np.array(part['assembly_to_machine'])
    rows=v[v[:,6]==idx]
    for kind,points in [('part',material(rows,roles,idx)),('brim',rows[rows[:,5]==roles.index('Brim')]),
                        ('support',rows[np.isin(rows[:,5],[i for i,n in enumerate(roles) if n.startswith('Support')])])]:
        if not len(points):
            continue
        xyz=np.array([points[:,0],points[:,1],points[:,7]-points[:,4]*.5])
        x,y,z=m[:3,:3].T@(xyz-m[:3,3:4])
        yield kind,np.column_stack([x,y,z,points[:,3]*.5])


def radius(p,centre,use):
    x,y,z,r=p.T
    return round(float((np.hypot(x-centre[0],y-centre[1])-r)[use].min()),4) if use.any() else 99.


def holder(p,kind,shift,cell=(0.,24.5,11.05)):
    x,y,z,r=p.T
    res={'rod_radius':round(float((np.hypot(x,z)-r).min()),4)}
    if kind!='brim':
        assert res['rod_radius']>(3.8 if kind=='part' else 4.)
    # R106 collar datums. The horizontal print on the rear face has a
    # 0.20 mm rounded layer shoulder, not a full nozzle width in Y.
    for i,c in [(0,-21),(2,21)]:
        cx=c+shift[i]
        for side,(dx,dy) in enumerate(CENTRES):
            use=(abs(x-cx-dx)<3.)&(abs(y-dy)<3.)&(abs(z-7.85)<1.2)
            if not use.any():
                continue
            lateral=np.hypot(x[use]-cx-dx,np.maximum(0,abs(z[use]-7.85)-.25))
            dist=np.hypot(np.maximum(0,lateral-(r[use]-.1)),y[use]-dy)-.1
            gap=round(float(dist.min()-RADIUS),4)
            res[f'socket_{i}_collar_{side}_radial_gap']=gap
            assert gap>(-.24 if kind=='part' else 0),res
        if kind!='part':
            u=(abs(x-cx)<5.9+r)&(abs(y)<5.9+.1)&(z>6.95)
            res['socket_'+str(i)]=int(u.sum())
    for name,u in {
        'battery':(abs(x-cell[0])<13.5+r)&(abs(y-cell[1])<5.9+.1)&(abs(z-cell[2])<1.95+r),
        'op1_plug_core':(x>4.-r)&(x<6.7+r)&(y>9.5)&(y<11.5)&(z>4.55)&(z<7.25),
    }.items():
        res[name]=int(u.sum())
    print(kind,res,flush=True)
    assert not res['op1_plug_core']
    if kind=='support':
        assert not any(v for k,v in res.items() if k!='rod_radius' and not k.endswith('gap'))
    return res


if __name__=='__main__':
    audit(Path(sys.argv[1]),PLATE,NAMES,KIT,grove)
