"""Reuse the checked two-key and grip plate, adapting the peel pads to the new rails."""
import os
from pathlib import Path
import sys
import numpy as np
from design133 import OUT, CHANGES, LABEL, r108, r110, read, sha
from design125 import box, mf
from plate132 import LAYOUT as SOURCE
from combined131 import FIXTURES, CARRIER
from kit111 import metaval, pair, unpack, write, save_frame, reslice
from plate129 import export
from audit108 import checks
from guide129 import PARTS

PLATE = OUT/'plate'
LAYOUT = PLATE/'layout.3mf'
KIT = 'R133-Touch-Side-Battery-Two-Keys-Six-Grips-A1-mini-PETG-print-only.3mf'
TIES = [(x,3.,5.35,7.85) for x in (-10.,-5.,5.,10.)] + [(x,3.05,26.30,29.5) for x in (-12.0,12.0)]


def feet(body):
    def pad(low,high):
        core=mf.CrossSection.square((58.,high-low-6.))
        return core.translate((-29.,low+3.)).offset(3.,circular_segments=48).extrude(.4)
    # The rear wear pad has an open rod passage, including the brim.
    back=pad(-16.9,5.8)-mf.Manifold.cylinder(.8,5.25,5.25,64).translate((0.,0.,-.2))
    pads=back+pad(29.,38.5)
    for x,w,a,b in TIES:
        strip=box((x-w/2,a,0.),(x+w/2,b,.4))
        print('Tie',x,a,b,(body^strip).volume(),flush=True)
        assert (body^strip).volume()>.14
        pads+=strip
    pair=sorted(pads.decompose(),key=lambda p:p.bounding_box()[1])
    assert len(pair)==2 and all((body^p).volume()>.8 for p in pair)
    return pair


def build():
    PLATE.mkdir(parents=True,exist_ok=True)
    data,mesh,settings,bands=unpack(SOURCE)
    frame=read(SOURCE.with_suffix('.frame.json'))
    frame['parent_layout_sha256']=sha(SOURCE)
    assert frame['layout_sha256']==sha(SOURCE)
    pair.put(settings.find('plate'),'plater_name',LABEL)
    objects,build=mesh.find('{*}resources'),mesh.find('{*}build')
    changed=set()
    for obj in settings.findall('object'):
        name=metaval(obj,'name')
        entry=frame['parts'][name]
        src=(SOURCE.parent/entry['source']).resolve()
        assert sha(src)==entry['source_sha256']
        actor=PARTS.get(name)
        if actor in CHANGES:
            changed.add(actor)
            src=CHANGES[actor]
            item=build.find("{*}item[@objectid='%s']"%obj.get('id'))
            xyz=np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
            place=np.vstack((xyz,[0,0,0,1]))
            basis=np.linalg.inv(place)@entry['assembly_to_machine']
            shape=r108.load(src)
            if actor=='gate':
                # Print on the round head. The shaft points away from the bed.
                basis=np.diag([1.,-1.,-1.,1.])
                basis[1,3]=2*np.mean(np.array(shape.bounding_box())[[1,4]])
                basis[2,3]=shape.bounding_box()[5]
            body=shape.transform(basis[:3])
            if actor=='carrier':
                # Preserve the full envelope of the prior removable feet.
                # The extended +Z rail end faces the timelapse tower.
                place[0,3]+=10.5
                item.set('transform',' '.join(map(str,place[:3,:].T.ravel())))
                for i,pad in enumerate(feet(body)):
                    export(objects,obj,pad,str(7100+i))
            assert abs(body.bounding_box()[2])<.001 and len(body.decompose())==1
            r110.tight(name,body)
            part=obj.find("part[@subtype='normal_part']")
            export(objects,obj,body,part.get('id'))
            entry.update(assembly_to_machine=(place@basis).tolist(),source_sha256=sha(src))
        entry['source']=os.path.relpath(src,PLATE)
    assert changed==set(CHANGES)
    path=write(PLATE,data,mesh,settings,bands,frame)
    save_frame(path,frame)
    checks.NAMES=frame['names']
    checks.check_layout(path,FIXTURES)


if __name__=='__main__':
    build()
    work=Path(sys.argv[1])
    primary=reslice(LAYOUT,work/'primary')
    reslice(primary,work/'reopened')
