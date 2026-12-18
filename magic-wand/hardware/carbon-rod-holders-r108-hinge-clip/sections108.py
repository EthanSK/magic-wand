"""Check what Studio actually laid out inside each hinge-pin clip, in mm."""
import numpy as np
from design108 import AXIS, PIN_Z, T


def sections(points, frame):
    # Measure the union of the programmed bead widths in the clip plane.
    # The pad is outside this window except for the breakaway crown joint.
    x,y,_,_=np.array(frame['assembly_to_machine']) @ [0,AXIS,PIN_Z,1]
    select=(abs(points[:,0]-x)<2.53)&(abs(points[:,1]-y)<4.5)
    q=points[select].astype(float)
    q[:,:2]-=[x,y]
    results=[]
    for i in range(1,round(T/.2)+1):
        p=q[abs(q[:,7]-.2*i)<.005]
        def spans(at):
            rr=(p[:,3]/2)**2-(p[:,1]-at)**2
            x=p[rr>0,0]
            r=np.sqrt(rr[rr>0])
            intervals=[]
            for u,v in sorted(zip(x-r,x+r)):
                if intervals and u<intervals[-1][1]+.015:
                    intervals[-1][1]=max(v,intervals[-1][1])
                else:
                    intervals.append([u,v])
            return np.round(intervals,3)

        def pair(y):
            a,b=spans(y)
            return b[0]-a[1],min(a[1]-a[0],b[1]-b[0])

        throat,jaw=pair(-.84)
        seat,leg=pair(0)
        left,web,right=spans(1.7)
        slot=min(web[0]-left[1],right[0]-web[1])
        middle=web[1]-web[0]
        assert 1.4<throat<1.6 and 1.86<seat<2.02 and min(leg,jaw)>.76
        assert min(middle,slot)>.50
        # The back edge has to connect BOTH legs. Measure the filled width
        # across the web and both spring roots separately from the outer pad.
        def filled(y):
            return sum(max(0,min(1.2,b)-max(-1.2,a)) for a,b in spans(y))/2.4
        ratios=[filled(y) for y in np.arange(3.05,3.98,.05)]
        results.append(dict(layer=i,mouth=throat,seat=seat,min_leg=leg,slot=slot,
                            middle=middle,bridge_fraction=round(float(np.mean(ratios)),4),
                            continuous_rows=sum(bool(v>.998) for v in ratios)))
    return results
