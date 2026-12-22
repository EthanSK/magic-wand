"""Inspect the actual primary and reopened toolpaths in switch coordinates."""
from pathlib import Path
import sys
import json
import numpy as np
from PIL import Image,ImageDraw
from plate120 import model,PLATE,LAYOUT,KIT
from design119 import axes,Scene,sha,read
from paths118 import board_coords
import audit119 as old
import sections111
from kit111 import save


def oval(rows,frame,path):
    # R58 used a single continuous longitudinal crown. Check the complete
    # deposited stack at the standard switch station, including its centre.
    x,y,z=board_coords(rows,frame)
    stack=[]
    results=[]
    for h in (.4,.6,.8,.94):
        use=(abs(x)<2.66)&(y>-3)&(y<6.3)&(abs(rows[:,7]-h)<.001)
        assert use.any(),h
        img=Image.new('L',(540,900))
        draw=ImageDraw.Draw(img)
        for a,b,rad in zip(x[use],y[use],rows[use,3]*.5):
            i,j=270+a*100,600-b*100
            draw.ellipse((i-rad*100,j-rad*100,i+rad*100,j+rad*100),255)
        arr=np.asarray(img)>0
        assert arr[600,270],h
        # Take only the island connected to the button. Any loose material
        # in this inspection region is recorded separately.
        fill=img.copy()
        ImageDraw.floodfill(fill,(270,600),120)
        core=np.asarray(fill)==120
        assert np.all(core[592:609,257:284])
        bond=(core&stack[-1]).sum()/core.sum() if stack else 1.
        assert bond>.88,(h,bond)
        ypix,xpix=np.where(core)
        result=dict(z_mm=h,area_mm2=round(core.sum()/10000,3),centre_filled=True,
                    bond_ratio=round(float(bond),5),width_mm=round(float(np.ptp(xpix))/100,2),
                    length_mm=round(float(np.ptp(ypix))/100,2),other_area_mm2=float((arr&~core).sum())/10000)
        print('Crown',result,flush=True)
        stack.append(core)
        results.append(result)
    # The final deposited face must run along the switch, including on
    # the reopened slice. A wide backing alone cannot pass this check.
    tip=results[-1]
    assert tip['area_mm2']>.5 and tip['length_mm']>1.2*tip['width_mm'],tip
    img=Image.fromarray(np.vstack([np.hstack(stack[:2]),np.hstack(stack[2:])]))
    img.thumbnail((600,980));img.save(path)
    return results


def faces(rows,roles,frame,folder):
    mat=np.linalg.inv(frame['assembly_to_machine'])
    xyz=mat[:3]@np.vstack((rows[:,0],rows[:,1],rows[:,7]-rows[:,4]/2,np.ones(len(rows))))
    x,y,z=xyz
    r=rows[:,3]/2
    h=rows[:,4]/2
    outside=np.isin(rows[:,5],[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Raft'))])
    sc=Scene(model.NEW,'pin_hinge')
    basis,centre,half=axes(sc.at('switch'))
    u,v=basis.T@(xyz[:2]-centre[:,None])
    stats=[]
    eyes={}
    for sign in (-1,1):
        sel=(sign*u>half-.65)&(sign*u<half+3.2)&(abs(v)<2.35)&(z-h>11.25)&(z+h<18.70)
        prev=None
        for d in np.unique(rows[sel,7]):
            q=sel&(rows[:,7]==d)
            assert not outside[q].any()
            assert prev is None or d-prev<=2*h[q].min()+.002
            inner=min((sign*u-r-half)[q])
            outer=max((sign*u+r-half)[q])
            assert inner>.07 and outer-inner>.7,(sign,d,inner,outer)
            stats.append([sign,round(float(d),3),round(float(inner),4),round(float(outer-inner),4)])
            prev=d
        side=[row for row in stats if row[0]==sign]
        print('Printed guide',sign,len(side),side[:2],side[-2:],flush=True)
        assert len(side)>18 and .07<min(row[2] for row in side)<.31
        def bore(tag,dist,mask,minimum):
            assert (mask&~outside).sum()>60
            bounds={k:round(float(dist[q].min()),4) for k,q in [('all',mask),('clean',mask&~outside)]}
            eyes[tag+str(sign)]=bounds
            assert bounds['clean']>minimum,(tag,bounds)
        py,pz=read(model.OUT/'fit.json')['hinge']['pivot_yz_mm']
        shaft=np.hypot(np.maximum(0,abs(y-py)-r),np.maximum(0,abs(z-pz)-h))
        bore('axle',shaft,(sign*x>2.95)&(sign*x<6.8)&(y>33.),1.45)
        radial=np.hypot(x-sign*7.75,y-16.65)-r
        bore('post',radial,(radial<3)&(z+h>17.85),1.29)
        from design119 import prior
        bar=sc.at('paddle_stop')^prior.box((min(sign*8.6,sign*10.1),28.,8.),(max(sign*8.6,sign*10.1),31.,15.))
        bb=bar.bounding_box()
        bore('bar',np.maximum(z-h-bb[5],bb[2]-z-h),(sign*x+r>8.6)&(sign*x-r<10.1)&(y+r>bb[1])&(y-r<bb[4]),.25)
    img=Image.new('RGB',(980,490),'#161c23')
    draw=ImageDraw.Draw(img)
    for offset,slice_z in [(245,16.6),(735,14.45)]:
        for i in np.flatnonzero((abs(z-slice_z)<h+.002)&(abs(u)<8)&(abs(v)<8)):
            a,b,rr=offset+u[i]*28,245-v[i]*28,r[i]*28
            draw.ellipse((a-rr,b-rr,a+rr,b+rr),fill='#57cbd6' if outside[i] else '#f6c55c')
        draw.rectangle((offset-half*28,245-6.4*28,offset+half*28,245+6.4*28),outline='#ffffff')
    img.save(folder/'sections.png')
    return dict(guide_rows=stats,holes_mm=eyes,switch=stroke(xyz,r,h))


def stroke(xyz,r,h):
    # Check every deposited bead, supports included, using the actual
    # contact height, the stationary shell and the moving button separately.
    from itertools import product
    from paths118 import post
    rec=read(sections111.OUT/'design111.json')
    py,pz=rec['pivot_yz']
    world=np.eye(4)
    world[:3]=post.b.board_matrix()
    frame=np.linalg.inv(world)[:3]
    use=(abs(xyz[0])<9)&(abs(xyz[1])<11)
    x,y,z=xyz[:,use]
    z=z-h[use]
    r=r[use]
    # Independently inspect the printed guides during the sticky-thumb
    # lift. Include the entire bead width and full layer height (the hanging
    # corner changes at reversal). Only the guide feet can reach these sides.
    fit=read(model.OUT/'fit.json')
    lift=max(row['catch_deg'] for row in fit['hinge']['limits'])
    history=[]
    for theta in np.linspace(-lift,rec['click']['degrees']['click'],33):
        a=np.deg2rad(theta)
        yy=py+(y-py)*np.cos(a)-(z-pz)*np.sin(a)
        zz=pz+(y-py)*np.sin(a)+(z-pz)*np.cos(a)
        bottom=zz-r*abs(np.sin(a))
        u,v,_=frame@np.vstack([x,yy,zz,np.ones_like(x)])
        # Include the lateral sweep of a full layer before measuring.
        edge=np.abs(u)-r-2.9-abs(np.sin(a))*2*h[use]*abs(frame[0,1])
        pair=[]
        for sign in (-1,1):
            hit=(sign*u>2.5)&(abs(v-1.95)<2.4)&(bottom<17.50)
            assert hit.any(),(theta,sign)
            pair.append([round(float(edge[hit].min()),4),round(float(17.5-bottom[hit].min()),4)])
        history.append((round(float(theta),4),pair))
    print('Extremes at slide and click', history[0],history[-1],flush=True)
    assert all(pair[0]>0 and pair[1]>0 for _,sides in history for pair in sides)
    values=[]
    for theta in np.linspace(0,rec['click']['degrees']['click'],21):
        a=np.deg2rad(theta)
        yy=py+(y-py)*np.cos(a)-(z-pz)*np.sin(a)
        zz=pz+(y-py)*np.sin(a)+(z-pz)*np.cos(a)
        bottom=zz-r*np.sin(a)
        for dx,dy in product((0.,-.065,.065),(0.,-.08,.08)):
            u,v,_=frame@np.vstack([x+dx,yy+dy,zz,np.ones_like(x)])
            footprint=np.hypot(np.maximum(abs(u)-2.903,0),np.maximum(abs(v-1.95)-6.4,0))<=r+.005
            edge=footprint&((abs(u)+r>1.45)|(abs(v)+r>.60))
            on=(abs(u)<1.35)&(abs(v)<.50)
            clearance=(bottom[edge]-17.50).min()
            reach=(bottom[on]-18.35+rec['click']['lever_mm']*np.sin(a)).min()
            values.append((theta,dx,dy,clearance,reach))
    v=np.asarray(values)
    print('Surface',v[v[:,3].argmin()],v[:,4].min(),v[:,4].max(),flush=True)
    assert len(v)==189 and v[:,3].min()>0 and abs(v[:,4]).max()<.045
    return dict(lift_and_press_deg_gap_depth_mm=history,poses=len(v),worst_case_mm=round(float(v[:,3].min()),4),
                reach_error_mm=np.round([v[:,4].min(),v[:,4].max()],4).tolist())


if __name__=='__main__':
    old.PLATE,old.LAYOUT,old.KIT=PLATE,LAYOUT,KIT
    old.NEW,old.OUT,old.PADDLE=model.NEW,model.OUT,model.PADDLE
    old.contact,old.measure=oval,faces
    checks={'layout':sha(LAYOUT),'model':sha(model.PADDLE),'physical_fit_verified':False}
    for key in ['primary','reopened']:
        checks[key]=old.inspect(Path(sys.argv[1])/key)
    assert checks['primary']['footprint']['layers']==checks['reopened']['footprint']['layers']
    save(PLATE/'checks.json',checks)
