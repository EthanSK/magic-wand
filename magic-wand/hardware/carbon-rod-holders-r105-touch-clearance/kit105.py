"""Build the complete R105 Magic Wand in a single editable Studio project. Offline only."""
from pathlib import Path
import argparse
import json
import os
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
H = HERE.parent
OUT = HERE / 'exports'
sys.path.insert(0, str(next(H.glob('carbon-rod-holders-r104-*'))))
import plate104 as prev

MODEL, OPTIONS, PROFILE = prev.pair.MODEL, prev.pair.OPTIONS, prev.pair.PROFILE
LAYERS = 'Metadata/layer_config_ranges.xml'
# Studio translations relative to each qualified plate. Don't recenter parts:
# some origins are the hinge axis or the rod rather than the printed footprint.
SHIFTS = {
    'Key_Carrier': (0, 0),
    'Touch_Paddle': (0, -32.35),
    'Lift_Stop_Bar': (-5, -41.3),
    'Hinge_Pin': (-42.5, -10),
    'Pin_Clip': (-72.5, -86.5),
    'Pin_Clip_Spare': (-72.5, -86.5),
    'DFR_Post_Bar': (-33.5, 38),
    'DFR_Clip_Left': (-11, 3),
    'DFR_Clip_Right': (-11, 3),
    'XIAO_Rod_Holder': (249, -79.76),  # +90 about bed origin, then translate
    'XIAO_Near_Keeper': (-13, 6),
    'OP1_Rounded_End_Post': (-96, 49),
    'OP1_Connector_End_Post': (-70, 49),
}
NAMES = list(SHIFTS)


def previous(rev, filename):
    (source,) = H.glob(f'carbon-rod-holders-r{rev}-*/exports/{filename}')
    return source


def generate(folder):
    # Only the new bodies use fresh geometry. Keep the old fixtures and all
    # small parts on their original printed faces with their own settings.
    prev.OUT = OUT
    keys, pair = folder / 'keys', folder / 'pair'
    for p in (keys, pair):
        p.mkdir(parents=True, exist_ok=True)
    prev.key_layout(keys)
    prev.pair_layout(pair)
    return keys/'layout.3mf', pair/'layout.3mf'


def assemble(folder, key, pair):
    projects = [
        (pair, NAMES[1:3]), (previous(100, 'print-accessories/*editable.3mf'), NAMES[3:9]),
        (previous(102, 'print-xiao/layout.3mf'), NAMES[9:10]),
        (previous(101, 'plate/layout.3mf'), NAMES[10:11]),
        # One long post at the rounded end. The R93 second long post fouled
        # the click, so take the shorter R96 part ONLY at the connector end.
        (previous(93, 'layout.3mf'), NAMES[11:12]),
        (previous(96, 'top-post-plate/*layout.3mf'), NAMES[12:]),
    ]
    with ZipFile(key) as src:
        items = {n: src.read(n) for n in src.namelist()}
    model, settings, ranges = [ET.fromstring(items[n]) for n in (MODEL, OPTIONS, LAYERS)]
    ET.register_namespace('', model.tag.split('}')[0][1:])
    plate = settings.find('plate')
    prev.pair.put(plate, 'plater_name', 'R105 Complete Magic Wand')
    resources, build = model.find('{*}resources'), model.find('{*}build')
    ids = {obj.get('id') for obj in resources}
    log = {NAMES[0]: dict(id='2', source=prev.carrier.digest(key))}
    new_ids = iter(range(901, 980))
    for path, names in projects:
        with ZipFile(path) as src:
            geom, opts = [ET.fromstring(src.read(n)) for n in (MODEL, OPTIONS)]
            layers = ET.fromstring(src.read(LAYERS)) if LAYERS in src.namelist() else ET.Element('objects')
        layer_map = {o.get("id"): o for o in layers}
        for index, obj in enumerate(opts.findall('object'), 1):
            name = obj.find("metadata[@key='name']").get('value')
            if name not in names:
                continue
            old = obj.get('id')
            item = geom.find(f"{{*}}build/{{*}}item[@objectid='{old}']")
            node = geom.find(f"{{*}}resources/{{*}}object[@id='{old}']")
            components = list(node.find('{*}components'))
            children = [v.get('objectid') for v in components]
            assert set(children) == {p.get('id') for p in obj.findall('part')}
            mapping = {v: (str(next(new_ids)) if v in ids else v) for v in [*children, old]}
            assert not set(mapping.values()) & ids
            ids.update(mapping.values())
            for child in children:
                mesh = geom.find(f"{{*}}resources/{{*}}object[@id='{child}']")
                mesh.set('id', mapping[child])
                resources.append(mesh)
            for comp in components:
                comp.set('objectid', mapping[comp.get('objectid')])
            for part in obj.findall('part'):
                part.set('id', mapping[part.get('id')])
            if name == 'OP1_Rounded_End_Post':
                # This taller post tipped at the end of a past run. Give it
                # the same removable brim as the short post. No change to fit.
                prev.pair.put(obj, 'brim_width', '5.5')
            new = mapping[old]
            node.set('id', new)
            resources.append(node)
            obj.set('id', new)
            settings.insert(len(build), obj)
            item.set('objectid', new)
            matrix = list(map(float, item.get('transform').split()))
            dx, dy = SHIFTS[name]
            if name == 'XIAO_Rod_Holder':
                for k in range(0, 12, 3):
                    matrix[k], matrix[k+1] = -matrix[k+1], matrix[k]
            matrix[9] += dx
            matrix[10] += dy
            item.set('transform', ' '.join(map(str, matrix)))
            build.append(item)
            instance = ET.SubElement(plate, 'model_instance')
            for k, v in [('object_id',new), ('instance_id','0'), ('identify_id',new)]:
                ET.SubElement(instance,'metadata',key=k,value=v)
            # The layer range id is the one-based object ordinal, NOT its mesh id.
            layer = layer_map.get(str(index))
            if layer is not None:
                layer.set('id', str(len(build)))
                ranges.append(layer)
            log[name] = dict(id=new, source=prev.carrier.digest(path), transform=matrix)
    assert list(log) == NAMES and len(build) == len(NAMES)
    assert [o.get('id') for o in ranges] == ['1','5','6','10','11']
    for filename, root in [(MODEL,model),(OPTIONS,settings),(LAYERS,ranges)]:
        items[filename] = ET.tostring(root, encoding='utf-8', xml_declaration=True)
    profile = json.loads(items[PROFILE])
    profile.update(filament_colour=['#AF7933'], travel_acceleration='1500', default_acceleration='1500',
                   travel_speed='220', prime_tower_brim_width='12.0')
    items[PROFILE] = json.dumps(profile, indent=2).encode()
    dest = folder/'layout.3mf'
    with ZipFile(dest, 'w', ZIP_DEFLATED) as out:
        for name, data in items.items():
            out.writestr(name, data)
    prev.write_json(folder/'manifest.json', {'layout':prev.carrier.digest(dest), 'parts':log})


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('folder', type=Path)
    cli.add_argument('--slice', action='store_true')
    args = cli.parse_args()
    args.folder.mkdir(exist_ok=True, parents=True)
    assemble(args.folder, *generate(args.folder))
    if args.slice:
        prev.carrier.slice_twice(args.folder)
