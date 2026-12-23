"""Verify the actual printed net, lands and removable ring on both native passes."""
from hashlib import sha256
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from PIL import Image

from plate128 import model, SOURCE, LAYOUT, PLATE, KIT, checks
from kit111 import save, PROFILE, metaval
from design121 import read, sha
from paths118 import program
from mass104 import count
import verify118


def qualify(work):
    guide, fit = read(model.NEW), read(model.OUT/'fit.json')
    frame = read(LAYOUT.with_suffix('.frame.json'))
    name, = model.NAMES
    assert guide['revision']=='R128' and fit['guide']==sha(model.NEW)
    assert guide['sources']['parent_guide_sha256']==sha(model.GUIDE)
    assert sum(guide['print_components'].values(),[])==[name]
    assert sha(model.GRIP)==fit['part']==frame['parts'][name]['source_sha256']
    assert frame['layout_sha256']==sha(LAYOUT)
    for src, digest in guide['sources']['meshes_sha256'].items():
        assert sha(model.OUT/src)==digest
    verify118.NAMES = checks.NAMES = model.NAMES
    reference = verify118.motion_settings(SOURCE)
    assert verify118.motion_settings(LAYOUT)==reference
    report = dict(layout=sha(LAYOUT),part=sha(model.GRIP),physical_fit_verified=False)
    for k in ('primary','reopened'):
        report[k] = inspect(work/k, reference, frame['parts'][name])
    # Studio re-serialises the layout when it exports the project. Compare
    # every layer against the native rebuild. Permit a fraction of a bead
    # radially and only a few raster cells at each of ten strand boundaries.
    a,b = (np.loadtxt(work/k/'sections.csv',delimiter=',') for k in ('primary','reopened'))
    delta = np.abs(a-b).max(axis=0)
    assert np.all(delta <= [0,.02,.02,.2,.2,.003]),delta
    spread = abs(report['primary']['weight']['model_g']-report['reopened']['weight']['model_g'])
    assert spread<.01,spread
    report['reopen_max_change'] = dict(radius_mm=round(float(delta[1:3].max()),5),
        area_mm2=round(float(delta[3:5].max()),4),fraction=round(float(delta[5]),5),
        model_mass_g=round(spread,5))
    save(PLATE/'checks.json',report)


def inspect(folder, reference, part):
    name, = model.NAMES
    archive = folder/'Complete.gcode.3mf'
    proof = read(archive.with_suffix('.native.json'))
    assert proof['archive_sha256']==sha(archive) and proof['return_code']==0
    assert len(proof['plates'])==1 and not proof['plates'][0]['warning_message']
    profile = checks.check_layout(LAYOUT)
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
        checks.native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),model.NAMES)
        obj, = ET.fromstring(z.read('Metadata/model_settings.config')).findall('object')
        assert metaval(obj,'name')==name and metaval(obj,'enable_support')=='0'
        assert int(metaval(obj,'wall_loops'))==3 and float(metaval(obj,'brim_width'))==0
        for key in ('plate_1.png','top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        gcode = sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    checks.audit(archive,LAYOUT,folder/'machine.json',expected={name})
    tower = checks.measure(archive)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    raw, ids = program(archive)
    assert set(ids)=={name}
    v, roles, _ = checks.q.extrusion_points(raw,.07)
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    wipe = v[:,5]==roles.index('Prime tower')
    assert np.array_equal(np.unique(v[wipe,7]),np.unique(v[:,7]))
    assert not any(r.startswith('Support') and np.any(v[:,5]==i) for i,r in enumerate(roles))
    paths = v[~wipe]
    assert set(np.unique(paths[:,6])) in ({-1}, {ids[name]})
    footprint = checks.footprint_stats(paths,roles)
    print(footprint,flush=True)
    assert not footprint['floating'] and footprint['second_layer_join_mm2']>14
    sections = evaluate_layers(paths,np.array(part['assembly_to_machine'])[:2,3],folder)
    return dict(archive=sha(archive),gcode=gcode,native=proof,footprint=footprint,tower=tower,
                machine=read(folder/'machine.json'),sections=sections,weight=count(archive),
                views={k:sha(folder/k) for k in ('top_1.png','plate_1.png','sections.png','net.png')})


def evaluate_layers(paths, centre, folder):
    """Measure radial visibility through all beads, including any internal ribs."""
    total = round(5*model.net.LENGTH)
    groups = np.rint(paths[:,7]*5).astype(int)
    assert np.array_equal(np.unique(groups),np.arange(1,total+1))
    assert np.all(np.diff(groups)>=0)
    boundaries = np.searchsorted(groups,np.arange(1,total+2))
    grid = checks.GRID
    shape = (int(32/grid),)*2
    preview = Image.new('L',(shape[1]*3,shape[0]*2),255)
    sections = [1,2,30,total//2,total-30,total-1]
    values = []
    contacts = set()
    thin = []
    samples = 1440
    occupancy = np.zeros((total,samples),bool)
    for layer,(start,end) in enumerate(zip(boundaries,boundaries[1:]),1):
        row = paths[start:end]
        x,y = (row[:,:2]-centre).T
        radius = np.hypot(x,y)
        half = row[:,3]/2
        mask = checks.footprint(row,centre-16.,shape)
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
        values.append([layer,(radius-half).min(),(radius+half).max(),join,float(mask.sum())*grid**2,
                       occupancy[layer-1].mean()])
        # A single thin line somewhere is not evidence of a viable strand.
        # Each separate branch must include a solid core of its own resting
        # on the layer below. Check at the slicer's 0.1 mm footprint pitch.
        if layer > 1:
            core = ~checks.dilation(~(mask & before),4)
            for island in checks.lost_islands(mask,core,centre-16.):
                thin.append((layer,island))
        near = radius-half < 4.
        if np.any(near):
            h = (layer-.5)*.2-model.net.MID
            k = round(h/model.net.STEP)
            delta = h - k*model.net.STEP
            assert abs(k)==3 and abs(delta)<model.net.LAND+1.,(layer,k,delta)
            # Five equally spaced peaks at each of the two staggered rows.
            direction = ((a[near]/samples*360 - model.net.HALF) % 360)/model.net.PITCH
            assert np.max(np.abs(direction-np.rint(direction)))<.22
            if abs(delta)<model.net.LAND:
                contacts.update((k,int(i)%model.net.AROUND) for i in np.rint(direction))
        before = mask
    preview.save(folder/'sections.png')
    table = np.array(values)
    Image.fromarray(np.where(occupancy[::-1],0,255).astype('uint8')).resize(
        (720,total*2),Image.Resampling.NEAREST).save(folder/'net.png')
    np.savetxt(folder/'sections.csv',table,fmt='%.5f',delimiter=',')
    report = dict(layers=total,first_body_join_mm2=round(float(table[1,3]),3),
                  least_join_mm2=round(float(table[1:,3].min()),3),
                  bore_min_radius_mm=round(float(table[:,1].min()),4),
                  smallest_middle_radius_mm=round(float(table[total//3:2*total//3,1].min()),4),
                  foot_diameter_mm=round(float(table[0,2]*2),3),
                  outside_diameter_mm=round(float(table[1:,2].max()*2),3),
                  open_pct=round(100*(1-float(occupancy[1:].mean())),2))
    report.update(windows(occupancy[1:]))
    report.update(contacts=len(contacts),narrow_islands=len(thin))
    print(report,thin[:2],flush=True)
    assert not thin and report['least_join_mm2']>14
    assert report['contacts']==model.net.AROUND*2
    assert 3.86 < report['bore_min_radius_mm'] < 3.98
    assert report['smallest_middle_radius_mm']>4.04
    assert report['foot_diameter_mm']>27.9
    assert 16.<report['outside_diameter_mm']<16.5
    assert report['open_pct']>50 and report['longest_opening_mm']<2*model.net.STEP
    assert report['windows']==model.net.AROUND*(2*model.net.NODES+1)
    assert all(occupancy[i].all() for i in [1,2,total-2,total-1])
    assert min(table[1:4,1].min(),table[-4:,1].min())>4.15
    return report


def windows(occupied):
    """Check for closed windows across the 0/360 seam on the printed cylinder."""
    # Each free run is a row of a window, joined to the previous row by
    # overlap. Treat the two ends of the unrolled circumference as neighbours.
    roots = []
    groups = []
    def root(i):
        while roots[i] != i:
            roots[i] = roots[roots[i]]
            i = roots[i]
        return i

    previous = np.full(occupied.shape[1], -1)
    for z, row in enumerate(occupied):
        current = np.full_like(previous, -1)
        for start,end in np.flatnonzero(np.diff(~row,prepend=False,append=False)).reshape(-1,2):
            idx = len(roots)
            roots.append(idx)
            current[start:end] = idx
            groups.append((z,int(end-start)))
            for other in np.unique(previous[start:end]):
                if other>=0:
                    roots[root(other)] = idx
        if current[0]>=0 and current[-1]>=0:
            roots[root(current[0])] = root(current[-1])
        previous = current
    summary = {}
    for i,(z,size) in enumerate(groups):
        item = summary.setdefault(root(i),[z,z,0])
        item[1] = z
        item[2] += size
    # Ignore isolated aliasing specks under one layer by one degree.
    holes = [v for v in summary.values() if v[2]>4]
    return dict(windows=len(holes),
                longest_opening_mm=round(max(b-a+1 for a,b,_ in holes)*.2,2),
                full_rings=int(occupied.all(axis=1).sum()))


def package(work):
    report = read(PLATE/'checks.json')
    assert report['layout']==sha(LAYOUT) and report['part']==sha(model.GRIP)
    fit = read(model.OUT/'fit.json')
    assert fit['part']==report['part'] and fit['guide']==sha(model.NEW)
    for stage in ('primary','reopened'):
        run = report[stage]
        assert run['archive']==run['machine']['archive_sha256']==sha(work/stage/'Complete.gcode.3mf')
        assert run['machine']['machine']['passed'] and run['machine']['parts']==model.NAMES
        assert all(sha(work/stage/k)==h for k,h in run['views'].items())
    files = [PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),model.OUT/'fit.json']
    file = checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(model.NAMES),files)
    receipt = read(PLATE/'print-only.json')
    assert receipt['sha256']==sha(file)
    assert receipt['reviewed_reports_sha256']=={p.name:sha(p) for p in files}
    with ZipFile(file) as z:
        assert z.testzip() is None
        obj, = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert obj.get('name')==model.NAMES[0] and obj.get('skipped')=='false'
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==receipt['gcode_sha256']==report['primary']['gcode']
    print(file.name,receipt['sha256'])


if __name__=='__main__':
    (package if '--package' in sys.argv else qualify)(Path(sys.argv[1]))
