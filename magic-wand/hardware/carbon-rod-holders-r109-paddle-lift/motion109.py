"""Check the actual exported touch parts in the new and previous guides."""
from pathlib import Path
from hashlib import sha256
import math
import json
import sys
import numpy as np
from plate109 import DONOR, OUT
from check103 import d, solid, gap, overlap
from motion104 import scan, box


def evaluate(guide):
    module=json.loads(guide.read_text())['modules']['pin_hinge']
    end=module['steps'][16]['samples'][-1]
    def installed(name):
        path=guide.parent/module['actors'][name]['file']
        return solid(path).transform(np.asarray(end[name]).reshape(3,4))
    paddle,holder,bar,clip,pin,connector=map(installed,
        ['cap','carrier','paddle_stop','pin_clip','hinge_pin','connector'])
    assert all(len(shape.decompose())==1 for shape in (paddle,holder,bar,clip,pin))
    assert max(overlap(clip,x) for x in (pin,paddle,holder))<.001
    limits=[]
    for sign in [-1,1]:
        lo,hi=0,1.
        assert overlap(holder,bar.translate([0,0,sign*hi]))>.001
        for _ in range(12):
            mid=(lo+hi)/2
            if overlap(holder,bar.translate([0,0,sign*mid]))>1e-5:
                hi=mid
            else:
                lo=mid
        limits.append(sign*round(lo,4))
    report=scan(paddle,holder,bar,limits,guide.parents[1].name)
    report['guide_sha256']=sha256(guide.read_bytes()).hexdigest()
    m=report['min_clearances_mm']
    assert min(m[k] for k in m if k not in ('contact_overlap_mm3','plunger_gap'))>0
    assert max(row['contact_overlap_mm3'] for row in report['samples'])<.002
    assert report['maximum_plunger_gap_mm']<.01
    turn=d.base.rotate
    lift=report['pad_free_lift_mm']
    assert .4<min(lift)<=max(lift)<2.5
    angles=[math.degrees(math.asin(v/33.929)) for v in lift]
    report['up_deg']=angles
    # Opposite limits: click to first contact with the anti-lift stop.
    # Check all intervening moving parts, including the new clip.
    for dz,angle in zip(limits,angles):
        beam=bar.translate([0,0,dz])
        gaps={}
        for name,part,other in [('clip_holder',clip,holder),('paddle_holder',paddle,holder),
                                ('paddle_pin',paddle,pin),('plug_stop',connector,beam),
                                ('clip_pin',clip,pin)]:
            gaps[name]=min(gap(turn(part,float(a)),other) for a in np.linspace(-angle,1.011,19))
        assert min(gaps.values())>0,gaps
        report.setdefault('min_sweep_mm',[]).append(gaps)
    return report


if __name__=='__main__':
    baseline=evaluate(DONOR)
    current=evaluate(OUT/'assembly-guide.json')
    assert min(np.subtract(current['pad_free_lift_mm'],baseline['pad_free_lift_mm']))>.1
    (OUT/'motion.json').write_text(json.dumps(dict(physical_fit_verified=False,
        baseline=baseline,updated=current),indent=1,allow_nan=False)+'\n')
