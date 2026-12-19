"""Measure the exported rests and sweep wired sockets through both real slices."""
import json
import sys
from pathlib import Path
from zipfile import ZipFile
import numpy as np
import shapely as sh
from PIL import Image
from design113 import HERE, OUT, box, read, sha, MIRROR, r110
from check110 import Scene
from check103 import overlap
import paths106

GUIDE=OUT/'assembly-guide.json'
PLATE=OUT/'plate'
STEP=.1
# X across the guard, Z up from the rest to the deck. Y is the build direction.
ORIGIN=np.array([-34.,-8.])
SIZE=(200,380)


def jaws(key, extension=None):
    deck=key.part('carrier')
    pack=key.at('battery',6)
    guard=deck ^ box((-31.,.1,-2.),(-9.6,15.9,6.90))
    # The battery passes the new return only at the end of the slide.
    positions=[key.at('battery',pose=f) for f in key.mod['steps'][6]['samples']]
    edges=[p.bounding_box()[1] for p in positions]
    assert np.all(np.diff(edges)<0)
    if extension is None:
        assert guard.bounding_box()[4]<edges[-1]-.4
    else:
        guard=deck ^ extension
    gap=min(p.min_gap(guard,1.) for p in positions)
    assert gap>.4,gap
    # Existing spring is meant to touch the pack. Isolate it so a second
    # contact cannot hide behind a similar total volume.
    spring=box((-8.,24.,1.6),(-7.55,25.61,4.4))
    assert overlap(deck,pack)>.5 and overlap(deck-spring,pack)<.0001
    # Compare real, rounded STL surfaces across all three tracks up to
    # the point where the two differently routed support arms leave them.
    mask=box((-30.,.1,-1.),(-14.,8.86,2.4))
    a=deck ^ mask
    b=deck.mirror(MIRROR) ^ mask
    delta=(a-b).volume()+(b-a).volume()
    print('Mirror',delta,'arm to battery',gap,flush=True)
    assert delta<.01 and a.volume()>90
    # Both lobes, measured in the centre plane of the round bars.
    sizes=[]
    for part in [deck,deck.mirror(MIRROR)]:
        band=(part ^ box((-30.,2.5,-2.),(-14.,11.80,2.3))).slice(.88)
        rings=[sh.Polygon(p) for p in band.to_polygons()]
        holes=sorted([q.area for q in rings if q.area>.05])[0:2]
        assert len(rings)==3 and min(holes)>1
        outline=(part ^ mask).slice(.88).bounds()
        sizes.append(dict(width_mm=round(outline[2]-outline[0],4),
                          holes_mm2=np.round(holes,3).tolist()))
    assert sizes[0]==sizes[1]
    print(sizes,flush=True)
    return dict(mirror_difference_to_branch_mm3=round(delta,6),battery_min_mm=round(gap,4),
                battery_poses=len(positions),contact_outside_spring_mm3=0,eyes=sizes)


def routes(key, guide=GUIDE):
    # The R77 fit envelope includes both solder joints and the tape allowance.
    # Its seats moved with the key banks in R110. Sweep that same envelope
    # with the translations from the actual assembly guide up to the axial press.
    sys.path.insert(0,str(HERE.parent/'carbon-rod-holders-r77-even-keys'))
    import design77
    spaces=design77.spaces()
    hinge=Scene(guide,'dfr')
    fixed=['board','switch','plug','housing','rounded_locator','connector_locator',
           'op1_wire','op1_barrels','op1_tails','terminals','sockets']
    parts=[hinge.at(k,-1) for k in fixed]
    local=box((-32.,0.,-7.),(2.,20.,8.24))
    stock=key.part('carrier') ^ local
    for number,stage,style,stop in [(0,1,'slide',45),(3,3,'dogleg',30)]:
        name='socket_'+str(number)
        wire=spaces['key_%d_soldered_socket_%s'%(number,style)][-1].translate((0,0,r110.RAISE))
        poses=np.array([f[name][3::4] for f in key.mod['steps'][stage]['samples']])
        if not number:
            assert poses[0,0]>-10 and np.all(np.diff(poses[:,0])<=0)
        offsets=poses[:stop+1]-poses[-1]
        assert np.allclose(offsets[-1,:2],0)
        samples=[a+(b-a)*t for a,b in zip(offsets,offsets[1:])
                 for t in np.arange(0,1,STEP/np.linalg.norm(b-a))]
        samples.append(offsets[-1])
        # The last press intentionally engages the original plastic collars.
        # Use the complete carrier for this approach, not the clipped stock.
        for offset in offsets:
            assert overlap(key.part('carrier'),wire.translate(offset))<.0001,(name,offset)
        # The entire tip must be free of the pack with the solder joint
        # seated and the battery installed at the end of the next step.
        solder_to_pack=wire.min_gap(key.at('battery',6),5.)
        assert solder_to_pack>.2
        nearest=min(wire.translate(d).min_gap(stock,.6) for d in samples)
        electronics=min(wire.translate(d).min_gap(p,.8) for d in offsets for p in parts)
        print(name,len(samples),nearest,electronics,flush=True)
        assert min(nearest,electronics)>.05
        yield name,wire,np.array(samples),dict(poses=len(samples),step_mm=STEP,
            lower_carrier_gap_mm=round(nearest,4),electronics_gap_capped_mm=round(electronics,4),
            seated_to_pack_mm=round(solder_to_pack,4))


def sweep(wire,offsets):
    # Rasterise the interior of the allowance every 0.1 mm. The inverse
    # rotation maps each XZ section directly to the upright plate.
    rows=np.zeros((215,*SIZE),bool)
    oriented=wire.rotate((90,0,0))
    lo,hi=np.array(oriented.bounding_box()).reshape(2,3)
    x,z=np.meshgrid(np.arange(np.floor(lo[0]*10),np.ceil(hi[0]*10)+1),
                    np.arange(np.floor(-hi[1]*10),np.ceil(-lo[1]*10)+1))
    shifts=np.unique(np.rint(offsets/STEP).astype(int),axis=0)
    for k in range(int(lo[2]*10),int(hi[2]*10)+1):
        occupied=np.zeros_like(x,bool)
        for ring in oriented.slice(k*STEP).to_polygons():
            occupied ^= sh.intersects_xy(sh.Polygon(ring),x*STEP,-z*STEP)
        a=(x[occupied]-ORIGIN[0]*10).astype(int)
        b=(z[occupied]-ORIGIN[1]*10).astype(int)
        for dx,dy,dz in shifts:
            rows[k+dy,b+dz,a+dx]=True
    assert rows.sum()>100000
    return rows


def backing(surface):
    # Test the new curved strip before it grows into the rest. Distinguish
    # an actual centre line directly over the interface from a nearby bead
    # edge. Keep both the first layer and the unused gap in the report.
    record={}
    for k in (153,154):
        model,aux=surface[k]
        strip=model[(~aux)&(model[:,0]>-21.1)&(model[:,0]<-10.)&
                    (model[:,1]>-.15)&(model[:,1]<6.5)]
        previous,sup=surface[k-1]
        under,yes=surface[k-2]
        support=under[yes]
        assert len(strip)>20 and len(support)>20
        def footprint(p):
            return paths106.footprint(p,ORIGIN,SIZE)
        model_mask=footprint(strip)
        interface=footprint(support)
        last=footprint(previous[~sup])
        overlap=footprint(previous[sup])&model_mask
        centres=np.rint((strip[:,:2]-ORIGIN)/STEP).astype(int)
        directly_backed=(interface|last)[centres[:,1],centres[:,0]]
        # Distance to real deposited material at each uncovered centre,
        # independent of the fraction of covered pixels.
        pts=np.argwhere(last|interface)[:,::-1]
        spans=[np.min(np.linalg.norm(pts-q,axis=1)) for q in centres[~directly_backed]]
        record[str(k)]=dict(area_mm2=round(float(model_mask.sum())*.01,3),
             over_support_mm2=round(float((model_mask&interface).sum())*.01,3),
             over_model_mm2=round(float((model_mask&last).sum())*.01,3),
             gap_layer_edge_overlap_mm2=round(float(overlap.sum())*.01,3),
             centre_backing_fraction=round(float(np.mean(directly_backed)),4),
             farthest_centre_mm=round(float(max(spans,default=0))*STEP,4),
             nominal_interface_gap_mm=round(float(strip[0,7]-strip[0,4]-support[0,7]),3))
    return record


def plate(path,sweeps):
    matrix=np.array(read(PLATE/'layout.frame.json')['parts']['Key_Carrier']['assembly_to_machine'])
    with ZipFile(path) as package:
        _,roles,v=paths106.read(package.read('Metadata/plate_1.gcode').decode(),matrix)
    x,z,h=(v[:,[0,1,7]]-matrix[:3,3]).T
    mask=(x>-33)&(x<3)&(z>-7)&(z<11)&(h<-.2)&(h>-36.65)
    a=v[mask].astype(float)
    a[:,:2]-=matrix[:2,3]
    ids=[i for i,n in enumerate(roles) if n.startswith('Support')]
    levels=np.rint(a[:,7]/.2).astype(int)
    record={}
    shots=[]
    removal=[]
    surface={}
    walls={}
    hidden={}
    # The fixture at the rod end is removed first. In the bay, check the
    # exit towards -Z. The working tool must be able to approach the column
    # from the open face without passing through a rail or release spring.
    window=np.zeros(SIZE,bool)
    window[74:158,128:234]=True
    for layer in np.unique(levels):
        p=a[levels==layer]
        y=matrix[2,3]-p[0,7]+p[0,4]/2
        whole=paths106.footprint(p,ORIGIN,SIZE)
        support=np.isin(p[:,5],ids)
        helper=paths106.footprint(p[support],ORIGIN,SIZE)
        plastic=paths106.footprint(p[~support],ORIGIN,SIZE)
        walls[layer]=plastic
        if 11.7<y<36.5 and (helper&window).any():
            blue=helper&window
            obstructed=blue & np.maximum.accumulate(plastic,axis=0)
            if obstructed.any():
                hidden[int(layer)]=obstructed
            removal.append((int(layer),int(blue.sum()),int(obstructed.sum())))
        if layer in (151,152,153,154):
            surface[layer]=(p,support)
        for name,rows in sweeps.items():
            corridor=rows[round(y*10)-1:round(y*10)+1].any(0)
            item=record.setdefault(name,dict(layers=0,solid_hits=0,support_hits=0))
            item['layers']+=int(corridor.any())
            item['solid_hits']+=int((plastic & corridor).sum())
            item['support_hits']+=int((helper & corridor).sum())
        if layer in (65,88,108,119,135,150,151,152,153,154,155,157,162,171,182):
            shot=np.zeros((*SIZE,3),np.uint8)
            shot[whole]=[238,171,77]
            shot[helper]=[66,180,255]
            shots.append(shot[::-1])
    assert len(removal)>80
    record['support_access']=dict(layers=len(removal),
        samples=sum(row[1] for row in removal),
        screened_samples=sum(row[2] for row in removal),
        screened_layers=[k for k,_,n in removal if n])
    # After clearing the exposed support, move the portion behind the
    # short rail along the empty battery path towards the hinge. Check
    # every intermediate layer and the final withdrawal through the open
    # underside. Credit no flex of the arm or the battery spring.
    trapped=[]
    travel=max(hidden)-min(hidden)+1 if hidden else 0
    for layer,piece in hidden.items():
        for delta in range(1,travel+1):
            wall=walls[layer-delta]
            hit=piece & wall
            if hit.any():
                trapped.append([layer,delta,int(hit.sum())])
                break
        else:
            overhang=piece & np.maximum.accumulate(walls[layer-travel],axis=0)
            if overhang.any():
                trapped.append([layer,travel,int(overhang.sum())])
    print('Release',len(hidden),travel,trapped[:3],flush=True)
    record['support_access'].update(shift_towards_hinge_mm=round(.2*travel,2),
                                    trapped_layers=trapped)
    record['arm_start']=backing(surface)
    Image.fromarray(np.vstack([np.hstack(shots[i:i+3]) for i in range(0,len(shots),3)])).save(path.parent/'return.png')
    print(path.parent.name,record,flush=True)
    return dict(archive=sha(path),checks=record)


def inspect(work):
    key=Scene(GUIDE,'key')
    report=dict(guide=sha(GUIDE),physical_fit_verified=False,geometry=jaws(key),paths={})
    checks={}
    for name,wire,samples,data in routes(key):
        report['paths'][name]=data
        checks[name]=sweep(wire,samples)
    report['slices']={k:plate(work/k/'Complete.gcode.3mf',checks) for k in ('primary','reopened')}
    for row in report['slices'].values():
        for k in checks:
            item=row['checks'][k]
            assert item['layers']>=34 and not item['solid_hits'],item
        assert not row['checks']['socket_0']['support_hits']
        # The upper route is used only after the removable support is out.
        assert row['checks']['support_access']['layers']>80
        assert not row['checks']['support_access']['trapped_layers']
        for arm in row['checks']['arm_start'].values():
            assert arm['over_support_mm2']>0 and arm['nominal_interface_gap_mm']==.2
    (OUT/'inspection.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    inspect(Path(sys.argv[1]))
