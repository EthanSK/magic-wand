"""One gold PETG keeper in the original inverted R107 print pose."""
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED
import numpy as np
import trimesh

from design122 import OUT, BEFORE, MESH, LABEL, KEEPER, digest, save
from plate107 import read, embed
from kit111 import reslice

PLATE = OUT / 'plate'
DONOR = BEFORE / 'plate/layout.3mf'
LAYOUT = PLATE / 'layout.3mf'
FILE = PLATE / 'R122-XIAO-Edge-Stop-A1-mini-PETG-print-only.3mf'


def compose():
    PLATE.mkdir(exist_ok=True)
    pose = OUT / (KEEPER + '-SOURCE-REQUIRES-PREPARATION.stl')
    item = trimesh.load_mesh(pose)
    alignment = np.asarray(read(OUT/'design122.json')['print_to_assembly'])
    assert item.is_volume and abs(item.bounds[0,2])<.001
    assert np.allclose(item.copy().apply_transform(alignment).bounds,
                       trimesh.load_mesh(MESH).bounds,atol=.001)
    with ZipFile(DONOR) as donor:
        data = {k:donor.read(k) for k in donor.namelist()}
    model, settings = '3D/3dmodel.model', 'Metadata/model_settings.config'
    root, config = (ET.fromstring(data[n]) for n in (model, settings))
    obj, = config.findall('object')
    assert obj.find("metadata[@key='name']").get('value') == KEEPER
    config.find("plate/metadata[@key='plater_name']").set('value',LABEL)
    mesh, = root.findall('{*}resources/{*}object/{*}mesh')
    ns = root.tag.split('}')[0]+'}'
    ET.register_namespace('',ns[1:-1])
    for el,tag,axes,rows in [(mesh[0],'vertex','xyz',item.vertices),
                            (mesh[1],'triangle',('v1','v2','v3'),item.faces)]:
        el.clear()
        for row in rows:
            ET.SubElement(el,ns+tag,dict(zip(axes,map(str,row))))
    placed, = root.findall('{*}build/{*}item')
    transform = np.eye(4)
    transform[:3] = np.fromstring(placed.get('transform'),sep=' ').reshape(4,3).T
    for key,tree in ((model,root),(settings,config)):
        data[key]=ET.tostring(tree,encoding='utf-8',xml_declaration=True)
    with ZipFile(LAYOUT,'w',ZIP_DEFLATED) as out:
        for key,value in data.items():
            out.writestr(key,value)
    frame = dict(source='../'+MESH.name, source_sha256=digest(MESH),
                 print_sha256=digest(pose), assembly_to_machine=(transform@np.linalg.inv(alignment)).tolist())
    save(LAYOUT.with_suffix('.frame.json'),dict(parts={KEEPER:frame},donor_layout_sha256=digest(DONOR)))
    embed(LAYOUT)


if __name__ == '__main__':
    from design122 import build
    build()
    compose()
    job = Path(sys.argv[1])
    primary = reslice(LAYOUT, job/'primary')
    reslice(primary, job/'reopened')
