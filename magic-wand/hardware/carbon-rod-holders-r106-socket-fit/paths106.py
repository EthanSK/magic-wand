"""Check the key socket plastic in Bambu's actual toolpaths. No printer controls."""
from pathlib import Path
import sys
import json
from zipfile import ZipFile
import numpy as np
from review106 import OUT, PRIOR, sha
from audit103 import q, footprint, dilation, lost_islands, GRID

# Centre and radius from round sections of the posed socket mesh. These are
# the two moulded collars, not the switch posts or contact leaf locations.
CENTRES = ((.00616, 5.92394), (5.00616, 3.72394))
RADIUS = 1.45
KEYS = (0,2,3,4)


def sockets():
    guide = json.loads((PRIOR/'assembly-guide.json').read_text())['modules']['key']
    for k in KEYS:
        tf = np.array(guide['steps'][5]['samples'][-1][f'socket_{k}']).reshape(3,4)
        for n,(dx,dy) in enumerate(CENTRES):
            yield f'{k}.{n}', tf[:2,:2] @ (dx,dy) + tf[:2,3]


def read(code,transform):
    points,roles,_ = q.extrusion_points(code, .045)
    assert len(points)>100000 and {'Outer wall','Inner wall'}.issubset(roles)
    assert np.allclose(transform[:3,:3], [[1,0,0],[0,0,1],[0,-1,0]])
    # The switch plate prints upright. Map the middle of each actual layer
    # onto the key face, rather than pretending the layer has zero height.
    region = (np.abs(points[:,1]-transform[1,3]-7.9)<1.35)
    rows = points[region].astype(float)
    rows[:,0] -= transform[0,3]
    rows[:,1] -= transform[1,3]
    rows[:,2] = transform[2,3] - rows[:,7] + rows[:,4]/2
    return rows,roles,points


def analyse(rows,roles):
    report={}
    ribs=json.loads((OUT/'design106.json').read_text())['ribs']
    for label,(cx,cy) in sockets():
        r=rows[(np.abs(rows[:,0]-cx)<2.65)&(np.abs(rows[:,2]-cy)<2.65)]
        # Project rounded layers into the straight section of the 2.90 mm
        # cylinder only. Model width includes a round shoulder at each end.
        x,z,y,width,height=r[:,:5].T
        lateral=np.abs(x-cx)
        out_of_plane=np.maximum(0,np.abs(z-7.85)-.25)
        core=np.maximum(0,(width-height)/2)
        dist=np.hypot(np.maximum(np.hypot(lateral,out_of_plane)-core,0),y-cy)-height/2
        clearance=dist-RADIUS
        who=np.array(roles)[r[:,5].astype(int)]
        helper=np.char.startswith(who,'Support') | np.isin(who,['Brim','Prime tower','Raft','Skirt'])
        assert len(r)>50 and int(np.sum(credit:=((dist<2.15)&~helper)))>10
        assert not (helper & (dist<RADIUS)).any(), label
        # Test each intended bearing area separately. A minimum around
        # the full circumference could hide an omitted or unsliced rib.
        socket,collar=map(int,label.split('.'))
        direction=np.degrees(np.arctan2(y-cy,x-cx))
        gaps={}
        for rib in ribs:
            if rib['socket']!=socket or rib['collar']!=('inner','outer')[collar]:
                continue
            angle=rib['at_deg']
            sector=(np.abs((direction-angle+180)%360-180)<10) & ~helper
            assert sector.any(), (label,angle)
            gaps[str(angle)]=round(float(clearance[sector].min()),4)
        assert len(gaps)==(4,2)[collar]
        i=np.argmin(dist)
        report[label]=dict(minimum_radial_gap_mm=round(float(clearance[i]),4),
            gap_per_rib_mm=gaps, closest_feature=str(who[i]), check_points=int(credit.sum()),
            layers_close_to_collar=len(set(r[clearance<.05,7])))
    return report


def check_plate(points,roles):
    # This review layout contains one carrier with its normal print aids.
    assert (points[:,:2]-points[:,3,None]/2).min()>0
    assert (points[:,:2]+points[:,3,None]/2).max()<180
    aux={i for i,n in enumerate(roles) if n.startswith(('Prime tower','Support','Brim','Skirt','Raft'))}
    ids=np.rint(points[:,7]*5).astype(int)
    assert abs(ids*.2-points[:,7]).max()<.001
    order=np.argsort(ids,kind='stable')
    cuts=np.searchsorted(ids[order],np.arange(1,ids.max()+2))
    orig=np.floor(points[:,:2].min(axis=0))-2
    size=tuple(np.ceil((points[:,:2].max(axis=0)-orig+2)/GRID).astype(int)[::-1])
    unbacked=[]
    older=prev=older_support=np.zeros(size,bool)
    for i,(l,h) in enumerate(zip(cuts,cuts[1:]),1):
        row=points[order[l:h]]
        is_aux=np.isin(row[:,5],list(aux))
        body=footprint(row[~is_aux],orig,size)
        if i==1:
            first=int(body.sum())
        else:
            if i==2: second=int((body&prev).sum())
            for island in lost_islands(body,prev|dilation(older_support,2),orig):
                unbacked.append([i,island])
        older_support,older,prev=older,footprint(row[is_aux],orig,size),body
    assert first and second
    return dict(layers=int(ids.max()),first_layer_mm2=round(first*GRID**2,2),
                first_two_overlap_mm2=round(second*GRID**2,2),unbacked=unbacked)


def baseline():
    plate=PRIOR/'print'
    receipt=json.loads((plate/'print-only.json').read_text())
    archive=plate/receipt['file']
    assert sha(archive)==receipt['sha256']
    with ZipFile(archive) as f: return f.read('Metadata/plate_1.gcode').decode()


if __name__=='__main__':
    folder=Path(sys.argv[1])
    frame=json.loads((folder/'layout.frame.json').read_text())
    transform = np.array(frame['parts']['Key_Carrier']['assembly_to_machine'])
    for name in ('R105','R106'):
        code=baseline() if name=='R105' else (folder/'review.gcode').read_text()
        rows,roles,points=read(code,transform)
        del code
        result=analyse(rows,roles)
        print(name,{k:s['minimum_radial_gap_mm'] for k,s in result.items()},flush=True)
        doc={'collars':result}
        if name=='R106':
            doc['attachment']=check_plate(points,roles)
            print(str(doc['attachment'])[:460])
            doc['program_sha256']=sha(folder/'review.gcode')
        del points
        (folder/(name+'-paths.json')).write_text(json.dumps(doc,indent=2)+'\n')
        np.save(folder/(name+'-rows.npy'),rows)
        if '--prior-only' in sys.argv:break
