"""Verify the actual printed net, lands and removable ring on both native passes."""
from hashlib import sha256
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from PIL import Image

from plate130 import model, SOURCE, LAYOUT, PLATE, KIT, checks
from kit111 import save, PROFILE, metaval
from design121 import read, sha
from paths118 import program, material
from design130 import SLEEVE, CAP, NAMES
from audit125 import cap_inspection
from hand130 import fit as finger_space
from mass104 import count
import verify118
import grip130 as net
from audit128 import windows


def qualify(work):
    guide, fit = read(model.NEW), read(model.OUT/'fit.json')
    frame = read(LAYOUT.with_suffix('.frame.json'))
    name = SLEEVE
    assert guide['revision']=='R130' and fit['guide']==sha(model.NEW)
    assert guide['sources']['parent_guide_sha256']==sha(model.PRIOR)
    assert sum(guide['print_components'].values(),[])==[CAP,SLEEVE]
    assert sha(model.GRIP)==fit['part']==frame['parts'][name]['source_sha256']
    assert frame['layout_sha256']==sha(LAYOUT)
    assert frame['names']==NAMES
    for spec in frame['parts'].values():
        assert sha(PLATE/spec['source'])==spec['source_sha256']
    for src, digest in guide['sources']['meshes_sha256'].items():
        assert sha(model.OUT/src)==digest
    verify118.NAMES = checks.NAMES = model.NAMES
    reference = verify118.motion_settings(SOURCE)
    assert verify118.motion_settings(LAYOUT)==reference
    report = dict(layout=sha(LAYOUT),part=sha(model.GRIP),physical_fit_verified=False)
    for k in ('primary','reopened'):
        report[k] = inspect(work/k, reference, frame['parts'])
    # Studio re-serialises the layout when it exports the project. Compare
    # every layer against the native rebuild. Permit a fraction of a bead
    # radially and only a few raster cells at each of ten strand boundaries.
    a,b = (np.loadtxt(work/k/'sections.csv',delimiter=',') for k in ('primary','reopened'))
    delta = np.abs(a-b).max(axis=0)
    assert np.all(delta <= [0,.02,.02,.2,.2,.003]),delta
    spread = abs(report['primary']['weight']['model_g']-report['reopened']['weight']['model_g'])
    assert spread<.01,spread
    assert report['primary']['cap']==report['reopened']['cap']
    report['reopen_max_change'] = dict(radius_mm=round(float(delta[1:3].max()),5),
        area_mm2=round(float(delta[3:5].max()),4),fraction=round(float(delta[5]),5),
        model_mass_g=round(spread,5))
    save(PLATE/'checks.json',report)


def inspect(folder, reference, parts):
    name = SLEEVE
    archive = folder/'Complete.gcode.3mf'
    result,rows=native_paths(folder,reference,LAYOUT,NAMES)
    cap=cap_inspection(rows[CAP],parts[CAP],folder/(CAP+'.png'))
    ref=read(SOURCE.parent/'checks.json')['primary']['caps'][CAP]
    assert np.allclose(ref['channel_widths'],cap['channel_widths'],atol=.05)
    centre=np.array(parts[SLEEVE]['assembly_to_machine'])[:2,3]
    sections=evaluate_layers(rows[SLEEVE],centre,folder)
    hand=finger_space(rows[SLEEVE],centre,folder)
    print(hand,flush=True)
    return dict(**result,sections=sections,cap=cap,hand=hand,weight=count(archive),
                views={k:sha(folder/k) for k in ('top_1.png','plate_1.png','sections.png','net.png','side.png','gauges.png',CAP+'.png')})


def native_paths(folder,reference,layout,names):
    """Read the actual paths and settings for a single native Studio export."""
    archive = folder/'Complete.gcode.3mf'
    proof = read(archive.with_suffix('.native.json'))
    assert proof['archive_sha256']==sha(archive) and proof['return_code']==0
    assert len(proof['plates'])==1 and not proof['plates'][0]['warning_message']
    profile = checks.check_layout(layout)
    with ZipFile(archive) as z:
        cfg = json.loads(z.read(PROFILE))
        for key in ('timelapse_type','enable_prime_tower','filament_colour','filament_type',
                    'printer_model','nozzle_diameter','curr_bed_type'):
            assert cfg[key]==profile[key]
        assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
        assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
        assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
        for key,value in reference['profile'].items():
            actual = cfg[key]
            assert (actual if isinstance(actual,list) else [actual])==value,key
        checks.native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),names)
        objects = ET.fromstring(z.read('Metadata/model_settings.config')).findall('object')
        assert [metaval(o,'name') for o in objects]==names
        for o in objects:
            assert metaval(o,'enable_support')=='0' and metaval(o,'brim_type')=='no_brim'
        assert int(metaval(objects[0],'wall_loops'))==3
        assert verify118.motion_settings(archive,reference['profile'])==reference
        for key in ('plate_1.png','top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        gcode = sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    checks.audit(archive,layout,folder/'machine.json',expected=set(names))
    tower = checks.measure(archive)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    raw, ids = program(archive)
    assert set(ids)==set(names)
    v, roles, _ = checks.q.extrusion_points(raw,.07)
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    wipe = v[:,5]==roles.index('Prime tower')
    assert np.array_equal(np.unique(v[wipe,7]),np.unique(v[:,7]))
    assert not any(r.startswith('Support') and np.any(v[:,5]==i) for i,r in enumerate(roles))
    rows={k:material(v,roles,ids[k]) for k in names}
    assert sum(len(p) for p in rows.values())==np.count_nonzero(~wipe)
    footprint={k:checks.footprint_stats(p,roles) for k,p in rows.items()}
    print(footprint,flush=True)
    for foot in footprint.values():
        assert not foot['floating'] and foot['second_layer_join_mm2']>14
    return dict(archive=sha(archive),gcode=gcode,native=proof,footprint=footprint,tower=tower,
                machine=read(folder/'machine.json')),rows


def evaluate_layers(paths, centre, folder):
    """Measure radial visibility through all beads, including any internal ribs."""
    report, occupancy, table = scan_net(paths,centre,folder,net,3,net.PHASE,8.4)
    total = len(table)
    # At the first layer's mid-plane the rounded end hasn't reached its
    # full projection. Compare to the circular section at that height.
    height, _, half, reach, _ = net.LOWER
    at_bed = reach-half+np.sqrt(half**2-(height-.1)**2)
    assert abs(report['first_layer_reach_mm']-at_bed)<.25
    assert report['first_body_join_mm2']>200
    assert abs(report['maximum_radius_mm']-read(model.OUT/'fit.json')['geometry']['max_radius_mm'])<.5
    assert report['open_pct']>50 and report['longest_opening_mm']<2*net.STEP
    assert report['windows']==net.WINDOWS
    assert all(occupancy[i].all() for i in [1,2,total-2,total-1])
    assert min(table[1:4,1].min(),table[-4:,1].min())>4.15
    return report


def scan_net(paths,centre,folder,net,contact_row,phase,shell_radius,*,terminal_surfaces=False):
    """Measure each layer of a crossed grip. R130 retains its original limits."""
    total = round(5*net.LENGTH)
    groups = np.rint(paths[:,7]*5).astype(int)
    assert np.array_equal(np.unique(groups),np.arange(1,total+1))
    assert np.all(np.diff(groups)>=0)
    boundaries = np.searchsorted(groups,np.arange(1,total+2))
    grid = checks.GRID
    envelope = np.max(np.abs(paths[:,:2]-centre),axis=0)
    margin = np.ceil(envelope + 2)
    origin = centre - margin
    shape = tuple(np.rint(2*margin[::-1]/grid).astype(int))
    preview = Image.new('L',(shape[1]*3,shape[0]*2),255)
    sections = [1,2,30,total//2,total-30,total-1]
    values = []
    contacts = set()
    thin = []
    finishes = []
    samples = 1440
    occupancy = np.zeros((total,samples),bool)
    side_profile = []
    shell = np.zeros_like(occupancy)
    for layer,(start,end) in enumerate(zip(boundaries,boundaries[1:]),1):
        row = paths[start:end]
        x,y = (row[:,:2]-centre).T
        radius = np.hypot(x,y)
        half = row[:,3]/2
        mask = checks.footprint(row,origin,shape)
        assert np.all(np.abs(row[:,:2]-centre)+half[:,None] < margin)
        side_profile.append(mask.any(axis=0))
        join = 0. if layer==1 else float((before & mask).sum())*grid**2
        if layer in sections:
            i = sections.index(layer)
            preview.paste(Image.fromarray(np.where(mask[::-1],0,255).astype('uint8')),
                          ((i%3)*shape[1],(i//3)*shape[0]))
        # Unwrap at a quarter of a degree per column. Count every ray
        # intercepted by a bead as occupied, even where it only grazes it.
        a = np.arctan2(y,x)*samples/(2*np.pi)
        span = np.arcsin(half/radius)*samples/(2*np.pi)
        lo = np.floor(a-span).astype(int)%samples
        hi = (np.ceil(a+span).astype(int)+1)%samples
        ray = np.bincount(lo,minlength=samples)-np.bincount(hi,minlength=samples)
        occupancy[layer-1] = np.cumsum(ray)+np.count_nonzero(lo>hi)>0
        # The sloping rest casts a shadow across open diamonds. Measure
        # actual holes through the shell separately from whole-part visibility.
        at_wall = radius-half <= shell_radius
        l, h = lo[at_wall], hi[at_wall]
        ray = np.bincount(l,minlength=samples)-np.bincount(h,minlength=samples)
        shell[layer-1] = np.cumsum(ray)+np.count_nonzero(l>h)>0
        values.append([layer,(radius-half).min(),(radius+half).max(),join,float(mask.sum())*grid**2,
                       occupancy[layer-1].mean()])
        # A single thin line somewhere is not evidence of a viable strand.
        # Each separate branch must include a solid core of its own resting
        # on the layer below. Check at the slicer's 0.1 mm footprint pitch.
        if layer > 1:
            core = ~checks.dilation(~(mask & before),4)
            for island in checks.lost_islands(mask,core,origin):
                # The last pass closing a dome can be narrower than a
                # structural strand. Verify the entire isolated patch against
                # two layers below and the next one before classifying it.
                if terminal_surfaces and layer > 2 and island['area_mm2'] <= 1.3:
                    x0,y0,x1,y1 = np.rint((np.array(island['machine_xy_bounds'])
                                          -np.tile(origin,2))/grid).astype(int)
                    region = np.s_[y0:y1+1,x0:x1+1]
                    patch = mask[region]
                    assert abs(patch.sum()*grid**2-island['area_mm2']) < .001
                    above = checks.footprint(paths[end:boundaries[layer+1]],origin,shape) if layer<total else np.zeros_like(mask)
                    backing = before & prior
                    supported = (patch & before[region]).sum()/patch.sum()
                    # Distinguish a tiny enclosed gap in a solid dome
                    # from an exposed overhang. The unbacked pixels must
                    # all be surrounded by a bead in the previous layer.
                    border = before[y0-1:y1+2,x0-1:x1+2]
                    enclosed = bool(border[[0,-1]].all() and border[:,[0,-1]].all())
                    test = dict(layer=layer, **island, backed_fraction=round(float(supported),4),
                                enclosed=enclosed, capped=not (above[region] & patch).any(),
                                near_backing=bool(checks.dilation(backing,3)[region][patch].all()),
                                strong_base=bool(checks.dilation(~checks.dilation(~backing,4),4)[region][patch].any()))
                    if (max(patch.shape)*grid <= 1.6 and (supported == 1 or (supported >= .5 and enclosed))
                            and test['capped'] and test['near_backing'] and test['strong_base']):
                        finishes.append(test)
                        continue
                    print('inspect narrow patch',test,flush=True)
                thin.append((layer,island))
            prior = before
        near = radius-half < 4.
        if np.any(near):
            h = (layer-.5)*.2-net.MID
            k = round(h/net.STEP)
            delta = h - k*net.STEP
            assert abs(k)==contact_row and abs(delta)<net.LAND+1.,(layer,k,delta)
            # Five equally spaced peaks at each of the two staggered rows.
            direction = ((a[near]/samples*360 - phase) % 360)/net.PITCH
            assert np.max(np.abs(direction-np.rint(direction)))<.22
            if abs(delta)<net.LAND:
                contacts.update((k,int(i)%net.AROUND) for i in np.rint(direction))
        before = mask
    preview.save(folder/'sections.png')
    Image.fromarray(np.where(np.array(side_profile)[::-1],0,255).astype('uint8')).resize(
        (shape[1],total*2), Image.Resampling.NEAREST).save(folder/'side.png')
    table = np.array(values)
    Image.fromarray(np.where(occupancy[::-1],0,255).astype('uint8')).resize(
        (720,total*2),Image.Resampling.NEAREST).save(folder/'net.png')
    np.savetxt(folder/'sections.csv',table,fmt='%.5f',delimiter=',')
    report = dict(layers=total,first_body_join_mm2=round(float(table[1,3]),3),
                  least_join_mm2=round(float(table[1:,3].min()),3),
                  bore_min_radius_mm=round(float(table[:,1].min()),4),
                  smallest_middle_radius_mm=round(float(table[total//3:2*total//3,1].min()),4),
                  first_layer_reach_mm=round(float(table[0,2]),3),
                  maximum_radius_mm=round(float(table[1:,2].max()),3),
                  open_pct=round(100*(1-float(occupancy[1:].mean())),2))
    report['visible_regions'] = windows(occupancy[1:])['windows']
    report.update(windows(shell[1:]))
    report.update(contacts=len(contacts),narrow_islands=len(thin))
    if terminal_surfaces:
        report['surface_finishes']=finishes
    print(report,thin[:2],flush=True)
    assert not thin and report['least_join_mm2']>14
    assert report['contacts']==net.AROUND*2
    assert 3.86 < report['bore_min_radius_mm'] < 3.98
    assert report['smallest_middle_radius_mm']>4.04
    return report, occupancy, table


def package(work):
    report = read(PLATE/'checks.json')
    assert report['layout']==sha(LAYOUT) and report['part']==sha(model.GRIP)
    fit = read(model.OUT/'fit.json')
    assert fit['part']==report['part'] and fit['guide']==sha(model.NEW)
    for stage in ('primary','reopened'):
        run = report[stage]
        assert run['archive']==run['machine']['archive_sha256']==sha(work/stage/'Complete.gcode.3mf')
        assert run['machine']['machine']['passed'] and set(run['machine']['parts'])==set(NAMES)
        assert all(sha(work/stage/k)==h for k,h in run['views'].items())
    files = [PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),model.OUT/'fit.json']
    file = checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(model.NAMES),files)
    receipt = read(PLATE/'print-only.json')
    assert receipt['sha256']==sha(file)
    assert receipt['reviewed_reports_sha256']=={p.name:sha(p) for p in files}
    with ZipFile(file) as z:
        assert z.testzip() is None
        objects = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(obj.get('name') for obj in objects)==sorted(NAMES)
        assert all(obj.get('skipped')=='false' for obj in objects)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==receipt['gcode_sha256']==report['primary']['gcode']
    print(file.name,receipt['sha256'])


if __name__=='__main__':
    (package if '--package' in sys.argv else qualify)(Path(sys.argv[1]))
