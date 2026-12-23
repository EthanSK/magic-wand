"""Check printed solids against fitted parts and motion, independently of the source operations."""
import sys
from pathlib import Path
import numpy as np
from guide127 import OUT,GUIDE,PRIOR,BOARD,CAPS,LIMIT,SHOW,pressed,cad as c
from design126 import Scene,read,sha,save,box
from fit126 import thumb_reach,cap,profile,seated_lead,routes,op1_entry


def inspect(file):
    doc=read(file)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    assert all(sha(file.parent/p)==h for p,h in doc['sources']['meshes_sha256'].items())
    s=Scene(file,'press')
    d=Scene(file,'dfr')
    k=Scene(file,'key')
    old=Scene(PRIOR,'pin_hinge')
    fixed={n:s.at(n,-1) for n,v in s.mod['actors'].items() if 'file' in v}
    fixed['rod']=old.at('rod')
    fixed.update(keycap_0=cap(-21),keycap_2=cap(21))
    body=fixed['carrier']
    before=old.at('carrier')
    lead=seated_lead(s,[body,fixed['battery'],fixed['rod'],fixed['gate']])
    base=s.mod['steps'][0]['samples'][0]
    board=fixed['sensor']
    assert fixed['button'].min_gap(fixed['plunger'],1.)<.001
    film=fixed['button'].min_gap(fixed['electrode'],1.)
    print('film',film,flush=True)
    assert abs(film-c.TAPE)<.002
    # Seat the board and the two caps from the actual insertion frames.
    paths={}
    for i in (2,3):
        for name in ('board','housing','op1_barrels','op1_tails','sockets'):
            peak=max((d.at(name,pose=f)^body).volume() for f in d.mod['steps'][i]['samples'])
            paths[f'{i} / {name}']=round(peak,6)
            assert peak<.0001,(i,name,peak)
    for i,names in [(9,BOARD),(10,CAPS)]:
        samples=d.mod['steps'][i]['samples']
        for name in names:
            peak=max((d.at(name,pose=f)^body).volume() for f in samples)
            paths[name]=round(peak,6)
            assert peak<.0001,(name,peak)
    for n in CAPS:
        assert (fixed[n].translate((0,0,.5))^body).volume()>.01
        assert (fixed[n].translate((0,-.55,0))^board).volume()>.01
    # The old reference contains the connector but no individual SMDs.
    # Challenge the empty region between the electrode and the connector
    # with an explicit clearance box. This is not an as-built parts survey.
    reserve=box((-4.60,6.5,c.SEAT-2.0),(4.60,18.8,c.SEAT))
    results=[]
    targets=['carrier','switch','battery','op1_tails','keycap_0','keycap_2']
    for distance in np.linspace(0.,LIMIT,13):
        f=pressed(base,distance)
        moving={n:s.at(n,pose=f) for n in (*BOARD,*CAPS)}
        gaps={}
        for name in targets:
            obstacle=fixed[name]
            for n,a in moving.items():
                if a.min_gap(obstacle,2.)<.0005:
                    v=(a^obstacle).volume()
                    assert v<.0001,(name,n,distance,v)
            gaps[name]=round(min(a.min_gap(obstacle,4.) for a in moving.values()),4)
        plunger=s.at('plunger',pose=f)
        touch=moving['button']
        assert touch.min_gap(plunger,1.)<.004 and (touch^plunger).volume()<.001
        gaps['plug_to_holder']=round(min(moving[n].min_gap(body,4.) for n in ('connector','gravity_plug')),4)
        test=reserve.transform(c.press(distance)[:3])
        under=[body,fixed['switch'],fixed['battery'],fixed['op1_tails'],fixed['board'],fixed['housing']]
        gaps['component_reserve']=round(min(test.min_gap(v,3.) for v in under),4)
        assert gaps['component_reserve']>.5,gaps
        gaps['stroke']=round(float(distance),4)
        assert min(gaps[n] for n in targets[1:])>.1,gaps
        results.append(gaps)
    print('overtravel',results[-1],flush=True)
    cell={}
    for place in (k, Scene(file,'battery')):
        step=next(s for s in place.mod['steps'] if s['title']=='Slide in the battery')
        gap=min(place.at('battery',pose=f).min_gap(body,1.) for f in step['samples'])
        cell[place.mod['label']]=round(gap,4)
        assert gap>.21
    assert fixed['gate'].min_gap(fixed['battery'],2.)>.40
    assert (fixed['rod']^body).volume()<(fixed['rod']^before).volume()+.02
    contacts=routes_for_keys(d,k,fixed)
    projections=lever(old,fixed,c.AXIS)
    report=dict(guide=sha(file),physical_fit_verified=False,carrier=profile(body),baseline=profile(before),
                adhesive_mm=round(film,5),minimum_press_clearances_mm=results,seated_op1_lead_mm=lead,
                op1_path_mm3=op1_entry(d),
                nominal_thumb_gap_mm=thumb_reach(fixed['flat_electrode'],fixed),levers=projections,
                required_hole_radii_mm=hole_fit(fixed,d),
                cell_slide_clearance_mm=cell,installation_overlap_mm3=paths,lower_key_contact_mm3=contacts)
    print(report['nominal_thumb_gap_mm'],projections,flush=True)
    save(file.parent/'fit.json',report)


def hole_fit(fixed,d):
    """Bound the required round hole by the furthest solid point in each bore.

    Keep the R123 pitch. Include insertion over the tee and the tooth of
    the sliding cap. Clip solids in board coordinates so the inclined hole
    at full travel counts. Dimensions are estimates until measured.
    """
    widths={}
    half=c.CX
    for sign,key in [(-1,'clip_left'),(1,'clip_right')]:
        x,y=sign*half,c.CY
        for pitch in (15.,2*half):
            name=f'{pitch:.1f}'
            def radius(part,mounting=False):
                stop=c.FACE+(c.END+.1 if mounting else -.0005)
                core=part ^ box((x-1.95,y-2,c.SEAT+.0005),(x+1.95,y+1.95,stop))
                if core.is_empty():
                    return 0.
                v=np.asarray(core.to_mesh().vert_properties)[:,:2]
                return float(np.max(np.linalg.norm(v-[sign*pitch/2,y],axis=1)))
            poses=[c.press(s) for s in np.linspace(0.,LIMIT,7)]+[c.lifted(t) for t in (1,2,2.95)]
            post=max(radius(fixed['carrier'].transform(np.linalg.inv(p)[:3])) for p in poses)
            clip=max(radius(d.at(key,pose=f)) for f in d.mod['steps'][10]['samples'])
            slip=radius(fixed['carrier'],True)
            vals=dict(post=post,head_and_post=slip,clip=clip)
            record=widths.setdefault(name,{})
            for k,v in vals.items():
                record[k]=round(max(record.get(k,0.),v),5)
    print('required hole radii',widths,flush=True)
    for row in widths.values():
        assert max(row.values())<1.50,row
    return widths


def routes_for_keys(centre,outer,all_parts):
    moving={k:all_parts[k] for k in (*BOARD,*CAPS)}
    return routes(centre,outer,all_parts,moving,entry=False)


def lever(old,fixed,y):
    centre=lambda k:np.array(old.at(k).bounding_box()).reshape(2,3).mean(0)[1]
    switch=centre('plunger')
    ref={'R125':centre('hinge_pin'),'edge':old.at('sensor').bounding_box()[4],'posts':y}
    # Static moment about the support. No assumed spring force or friction.
    out={}
    for k,pivot in ref.items():
        datum=pivot-switch
        arms={str(round(float(v),3)):round(float(pivot-v),4) for v in [switch,centre('flat_electrode'),6.,15.]}
        out[k]=dict(pivot_mm=round(float(pivot),4),button_mm=round(float(datum),4),
                    thumb_mm=arms,relative_force={k:round(float(datum/v),4) for k,v in arms.items()})
    return out


if __name__=='__main__':
    inspect(Path(sys.argv[1]) if len(sys.argv)>1 else GUIDE)
