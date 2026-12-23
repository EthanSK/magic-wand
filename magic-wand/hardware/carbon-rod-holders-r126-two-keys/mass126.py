"""Fitted plastic only. Clean scratch plates for comparison, never for a printer."""
import os
from pathlib import Path
import subprocess
import sys
import numpy as np
from design126 import PRIOR, H, OUT, Scene, sha, read, r108, FILES
from plate126 import SOURCE, ORDER, layout
from kit111 import SLICE, save
from mass104 import count


def compare(scratch,variant=None):
    # Use the fitted meshes, one of each, without tabs, extra pins, brims
    # or sacrificial parts. Exclude every support path from the mass. Assign identical settings to each object.
    s=Scene(PRIOR,'pin_hinge')
    keys=['carrier','cap','post_bar','rounded_locator','connector_locator',
          'paddle_stop','hinge_pin','pin_clip','clip_left','clip_right']
    frame=read(SOURCE.with_suffix('.frame.json'))['parts']
    names=[n for n in frame if not n.endswith('Spare')]
    orig={k:PRIOR.parent/s.mod['actors'][k]['file'] for k in keys}
    old=[]
    for name,k in zip(names,keys,strict=True):
        entry=frame[name]
        if name.startswith('DFR_'):
            entry=read(PRIOR.parent/'plate/layout.frame.json')['parts'][name]
        matrix=entry.get('assembly_to_machine',entry.get('pad_to_machine'))
        old.append((name,k,0,0,np.array(matrix)[:3,:3].tolist()))
    current={k:OUT/FILES[k] if k in FILES else orig[k] for _,k,*_ in ORDER}
    pairs=[('r125',old,orig),('r126',ORDER[:-1],current)]
    if variant:
        pairs.append(variant)
    return {key:weigh(scratch/key,rows,files) for key,rows,files in pairs}


def weigh(folder,rows,files):
    boxes=[]
    # Centre each object on the same grid. Keep the tower at the original
    # location and the broad carrier on its own clear section.
    centres=[(90,100),(114,43),(80,152),(25,142),(42,105),
             (123,150),(25,76),(26,103),(153,121),(151,149)]
    for (name,k,_,_,rotation),(x,y) in zip(rows,centres):
        b=r108.load(files[k]).transform(np.c_[rotation,np.zeros(3)])
        centre=np.array(b.bounding_box()).reshape(2,3).mean(0)
        boxes.append((name,k,x-centre[0],y-centre[1],rotation))
    assert len(boxes)==len(rows)
    project=layout(folder,boxes,'Mass comparison only',source=files)
    dest=folder/'weight.gcode'
    subprocess.run([sys.executable,SLICE,project,dest],check=True,
                   env={**os.environ,'AGENT_SCRATCH_DIR':str(folder)})
    result=count(dest)
    result.update(fitted={name:sha(files[k]) for name,k,*_ in rows})
    return result


if __name__=='__main__':
    save(OUT/'mass.json',compare(Path(sys.argv[1])))
