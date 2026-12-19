"""Build and check the two offline slices. No device access."""
from pathlib import Path
import sys

from design112 import OUT, LABEL
import kit111
import fixture111
import audit111
import bridges111
import verify111

PLATE=OUT/'plate'


def compose(work):
    guide=kit111.read(OUT/'assembly-guide.json')
    actors=guide['modules']['pin_hinge']['actors']
    layout=kit111.assemble(PLATE,carrier=OUT/actors['carrier']['file'],
                           paddle=OUT/actors['cap']['file'],title=LABEL)
    primary=kit111.reslice(layout,work/'primary')
    kit111.reslice(primary,work/'reopened')


def review(work,filename='R112-Curved-Keys-Touch-and-XIAO-Lock-A1-mini-PETG-print-only.3mf',out=OUT):
    # The kit uses the same hinge, axle, button, connectors, support templates
    # and XIAO parts. Keep their reference data at their original revision.
    fixture111.PLATE=bridges111.PLATE=audit111.PLATE=out/'plate'
    bridges111.OUT=audit111.OUT=out
    audit111.LABEL=filename
    fixture111.audit(work)
    bridges111.check(work)
    audit111.audit(work)
    verify111.OUT=out
    verify111.GUIDE=out/'assembly-guide.json'
    verify111.verify_release()


if __name__=='__main__':
    action,work=sys.argv[1:]
    if action in ('compose','both'):
        compose(Path(work))
    if action in ('review','both'):
        review(Path(work))
    assert action in ('compose','review','both')
