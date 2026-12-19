"""Offline fit-test projects. Keep print-only supports out of the interactive assembly."""
import json
import os
from pathlib import Path
import subprocess
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
import trimesh

HERE=Path(__file__).resolve().parent
H=HERE.parent
OUT=HERE/'exports'
OLD=H/'carbon-rod-holders-r110-level-keys/exports/plate'
sys.path.insert(0,str(OLD.parents[1]))
from plate110 import build_plate, MODEL, OPTIONS, PROFILE, LAYERS, digest
from plate107 import read,save,embed
from plate104 import carrier, pair
from check103 import solid
from inventory100 import metaval
from native_layout53 import backed_panel

PEG_FACE_ALLOWANCE=.08  # Per leaning face, for the upright slot's 0.2 mm layer steps.
BRACE_OFFSET=1.0  # The right guard starts to flare above the straight shoulder.
LOOSE=['Touch_Paddle','DFR_Post_Bar','OP1_Rounded_End_Post','OP1_Connector_End_Post']


def unpack(path):
    with ZipFile(path) as z:
        data={n:z.read(n) for n in z.namelist()}
    return data,*[ET.fromstring(data[k]) for k in (MODEL,OPTIONS,LAYERS)]


def write(folder, data, model, opts, layers, frame):
    ET.register_namespace('',model.tag.split('}')[0][1:])
    for k,v in zip([MODEL,OPTIONS,LAYERS],[model,opts,layers]):
        data[k]=ET.tostring(v,encoding='utf-8',xml_declaration=True)
    for tag in opts.find('plate').findall('metadata'):
        if tag.get('key') in ('thumbnail_file','thumbnail_no_light_file','top_file','pick_file'):
            opts.find('plate').remove(tag)
    data[OPTIONS]=ET.tostring(opts,encoding='utf-8',xml_declaration=True)
    target=folder/'layout.3mf'
    with ZipFile(target,'w',ZIP_DEFLATED) as z:
        for k,b in data.items():
            z.writestr(k,b)
    save(target.with_suffix('.frame.json'),frame)
    return target


def save_frame(project, frame):
    frame['layout_sha256']=digest(project)
    save(project.with_suffix('.frame.json'),frame)
    embed(project)
    assert digest(project)==read(project.with_suffix('.frame.json'))['layout_sha256']


def from_solid(node, shape, ns):
    m=shape.to_mesh()
    t=trimesh.Trimesh(np.asarray(m.vert_properties)[:,:3],np.asarray(m.tri_verts),process=False)
    assert t.is_volume
    pair.replace(node.find('{*}mesh'),t,ns)


def key(folder, assembly=None):
    folder.mkdir(parents=True,exist_ok=True)
    old=read(OLD/'layout.frame.json')
    assert digest(OLD/'layout.3mf')==old['layout_sha256']
    data,m,o,r=unpack(OLD/'layout.3mf')
    ns=m.tag.split('}')[0]+'}'
    assembly=assembly or OUT/'key-carrier.stl'
    raw=trimesh.load_mesh(assembly,process=False)
    matrix=np.asarray(old['parts']['Key_Carrier']['assembly_to_machine'],dtype=float)
    delta=matrix[2,3]-raw.bounds[1,1]
    assert 0<delta<11.
    matrix[2,3]-=delta
    # Keep the hinge end on the plate. The key banks and rear landing
    # follow their actual distance from this end.
    build=m.find('{*}build')
    resources=m.find('{*}resources')
    owner=o.find("object[@id='2']")
    assert metaval(owner,'name')=='Key_Carrier'
    keep={'2'}|{i.get('id') for i in owner.findall('part')}
    for root,tag,attr in [(build,ns+'item','objectid'),(resources,ns+'object','id'),
                           (o,'object','id'),(o.find('assemble'),'assemble_item','object_id')]:
        if root is not None:
            for e in root.findall(tag):
                if e.get(attr) not in keep:root.remove(e)
    plate=o.find('plate')
    for item in plate.findall('model_instance'):
        if metaval(item,'object_id')!='2':
            plate.remove(item)
    pair.put(plate,'plater_name','R111 compact key holder')
    for order in list(r):
        if order.get('id')!='1':r.remove(order)
    tf=np.fromstring(build[0].get('transform'),sep=' ').reshape(4,3)
    assert np.allclose(tf[:3],np.eye(3))
    offset=matrix[:3,3]-tf[3]
    xyz,ids=np.unique(raw.vertices,axis=0,return_inverse=True)
    dst=trimesh.Trimesh(xyz@matrix[:3,:3].T+offset,ids.reshape(-1,3),process=False)
    assert dst.is_volume and abs(dst.volume-raw.volume)<.002 and abs(dst.bounds[0,2])<.001
    pair.replace(resources.find("{*}object[@id='1']/{*}mesh"),dst,ns)
    dz=round(delta,3)
    for item in resources:
        k=int(item.get('id'))
        if k in (1,2):continue
        for v in item.findall('{*}mesh/{*}vertices/{*}vertex'):
            z=float(v.get('z'))
            if z==0 or (k==897 and z<1):continue
            if k==897:
                # Keep the ties on the straight section ahead of the
                # shorter shoulder. Preserve the upright leg bases.
                z-=dz-BRACE_OFFSET
            else:z-=dz
            assert z>0,(k,z)
            v.set('z',format(z,'.8g'))
    for rng in r[0]:
        if float(rng.get('min_z'))<1:continue
        for k in ('min_z','max_z'):
            b=float(rng.get(k))
            rng.set(k,str(round(b-dz+(BRACE_OFFSET if b<21 else 0),3)))
    frame=dict(names=['Key_Carrier'],source_plate=old['layout_sha256'],
               parts={'Key_Carrier':dict(source=os.path.relpath(assembly,folder),
                source_sha256=digest(assembly),assembly_to_machine=matrix.tolist())})
    path=write(folder,data,m,o,r,frame)
    rawpath=Path(os.environ['AGENT_SCRATCH_DIR'])/'raw.3mf'
    path.replace(rawpath)
    subprocess.run([sys.executable,pair.BASE/'print-prep/paint_guard.py',rawpath,path.with_suffix('.frame.json'),path],check=True)
    save_frame(path,frame)


def loose(folder, paddle=None):
    paths={name:OUT/'models'/(name+('-assembly' if name in LOOSE[:2] else '')+'.stl') for name in LOOSE}
    if paddle is not None:
        paths['Touch_Paddle']=paddle
    build_plate(folder,LOOSE,'R111 touchpad and board posts',paths,'DFR_Post_Bar',[])
    path=folder/'layout.3mf'
    data,m,o,r=unpack(path)
    frame=read(path.with_suffix('.frame.json'))
    ns=m.tag.split('}')[0]+'}'
    cfg=json.loads(data[PROFILE])
    cfg['wall_generator']='arachne'
    data[PROFILE]=json.dumps(cfg,indent=2).encode()
    for obj in o.findall('object'):
        name=metaval(obj,'name')
        if name=='Touch_Paddle':continue
        row=frame['parts'][name]
        shape=solid(paths[name])
        owner=obj.get('id')
        key=obj.find("part[@subtype='normal_part']").get('id')
        build=m.find("{*}build/{*}item[@objectid='%s']"%owner)
        local=np.eye(4)
        local[:3]=np.fromstring(build.get('transform'),sep=' ').reshape(4,3).T
        orient=np.eye(4)
        if name.startswith('OP1'):
            # The broad face carries the insertion load and makes a stable foot.
            orient[0,0]=orient[2,2]=-1
            pair.put(obj,'brim_type','outer_only')
            pair.put(obj,'brim_width','5.5')
        elif name=='DFR_Post_Bar':
            # Run the roads along both posts. A rear-face first layer also
            # matches the CAD allowance on the two outer bed edges.
            orient[:3,:3]=[[1,0,0],[0,0,1],[0,-1,0]]
            pair.put(obj,'brim_type','no_brim')
        orient[2,3]=-shape.transform(orient[:3]).bounding_box()[2]
        body=shape.transform(orient[:3])
        if name=='DFR_Post_Bar':
            ref=H/'carbon-rod-holders-r80-board-posts/exports/print-mechanisms/layout.frame.json'
            row['adhesion_panel']=read(ref)['parts'][name]['adhesion_panel']
            # Connect only at the base of the U, away from the post sides.
            row['adhesion_panel'].update(ties=[[0,-1]],tie_width=2.0)
            body=backed_panel(body,row['adhesion_panel'])
        n=m.find("{*}resources/{*}object[@id='%s']"%key)
        from_solid(n,body,ns)
        row['assembly_to_machine']=(local@orient).tolist()
    write(folder,data,m,o,r,frame)
    save_frame(path,frame)


def rod_paths(part,roles,matrix,cfg):
    # The detachable foot can cross the projected rod axis on layer one.
    # Check all permanent plastic and report anything to clear after printing.
    matrix=np.array(matrix)
    assert np.allclose(matrix[:3,:3],[[1,0,0],[0,0,1],[0,-1,0]])
    xy=part[:,:2]+np.fromstring(cfg['extruder_offset'][0],sep='x')-matrix[:2,3]
    dist=np.linalg.norm(xy,axis=1)-part[:,3]/2
    brim=np.isin(part[:,5],[i for i,t in enumerate(roles) if t.startswith(('Brim','Skirt'))])
    depths=np.unique(np.rint(part[brim&(dist<4.),7]*5).astype(int)).tolist()
    low=float(dist[~brim].min())
    assert 3.8<low<4.04 and set(depths)<={1}, (low,depths)
    return dict(minimum_radius_mm=round(low,4),brim_across_rod_layers=depths)


def xiao_part(folder, name, mesh_path, rotation=None):
    # Use the previous single-part plates. Keep the holder's four breakaway
    # feet fixed to their proven local reference, independent of mesh order.
    folder.mkdir(parents=True,exist_ok=True)
    holder=name=='XIAO_Rod_Holder'
    base=H/('carbon-rod-holders-r102-rod-grip/exports/print-xiao' if holder
            else 'carbon-rod-holders-r107-wire-keeper/exports/plate')
    template=base/'layout.3mf'
    data,m,o,r=unpack(template)
    ns=m.tag.split('}')[0]+'}'
    obj,=o.findall('object')
    old=metaval(obj,'name')
    node=m.find("{*}resources/{*}object[@id='%s']"%obj.find('part').get('id'))
    build,=m.find('{*}build')
    assert old==node.get('name') and build.get('objectid')==obj.get('id')
    with ZipFile(OLD/'layout.3mf') as src:
        cfg=json.loads(data[PROFILE])
        gold=json.loads(src.read(PROFILE))
        for k in ('printer_model','nozzle_diameter','filament_type','curr_bed_type','nozzle_temperature','textured_plate_temp'):
            assert cfg[k]==gold[k],k
        cfg['filament_colour']=gold['filament_colour']
        data[PROFILE]=json.dumps(cfg,indent=2).encode()
    local=np.eye(4)
    local[:3]=np.fromstring(build.get('transform'),sep=' ').reshape(4,3).T
    shape=solid(mesh_path)
    assert len(shape.decompose())==1
    if holder:
        row=read(base/'qualification.json')['part']
        assert row['source_sha256']==digest(base.parent/row['source'])
        matrix=np.array(row['assembly_to_machine'])
    else:
        matrix=np.eye(4)
        matrix[:3,:3]=rotation
        assert abs(np.linalg.det(matrix)-1.)<.0001
        bounds=np.asarray(shape.transform(matrix[:3]).bounding_box()).reshape(2,3)
        matrix[:2,3]=local[:2,3]-bounds[:,:2].mean(0)
        matrix[2,3]=-bounds[0,2]
    if not holder:
        # The installed model owns the intended wedge contact. At this print
        # orientation each slot layer ends square, which closes the slot at
        # two different heights. Allow for that on the mating stem only.
        # Keep the head, installed frame, blade width and insertion axis.
        from sense111 import peg
        shape=peg(face_allowance=PEG_FACE_ALLOWANCE)
        assert (shape-solid(mesh_path)).volume()<.00001
    placed=shape.transform((np.linalg.inv(local)@matrix)[:3])
    assert abs(placed.bounding_box()[2])<.001,placed.bounding_box()
    from_solid(node,placed,ns)
    for item in m.findall('{*}resources/{*}object'):
        if item.get('name')==old:item.set('name',name)
    for item in o.iter('metadata'):
        if item.get('value')==old:item.set('value',name)
    pair.put(o.find('plate'),'plater_name','R111 '+name.replace('_',' '))
    frame=dict(names=[name],source_plate=digest(template),parts={name:dict(source=os.path.relpath(mesh_path,folder),
               source_sha256=digest(mesh_path),assembly_to_machine=matrix.tolist())})
    if not holder:
        frame['parts'][name]['print_allowance_per_face_mm']=PEG_FACE_ALLOWANCE
    path=write(folder,data,m,o,r,frame)
    save_frame(path,frame)


def xiao(folder):
    src=read(OUT/'sense111.json')['parts']
    if folder.name=='holder':
        xiao_part(folder,'XIAO_Rod_Holder',HERE/src['holder']['file'])
    else:
        peg=src['peg']
        rotation=np.asarray(peg['print_to_assembly_is_the_inverse_of'])[:,:3]
        xiao_part(folder,'XIAO_Keeper_Lock_Peg',HERE/peg['file'],rotation)


def audit(folder):
    """Inspect the native paths in disposable scratch. Never produce a sendable job."""
    from audit108 import checks
    import paths106
    src=folder/'layout.3mf'
    frame=read(src.with_suffix('.frame.json'))
    assert digest(src)==frame['layout_sha256']
    with ZipFile(src) as z:
        cfg=json.loads(z.read(PROFILE))
        opts=ET.fromstring(z.read(OPTIONS))
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['filament_colour']==['#AF7933']
    assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
    assert cfg['enable_prime_tower']=='1' and cfg['timelapse_type']=='1'
    names={metaval(obj,'name'):obj.get('id') for obj in opts.findall('object')}
    ids={metaval(n,'object_id'):int(metaval(n,'identify_id')) for n in opts.findall('plate/model_instance')}
    assert list(names)==frame['names']
    code=folder/'review.gcode'
    subprocess.run([sys.executable,next(H.glob('*-r45-*/slice45.py')),src,code],check=True)
    report=dict(native=read(code.with_suffix('.native.json')),parts={},physical_fit_verified=False)
    assert report['native']['gcode_sha256']==digest(code)
    raw=code.read_text()
    if 'Key_Carrier' in names:
        tf=np.asarray(frame['parts']['Key_Carrier']['assembly_to_machine'],float)
        from plate110 import changes
        tf[1,3]+=changes()[0]
        rows,roles,v=paths106.read(raw,tf)
        report['socket_collars']=paths106.analyse(rows,roles)
        for label,item in report['socket_collars'].items():
            assert -.12<item['minimum_radial_gap_mm']<0 and item['layers_close_to_collar']>=2,(label,item)
            assert all(-.12<g<0 for g in item['gap_per_rib_mm'].values()),(label,item)
    else:
        v,roles,_=checks.q.extrusion_points(raw,.045)
    assert (v[:,:2]-v[:,3:4]*.5).min()>0 and (v[:,:2]+v[:,3:4]*.5).max()<180
    prime=v[:,5]==roles.index('Prime tower')
    layer=np.rint(v[:,7]*5).astype(int)
    assert np.max(abs(layer*.2-v[:,7]))<.001
    assert len(np.unique(layer[prime]))==layer.max()
    p=v[prime&(layer<=2)]
    u=v[~prime&(layer<=2)]
    low=(p[:,:2]-p[:,3:4]/2).min(0)
    high=(p[:,:2]+p[:,3:4]/2).max(0)
    distances=np.linalg.norm(np.maximum(0,np.maximum(low-u[:,:2],u[:,:2]-high)),axis=1)
    report['tower_clearance_mm']=round(float((distances-u[:,3]/2).min()),3)
    assert report['tower_clearance_mm']>2.
    print('Part IDs',names,ids,np.unique(v[:,6]),roles,flush=True)
    # A single-object Studio path export omits the object-change tags.
    if len(names)==1 and np.all(v[:,6]==-1):
        ids[next(iter(ids))]=-1
    for name,label in names.items():
        source=frame['parts'][name]
        assert digest(folder/source['source'])==source['source_sha256']
        part=v[~prime&(v[:,6]==ids[label])]
        assert len(part)>0,name
        if name in ('Key_Carrier','XIAO_Rod_Holder'):
            report['rod']=rod_paths(part,roles,source['assembly_to_machine'],cfg)
        if name.startswith('XIAO_'):
            from sections111 import peg_passage
            report['lock_sections']=peg_passage(name,part,roles,source)
        info=checks.footprint_stats(part,roles)
        print(name,str(info)[:420],flush=True)
        info.update(source_sha256=source['source_sha256'])
        assert not info['floating'] and info['second_layer_join_mm2']>3,(name,info)
        report['parts'][name]=info
    if 'Touch_Paddle' in names:
        from sections111 import check
        report['features']=check(v,roles,frame,names,ids)
    return report


if __name__=='__main__':
    action=sys.argv[1]
    folder=Path(os.environ['AGENT_SCRATCH_DIR'])/action
    {'carrier':key,'moving':loose,'holder':xiao,'peg':xiao}[action](folder)
    save(OUT/(action+'-slice.json'), audit(folder))
