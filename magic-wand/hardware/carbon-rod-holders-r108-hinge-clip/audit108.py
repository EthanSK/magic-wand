"""Independent Studio rebuild and actual extrusion checks for the loose parts."""
from plate108 import *
from plate107 import read, digest, save
import audit105 as checks
from audit107 import check_rails
import numpy as np


def check(target, names, first, second, *, fixtures=None):
    layout = target/'layout.3mf'
    frame=read(layout.with_suffix('.frame.json'))
    assert frame['layout_sha256']==digest(layout)
    for entry in frame['parts'].values():
        assert entry['source_sha256']==digest(target/entry['source'])
    checked = []
    old = checks.NAMES
    try:
        checks.NAMES = names
        for path in [first,second]:
            report=checks.inspect(path,layout,fixtures)
            with ZipFile(path) as z:
                p,roles,_=checks.q.extrusion_points(z.read('Metadata/plate_1.gcode').decode(),.05)
            if KEEPER in names:
                report['spring']=check_rails(p,roles,np.array(frame['parts'][KEEPER]['assembly_to_machine']))
            checked.append(report)
    finally:
        checks.NAMES=old
    for name in names:
        a,b=[q['parts'][name] for q in checked]
        assert a['layers']==b['layers']
        for field in ['contact_mm2','second_layer_join_mm2','with_brim_mm2']:
            assert abs(a[field]-b[field])<max(.5,.02*a[field]),(name,field,a,b)
    return dict(frame=frame,physical_fit_verified=False,primary=checked[0],reopened=checked[1])


if __name__=='__main__':
    first,second=map(Path,sys.argv[1:])
    rec=check(PLATE,NAMES,first,second)
    report=PLATE/'checks.json'
    save(report,rec)
    checks.package(first,PLATE/LABEL,set(NAMES),[report])
