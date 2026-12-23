"""Matched bare-mesh slices. Keep the common hardware and grip identical."""
from pathlib import Path
import sys
from guide129 import PARTS,OUT,GUIDE
from design129 import PRIOR,Scene
from design126 import read,save,sha
from mass126 import weigh
from plate126 import UP


def compare(work):
    old = Scene(PRIOR,'pin_hinge')
    candidate = Scene(GUIDE,'press')
    rows = [('Key_Carrier','carrier',0,0,UP)]
    data = {}
    for version,scene in [('r125',old),('r129',candidate)]:
        current = rows.copy()
        if version=='r129':
            current.append(('Cell_Stop','gate',0,0,[[1,0,0],[0,1,0],[0,0,1]]))
        files = {k:scene.path.parent/scene.mod['actors'][k]['file'] for _,k,*_ in current}
        data[version] = weigh(work/version,current,files)
    for name,k in PARTS.items():
        if k in ('carrier','gate'):
            continue
        def digest(s):
            return sha(s.path.parent/s.mod['actors'][k]['file'])
        assert digest(old)==digest(candidate)
    data['plastic_saved_g'] = round(data['r125']['model_g']-data['r129']['model_g'],4)
    save(OUT/'mass.json',data)
    print(data['plastic_saved_g'])


if __name__=='__main__':
    compare(Path(sys.argv[1]))
