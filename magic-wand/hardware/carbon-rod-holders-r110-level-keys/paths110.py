"""Check the three clips and both lift-stop reliefs in the native Studio lines."""
import numpy as np
from plate110 import CLIPS
from design109 import LOWER, RELIEF, MOUTH
from design108 import AXIS, PIN_Z, POCKET_TOP, TOP, T


def clip_section(points, frame):
    """Check the whole roof above both return slots at the revised height."""
    x,y,_,_=np.array(frame['assembly_to_machine']) @ [0,AXIS,PIN_Z,1]
    use=(abs(points[:,0]-x)<2.53)&(abs(points[:,1]-y)<4.3)
    beads=points[use].astype(float)
    beads[:,:2]-=[x,y]
    results=[]
    # Use actual deposition heights. A synchronised variable layer can
    # move an intermediate surface without changing the total thickness.
    levels=np.unique(np.round(beads[(beads[:,7]>0)&(beads[:,7]<=T+.005),7],4))
    assert len(levels)==round(T/.2) and abs(levels[-1]-T)<.005, levels
    assert np.allclose(levels, np.arange(1,len(levels)+1)*.2, atol=.005) or (
        len(levels)==6 and np.allclose(levels,[.2,.4,.6,.8,.94,1.2],atol=.005)), levels
    for layer,height in enumerate(levels,1):
        p=beads[abs(beads[:,7]-height)<.005]
        def spans(at):
            rr=(p[:,3]/2)**2-(p[:,1]-at)**2
            xx=p[rr>0,0]
            radius=np.sqrt(rr[rr>0])
            runs=[]
            for left,right in sorted(zip(xx-radius,xx+radius)):
                if runs and left<runs[-1][1]+.015:
                    runs[-1][1]=max(right,runs[-1][1])
                else:
                    runs.append([left,right])
            return np.round(runs,3)
        def pair(at):
            a,b=spans(at)
            return float(b[0]-a[1]),float(min(a[1]-a[0],b[1]-b[0]))
        throat,jaw=min(pair(at) for at in np.arange(-1.18,-.54,.01))
        seat,leg=pair(0.)
        left,web,right=spans(1.7)
        slot=float(min(web[0]-left[1],right[0]-web[1]))
        def filled(at):
            return sum(max(0,min(1.2,b)-max(-1.2,a)) for a,b in spans(at))/2.4
        rows=[filled(at) for at in np.arange(POCKET_TOP-LOWER+.20,TOP-LOWER-.15,.05)]
        results.append(dict(layer=layer,mouth=throat,seat=seat,min_leg=min(leg,jaw),slot=slot,
                            middle=float(web[1]-web[0]),bridge_fraction=round(float(np.mean(rows)),4),
                            continuous_rows=sum(bool(v>.998) for v in rows)))
    return results


def fittings(points,roles,frames):
    clips={name:clip_section(points,frames[name]) for name in CLIPS}
    for name,layers in clips.items():
        print(name, layers[0],layers[-1],flush=True)
        assert len(layers)==6
        for r in layers:
            assert abs(r['mouth']-MOUTH*2)<.075 and 1.86<r['seat']<2.02
            assert r['min_leg']>.76 and min(r['slot'],r['middle'])>.5
            assert r['bridge_fraction']>.98 and r['continuous_rows']>=14
    bar=np.array(frames['Lift_Stop_Bar']['assembly_to_machine'])
    x,y=points[:,0]-bar[0,3],points[:,1]-bar[1,3]
    body=(abs(y-29.4)<1.)&(abs(x)<13.25)&(points[:,6]==6)
    bars={}
    for side in [-1,1]:
        for label,lo,hi in [('land',11.25,12.85),('relief',8.36,10.33)]:
            sample=points[body&(x*side>lo)&(x*side<hi)]
            lv=np.unique(np.rint(sample[:,7]*5).astype(int)).tolist()
            bars[f'{side}_{label}']=lv
    print('Bar material by layer',bars,flush=True)
    for side in [-1,1]:
        assert bars[f'{side}_land']==list(range(1,7))
        assert bars[f'{side}_relief']==list(range(1+round(RELIEF/.2),7))
        # Check extrusions of *all* objects by actual bead width too.
        over=(abs(y-29.4)<1.12)&(x*side+points[:,3]/2>8.36)&(x*side-points[:,3]/2<10.33)
        assert not np.any(over&(points[:,7]<.25))
    return dict(clips=clips,bar=bars)
