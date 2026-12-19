"""Find the first contact when the fitted paddle is twisted about the pin centre."""
from offaxis111 import Scene, spindle, tilt, np, gap, overlap
from pathlib import Path
import json
from functools import lru_cache
from verify111 import GUIDE, read, key_digest

OUT=Path(__file__).resolve().parent/'exports'


def measure():
    sc=Scene(GUIDE,'pin_hinge')
    press,=[step['samples'] for step in sc.mod['steps'] if step['title']=='Press and release the touch pad']
    rest=press[0]
    down=min(press,key=lambda p:p['plunger'][11])
    halfway=(rest['plunger'][11]+down['plunger'][11])/2
    mid=min(press,key=lambda p:abs(p['plunger'][11]-halfway))
    axis=np.array([0,*spindle(sc)])
    targets={k:sc.at(k) for k in ['carrier','paddle_stop','hinge_pin','pin_clip','rounded_locator','connector_locator','switch','op1_wire']}
    result={}
    for position,pose in [('rest',rest),('middle',mid),('click',down)]:
        paddle=sc.at('cap',pose=pose)
        contact=sc.at('plunger',pose=pose)
        for side in (-1.,1.):
            @lru_cache(maxsize=16)
            def yaw(t):
                return paddle.transform(tilt(axis,0,side*t))
            def first(name,part):
                # Probe for the first crossing before refining its location.
                # A contact may disappear again as the overtravel increases.
                lo=0.
                assert overlap(yaw(lo),part)<=1e-5,(position,name)
                for step in range(1,14):
                    hi=step/5.
                    if overlap(yaw(hi),part)>1e-5:
                        break
                    lo=hi
                else:
                    return None
                for _ in range(12):
                    swing=(lo+hi)*.5
                    if overlap(yaw(swing),part)>1e-5:hi=swing
                    else:lo=swing
                return round(hi,5)
            row={k:first(k,s) for k,s in targets.items()}
            a,k=min((v,k) for k,v in row.items() if v is not None)
            m=yaw(a)
            result[position+('_left' if side<0 else '_right')]=dict(first=k,limits_deg=row,
                    gaps_mm={k:gap(m,w) for k,w in targets.items()},
                    plunger_gap_mm=gap(m,contact),interference_bounds_mm=list(np.round((yaw(a+.001)^targets[k]).bounding_box(),3)))
            yaw.cache_clear()
            print(position,side,k,a,flush=True)
    return result


if __name__=='__main__':
    results=dict(key_modules_sha256=key_digest(read(GUIDE)),physical_fit_verified=False,
                 probe_step_deg=.2,probe_limit_deg=2.6,contacts=measure())
    (OUT/'yaw.json').write_text(json.dumps(results,indent=2,allow_nan=False)+'\n')
