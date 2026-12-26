"""Same profile for the fitted parts, apart from normal adhesion and filming material."""
import sys
from pathlib import Path
import numpy as np
from design137 import NEW,OUT
from design136 import NEW as BEFORE, read, Scene
from plate137 import LAYOUT,CARRIER,PADDLE
from plate136 import RAILS,LAYOUT as OLD
from kit111 import save
from mass126 import weigh


def compare(work):
    groups=[(CARRIER,'carrier'),(PADDLE,'cap'),('Hinge_Pin','hinge_pin')]
    result={}
    for tag,path,source,parts in (('r136',BEFORE,OLD,groups+[(RAILS,'battery_rails')]),
                                  ('r137',NEW,LAYOUT,groups)):
        actors=Scene(path,'press').mod['actors']
        given=read(source.with_suffix('.frame.json'))['parts']
        rows=[(n,k,0,0,np.array(given[n]['assembly_to_machine'])[:3,:3].tolist()) for n,k in parts]
        files={k:path.parent/actors[k]['file'] for _,k in parts}
        result[tag]=weigh(work/tag,rows,files)
    result['saving_g']=round(result['r136']['model_g']-result['r137']['model_g'],4)
    save(OUT/'mass.json',result)
    print('Estimated PETG saved',result['saving_g'],flush=True)


if __name__=='__main__':
    compare(Path(sys.argv[1]))
