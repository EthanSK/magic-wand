"""R142 print preparation only. Keep the installed XIAO parts unchanged. Offline only."""
from copy import deepcopy
from pathlib import Path
import os
import sys
from xml.etree import ElementTree as ET

import numpy as np

import plate141 as base
from design142 import NEW, read, sha
from kit111 import pair, metaval, save_frame, unpack, write, reslice
from plate111 import from_solid
from plate136 import move, pose, add_item, rounded, box
from plate139 import checks, key_kit

HERE = Path(__file__).resolve().parent
EXPORTS = HERE / 'exports'
SOURCE = base.LAYOUT
GUIDE = read(NEW)
SPARES = key_kit.xiao_spares(GUIDE['print_components'], GUIDE['modules']['xiao']['actors'])
PLUGS = (*SPARES.values(), *SPARES)
TABS = {name: ['REMOVE AFTER PRINT - peel from head of '+name] for name in PLUGS}
FIXTURES = {**base.FIXTURES, **TABS}


def tab():
    """A separate two-layer handle with one thin tie to the *end* of the pull head."""
    pad = rounded(-3.55, 4.6, 3.55, 12.6, 1.1).extrude(.4)
    neck = box((-.60, 2.80, 0.), (.60, 5.05, .2))
    solid = pad + neck
    assert len(solid.decompose()) == 1
    return solid


def peel(resources, root, obj, ident):
    # Leave all original triangles and the per-face fit allowance untouched.
    # The user found the surrounding brim hard to strip off the tiny plugs.
    label, = TABS[metaval(obj,'name')]
    key = str(ident)
    pair.put(obj, 'brim_type', 'no_brim')
    pair.put(obj, 'brim_width', '0')
    pair.put(obj, 'enable_support', '0')
    part = ET.SubElement(obj,'part', id=key, subtype='normal_part')
    pair.put(part,'name',label)
    node = deepcopy(resources.find("{*}object[@id='%s']" % obj.find('part').get('id')))
    node.set('id',key)
    node.set('name',label)
    from_solid(node, tab(), node.tag.split('}')[0]+'}')
    resources.insert(list(resources).index(root),node)
    group = root.find('{*}components')
    ET.SubElement(group,group[0].tag,objectid=key)


def build(dest, scope):
    """Derive only the requested kit, using its own installed parts for the two spares."""
    assert scope in ('xiao','wand')
    requested = key_kit.plan(NEW, scope=scope)
    prior = read(SOURCE.with_suffix('.frame.json'))
    assert sha(SOURCE)==prior['layout_sha256'] and prior['guide']==GUIDE['sources']['parent_guide_sha256']
    def resolved(guide, group):
        module = read(guide)['modules'][group]
        for actor in module['actors'].values():
            if actor.get('file'):
                actor['file'] = (guide.parent/actor['file']).resolve(strict=True)
        return module
    for group in ('xiao','press','cable'):
        assert resolved(base.NEW,group) == resolved(NEW,group)
    data, mesh, cfg, bands = unpack(SOURCE)
    resources, items = mesh.find('{*}resources'), mesh.find('{*}build')
    plate = cfg.find('plate')
    name = 'R142 '+('XIAO holder and spare plugs' if scope=='xiao' else 'Wand with spare XIAO plugs')
    pair.put(plate,'plater_name',name)
    source = {metaval(o,'name'):(o,it,b) for o,it,b in zip(cfg.findall('object'),items,bands,strict=True)}
    nodes = {n.get('id'):n for n in resources}
    assert list(source)==prior['names']
    resources[:],items[:],bands[:] = [],[],[]
    for obj in cfg.findall('object'):
        cfg.remove(obj)
    for inst in plate.findall('model_instance'):
        plate.remove(inst)
    dest.mkdir(parents=True,exist_ok=True)
    frame = dict(guide=sha(NEW),parent_layout_sha256=sha(SOURCE),names=requested,parts={})
    if scope=='wand':
        frame['development'] = prior['development']
    for i,name in enumerate(requested,1):
        original = SPARES.get(name,name)
        obj, item, band = deepcopy(source[original])
        root = deepcopy(nodes[obj.get('id')])
        assert item.get('objectid')==root.get('id')
        components = root.find('{*}components')
        parts = [deepcopy(nodes[part.get('id')]) for part in obj.findall('part')]
        entry = deepcopy(prior['parts'][original])
        model = (SOURCE.parent/entry['source']).resolve(strict=True)
        assert sha(model)==entry['source_sha256']
        entry['source'] = os.path.relpath(model,dest)
        if name in PLUGS:
            assert len(parts)==len(components)==1
            assert components[0].get('objectid')==parts[0].get('id')
            assert entry['print_allowance_per_face_mm']==.08
            for key in ('lock_left','lock_right'):
                assert model==(NEW.parent/GUIDE['modules']['xiao']['actors'][key]['file']).resolve(strict=True)
            index = PLUGS.index(name)
            if name in SPARES:
                # Independent objects survive Studio's per-object deposition and skip checks.
                pid,oid = str(8600+index*2), str(8601+index*2)
                parts[0].set('id',pid)
                parts[0].set('name',name)
                components[0].set('objectid',pid)
                obj.find('part').set('id',pid)
                pair.put(obj.find('part'),'name',name)
                for n in (root,obj):
                    n.set('id',oid)
                root.set('name',name)
                pair.put(obj,'name',name)
                item.set('objectid',oid)
                entry['spare_of']=original
            local = np.linalg.inv(pose(item)) @ entry['assembly_to_machine']
            entry['assembly_to_machine'] = (move(item,143.+9*index,43.) @ local).tolist()
        resources.extend([*parts,root])
        if name in PLUGS:
            peel(resources,root,obj,8700+index)
        add_item(cfg,items,item,obj)
        band.set('id',str(i))
        bands.append(band)
        frame['parts'][name] = entry
    assert len({n.get('id') for n in resources})==len(resources)
    layout = write(dest,data,mesh,cfg,bands,frame)
    save_frame(layout,frame)
    checks.NAMES=requested
    checks.check_layout(layout,FIXTURES)
    return layout


if __name__=='__main__':
    root, group = sys.argv[1:]
    work=Path(root)/group
    project=build(EXPORTS/group,group)
    reslice(reslice(project,work/'primary'),work/'reopened')
