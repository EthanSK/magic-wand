"""Assemble calibrated line envelopes at the press, using the exact kit toolpaths."""
from kit105 import *
from audit103 import q, sha, footprint, GRID
from check103 import d
from paths104 import section
import numpy as np
from itertools import product


def button(points, aux):
    # The moving button is 2.90 x 1.20, not the 5.8 x 12.8 case below.
    x=107-points[:,0]
    y=points[:,1]-53-SHIFTS['Touch_Paddle'][1]
    z=20.97-points[:,7]
    use=(abs(x)<9)&(abs(y)<11)&(z<19.65)
    x,y,z,r,extra=x[use],y[use],z[use],points[use,3]/2,aux[use]
    frame=np.asarray(d.base.stock._INV)
    result=[]
    for theta in np.linspace(0,.992,17):
        angle=np.deg2rad(theta)
        yy=42.9+(y-42.9)*np.cos(angle)-(z-12.7)*np.sin(angle)
        zz=12.7+(y-42.9)*np.sin(angle)+(z-12.7)*np.cos(angle)
        bottom=zz-r*np.sin(angle)
        for dx,dy in product((0.,-.20,.20),(0.,-.15,.15)):
            u,v,h=frame@np.vstack([x+dx,yy+dy,zz,np.ones_like(x)])
            top=np.hypot(np.maximum(abs(u)-2.903,0),np.maximum(abs(v-1.95)-6.4,0))<=r+.005
            edge=top&((abs(u)+r>1.45)|(abs(v)+r>.60))
            on=(abs(u)<1.35)&(abs(v)<.50)&~extra
            assert not (top&extra&(bottom<17.55)).any()
            clearance=(bottom[edge]-17.50).min()
            reach=(bottom[on]-18.35+46.719*np.sin(angle)).min()
            result.append((theta,dx,dy,clearance,reach))
    v=np.array(result)
    centre=v[(v[:,1]==0)&(v[:,2]==0)]
    return dict(poses=len(v), aligned_clearance_mm=round(float(centre[:,3].min()),4),
                worst_shifted_clearance_mm=round(float(v[:,3].min()),4),
                worst_pose=v[np.argmin(v[:,3])].tolist(), tip_gap_mm=[round(float(f(v[:,4])),4) for f in (np.min,np.max)])


def check_bridge(region):
    # Each machined-looking bay should be an open recess with a continuous
    # bottom, and two half-bays should leave a printed central rib.
    x,y,z,w,h,r=region
    values=[]
    for line in [24.7,35.0]:
        row=abs(y-line)<.1
        for sign in (-1,1):
            pocket=row&(abs(x-sign*3.4)<w+.025)
            # Do not count the hollow rod socket or ribs below the deck as skin.
            # Measure continuous bead coverage down from the recessed face.
            front=float((z+r)[pocket].max())
            for high,low in sorted(zip((z+r)[pocket],(z-r)[pocket]),reverse=True):
                if high < front-.015:
                    break
                front=min(front,low)
            skin=(z+r)[pocket].max()-max(7.27,front)
            spine=row&(z>8.6)&(z<10.9)&(abs(x)<.7)
            width=float((x+w)[spine].max()-(x-w)[spine].min())
            floor=float((z+r)[pocket].max())
            values.append(dict(y=line,x=sign*3.4,continuous_deck_mm=round(float(skin),4),
                               floor_z=round(floor,4),spine_width_mm=round(width,4)))
            assert width>.75 and skin>.65 and floor<8.55,values
    return values


def assess(path):
    with ZipFile(path) as z:
        v,names,_=q.extrusion_points(z.read('Metadata/plate_1.gcode').decode(),.05)
    aux=np.isin(v[:,5],[i for i,n in enumerate(names) if n.startswith(('Support','Brim','Skirt','Prime tower'))])
    pick=v[:,6]==4
    data=dict(sha256=sha(path),switch=button(v[pick],aux[pick]))
    print(data,flush=True)
    px,py,pz=107-v[:,0],v[:,1]-53-SHIFTS['Touch_Paddle'][1],20.97-v[:,7]
    r=v[:,3]/2
    near=pick&(abs(px)<12)&(py<34)&(py>26)&(pz<15)
    cloud=np.array([e[near] for e in (px,py,pz+v[:,4]/2,r,r,v[:,4]/2)])
    bx,by=v[:,0]-106-SHIFTS['Lift_Stop_Bar'][0],v[:,1]-94-SHIFTS['Lift_Stop_Bar'][1]
    shank=(v[:,6]==6)&(abs(by-29.4)<1.)&(abs(bx)<13.25)
    height=float(v[shank&(abs(bx)>11.2),7].max())
    centre=float(v[shank&(abs(bx)<5.15),7].max())
    assert .79<=centre<=height<=1.21 and height>=1.19
    tf=np.asarray(json.loads(previous(102,'print-keys/qualification.json').read_text())['part']['assembly_to_machine'])
    x,y,z=v[:,0]-tf[0,3],tf[2,3]-v[:,7]+v[:,4]/2,v[:,1]-tf[1,3]
    zone=(v[:,6]==2)&~aux&(abs(x)<15)&(y<37)&(y>-10)&(z>4)&(z<16)
    carrier=np.array([e[zone] for e in (x,y,z,r,v[:,4]/2,r)])
    data['section']=section(carrier,(cloud,height,centre))
    data['bridge']=check_bridge(carrier)
    # Check the material crossing both loops, with a bonded landing on
    # either side of each bridge. Ignore nearby removable supports.
    layer=np.rint(v[:,7]*5).astype(int)
    for s,key in [(-1,'left'),(1,'right')]:
        use=(pick&~aux&(px*s>8)&(px*s<10.7)&(py>25.8)&(py<33))
        lv=np.unique(layer[use&(abs(py-29.4)<.4)&(pz<11.6)])
        base=np.array([94.,53.+SHIFTS['Touch_Paddle'][1]+25])
        def mask(k,bank=True):
            return footprint(v[use&(layer==k)&bank],base,(160,265))
        common=mask(lv[0])
        backing=[round(float((common&mask(lv[0]-1,bank)).sum()*GRID**2),3) for bank in (py<29.4,py>29.4)]
        for k in lv[1:]:
            common &= mask(k)
        detail=data['section'][key]
        detail.update(sill_layers=lv.tolist(),backing_mm2=backing,continuous_mm2=round(float(common.sum()*GRID**2),3))
        assert len(lv)>=5 and np.all(np.diff(lv)==1) and min(backing)>.5 and detail['continuous_mm2']>5
        assert min(detail[n] for n in ('floor_gap_pressed','side_gap','moving_roof_gap_pressed','white_plug_gap_pressed'))>.45
    prev.write_json(path.parent/'stroke.json',data)
    switch=data['switch']
    assert switch['aligned_clearance_mm']>0 and min(switch['tip_gap_mm'])>-.01 and max(switch['tip_gap_mm'])<.05


if __name__=='__main__':
    assess(Path(sys.argv[1])/'OP1-hinge.gcode.3mf')
