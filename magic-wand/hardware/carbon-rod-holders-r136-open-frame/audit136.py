"""Native slice checks in fitted coordinates. Read-only, no printer control."""
from copy import deepcopy
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from hashlib import sha256
import itertools
import plate136
import sys
import numpy as np

from design136 import NEW,OUT,CELL,sha,read,Scene,DIAMONDS
from plate136 import (PLATE,LAYOUT,KIT,NAMES,FIXTURES,CARRIER,PADDLE,RAILS,
                      TIES,CREDIT,SOURCE,GUIDED)
from audit134 import (inspect_holder,check_pads,carrier_foot,program,checks,save,
                      verify118,paths,paired_studs,clip_check,paths110,material)
from paths118 import post,board_coords
from audit135 import details,old,oval,RISE,axes,CX,CY
from design111 import PIVOT
sys.path.insert(0,str(Path(__file__).resolve().parents[3]/'.agents/skills/magic-wand-print-design/scripts'))
import key_kit


def clean(rows,roles):
    omit=[i for i,r in enumerate(roles) if r.startswith(('Support','Brim','Skirt','Raft','Prime tower'))]
    return rows[~np.isin(rows[:,5],omit)].astype(float)
def openings(rows,roles,frame,guide=NEW):
    """Check the printed hinge, clip holes and switch walls. — GPT-6.3 Astra"""
    scene=Scene(guide,'pin_hinge')
    x,y,z=old.local(rows,frame)
    r,h=rows[:,3]/2,rows[:,4]/2
    geometry=~np.isin(rows[:,5],[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Raft'))])
    # The sacrificial pad and its tag end at the original seating plane.
    model=geometry&(rows[:,7]>RISE+.001)
    py,pz=PIVOT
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
        wall=(sign*u>half-.65)&(sign*u<half+3.2)&(abs(v)<2.35)&(z-h>11.25)&(z+h<18.70)
        assert model[wall].all()
        gaps=(sign*u-r-half)[wall]
        assert .07<gaps.min()<.31
        result['switch_wall'+str(sign)]=round(float(gaps.min()),4)
    print('Openings',result,flush=True)
    return result


def saddle(rows,roles,frame):
    # The shelf and bore must work after removing the outside brim.
    p=clean(rows,roles)
    x,y,z=old.local(p,frame)
    r,h=p[:,3]/2,p[:,4]/2
    hole=np.hypot(np.maximum(0.,abs(y-PIVOT[0])-h),np.maximum(0.,abs(z-PIVOT[1])-r))
    track=(x+r>-11.85)&(abs(y-CELL[1])<5.9+h)&(abs(z-CELL[2])<1.95+r)
    print('Cell corridor / axle',int(track.sum()),hole.min(),flush=True)
    assert not track.any() and hole.min()>1.50
    seats={}
    for side in (-1,1):
        for where,y0,y1 in [('front',29.2,30.5),('rear',38.,40.)]:
            for face,z0 in [('floor',20.02),('roof',25.5)]:
                width=(9.95 if side>0 else 11.5)
                samples=(side*x>8.35)&(side*x<width)&(abs(z-z0)<.38)&(y>=y0)&(y<y1)
                lines=len(np.unique(y[samples].round(3)))
                assert lines>=5,(side,where,face,lines)
                seats[f'{side} {where} {face}']=lines
        # The pin eye is closed under the axle. The stop remains connected
        # to the shelf through the length of the moving side member.
        assert ((x*side>11.6)&(abs(y-PIVOT[0])<.5)&(z<10.9)).any()
        active=(x*side>8.8)&(x*side<10.2)&(y>=28.48)&(y<30.65)&(z<20.62)
        assert len(np.unique(y[active].round(3)))>=9
        underside=float((z-r)[active].min())
        print('Rest clearance at printed stop',side,underside-19.3,flush=True)
        assert .12<underside-19.3<.4
        seats[f'{side} stop gap']=round(underside-19.3,4)
    assert not any(role.startswith('Support') and (rows[:,5]==i).any() for i,role in enumerate(roles))
    return dict(axle_radius_mm=round(float(hole.min()),4),cell_path_samples=int(track.sum()),seats=seats)


def guided(rows,roles,frame,folder,guide=NEW):
    body=clean(rows,roles)
    result=dict(openings_mm=openings(rows,roles,frame,guide),guides=details(body,frame,folder))
    shift=deepcopy(frame)
    shift['assembly_to_machine'][2][3]-=RISE
    above=body[body[:,7]>RISE+.001].copy()
    above[:,7]-=RISE
    old.model.NEW=guide
    result['oval']=oval(above,shift,folder/'oval.png')
    result['reach']=old.engagement(above,shift)
    result['rails']=old.rails(above,shift,folder/'rail-sections.png')
    assert all(a['through_layers']>=18 and a['min_section_mm2']>9 for a in result['rails'].values())
    return result


def spring_check(rows,frame):
    """Measure the extrusion edge in each slice of the two split rings."""
    x,y,z=old.local(rows,frame)
    inner=np.hypot(x,z)-rows[:,3]*.5
    data={}
    for name,lo,hi in [('front',9.0,12.36),('rear',29.03,33.50)]:
        active=(inner<4.6)&(y>=lo)&(y<hi)
        profile=[]
        for h in np.unique(y[active].round(3)):
            mask=active&(abs(y-h)<.001)
            assert (abs(x[mask])<.72).any()
            lower=mask&(z<-3.40)&(z>-5.20)
            assert lower.any()
            gap=abs(x[lower])-rows[lower,3]*.5
            assert gap.min()>.39,(name,h,gap.min())
            profile.append([float(h),round(float(2*inner[mask].min()),4)])
        print('Rod',name,profile,flush=True)
        assert len(profile)>13
        d=np.array(profile)[:,1]
        assert d.min()>7.56
        if name=='rear':
            assert np.sum((d>7.75)&(d<7.95))>=9
            assert d[0]>8. and d[-1]>8.30
        else:
            assert np.sum(d<7.85)>=12 and d[0]>8.
        data[name]=profile
    return data


def holder(v,roles,ids,parts,folder,*,inspect=inspect_holder,diamonds=DIAMONDS,reference=SOURCE,
           check_rod=spring_check):
    result={}
    for kind,p in paths(v,roles,ids[CARRIER],parts[CARRIER]):
        result[kind]=inspect(p,kind)
        if kind=='part':
            x,y,z,r=p.T
            core=(z>7.)&(z<11.2)
            for px,py in diamonds:
                assert not (core&(np.hypot(x-px,y-py)<.57+r)).any()
            for side in (-1,1):
                assert not (core&(np.hypot(x-side*16.5,y-11.4)<1.34+r)).any()
                assert (core&(abs(x-side*22.7)<1.)&(abs(y-12.7)<.6)).any()
    carrier=material(v,roles,ids[CARRIER])
    result['rod_section_and_diameter_mm']=check_rod(carrier,parts[CARRIER])
    x,y,z=board_coords(carrier,parts[CARRIER])
    # Keep the working mouse switch locator holes and compare with both
    # prior sliced post diameters. Neither post is a DFRobot clip.
    reference=read(reference.parent/'checks.json')['primary']['holder']
    for name,(px,py) in zip(('OP1_Rounded_End_Post','OP1_Connector_End_Post'),post.EYES):
        dx,dy=np.asarray(post.b.board_matrix())[:2,:2]@np.vstack((x-px,y-py))
        sel=(abs(dy)<.15)&(z>7.78)&(z<8.90)
        span=sum(float(np.min(dx[sel&(s*dx>0)]*s-carrier[sel&(s*dx>0),3]*.5)) for s in (-1,1))
        key=name+'_bore_mm'
        assert 3.30<span<3.75 and abs(span-reference[key])<.06,(key,span,reference[key])
        result[key]=round(span,4)
    result['studs']=paired_studs(v,roles,ids,parts)
    for name in ('DFR_Clip_Left','DFR_Clip_Right'):
        result[name]=clip_check(material(v,roles,ids[name]),parts[name],folder/(name+'.png'))
    for name in ('Pin_Clip','Pin_Clip_Spare'):
        rows=paths110.clip_section(v,parts[name])
        assert len(rows)==6
        for row in rows:
            assert abs(row['mouth']-paths110.MOUTH*2)<.075 and 1.86<row['seat']<2.02
            assert row['min_leg']>.76 and min(row['slot'],row['middle'])>.5
            assert row['bridge_fraction']>.98 and row['continuous_rows']>=14
        result[name]=rows
    pin=material(v,roles,ids['Hinge_Pin'])
    xp,yp,zp=old.local(pin,parts['Hinge_Pin'])
    active=(pin[:,7]>.41)&(abs(yp-40.30)<.8)
    span=(xp+pin[:,3]/2)[active].max()-(xp-pin[:,3]/2)[active].min()
    assert 27.3<span<28.1,span
    result['pin_span_mm']=round(float(span),4)
    return result


def section(file,cfg,frame,*,recipe=plate136,guide=NEW,review=holder,only=None,extras=()):
    # Guard both native passes and any combined trial plate. GPT-6.3 Astra.
    kit=key_kit.check(guide,[file],scope=getattr(recipe,'SCOPE','keys'),only=only,extras=extras)
    folder=file.parent
    native=read(file.with_suffix('.native.json'))
    assert native['archive_sha256']==sha(file) and native['return_code']==0
    assert len(native['plates'])==1 and not native['plates'][0]['warning_message']
    with ZipFile(file) as z:
        assert z.testzip() is None
        xml=ET.fromstring(z.read('Metadata/slice_info.config'))
        for n in ('plate_1.png','top_1.png'):
            (folder/n).write_bytes(z.read('Metadata/'+n))
        import json
        config=json.loads(z.read(checks.PROFILE))
    checks.native_plate(xml,recipe.NAMES)
    assert config['printer_model']=='Bambu Lab A1 mini' and config['nozzle_diameter']==['0.4']
    assert config['curr_bed_type']=='Textured PEI Plate' and config['filament_type']==['PETG']
    assert config['nozzle_temperature']==['245'] and config['textured_plate_temp']==['60']
    assert config['extruder_offset']==['0x0']
    assert all(config[k]==cfg[k] for k in ('filament_colour','enable_prime_tower','timelapse_type'))
    raw,ids=program(file)
    assert set(ids)==set(recipe.NAMES)
    machine=folder/'machine.json'
    checks.audit(file,recipe.LAYOUT,machine,expected=set(recipe.NAMES))
    tested=read(machine)
    assert tested['machine']['passed'] and tested['archive_sha256']==sha(file)
    assert set(tested['parts'])==set(recipe.NAMES)
    tower=checks.measure(file)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert all(not j['unbacked_islands'] for j in tower['root_joints'])
    v,roles,_=checks.q.extrusion_points(raw,.05)
    layer=np.rint(v[:,7]*5).astype(int)
    target=layer*.2
    target[layer==9]=1.74
    assert np.max(abs(target-v[:,7]))<.001
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    prime=v[:,5]==roles.index('Prime tower')
    record=dict(kit=kit,tower=tower,tower_layers=len(np.unique(layer[prime])),gcode_sha256=sha256(raw.encode()).hexdigest(),
                materials=xml.find('plate/filament').attrib,archive=sha(file),machine=tested,parts={})
    assert record['tower_layers']==layer.max()
    def body(name):
        return v[(v[:,6]==ids[name])&~prime]
    parts=frame['parts']
    # Only a checked XIAO kit omits the key assembly. Its plugs and slide
    # still need the common material, tower, island and spacing checks.
    xiao_only=kit['scope']=='xiao'
    if not xiao_only:
        record['carrier_foot']=foot=carrier_foot(v,roles,ids[CARRIER])
        print('Foot',foot,flush=True)
        assert foot['islands']==1 and foot['largest_connected_mm2']>2550
        assert foot['holder_with_pads_mm2']>2000 and foot['y_span_mm']>60
        record['carrier_pads']=check_pads(v,roles,ids[CARRIER],parts[CARRIER],recipe.TIES)
        record['guided']=guided(body(PADDLE),roles,parts[PADDLE],folder,guide)
    record['holder']=review(v,roles,ids,parts,folder)
    if RAILS in ids:
        record['saddle']=saddle(body(RAILS),roles,parts[RAILS])
    bounds={}
    for obj in xml.findall('plate/object'):
        name=obj.get('name')
        assert obj.get('skipped')=='false'
        p=body(name)
        stats=checks.footprint_stats(p,roles)
        assert not stats['floating'] and stats['second_layer_join_mm2']>3,(name,stats)
        record['parts'][name]=stats
        bounds[name]=[(p[:,:2]-p[:,3:4]/2).min(0),(p[:,:2]+p[:,3:4]/2).max(0)]
    if not xiao_only:
        assert record['parts'][CARRIER]['second_layer_join_mm2']>2000
    gaps={f'{a} / {b}':round(float(np.linalg.norm(np.maximum(0,
        np.maximum(bounds[a][0]-bounds[b][1],bounds[b][0]-bounds[a][1])))),3) for a,b in itertools.combinations(recipe.NAMES,2)}
    print('Closest',min(gaps.items(),key=lambda t:t[1]),flush=True)
    assert min(gaps.values())>1.
    record['full_width_gaps']=gaps
    record['views']={f.name:sha(f) for f in sorted(folder.glob('*.png'))}
    return record


def verify_plate(work,*,recipe=plate136,guide=NEW,review=holder,only=None):
    directory=guide.parent
    frame=read(recipe.LAYOUT.with_suffix('.frame.json'))
    assert frame['names']==recipe.NAMES and frame['layout_sha256']==sha(recipe.LAYOUT)
    assert frame['parent_layout_sha256']==sha(recipe.SOURCE)
    if hasattr(recipe,'GUIDED'):
        assert frame['guided_layout_sha256']==sha(recipe.GUIDED)
    assert read(directory/'fit.json')['guide']==sha(guide)
    # Reported by user, found and fixed by GPT-6.3 Astra. The old assertion
    # required the two OP1 posts to be absent. Count the guide's parts instead.
    scope=getattr(recipe,'SCOPE','keys')
    key_kit.same(key_kit.plan(guide,scope=scope,only=only),recipe.NAMES,'assembly to recipe')
    for entry in frame['parts'].values():
        assert entry['source_sha256']==sha(recipe.PLATE/entry['source'])
    with ZipFile(recipe.LAYOUT) as layout:
        bands=ET.fromstring(layout.read(checks.LAYERS))
    assert len(bands)==len(recipe.NAMES)
    for obj in bands:
        custom=[tuple(round(float(x),5) for x in (r.get('min_z'),r.get('max_z'),opt.text))
                for r in obj for opt in r.findall("option[@opt_key='layer_height']")
                if abs(float(opt.text)-.2)>.0001]
        assert custom==[(1.6,1.74,.14),(1.74,2.,.26)],custom
    checks.NAMES=verify118.NAMES=recipe.NAMES
    cfg=checks.check_layout(recipe.LAYOUT,recipe.FIXTURES)
    baseline=verify118.motion_settings(recipe.LAYOUT)
    report=dict(frame=frame,guide=sha(guide),physical_fit_verified=False)
    for phase in ('primary','reopened'):
        file=work/phase/'Complete.gcode.3mf'
        assert verify118.motion_settings(file,baseline['profile'])==baseline
        report[phase]=section(file,cfg,frame,recipe=recipe,guide=guide,review=review,only=only)
    for name in recipe.NAMES:
        a,b=[report[t]['parts'][name] for t in ('primary','reopened')]
        assert a['layers']==b['layers']
        for field in ['contact_mm2','second_layer_join_mm2','with_brim_mm2']:
            assert abs(a[field]-b[field])<max(.5,.02*a[field]),(name,field,a,b)
    save(recipe.PLATE/'checks.json',report)
    files=[recipe.PLATE/'checks.json',recipe.LAYOUT.with_suffix('.frame.json'),directory/'fit.json']
    out=checks.package(work/'primary/Complete.gcode.3mf',recipe.PLATE/recipe.KIT,set(recipe.NAMES),files)
    receipt=read(recipe.PLATE/'print-only.json')
    assert receipt['sha256']==sha(out)
    assert receipt['reviewed_reports_sha256']=={f.name:sha(f) for f in files}
    with ZipFile(out) as z:
        assert z.testzip() is None
        objs=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(o.get('name') for o in objs)==sorted(recipe.NAMES)
        assert all(o.get('skipped')=='false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==report['primary']['gcode_sha256']
    verified=key_kit.check(guide,[out],scope=scope,only=only)
    assert verified['plates'][0]['sha256']==receipt['sha256']
    save(recipe.PLATE/'kit.json',verified)
    print('Checked',len(recipe.NAMES),sha(out),flush=True)


if __name__=='__main__':
    verify_plate(Path(sys.argv[1]))
