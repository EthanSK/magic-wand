"""Use the actual printed bodies and fitted hardware in every assembly view."""
from plate110 import OUT,BASE,DONOR,NAMES
from guide108 import derive,digest
from guide109 import CATALOG
from pathlib import Path
import os
import json
import sys

LABEL='R110 · Touchpad, finger rests and hinge'
BOARD={'sensor','electrode','flat_electrode','connector','gravity_plug',
       'sensor_lead','post_bar','clip_left','clip_right'}


def adjust(doc, rise, shift):
    for key,view in doc['modules'].items():
        if 'carrier' not in view['actors']:
            continue
        view['status']=LABEL
        assert view['actors']['carrier']['file']=='key-carrier.stl'
        for step in view['steps']:
            for pose in step['samples']:
                for name,mat in pose.items():
                    if name.startswith(('switch_','socket_')):
                        mat[11]+=rise
                    elif name in BOARD:
                        # Apply the shift in the paddle's own axes even
                        # during the click and the big service opening.
                        cap=pose['cap']
                        for i in range(0,12,4):
                            mat[i+3]+=sum(cap[i+j]*d for j,d in enumerate(shift))
    return doc


def guide(rise, shift):
    doc=derive(DONOR,OUT,'R110',dict(carrier=OUT/'key-carrier.stl',
        cap=OUT/'models/Touch_Paddle-assembly.stl'),dict(keys=NAMES))
    adjust(doc,rise,shift)
    assert set(doc['modules']['pin_hinge']['actors'])>=BOARD
    for name in ('dfr','pin_hinge'):
        module=doc['modules'][name]
        assert module['actors']['cap']['file']=='models/Touch_Paddle-assembly.stl'
        for part in ('pin_clip','paddle_stop'):
            assert 'r109-paddle-lift' in module['actors'][part]['file']
        press=module['steps'][17]['samples']
        assert press[0]==press[-1]
        assert abs(press[0]['plunger'][11]-min(s['plunger'][11] for s in press)-.809)<.001
        assert all(p['paddle_stop']==press[0]['paddle_stop'] for p in press)
    (OUT/'assembly-guide.json').write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
def register():
    entry=dict(id='r110',label=LABEL,guide=os.path.relpath(OUT/'assembly-guide.json',CATALOG.parent),groupKeys=True)
    text=CATALOG.read_text()
    old=json.loads(text)
    if any(e['id']=='r110' for e in old['versions']):
        assert entry in old['versions']
        return
    assert old['current']=='r109'
    addition=json.dumps(entry,indent=2,ensure_ascii=False).replace('\n','\n    ')
    text=text.replace('"current": "r109"','"current": "r110"',1)
    text=text.replace('"versions": [','"versions": [\n    '+addition+',',1)
    assert json.loads(text)=={**old,'current':'r110','versions':[entry,*old['versions']]}
    CATALOG.write_text(text)



if __name__=='__main__':
    from plate110 import changes
    if sys.argv[1:]==['--register']:
        assert digest(OUT/'assembly-guide.json')==json.loads((OUT/'fit.json').read_text())['guide']
        register()
    else:
        guide(*changes())
