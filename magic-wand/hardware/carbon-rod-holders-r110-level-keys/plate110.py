"""One compatible set, including the lower hinge clips and freer slide bar."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from xml.etree import ElementTree as ET
import json
import os
import sys

BASE=Path(__file__).resolve().parent
H=BASE.parent
OUT=BASE/'exports'
PLATE=OUT/'plate'
R109=H/'carbon-rod-holders-r109-paddle-lift'
R106=H/'carbon-rod-holders-r106-socket-fit'
DONOR=R109/'exports/assembly-guide.json'
sys.path.insert(0,str(R109))
from plate109 import CLIPS,REPLACEMENTS,build_plate
from plate108 import MODEL, OPTIONS, PROFILE, LAYERS, KIT
from guide108 import digest

LABEL='R110-Touch-Paddle-Key-Holder-and-Hinge-Kit-A1-mini-PETG-print-only.3mf'
TITLE='R110 touch paddle, key holder and hinge kit'
NAMES=['Key_Carrier','Touch_Paddle','Lift_Stop_Bar','Hinge_Pin',*CLIPS[:2],
       'DFR_Post_Bar','DFR_Clip_Left','DFR_Clip_Right',CLIPS[2]]


def carrier_project(scratch, rise):
    """Repaint the new face. Preserve R106's foot, speeds and local bridge."""
    import plate104
    from plate107 import read
    plate104.OUT=OUT
    scratch.mkdir(exist_ok=True,parents=True)
    plate104.key_layout(scratch)
    path=scratch/'layout.3mf'
    manifest=read(path.with_suffix('.frame.json'))
    source=R106/'exports/print/layout.3mf'
    row=manifest['parts']['Key_Carrier']
    assert digest(path)==manifest['layout_sha256'] and row['source_sha256']==digest(OUT/'key-carrier.stl')
    assert digest(source)==read(source.with_name('qualification.json'))['layout_sha256']
    with ZipFile(source) as old, ZipFile(path) as new:
        files={k:old.read(k) for k in old.namelist()}
        model=ET.fromstring(files[MODEL])
        ns=model.tag.split('}')[0]+'}'
        latest=ET.fromstring(new.read(MODEL))
        assert [i.attrib for i in latest.find(ns+'build')]==[i.attrib for i in model.find(ns+'build')]
        body=lambda m:m.find("{*}resources/{*}object[@id='1']")
        assert body(model).get('name')==body(latest).get('name')=='Key_Carrier'
        part=body(model)
        part.remove(part.find(ns+'mesh'))
        part.append(body(latest).find(ns+'mesh'))
        # Carrier y is the print height. Raising the keys changes the
        # *second* in-bed axis of the small bridge over the switch.
        for v in model.findall("{*}resources/{*}object[@id='1060']/{*}mesh/{*}vertices/{*}vertex"):
            v.set('y',str(float(v.get('y'))+rise))
        ET.register_namespace('',ns[1:-1])
        files[MODEL]=ET.tostring(model,encoding='utf-8',xml_declaration=True)
    result=scratch/'carrier.3mf'
    with ZipFile(result,'w',ZIP_DEFLATED) as z:
        for name,v in files.items():
            z.writestr(name,v)
    return result,row,manifest


def support_carrier(m,o):
    # Layer 136 starts a new corner above the upper key cutout. On
    # 169/171 the inner return is too narrow for separate wall loops.
    # Give the corner support and fill only the tiny return with lines.
    from plate106 import tag, add_modifiers, setting, mf
    group=m.find(tag('resources'))
    parent=group.find(tag("object")+"[@id='2']")
    owner=o.find("object[@id='2']")
    shapes = {
        'Support under raised key corner':mf.Manifold.cube((2.2,2.6,.50)).translate((12.6,10.32,26.92)),
    }
    add_modifiers(group,parent,owner,shapes,1100,'support_enforcer')
    inside=mf.Manifold.cube((3.3,2.4,2.4)).translate((11.45,6.35,32.6))
    add_modifiers(group,parent,owner,{'Inner key bank return':inside},1101,'modifier_part')
    mod=owner.find("part[@id='1101']")
    setting(mod,'wall_generator','classic')
    setting(mod,'wall_loops',0)
    setting(mod,'sparse_infill_density','100%')
    setting(mod,'sparse_infill_pattern','rectilinear')
    setting(mod,'bridge_angle',90)


def combine(target,key,row,paddle):
    """R105 placement, R106 slow tall carrier profile, R108 clip pads."""
    from plate107 import embed,read,save
    from inventory100 import metaval
    from native_layout53 import value
    build_plate(target,NAMES[1:],TITLE,{'Touch_Paddle':paddle,**REPLACEMENTS},
                'Pin_Clip',[(CLIPS[2],94,-16)])
    layout=target/'layout.3mf'
    log=read(layout.with_suffix('.frame.json'))
    assert digest(layout)==log['layout_sha256']
    with ZipFile(layout) as loose, ZipFile(key) as base:
        data={p:loose.read(p) for p in loose.namelist()}
        settings=json.loads(base.read(PROFILE))
        # Retain the tall carrier's stabilisers and tower. Variable-width
        # lines keep the hinge clip bridge filled across the spring roots.
        settings['wall_generator']='arachne'
        data[PROFILE]=json.dumps(settings,indent=2).encode()
        m,o,r=[ET.fromstring(data[k]) for k in (MODEL,OPTIONS,LAYERS)]
        cm,co,cr=[ET.fromstring(base.read(k)) for k in (MODEL,OPTIONS,LAYERS)]
    ns=m.tag.split('}')[0]+'}'
    ET.register_namespace('',ns[1:-1])
    for group in ('resources','build'):
        obj=m.find(ns+group)
        obj[:0]=list(cm.find(ns+group))
    resources=m.find(ns+'resources')
    assert len(set(i.get('id') for i in resources))==len(resources)
    plate=o.find('plate')
    for entry in plate.findall('metadata'):
        if entry.get('key') in ('thumbnail_file','thumbnail_no_light_file','top_file','pick_file'):
            plate.remove(entry)
    # A continuous brim fills the one-layer lift clearances, and a
    # printed brim trapped *under* the bridge cannot be peeled sideways.
    bar,=[i for i in o.findall('object') if metaval(i,'name')=='Lift_Stop_Bar']
    value(bar,'brim_type','no_brim')
    value(bar,'brim_width',0)
    o.insert(0,co.find('object'))
    o.find('plate').insert(len(o.find('plate').findall('metadata')),co.find('plate/model_instance'))
    for entry in r:
        entry.set('id',str(1+int(entry.get('id'))))
    r[:0]=list(cr)
    assert [metaval(i,'name') for i in o.findall('object')]==NAMES
    support_carrier(m,o)
    assert len(r)==4 and all(1<=int(i.get('id'))<=len(NAMES) for i in r)
    for k,root in zip((MODEL,OPTIONS,LAYERS),(m,o,r)):
        data[k]=ET.tostring(root,encoding='utf-8',xml_declaration=True)
    with ZipFile(layout,'w',ZIP_DEFLATED) as z:
        for k,content in data.items():
            z.writestr(k,content)
    log['names']=NAMES
    log['parts']['Key_Carrier']={k:row[k] for k in ('assembly_to_machine','source_sha256')}
    log['parts']['Key_Carrier']['source']=os.path.relpath(OUT/'key-carrier.stl',target)
    log['layout_sha256']=digest(layout)
    log['fixture_profile_sha256']=digest(R106/'exports/print/layout.3mf')
    save(layout.with_suffix('.frame.json'),log)
    embed(layout)


def changes():
    design=json.loads((OUT/'design110.json').read_text())
    for name,sha in design['sha256'].items():
        assert digest(BASE/name)==sha
    return design['key_raise'],(0,-design['board_back'],0)


if __name__=='__main__':
    rise,shift=changes()
    fixtures=Path(os.environ['AGENT_SCRATCH_DIR'])/'keys'
    project,frame,manifest=carrier_project(fixtures,rise)
    combine(PLATE,project,frame,OUT/'models/Touch_Paddle-assembly.stl')
    # Keep fixture metadata for the independent withdrawal and tie checks.
    from plate107 import read,save
    f=PLATE/'layout.frame.json'
    packed=read(f)
    for key in ('print_only_supports','raised_rear','stabilizer'):
        packed[key]=manifest[key]
    save(f,packed)
