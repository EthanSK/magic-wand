"""Read both Studio exports. Measure the actual guide walls, bores and contact."""
from hashlib import sha256
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from design119 import *
from release119 import PLATE, LAYOUT, KIT, checks
from paths118 import contact, cradle_contact, program, sections111, Image
from kit111 import save, PROFILE

def measure(rows, roles, frame, folder):
    from sections111 import over_button
    from PIL import ImageDraw
    sc=Scene(NEW,'pin_hinge')
    basis,centre,half=axes(sc.at('switch'))
    # Invert placement for every path, including support and brim. Each row
    # describes a circular line footprint and the full printed layer height.
    mat=np.linalg.inv(frame['assembly_to_machine'])
    coords=mat[:3]@np.vstack((rows[:,0],rows[:,1],rows[:,7]-rows[:,4]/2,np.ones(len(rows))))
    x,y,z=coords
    r=rows[:,3]*.5
    h=rows[:,4]*.5
    outside=np.isin(rows[:,5],[i for i,name in enumerate(roles) if name.startswith(('Support','Brim','Skirt','Raft'))])
    u,v=basis.T@(coords[:2]-centre[:,None])
    # Both long side guides, all filled layers down to the flared entry.
    stats=[]
    for side in (-1,1):
        band=(u*side>half-.65)&(u*side<half+3.2)&(abs(v)<2.45)&(z-h>15.25)&(z+h<18.77)
        for depth in np.unique(rows[band,7]):
            use=band&(rows[:,7]==depth)
            width=(u*side-r-half)[use].min()
            solid=(u*side+r-half)[use].max()-width
            assert width>.37 and solid>1.45,(depth,side,width,solid)
            assert not any(outside[use] & (abs(u[use])<half+1.))
            stats.append([side,round(float(depth),3),round(float(width),4),round(float(solid),4)])
        run=[item for item in stats if item[0]==side]
        assert len(run)>=14 and .37<min(t[2] for t in run)<.65
        # The tip transition at 0.94 uses a single taller layer to 1.20.
        # Verify the next extrusion actually spans each step, with no gap.
        for lo,hi in zip(run,run[1:]):
            heights=rows[band & (abs(rows[:,7]-hi[1])<.0001),4]
            assert hi[1]-lo[1]<=heights.min()+.002 and hi[1]-lo[1]<.27, (lo,hi,heights.min())
    # The OP1 rectangle and the moving button must have room at full travel.
    rec=read(sections111.OUT/'design111.json')
    switch=over_button(np.c_[coords.T,r,2*h],rec)
    print('switch',switch,flush=True)
    assert switch['worst_case_mm']>.08 and max(map(abs,switch['reach_error_mm']))<.025
    # Shaft runs along X. Restrict to the knuckles and compare the deposited
    # envelope with the full diameter of the shaft's round journal.
    yz=read(OUT/'fit.json')['hinge']['pivot_yz_mm']
    shaft=np.hypot(np.maximum(0,abs(y-yz[0])-r),np.maximum(0,abs(z-yz[1])-h))
    # Read open paths before and after separating removable support.
    def passage(distance,roi):
        result={}
        for key,mask in [('all',roi),('clean',roi&~outside)]:
            assert np.count_nonzero(mask)>60
            result[key]=round(float(distance[mask].min()),4)
        return result
    holes={}
    for side in [-1,1]:
        lateral=(side*x>2.95)&(side*x<6.8)
        holes['axle'+str(side)]=passage(shaft,lateral&(y>33.))
        # Two post holes in the touch board shelf.
        radial=np.hypot(x-side*7.75,y-16.65)-r
        holes['post'+str(side)]=passage(radial,(radial<3.)&(z+h>17.85))
        # The slide passes through the eyes on the underside.
        bar=sc.at('paddle_stop') ^ prior.box((min(side*8.6,side*10.1),28.,8.),(max(side*8.6,side*10.1),31.,15.))
        bb=bar.bounding_box()
        mask=(side*x+r>8.60)&(side*x-r<10.1)&(y+r>bb[1])&(y-r<bb[4])
        vertical=np.maximum(z-h-bb[5],bb[2]-z-h)
        holes['bar'+str(side)]=passage(vertical,mask)
    print('bores',holes,flush=True)
    for k,val in holes.items():
        assert val['clean'] > (1.45 if k.startswith('axle') else 1.29 if k.startswith('post') else .25),(k,val)
    # View along the pin. Gold is installed, blue is disposable, red marks
    # the centre of the axle. Also show both pads at mid-height from below.
    img=Image.new('RGB',(1080,510),'#161c23')
    draw=ImageDraw.Draw(img)
    def dots(sel,xx,yy,rr,rh):
        for i in np.flatnonzero(sel):
            draw.ellipse((xx[i]-rr[i],yy[i]-rh[i],xx[i]+rr[i],yy[i]+rh[i]),fill='#57cbd6' if outside[i] else '#f6c55c')
    dots((abs(z-16.6)<.105)&(abs(u)<8)&(abs(v)<7.5),252+u*29,250-v*29,r*29,r*29)
    dots((x>3.4)&(x<6.6)&(y>33.7),830+(y-37.9)*41,285-(z-12.7)*41,r*41,h*41)
    draw.ellipse((827,282,833,288),fill='red')
    img.save(folder/'sections.png')
    return dict(guide_rows=stats,holes_mm=holes,switch=switch)


def inspect(folder):
    path=folder/'Complete.gcode.3mf'
    native=read(path.with_suffix('.native.json'))
    assert native['archive_sha256']==sha(path) and native['return_code']==0
    assert len(native['plates'])==1 and not native['plates'][0]['warning_message']
    raw,ids=program(path)
    assert list(ids)==NAMES
    checks.NAMES=NAMES
    baseline=checks.check_layout(LAYOUT)
    with ZipFile(path) as z:
        config=json.loads(z.read(PROFILE))
        xml=ET.fromstring(z.read('Metadata/slice_info.config'))
        checks.native_plate(xml,NAMES)
        for key in ('plate_1.png','top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        for key in ('timelapse_type','enable_prime_tower','filament_colour','filament_type','printer_model','nozzle_diameter','curr_bed_type'):
            assert config[key]==baseline[key]
        assert config['printer_model']=='Bambu Lab A1 mini' and config['nozzle_diameter']==['0.4']
        assert config['curr_bed_type']=='Textured PEI Plate' and config['filament_type']==['PETG']
        assert config['nozzle_temperature']==['245'] and config['textured_plate_temp']==['60']
        gcode=sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    checks.audit(path, LAYOUT, folder/'machine.json', expected=set(NAMES))
    tower=checks.measure(path)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    points,roles,_=checks.q.extrusion_points(raw,.046)
    assert (points[:,:2]-points[:,3:4]/2).min()>0 and (points[:,:2]+points[:,3:4]/2).max()<180
    prime=points[:,5]==roles.index('Prime tower')
    assert np.array_equal(np.unique(points[prime,7]),np.unique(points[:,7]))
    # Bambu can omit the object label for a single part. The archive has
    # exactly one selected part and the separate Smooth timelapse tower.
    part=points[~prime].astype(float)
    part[:,6]=ids[NAMES[0]]
    layer=checks.footprint_stats(part,roles)
    print('footprint',layer,flush=True)
    assert not layer['floating'] and layer['second_layer_join_mm2']>450
    frame=read(LAYOUT.with_suffix('.frame.json'))['parts'][NAMES[0]]
    assert frame['source_sha256']==sha(PADDLE)
    foot=cradle_contact(part,roles,folder/'contact.png',ids)
    assert foot['backed_by_part_mm2']>1900 and foot['unconnected_rim_mm2']<1
    body=part[~np.isin(part[:,5],[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Raft'))])]
    oval=contact(body,frame,folder/'oval.png')
    guide=measure(part,roles,frame,folder)
    return dict(archive=sha(path),gcode=gcode,native=native,footprint=layer,contact=foot,oval=oval,tower=tower,
                guide=guide,machine=read(folder/'machine.json'),views={k:sha(folder/k) for k in
                ['top_1.png','plate_1.png','sections.png','oval.png','contact.png']})


if __name__=='__main__':
    work=Path(sys.argv[1])
    proof={'layout':sha(LAYOUT),'model':sha(PADDLE),'physical_fit_verified':False}
    for key in ['primary','reopened']:
        proof[key]=inspect(work/key)
    assert proof['primary']['footprint']['layers']==proof['reopened']['footprint']['layers']
    save(PLATE/'checks.json',proof)
