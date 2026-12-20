"""Match the printed paths to the blade and upright fittings from R116."""
from zipfile import ZipFile
import hashlib
from xml.etree import ElementTree as ET

from design117 import *
from release117 import PLATE, NAMES
from kit111 import PEGS, HOLDER, save
from plate110 import changes
import inspect114
import sections111
import paths106
from PIL import Image, ImageDraw
from support51 import footprint, GRID

NEW=OUT/'assembly-guide.json'
FITTINGS=['DFR_Post_Bar','OP1_Rounded_End_Post','OP1_Connector_End_Post',*PEGS]
OLD=DONOR/'plate'


def program(file):
    with ZipFile(file) as z:
        xml=ET.fromstring(z.read('Metadata/slice_info.config'))
        assert not xml.findall('.//warning') and not xml.findall('.//warning_message')
        ids={o.get('name'):int(o.get('identify_id')) for o in xml.findall('plate/object')}
        return z.read('Metadata/plate_1.gcode').decode(),ids


def backing(v,roles,mat,path):
    # The vulnerable left arch, from the upper arm through the spreading fork.
    x,z,b=v[:,0]-mat[0,3],v[:,1]-mat[1,3],np.rint(v[:,7]*5).astype(int)
    m=(x>8)&(x<32)&(z>-3)&(z<6)&(b>=85)&(b<179)
    sub=v[m].copy()
    sub[:,:2]-=mat[:2,3]
    kind=[i for i,n in enumerate(roles) if n.startswith('Support')]
    grid=np.array([8.,-4.])
    shape=(110,250)
    a,bands,joins=[],[],[]
    prev=None
    for k in range(85,179):
        layer=sub[np.rint(sub[:,7]*5)==k]
        support=np.isin(layer[:,5],kind)
        def area(sel):
            return paths106.footprint(layer[sel],grid,shape)
        help_area,body=area(support),area(~support)
        if help_area.any():bands.append(k)
        if 122<=k<=163:
            joins.append(float((body&prev).sum())*.01)
        prev=body
        if k in (85,99,112,115,118,120,124,128,132,136,140,144,148,150,152,154,156,158,160,162,164,166,170,174):
            px=np.zeros((*shape,3),np.uint8)
            px[body]=[250,172,70]
            px[help_area]=[68,180,255]
            a.append(px[::-1])
    Image.fromarray(np.vstack([np.hstack(a[i:i+4]) for i in range(0,len(a),4)])).save(path)
    print('Left backing',len(bands),min(joins),flush=True)
    assert bands and min(joins)>.75
    return dict(visible_support_layers=len(bands),min_adjacent_mm2=round(min(joins),3))


def pad(v,roles,mat):
    omit=[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))]
    p=v[~np.isin(v[:,5],omit)].astype(float)
    t=np.eye(4)
    t[:3]=post.b.board_matrix()
    x,y,z,_=np.linalg.inv(t)@np.linalg.inv(mat)@np.array([p[:,0],p[:,1],p[:,7],np.ones(len(p))])
    use=(abs(x)<1.60)&(abs(y)<1.30)&(z<18.79)
    result={}
    for level in np.unique(np.round(z[use],4)):
        m=use&(abs(z-level)<.0001)
        r=p[m,3]*.5
        result[str(level)]=dict(samples=int(m.sum()),width_mm=round(float(max(x[m]+r)-min(x[m]-r)),3),
                height_mm=round(float(max(y[m]+r)-min(y[m]-r)),3))
    print('Actuator layers from underside',result,flush=True)
    assert len(result)>=3
    return result


def cradle_contact(v,roles,target,byname):
    sel=(v[:,6]==byname['Touch_Paddle'])&(v[:,7]<.41)
    p=v[sel]
    origin=np.floor(p[:,:2].min(0))-2
    shape=tuple(np.ceil((p[:,:2].max(0)-origin+2)[::-1]/GRID).astype(int))
    plate=p[p[:,7]<.25]
    omit=[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))]
    body=footprint(plate[~np.isin(plate[:,5],omit)],origin,shape)
    rim=footprint(plate[plate[:,5]==roles.index('Brim')],origin,shape)
    all1=footprint(plate,origin,shape)
    second=footprint(p[(p[:,7]>.25)&~np.isin(p[:,5],omit)],origin,shape)
    image=Image.fromarray(all1.astype('uint8')).copy()
    for y,x in zip(*np.where(second&body)):
        if image.getpixel((int(x),int(y)))==1:
            ImageDraw.floodfill(image,(int(x),int(y)),2)
    backed=np.asarray(image)==2
    assert np.all(backed[second&body]) and backed.any()
    area=lambda m:round(float(m.sum()*GRID**2),2)
    rgb=np.zeros((*shape,3),np.uint8)
    rgb[all1]=[188,60,50];rgb[rim&backed]=[185,130,55];rgb[body]=[61,141,193];rgb[second&body]=[128,224,233]
    Image.fromarray(rgb[::-1]).save(target)
    return dict(all_mm2=area(all1),backed_by_part_mm2=area(backed),rim_connected_to_part_mm2=area(rim&backed),second_join_mm2=area(second&body),unconnected_rim_mm2=area(rim&~backed))


def inspect(work):
    frame=read(PLATE/'layout.frame.json')
    prior=read(OLD/'layout.frame.json')
    guide=read(NEW)
    program0,oldids=program(next(OLD.glob('*-print-only.3mf')))
    assert hashlib.sha256(program0.encode()).hexdigest()==read(OLD/'print-only.json')['gcode_sha256']
    old,oldroles,_=paths106.q.extrusion_points(program0,.045)
    old_contact=cradle_contact(old,oldroles,work/'original.png',oldids)
    reuse=old[np.isin(old[:,6],[oldids[n] for n in FITTINGS])].copy()
    del old
    parts={**prior['parts'],**frame['parts']}
    for name in [*FITTINGS,*NAMES]:
        item=parts[name]
        assert sha((OLD if name in FITTINGS else PLATE)/item['source'])==item['source_sha256']
        assert item['source_sha256'] in guide['sources']['meshes_sha256'].values()
    mat=np.array(parts['Key_Carrier']['assembly_to_machine'],float)
    transform=mat.copy()
    transform[1,3]+=changes()[0]
    result={}
    for k in ['primary','reopened']:
        folder=work/k
        native=folder/'Complete.gcode.3mf'
        raw,ids=program(native)
        assert set(ids)==set(NAMES) and '; wall_generator = arachne' in raw
        rows,roles,v=paths106.read(raw,transform)
        contacts=cradle_contact(v,roles,folder/'contact.png',ids)
        assert contacts['backed_by_part_mm2']>1.2*old_contact['backed_by_part_mm2']
        assert contacts['second_join_mm2']>.99*old_contact['second_join_mm2']
        assert contacts['unconnected_rim_mm2']<1
        cols=paths106.analyse(rows[rows[:,6]==ids['Key_Carrier']],roles)
        assert len(cols)==8
        for rib in cols.values():
            assert -.12<rib['minimum_radial_gap_mm']<0 and rib['layers_close_to_collar']>=2
            assert all(-.12<gap<0 for gap in rib['gap_per_rib_mm'].values())
        del rows
        left=backing(v,roles,mat,folder/'left-fork.png')
        button=pad(v[v[:,6]==ids['Touch_Paddle']],roles,parts['Touch_Paddle']['assembly_to_machine'])
        reused=reuse.copy()
        for i in np.unique(reuse[:,5]).astype(int):
            reused[reuse[:,5]==i,5]=roles.index(oldroles[i])
        assert not set(ids.values())&{oldids[n] for n in FITTINGS}
        ids.update({n:oldids[n] for n in FITTINGS})
        v=np.concatenate([v[np.isin(v[:,6],[ids[n] for n in NAMES if n!='Key_Carrier'])],reused])
        slots={n:sections111.peg_passage(n,v[v[:,6]==ids[n]],roles,parts[n],slot_top=17.70) for n in [HOLDER,*PEGS]}
        seat={}
        for peg in PEGS:
            for side,slot in slots[HOLDER].items():
                assert slot['clear_x_mm']>slots[peg]['width_mm']
                seat[peg+'_'+side]=sections111.seating(v[v[:,6]==ids[HOLDER]],v[v[:,6]==ids[peg]],roles,parts[HOLDER],parts[peg],int(side),slot_top=17.70)
        features=sections111.check(v,roles,{'parts':parts},{n:n for n in ids},ids)
        result[k]=dict(archive=sha(native),contact=contacts,features=features,socket_collars=cols,
                       lock_sections=slots,seating=seat,left_arm=left,contact_layers=button)
        del v
    save(PLATE/'interfaces.json',result)
    inspect114.GUIDE,inspect114.OUT,inspect114.PLATE=NEW,OUT,PLATE
    inspect114.inspect(work)


if __name__=='__main__':
    inspect(Path(sys.argv[1]))
