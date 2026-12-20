"""Inspect the printed shape at both socket paths, the foot, stop bar and switch."""
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import numpy as np
from PIL import Image

from design115 import OUT, box, read, sha, arm, Scene
import inspect113 as bench
from inspect113 import paths106, routes, jaws

GUIDE = OUT/'assembly-guide.json'
PLATE = OUT/'plate'
# The upper socket now starts further out. Pad the mask on that side.
ORIGIN = np.array([-37.,-8.])
SIZE = (200,410)


def geometry(key):
    result = jaws(key,box((-30.,.1,-3.),(-5.15,20.395,5.02)))
    body = key.part('carrier')
    root = body ^ box((-7.84,16.38,-.4),(-4.83,19.81,8.9))
    # Independent sections of the actual exported post and its junction.
    band = np.arange(.05,8.70,.05)
    areas = [root.slice(z).area() for z in band]
    result.update(root_sections=len(areas),root_mm2=round(min(areas),4),
                  rod_mm=round(arm().min_gap(Scene(GUIDE,'pin_hinge').part('rod'),2.),4),
                  rail_offset_y_mm=round(20.4-arm().bounding_box()[4],4))
    print('Base',result,flush=True)
    return result


def windows(points,roles,frame,part_id):
    # The touch paddle prints upside down. Measure both openings from the
    # actual layer faces. The bar crosses at y=28.2 to 30.6, z=11.32 to 12.32.
    mat=np.array(frame['assembly_to_machine'])
    assert np.allclose(mat[:3,:3],np.diag([-1,1,-1]))
    q=points[(abs(points[:,0]-mat[0,3])<13)&(points[:,1]>mat[1,3]-12)&(points[:,1]<mat[1,3]+35)].astype(float)
    x,y,z=((q[:,[0,1,7]]-mat[:3,3])@mat[:3,:3]).T
    h=q[:,4]
    radius=q[:,3]/2
    model=q[:,6]==part_id
    aux=np.isin(q[:,5],[i for i,r in enumerate(roles) if r.startswith('Support')])
    model &= ~np.isin(q[:,5],[i for i,r in enumerate(roles) if r.startswith(('Support','Brim','Prime tower','Raft','Skirt'))])
    result=[]
    for side in (-1,1):
        core=(abs(x-side*9.35)<.8+radius)&(abs(y-29.4)<1.20+radius)
        lower=core&model&(z<11.32)
        upper=core&model&(z>=11.32)
        sill=max(z[lower]+h[lower])
        ceiling=min(z[upper])
        trapped=core&aux&(z<ceiling-.01)&(z+h>sill+.01)
        row=dict(side=side,opening_mm=round(ceiling-sill,3),lower_wall_mm=round(sill-min(z[lower]),3),
                 lower_layers=len(np.unique(z[lower])),under_bar_mm=round(11.32-sill,3),
                 over_bar_mm=round(ceiling-12.32,3),support_points=int(trapped.sum()))
        result.append(row)
    wall=model&(abs(x)<10.6)&(y<7.55)&(z<17.65)
    nose=round(float(min(y[model]-radius[model])),4)
    print('Stop and switch',result,nose,flush=True)
    return dict(windows=result,front_y_mm=nose,wall_layers=len(np.unique(z[wall])))


def key_sections(path,plate_folder):
    parts=read(plate_folder/'layout.frame.json')['parts']
    frame=np.array(parts['Key_Carrier']['assembly_to_machine'])
    with ZipFile(path) as z:
        ids={p.get('name'):int(p.get('identify_id')) for p in
             ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')}
        _,roles,v=paths106.read(z.read('Metadata/plate_1.gcode').decode(),frame)
    record=windows(v,roles,parts['Touch_Paddle'],ids['Touch_Paddle'])
    # Prove Studio preserved the 0.14/0.26 pair on all parts including
    # the tower when opening and slicing the saved project again.
    record['early_z_mm']=np.round(np.unique(v[v[:,7]<1.41,7]).astype(float),4).tolist()
    x,z,h=(v[:,[0,1,7]]-frame[:3,3]).T
    # Check the full through recesses on the fixed deck, including supports.
    # Use every layer in the sweep of the moving windows, on both sides.
    section=(h< -26.39)&(h+v[:,4]> -32.63)&(z>4)&(z<12.1)&(abs(x)<14)
    sx=x[section].astype(float)
    sz=z[section].astype(float)
    widths=v[section,3]/2
    band=(sz+widths>4.95)&(sz-widths<11.12)
    record['through_slots']=[]
    for sign in (-1,1):
        u=sign*sx
        inner=band&(u>5.5)&(u<=8.10)
        outer=band&(u>=10.59)&(u<13.4)
        hits=band&(u+widths>8.10)&(u-widths<10.59)
        walls=[len(np.unique(h[section][mask])) for mask in (inner,outer)]
        room=min(8.36-max((u+widths)[inner]),min((u-widths)[outer])-10.33)
        record['through_slots'].append(dict(side=sign,wall_layers=walls,blocked=int(hits.sum()),
                                            side_gap_mm=round(float(room),4)))
    helpers=[i for i,n in enumerate(roles) if n.startswith('Support')]
    support=np.isin(v[:,5],helpers)
    solid=(v[:,6]==ids['Key_Carrier'])&~support
    # Both former key guides must be gone even in the toolpaths.
    seats=solid&(abs(abs(x)-11.53)<.74)&(h<3.60)&(h>-6.25)&(z<16.7)
    record['seat_top_mm']=round(float(max(z[seats]+v[seats,3]/2)),4)
    a=v[(solid|support)&(x>-34.5)&(x<3)&(z>-7)&(z<11)&(h<-.2)&(h>-36.65)].astype(float)
    a[:,:2]-=frame[:2,3]
    levels=np.rint(a[:,7]/.2).astype(int)
    return record,frame,helpers,a,levels


def plate(path,masks):
    record,frame,helpers,a,levels=key_sections(path,PLATE)
    shots,backing,access,screened,gaps,joint,stem=[],[],[],[],[],[],[]
    slides=set(range(31))
    # Check whether splitting temporary material into bands lets it slide
    # out intact per band. Model a staggered peel as a separate test.
    sections=[]
    peel=set(range(1,11))
    last=under=previous=np.zeros(SIZE,bool)
    for k in np.unique(levels):
        p=a[levels==k]
        y=frame[2,3]-p[0,7]+p[0,4]/2
        aux=np.isin(p[:,5],helpers)
        blue=paths106.footprint(p[aux],ORIGIN,SIZE)
        model=paths106.footprint(p[~aux],ORIGIN,SIZE)
        for name,rows in masks.items():
            corridor=rows[round(y*10)-1:round(y*10)+1].any(0)
            item=record.setdefault(name,dict(layers=0,solid_hits=0,support_hits=0))
            item['layers']+=int(corridor.any())
            item['solid_hits']+=int((model & corridor).sum())
            item['support_hits']+=int((blue & corridor).sum())
        # The arm passes behind the pouch until the pack's inner edge.
        if 12.15<=y+.1 and y<20.4:
            band=p[(~aux)&(p[:,0]>-19.8)&(p[:,0]<-8.)&(p[:,1]<1.5)]
            if len(band):
                gaps.append(float(1.07-max(band[:,1]+band[:,3]/2)))
        if 11.2<y<18.8:
            joint.append(int((model & last)[48:92,162:318].sum())*.01)
        if 17.35<y<18.85:
            # Through the stem on its way into the deck, not the rod collar.
            stem.append(int(model[93:143,299:318].sum())*.01)
        if 10.1<y<19.5:
            strip=p[(~aux)&(p[:,0]>-21.)&(p[:,0]<-5.16)&(p[:,1]<.56)]
            centres=np.rint((strip[:,:2]-ORIGIN)*10).astype(int)
            backed=last|under
            free=centres[~backed[centres[:,1],centres[:,0]]]
            if len(free):
                pts=np.argwhere(backed)[:,::-1]
                dist=max(np.min(np.sum((pts-q)**2,axis=1)) for q in np.unique(free,axis=0))
                backing.append((int(k),round(float(np.sqrt(dist))*.1,3)))
        # Explore a common lateral release before pulling the temporary
        # column away from the deck. Exclude the separate rod fixture.
        region=np.zeros_like(blue)
        region[35:110,142:297]=blue[35:110,142:297]
        if 10.42<y<36.5 and region.any():
            iz,ix=np.nonzero(region)
            shadow=np.maximum.accumulate(model,axis=0)
            valid=set()
            for shift in range(31):
                if model[iz,ix-shift].any():
                    break
                if not shadow[iz,ix-shift].any():
                    valid.add(shift)
            slides &= valid
            sections.append((int(k),valid))
            # Translation in each XZ plane in 0.1 mm increments, then
            # check the shadow after passing the lowest arm surface.
            for rate in sorted(peel):
                for drop in range(1,61):
                    shift=rate*drop/10
                    rows=iz-drop
                    live=rows>=0
                    if any(model[rows[live],ix[live]-delta].any()
                           for delta in {int(shift),int(np.ceil(shift))}):
                        peel.remove(rate)
                        break
                else:
                    if shadow[rows[live],ix[live]-int(shift)].any():
                        peel.remove(rate)
            if 0 not in valid:
                screened.append(int(k))
            access.append(int(k))
        if k in (80,104,110,111,112,114,116,118,120,122,124,126,128,130,132,134,136,138,140,142,144,148,152,160):
            shot=np.zeros((*SIZE,3),np.uint8)
            shot[model]=[238,171,77]
            shot[blue]=[66,180,255]
            shots.append(shot[::-1])
        under,previous,last=previous,blue,model
    Image.fromarray(np.vstack([np.hstack(shots[i:i+4]) for i in range(0,len(shots),4)])).save(path.parent/'return.png')
    groups=[]
    for layer,valid in sections:
        if groups and valid & groups[-1][2]:
            groups[-1][1]=layer
            groups[-1][2]&=valid
        else:
            groups.append([layer,layer,valid.copy()])
    record['separate_support_bands']=[dict(layers=[lo,hi],min_outward_mm=min(ok)/10 if ok else None)
                                      for lo,hi,ok in groups]
    record['diagonal_release_dx_per_drop']=[v/10 for v in sorted(peel)]
    record.update(pouch_layers=len(gaps),pouch_gap_mm=round(min(gaps),4),
        joint_layers=len(joint),minimum_overlap_mm2=round(min(joint),4),
        stem_layers=len(stem),minimum_stem_mm2=round(min(stem),4),
        backing_mm=sorted(backing,key=lambda v:-v[1])[:5],outside_support_layers=len(access),
        straight_lift_screened=screened,clear_outward_shifts_mm=[v/10 for v in sorted(slides)])
    print(path.parent.name,record,flush=True)
    return dict(archive=sha(path),checks=record)


def inspect(work):
    key=Scene(GUIDE,'key')
    report=dict(guide=sha(GUIDE),physical_fit_verified=False,geometry=geometry(key),paths={})
    masks={}
    original=bench.ORIGIN,bench.SIZE
    try:
        bench.ORIGIN,bench.SIZE=ORIGIN,SIZE
        for name,wire,samples,data in routes(key,GUIDE):
            report['paths'][name]=data
            masks[name]=bench.sweep(wire,samples)
    finally:
        bench.ORIGIN,bench.SIZE=original
    report['slices']={k:plate(work/k/'Complete.gcode.3mf',masks) for k in ('primary','reopened')}
    (OUT/'inspection.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    inspect(Path(sys.argv[1]))
