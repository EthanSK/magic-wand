"""Check the real diamond voids and continuous ribs from all deposited line types."""
import json
from pathlib import Path
import sys
import numpy as np
from paths104 import clouds
from plate104 import OUT,write_json
from guide104 import sha


def measure(path):
    x,y,z,w,h,r=clouds(path,True)
    params=json.loads((OUT/'click104.json').read_text())['holder']['deck_openings']['best_grid']
    centres=np.array(params['at_xy_mm'])
    side=params['half']
    result={'source':sha(path),'holes':[],'links':[]}
    assert len(centres)>=2
    for u,v in centres:
        near=(abs(x-u)<side+1)&(abs(y-v)<side+1)
        assert near.any()
        # Lower bound for the free diamond. Use the whole bead and
        # layer thickness, including auxiliary prints and interfaces.
        radial=np.maximum(abs(x[near]-u)-w[near]-.035,0)+np.maximum(abs(y[near]-v)-h[near],0)
        clearance=round(float(radial.min()),3)
        assert clearance>.65*side,clearance
        result['holes'].append(dict(xy=[u,v],min_clear_diagonal_mm=round(2*clearance,3)))
    for j,p in enumerate(centres):
        for s in centres[j+1:]:
            if not np.isclose(abs(p-s),params['pitch']).all():
                continue
            u,v=(p+s)/2
            normal=(s-p)/np.linalg.norm(s-p)
            # Measure the middle rib over its entire depth. Reject an isolated
            # perimeter standing in for a continuous web. Intervals are along
            # the actual line joining the two hole centres.
            distances=np.arange(-.95,.951,.025)
            covered=[]
            for depth in np.arange(7.55,10.96,.1):
                small=(abs(x-u)<1.3)&(abs(y-v)<1.3)&(abs(z-depth)<r)
                assert small.any()
                offsets=np.column_stack([x[small]-u,y[small]-v])
                baseline=distances[:,None]*normal
                dy=abs(baseline[:,1,None]-offsets[:,1])
                dx=baseline[:,0,None]-offsets[:,0]
                dz=depth-z[small]
                mask=np.any((dy<=h[small]+1e-5)&(dx**2+dz**2<=w[small]**2+1e-5),axis=1)
                # Record the longest uninterrupted segment crossing the midpoint.
                centre=np.argmin(abs(distances))
                def reach(m):
                    return np.where(~np.r_[m,False])[0][0]
                covered.append(float(max(0,reach(mask[centre:])+reach(mask[centre::-1])-1)*.025))
            result['links'].append(dict(centres=[p.tolist(),s.tolist()],nominal_mm=round(float(np.linalg.norm(s-p)-2**.5*side),3),
                                   min_sampled_mm=round(min(covered),3),median_mm=round(float(np.median(covered)),3)))
    print(result,flush=True)
    return result


if __name__=='__main__':
    keys=Path(sys.argv[1])/'keys'
    data={n:measure(directory/'OP1-hinge.gcode.3mf') for n,directory in [('primary',keys),('reopened',keys/'reopened')]}
    write_json(OUT/'windows.json',data)
