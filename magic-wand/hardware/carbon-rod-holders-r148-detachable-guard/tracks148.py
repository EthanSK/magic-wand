"""Fitted sections of the guard hardware from deposited paths, including bead width."""
import numpy as np
from design148 import UX,UY,LOWER,LAND,TIP
from audit139 import coordinates
from plate148 import CARRIER,TRIALS


def local(v,roles,ids,parts,name):
    q=v[v[:,6]==ids[name]]
    fixture=q[np.isin(q[:,5],[i for i,s in enumerate(roles) if 'Support' in s or s=='Brim'])]
    m=np.array(parts[name]['assembly_to_machine'])
    assert np.allclose(m[2,:3],[0,-1,0])
    a=fixture
    x,y,z=m[:3,:3].T@(np.array([a[:,0],a[:,1],a[:,7]-a[:,4]/2])-m[:3,3:4])
    return coordinates(q,roles,ids,parts,name),(x,y,z,a[:,3]/2,a[:,4]/2)


def measure(side,carrier,guard,axes):
    stats={}
    for i,(cx,cy) in enumerate([(UX,UY),*LOWER]):
        name=['catch','inner','outer'][i]
        def crop(data):
            x,y,z,r,h=data
            pick=(abs(x-side*cx)<3.6)&(abs(y-cy)<3.7)&(z>2.9)&(z<14.15)
            return (side*x[pick]-cx,y[pick]-cy,z[pick],r[pick],h[pick])
        (x,y,z,r,h),(a,b,c,w,t)=map(crop,[carrier[0],guard[0]])
        for j,data in enumerate([carrier,guard]):
            u,d,f,s,k=crop(data[1])
            if i:
                risk=(abs(u)<1.15+s)&(abs(d)<1.12+k)&(f>5.25-s)&(f<7.57+s)
            elif j:
                # A peelable first-layer brim may run along the free end.
                risk=(abs(u)<.24+s)&(abs(d)<1.95)&(f>5.0)&(f<12.7)
            else:
                risk=(abs(u)<1.81+s)&(abs(d)<2.11+k)&(f>LAND-s)&(f<TIP+s)
            assert not risk.any(),(side,name,j,'support in fit',int(risk.sum()))
        ax=axes[i]
        for m,n,o,col in [(x,y,z,'#26445a'),(a,b,c,'#c77122')]:
            sel=abs(n)<.13
            ax.scatter(m[sel],o[sel],s=2,c=col)
        ax.set(aspect='equal',title=('Left ' if side<0 else 'Right ')+name,
               xlim=(-3.35,3.35),ylim=((3,14.2) if not i else (3.8,9.5)))
        ax.grid(alpha=.12)
        # Sample the straight engagement faces away from edge rounding.
        mask=(abs(y)<.55)&(z>5.59)&(z<(7.33 if i else 11.5))
        pin=(abs(b)<.55)&(c>5.59)&(c<(7.05 if i else 11.55))
        right=(x-r)[mask&(x>0)].min()
        left=(x+r)[mask&(x<0)].max()
        sx=(a-w)[pin].min()
        dx=(a+w)[pin].max()
        slot=(abs(x)<.77)&(z>5.72)&(z<(7.22 if i else 11.48))
        stem=(abs(a)<.77)&(c>5.72)&(c<(7.04 if i else 11.48))
        fy=(y+h)[slot&(y<0)].max()
        by=(y-h)[slot&(y>0)].min()
        py=(b-t)[stem].min()
        qy=(b+t)[stem].max()
        out=dict(x_clearance=[sx-left,right-dx],y_clearance=[py-fy,by-qy])
        print(side,name,out,flush=True)
        assert min(*out['x_clearance'],*out['y_clearance'])>.045
        if i:
            floor=(abs(x)<.6)&(abs(y)<.6)&(z>7.23)
            tip=(abs(a)<.6)&(abs(b)<.6)
            bottom=(z-r)[floor].min()
            out.update(tip_gap=bottom-(c+w)[tip].max(),floor_stock=min(9.14,(z+r)[floor].max())-bottom)
            assert out['tip_gap']>.15 and out['floor_stock']>1
        else:
            lip=(a>1.99)&(abs(b)<1.)&(c>11.9)
            edge=(x>2.15)&(abs(y)<1.)
            shoulder=(x>2.15)&(abs(y)<1.)&(z>10)
            wall=(z+r)[shoulder].max()
            slot_top=(c-w)[lip].min()
            neck=(a>0)&(abs(b)<1.)&(c>6)&(c<10.8)
            out.update(catch=(a+w)[lip].max()-right,axial=slot_top-wall,
                       split=(a-w)[neck].min()-(a+w)[(a<0)&(abs(b)<1.)&(c>6)&(c<10.8)].max(),
                       spring=(a+w)[neck].max()-(a-w)[neck].min(),
                       guide_length=wall-(z-r)[edge].min())
            assert .30<out['catch']<.56 and .05<out['axial']<.32,out
            reach=out['catch']+out['x_clearance'][1]
            out.update(minimum_catch=out['catch']-out['x_clearance'][0],
                       centred_release_allowance=.65-out['catch'],
                       max_shift_release_allowance=.65-reach)
            assert out['minimum_catch']>.2 and .65>reach
            assert out['spring']>1. and out['split']>1.1 and out['guide_length']>6.9
        stats[name]={k:np.round(v,4).tolist() for k,v in out.items()}
    print('Guard sections in mm',stats,flush=True)
    return stats


def guards(v,roles,ids,parts,folder):
    import matplotlib.pyplot as plt
    fig,axes=plt.subplots(2,3,figsize=(10,9),layout='constrained')
    frame=local(v,roles,ids,parts,CARRIER)
    result={}
    for side,name,row in zip([-1,1],TRIALS,axes,strict=True):
        result[name]=measure(side,frame,local(v,roles,ids,parts,name),row)
    fig.savefig(folder/'guard-sections.png',dpi=115)
    plt.close(fig)
    return result
