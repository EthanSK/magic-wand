"""Audit actual bead positions in both independently sliced copies of the strap."""
import hashlib
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from PIL import Image
from plate122 import PLATE, LAYOUT, FILE, KEEPER, read, digest, save, OUT, MESH
from design122 import NEW
from audit107 import inspect, package, GCODE, q


def contact(path,frame):
    with ZipFile(path) as z:
        cfg=json.loads(z.read('Metadata/project_settings.config'))
        points,names,_=q.extrusion_points(z.read(GCODE).decode(),.025)
    assert cfg['filament_colour']==['#AF7933']
    points[:,:2]+=np.fromstring(cfg['extruder_offset'][0],sep='x')
    return ends(points,names,frame)


def ends(points,names,frame,*,step_z=1.8):
    """Check both keeper arms on their own or among other fittings. GPT-6.3 Astra."""
    tx=np.array(frame['assembly_to_machine'])
    points[:,:2]=(points[:,:2]-tx[:2,3])@tx[:2,:2]
    fixed=~np.isin(points[:,5],[i for i,n in enumerate(names) if n in ('Prime tower','Brim','Skirt')])
    assert step_z in (1.74,1.8)
    rows=[]
    for side in (-1,1):
        x,y,r,z=points[:,0]*side,points[:,1],points[:,3]/2,points[:,7]
        for i in range(1,14):
            # The hinge profile places the ninth step at 1.74 instead of
            # 1.8 mm. Still require that exact plane and a solid next layer.
            height=step_z if i==9 else .2*i
            band=fixed&(x>5)&(x<9.5)&(abs(z-height)<.01)&(y>-.6)
            if i==13:
                assert not band.any()
                continue
            assert band.any(), (side,i,'missing step')
            face=band&(x<6.65)&(y>.40)
            assert face.any(),(side,i,'no end contact')
            reach=float(max((y+r)[face]))
            width=float(max((x+r)[face])-min((x-r)[face]))
            nearest=float(min((x-r)[band]))
            tip=float(max((y+r)[band]))
            rows.append([side,i,*np.round([reach,width,nearest,tip],4).tolist()])
            print('arm',rows[-1],flush=True)
            assert 1.06<reach<1.32 and width>.48 and nearest>5.23,(side,i,reach,width,nearest)
            assert tip<(2.22 if i<=8 else 1.32)
    return rows


def main(work):
    frame=read(LAYOUT.with_suffix('.frame.json'))
    assert frame['layout_sha256']==digest(LAYOUT)
    part=frame['parts'][KEEPER]
    assert digest(MESH)==part['source_sha256']
    proof={'physical_fit_verified':False,'frame':frame}
    masks=[]
    for name in ('primary','reopened'):
        path=work/name/'Complete.gcode.3mf'
        record=inspect(path,LAYOUT,part)
        record['arm_sections_side_layer_reach_width_inner_tip']=contact(path,part)
        masks.append(np.asarray(Image.open(path.with_suffix('.png'))).any(axis=2))
        proof[name]=record
    a,b=masks
    proof['footprint_difference']=float((a^b).sum()/(a|b).sum())
    assert proof['footprint_difference']<.003
    for key in ('layers','spring','bounds_mm','arm_sections_side_layer_reach_width_inner_tip'):
        assert proof['primary'][key]==proof['reopened'][key],key
    result=PLATE/'checks.json'
    save(result,proof)
    reports=[result,OUT/'design122.json',OUT/'fit.json']
    fit=read(reports[-1])
    assert fit['part']==digest(MESH) and fit['guide']==digest(NEW)
    package(work/'primary/Complete.gcode.3mf',FILE,{KEEPER},reports)
    receipt=read(PLATE/'print-only.json')
    assert digest(FILE)==receipt['sha256'] and receipt['gcode_bytes_unchanged']
    assert receipt['reviewed_reports_sha256']=={r.name:digest(r) for r in reports}
    with ZipFile(FILE) as z:
        assert z.testzip() is None
        obj,=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert obj.get('name')==KEEPER and obj.get('skipped')=='false'
        assert hashlib.sha256(z.read(GCODE)).hexdigest()==receipt['gcode_sha256']==proof['primary']['paths']
    print(FILE.name,record['time_s'],record['filament_g'])


if __name__=='__main__':
    main(Path(sys.argv[1]))
