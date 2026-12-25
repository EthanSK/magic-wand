"""Read deposited paths in installed coordinates in both independent Studio slices."""
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
import sys
from zipfile import ZipFile
import numpy as np
from PIL import Image,ImageDraw
from design135 import NEW,OUT,PRIOR,sha,read,Scene,CHANGES,RISE,RADIUS
from plate135 import LAYOUT,PLATE,KIT,FIXTURES,NAME,CREDIT,CENTRE,PITCH
from kit111 import save
import audit121 as old
from audit120 import oval
from audit108 import checks
from design119 import axes
from design125 import box, CX, CY


def layers(rows,mask,x,y,spec):
    """Rasterise actual extrusions for the four stops and the removable tag. — GPT-6.3 Astra"""
    a,b,c,d,res=spec
    im=Image.new('L',(round((c-a)*res),round((d-b)*res)))
    draw=ImageDraw.Draw(im)
    for u,v,w in zip(x[mask],y[mask],rows[mask,3]):
        i,j,r=(u-a)*res,(d-v)*res,w*res/2
        draw.ellipse((i-r,j-r,i+r,j+r),fill=255)
    return im


def details(body,frame,folder):
    x,y,z=old.local(body,frame)
    r=body[:,3]*.5
    height=body[:,7]
    tag=(abs(x)<16)&(y<-9.6)
    for h in (.4,.6,.8):
        img=layers(body,tag&(abs(height-h)<.001),-x,y,(-16.,-15.6,16.,-9.4,30))
        img.save(folder/f'mark-{h}.png')
        inside=np.asarray(img)[50:-50,64:-64]>0
        print('Tag',h,inside.mean(),flush=True)
        assert (inside.mean()>.96 if h==.4 else .52<inside.mean()<.94)
    _,_,_,mx,my,_=Scene(NEW,'press').at('sensor',-1).bounding_box()
    # Signed distance to the outside of the PCB around both top corners.
    gap=np.hypot(np.maximum(abs(x)-mx+RADIUS,0),np.maximum(y-my+RADIUS,0))-RADIUS-r
    record={}
    for sign in (-1,1):
        for end in (False,True):
            x0,y0=(9.80,26.56) if end else (11.0,19.20)
            region=(sign*x>x0)&(y>y0)&(y<y0+(1.46 if end else 2.5))
            # Separate guide paths from the lower tear-away pad by their
            # radial distance to the seat. Require print through to the root.
            images=[]
            key=('left' if sign<0 else 'right')+(' corner' if end else ' side')
            stats=[]
            for h in (.2,.4,.6,.8,1.):
                take=region&(abs(height-h)<.001)
                select=take&(gap>-.12) if h<.99 else take
                assert select.any(),(key,h)
                spec=(x0-.6,y0-.55,x0+2.,y0+2.85,100)
                img=layers(body,select,sign*x,y,spec)
                pix=np.asarray(img)>0
                support=(pix&images[-1]).sum()/images[-1].sum() if images else 1.
                images.append(pix)
                stats.append([h,round(float(pix.sum()/1e4),3),round(float(support),3),
                              round(float(gap[select].min()),4)])
            print(key,stats,flush=True)
            Image.fromarray(np.hstack(images)).save(folder/(key+'.png'))
            assert all(a>.55 and bond>.85 and .035<clear<.25 for _,a,bond,clear in stats[:-1])
            assert stats[-1][2]>.86
            record[key]=stats
    return record


def openings(rows,roles,frame):
    """Check the actual R135 hinge, clip holes, switch walls and slide. — GPT-6.3 Astra"""
    scene=Scene(NEW,'pin_hinge')
    x,y,z=old.local(rows,frame)
    r,h=rows[:,3]/2,rows[:,4]/2
    geometry=~np.isin(rows[:,5],[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Raft'))])
    # The sacrificial pad and its tag end at the original seating plane.
    model=geometry&(rows[:,7]>RISE+.001)
    _,py,pz=np.asarray(scene.at('hinge_pin').bounding_box()).reshape(2,3).mean(0)
    base,centre,half=axes(scene.at('switch'))
    u,v=base.T@(np.vstack((x,y))-centre[:,None])
    result={}
    for sign in (-1,1):
        def bore(tag,dist,mask,minimum):
            assert (mask&model).sum()>60
            clean=float(dist[mask&model].min())
            assert clean>minimum,(tag,clean)
            result[tag+str(sign)]=dict(clean=round(clean,4),including_support=round(float(dist[mask].min()),4))
        shaft=np.hypot(np.maximum(0.,abs(y-py)-r),np.maximum(0.,abs(z-pz)-h))
        bore('axle',shaft,(sign*x>2.95)&(sign*x<6.8)&(y>33.),1.45)
        radial=np.hypot(x-sign*CX,y-CY)-r
        bore('post',radial,(radial<3.)&(z+h>17.85),1.29)
        bar=scene.at('paddle_stop')^box((min(sign*8.6,sign*10.1),28.,8.),(max(sign*8.6,sign*10.1),31.,15.))
        assert not bar.is_empty()
        bb=bar.bounding_box()
        bore('bar',np.maximum(z-h-bb[5],bb[2]-z-h),(sign*x+r>8.6)&(sign*x-r<10.1)&(y+r>bb[1])&(y-r<bb[4]),.25)
        wall=(sign*u>half-.65)&(sign*u<half+3.2)&(abs(v)<2.35)&(z-h>11.25)&(z+h<18.70)
        assert model[wall].all()
        gaps=(sign*u-r-half)[wall]
        assert .07<gaps.min()<.31
        result['switch_wall'+str(sign)]=round(float(gaps.min()),4)
    print('Openings',result,flush=True)
    return result


def audit(folder):
    src=folder/'Complete.gcode.3mf'
    native=read(src.with_suffix('.native.json'))
    assert native['return_code']==0 and native['archive_sha256']==sha(src)
    assert len(native['plates'])==1 and not native['plates'][0]['warning_message']
    with ZipFile(src) as archive:
        raw=archive.read('Metadata/plate_1.gcode')
        for name in ('plate_1.png','top_1.png'):
            (folder/name).write_bytes(archive.read('Metadata/'+name))
    frame=read(LAYOUT.with_suffix('.frame.json'))['parts'][NAME]
    assert frame['source_sha256']==sha(CHANGES['cap'])
    part,roles,ids,body=old.points(src)
    fit=openings(part,roles,frame)
    roots=checks.footprint_stats(part,roles)
    print('Roots',str(roots)[:390],flush=True)
    guides=details(body,frame,folder)
    assert not roots['floating'] and roots['second_layer_join_mm2']>450,roots
    # The seat is raised above a removable pad. Move the inspection datum
    # to that seat for the established oval and rail gauges.
    local=deepcopy(frame)
    local['assembly_to_machine'][2][3]-=RISE
    clean=body[body[:,7]>RISE+.001].copy()
    clean[:,7]-=RISE
    old.model.NEW=NEW
    crown=oval(clean,local,folder/'oval.png')
    reach=old.engagement(clean,local)
    rails=old.rails(clean,local,folder/'rail-sections.png')
    assert all(a['through_layers']>=18 and a['min_section_mm2']>9 for a in rails.values())
    print('Reach',reach,flush=True)
    print('Sections',[(k,a['min_section_mm2'],a['through_layers']) for k,a in rails.items()],flush=True)
    checks.audit(src,LAYOUT,folder/'machine.json',expected={NAME})
    tower=checks.measure(src)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    return dict(archive=sha(src),gcode_sha256=sha256(raw).hexdigest(),footprint=roots,
                openings_mm=fit,corner_layers=guides,oval=crown,reach=reach,rails=rails,tower=tower,
                machine=read(folder/'machine.json'),native=native)


def main(work):
    checks.NAMES=[NAME]
    cfg=checks.check_layout(LAYOUT,FIXTURES)
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
    record=dict(guide=sha(NEW),layout=sha(LAYOUT),physical_fit_verified=False,credit=CREDIT)
    for k in ('primary','reopened'):
        record[k]=audit(work/k)
        save(work/(k+'.json'),record[k])
    assert record['primary']['footprint']['layers']==record['reopened']['footprint']['layers']
    assert read(OUT/'fit.json')['guide']==sha(NEW)
    assert all(record[k]['machine']['machine']['passed'] for k in ('primary','reopened'))
    save(PLATE/'checks.json',record)
    files=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),OUT/'fit.json']
    output=checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,{NAME},files)
    assert sha(output)==read(PLATE/'print-only.json')['sha256']
    with ZipFile(output) as z:
        assert z.testzip() is None
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==record['primary']['gcode_sha256']


if __name__=='__main__':
    main(Path(sys.argv[1]))
