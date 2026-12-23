"""Independent bead checks of the posts, mouth, OP1 passage and contact pad."""
from pathlib import Path
import sys
import numpy as np
from guide127 import cad as c
from plate127 import PLATE,NAMES,KIT
from audit126 import audit,holder,radius,paths
from audit125 import cap_inspection
from paths118 import material
from design126 import sha


def sections(v,roles,ids,frame):
    result={}
    for name in NAMES:
        report={}
        if name.startswith('DFR_Clip_'):
            image=work/(name+'.png')
            report['cap']=cap_inspection(material(v,roles,ids[name]),frame[name],image)
            report['sections_sha256']=sha(image)
        for kind,p in paths(v,roles,ids[name],frame[name]):
            x,y,z,r=p.T
            data={}
            if name==NAMES[0]:
                data=holder(p,kind,{0:0,2:0},c.CELL_AT)
                data['stop_radius']=radius(p,c.STOP,(z>c.BODY[0][2]+.18)&(z<c.ROOF-.15))
                # Open faces either side of each T. Sample across the
                # shank at its waist, then across the retaining head.
                for sign,key in [(-1,'left'),(1,'right')]:
                    d=abs(x-sign*c.CX)
                    band=(abs(y-c.CY-.44)<.32)&(d<1.9)
                    if kind=='part':
                        for label,t in [('stem',.82),('head',2.08)]:
                            use=band&(abs(z-c.FACE-t)<.12)
                            data[key+'_'+label]=round(float(np.ptp(x[use])+2*np.median(r[use])),3)
                    if kind=='part':
                        # With +Y down the layers are in XZ. Bound the rounded
                        # bead at its outside X edge plus half a layer in Y.
                        upper=(d<1.93)&(abs(y-c.CY)<1.9)&(z>c.SEAT+.22)
                        for pitch in (15.,2*c.CX):
                            outside=np.hypot(abs(x-sign*pitch/2)+r-.1,y-c.CY)+.1
                            required=round(float(outside[upper].max()),4)
                            data[f'{key}_entry_radius_at_{pitch}']=required
                            assert required<1.5,required
                    elif kind=='support':
                        # The support is a removable column behind the tee.
                        behind=(d<1.2)&(z>c.FACE)&(z<c.FACE+c.END+.3)&(y>c.CY+1.26)
                        assert behind.any(),key
                        data[key+'_backing_gap']=round(float(y[behind].min()-.1-c.CY-1.26),4)
                        assert .05<data[key+'_backing_gap']<.55,data
                    channel=(y>c.CY-.29)&(y<c.CY+.85)&(z>c.FACE+.25)&(z<c.FACE+1.35)
                    if kind=='support':
                        assert not (channel&(d<2.)).any()
                if kind=='part':
                    for k in ('left','right'):
                        assert data[k+'_stem']>1.26 and data[k+'_head']>data[k+'_stem']+.44,data
                    assert data['stop_radius']>.71 and data['battery']==0,data
                if kind=='support':
                    assert data['stop_radius']>1.05
                    assert not ((abs(x)<4.6+r)&(y>18.8)&(z>12.5)).any()
            elif name=='Contact_Pad' and kind=='part':
                core=(abs(x-.4)<.5)&(abs(y+3.82)<.35)
                data['contact_levels']=np.unique(np.round(z[core],3)).tolist()
                assert len(data['contact_levels'])==3
            elif name=='Cell_Stop' and kind=='part':
                mid=(z>c.BODY[0][2]+.65)&(z<c.ROOF-.95)
                d=np.hypot(x-c.STOP[0],y-c.STOP[1])+r
                data['min_shaft_radius']=round(min(float(d[abs(z-t)<.001].max()) for t in np.unique(z[mid])),4)
                assert data['min_shaft_radius']>.73
            elif kind=='support':
                raise AssertionError(name)
            report[kind]=data
        print(name,report,flush=True)
        result[name]=report
    return result


if __name__=='__main__':
    work=Path(sys.argv[1])
    audit(work,PLATE,NAMES,KIT,sections)
