"""Update only the wired XIAO and its cutaway in the complete current wand guide."""
from copy import deepcopy
from hashlib import sha256
from os.path import relpath
from pathlib import Path
import json,sys
import numpy as np

from design83 import HERE,OUT,HOLDER,KEEPER,r25
from plate83 import R82
from harness83 import SIDE_PARK_X
from wiring83 import groups
import assembly25 as motion

CURRENT=R82/'assembly-guide.json'
LABEL='R83 · Wired XIAO holder and keeper'
WIRE_LABELS={'top_wiring':('Example route for the top wires','#d1a73c'),
             'battery_wiring':('Example route for the two battery leads','#ad5149')}


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def references(module,source):
    for actor in module['actors'].values():
        for field in ('file','morphFile'):
            if field in actor:actor[field]=relpath((source/actor[field]).resolve(strict=True),OUT)


def order():
    guide=json.loads(CURRENT.read_bytes())
    for module in guide['modules'].values():references(module,CURRENT.parent)
    xiao=guide['modules']['xiao']
    motion.OUT=OUT
    motion.GUIDE=OUT/'guide'
    motion.GUIDE.mkdir(exist_ok=True)
    xiao['label']='XIAO holder and keeper'
    xiao['note']='Peel the brim from the flat side of the keeper. Clear the narrow spring slot and trim both ears flush. The coloured wires show one possible route. Check the bends on your board.'
    actors=xiao['actors']
    actors['holder'].update(label='XIAO holder with USB-C opening',file=HOLDER+'-assembly.stl')
    # The previous actor is a solid rectangular clearance box. Show the
    # measured outer and inner rim dimensions, with a hollow front opening.
    # USB fit validation independently uses all 24 solids in Seeed's STEP.
    import manifold3d as mf
    import design83
    width,height,corner=8.94,3.21,1.25
    def rim(w,z,r):
        base=mf.CrossSection.square((w,z)).translate((-.01-w/2,11.655-z/2))
        return base.offset(-r,mf.JoinType.Round).offset(r,mf.JoinType.Round,2.,96)
    shell=rim(width,height,corner)-rim(8.64,2.91,1.10)
    socket=design83._along_y(shell,17.0,23.7775)
    tongue=design83.h.box(-3.36,3.34,18.48,23.08,11.31,12.00)
    actors['board_usb_c'].update(label='USB-C socket',file=motion.shape_file('usb83_rim_and_tongue',socket+tongue))
    keeper_file=KEEPER+'-assembly.stl'
    actors['keeper'].update(label='Keeper with lower rear strap',file=keeper_file,
                            morphFile=motion.morph_file('keeper83',keeper_file))
    for name,shape in groups().items():
        label,color=WIRE_LABELS[name]
        actors[name]=dict(label=label,color=color,file=motion.shape_file(name,shape))
    steps={s['title']:s for s in xiao['steps']}
    load=steps['Lay In the Board'];raise_board=steps['Lift the Board Out']
    load['caption']='Keep the keeper beside the holder. Guide the USB-C end under the far fingers and lower the wired board.'
    for step in (load,raise_board):
        for sample in step['samples']:
            sample['keeper']=motion.translation(x=SIDE_PARK_X,y=-12)
    def side_step(base,install):
        title='Bring the keeper in from the side' if install else 'Move the keeper clear'
        # At this stage both ears are behind the holder. Bring the strap under the
        # top loom and above the battery leads before the original in-groove stroke.
        dx=np.linspace(SIDE_PARK_X,0.,33)
        if not install:dx=dx[::-1]
        samples=[{**base,'keeper':motion.translation(x=float(x),y=-12)} for x in dx]
        caption=('Keep the top wires above the strap and the two battery leads below it. Bring the keeper across behind the holder.'
                 if install else 'Slide the keeper sideways clear of both sets of wires.')
        return motion.step(title,caption,samples,3.)
    xiao['steps'].insert(xiao['steps'].index(load)+1,side_step(load['samples'][-1],True))
    xiao['steps'].insert(xiao['steps'].index(raise_board),side_step(steps['Let the Tab Settle']['samples'][-1],False))
    steps['Point the Tooth Toward the Holder']['caption']='Line up both ears with the grooves. Keep the tooth facing down and the bare corners of the board clear.'
    steps['Slide On the Keeper']['caption']='Lift any loose loops clear of the front of the keeper. Push along both grooves until the tooth drops behind the ridge.'
    for step in xiao['steps']:
        for frame in step['samples']:
            for name in WIRE_LABELS:frame[name]=frame['board'][:]
    guide['modules']['xiao_latch']=motion.cutaway(r25.motions())
    guide['modules']['xiao_latch']['label']='XIAO keeper latch'
    guide['modules']['xiao_latch']['note']='This section follows the tooth as it passes the ridge. Lift the rounded tab to withdraw the keeper.'
    whole=guide['modules']['whole']
    whole['note']=whole.get('note','')+' The cable clip has twelve wire positions. The XIAO example shows nine top wires and two battery leads. The fitted wire count can vary.'
    guide['revision']='R83'; guide['physical_fit_verified']=False
    assets={record[field] for mod in guide['modules'].values() for record in mod['actors'].values()
            for field in ('file','morphFile') if field in record}
    guide['sources']=dict(upstream_guide_sha256=digest(CURRENT),generator_sha256=digest(__file__),
            harness_geometry_sha256=digest(HERE/'wiring83.py'),harness_check_sha256=digest(HERE/'harness83.py'),
            design_sha256=digest(HERE/'design83.py'),meshes_sha256={p:digest(OUT/p) for p in sorted(assets)})
    return guide


def verify(guide):
    old=json.loads(CURRENT.read_bytes())
    assert set(guide['modules'])==set(old['modules'])
    # A module may change only the string used to reach the identical asset.
    for name,module in old['modules'].items():
        if name in ('xiao','xiao_latch'):continue
        references(module,CURRENT.parent)
        observed=guide['modules'][name]
        if name=='whole':
            assert observed['note'].startswith(module.get('note',''))
            observed={**observed,'note':module['note']}
        assert observed==module,name
    for field in ('defaultViews','print_components','optional_components'):
        assert old[field]==guide[field],field
    for k,actor in WIRE_LABELS.items():
        assert all(frame[k]==frame['board'] for s in guide['modules']['xiao']['steps'] for frame in s['samples'])
    assert '500' in guide['modules']['whole']['actors']['rod']['label']


def build(current=False,draft=False):
    from guide76 import register_assembly
    doc=order();verify(doc)
    path=OUT/'assembly-guide.json'
    path.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    if current:
        report=json.loads((OUT/'review.json').read_text())
        assert report['assembly_guide_sha256']==digest(path) and report['print_trial_qualified']
    if not draft:register_assembly(path,'r83',LABEL,make_current=current,group_keys=True)


if __name__=='__main__':
    build('--current' in sys.argv,'--draft' in sys.argv)
