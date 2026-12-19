"""Create and inspect the R114 offline plate. No printer access."""
from pathlib import Path
import sys
from design114 import OUT, LABEL, read, box
import release112 as trial
import sections112
from kit111 import assemble, reslice, save_frame, unpack, write
from plate106 import tag, add_modifiers
from audit108 import checks

PLATE=OUT/'plate'


def compose(work):
    actors=read(OUT/'assembly-guide.json')['modules']['pin_hinge']['actors']
    layout=assemble(PLATE,carrier=OUT/actors['carrier']['file'],
                    paddle=OUT/actors['cap']['file'],title=LABEL)
    frame=read(layout.with_suffix('.frame.json'))
    data,model,options,layers=unpack(layout)
    group=model.find(tag('resources'))
    parent=group.find(tag('object')+"[@id='2']")
    owner=options.find("object[@id='2']")
    # Back the near-horizontal transition at the eye from the open
    # underside. Keep support outside the cell and switch pathways.
    top=frame['parts']['Key_Carrier']['assembly_to_machine'][2][3]
    pad=box((-21.,-2.25,top-12.70),(-11.90,1.95,top-10.85))
    add_modifiers(group,parent,owner,{'Finger rest return':pad},1140,'support_enforcer')
    layout=write(PLATE,data,model,options,layers,frame)
    save_frame(layout,frame)
    checks.check_layout(layout)
    primary=reslice(layout,work/'primary')
    reslice(primary,work/'reopened')


def review(work):
    sections112.check(work,PLATE,return_band=(5.6,9.6))
    trial.review(work,'R114-Rail-Rest-and-XIAO-Lock-A1-mini-PETG-print-only.3mf',out=OUT)


if __name__=='__main__':
    action,folder=sys.argv[1:]
    {'compose':compose,'review':review}[action](Path(folder))
