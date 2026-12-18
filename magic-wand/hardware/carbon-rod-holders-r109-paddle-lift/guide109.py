"""Integrate the reviewed parts into all of the existing key assembly views."""
import json
import os
from plate109 import DONOR, OUT, NAMES, REPLACEMENTS, BASE
from guide108 import derive, lift_samples, digest

LABEL='R109 · Hinge clip and paddle travel'
CATALOG=BASE.parent/'carbon-rod-holders/assembly/catalog.json'


def guide():
    ids={'Pin_Clip':'pin_clip','Touch_Paddle':'cap','Lift_Stop_Bar':'paddle_stop'}
    changes={ids[k]:v for k,v in REPLACEMENTS.items() if k in ids}
    doc=derive(DONOR,OUT,'R109',changes,dict(keys=NAMES))
    design=json.loads((OUT/'design109.json').read_text())
    for mesh,record in design['written'].items():
        assert digest(OUT/mesh)==record['sha256']
    # Show a little free upward movement WITH the bar, then press.
    # The larger service opening is only available once it has slid out.
    opened=doc['modules']['pin_hinge']['steps'][19]['samples']
    limit=design['bar']['free_lift']['r109'][0]['deg']
    for key in ('dfr','pin_hinge'):
        module=doc['modules'][key]
        module['status']=LABEL
        for actor,path in changes.items():
            assert module['actors'][actor]['file']==os.path.relpath(path,OUT)
        for step in module['steps']:
            if step['title']=='Press in the pin clip':
                step['caption']=step['caption'].replace('the other clip as a spare','two clips as spares')
            if step['title']=='Press and release the touch pad':
                rest=step['samples'][0]
                wiggle=lift_samples(opened,rest,-limit*.95)
                assert wiggle[0]==wiggle[-1]==rest
                step['samples']=wiggle[:-1:2]+step['samples']
    (OUT/'assembly-guide.json').write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')


def register():
    entry=dict(id='r109',label=LABEL,guide=os.path.relpath(OUT/'assembly-guide.json',CATALOG.parent),groupKeys=True)
    text=CATALOG.read_text()
    old=json.loads(text)
    if any(e['id']=='r109' for e in old['versions']):
        assert entry in old['versions']
        return
    assert old['current']=='r108'
    addition=json.dumps(entry,indent=2,ensure_ascii=False).replace('\n','\n    ')
    text=text.replace('"current": "r108"','"current": "r109"',1)
    text=text.replace('"versions": [','"versions": [\n    '+addition+',',1)
    assert json.loads(text)=={**old,'current':'r109','versions':[entry,*old['versions']]}
    CATALOG.write_text(text)


if __name__=='__main__':
    guide()
    register()
