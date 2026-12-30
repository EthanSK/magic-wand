"""Check the four wire hooks against the deposited paths, including cleanup.

Use the viewer's actual poses, not a straight line between two ideal centres.
All coordinates are in the fitted carrier. At the bed end the first three
layers of the carrier pad are removable. They must be off before assembly.
"""
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import label
from clips146 import NEW, INNER, WIDTH, STATIONS, DECK, HEIGHT, LIP, WALL
from fit146 import read, read_leads
from leads146 import DIAMETER

DENSE = .06
# The slice parser samples at most every .05 mm. Allow half a sample
# interval on the wire centreline and on the plastic toolpath.
ALLOWANCE = (.05 + DENSE)/2
GRID = .04


def dense(line):
    """Continuously cover the lead from just before to past the final mouth."""
    a,b = line[:-1],line[1:]
    mask = (a[:,1] >= 22.) | (b[:,1] >= 22.)
    a,b = a[mask], b[mask]
    assert a[0,1] < 22.1 and b[-1,1] > 42.
    n = np.ceil(np.linalg.norm(b-a,axis=1)/DENSE).astype(int)
    assert n.min() > 0
    t = np.arange(n.sum()) - np.repeat(n.cumsum()-n,n)
    return np.repeat(a,n,axis=0) + np.repeat((b-a)/n[:,None],n,axis=0)*t[:,None]


def closest(path, points, radius, half_height):
    """Solid finite cylinders. Include *every* bead that could set the minimum."""
    tree = cKDTree(points)
    d = float(np.max(np.hypot(radius,half_height)))
    limit = d + .82
    best = limit - d
    for start in range(0,len(path),4096):
        p = path[start:start+4096]
        pairs = cKDTree(p).sparse_distance_matrix(tree,limit,output_type="ndarray")
        if len(pairs):
            i,j = pairs["i"],pairs["j"]
            dx,dy,dz = np.abs(p[i]-points[j]).T
            gap = np.hypot(np.maximum(0,np.hypot(dx,dz)-radius[j]), np.maximum(0,dy-half_height[j]))
            best = min(best, float(gap.min()))
    return best


def extent(occ, x, z, where, axis):
    subset = (x if axis == 'x' else z)[occ & where]
    assert len(subset)
    return float(np.ptp(subset)+GRID)


def opening(xs,zs,rs,direction, origin):
    """Check a complete wire seat section at the tip of the ramp."""
    u = (xs-origin)*direction
    z = DECK-zs
    a,b = np.meshgrid(np.arange(-2.,4.,GRID),np.arange(-.5,3.8,GRID))
    mask=np.zeros_like(a,bool)
    for cx,cz,rad in zip(u,z,rs):
        i,j=np.rint([(cz+.5)/GRID,(cx+2.)/GRID]).astype(int)
        reach=int(np.ceil(rad/GRID))
        if i+reach<0 or j+reach<0:
            continue
        s=np.s_[max(i-reach,0):i+reach+1,max(j-reach,0):j+reach+1]
        mask[s] |= (a[s]-cx)**2+(b[s]-cz)**2 <= rad**2
    stem=extent(mask,a,b,(a<.22)&(np.abs(b-1.)<GRID),'x')
    bottom=extent(mask,a,b,(b>1.6)&(np.abs(a-WIDTH/2)<GRID),'z')
    tip=extent(mask,a,b,(a>WIDTH-.19)&(np.abs(b-1.77)<GRID),'x')
    slot=(a>WIDTH+.13) & (a<WIDTH+.50)
    roof=b[mask & slot & (b<.55)]
    mouth=b[mask & slot & (b>.7)]
    assert len(roof) and len(mouth)
    opening=float(mouth.min()-roof.max()-GRID)
    # Test solid continuity from lip around both turns to the deck.
    labels,_=label(mask)
    path=[(-.6,-.24),(-.6,1.6),(-.6,2.5),(1.1,2.5),(2.65,2.5),(2.65,1.69)]
    path_ids={labels[round((v+.5)/GRID),round((u+2.)/GRID)] for u,v in path}
    assert len(path_ids)==1 and 0 not in path_ids, path_ids
    return np.array([stem,bottom,tip,opening])


def clip_check(points,r,h,support,layers):
    x,y,z=points.T
    # Include the disposable base separately. It cannot count as clip material.
    assert np.any((layers<=3)&~support)
    fitted=~support & (layers>3)
    m=read(NEW)['modules']['wire_clips']
    poses=list(read_leads(m))
    assert len(poses)>=121
    samples=np.vstack([dense(line) for pose in poses for line in pose.values()])
    assert np.min(np.abs(samples[:,0]))>4 and np.max(np.abs(samples[:,0]))<18
    assert np.min(samples[:,2])>2.6 and np.max(samples[:,2])<7.5
    limit=closest(samples,points[fitted],r[fitted],h[fitted])
    large=limit-.45-ALLOWANCE
    assert large>.04, (limit,large)
    out=dict(loading_poses=len(poses), wire_diameter_mm=DIAMETER,
             allowance_mm=ALLOWANCE, sampled_axis_clearance_mm=round(limit,4),
             nominal_wire_gap_mm=round(limit-DIAMETER/2-ALLOWANCE,4),
             larger_0_90_wire_gap_mm=round(large,4), clips={})
    for sign in (-1,1):
        u=x*sign
        for start,end,direction in STATIONS:
            origin=INNER if direction>0 else INNER+WIDTH
            active=(u>7.7)&(u<13.75)&(y>=end)&(y<=start)
            peak=(y>end+.27)&(y<end+1.16)
            scans=[]
            distance=float("inf")
            pad_layers=0
            for n in np.unique(layers[active&fitted]):
                at=(layers==n)
                section=active&at&fitted
                if np.any(section & peak):
                    scans.append(opening(u[section],z[section],r[section],direction,origin))
                # Pull support away from the board (towards -Z). Nothing may
                # be caught above or inside the hook, including the flared root.
                wall=at&active&fitted&(z<DECK+.14)
                waste=at&support&(u>6.6)&(u<14.88)&(z>1.)&(z<DECK+.45)
                if waste.any() and wall.any():
                    pad_layers+=1
                    dx=u[wall,None]-u[waste]
                    dz=np.maximum(0,z[wall,None]-z[waste])
                    gap=np.hypot(dx,dz)-r[wall,None]-r[waste]
                    distance=min(distance,float(gap.min()))
            assert len(scans)>=4
            minima=np.min(scans,axis=0)
            assert np.all(minima>=[1.12,1.,.72,1.04]), (sign,start,minima)
            assert distance>.24,(sign,start,distance)
            out['clips'][f'{sign:+d} at {start}']=dict(
                sections=len(scans), min_mm=dict(zip(['stem','shelf','lip','gate'],
                    [round(float(t),3) for t in minima],strict=True)),
                nearby_support_layers=pad_layers,
                pull_gap_to_hook_mm=round(distance-.05,4) if pad_layers else None)
    print('Wire clips',out,flush=True)
    return out


def assess(v,roles,idx,frame):
    m=np.array(frame['assembly_to_machine'])
    assert np.allclose(m[2,:3],[0,-1,0])
    rows=v[(v[:,6]==idx)&(v[:,7]<22.)&(v[:,5]!=roles.index('Prime tower'))]
    centers=np.stack([rows[:,0],rows[:,1],rows[:,7]-.5*rows[:,4]],axis=1)
    points=(centers-m[:3,3])@m[:3,:3]
    x,y,z=points.T
    select=(np.abs(x)>2.5)&(np.abs(x)<19.5)&(z>1.)&(z<9.4)
    skip=np.array([s.startswith(('Support','Brim','Skirt','Raft')) for s in roles])[rows[:,5].astype(int)]
    return clip_check(points[select],rows[select,3]*.5,rows[select,4]*.5,skip[select],
                      np.rint(rows[select,7]*5).astype(int))
