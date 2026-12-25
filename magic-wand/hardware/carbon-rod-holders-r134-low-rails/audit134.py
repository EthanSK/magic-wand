"""Check both native passes in installed coordinates, then package the verified toolpaths."""
from pathlib import Path
import sys
import numpy as np
from plate134 import SOURCE, PLATE, KIT, TIES, NAMES, FIXTURES, CARRIER
from design134 import NEW,CELL,read,sha
from audit132 import paired_studs,clip_check
from audit129 import holder
from design111 import PIVOT
from check_combined131 import carrier_foot, check_pads, verify118, save, program, checks, check
from audit126 import paths
from paths118 import board_coords, material, post
import paths110
from hashlib import sha256
from zipfile import ZipFile
from xml.etree import ElementTree as ET


def inspect_holder(p,kind):
    x,y,z,r=p.T
    result=holder(p,kind,{0:0,2:0},CELL)
    # The bearing and lift-stop stay in exactly the long-hinge position.
    dy=y-PIVOT[0]
    effective=np.hypot(dy,np.maximum(0.,abs(z-PIVOT[1])-r+.1))-.1
    pin=effective[(abs(x)>8.9)&(abs(x)<11.3)]
    if len(pin):
        result['bearing_radius_mm']=round(float(pin.min()),4)
        assert pin.min()>1.50,result
    slot=(abs(x)<13.4)&(abs(x)>11.1)&(y>28.2)&(y<30.6)&(z>11.5)&(z<12.25)
    result['slide_core']=int(slot.sum())
    # Include the full right-side entry as well as the installed pouch.
    entry=(x>CELL[0]-13.5-r)&(abs(y-CELL[1])<6.0)&(abs(z-CELL[2])<1.95+r)
    result['cell_path']=int(entry.sum())
    print(kind,result,flush=True)
    assert not result['battery'] and not result['cell_path']
    if kind!='brim':
        assert not result['slide_core']
    if kind=='support':
        assert not ((abs(x)<11.)&(y>26.)&(z>8.)).any()
        windows=(abs(x)>9.2-r)&(abs(x)<13.4+r)&(y>33.)&(y<41.)&(z>10.4-r)&(z<15.7+r)
        pockets=(abs(x)>9.-r)&(abs(x)<17.2+r)&(y>27.1)&(z>19.4-r)
        assert not (windows|pockets).any()
        result['rail_support_samples']=int((windows|pockets).sum())
    return result


def inspect(v,roles,ids,parts,folder):
    result={}
    for kind,points in paths(v,roles,ids[CARRIER],parts[CARRIER]):
        result[kind]=inspect_holder(points,kind)
        if kind=='part':
            x,y,z,r=points.T
            # Rear land on each side needs a continuous seat and roof. The
            # closed end also needs a wall through the full battery thickness.
            for side in (-1,1):
                for key,level in (('floor',-2.8),('roof',2.7)):
                    keep=(x*side>9)&(x*side<12)&(y>=39)&(y<40.6)&(abs(z-CELL[2]-level)<r)
                    count=len(np.unique(np.round(y[keep],2)))
                    assert count>=6,(side,key,count)
                    result[f'{side} {key} layers']=count
            end=(x<-12)&(y>29)&(y<40)&(abs(z-CELL[2])<r)
            wall=np.sort(np.unique(y[end].round(2)))
            assert len(wall)>50 and np.diff(wall).max()<.22
            result['end_wall_layers']=len(wall)
    # Compare both holes with the qualified previous posts.
    old=read(SOURCE.parent/'checks.json')['primary']['holder']['posts']
    carrier=material(v,roles,ids[CARRIER])
    x,y,z=board_coords(carrier,parts[CARRIER])
    for name,(px,py) in zip(('OP1_Rounded_End_Post','OP1_Connector_End_Post'),post.EYES):
        dx,dy=np.asarray(post.b.board_matrix())[:2,:2]@np.vstack((x-px,y-py))
        sel=(abs(dy)<.15)&(z>7.78)&(z<8.90)
        span=sum(float(np.min(dx[sel&(s*dx>0)]*s-carrier[sel&(s*dx>0),3]*.5)) for s in (-1,1))
        assert 3.30<span<3.75 and span-old[name]['max_post_mm']>.01
        result[name+'_bore_mm']=round(span,4)
    result['studs']=paired_studs(v,roles,ids,parts)
    for name in ('DFR_Clip_Left','DFR_Clip_Right'):
        result[name]=clip_check(material(v,roles,ids[name]),parts[name],folder/(name+'.png'))
    for name in ('Pin_Clip','Pin_Clip_Spare'):
        rows=paths110.clip_section(v,parts[name])
        assert len(rows)==6
        for r in rows:
            assert abs(r['mouth']-paths110.MOUTH*2)<.075 and 1.86<r['seat']<2.02
            assert r['min_leg']>.76 and min(r['slot'],r['middle'])>.5
            assert r['bridge_fraction']>.98 and r['continuous_rows']>=14
        result[name]=rows
    return result


def verify_plate(work,plate=PLATE,kit=KIT,extra=None):
    layout=plate/'layout.3mf'
    frame=read(layout.with_suffix('.frame.json'))
    names=frame['names']
    assert names[:len(NAMES)]==NAMES and (extra or names==NAMES)
    assert frame['parent_layout_sha256']==sha(SOURCE)
    assert read(NEW.parent/'fit.json')['guide']==sha(NEW)
    assert set(NAMES)<=set(read(NEW)['print_components']['keys'])
    parent=read(SOURCE.with_suffix('.frame.json'))
    assert [n for n in NAMES if parent['parts'][n]['source_sha256']!=frame['parts'][n]['source_sha256']]==[CARRIER]
    verify118.NAMES=names
    baseline=verify118.motion_settings(layout)
    stages=[work/phase/'Complete.gcode.3mf' for phase in ('primary','reopened')]
    for file in stages:
        assert verify118.motion_settings(file,baseline['profile'])==baseline
    cache=work/'evidence.json'
    if not cache.is_file():
        save(cache,check(plate,names,*stages,fixtures=FIXTURES))
    report=read(cache)
    assert frame==report['frame'] and sha(layout)==frame['layout_sha256']
    report['guide']=sha(NEW)
    for file in stages:
        folder=file.parent
        record=report[folder.name]
        raw,ids=program(file)
        assert set(ids)==set(names) and sha(file)==record['archive']
        assert sha256(raw.encode()).hexdigest()==record['gcode_sha256']
        record['machine']=read(folder/'machine.json')
        assert record['machine']['machine']['passed'] and record['machine']['archive_sha256']==sha(file)
        assert set(record['machine']['parts'])==set(names)
        v,roles,_=checks.q.extrusion_points(raw,.06)
        foot=carrier_foot(v,roles,ids[CARRIER])
        record['carrier_foot']=foot
        print(folder.name,foot,flush=True)
        assert foot['islands']==1 and foot['largest_connected_mm2']>2550
        assert foot['holder_with_pads_mm2']>2000 and foot['y_span_mm']>60
        assert record['parts'][CARRIER]['second_layer_join_mm2']>2000
        record['carrier_pads']=check_pads(v,roles,ids[CARRIER],frame['parts'][CARRIER],TIES)
        record['holder']=inspect(v,roles,ids,frame['parts'],folder)
        if extra:
            record['extras']=extra(v,roles,ids,frame['parts'])
        del v
        record['views']={f.name:sha(f) for f in sorted(folder.glob('*.png'))}
    save(plate/'checks.json', report)
    files = [plate/'checks.json', layout.with_suffix('.frame.json')]
    out = checks.package(stages[0],plate/kit,set(names),files)
    receipt = read(plate/'print-only.json')
    assert receipt['sha256']==sha(out)
    assert receipt['reviewed_reports_sha256']=={f.name:sha(f) for f in files}
    with ZipFile(out) as z:
        assert z.testzip() is None
        objs = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(o.get('name') for o in objs) == sorted(names)
        assert all(o.get('skipped') == 'false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==report['primary']['gcode_sha256']
    print('Checked',len(names),sha(out),flush=True)


if __name__=='__main__':
    verify_plate(Path(sys.argv[1]))
