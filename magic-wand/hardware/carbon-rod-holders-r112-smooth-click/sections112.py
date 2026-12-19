"""Check actual paths at the openings, guides, fingertip guard and thumb edge."""
from pathlib import Path
from zipfile import ZipFile
import sys
import numpy as np
from design112 import OUT, FREE, LIP_DEPTH
from kit111 import read, digest, save
import paths106

PLATE=OUT/'plate'


def section(path,parts,return_band=(4.45,7.58)):
    with ZipFile(path) as z:
        raw=z.read('Metadata/plate_1.gcode').decode()
    carrier=np.asarray(parts['Key_Carrier']['assembly_to_machine'])
    paddle=np.asarray(parts['Touch_Paddle']['assembly_to_machine'])
    _,roles,v=paths106.read(raw,carrier)
    # Include every role, even interfaces and print-only fixtures. The two
    # orientations place bead width along XZ for the deck and XY for the lid.
    def local(frame,bounds):
        origin=frame[:3,3]
        region=np.all(np.abs(v[:,[0,1,7]]-origin)<bounds,axis=1)
        a=v[region].astype(float)
        xyz=(a[:,[0,1,7]]-origin-[0,0,.5]*a[:,4,None])@frame[:3,:3]
        assert len(a)>2000
        return np.c_[xyz,a[:,3:5]/2,a[:,5]]
    deck=local(carrier,[34,18,49])
    cap=local(paddle,[14,12,22])
    helpers=[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))]
    x,y,z,r,h,t=deck.T
    u,v,w,s,a,b=cap.T
    result={}
    for side in (-1,1):
        mid=(y+h>26.4)&(y-h<32.62)&(z+r>4.95)&(z-r<11.12)
        # Include greater than the actual 8.36..10.33 moving loop, with the
        # hinge's side travel and a further allowance for the sampled paths.
        nearby=mid&(x*side>5.5)&(x*side<13.4)
        inside=nearby&(x*side+r>8.10)&(x*side-r<10.59)
        outer=nearby&(x*side>=10.59)
        inner=nearby&(x*side<=8.10)
        lands=[len(np.unique(y[mask])) for mask in (inner,outer)]
        print('Slot',side,lands,'inside',inside.sum(),np.unique(t[inside]),flush=True)
        assert min(lands)>=30 and not inside.any()
        clear=min(8.36-np.max((side*x+r)[inner]),np.min((side*x-r)[outer])-10.33)
        # Check both straight faces over the full-height part of each guide.
        rails=(y>=-3.1)&(y<=.5)&(z>12.6)&(z<16.46)&(side*x>9.5)&(side*x<12.55)
        runners=(v>-3.5)&(v<.9)&(w>13.5)&(w<16.35)&(side*u>8.95)
        room=np.min((side*x-r)[rails])-np.max((side*u+s)[runners])
        fixed=np.unique(y[rails&~np.isin(t,helpers)])
        sliding=np.unique(w[runners&~np.isin(b,helpers)])
        print('Guide',side,len(fixed),len(sliding),room,flush=True)
        assert len(fixed)>=16 and len(sliding)>=12
        assert .24<room<FREE+.12 and clear>.30
        result[str(side)]=dict(slot_wall_layers=lands,loop_clearance_mm=round(float(clear),4),
            guide_clearance_mm=round(float(room),4),fixed_layers=len(fixed),moving_layers=len(sliding))
    # Check the full run across the lower lip and the two rounded ends.
    edge=(v< -7.6)&(w>19.36)&(w<20.32)&~np.isin(b,helpers)
    depths=[]
    for level in np.unique(w[edge]):
        take=edge&(w==level)
        for k in np.arange(-10.5,10.51,.25):
            cross=take&(abs(u-k)<s)
            reach=np.sqrt(s[cross]**2-(u[cross]-k)**2)
            depths.append(max(v[cross]+reach)-min(v[cross]-reach))
    print('Lip',len(depths),min(depths),max(depths),flush=True)
    assert len(depths)>=340 and min(depths)>LIP_DEPTH-.32
    result['lip']=dict(sections=len(depths),minimum_depth_mm=round(float(min(depths)),4))
    # The new curve rejoins the existing guard at both ends. Inspect each
    # intervening layer, including the outer turn, for a substantial strand.
    arc=(x<-23.6)&(x>-27.5)&(y>return_band[0])&(y<return_band[1])&(z>-.55)&(z<2.32)&~np.isin(t,helpers)
    layers=np.unique(y[arc])
    span=[max((z+r)[arc&(y==k)])-min((z-r)[arc&(y==k)]) for k in layers]
    print('Return',len(layers),min(span),flush=True)
    assert len(layers)>=14 and min(span)>2.0
    result['return']=dict(layers=len(layers),min_z_span_mm=round(float(min(span)),4))
    return dict(archive=digest(path),checks=result)


def check(work,plate=PLATE,**options):
    parts=read(plate/'layout.frame.json')['parts']
    report={label:section(work/label/'Complete.gcode.3mf',parts,**options) for label in ('primary','reopened')}
    save(plate/'clearances.json',report)


if __name__=='__main__':
    check(Path(sys.argv[1]))
