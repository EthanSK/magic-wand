"""Fit the exported solids along the actual guard, socket and press paths."""
from design148 import (OUT,GUIDE,PRIOR,DONOR,PART,GUARDS,read,sha,hinge,box,PAIR,r108,
                       M,mf,np,json,upper,lower,LOWER,LAND,UX,UY,SEAT,stl_vertices)
from functools import lru_cache
from copy import deepcopy
import fit146 as motion


def peel(extra):
    # Conservative planar lever from the catch to the far edge of a peg.
    # Rigid parts, no credit for friction or the lower pocket side walls.
    span=7.1
    slack=.18+extra
    lo,hi=0.,.24
    for _ in range(48):
        t=(lo+hi)/2
        if ((span+slack)*np.cos(t)-4.16*np.sin(t)>=span and
                4.16/np.cos(t)+span*np.tan(t)<=4.48+extra):
            lo=t
        else:
            hi=t
    drop=(span+slack)*np.cos(lo)-2.08*np.sin(lo)-span
    lost=drop+(UY-LOWER[0][1]+1.1)*np.sin(lo)+2.76*(1-np.cos(lo))
    return dict(angle_deg=round(np.degrees(lo),3),remaining_tip_mm=round(2.36-lost,3))


def check():
    doc=read(GUIDE)
    assert not doc['physical_fit_verified']
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    for path,digest in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/path)==digest
    motion.OUT=OUT
    mods=doc['modules']
    frame=r108.load(PART)
    old=r108.load(DONOR)
    mask=PAIR(box((10.,-10.,-7.),(33.,25.1,14.5)))
    frame_local=frame^mask
    net=frame.volume()-old.volume()
    assert abs(net-(frame_local.volume()-(old^mask).volume()))<.002
    parts=dict(motion.assembly(mods['press'],mods['press']['steps'][0]['samples'][0]))
    assert len([k for k in parts if k.startswith('guard_')])==2
    mass=1.27e-3*(net+sum(parts[k].volume() for k in GUARDS))
    result=dict(guide=sha(GUIDE),locked=hinge(GUIDE),physical_fit_verified=False,
                extra_solid_PETG_g=round(mass,3),play={str(e):peel(e) for e in [0,.05,.10,.15,.2]},
                insertion={},sockets={},press={})
    assert 0<mass<1.25 and result['play']['0.1']['remaining_tip_mm']>.25
    print('mass and play',mass,result['play'],flush=True)
    # Check unflexed overlap, fitted bearing faces and the exact deflected STL at
    # every spacing. Only the leaf bends, to a maximum set by its opposing land.
    steps=mods['finger_rest']['steps']
    for key in GUARDS:
        p=parts[key]
        assert len(p.decompose())==len(frame.decompose())==1
        mesh=p.to_mesh()
        raw=np.array(mesh.vert_properties[:,:3])
        from design148 import flex
        target=flex(raw)
        a=mods['finger_rest']['actors'][key]
        assert np.allclose(flex(stl_vertices(OUT/a['file'])),
                           a['morphGeometries'][0]['vertices'],atol=.00001)
        sign=1 if key.endswith('right') else -1
        region=box((10,-9,-1),(31,24,14))
        fixed=frame_local^(region if sign==1 else region.mirror((1,0,0)))
        stop=(p.translate((0,0,-.55))^fixed).volume()
        assert stop>.30,stop
        memo={}
        peak=0.
        for f in [steps[1]['samples'][0],*steps[-1]['samples']]:
            u=f['morphs'][key]
            if u not in memo:
                w=M(mf.Mesh(np.asarray(raw+(target-raw)*u,np.float32),np.asarray(mesh.tri_verts,np.uint32)))
                assert w.status()==mf.Error.NoError and len(w.decompose())==1
                memo[u]=w
            q=memo[u].translate((0.,0.,f[key][11]))
            area=(fixed^q).volume()
            peak=max(area,peak)
            assert area<.0001,(key,u,f[key][11],area,(fixed^q).bounding_box())
        gaps={}
        for n,b in parts.items():
            if n in ('carrier',*GUARDS):continue
            if motion.distance(motion.bound(p),motion.bound(b))>=1. and not n.startswith(('lead','socket','op1_wire')):continue
            if (p.project().offset(1.,circular_segments=24)^b.project()).area()<.00001:continue
            closest=min(p.translate((0.,0.,-j*.20)).min_gap(b,1.) for j in range(66))
            assert closest>.21,(key,n,closest)
            gaps[n]=round(closest,4)
        result['insertion'][key]=dict(unreleased_catch_overlap_mm3=round(stop,4),
                                   poses=len(steps[-1]['samples']),swept_gap_capped_mm=gaps)
        print(key,result['insertion'][key],flush=True)
    # Each socket can approach vertically while both guards are off.
    # Move the solder beads with it as well. Fit the switch afterwards.
    for index in ('0','2'):
        k='socket_'+index
        things=[parts[k]]+[b for n,b in parts.items() if n.startswith('solder_'+index)]
        socket=M.batch_boolean(things,mf.OpType.Add)
        start=motion.bound(socket)[0]
        original=old ^ box((start[0]-.5,1.,6.),(start[0]+17.,10.,10.))
        peak=0
        for f in motion.samples(mods['key'])[:93]:
            dz=f[k][-1]-9.92
            q=socket.translate((0.,0.,dz))
            if dz < -1.51:
                assert (q^frame_local).volume()<.00001
                continue
            # The working collar fit has slight designed overlap.
            # Do not change either the point of entry or the pressure.
            v=(q^frame_local).volume()
            prior=(q^original).volume()
            assert abs(v-prior)<.0001,(k,dz,v,prior)
            peak=max(peak,v)
            assert v<.05,(k,dz,v,(q^frame_local).bounding_box())
        result['sockets'][k]=dict(max_overlap_mm3=round(peak,7),vertical_travel_mm=9.)
    # The motion checker follows the actual carrier frame in each module.
    # Test the new stock separately from the original switch pin interference.
    solids=[upper()[0],*[lower(x,y,i)[0] for i,(x,y) in enumerate(LOWER)]]
    added=PAIR(M.compose(solids))
    fixed={k:v for k,v in parts.items() if k not in GUARDS}
    altered=deepcopy(mods)
    for mod in altered.values():
        for role in list(mod['actors']):
            if role.endswith(tuple(GUARDS)):del mod['actors'][role]
    for k,b in fixed.items():
        if k!='carrier':assert (b^added).volume()<.0001, k
    result['motion']=motion.mechanical_motion(altered,{},added)
    # With both guards fully home, sweep the whole underside as well as
    # the seats. Only include the installed position of the previously
    # fitted sockets here. Their unobstructed entry is checked above.
    altered['key']['steps']=altered['key']['steps'][-1:]
    result['fitted_guards']=motion.mechanical_motion(altered,{},parts['guard_left']+parts['guard_right'])
    result['wire_route']=motion.load_paths(mods['wire_clips'],{'guard_seats':added})
    (OUT/'fit.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    check()
