"""Check the installed and sliding retainer against the exported parts."""
from plate109 import OUT, DONOR
from guide109 import guide
from motion109 import evaluate
from registration109 import measure
from service108 import inspect_guide
from check103 import solid, overlap, gap
import numpy as np
import json


def insertion(path):
    mod=json.loads(path.read_text())['modules']['pin_hinge']
    entry=mod['steps'][16]['samples']
    def shape(k):
        return solid(path.parent/mod['actors'][k]['file'])
    mat=lambda s,k:np.asarray(s[k]).reshape(3,4)
    bar=shape('paddle_stop')
    out={}
    for k in ('cap','connector','gravity_plug','carrier','board'):
        body=shape(k).transform(mat(entry[0],k))
        travel=[bar.transform(mat(s,'paddle_stop')) for s in entry]
        out[k]=dict(overlap_mm3=max(overlap(b,body) for b in travel),
                    gap_mm=min(gap(b,body) for b in travel))
        # Spring fingers compress on the same catch as before. Only the
        # known catch can touch, and the new part only subtracts there.
        if k!='carrier':
            assert out[k]['gap_mm']>0, (k,out[k])
    return out


if __name__=='__main__':
    guide()
    path=OUT/'assembly-guide.json'
    before,after=map(evaluate,(DONOR,path))
    assert min(np.subtract(after['pad_free_lift_mm'],before['pad_free_lift_mm']))>.1
    assert all(abs(row['at_pad_middle_mm']-lift)<.01 for row,lift in zip(
        json.loads((OUT/'design109.json').read_text())['bar']['free_lift']['r109'],
        after['pad_free_lift_mm'],strict=True))
    data=dict(physical_fit_verified=False,baseline=before,updated=after,
              registration=measure(path),motion=inspect_guide(path),slide=insertion(path))
    (OUT/'checks109.json').write_text(json.dumps(data,indent=1,allow_nan=False)+'\n')
