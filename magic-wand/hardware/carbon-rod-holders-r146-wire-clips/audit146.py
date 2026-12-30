"""Audit both Studio passes of the combined plate. No hardware access."""
from hashlib import sha256
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
import tracks146
from types import SimpleNamespace
from zipfile import ZipFile

import numpy as np
import plate146 as main
from clips146 import OUT, NEW, H, PART
from guide146 import sha, read, long_hinge
from plate146 import CORE, KEYBOARD, key_kit, SCOPE, CARRIER
import audit136 as shared
from audit136 import checks, verify118, save, material
from audit140 import review, badges
from audit141 import details
from tracks137 import study
from mass104 import count

from keyboard145 import select_profile
select_profile()
from audit143 import inspect_layers, clearances, current


def printed_speeds(file):
    """Check executable speeds. The profile head can miss object and height overrides."""
    with ZipFile(file) as z:
        program=z.read('Metadata/plate_1.gcode').decode()
    caps={'Outer wall':23, 'Inner wall':33, 'Overhang wall':15, 'Bridge':15}
    phases={'bed':{},'base':{},'body':{}}
    feed=0
    layer=0
    printing=False
    role=''
    for line in program.splitlines():
        if line.startswith('; CHANGE_LAYER'):
            layer+=1
            printing=False
        elif line.startswith('; start printing object, unique label id:'):
            printing=True
            role=''
        elif line.startswith('; stop printing object'):
            printing=False
        elif line.startswith('; FEATURE: '):
            role=line[11:].strip()
        if not line.startswith(('G1 ', 'G2 ', 'G3 ')):
            continue
        move=line.split(';',1)[0]
        if ' F' in move:
            feed=float(move.split(' F',1)[1].split()[0])/60
        if not printing or role not in caps or ' E' not in move:
            continue
        if not (' X' in move or ' Y' in move) or float(move.split(' E',1)[1].split()[0])<=0:
            continue
        phase='bed' if layer==1 else 'base' if layer<=4 else 'body'
        speeds=phases[phase]
        speeds[role]=max(speeds.get(role,0),feed)
        cap=15 if phase=='bed' else 35 if phase=='base' else caps[role]
        assert 0<feed<=cap+.01, (role,feed,layer)
    assert layer==445 and set(phases['body'])==set(caps)
    assert all({'Outer wall','Inner wall'}<=row.keys() for row in phases.values())
    return phases


def neck_fill(file):
    """Read the actual long strokes at the narrowing section on both passes.

    A pattern name can silently fall back to another pattern in Studio.
    Require parallel passes in the core and alternate diagonals each layer.
    """
    program,ids=shared.program(file)
    ball='; start printing object, unique label id: '+str(ids['Wand_Ball'])+'\n'
    slopes=[]
    rates=[]
    for block in program.split('; CHANGE_LAYER',71)[61:71]:
        body=block.split(ball)[1].split('; stop printing object')[0]
        heading=[]
        xy=None
        feed=None
        fill=False
        for line in body.splitlines():
            if line.startswith('; FEATURE: '):
                fill=line.strip()=='; FEATURE: Sparse infill'
            if not line.startswith(('G1 ','G2 ','G3 ')):
                continue
            cols=line.split(';')[0].split()
            move={s[0]:float(s[1:]) for s in cols[1:] if s[0] in 'XYEF'}
            if 'F' in move:
                feed=move['F']/60
            if not {'X','Y'} & move.keys():
                continue
            if xy is None:
                xy=(move['X'],move['Y'])
            x,y=move.get('X',xy[0]),move.get('Y',xy[1])
            dx,dy=x-xy[0],y-xy[1]
            xy=x,y
            if fill and move.get('E',0)>0:
                rates.append(feed)
                if cols[0]=='G1' and dx*dx+dy*dy > 2.75**2:
                    assert abs(abs(dx)-abs(dy))<.03
                    heading.append(1 if dx*dy>0 else -1)
        assert len(heading)>=2 and len(set(heading))==1, heading
        slopes.append(heading[0])
    assert len(slopes)==10 and all(a!=b for a,b in zip(slopes,slopes[1:]))
    assert 0 < min(rates) <= max(rates) <= 25.01
    return dict(layers=[61,70],alternating_diagonals=True,max_core_speed_mm_s=max(rates))


def contact(name, actual, brim, roles, directory):
    """Screen the growing part for tipping as the bed changes direction.

    The footprint is the union of the actual printed first-layer beads.
    Treat it as rigid, use a uniform density and assume no bond to the bed.
    This compares layouts. It does not prove adhesion or brim stiffness.
    """
    from scipy.ndimage import label
    from scipy.spatial import ConvexHull, cKDTree
    from PIL import Image

    first=actual[np.isclose(actual[:,7],.2)]
    all_first=np.concatenate([first,brim])
    origin=np.floor(all_first[:,:2].min(0))-2
    extent=np.ceil(all_first[:,:2].max(0))+2
    shape=tuple(np.ceil((extent-origin)[::-1]/checks.GRID).astype(int))
    start=checks.footprint(first,origin,shape)
    total=checks.footprint(all_first,origin,shape)
    assert label(total)[1]==1
    report={'islands_without_brim':int(label(start)[1]),'islands_with_brim':1}
    if name=='Keyboard_Mount':
        # A tenth-mm raster by itself cannot distinguish a hairline gap
        # between the first brim loop and each of the two bed contacts.
        assert len(brim)>0 and np.allclose(brim[:,7],.2) and np.allclose(brim[:,4],.2)
        assert report['islands_without_brim']==2 and total.sum()>3*start.sum()
        wall=first[first[:,5]==roles.index('Outer wall')]
        xy=np.rint((wall[:,:2]-origin)/checks.GRID).astype(int)
        island=label(start)[0][xy[:,1],xy[:,0]]
        distance,idx=cKDTree(brim[:,:2]).query(wall[:,:2])
        contact_depth=(wall[:,3]+brim[idx,3])/2-distance
        reach=[]
        small,big=sorted((1,2),key=lambda i: np.count_nonzero(island==i))
        for i in (small,big):
            d=contact_depth[island==i]
            assert np.max(d)<.10
            reach.append(round(float(np.mean(d>0)),3))
        # The small foot's fourth edge faces the main body across a slot
        # narrower than one first-layer bead. Leave it unfilled. Check all
        # three exposed faces individually rather than counting the slot
        # as part of the perimeter available for external adhesion.
        x,y=wall[island==small,:2].T
        eligible=contact_depth[island==small]>0
        faces=[x<x.min()+.06, x>x.max()-.06, y<y.min()+.06]
        assert all(np.mean(eligible[face])>.90 for face in faces)
        assert reach[1]>.90
        lo=y.max()
        hi=wall[island==big,1].min()
        half_width=brim[:,3].max()/2
        assert 0 < hi-lo-2*half_width < 2*half_width
        assert not np.any((brim[:,0]>x.min()-half_width)&(brim[:,0]<x.max()+half_width)&
                          (brim[:,1]>lo)&(brim[:,1]<hi))
        report['outside_faces']=[round(float(np.mean(eligible[face])),3) for face in faces]
        report.update(wall_sample_contact_fraction=reach,
                      max_join_depth_mm=round(float(contact_depth.max()),4))
        picture_name='keyboard-foot.png'
    else:
        assert name=='Wand_Ball'
        # The ball escaped the original unbrimmed flat. A raster union
        # alone also accepts a detached loop closer than one pixel.
        assert len(brim) and np.allclose(brim[:,7],.2) and np.allclose(brim[:,4],.2)
        assert report['islands_without_brim']==1
        assert int(total.sum()) >= 6*int(start.sum())
        assert label(checks.footprint(brim,origin,shape))[1]==1
        wall=first[first[:,5]==roles.index('Outer wall')]
        distance,idx=cKDTree(brim[:,:2]).query(wall[:,:2])
        depth=(wall[:,3]+brim[idx,3])/2-distance
        # Require contact on the entire sampled rim, without cutting into
        # the working ball. Keep the outside edge accessible for removal.
        assert 0 < depth.min() <= depth.max() < .10
        lo=(brim[:,:2]-brim[:,3:4]/2).min(0)
        hi=(brim[:,:2]+brim[:,3:4]/2).max(0)
        assert min(lo.min(),(180-hi).min())>6
        assert np.all(hi-lo > 28)
        second=checks.footprint(actual[np.isclose(actual[:,7],.4)],origin,shape)
        third=checks.footprint(actual[np.isclose(actual[:,7],.6)],origin,shape)
        assert label(second)[1]==label(third)[1]==1
        assert (second & start).sum() > .98*start.sum()
        assert (third & second).sum() > .98*second.sum()
        report.update(rim_samples=len(wall), wall_sample_contact_fraction=float(np.mean(depth>0)),
                      join_depth_range_mm=[round(float(v),4) for v in (depth.min(),depth.max())],
                      extent_mm=(hi-lo).astype(float).round(3).tolist(),
                      bed_edge_mm=round(float(min(lo.min(),(180-hi).min())),3),
                      second_to_third_mm2=round(float((second&third).sum()*checks.GRID**2),2))
        picture_name='ball-foot.png'
    picture=np.zeros((*shape,3),np.uint8)
    picture[total]=[13,141,178]
    picture[start]=[254,174,72]
    Image.fromarray(picture[::-1]).save(directory/picture_name)
    with np.load(directory/(name+'.npz')) as file:
        v=file['occupancy']
        levels=file['levels']
        base=file['origin']
    h=np.diff(np.r_[0.,levels])
    area=v.sum((1,2))
    m=np.cumsum(area*h)
    centre=np.column_stack((
        base[0]+checks.GRID*np.cumsum((v.sum(1)@np.arange(v.shape[2]))*h)/m,
        base[1]+checks.GRID*np.cumsum((v.sum(2)@np.arange(v.shape[1]))*h)/m,
        np.cumsum(area*h*(levels-h/2))/m))
    for key,foot in [('bare',start), ('on_plate',total)]:
        points=np.argwhere(foot)[:,::-1]*checks.GRID+origin
        planes=ConvexHull(points).equations
        margins=-(centre[:,:2]@planes[:,:2].T+planes[:,2])
        assert margins.min()>0
        slope=np.abs(planes[:,1])
        active=slope>1e-6
        distance=np.min(margins[:,active]/slope[active],axis=1)
        limit=9.81*distance/centre[:,2]
        report[key]=dict(area_mm2=round(float(foot.sum()*checks.GRID**2),2),
                         smallest_margin_mm=round(float(margins.min()),3),
                         worst_layer=1+int(limit.argmin()),
                         rigid_tip_y_m_s2=round(float(limit.min()),3))
    assert report['on_plate']['rigid_tip_y_m_s2']>1.
    return report


def layers(rows, roles, index, directory, frame, name, plate):
    selected=rows[(rows[:,6]==index)&(rows[:,5]!=roles.index('Prime tower'))]
    actual=material(rows,roles,index)
    brim=selected[selected[:,5]==roles.index('Brim')]
    assert len(actual)+len(brim)==len(selected), (name, len(actual), len(selected))
    grid = np.arange(1, int(round(actual[:,7].max()/.2))+1)*.2
    grid[8]=1.74
    layer=np.searchsorted(grid,actual[:,7]-.0001)
    normal=np.diff(np.r_[0.,grid])[layer]
    bridge=actual[:,5]==roles.index("Bridge")
    assert np.all(np.isclose(actual[:,4],normal,atol=.001) |
                  (bridge & np.isclose(actual[:,4],.4,atol=.001))), name
    result=inspect_layers(actual,frame[name],directory/(name+'.png'),plate=main.PLATE, schedule=grid)
    result['base']=contact(name,actual,brim,roles,directory)
    assert result['least_previous_layer_overlap']['area_mm2']>0
    return result


def keyboard(rows, roles, ids, parts, folder, layout):
    geometry=read(current.geometry)
    assert geometry['guide']==sha(main.PRIOR)
    assert current.number==145
    sections={}
    for name in key_kit.plan(NEW,scope='keyboard'):
        assert parts[name]['source_sha256']==geometry['parts'][name]['printed']['sha256']
        sections[name]=layers(rows,roles,ids[name],folder,parts,name,layout.parent)
    gaps=clearances(folder,layout=layout)
    # A denser centre must not move the weakest joint into the shoulder.
    # The original 20% grid slice measured 31.59 mm² at its thinnest join.
    assert sections['Wand_Ball']['least_previous_layer_overlap']['area_mm2']>=31.59
    assert gaps['Wand_Ball']['neck_min_join_mm2']>=31.59
    sections['Wand_Ball']['narrow_section']=neck_fill(folder/'Complete.gcode.3mf')
    print('Keyboard',sections,gaps,flush=True)
    return dict(sections=sections,interfaces=gaps)


def recipe_for(directory, frame):
    return SimpleNamespace(NAMES=frame['names'], LAYOUT=directory/'layout.3mf',
                           SCOPE=SCOPE, TIES=main.TIES, FIXTURES=main.FIXTURES)


def inspect(work, *, offer=None):
    extra=[e['id'] for e in offer['extras']] if offer else []
    folder=work if extra else main.PLATE
    frame=read(folder/'layout.frame.json')
    recipe=recipe_for(folder,frame)
    assert frame['names']==key_kit.plan(NEW,scope=SCOPE,extras=extra)
    assert read(OUT/'fit.json')['guide']==frame['guide']==sha(NEW)
    assert frame['layout_sha256']==sha(recipe.LAYOUT)
    assert frame['parent_layout_sha256']==sha(CORE)
    assert frame['keyboard_layout_sha256']==sha(KEYBOARD)
    assert frame['parts'][CARRIER]['source_sha256']==sha(PART)
    all_meshes=read(NEW)['sources']['meshes_sha256'].values()
    for k in main.NAMES:
        row=frame['parts'][k]
        assert sha(main.PLATE/row['source'])==row['source_sha256']
        if k not in read(NEW)['print_components']['keyboard']:
            assert row['source_sha256'] in all_meshes, k
    checks.NAMES=verify118.NAMES=recipe.NAMES
    cfg=checks.check_layout(recipe.LAYOUT,recipe.FIXTURES)
    motion=verify118.motion_settings(recipe.LAYOUT)
    report=dict(frame=frame, guide=sha(NEW),physical_fit_verified=False,locked=long_hinge(NEW))
    def examine(v,roles,ids,parts,directory):
        file=directory/'Complete.gcode.3mf'
        print('Reviewing',file.name, directory.name, flush=True)
        stats=review(v,roles,ids,parts,directory,guide=NEW)
        stats['sections']=study(file,recipe.LAYOUT,NEW,deposited=(v,roles,ids))
        stats['paddle']=details(v,roles,ids,parts,include_accessories=False)
        stats['marks']=badges(v,roles,ids,directory,plate=main)
        stats['wire_clips']=tracks146.assess(v,roles,ids[CARRIER],parts[CARRIER])
        stats['keyboard']=keyboard(v,roles,ids,parts,directory,recipe.LAYOUT)
        if extra:
            from combined142 import appended_sections
            stats['extras']=appended_sections(offer,file,recipe.NAMES,paths=(v,roles,ids))
            for name,proof in stats['extras'].items():
                save(directory/name/'section.json',proof)
        return stats
    for phase in ('primary','reopened'):
        file=work/phase/'Complete.gcode.3mf'
        assert verify118.motion_settings(file,motion['profile'])==motion
        stats=shared.section(file,cfg,frame,recipe=recipe,guide=NEW,review=examine,extras=extra)
        # Keep room to lift the brim even if the fixture layout changes.
        ball_gaps=[v for pair,v in stats['full_width_gaps'].items() if 'Wand_Ball' in pair.split(' / ')]
        assert len(ball_gaps)==len(recipe.NAMES)-1 and min(ball_gaps)>6
        stats['wall_bridge_speeds_mm_s']=printed_speeds(file)
        stats['filament']=count(file)
        save(work/phase/'assessment.json',stats)
        report[phase]=stats
    for k in recipe.NAMES:
        a,b=(report[run]['parts'][k] for run in ('primary','reopened'))
        assert a['layers']==b['layers']
        for field in ['contact_mm2','second_layer_join_mm2','with_brim_mm2']:
            assert abs(a[field]-b[field])<max(.5,.02*a[field]),(k,field,a,b)
    assert abs(report['primary']['filament']['model_g']-report['reopened']['filament']['model_g'])<.05
    if extra:
        from combined142 import compare_sections
        compare_sections(work,{run:dict(sections=report[run]['holder']['extras']) for run in ('primary','reopened')})
    save(folder/'checks.json', report)
    print('Passed', len(recipe.NAMES), 'parts')
    return report


def package(work, *, offer=None):
    """Keep the inspected source unmodified and bind the receipt to the exact job."""
    extra=[e['id'] for e in offer['extras']] if offer else []
    folder=work if extra else main.PLATE
    report=read(folder/'checks.json')
    frame=read(folder/'layout.frame.json')
    assert report['frame']==frame
    assert frame['names']==key_kit.plan(NEW,scope=SCOPE,extras=extra)
    assert sha(folder/'layout.3mf')==frame['layout_sha256']
    assert report['guide']==sha(NEW)==read(OUT/'fit.json')['guide']
    for phase in ('primary','reopened'):
        f=work/phase/'Complete.gcode.3mf'
        row=report[phase]
        assert row==read(f.parent/'assessment.json')
        assert row['archive']==sha(f)
        assert row['holder']['wire_clips']['larger_0_90_wire_gap_mm']>.04
        assert row['machine']['machine']['passed']
    files=[folder/'checks.json',folder/'layout.frame.json',OUT/'fit.json']
    name=main.KIT if not extra else main.KIT.replace('Keyboard-', 'Keyboard-and-End-')
    source=work/'primary/Complete.gcode.3mf'
    out=checks.package(source,folder/name,set(frame['names']),files)
    receipt=read(folder/'print-only.json')
    assert receipt['sha256']==sha(out)
    assert receipt['reviewed_reports_sha256']=={f.name:sha(f) for f in files}
    with ZipFile(out) as z:
        assert z.testzip() is None
        xml=ET.fromstring(z.read('Metadata/slice_info.config'))
        objs=xml.findall('plate/object')
        assert sorted(o.get('name') for o in objs)==sorted(frame['names'])
        assert all(o.get('skipped')=='false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==report['primary']['gcode_sha256']==receipt['gcode_sha256']
        assert not xml.findall('.//warning')
    kit=key_kit.check(NEW,[out],scope=SCOPE,extras=extra)
    assert kit['plates'][0]['sha256']==receipt['sha256']
    save(folder/'kit.json',kit)
    print('Packaged',sha(out),receipt['gcode_sha256'])
    return out


if __name__=='__main__':
    target=Path(sys.argv[1]).resolve()
    stage = package if '--package' in sys.argv else inspect
    stage(target, offer=read(target/'offer.json') if (target/'offer.json').exists() else None)
