"""Make a one-carrier print plate from the measured R106 layout. No device access."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET

import manifold3d as mf

from kit105 import LAYERS, H
from plate104 import carrier, pair, write_json
from review106 import OUT, PRIOR, sha

sys.path.insert(0, str(H / 'carbon-rod-holders-r52-snap-seat'))
from plate52 import tag, add_modifiers, value as setting


def prepare(review, folder):
    # This is the push-fit trial. Reuse the existing paddle, bar, posts and
    # wiring. The clip over the black socket is only a fallback if it slips.
    fit = json.loads((OUT / 'fit.json').read_text())
    frame = json.loads((review / 'layout.frame.json').read_text())
    layout = review / 'layout.3mf'
    assert sha(layout) == frame['layout_sha256']
    assert list(frame['parts']) == ['Key_Carrier']
    assert sha(OUT / 'key-carrier.stl') == fit['carrier_sha256'] == frame['parts']['Key_Carrier']['source_sha256']
    with ZipFile(layout) as z:
        items = {key: z.read(key) for key in z.namelist()}
    # R104's fixture layout still previews the previous red reel. Use the
    # exact gold PETG profile from the kit. Reject a print-setting change.
    with ZipFile(PRIOR / 'print/layout.3mf') as z:
        gold = z.read(pair.PROFILE)
    profile = json.loads(items[pair.PROFILE])
    for name in ('default_acceleration', 'travel_acceleration', 'travel_speed'):
        value = profile[name]
        if isinstance(value, list):
            profile[name], = value
    profile['filament_colour'] = ['#AF7933']
    assert profile == json.loads(gold)
    items[pair.PROFILE] = gold
    # On layer 97, lay the outer span before the narrow return.
    ranges = ET.fromstring(items[LAYERS])
    obj, = ranges.findall('object')
    assert obj.get('id') == '1' and max(float(b.get('max_z')) for b in obj) < 19.2
    band = ET.SubElement(obj, 'range', min_z='19.2', max_z='19.4')
    ET.SubElement(band, 'option', opt_key='layer_height').text = '0.2'
    ET.SubElement(band, 'option', opt_key='wall_infill_order').text = 'outer wall/inner wall/infill'
    items[LAYERS] = ET.tostring(ranges, encoding='utf-8', xml_declaration=True)

    # Only the upper-left switch roof starts with a floating perimeter.
    # Bridge it between supported edges on layer 182. Limit this Studio
    # setting to the roof. Widening it to the entire layer changed the
    # finger rest. The switch starts at 11.12 and the socket ends at 8.631.
    model = ET.fromstring(items[pair.MODEL])
    config = ET.fromstring(items[pair.OPTIONS])
    owner, = config.findall('object')
    resources = model.find(tag('resources'))
    parent = resources.find(tag('object') + "[@id='2']")
    assert owner.get('id') == '2' and resources.find(tag('object') + "[@id='1060']") is None
    region = mf.Manifold.cube((15, 2.36, .20)).translate((-28.5, 8.75, 36.2))
    add_modifiers(resources, parent, owner, {'Left switch roof bridge': region}, 1060, 'modifier_part')
    mod = owner.find("part[@id='1060']")
    for key, option in dict(bridge_angle=90, wall_loops=0, sparse_infill_density='100%',
                            sparse_infill_pattern='rectilinear', wall_infill_order='outer wall/inner wall/infill').items():
        setting(mod, key, option)
    ET.register_namespace('', model.tag[1:].split('}')[0])
    for key, document in ((pair.MODEL, model), (pair.OPTIONS, config)):
        items[key] = ET.tostring(document, encoding='utf-8', xml_declaration=True)
    folder.mkdir(parents=True, exist_ok=True)
    dest = folder / 'layout.3mf'
    with ZipFile(dest, 'w', ZIP_DEFLATED) as z, ZipFile(layout) as original:
        for key, data in items.items():
            z.writestr(original.getinfo(key), data)
    frame['review_sha256'] = frame['layout_sha256']
    frame['layout_sha256'] = sha(dest)
    write_json(folder / 'layout.frame.json', frame)
    carrier.slice_twice(folder)


if __name__ == '__main__':
    prepare(*map(Path, sys.argv[1:]))
