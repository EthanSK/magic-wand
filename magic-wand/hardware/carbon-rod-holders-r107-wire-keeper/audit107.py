"""Inspect both independent Bambu slices before releasing one keeper."""
import sys
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import json
import numpy as np
from PIL import Image
from plate107 import NAME, OUT, PLATE, GCODE, LABEL, read, digest, save
from parts52 import audit
from support51 import q, GRID, footprint, lost_islands
from tower_check52 import measure
from release_accessories52 import package


def qualify(original, reopened):
    layout = PLATE/'layout.3mf'
    frame=read(layout.with_suffix('.frame.json'))
    assert frame['layout_sha256']==digest(layout)
    record=frame['parts'][NAME]
    assert record['source_sha256']==digest(PLATE/record['source'])
    reports=[inspect(p,layout,record) for p in (original,reopened)]
    # Studio can print the rear stops in reverse order and move progress
    # messages. Compare deposited plastic rather than command timestamps.
    a,b=[np.asarray(Image.open(p.with_suffix('.png'))).any(axis=2) for p in (original,reopened)]
    assert a.shape==b.shape and reports[0]['layers']==reports[1]['layers']
    different=float((a^b).sum()/(a|b).sum())
    assert different<.003, different
    assert reports[0]['spring']==reports[1]['spring']
    assert reports[0]['bounds_mm']==reports[1]['bounds_mm']
    result=PLATE/'checks.json'
    save(result,dict(physical_fit_verified=False,footprint_difference=different,frame=frame,primary=reports[0],reopened=reports[1]))
    package(original,PLATE/LABEL,{NAME},[result])
    print('Checked',reports[0]['layers'],'layers', reports[0]['filament_g'],'g including tower')


def plate_height(code):
    return float(code.split(b'; Z_HEIGHT:')[-1].splitlines()[0])


def inspect(path,layout,frame):
    native=read(path.with_suffix('.native.json'))
    plate,=native['plates']
    assert native['return_code']==0 and not plate['warning_message'] and native['archive_sha256']==digest(path)
    machine=path.with_suffix('.machine.json')
    audit(path,layout,machine,expected={NAME})
    with ZipFile(path) as z:
        code=z.read(GCODE)
        cfg=json.loads(z.read('Metadata/project_settings.config'))
        zinfo=z.read('Metadata/slice_info.config')
        obj,=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert obj.get('skipped')=='false' and obj.get('name')==NAME
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['timelapse_type']=='1' and cfg['enable_prime_tower']=='1'
    tower=measure(path)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert tower['second_layer_overlap_with_connected_base_mm2']>=.95*tower['second_layer_area_mm2']
    assert tower['minimum_bed_edge_mm']>2
    for pair in tower['root_joints']:
        if pair['upper_layer_top_mm'] <= plate_height(code):
            assert pair['contact_mm2']>0 and not pair['unbacked_islands'],pair
    v,names,_=q.extrusion_points(code.decode(),.04)
    v[:,:2]+=np.fromstring(cfg['extruder_offset'][0],sep='x')
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    assert not any(t.startswith(('Support','Raft')) for t in names), names
    item=v[~np.isin(v[:,5],[i for i,t in enumerate(names) if t in ('Prime tower','Brim','Skirt')])].copy()
    lift=np.rint(item[:,7]*5).astype(int)
    assert np.max(abs(lift*.2-item[:,7]))<.001
    origin=np.floor(item[:,:2].min(0))-3
    dims=tuple(np.ceil((item[:,:2].max(0)-origin+3)/GRID).astype(int)[::-1])
    previous=None
    sections=[]
    images=[]
    for i in range(1,int(max(lift))+1):
        layer=item[lift==i]
        body=footprint(layer,origin,dims)
        assert body.any()
        if previous is not None:
            gaps=lost_islands(body,previous,origin)
            assert not gaps,(i,gaps)
        image=np.zeros((*dims,3),dtype=np.uint8)
        image[body]=[246,183,66]
        if previous is not None:
            image[body & ~previous]=[101,209,239]
        # Each of the strap's five layers must bridge both arms with real
        # material. Reject a missing upper skin or any disconnected neck.
        local=(layer[:,:2]-np.asarray(frame['assembly_to_machine'])[:2,3])@np.asarray(frame['assembly_to_machine'])[:2,:2]
        if i<=5:
            for x in np.arange(-9.,9.01,.2):
                y=local[(abs(local[:,0]-x)<.07)&(local[:,1]>-5.)&(local[:,1]<-1.3),1]
                assert len(y)>1 and y.max()-y.min()>1.45,(i,x,y)
        images.append(image[::-1])
        sections.append([i,round(float(body.sum()*GRID**2),2),
                         None if previous is None else round(float((body&previous).sum()*GRID**2),2)])
        previous=body
    assert sections[0][1]>50 and sections[1][2]>50
    while len(images)%4:
        images.append(np.zeros_like(images[0]))
    Image.fromarray(np.vstack([np.hstack(images[i:i+4]) for i in range(0,len(images),4)])).save(path.with_suffix('.png'))
    return dict(archive=digest(path),paths=sha256(code).hexdigest(),layers=len(sections),time_s=plate['total_predication'],
                filament_g=float(ET.fromstring(zinfo).find('plate/filament').get('used_g')),bounds_mm=[item[:,:2].min(0).round(2).tolist(),item[:,:2].max(0).round(2).tolist()],machine=read(machine)['machine'],tower=tower,layer_area_and_overlap_mm2=sections,
                warnings=plate['warning_message'],feature_types=names,spring=check_rails(v,names,np.array(frame['assembly_to_machine'])))


def check_rails(points,names,matrix):
    # Check both narrow slots where the side springs must move, including removable brims.
    v=points.copy()
    v[:,:2]=(v[:,:2]-matrix[:2,3])@matrix[:2,:2]
    y=v[:,1]
    radius=v[:,3]/2
    removable=np.isin(v[:,5],[i for i,t in enumerate(names) if t in ('Brim','Skirt','Prime tower')])
    layers=[]
    for side in (-1,1):
        x=side*v[:,0]
        for i in range(1,9):
            band=(np.abs(v[:,7]-.2*i)<.001)&(np.abs(y+1.90)<.035)
            rail=band&(x>11.8)&(x<13.6)
            web=band&(x>10)&(x<11.8)
            assert rail.any() and web.any(),(side,i)
            lo=float((x-radius)[rail].min())
            assert (rail & ~removable).any()
            hi=float((x+radius)[rail & ~removable].max())
            gap=lo-float((x+radius)[web].max())
            print(side,i,round(hi,3),round(gap,3),round(hi-lo,3))
            assert gap>.30 and hi-lo>.70 and hi<13.45
            layers.append([side,i,round(hi,3),round(gap,3),round(hi-lo,3)])
    return dict(section_y_mm=-1.9,side_layer_outer_gap_width_mm=layers)


if __name__=='__main__':
    qualify(*map(Path,sys.argv[1:]))
