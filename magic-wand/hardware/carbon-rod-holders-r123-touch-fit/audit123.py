"""Read the native primary and reopened paths back into the fitted assembly."""
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from hashlib import sha256
import sys
import json
import numpy as np

from plate123 import model, PLATE, LAYOUT, BRIM, checks
from kit111 import save, PROFILE, metaval
from paths118 import program, cradle_contact, material
from design121 import read, sha, NEW as PREVIOUS, OUT as OLD
import audit120
import audit121

PADDLE, POST = model.NAMES


def posts(arm, bar, parts):
    """Sweep post cross sections up through the upside-down printed paddle."""
    def local(p, name):
        xyz = audit121.local(p,parts[name]).T
        return np.c_[xyz,p[:,3]/2,p[:,4]/2]
    a,b = local(arm,PADDLE), local(bar,POST)
    result = {}
    for sign in [-1,1]:
        x,y = 7.75*sign,16.65
        hole = a[(abs(a[:,0]-x)<3)&(abs(a[:,1]-y)<3)&(a[:,2]>17.85)&(a[:,2]<19.3)]
        stem = b[(abs(b[:,0]-x)<1.57)&(b[:,2]+b[:,3]>17.75)&(b[:,2]<24.1)]
        assert min(len(hole),len(stem))>40
        # Horizontal bead width is XZ on the posts and XY on the cradle.
        board = stem[stem[:,2]+stem[:,3] > 19.3]
        def diameter(p):
            return 2*np.hypot(abs(p[:,0]-x)+p[:,3],abs(p[:,1]-y)+p[:,4]).max()
        passage = []
        for z in np.unique(hole[:,2]):
            layer = hole[hole[:,2]==z]
            plane = z-layer[0,4]
            above = stem[stem[:,2]+stem[:,3]>=plane]
            dx = np.sqrt(np.maximum(0.,above[:,3]**2-np.maximum(0.,plane-above[:,2])**2))
            pts = np.unique(np.round(layer[:,[0,1,3]],3),axis=0)
            profile = np.unique(np.round(np.c_[above[:,:2],dx,above[:,4]],3),axis=0)
            best = np.inf
            for i in range(0,len(profile),160):
                q = profile[i:i+160]
                offsets = np.maximum(0.,abs(pts[:,None,:2]-q[None,:,:2])-q[None,:,2:])
                best = min(best,(np.hypot(*offsets.transpose(2,0,1))-pts[:,2,None]).min())
            passage.append(round(float(best),4))
        neck = []
        for z in np.arange(21.,22.27,.1):
            row = stem[abs(stem[:,2]-z)<=stem[:,3]]
            reach = np.sqrt(np.maximum(0,row[:,3]**2-(row[:,2]-z)**2))
            neck.append([(row[:,0]+reach).max()-(row[:,0]-reach).min(),
                         (row[:,1]+row[:,4]).max()-(row[:,1]-row[:,4]).min()])
        record = dict(diameter_mm=round(float(diameter(board)),4),passage_gaps_mm=passage,
                      neck_mm=np.round(np.min(neck,axis=0),3).tolist(),layers=len(np.unique(stem[:,1])))
        print('Post',sign,record,flush=True)
        assert 2.81 < record['diameter_mm'] < 3.0 and min(passage)>.08
        assert min(record['neck_mm'])>1.45 and record['layers']>=12
        # Near the final seat the paddle engages the bar on four small
        # ramps. Use line edges on the paddle and layer faces on the bar.
        px,py,pz,pr,ph = a.T
        bx,by,bz,br,bh = b.T
        hand = sign*px
        land = (hand>5.51)&(hand<6.11)&(pz>16.94)&(pz<17.62)
        flat = (sign*bx>5.51)&(sign*bx<6.11)&(bz>16.1)&(bz<17.48)
        front = min((by-bh)[flat])-max((py+pr)[land&(py<16.65)])
        rear = min((py-pr)[land&(py>16.65)])-max((by+bh)[flat])
        wall = (hand>9)&(hand<10.9)&(abs(py-16.65)<.86)&(pz>16.11)&(pz<17.48)
        end = (sign*bx>8)&(sign*bx<9.6)&(abs(by-16.65)<.85)&(bz>16.12)&(bz<17.32)
        lateral = min((hand-pr)[wall])-max((sign*bx+br)[end])
        record['seat_clearance_mm'] = np.round([front,rear,lateral],4).tolist()
        print('Seats',sign,record['seat_clearance_mm'],flush=True)
        assert min(record['seat_clearance_mm'])>.035
        result[str(sign)] = record
    return result


def inspect(folder):
    path = folder/'Complete.gcode.3mf'
    native = read(path.with_suffix('.native.json'))
    assert native['archive_sha256']==sha(path) and native['return_code']==0
    assert len(native['plates'])==1 and not native['plates'][0]['warning_message']
    checks.NAMES = model.NAMES
    base = checks.check_layout(LAYOUT)
    with ZipFile(path) as z:
        cfg = json.loads(z.read(PROFILE))
        checks.native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),model.NAMES)
        objects = ET.fromstring(z.read('Metadata/model_settings.config')).findall('object')
        paddle, = [obj for obj in objects if metaval(obj,'name') == PADDLE]
        assert float(metaval(paddle,'brim_width'))==float(BRIM)
        assert int(metaval(paddle,'wall_loops'))==5
        for key in ('plate_1.png','top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        for key in ('timelapse_type','enable_prime_tower','filament_colour','filament_type','printer_model','nozzle_diameter','curr_bed_type'):
            assert cfg[key]==base[key]
        assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
        assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
        assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
        digest = sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    checks.audit(path, LAYOUT, folder/'machine.json', expected=set(model.NAMES))
    tower = checks.measure(path)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    raw,ids = program(path)
    assert set(ids)==set(model.NAMES)
    v,roles,_ = checks.q.extrusion_points(raw,.046)
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    wipe = v[:,5]==roles.index('Prime tower')
    assert np.array_equal(np.unique(v[wipe,7]),np.unique(v[:,7]))
    parts = read(LAYOUT.with_suffix('.frame.json'))['parts']
    layer = {}
    for name in model.NAMES:
        item = parts[name]
        assert item['source_sha256']==sha(PLATE/item['source'])
        p = v[(v[:,6]==ids[name])&~wipe].astype(float)
        layer[name] = checks.footprint_stats(p,roles)
        print(name,layer[name],flush=True)
        assert not layer[name]['floating'] and layer[name]['second_layer_join_mm2']>20
    part = v[(v[:,6]==ids[PADDLE])&~wipe].astype(float)
    foot = cradle_contact(part,roles,folder/'contact.png',ids)
    assert foot['second_join_mm2']>450 and foot['unconnected_rim_mm2']<1
    assert layer[PADDLE]['contact_mm2']>450 and foot['rim_connected_to_part_mm2']>450
    frame = parts[PADDLE]
    body = material(part,roles,ids[PADDLE])
    fit = posts(body,material(v,roles,ids[POST]),parts)
    audit121.model = audit120.model = model
    rails = audit121.rails(body,frame,folder/'rail-sections.png')
    prior = read(OLD/'plate/checks.json')['primary']
    for side, row in rails.items():
        assert row['min_section_mm2']>=prior['rails'][side]['min_section_mm2']*.98
    reach = audit121.engagement(body,frame)
    oval = audit120.oval(body,frame,folder/'oval.png')
    guide = audit120.faces(part,roles,frame,folder)
    return dict(archive=sha(path),gcode=digest,native=native,footprint=layer,contact=foot,oval=oval,tower=tower,
        guide=guide,rails=rails,reach=reach,posts=fit,machine=read(folder/'machine.json'),views={k:sha(folder/k) for k in
        ['top_1.png','plate_1.png','sections.png','oval.png','contact.png','rail-sections.png']})


if __name__ == '__main__':
    report = dict(layout=sha(LAYOUT),sources={k:sha(v) for k,v in model.CHANGES.items()},physical_fit_verified=False)
    for k in ['primary','reopened']:
        report[k] = inspect(Path(sys.argv[1])/k)
    for key in ('posts','footprint','reach'):
        assert report['primary'][key] == report['reopened'][key], key
    save(PLATE/'checks.json',report)
