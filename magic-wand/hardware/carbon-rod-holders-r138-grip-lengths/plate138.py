"""Create an offline slicer fixture. Only use individual grips on a real main plate.

The inert layout supplies checked pieces for the 3D printing spare-space
workflow. The six-piece test slice must never be sent to a printer.
"""
from pathlib import Path
from zipfile import ZipFile
import sys
import numpy as np

import design138 as trial
from design138 import TRIALS, OUT, AUTHOR, PARTS
from design136 import read, sha, r110, mf
from plate136 import rounded, variant
from plate137 import LAYOUT as CONTROL
from plate131 import compose
from kit111 import PROFILE, reslice


def credit(name):
    g = TRIALS[name]
    return f"{AUTHOR.replace(' ', '')} R138 {g.count}X{int(g.length)}"


def foot(name):
    """A single peel layer with a stiffer rim and a detached-from-skin label.

    At layers two and above, neither the rest nor the sleeve touches the
    brace. All six use the same footprint with its long edges along Y.
    """
    sheet=rounded(-18.,-22.5,22.,22.5,7.)
    hole=mf.CrossSection.circle(5.68,96)
    contact=(sheet-hole).extrude(.2)
    free=(mf.CrossSection.circle(8.85,96)+rounded(1.,-7.,25.,7.,2.))
    brace=(sheet.offset(-2.)-free).extrude(.4)
    badge=rounded(-21.8,-2.95,21.8,2.95,1.1).extrude(.8)
    args=dict(center=(0.,0.,.8),label=credit(name),backing_mm=.4,pitch=.66,depth=.4)
    assert variant(badge,build='manufacturer',**args) is badge
    strip=variant(badge,build='development',**args).rotate((0.,0.,90.)).translate((-14.95,0.,0.))
    return contact+brace+strip


def add_base(name,body):
    base=foot(name)
    assert (body^base).volume()>.3
    assert (body^base).bounding_box()[5] <= .201
    return body+base


def fixture(work):
    assert OUT.resolve() not in [work.resolve(),*work.resolve().parents]
    with ZipFile(CONTROL) as z:
        profile=z.read(PROFILE)
    xy=[(24.+54.*(i%3),100.+51.*(i//3)) for i in range(len(PARTS))]
    layout=compose(model=trial,dest=work,profile=profile,prepare=add_base,
                   locations=xy,first_id=1380)
    assert read(layout.with_suffix('.frame.json'))['layout_sha256']==sha(layout)
    first=reslice(layout,work/'primary')
    reslice(first,work/'reopened')


if __name__=='__main__':
    fixture(Path(sys.argv[1]))
