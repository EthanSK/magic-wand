"""Check both native slices, including continuity of the tiny oval contact."""
from design118 import *
from release118 import PLATE,save
from paths117 import (program, backing, cradle_contact, changes, paths106, sections111,
                      inspect114,Image)
from PIL import ImageDraw


def material(v,roles,idx):
    omit=[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))]
    return v[(v[:,6]==idx)&~np.isin(v[:,5],omit)].astype(float)


def board_coords(rows,part):
    t=np.eye(4)
    t[:3]=post.b.board_matrix()
    a=np.linalg.inv(t)@np.linalg.inv(part['assembly_to_machine'])
    return (a[:3]@np.vstack((rows[:,0],rows[:,1],rows[:,7]-rows[:,4]/2,np.ones(len(rows)))))


def contact(rows,part,path):
    # The paddle prints inverted. Slice plane 0.94 is the free tip, not
    # the backing. Include the roof as the first connection in the stack.
    x,y,z=board_coords(rows,part)
    result=[]
    plots=[]
    for h in (.4,.6,.8,.94):
        use=(abs(x)<3.)&(abs(y)<2.)&(abs(rows[:,7]-h)<.001)
        layer=Image.new('L',(600,400))
        draw=ImageDraw.Draw(layer)
        for a,b,r in zip(x[use],y[use],rows[use,3]*.5):
            i,j=300+a*100,200-b*100
            draw.ellipse((i-r*100,j-r*100,i+r*100,j+r*100),255)
        inside=np.asarray(layer)>0
        components=layer.copy()
        count=0
        while components.getbbox():
            rr,cc=np.argwhere(np.asarray(components)>0)[0]
            ImageDraw.floodfill(components,(int(cc),int(rr)),0)
            count+=1
        common=(inside & prev) if plots else inside
        # Require actual plastic right across the middle of the depression.
        centre=inside[188:194,231:363]
        area=inside.sum()/10000
        print('Pad',h,count,area,common.sum()/10000,centre.mean(),flush=True)
        assert count==1 and centre.all()
        assert area>(8 if h<=.6 else 1.05) and common.sum()>.90*inside.sum()
        result.append(dict(z_mm=h,area_mm2=round(float(area),4),
                           bonded_mm2=round(float(common.sum()/10000),4) if plots else None,
                           islands=int(count),centre_filled=True))
        plots.append(inside)
        prev=inside
    Image.fromarray(np.vstack([np.hstack(plots[:2]),np.hstack(plots[2:])])).save(path)
    return result


def journals(v,roles,ids,parts):
    # Compare the deposited vertical diameter on both sides of the curve.
    carrier=material(v,roles,ids['Key_Carrier'])
    x,y,z=board_coords(carrier,parts['Key_Carrier'])
    t=np.eye(4)
    t[:3]=post.b.board_matrix()
    results={}
    for i,name in enumerate(('OP1_Rounded_End_Post','OP1_Connector_End_Post')):
        px,py=post.EYES[i]
        stem=material(v,roles,ids[name])
        a,b,c=board_coords(stem,parts[name])
        mask=(c>7.78)&(c<8.90)
        rim=np.hypot(a[mask]-px,b[mask]-py)+stem[mask,3]*.5
        # The carrier prints on edge. Its layer height occupies Y and its
        # bead width occupies X. Sample the sides normal to the printer X
        # axis so neither dimension is counted twice.
        dx,dy=(t[:2,:2]@np.vstack((x-px,y-py)))
        sel=(abs(dy)<.15)&(z>7.78)&(z<8.90)
        edges=[float(np.min(dx[sel&(s*dx>0)]*s-carrier[sel&(s*dx>0),3]*.5)) for s in (-1,1)]
        span=sum(edges)
        size=float(2*rim.max())
        print(name,edges,span,size,flush=True)
        assert 3.30<span<3.75 and 3.15<size<3.50 and span-size>.01
        results[name]=dict(bore_mm=round(span,4),max_post_mm=round(size,4),diameter_difference_mm=round(span-size,4))
    return results


def inspect(work):
    parts=read(PLATE/'layout.frame.json')['parts']
    guide=read(NEW)
    for name in NAMES:
        item=parts[name]
        assert sha(PLATE/item['source'])==item['source_sha256']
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
        button=contact(material(v,roles,ids['Touch_Paddle']),parts['Touch_Paddle'],folder/'oval.png')
        fit=journals(v,roles,ids,parts)
        contacts=cradle_contact(v,roles,folder/'contact.png',ids)
        assert contacts['backed_by_part_mm2']>1900 and contacts['second_join_mm2']>450
        assert contacts['unconnected_rim_mm2']<1
        cols=paths106.analyse(rows[rows[:,6]==ids['Key_Carrier']],roles)
        assert len(cols)==8
        for rib in cols.values():
            assert -.12<rib['minimum_radial_gap_mm']<0 and rib['layers_close_to_collar']>=2
            assert all(-.12<gap<0 for gap in rib['gap_per_rib_mm'].values())
        del rows
        left=backing(v,roles,mat,folder/'left-fork.png')
        features=sections111.check(v,roles,{'parts':parts},{n:n for n in ids},ids)
        result[k]=dict(archive=sha(native),contact=contacts,features=features,socket_collars=cols,
                       journals=fit,left_arm=left,contact_layers=button)
        del v
    save(PLATE/'interfaces.json',result)
    inspect114.GUIDE,inspect114.OUT,inspect114.PLATE=NEW,OUT,PLATE
    inspect114.inspect(work)


if __name__=='__main__':
    inspect(Path(sys.argv[1]))
