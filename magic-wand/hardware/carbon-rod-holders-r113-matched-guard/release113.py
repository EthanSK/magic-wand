"""Create and inspect the R113 offline plate. No printer access."""
from pathlib import Path
import sys
from design113 import OUT, LABEL, read, box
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
    # The arm now returns just ahead of the battery. Support the first
    # sideways run from the open underside. No support in either socket.
    # A support running all the way up to the inner edge of the bend
    # descends through the moving paddle slot. Keep the entire column
    # outside the slot on its path to the bed.
    top=frame['parts']['Key_Carrier']['assembly_to_machine'][2][3]
    pad=box((-21.,-.05,top-11.95),(-11.20,2.12,top-10.85))
    pad+=box((-14.65,1.7,top-11.95),(-11.20,7.85,top-10.85))
    add_modifiers(group,parent,owner,{'Finger rest return':pad},1130,'support_enforcer')
    layout=write(PLATE,data,model,options,layers,frame)
    save_frame(layout,frame)
    checks.check_layout(layout)
    primary=reslice(layout,work/'primary')
    reslice(primary,work/'reopened')


def review(work):
    sections112.check(work,PLATE,return_band=(5.6,9.6))
    trial.review(work,'R113-Matching-Finger-Rests-and-XIAO-Lock-A1-mini-PETG-print-only.3mf',out=OUT)


if __name__=='__main__':
    action,folder=sys.argv[1:]
    {'compose':compose,'review':review}[action](Path(folder))
