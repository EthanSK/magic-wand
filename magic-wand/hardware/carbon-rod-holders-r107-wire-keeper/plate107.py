"""Rebuild the single XIAO strap plate from its released predecessor."""
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile
from hashlib import sha256
import json
import sys

import numpy as np
import trimesh
import manifold3d as mf

BASE = Path(__file__).resolve().parent
OUT = BASE / 'exports'
PLATE = OUT / 'plate'
DONOR = BASE.parent / 'carbon-rod-holders-r101-flex-keeper/exports/plate/layout.3mf'
KIT = BASE.parent / 'carbon-rod-holders-r105-touch-clearance/exports/print/layout.3mf'
NAME = 'XIAO_Near_Keeper'
GCODE = 'Metadata/plate_1.gcode'
LABEL = 'R107-XIAO-Wire-Keeper-A1-mini-PETG-print-only.3mf'
sys.path.extend(str(d) for d in sorted(BASE.parent.glob('carbon-rod-holders-r*')))
from plate_preview import embed


def layout():
    PLATE.mkdir(exist_ok=True)
    with ZipFile(DONOR) as z:
        data = {k:z.read(k) for k in z.namelist()}
    model,settings,profile = '3D/3dmodel.model','Metadata/model_settings.config','Metadata/project_settings.config'
    xml,opts = ET.fromstring(data[model]),ET.fromstring(data[settings])
    part, = opts.findall('object')
    assert part.find("metadata[@key='name']").get('value') == NAME
    opts.find("plate/metadata[@key='plater_name']").set('value','R107 XIAO wire keeper')
    cfg = json.loads(data[profile])
    with ZipFile(KIT) as kit:
        gold = json.loads(kit.read(profile))
    for key in ('printer_model','nozzle_diameter','filament_type','curr_bed_type','nozzle_temperature','textured_plate_temp'):
        assert cfg[key] == gold[key], key
    # Keep the short keeper's compact tower brim and remove the obsolete red preview colour.
    cfg['filament_colour'] = gold['filament_colour']
    assert cfg['prime_tower_brim_width']=='8'
    data[profile] = json.dumps(cfg,indent=2).encode()
    manifest = read(OUT/'manifest107.json')
    pose,assembly = [OUT/manifest['files'][k] for k in ('print_pose','assembly')]
    pos = trimesh.load_mesh(pose)
    real = trimesh.load_mesh(assembly)
    matrix = np.array(manifest['frames']['print_to_assembly'])
    for part in (pos,real):
        solid=mf.Manifold(mf.Mesh(part.vertices.astype('f'),part.faces.astype('I')))
        assert solid.status()==mf.Error.NoError and solid.volume()>0
        assert len([p for p in solid.decompose() if abs(p.volume())>1e-5])==1
    assert abs(pos.bounds[0,2])<.001 and abs(pos.volume-real.volume)<.005
    assert np.allclose(pos.copy().apply_transform(matrix).bounds,real.bounds,atol=.001)
    mesh, = xml.findall('{*}resources/{*}object/{*}mesh')
    ns=xml.tag.split('}')[0]+'}'
    ET.register_namespace('',ns[1:-1])
    for el,tag,keys,values in [(mesh[0],'vertex','xyz',pos.vertices),(mesh[1],'triangle',('v1','v2','v3'),pos.faces)]:
        el.clear()
        for row in values:
            ET.SubElement(el,ns+tag,dict(zip(keys,map(str,row))))
    item, = xml.findall('{*}build/{*}item')
    move=np.eye(4)
    move[:3]=np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
    for key,tree in ((model,xml),(settings,opts)):
        data[key]=ET.tostring(tree,encoding='utf-8',xml_declaration=True)
    target=PLATE/'layout.3mf'
    with ZipFile(target,'w',ZIP_DEFLATED) as z:
        for key,value in data.items():
            z.writestr(key,value)
    frame={'source':'../'+assembly.name,'source_sha256':digest(assembly),
           'print_sha256':digest(pose),'assembly_to_machine':(move@np.linalg.inv(matrix)).tolist()}
    save(target.with_suffix('.frame.json'),{'parts':{NAME:frame},'donor_layout_sha256':digest(DONOR)})
    embed(target)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text())


def save(path,record):
    path.write_text(json.dumps(record,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    layout()
