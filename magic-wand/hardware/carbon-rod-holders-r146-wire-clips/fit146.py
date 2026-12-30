"""Reopen R146, measure the paths from that guide and check the combined fit.

All dimensions are in mm. Use the project's guarded CAD runner. This check
covers geometry, not flex life, friction, the actual solder beads or insulation.
"""
from functools import lru_cache
import itertools
import json
import numpy as np
from clips146 import NEW, OUT, DONOR, PART, PRIOR, M, mf, r108, H
from guide146 import read, sha, long_hinge
from leads146 import bend, cable

TRIANGLE = np.dtype([('normal','<f4',3), ('xyz','<f4',(3,3)), ('attrib','<u2')])
CORNERS = np.array(list(itertools.product([0,1],repeat=3)))
TOL = .0001


@lru_cache(maxsize=110)
def load(rel):
    return r108.load(OUT/rel)


def placed(shape, pose):
    return shape.transform(np.reshape(pose,(3,4)))


def bound(shape):
    return np.asarray(shape.bounding_box()).reshape(2,3)


def distance(a,b):
    return np.maximum(np.maximum(b[0]-a[1],a[0]-b[1]),0.).max()


def transformed(a,pose):
    p = np.reshape(pose,(3,4))
    half = .5*np.abs(p[:,:3])@(a[1]-a[0])
    c = p[:,:3]@a.mean(0)+p[:,3]
    return np.vstack((c-half,c+half))


def assembly(mod, pose, exclude=()):
    for k,a in mod['actors'].items():
        if k not in pose or k in exclude or not a.get('file'):
            continue
        file = a['morphFile'] if pose.get('morphs',{}).get(k)==1 and a.get('morphFile') else a['file']
        yield k, placed(load(file),pose[k])


def closest(log, key, gap):
    if gap < log.get(key, np.inf):
        log[key] = round(float(gap),5)


def position_checks(mods, delta):
    press = mods['press']
    pose = press['steps'][0]['samples'][0]
    fitted = dict(assembly(press, pose))
    rod = load(mods['key']['actors']['rod']['file'])
    # The purchased, hollow, 500 mm tube. Fit through the actual axis.
    assert np.allclose(bound(rod)[1]-bound(rod)[0],[8.,500.,8.],atol=.03)
    fitted['rod'] = rod
    log = {}
    for k,s in fitted.items():
        if k=='carrier':
            continue
        gap = delta.min_gap(s,20.)
        assert gap>.2, (k,gap)
        closest(log,k,gap)
    leads = {k:v for k,v in fitted.items() if k.startswith('lead_')}
    gap = {}
    assert len(leads) == 4
    for k,w in leads.items():
        joint = k.replace('lead_', 'solder_')
        socket = 'socket_'+k[5]
        for j in (w, fitted[socket]):
            assert (fitted[joint]^j).volume() > .001, (joint, (fitted[joint]^j).volume())
        for name,t in fitted.items():
            if name not in (k,joint):
                closest(gap,name,w.min_gap(t,5.))
            if name not in (joint,k,socket):
                assert fitted[joint].min_gap(t,1.)>.12,(joint,name)
        # Oversize example fillet envelope around each contact, independent
        # of the visible joint, following the socket right through insertion.
        x,y,z = bound(fitted[joint]).mean(0)
        envelope = M.cube((3.,3.28,2.9)).translate((x-1.5,y-1.64,z-1.67))
        assert (envelope^delta).volume()<TOL
    assert min(gap.values())>.1, gap
    print('New plastic',sorted(log.items(),key=lambda s:s[1])[:5])
    print('Fitted leads',sorted(gap.items(),key=lambda s:s[1])[:9])
    return fitted, dict(added_material_clearance_capped_at_20=log, wire_clearance_capped_at_5=gap)


def samples(m):
    return [sample for step in m['steps'] for sample in step['samples']]


def read_leads(m):
    """Reconstruct each distinct loading pose from the same vertices the viewer uses."""
    moving = [k for k in m['actors'] if k.startswith('lead_')]
    assert len(moving)==4
    meshes = {}
    for k in moving:
        item = m['actors'][k]
        mesh = np.array([g['vertices'] for g in [item['geometry'], *item['morphGeometries']]])
        meshes[k] = mesh.reshape(len(mesh),-1,10,3)
    seen = set()
    for f in samples(m):
        signature = tuple(tuple(f.get('morphs',{}).get(k, [0.]*(len(meshes[k])-1))) for k in moving)
        if signature in seen:
            continue
        seen.add(signature)
        lines = {}
        for k,weights in zip(moving, signature):
            profile = np.einsum('i,ijkl->jkl', [1.-sum(weights),*weights], meshes[k])
            line = profile.mean(1)
            radius = np.linalg.norm(profile-line[:,None,:],axis=2)
            assert radius.min()>.375 and radius.max()<.401
            assert np.allclose(f[k],f['carrier'])
            lines[k] = line
        yield lines


def load_paths(m, fixed):
    """Measure interpolated 3D wire sections from the independent viewer.

    Sweep the illustrated path again with 0.90 jackets, allowing a further
    0.05 radius for dimensional variation. Check both mirrored and handed
    features. The routed white plug cable on the right is important here.
    """
    static = {k:v for k,v in fixed.items() if not k.startswith('lead_')}
    log, lengths, total = {}, {}, 0
    for lines in read_leads(m):
        total += 1
        items = {}
        for k,line in lines.items():
            lengths.setdefault(k,[]).append(float(np.linalg.norm(np.diff(line,axis=0),axis=1).sum()))
            closest(log, 'minimum_bend_radius',bend(line)[0])
            w = cable(line, diameter=.9, n=20)
            bw = bound(w)
            for name,s in static.items():
                if name==k.replace("lead_","solder_") or distance(bw,bound(s))>=1.:
                    continue
                gap = w.min_gap(s,1.)
                closest(log,name,gap)
                assert gap>.075,(k,name,gap,total)
            for prev,s in items.items():
                if distance(bw,bound(s))<1.:
                    closest(log,'between_leads',w.min_gap(s,1.))
            items[k]=w
    assert total>=61 and log['minimum_bend_radius']>1.95 and log['between_leads']>.08,log
    assert max(np.ptp(v) for v in lengths.values())<.55
    print('Wire motion',total,log)
    return dict(sample_count=len(samples(m)), distinct_states=total, jacket_mm=.9,
                loose_slack_for_interpolation_mm=round(max(float(np.ptp(v)) for v in lengths.values()),4),
                minimum_gap_mm=log)


def escape(fitted):
    # A direct pull away from the deck or towards either mouth encounters
    # a wall. The staggered route, not insulation squeeze, provides capture.
    frame = fitted['carrier']
    results = {}
    for name,wire in fitted.items():
        if not name.startswith('lead_'):
            continue
        short = wire ^ M.cube((38,17,9)).translate((-19,25,1))
        hits=[]
        for vector in ((0,0,-1.), (1.,0,0), (-1.,0,0)):
            for distance_mm in np.arange(.05,2.01,.05):
                if (short.translate(np.asarray(vector)*distance_mm)^frame).volume()>.0001:
                    hits.append(round(float(distance_mm),3))
                    break
        assert len(hits)==3 and min(hits)>.1 and max(hits)<=1.6, (name,hits)
        results[name]=hits
    return results


def run():
    doc = read(NEW)
    assert not doc['physical_fit_verified']
    for path, digest in doc['sources']['meshes_sha256'].items():
        assert digest==sha(OUT/path)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    before, after = r108.load(DONOR), load(PART.name)
    # Re-tessellating a boolean leaves zero-thickness coplanar slivers
    # on remote, unchanged surfaces. Bound the difference to the new
    # features after checking the entire remainder independently.
    region = M.cube((5.8,15.56,4.5)).translate((8.03,25.82,4.))
    region += region.mirror((1,0,0))
    left, right = before ^ region, after ^ region
    delta = (after-before) ^ region
    # The remote surfaces are coincident. A full coincident Boolean
    # reports a spurious *negative* remainder from both directions.
    # Integrate the two solids independently and prove the local volume.
    assert abs((after.volume()-before.volume())-(right.volume()-left.volume()))<.001
    assert abs(after.volume()-before.volume()-delta.volume())<.001
    assert abs(((before-after)^region).volume())<.001 and len(after.decompose())==1
    assert delta.volume()<200. and after.status()==mf.Error.NoError
    mods = doc['modules']
    fixed, fit = position_checks(mods,delta)
    results = dict(guide=sha(NEW),locked=long_hinge(NEW), physical_fit_verified=False,
                   added_volume_mm3=round(delta.volume(),4), fixed=fit,
                   pull_test_down_right_left_mm=escape(fixed),
                   loading=load_paths(mods['wire_clips'],fixed))
    return doc, fixed, delta, results


def corners(vertices):
    return np.vstack((vertices.min(0),vertices.max(0)))


@lru_cache(maxsize=155)
def triangles(file):
    data = np.frombuffer((OUT/file).read_bytes()[84:],dtype=TRIANGLE)
    return data['xyz'].reshape(-1,3).astype(float)


@lru_cache(maxsize=155)
def envelope(file):
    return corners(triangles(file))


def as_matrix(pose):
    return np.vstack((np.reshape(pose,(3,4)), [0.,0.,0.,1.]))


def mechanical_motion(mods, fixed, delta):
    # The rest of the mechanism is the unmodified, signed parent. Test every
    # new feature against every relevant moving part, in carrier coordinates.
    target = {'clips':delta}
    target.update({k:v for k,v in fixed.items() if k.startswith(('lead_', 'solder_'))})
    bounds = {k:bound(s) for k,s in target.items()}
    results = {}
    for name in ('dfr','key','battery','press','keyboard'):
        view = mods[name]
        keyboard = name=='keyboard'
        root = 'keys_carrier' if keyboard else 'carrier'
        tested, gaps, poses, frames = set(), {}, {}, 0
        for step in view['steps']:
            for f in step['samples']:
                if root not in f:
                    continue
                frames += 1
                inv = np.linalg.inv(as_matrix(f[root]))
                for k,a in view['actors'].items():
                    if k not in f or k==root or k.startswith(('solder_','lead_')):
                        continue
                    # The entire fitted head rotates as one body on the
                    # keyboard. Internal clearances are covered by press.
                    if keyboard and k.startswith('keys_'):
                        if k in ('keys_socket_0','keys_socket_2'):
                            assert np.allclose(inv@as_matrix(f[k]),
                                as_matrix(mods['press']['steps'][0]['samples'][0][k[5:]]),atol=.004)
                        continue
                    matrix = (inv@as_matrix(f[k]))[:3]
                    t = f.get('morphs',{}).get(k,0.)
                    identity = (k, tuple(np.round(matrix.flat,6)), str(t), 'lead_0_signal' in f)
                    if identity in tested:
                        continue
                    tested.add(identity)
                    poses[k] = poses.get(k,0)+1
                    file = a.get('file')
                    box = envelope(file) if file else corners(np.array(a['geometry']['vertices']))
                    if a.get('morphFile'):
                        b = envelope(a['morphFile'])
                        box = (1.-t)*box+t*b
                    if a.get('morphGeometries'):
                        # These shapes are all far from the new head. Use
                        # the convex hull of ALL flexible jaw positions.
                        box = corners(np.vstack([box,*[corners(np.asarray(g['vertices']))
                                                      for g in a['morphGeometries']]]))
                    world = transformed(box,matrix)
                    for label,q in target.items():
                        if label!='clips':
                            if name=='dfr' or (name=='key' and 'lead_0_signal' not in f):
                                continue
                            if label.startswith('solder_') and k=='socket_'+label[7]:
                                continue
                        d = distance(bounds[label],world)
                        if d>.55:
                            closest(gaps,k,min(5.,d))
                            continue
                        assert file and not a.get('morphGeometries'), (k,d)
                        solid = load(file)
                        if a.get('morphFile') and t>0:
                            if t==1:
                                solid=load(a['morphFile'])
                            else:
                                p0,p1=triangles(file),triangles(a['morphFile'])
                                xyz,i=np.unique(p0*(1-t)+p1*t,axis=0,return_inverse=True)
                                solid=M(mf.Mesh(xyz.astype(np.float32),i.reshape(-1,3).astype(np.uint32)))
                                assert solid.status()==mf.Error.NoError
                        gap = placed(solid,matrix).min_gap(q,1.)
                        assert gap>.09,(name,step['title'],k,label,gap,frames)
                        closest(gaps,k,gap)
        print(name, frames, 'frames', sorted(gaps.items(),key=lambda p:p[1])[:4],flush=True)
        results[name]=dict(frames=frames,distinct_poses=poses,lower_bounds_mm_capped_at_5=gaps)
    return results


if __name__=='__main__':
    doc,fixed,delta,results=run()
    print('Pass',results['pull_test_down_right_left_mm'])
    results['motion']=mechanical_motion(doc['modules'],fixed,delta)
    (OUT/'fit.json').write_text(json.dumps(results, indent=2, allow_nan=False)+'\n')
