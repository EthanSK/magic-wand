"""Prepare the R101 keeper-only plate or package the previously checked native result.

The R97 owner supplies the keeper settings and the plate transform. The R101
manifest supplies the sole mesh. Run layout before using slice45.py. Package
accepts only the exact G-code checked by native-slice101.json.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
EXPORTS = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r97-xiao-wire-relief'))
import plate97

KEEPER = plate97.KEEPER
TARGET = 'R101-XIAO-Spring-Keeper-A1-mini-PETG-print-only.3mf'
PREVIEW_KEYS = {'thumbnail_file', 'thumbnail_no_light_file', 'top_file', 'pick_file'}
GCODE = 'Metadata/plate_1.gcode'


def read(path):
    return json.loads(path.read_text())


def layout(destination):
    k = plate97.kit
    with ZipFile(plate97.PUBLIC / 'layout.3mf') as source:
        files = {name:source.read(name) for name in source.namelist()}
    model, options, ranges = (ET.fromstring(files[key]) for key in (k.MODEL, k.OPTIONS, k.RANGES))
    plate = options.find('plate')
    owner = next(o for o in options.findall('object') if k.owner_name(o) == KEEPER)
    owner_id = owner.get('id')
    resources, build = model.find('{*}resources'), model.find('{*}build')
    keep = [owner_id] + [c.get('objectid') for c in
                        resources.find(f"{{*}}object[@id='{owner_id}']/{{*}}components")]
    for parent, attr, retained in [(resources,'id',keep), (build,'objectid',[owner_id])]:
        for obj in list(parent):
            if obj.get(attr) not in retained:
                parent.remove(obj)
    for obj in options.findall('object'):
        if obj is not owner:
            options.remove(obj)
    for inst in plate.findall('model_instance'):
        if inst.find("metadata[@key='object_id']").get('value') != owner_id:
            plate.remove(inst)
    for entry in plate.findall('metadata'):
        if entry.get('key') in PREVIEW_KEYS:
            plate.remove(entry)
    k.value(plate,'plater_name','R101 XIAO keeper fit audit')

    # R97 gives the keeper the second native layer-range record. On a one-part
    # plate its logical index is one even though its source model ID is five.
    assert len(ranges.findall("*[@id='2']")) == 1
    for entry in list(ranges):
        if entry.get('id') != '2':
            ranges.remove(entry)
    ranges[0].set('id','1')
    manifest = read(EXPORTS / 'manifest101.json')
    source = EXPORTS / manifest['files']['print_pose']
    expected = read(EXPORTS / 'native-slice101.json')['mesh_sha256'][source.name]
    assert plate97.digest(source) == expected
    stl = np.dtype([('normal','<f4',3),('verts','<f4',(3,3)),('attr','<u2')])
    triangle_points = np.fromfile(source, dtype=stl, offset=84)['verts']
    vertices, indices = np.unique(triangle_points.reshape(-1,3), axis=0, return_inverse=True)
    mesh = resources.find('{*}object/{*}mesh')
    vs, ts = list(mesh)
    vs.clear()
    ts.clear()
    namespace = model.tag.split('}')[0]+'}'
    for vertex in vertices:
        ET.SubElement(vs,namespace+'vertex', **dict(zip('xyz', (format(c,'.9g') for c in vertex))))
    for triangle in indices.reshape(-1,3):
        ET.SubElement(ts,namespace+'triangle', **dict(zip(('v1','v2','v3'),map(str,triangle))))
    config = json.loads(files['Metadata/project_settings.config'])
    config['prime_tower_brim_width'] = '8'
    files['Metadata/project_settings.config'] = json.dumps(config,indent=2).encode()
    ET.register_namespace('',namespace[1:-1])
    for key,tree in zip((k.MODEL,k.OPTIONS,k.RANGES),(model,options,ranges)):
        files[key] = ET.tostring(tree,encoding='utf-8',xml_declaration=True)
    destination.mkdir(parents=True,exist_ok=True)
    path = destination/'layout.3mf'
    with ZipFile(path,'w',ZIP_DEFLATED) as out:
        for name,data in files.items():
            out.writestr(name,data)
    transform = np.eye(4)
    transform[:3] = np.fromstring(build.find('{*}item').get('transform'), sep=' ').reshape(4,3).T
    assembly_to_machine = transform @ np.linalg.inv(manifest['frames']['print_to_assembly'])
    assembly_name = manifest['files']['assembly']
    frame = {'parts': {KEEPER: {
        'source': '../' + assembly_name,
        'source_sha256': plate97.digest(EXPORTS / assembly_name),
        'assembly_to_machine': assembly_to_machine.tolist(),
    }}, 'donor_layout_sha256': plate97.digest(plate97.PUBLIC / 'layout.3mf')}
    path.with_suffix('.frame.json').write_text(json.dumps(frame,indent=2)+'\n')
    plate97.embed(path)
    return path


def package(archive,destination):
    audit = EXPORTS/'native-slice101.json'
    expected = read(audit)['native_job']['native_gcode_sha256']
    with ZipFile(archive) as source:
        assert hashlib.sha256(source.read(GCODE)).hexdigest() == expected
        plate = ET.fromstring(source.read('Metadata/slice_info.config')).find('plate')
        assert [o.get('name') for o in plate.findall('object')] == [KEEPER]
    destination.mkdir(parents=True,exist_ok=True)
    return plate97.check84kit.release61.package(archive,destination/TARGET,{KEEPER},[audit])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='action',required=True)
    for action in ('layout','package'):
        command = sub.add_parser(action)
        if action == 'package':
            command.add_argument('native',type=Path)
        command.add_argument('destination',type=Path)
    args = parser.parse_args()
    if args.action == 'layout':
        layout(args.destination)
    else:
        package(args.native,args.destination)
