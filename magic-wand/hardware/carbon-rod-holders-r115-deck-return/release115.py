"""Prepare and audit the complete R115 assembly offline. No machine commands."""
from pathlib import Path
from xml.etree import ElementTree as ET
from copy import deepcopy
import sys
from design115 import OUT, LABEL, read, box
from kit111 import assemble, reslice, save_frame, unpack, write
from plate106 import tag, add_modifiers
from audit108 import checks
from release112 import review

PLATE = OUT/'plate'
KIT = 'R115-Deck-Return-and-Free-Keys-A1-mini-PETG-print-only.3mf'


def compose(work):
    actors = read(OUT/'assembly-guide.json')['modules']['pin_hinge']['actors']
    layout = assemble(PLATE, carrier=OUT/actors['carrier']['file'],
                      paddle=OUT/actors['cap']['file'], title=LABEL)
    frame = read(layout.with_suffix('.frame.json'))
    data,model,options,layers = unpack(layout)
    group = model.find(tag('resources'))
    parent = group.find(tag('object')+"[@id='2']")
    owner = options.find("object[@id='2']")
    # The arch is built from the hinge towards the keys. Carry its elbow
    # on the open side of the battery, clear of the rod clip and sockets.
    top = frame['parts']['Key_Carrier']['assembly_to_machine'][2][3]
    elbow = box((-20.50,-2.55,top-19.6),(-7.45,.38,top-10.45))
    add_modifiers(group,parent,owner,{'Finger rest elbow':elbow},1150,'support_enforcer')
    set_layers(layers,frame)
    layout = write(PLATE,data,model,options,layers,frame)
    save_frame(layout,frame)
    checks.check_layout(layout)
    primary = reslice(layout,work/'primary')
    reslice(primary,work/'reopened')


def set_layers(layers,frame):
    # The lip-free paddle now prints directly on its board plane. Use a
    # 0.94 mm tip height (target 0.95) then resume the normal 0.2 mm grid.
    # Studio requires identical layer heights for the timelapse tower.
    # Preserve all speeds, wall order and existing object-specific ranges.
    for i in range(1,len(frame['names'])+1):
        obj=layers.find(f"object[@id='{i}']")
        if obj is None:
            obj=ET.SubElement(layers,'object',id=str(i))
        intervals=[(float(r.get('min_z')),float(r.get('max_z')),r) for r in obj]
        cuts=sorted({a for l,h,_ in intervals for a in (l,h)}|{.8,.94,1.2})
        obj[:]=[]
        for a,b in zip(cuts,cuts[1:]):
            custom=next((r for l,h,r in intervals if l<=a and b<=h),None)
            if custom is None and not .8<=a<1.2:
                continue
            band=deepcopy(custom) if custom is not None else ET.Element('range')
            band.attrib.update(min_z=str(a),max_z=str(b))
            if .8<=a<1.2:
                height=band.find("option[@opt_key='layer_height']")
                if height is None:
                    height=ET.SubElement(band,'option',opt_key='layer_height')
                height.text=str(round(b-a,3))
            obj.append(band)


if __name__=='__main__':
    action,folder=sys.argv[1:]
    if action=='compose':
        compose(Path(folder))
    elif action=='package':
        # Resume an interrupted audit only after matching the exact same
        # source, support and bridge inspections to BOTH native archives.
        from design115 import sha
        import audit111, verify111
        for report in ('fixture.json','bridges.json'):
            proof=read(PLATE/report)
            assert proof['layout']==sha(PLATE/'layout.3mf')
            for key in ('primary','reopened'):
                assert proof[key]['archive']==sha(Path(folder)/key/'Complete.gcode.3mf')
        audit111.OUT=verify111.OUT=OUT
        audit111.PLATE=PLATE
        audit111.LABEL=KIT
        verify111.GUIDE=OUT/'assembly-guide.json'
        audit111.audit(Path(folder))
        verify111.verify_release()
    elif action=='review':
        review(Path(folder),KIT,out=OUT)
    else:
        raise ValueError(action)
