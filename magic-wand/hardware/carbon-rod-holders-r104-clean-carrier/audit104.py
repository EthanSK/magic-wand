"""Check both moving-parts slices, with finite bead widths and actual layer intervals."""
import shutil
from zipfile import ZipFile
import sys
from pathlib import Path
import numpy as np
from plate104 import OUT, pair, write_json
from audit103 import sha, q, measure, audit, package, footprint, dilation, GRID, lost_islands
from xml.etree import ElementTree as ET
import json


def inspect(file, project, stage, output, poses):
    with ZipFile(file) as f:
        config=json.loads(f.read('Metadata/project_settings.config'))
        xml=ET.fromstring(f.read('Metadata/slice_info.config'))
        program=f.read('Metadata/plate_1.gcode').decode()
    assert config['printer_model']=='Bambu Lab A1 mini' and config['nozzle_diameter']==['0.4']
    assert config['curr_bed_type']=='Textured PEI Plate' and config['filament_type']==['PETG']
    assert config['nozzle_temperature']==['245'] and config['textured_plate_temp']==['60']
    assert config['extruder_offset']==['0x0']
    pair.native_plate(xml,pair.NAMES)
    audit(file,project,output/(stage+'-machine.json'),expected=set(pair.NAMES))
    tower=measure(file)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert all(not a['unbacked_islands'] for a in tower['root_joints'])
    points,names,_=q.extrusion_points(program,.05)
    x,y,z=107-points[:,0],points[:,1]-53,20.97-points[:,7]
    r=points[:,3]/2
    layer=np.rint(points[:,7]*5).astype(int)
    assert (points[:,:2]-r[:,None]).min()>0 and (points[:,:2]+r[:,None]).max()<180
    assert abs(layer*.2-points[:,7]).max()<.001
    category=lambda *k: np.isin(points[:,5],[i for i,s in enumerate(names) if s.startswith(k)])
    support=category('Support')
    aux=category('Support','Skirt','Prime tower','Brim','Raft')
    report=dict(tower=tower,layers=int(layer.max()), support_max_z=float(points[support,7].max()))
    for item in xml.findall('plate/object'):
        assert item.get('skipped')=='false'
        name=item.get('name')
        pick=points[:,6]==int(item.get('identify_id'))
        origin=np.floor(points[pick,:2].min(0))-2
        dims=tuple(np.rint((np.ceil(points[pick,:2].max(0))+2-origin)[::-1]/GRID).astype(int))
        mask=lambda region:footprint(points[pick&region],origin,dims)
        area=lambda a:round(float(a.sum()*GRID**2),3)
        islands=[]
        height=int(layer[pick].max())
        for k in range(1,height+1):
            current=mask((layer==k)&~aux)
            if k==1:
                stats=dict(contact_mm2=area(current),with_brim_mm2=area(mask((layer==1)&~support)))
            else:
                if k==2:stats['second_layer_join_mm2']=area(prev&current)
                islands.extend([k,island] for island in lost_islands(current,prev|dilation(mask(support&(layer==k-2)),2),origin))
            prev=current
        stats.update(floating=islands,height_layers=height)
        report[name]=stats
        print(stage,name,str(stats)[:470],flush=True)
        assert not islands and stats['second_layer_join_mm2']>25
        if name=='Lift_Stop_Bar':
            dx,dy=points[:,0]-poses[name][0][3],points[:,1]-poses[name][1][3]
            split=pick&(dx>-14.42)&(dx<-9.05)&(abs(dy-29.4)<1.7)
            assert split.any()
            opening=(abs(dy[split]-29.4)-r[split]).min()*2
            catches=[]
            for sign in (-1,1):
                tip=split&(dx<-13.4)&(sign*(dy-29.4)>0)&category('Outer wall')
                catches.append([round(float((sign*(dy-29.4)+r)[tip&(layer==k)].max()),3)
                                for k in np.unique(layer[tip])])
            print('spring fork',opening,catches,flush=True)
            stats.update(min_fork_gap_mm=float(opening),half_width_at_catches_mm=catches)
            assert opening>.22 and min(map(len,catches))>=4
            continue
        # Check both post holes, the pin bore and both bridge ends. Include supports in clearance.
        bore=pick&(abs(x)<8.3)&(y>39)&(y<46)&(z>8)&(z<16)
        radius=np.hypot(np.maximum(abs(y-42.9)-r,0),np.maximum(abs(z+.1-12.7)-.1,0))
        stats['min_bore_radius_mm']=float(radius[bore].min())
        assert stats['min_bore_radius_mm']>1.5
        seats=mask((layer==9)&~aux)&~mask((layer==8)&~aux)
        stats['seat_backed_mm2']=area(seats&mask((layer==7)&support))
        assert stats['seat_backed_mm2']>0 and not (seats&mask((layer==8)&support)).any()
        for sign,key in [(-1,'left'),(1,'right')]:
            dr=np.hypot(np.maximum(abs(x-sign*7.75)-1.27,0),np.maximum(np.maximum(24.55-y,y-27.192),0))-r
            clear=float(dr[pick&~aux].min())
            assert clear>.03
            near=(x*sign>8)&(x*sign<10.7)&(y>25.8)&(y<33)&~aux
            bridge=pick&near&(abs(y-29.4)<.4)&(z<11.6)
            levels=np.unique(layer[bridge])
            first=int(levels.min())
            common=mask(near&(layer==first))
            anchors=[area(common&mask(near&(layer==first-1)&bank)) for bank in (y<29.4,y>29.4)]
            for k in levels[1:]:
                common&=mask(near&(layer==k))
            stats[key]=dict(post_gap_mm=clear,sill_layers=levels.tolist(),end_backing_mm2=anchors,
                            continuous_sill_mm2=area(common))
            print(key,stats[key],flush=True)
            assert len(levels)>=5 and np.all(np.diff(levels)==1) and min(anchors)>.5 and area(common)>5
    return report


if __name__=='__main__':
    root=Path(sys.argv[1])/'pair'
    target=OUT/'print-pair'
    target.mkdir(exist_ok=True)
    project=target/'R104-Paddle-and-Stop-editable.3mf'
    shutil.copyfile(root/'layout.3mf',project)
    poses=json.loads((root/'poses.json').read_text())
    primary=root/'OP1-hinge.gcode.3mf'
    report=target/'qualification.json'
    checks={stage:inspect(file,project,stage,target,poses)
            for stage,file in [('primary',primary),('reopened',root/'reopened'/primary.name)]}
    write_json(report,dict(poses=poses,physical_fit_verified=False,editable=sha(project),
        models={f.name:sha(f) for f in (OUT/'models').glob('*.stl')},slices=checks))
    package(primary,target/'R104-Paddle-and-Stop-A1-mini-PETG-print-only.3mf',pair.NAMES,[report])
