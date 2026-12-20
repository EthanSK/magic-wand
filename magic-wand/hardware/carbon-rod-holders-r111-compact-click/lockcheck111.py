"""Reconstruct the actual mesh poses and rail flex used in the main assembly."""
from pathlib import Path
from functools import lru_cache
import json
import numpy as np
import trimesh
from check103 import mf, gap, overlap
from guide108 import digest

OUT = Path(__file__).resolve().parent/'exports'
GUIDE = OUT/'assembly-guide.json'


class Fitted:
    def __init__(self, guide=GUIDE):
        self.path=guide
        self.view=json.loads(guide.read_text())['modules']['xiao']
        self.parts=self.view['actors']
        self.seated=self.frames('Check the grip')[-1]

    def frames(self,title):
        row,=[s for s in self.view['steps'] if s['title']==title]
        return row['samples']

    @lru_cache(maxsize=64)
    def base(self, name):
        item=self.parts[name]
        if 'file' in item:
            m=trimesh.load_mesh(self.path.parent/item['file'],process=False)
            return np.asarray(m.vertices),np.asarray(m.faces)
        return np.asarray(item['geometry']['vertices']),np.asarray(item['geometry']['faces'])

    @lru_cache(maxsize=128)
    def form(self,name,weights):
        base,faces=self.base(name)
        points=base.copy().astype(float)
        if weights:
            for w,morph in zip(weights,self.parts[name]['morphGeometries'],strict=True):
                if w: points+=w*(np.asarray(morph['vertices'])-base)
        mesh=mf.Mesh(points.astype('f'),faces.astype('I'))
        mesh.merge()
        obj=mf.Manifold(mesh)
        assert obj.status()==mf.Error.NoError and obj.volume()>0,(name,weights,obj.status())
        return obj

    def at(self,name,pose=None):
        if pose is None:pose=self.seated
        weights=pose.get('morphs',{}).get(name,())
        return self.form(name,tuple(weights)).transform(np.asarray(pose[name]).reshape(3,4))


def distances(scene,title,name,neighbours):
    fixed={k:scene.at(k) for k in neighbours}
    result={k:dict(min_mm=5.,intersection_mm3=0.) for k in fixed}
    for pose in scene.frames(title):
        item=scene.at(name,pose)
        for k,s in fixed.items():
            assert pose[k]==scene.seated[k] and pose.get('morphs',{}).get(k)==scene.seated.get('morphs',{}).get(k)
            m=gap(item,s)
            result[k]['min_mm']=min(result[k]['min_mm'],m)
            if not m:
                result[k]['intersection_mm3']=max(result[k]['intersection_mm3'],overlap(item,s))
    return result


def verify(guide=GUIDE, *, revision_extras=None):
    s=Fitted(guide)
    old=Fitted(OUT.parents[1]/'carbon-rod-holders-r110-level-keys/exports/assembly-guide.json')
    holder=s.at('holder')
    previous=old.at('holder')
    # Check the only added material is behind the original clip channels.
    extra=holder-previous
    assert abs((previous-holder).volume())<.001
    if revision_extras is None:
        assert extra.bounding_box()[4]<-4.999 and 90<extra.volume()<102
    else:
        revision_extras(holder,extra)
    assert s.frames('Slide the clip back')==s.frames('Slide towards the USB port')[::-1]
    wires=['top_wiring','battery_wiring','battery_branch_1','battery_branch_2']
    board=[k for k in s.parts if k.startswith('board')]
    assert s.frames('Slide towards the USB port')==old.frames('Slide towards the USB port')
    # The insertion sequence uses the spring faces shown in the viewer.
    result={'guide':digest(guide),'physical_fit_verified':False,'extra_volume_mm3':round(float(extra.volume()),4)}
    for action in ['Bring the clip down over the wires','Slide towards the USB port']:
        tests=distances(s,action,'keeper',['holder',*board,*wires])
        print(action,tests,flush=True)
        assert max(v['intersection_mm3'] for v in tests.values())<.0001
        result[action]=tests
    for name in [*wires,*board,'rod','keeper']:
        assert overlap(extra,s.at(name))<.0001,name
    # Compare against the original fitted assembly, including below-board
    # lead geometry, while lowering the board past the projecting shoulders.
    approach=s.frames('Lay In the Board')
    assert approach==old.frames('Lay In the Board')
    worst={}
    for pose in approach:
        for name in [*wires,*board]:
            item=s.at(name,pose)
            if item.bounding_box()[1]>extra.bounding_box()[4]:continue
            worst[name]=max(worst.get(name,0.),overlap(extra,item))
    assert max(worst.values(),default=0)<.0001,worst
    result['board_install_overlap_mm3']=worst
    for side in ('left','right'):
        tag='lock_'+side
        action='Fit the '+side+' peg'
        assert s.frames('Remove the '+side+' peg')==s.frames(action)[::-1]
        tests=distances(s,action,tag,['holder','keeper',*board,*wires,'rod'])
        print(action,tests,flush=True)
        assert max(v['intersection_mm3'] for v in tests.values())<.0001
        assert min(tests[n]['min_mm'] for n in board+wires)>2.5
        assert tests['keeper']['min_mm']>.10
        seated=s.at(tag)
        end=s.at('keeper')
        def blocked(offset):
            return overlap(end.translate((0,-offset,0)),seated)>.00001
        lo,hi=0.,.5
        assert not blocked(lo) and blocked(hi)
        for _ in range(14):
            mid=(lo+hi)/2
            if blocked(mid):hi=mid
            else:lo=mid
        assert .10<hi<.22
        result[tag]={'path':tests,'travel_before_stop_mm':round(hi,5)}
    return result


if __name__=='__main__':
    result=verify()
    (OUT/'lock-fit.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
