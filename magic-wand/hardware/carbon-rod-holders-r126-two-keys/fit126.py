"""Independent assembly checks on exported meshes and sampled viewer movements."""
import numpy as np
from design126 import OUT, GUIDE, PRIOR, EYES, CLOSE, SHIFT, Scene, box, sha, read, save
from guide126 import MOVING, STROKE


def inspect():
    centre=Scene(GUIDE,'dfr')
    outer=Scene(GUIDE,'key')
    before=Scene(PRIOR,'pin_hinge')
    ref=before.at('carrier')
    fixed={k:centre.at(k,-1) for k in ('carrier','board','op1_mask','op1_tails','op1_barrels',
           'switch','housing','sockets','plug','rounded_locator','connector_locator',
           'guide_front','guide_rear','terminals','op1_wire')}
    body=fixed['carrier']
    moving={k:centre.at(k,-1) for k in MOVING}
    assert abs(moving['cap'].min_gap(centre.at('plunger',-1),1.))<.001
    for i,dx in SHIFT.items():
        for name in [f'switch_{i}',f'socket_{i}']:
            fixed[name]=outer.at(name,-1)
        x=dx+(-21 if i==0 else 21)
        fixed[f'keycap_{i}']=cap(x)
    fixed.update(battery=outer.at('battery',-1),gate=outer.at('gate',-1),rod=before.at('rod'))
    wire_gap=seated_lead(centre,[body,fixed['battery'],fixed['rod'],fixed['gate']])
    met=read(GUIDE)
    assert all(sha(OUT/p)==h for p,h in met['sources']['meshes_sha256'].items())
    check={}
    for k,p in moving.items():
        for name,obstacle in fixed.items():
            if p.min_gap(obstacle,2.2)>=2.19:
                continue
            clear=min([p.translate((0,0,-t)).min_gap(obstacle,3.) for t in np.linspace(0,CLOSE,7)])
            check[k+' / '+name]=round(clear,4)
            assert clear>.08,(k,name,clear)
    for key in ('guide_front','guide_rear'):
        assert fixed[key].min_gap(moving['sensor'],1.)>.17
    for k in MOVING:
        samples=centre.mod['steps'][-1]['samples']
        assert samples[0][k]==samples[-1][k]
        assert abs(samples[0][k][11]-samples[30][k][11]-STROKE)<.0001
    # Nominal motion including a small lateral error at the shoe. The
    # switch case and plunger are separate references in the OP1 assembly.
    skew=min(moving['cap'].translate((dx,dy,-CLOSE)).min_gap(obstacle,1.)
             for dx,dy in ((.1,0),(-.1,0),(0,.1),(0,-.1))
             for obstacle in [fixed[k] for k in ['switch','connector_locator','carrier']])
    assert skew>.02,skew
    route=routes(centre,outer,fixed,moving)
    gap=cell_check(outer,fixed)
    res=dict(guide=sha(GUIDE),physical_fit_verified=False,stroke_mm=STROKE,tested_mm=CLOSE,
             op1_path_mm3=op1_entry(centre),seated_op1_lead_mm=wire_gap,nominal_min_mm=check,side_error_clearance_mm=round(skew,4),
             slide_clearance_mm=gap,entry_mm3=route,carrier=profile(body),baseline=profile(ref),
             direct_thumb_gap_mm=thumb_reach(moving['electrode'],fixed))
    print(res,flush=True)
    save(OUT/'fit.json',res)


def op1_entry(scene):
    # Test the same interpolated wire as the viewer, including the turn
    # above the deck and the slack fed back through the hole.
    from design126 import M,mf,r108
    from spring_view87 import TRIANGLE
    holder=scene.part('carrier')
    plug=scene.part('plug')
    rows={}
    for step in scene.mod['steps'][:5]:
        s=step['samples']
        key=next(iter(s[0]['morphs']))
        data=scene.mod['actors'][key]
        def xyz(k):
            return np.frombuffer((scene.path.parent/data[k]).read_bytes()[84:],dtype=TRIANGLE)['vertices'].reshape(-1,3).astype(float)
        a,b=xyz('file'),xyz('morphFile')
        def lead(t):
            if t==0:return scene.part(key)
            if t==1:return r108.load(scene.path.parent/data['morphFile'])
            v,i=np.unique(a*(1-t)+b*t,axis=0,return_inverse=True)
            item=M(mf.Mesh(v.astype(np.float32),i.reshape(-1,3).astype(np.uint32)))
            assert item.status()==mf.Error.NoError
            return item
        for name in ('plug',key):
            peak=0.
            for f in s:
                item=plug if name=='plug' else lead(f['morphs'][key])
                target=item.transform(np.array(f[name]).reshape(3,4))
                peak=max(peak,(holder^target).volume())
            rows[step['title']+' / '+name]=round(peak,6)
            assert peak<.0001,(name,step['title'],peak)
    return rows


def seated_lead(scene,targets):
    from design126 import r108
    sample=scene.mod['steps'][-1]['samples'][-1]
    assert sample['morphs']['op1_wire']==1
    lead=r108.load(scene.path.parent/scene.mod['actors']['op1_wire']['morphFile'])
    lead=lead.transform(np.array(sample['op1_wire']).reshape(3,4))
    gaps=[round(lead.min_gap(target,4.),4) for target in targets]
    print('Seated lead',gaps,flush=True)
    assert min(gaps)>.14,gaps
    return gaps


def routes(centre,outer,fixed,moving,entry=True):
    route={}
    ref=Scene(PRIOR,'key')
    for k,step in [('socket_2',1),('socket_0',2),('switch_0',4),('switch_2',4)]:
        prior=ref.mod['steps'][5 if step==4 else step]['samples']
        ceiling=max((ref.at(k,pose=f)^ref.part('carrier')).volume() for f in prior)
        obstacles={name:fixed[name] for name in ('carrier','plug','board','connector_locator','rounded_locator','switch')}
        obstacles.update(moving)
        for other,b in obstacles.items():
            poses=outer.mod['steps'][step]['samples']
            hits=[(outer.at(k,pose=p)^b).volume() for p in poses if k in p]
            if hits and max(hits)>.0001:
                route[k+' / '+other]=round(max(hits),5)
                print(k,other,max(hits),ceiling,flush=True)
                assert other=='carrier' and max(hits)<ceiling+.0001,(k,other,ceiling)
    if not entry:
        return route
    for step in centre.mod['steps'][8:-1]:
        for k in MOVING:
            pseq=[f for f in step['samples'] if k in f]
            if not pseq or pseq[0][k]==pseq[-1][k]:
                continue
            for name in ('switch','carrier','connector_locator','board','plug','op1_tails'):
                peak=max((centre.at(k,pose=f)^fixed[name]).volume() for f in pseq)
                assert peak<.0001,(k,name,peak)
    return route


def cell_check(outer,fixed):
    cell=fixed['battery']
    assert cell.min_gap(fixed['gate'],2.)>.4
    u=np.array(cell.bounding_box()).reshape(2,3)
    assert np.allclose(u[1]-u[0],[27,11.8,3.9],atol=.001)
    step=next(s for s in outer.mod['steps'] if s['title']=='Slide in the battery')
    g=min(outer.at('battery',pose=p).min_gap(fixed['carrier'],1.) for p in step['samples'])
    assert g>.21,g
    return round(g,4)


def cap(x):
    # Full swept volume of a pressed key including 0.6 mm side lean.
    return box((x-8.9,-9.35,14.47),(x+8.9,9.35,20.97))


def thumb_reach(electrode,fixed):
    out={}
    for y in [0.,-3.82]:
        a=electrode^box((-30,y-.005,15.),(30,y+.005,25.))
        lo,hi=a.bounding_box()[0::3]
        l=fixed['keycap_0'].bounding_box()[3]-.6
        r=fixed['keycap_2'].bounding_box()[0]+.6
        out[str(y)]=[round(lo-l,3),round(r-hi,3)]
    return out


def profile(p):
    bounds=np.array(p.bounding_box()).reshape(2,3)
    return dict(volume_mm3=round(p.volume(),3),size_mm=np.round(bounds[1]-bounds[0],3).tolist())


if __name__=='__main__':
    inspect()
