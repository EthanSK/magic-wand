"""Measure actual deposited lines in the fitted coordinate system, in millimetres."""
from pathlib import Path
from itertools import product
import numpy as np
import json
from check103 import d

OUT=Path(__file__).resolve().parent/'exports'


def over_button(rows,record):
    """Check the printed underside outside the moving button footprint, including width."""
    x,y,z,r,layer=rows.T
    z=z-layer/2
    use=(abs(x)<9)&(abs(y)<11)&(z<19.65)
    x,y,z,r=[a[use] for a in (x,y,z,r)]
    frame=np.asarray(d.base.stock._INV)
    result=[]
    py,pz=record['pivot_yz']
    for theta in np.linspace(0,record['click']['degrees']['click'],21):
        a=np.deg2rad(theta)
        yy=py+(y-py)*np.cos(a)-(z-pz)*np.sin(a)
        zz=pz+(y-py)*np.sin(a)+(z-pz)*np.cos(a)
        bottom=zz-r*np.sin(a)
        for dx,dy in product((0.,-.20,.20),(0.,-.15,.15)):
            u,v,_=frame@np.vstack([x+dx,yy+dy,zz,np.ones_like(x)])
            top=np.hypot(np.maximum(abs(u)-2.903,0),np.maximum(abs(v-1.95)-6.4,0))<=r+.005
            edge=top&((abs(u)+r>1.45)|(abs(v)+r>.60))
            on=(abs(u)<1.35)&(abs(v)<.50)
            clearance=(bottom[edge]-17.50).min()
            reach=(bottom[on]-18.35+record['click']['lever_mm']*np.sin(a)).min()
            result.append((theta,dx,dy,clearance,reach))
    p=np.asarray(result)
    return dict(poses=len(p),worst_case_mm=round(float(p[:,3].min()),4),
                reach_error_mm=np.round([p[:,4].min(),p[:,4].max()],4).tolist())


def check(v,roles,frame,names,ids):
    rec=json.loads((OUT/'design111.json').read_text())
    poses=json.loads((OUT/'assembly-guide.json').read_text())['modules']['pin_hinge']['steps'][16]['samples'][-1]
    omit=np.isin(v[:,5],[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))])
    def lines(name,actor):
        row=frame['parts'][name]
        p=v[(v[:,6]==ids[names[name]])&~omit].astype(float)
        coords=np.array([p[:,0],p[:,1],p[:,7]-p[:,4]/2,np.ones(len(p))])
        mat=np.asarray(poses[actor]).reshape(3,4)@np.linalg.inv(row['assembly_to_machine'])
        return np.c_[(mat@coords).T,p[:,3]/2,p[:,4]]
    arm=lines('Touch_Paddle','cap')
    bar=lines('DFR_Post_Bar','post_bar')
    info={'switch':over_button(arm,rec),'passages':{},'heads':{}}
    for side in (-1,1):
        # Restrict to the straight passage above the broad supporting foot.
        def near(rows):
            x,y,z=rows[:,:3].T
            return (abs(x-side*7.75)<2.85)&(abs(y-16.65)<2.95)
        shell=arm[near(arm)&(arm[:,2]>17.85)&(arm[:,2]<19.3)]
        # The bar is on its back and the paddle upside down. Across a
        # post the layer runs in Y, the extruder width lies in XZ. The
        # panel is at least 1.05 away from the hull on all four sides.
        x,y,z,r,h=bar.T
        keep=(abs(x-side*7.75)<1.57)&(z+r>17.75)&(z<24.1)
        stem=bar[keep]
        assert min(len(shell),len(stem))>40
        def distance(p, root=False):
            # Compare the whole head with every layer it crosses. The
            # shoulder only enters the very bottom of the bore. Use the
            # width of each road in the plane it actually reaches.
            gaps=[]
            for z in np.unique(shell[:,2]):
                layer=shell[shell[:,2]==z]
                plane=z-layer[0,4]/2
                x,y,t,r,h=p.T
                dz=np.maximum(0.,plane-t)
                mask=r>=dz
                if not np.any(mask):
                    continue
                x,y,t,r,h=[a[mask] for a in (x,y,t,r,h)]
                if root:
                    r=np.sqrt(np.maximum(0,r*r-dz[mask]**2))
                a=np.unique(np.round(layer[:,(0,1,3)],3),axis=0)
                b=np.unique(np.round(np.c_[x,y,r,h],3),axis=0)
                for start in range(0,len(b),160):
                    s=b[start:start+160]
                    dx,dy=np.abs(a[:,None,:2]-s[None,:,:2]).transpose(2,0,1)
                    sep=np.hypot(np.maximum(0,dx-s[:,2]),np.maximum(0,dy-s[:,3]/2))-a[:,2,None]
                    gaps.append(sep.min())
            return round(float(min(gaps)),4)
        layers=np.unique(stem[:,1])
        # Width at the narrowest neck, over all the bonded layers.
        def section(z):
            x,y,t,r,h=stem.T
            mask=(abs(t-z)<=r)
            assert np.any(mask)
            reach=np.sqrt(np.maximum(0,r[mask]**2-(t[mask]-z)**2))
            return [(x[mask]+reach).max()-(x[mask]-reach).min(),
                    (y[mask]+h[mask]/2).max()-(y[mask]-h[mask]/2).min()]
        neck=np.array([section(z) for z in np.arange(21.,22.27,.1)])
        thru=stem[(stem[:,2]-stem[:,3]>18.01)]
        board=stem[(stem[:,2]+stem[:,3]>19.3)]
        # Maximum printed envelope through the purchased board includes
        # the corners of the flat, first layer on the rear face.
        radius=np.hypot(abs(board[:,0]-side*7.75)+board[:,3],abs(board[:,1]-16.65)+board[:,4]*.5)
        info['passages'][str(side)]=dict(layer_count=len(layers),board_envelope_diameter_mm=round(float(radius.max()*2),4),min_projected_gap_mm=distance(thru),
            min_including_root_mm=distance(stem,True),neck_extents_mm=np.round(neck.min(0),3).tolist(),
            at_paddle_mm=np.round(section(18.5),3).tolist())
    for key,actor in [('OP1_Rounded_End_Post','rounded_locator'),('OP1_Connector_End_Post','connector_locator')]:
        p=lines(key,actor)
        item=rec['posts']['heads'][key]
        face=p[p[:,2]>item['head_z'][0]]
        xy=face[:,:2]-np.asarray(item['centre_xy'])
        rr=np.linalg.norm(xy,axis=1)+face[:,3]
        theta=np.degrees(np.arctan2(xy[:,1],xy[:,0]))
        sectors=np.unique(np.floor(theta[rr>rec['posts']['board_hole_radius']+.2])).size
        info['heads'][key]=dict(printed_head_layers=int(len(np.unique(face[:,2]))),
            span_mm=np.round(np.max(xy+face[:,3:4],axis=0)-np.min(xy-face[:,3:4],axis=0),3).tolist(),
            sectors_beyond_rim_by_0p2_mm=int(sectors))
    print('Moving features',info,flush=True)
    assert info['switch']['worst_case_mm']>.15 and max(map(abs,info['switch']['reach_error_mm']))<.045
    for item in info['passages'].values():
        assert item['min_including_root_mm']>.08 and item['board_envelope_diameter_mm']<=3.,item
        assert item['min_projected_gap_mm']>.08 and item['layer_count']>=12,item
    for item in info['heads'].values():
        assert min(item['span_mm'])>4.76 and item['sectors_beyond_rim_by_0p2_mm']>200,item
    return info


def peg_passage(name,rows,roles,metadata, *, slot_top=17.35):
    """Look through both peg passages and the actual flat-printed taper."""
    dims=json.loads((OUT/'sense111.json').read_text())
    slot=dims['holder']['slot']
    cx=np.mean(slot['x'])
    cy=np.mean(slot['y_at_underside'])
    keep=~np.isin(rows[:,5],[i for i,n in enumerate(roles) if n.startswith(('Brim','Skirt','Prime tower'))])
    p=rows[keep].astype(float)
    point=np.c_[p[:,0],p[:,1],p[:,7]-p[:,4]/2,np.ones(len(p))]
    x,y,z,_=np.linalg.inv(metadata['assembly_to_machine'])@point.T
    r,h=p[:,3]/2,p[:,4]/2
    if name.endswith('Peg'):
        n=len(np.unique(np.round(x,4)))
        assert n==12
        at=(z>=15.57)&(z<=17.35)
        span=float((x[at]+h[at]).max()-(x[at]-h[at]).min())
        assert abs(span-2.4)<.01 and np.ptp(z)>5.4
        taper={}
        for height in (13.2,15.6,16.45,17.3):
            sel=abs(height-z)<=r
            reach=np.sqrt(np.maximum(0.,r[sel]**2-(height-z[sel])**2))
            taper[str(height)]=round(float((y[sel]+reach).max()-(y[sel]-reach).min()),4)
        assert np.all(np.diff(list(taper.values()))>0)
        return dict(layers=n,width_mm=round(span,4),thickness_at_z_mm=taper)
    found={}
    for side in (-1,1):
        # The layers are perpendicular to the rod. Check both strips along
        # the full through slot and measure the first and last bridge edges.
        u=x*side-cx
        lane=(abs(y-cy)<.85)&(z+r>15.55)&(z-r<slot_top)&(abs(u)<2.6)
        ends=lane&(u<0)
        starts=lane&(u>0)
        left=float((u[ends]+r[ends]).max())
        right=float((u[starts]-r[starts]).min())
        layers=len(np.unique(np.round(y[lane],3)))
        assert layers>=8 and left<0<right
        taper={}
        for height in (15.6,16.45,17.3):
            at=(abs(height-z)<=r)&(abs(u)<1.15)&(abs(y-cy)<3.)
            below=at&(y<cy)
            above=at&(y>cy)
            taper[str(height)]=round(float((y[above]-h[above]).min()-(y[below]+h[below]).max()),4)
        wall=(abs(u)<1.1)&(y+h<cy-.5)&(z+r>15.55)&(z-r<slot_top)
        rear=len(np.unique(np.round(y[wall],3)))
        row=dict(clear_x_mm=round(right-left,4),both_rails_layers=layers,rear_wall_layers=rear,opening_at_z_mm=taper)
        print('Stop slot',side,row,flush=True)
        assert rear>=5 and right-left>2.45 and min(taper.values())>1.65
        found[str(side)]=row
    return found


def seating(holder, peg, roles, holder_frame, peg_frame, side, *, slot_top=None):
    """Where do the two tapers first bear, given the actual layer steps?

    A peg has no shoulder at the nominal contact height. A tighter slot seats it
    higher. Check the *whole* approach, require a bearing before the head lands
    and keep more than half the tab engaged. Do not force it to CAD depth.
    """
    from sense111 import SLOT_X, TOP, UNDER, MIDDLE, PEG_X, TIP, STAND, TAB, LIP
    if slot_top is not None:
        STAND -= slot_top-TOP
        TOP = slot_top
    def actual(rows,frame):
        skipped=[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))]
        p=rows[~np.isin(rows[:,5],skipped)].astype(float)
        mat=np.linalg.inv(frame['assembly_to_machine'])
        x,y,z,_=mat@np.array([p[:,0],p[:,1],p[:,7]-p[:,4]/2,np.ones(len(p))])
        return x,y,z,p[:,3]/2,p[:,4]/2
    x,y,z,r,h=actual(holder,holder_frame)
    x*=side
    # Use the full printed height of each slot layer. The peg spans the
    # central 2.4 mm. Exclude the rails, measured separately in peg_passage.
    lane=(abs(x-np.mean(SLOT_X))<1.15)&(abs(y-MIDDLE)<2.9)&(z+r>=UNDER-.08)&(z-r<=TOP+.08)
    y,z,r,h=[a[lane] for a in (y,z,r,h)]
    xp,yp,zp,rp,hp=actual(peg,peg_frame)
    assert abs((xp+hp).max()-PEG_X[1])<.002 and abs((xp-hp).min()-PEG_X[0])<.002
    # Rasterise at 10 micron height intervals. Each tested section uses
    # the union across its full band. This includes the slot's layer steps
    # and the widest part of any bead on the peg.
    step=.01
    def band(height, coord, radius):
        return np.maximum(0,np.abs(coord-height)-step/2)
    slot=[]
    for z0 in np.arange(UNDER-.07,TOP+.08,step):
        at=band(z0,z,r)<=r
        front=at&(y>MIDDLE)
        back=at&(y<MIDDLE)
        if not (front.any() and back.any()):
            assert z0<UNDER+.03 or z0>TOP-.03
            continue
        slot.append((round(z0,2),(y[back]+h[back]).max(),(y[front]-h[front]).min()))
    assert len(slot)>170
    # Check the entire stem and start of the head for both faces in the
    # direction of insertion. A shorter seating height brings thicker stem
    # sections through the slot. The tail is narrower at every earlier step.
    heights=np.arange(1180,1926)/100
    edges=[]
    for z0 in heights:
        dist=band(z0,zp,rp)
        at=dist<=rp
        if not at.any():
            edges.append((np.inf,-np.inf))
            continue
        reach=np.sqrt(np.maximum(0,rp[at]**2-dist[at]**2))
        edges.append(((yp[at]-reach).min(),(yp[at]+reach).max()))
    edges=np.array(edges)
    sweep=np.c_[np.minimum.accumulate(edges[:,0]),np.maximum.accumulate(edges[:,1])]
    levels,back,front=np.array(slot).T
    indices=np.rint(levels*100).astype(int)-1180
    def fit(lift):
        a,b=sweep[indices-lift].T
        return (back-a).max(),(front-b).min()
    # Allow translation along the length to centre the wedge in the printed
    # slot. The keeper tab and peg still have to clear throughout insertion.
    for lift in range(-round(STAND*100),116):
        lo,hi=fit(lift)
        if lo<=hi:break
    else:raise AssertionError('Insufficient lock engagement')
    shift=(lo+hi)/2
    tab_room=LIP-(sweep[round((TAB[3]-lift/100)*100)-1180,1]+shift)
    depth=TAB[3]-TIP-lift/100
    print('Taper',side,lift,shift,tab_room,depth,flush=True)
    assert -STAND<lift/100<1.15 and abs(shift)<.15
    assert .02<tab_room<.50 and depth>1.2
    assert fit(lift-1)[0]>fit(lift-1)[1]
    return dict(height_samples=len(slot),seat_above_nominal_mm=lift/100,
                centre_offset_mm=round(float(shift),4),tab_gap_mm=round(float(tab_room),4),
                tab_overlap_mm=round(depth,4),pin_force_measured=False)
