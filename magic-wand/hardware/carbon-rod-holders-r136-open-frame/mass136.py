"""Matched PETG estimates, with pads, supports and the camera tower excluded."""
from pathlib import Path
import sys
import numpy as np
from design136 import PRIOR, NEW, OUT, read, Scene
from plate136 import LAYOUT, CARRIER, PADDLE, RAILS
from mass126 import weigh
from kit111 import save


def compare(work):
    doc=read(LAYOUT.with_suffix('.frame.json'))['parts']
    def orientation(name):
        return np.array(doc[name]['assembly_to_machine'])[:3,:3].tolist()
    rows=[(CARRIER,'carrier',0,0,orientation(CARRIER)),(PADDLE,'cap',0,0,orientation(PADDLE)),
          ('Hinge_Pin','hinge_pin',0,0,orientation('Hinge_Pin'))]
    data={}
    for version,guide,item in [('r135',PRIOR,('Lift_Stop_Bar','paddle_stop',0,0,np.eye(3).tolist())),
                               ('r136',NEW,(RAILS,'battery_rails',0,0,orientation(RAILS)))]:
        actors=Scene(guide,'press').mod['actors']
        compare_rows=rows+[item]
        files={key:guide.parent/actors[key]['file'] for _,key,*_ in compare_rows}
        data[version]=weigh(work/version,compare_rows,files)
    data['saving_g']=round(data['r135']['model_g']-data['r136']['model_g'],4)
    save(OUT/'mass.json',data)
    print('Estimated PETG saved',data['saving_g'],flush=True)


if __name__=='__main__':
    compare(Path(sys.argv[1]))
