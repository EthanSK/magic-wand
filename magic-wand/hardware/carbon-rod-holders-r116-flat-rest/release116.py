"""Check the R116 review plate offline with the same approved R115 parts."""
from pathlib import Path
import sys
from design116 import OUT, LABEL, read, box
from release115 import assemble, reslice, save_frame, unpack, write, tag, add_modifiers, checks, set_layers, review

PLATE=OUT/'plate'
KIT='R116-Flat-Finger-Rest-A1-mini-PETG-print-only.3mf'


def compose(work):
    actors=read(OUT/'assembly-guide.json')['modules']['pin_hinge']['actors']
    layout=assemble(PLATE,carrier=OUT/actors['carrier']['file'],
                    paddle=OUT/actors['cap']['file'],title=LABEL)
    frame=read(layout.with_suffix('.frame.json'))
    data,model,options,layers=unpack(layout)
    group=model.find(tag('resources'))
    parent=group.find(tag('object')+"[@id='2']")
    owner=options.find("object[@id='2']")
    # The return grows from the pack side. Use the accessible side of
    # the bed support, with the column clear of the two bar slots.
    top=frame['parts']['Key_Carrier']['assembly_to_machine'][2][3]
    pad=box((-21.,-.18,top-11.94),(-11.22,2.50,top-10.8))
    pad+=box((-15.90,2.45,top-11.94),(-11.22,8.25,top-10.8))
    add_modifiers(group,parent,owner,{'Finger rest return':pad},1160,'support_enforcer')
    set_layers(layers,frame)
    layout=write(PLATE,data,model,options,layers,frame)
    save_frame(layout,frame)
    checks.check_layout(layout)
    primary=reslice(layout,work/'primary')
    reslice(primary,work/'reopened')


if __name__=='__main__':
    action,folder=sys.argv[1:]
    target=Path(folder)
    if action=='compose':
        compose(target)
    elif action=='review':
        review(target,KIT,out=OUT)
    else:
        raise ValueError(action)
