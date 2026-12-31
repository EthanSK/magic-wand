"""Independent checks in fitted coordinates, including the removable tab."""
import numpy as np
from plate147 import CLIP, HOLDER, CREDIT, LIFT
from audit139 import coordinates
from audit136 import material
from scipy.spatial import cKDTree


def keeper(points, roles, frame, *, step_z):
    transform=np.array(frame['assembly_to_machine'])
    points[:,:2]=(points[:,:2]-transform[:2,3])@transform[:2,:2]
    fixed=~np.isin(points[:,5],[i for i,n in enumerate(roles) if n in ('Prime tower','Brim','Skirt')])
    x,y,r,z=points[:,0],points[:,1],points[:,3]/2,points[:,7]
    out={}
    for side,count in [(-1,18),(1,12)]:
        reach=[]
        for i in range(1,count+1):
            band=fixed&(x*side>5.)&(x*side<6.62)&(abs(z-(step_z if i==9 else .2*i))<.01)&(y>.34)&(y<3.)
            assert band.any(),(i,side)
            deep=(y+r)[band].max()
            width=(side*x+r)[band].max()-(side*x-r)[band].min()
            assert 1.05<deep<1.39 and width>.48,(i,side,deep,width)
            reach.append([round(float(deep),3),round(float(width),3)])
        out[str(side)]=reach
    return out


def stamp(v,roles,ids,frame,folder):
    from development_mark import _letters
    from shapely import contains_xy, Polygon
    from PIL import Image
    label=frame['development']
    assert label['credit']==CREDIT and label['identifies']==[HOLDER,CLIP]
    pitch=label['pitch']
    strokes=_letters(CREDIT,pitch)
    x0,_,x1,_=strokes.bounds()
    x,y=np.meshgrid(np.arange(x0+pitch*.5,x1,pitch),np.arange(-2,3)*pitch)
    cut=np.zeros_like(x,dtype=bool)
    for contour in strokes.to_polygons():
        cut ^= contains_xy(Polygon(contour),x,y)
    sample=np.c_[x.ravel(),y.ravel()]
    m=np.array(frame['parts'][CLIP]['assembly_to_machine'])
    center=m[:2,3]+[0,-6.50]
    pts=material(v,roles,ids[CLIP]).copy()
    pts[:,:2]-=center
    stats=[]
    for i in range(1,5):
        layer=pts[np.abs(pts[:,7]-.2*i)<.01]
        tree=cKDTree(layer[:,:2])
        d,j=tree.query(sample)
        empty=d>layer[j,3]/2
        stats.append(int((empty==(cut.ravel() if i>2 else False)).sum()))
    print('Mark',stats,x.size,flush=True)
    assert min(stats)>=.98*x.size
    return dict(text=CREDIT,samples=x.size,matches=stats)


def contact(v,roles,ids,parts,folder):
    # The machine layer direction is -Y on the holder and -Z on its clip.
    # Count exactly what arrived over the end of the board in each pass.
    x,y,z,r,h=coordinates(v,roles,ids,parts,HOLDER)
    # Separate the load face from the old sloped outer rail and the
    # low central support, which sit beside and below the board.
    face=(x>-2.10)&(x<6.12)&(y>.91)&(y<1.36)&(z+r>12.1)&(z<12.77)
    body=(abs(x)<7.4)&(z>10.4)&(z<13.55)&(y>-.98)&(y<1.9)
    fixed=np.c_[x[body],y[body],z[body],r[body],h[body]]
    first=float((y+h)[face].max())
    zones=face&((y+h)>first-.015)
    front=np.sort(x[zones&(z+r>12.1)])
    print('Stop',first,front.min(),front.max(),np.diff(front).max(),flush=True)
    assert 1.15<first<1.32 and front.min()<-1.55 and front.max()>5.75
    assert np.diff(front).max()<.25
    assert (z+r)[zones].max()<12.85
    # Where the outer seat meets the flat of the PCB, only the floor
    # may project forward. Test the corner seats too, not just the web.
    seat=(abs(x)<7.4)&(y+h>first+.01)&(y<1.9)&(z>11.4)&(z<13.35)
    floor=float((z+r)[seat].max())
    assert floor<12.105,floor
    b=material(v,roles,ids[HOLDER])
    l=np.rint(b[:,7]*5).astype(int)
    links=[]
    # Y 3.4 to -0.95, the gusset grows from Z 8.8 to the stop.
    for layer in range(101,123):
        beam=(l==layer)&(x>-2.12)&(x<6.5)&(z>8.78)&(z<12.72)
        lower=l==layer-1
        dist,i=cKDTree(b[lower,:2]).query(b[beam,:2])
        ok=dist<r[beam]+r[lower][i]-.04
        print("Root",layer,int(ok.sum()),len(ok),flush=True)
        assert ok.sum()>5,layer
        if layer==112:
            # Lines cross the space between the centre web and the right wall.
            left=ok&(x[beam]<1.9)&(z[beam]>11.4)
            right=ok&(x[beam]>6.)&(z[beam]>11.4)
            assert left.sum()>4 and right.sum()>4
            assert x[beam][right].min()-x[beam][left].max()<5.0
        links.append([layer,int(ok.sum()),int(len(ok))])
    x,y,z,r,h=coordinates(v,roles,ids,parts,CLIP)
    z+=LIFT
    ends=(x>-5.2)&(x<-2.40)&(y>-.65)&(y<1.4)
    pad=ends&(z>12.79)
    lip=ends&(z<12.79)
    lo=float((z-h)[pad].min())
    hi=float((z+h)[lip].max())
    print('Toe',lo-hi,hi,(y+r)[lip].max(),flush=True)
    assert .18<lo-hi<.22 and 12.60<hi<12.71
    nose=lip&(y>.4)
    assert 1.14<(y+r)[nose].max()<1.36
    assert len(np.unique(np.round(z[lip],3)))==5
    # Every course of the lip joins the keeper and the tongue runs to the tip.
    lines=[]
    for height in np.unique(np.round(z[lip],3)):
        contact=(abs(z-height)<.01)&(x>-6.65)&(x<-2.30)&(y>-.95)&(y<1.28)
        xs=np.sort(x[contact])
        assert xs.min()<-6.2 and xs.max()>-2.92 and np.diff(xs).max()<.32
        lines.append([float(height),round(float(xs.max()-xs.min()),4)])
    # Measured at the retained ends. Ignore only the loose peel bed.
    pick=(abs(x)<7.4)&(z>10.4)&(z<13.55)&(y>-.98)&(y<1.9)
    pick &= ~((x>-5)&(x<-1.6)&(z>12.79))
    moving=np.c_[x[pick],y[pick],z[pick],r[pick],h[pick]]
    gap=printed_gap(fixed,moving)
    return dict(first_face_y=round(first,5),printed_width_mm=round(float(np.ptp(front)),4),
                outer_floor_z=round(floor,5),rooted_samples=links,lip_widths=lines,
                peel_gap=round(lo-hi,4),seated_clearance=gap)


def printed_gap(fixed,moving):
    """Conservative separations of sampled beads, with different layer directions."""
    pairs=cKDTree(fixed[:,:3]).sparse_distance_matrix(
        cKDTree(moving[:,:3]),1.25,output_type='coo_matrix')
    a,b=fixed[pairs.row],moving[pairs.col]
    x,y,z=np.abs(a[:,:3]-b[:,:3]).T
    ra,ha=a[:,3:].T
    rb,hb=b[:,3:].T
    u,v=np.maximum(y-ha,0.),np.maximum(z-hb,0.)
    gap=np.maximum.reduce([np.hypot(x,v)-ra-rb,np.hypot(x,u)-ra-rb,
                           u-rb,v-ra,x-ra-rb])
    report={}
    for name,m in [('left',b[:,0]<0),('right',b[:,0]>0)]:
        minimum=float(gap[m].min())
        assert minimum>.025,(name,minimum)
        report[name]=dict(sample_pairs=int(m.sum()),lower_bound_mm=round(minimum,5))
    return report
