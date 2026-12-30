"""Extra R137 checks that depend on the width of the actual PETG lines."""
from pathlib import Path
import sys
import numpy as np

from design137 import NEW,OUT,FRONT,BACK,ROOF,BED,EDGE,PIVOT
from design136 import read,sha
from audit136 import program,checks,material,post,paths,CARRIER,old,RISE,CX,CY,save
from plate137 import PADDLE,LAYOUT


def intervals(mid,rad):
    """Union cross-sections of deposited beads, retaining any unfused gaps."""
    spans=sorted(zip(mid-rad,mid+rad))
    assert spans
    left,right=spans[0]
    total,hole=0.,0.
    for a,b in spans[1:]:
        if a>right:
            total+=right-left
            hole=max(hole,a-right)
            left=a
        right=max(right,b)
    return round(float(total+right-left),4),round(float(hole),4)


def walls(p,sign):
    x,y,z,r=p.T
    x=x*sign
    result={}
    levels=np.unique(np.round(y,2))
    def measure(label,amount,sel,along,across,at,portion):
        checks=[]
        for station in levels[(levels>=portion[0])&(levels<=portion[1])]:
            idx=sel&(abs(y-station)<.009)
            if not idx.any():continue
            delta=abs(across[idx]-at(station))
            usable=r[idx]>delta
            if not usable.any():continue
            half=np.sqrt(r[idx][usable]**2-delta[usable]**2)
            width,gap=intervals(along[idx][usable],half)
            checks.append([width,gap,float(station)])
        assert checks,label
        low=min(checks)
        bad=max(checks,key=lambda a:a[1])
        print(sign,label,len(checks),'narrowest',low,'largest gap',bad,flush=True)
        result[label]=dict(layers=len(checks),least_filled_mm=low[0],least_at_y_mm=round(low[2],3),
                           largest_gap_mm=bad[1])
        assert low[0]>=amount,(label,low)
    # Measure the two structural spines, not the free chamfers. The nose
    # post ties the first wall back to the brace at its most exposed point.
    measure('front post',1.32,(x>7)&(x<14.),x,z,lambda s:(BED+ROOF)/2,(27.32,28.81))
    for label,a,b in [('floor',18.,BED+.25),('roof',ROOF-.25,27.)]:
        measure(label,1.22,(z>a)&(z<b),z,x,lambda s:11.78,(29.,40.86))
    measure('diagonal',1.75,(x>10.6)&(x<14.1),x,z,lambda s:49.-s,(30.26,35.68))
    # The opening in each key backplate must actually print through. No
    # window intersects the central plunger, support ledge, or socket.
    for n,px in enumerate([18.93,23.32]):
        sel=(z>7.4)&(z<10.4)&(abs(y+4.02)<2.5)&(abs(x-px)<3.)
        gap=np.hypot(np.maximum(0.,abs(x[sel]-px)-r[sel]),np.maximum(0.,abs(y[sel]+4.02)-.1))
        result['key_window_'+str(n)+'_radius_mm']=round(float(gap.min()),4)
        assert gap.min()>.8
    return result


def study(file,layout=LAYOUT,guide=NEW,*,deposited=None):
    parts=read(layout.with_suffix('.frame.json'))['parts']
    if deposited is None:
        text,ids=program(file)
        v,roles,_=checks.q.extrusion_points(text,.05)
    else:
        v,roles,ids=deposited
    rec=dict(archive=sha(file),fit=sha(guide.parent/'fit.json'),guide=sha(guide))
    rows=material(v,roles,ids[CARRIER])
    m=np.array(parts[CARRIER]['assembly_to_machine'])
    assert np.allclose(m[2,:3],[0.,-1.,0.])
    x,y,z=m[:3,:3].T@(np.array([rows[:,0],rows[:,1],rows[:,7]-rows[:,4]*.5])-m[:3,3:4])
    r=rows[:,3]*.5
    # Every tracked bead includes an XY radius and the thickness in print Z.
    effective=np.hypot(np.maximum(0.,abs(y-PIVOT[0])-.1),np.maximum(0.,abs(z-PIVOT[1])-r))
    for side in (-1,1):
        sel=(x*side>8.85)&(x*side<13.51)
        rec['bearing_radius_'+str(side)+'_mm']=round(float(effective[sel].min()),4)
        assert effective[sel].min()>1.56
        use=(abs(x)<14.55)&(z>8.2)&(y>26.)|((x*side>15.)&(y<0.))
        rec['wall_'+str(side)]=walls(np.column_stack([x[use],y[use],z[use],r[use]]),side)
        # Across the narrow direction, shelf to roof. The first course
        # sees both bridge infill and perimeter. Check their directions.
        core=(x*side>7.5)&(x*side<13.46)&(z>BED+.03)&(z<ROOF-.03)&(abs(y-28.75)<.01)
        d=np.diff(np.stack((x,z),axis=1),axis=0)
        norm=np.linalg.norm(d,axis=1)
        f=core[1:]&core[:-1]&(norm>.0001)&(norm<.051)
        for role in ('Bridge','Overhang wall'):
            i=f&(rows[1:,5]==roles.index(role))&(rows[:-1,5]==roles.index(role))
            align=np.average(abs(d[i,1])/norm[i],weights=norm[i])
            print('Front crossing',side,role,len(d[i]),round(align,3),flush=True)
            rec[role+str(side)]=round(float(align),4)
    # Check the board post bores separately from the removable, labelled
    # surface below them. The wider carrier gap must stay free of support.
    for kind,pts in paths(v,roles,ids[PADDLE],parts[PADDLE]):
        if kind!='support':continue
        a,b,c,w=pts.T
        assert not ((np.hypot(abs(a)-CX,b-CY)-w<1.42)&(c>17.85)).any()
    return rec


if __name__=='__main__':
    folder=Path(sys.argv[1])
    save(OUT/'sections.json',{key:study(folder/key/'Complete.gcode.3mf') for key in ['primary','reopened']})
