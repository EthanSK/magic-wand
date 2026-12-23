"""Qualify two independent native slices of the lower grip. — GPT-6.3 Astra"""
from hashlib import sha256
from pathlib import Path
import sys
import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

from plate124 import model, SOURCE, DONOR, LAYOUT, PLATE, KIT, BRIM, checks
from kit111 import save, PROFILE, metaval
from design121 import read, sha
from paths118 import program
import verify118


def qualify(work):
    guide = read(model.NEW)
    fit = read(model.OUT/'fit.json')
    frame = read(LAYOUT.with_suffix('.frame.json'))
    name, = model.NAMES
    assert guide['revision'] == 'R124' and fit['guide'] == sha(model.NEW)
    assert sum(guide['print_components'].values(), []) == [name]
    assert sha(model.GRIP) == fit['part'] == frame['parts'][name]['source_sha256']
    assert frame['layout_sha256'] == sha(LAYOUT)
    for src, digest in guide['sources']['meshes_sha256'].items():
        assert sha(model.OUT/src) == digest
    # Compare the actual machine settings with the regular PETG donor.
    verify118.NAMES = [DONOR]
    reference = verify118.motion_settings(SOURCE)
    reference[name] = reference.pop(DONOR)
    verify118.NAMES = checks.NAMES = model.NAMES
    assert verify118.motion_settings(LAYOUT) == reference
    report = dict(layout=sha(LAYOUT), part=sha(model.GRIP), physical_fit_verified=False)
    for k in ['primary', 'reopened']:
        report[k] = inspect(work/k, reference, fit)
    for field in ('footprint', 'sections'):
        assert report['primary'][field] == report['reopened'][field], field
    save(PLATE/'checks.json', report)


def inspect(folder, reference, fit):
    archive = folder/'Complete.gcode.3mf'
    proof = read(archive.with_suffix('.native.json'))
    assert proof['archive_sha256'] == sha(archive) and proof['return_code'] == 0
    assert len(proof['plates']) == 1 and not proof['plates'][0]['warning_message']
    base = checks.check_layout(LAYOUT)
    with ZipFile(archive) as z:
        cfg = json.loads(z.read(PROFILE))
        # With constant layers Studio omits the empty ranges file. Check
        # the effective speeds and reject any new height override.
        layers = 'Metadata/layer_config_ranges.xml'
        if layers in z.namelist():
            assert not ET.fromstring(z.read(layers)).findall('.//range')
        for key,value in reference['profile'].items():
            actual = cfg[key]
            assert (actual if isinstance(actual,list) else [actual]) == value,key
        checks.native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),model.NAMES)
        obj, = ET.fromstring(z.read('Metadata/model_settings.config')).findall('object')
        assert metaval(obj,'name') == model.NAMES[0]
        speeds = {tag.get('key'):tag.get('value') for tag in obj.findall('metadata')
                  if 'speed' in tag.get('key','') or 'acceleration' in tag.get('key','')}
        assert (speeds,[]) == reference[model.NAMES[0]]
        assert float(metaval(obj,'brim_width')) == BRIM
        assert int(metaval(obj,'wall_loops')) == 3
        assert metaval(obj,'enable_support') == '0'
        for key in ('plate_1.png', 'top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        gcode = sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    for key in ('timelapse_type','enable_prime_tower','filament_colour','filament_type',
                'printer_model','nozzle_diameter','curr_bed_type'):
        assert cfg[key] == base[key]
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
    checks.audit(archive, LAYOUT, folder/'machine.json', expected=set(model.NAMES))
    tower = checks.measure(archive)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    raw, ids = program(archive)
    assert set(ids) == set(model.NAMES)
    v, roles, _ = checks.q.extrusion_points(raw,.07)
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    wipe = v[:,5]==roles.index('Prime tower')
    assert np.array_equal(np.unique(v[wipe,7]),np.unique(v[:,7]))
    assert not any(r.startswith('Support') and np.any(v[:,5]==i) for i,r in enumerate(roles))
    # Studio leaves out the object labels when there is just one piece.
    # The plate and native manifest must both contain exactly this grip.
    assert len(ids)==1
    paths = v[~wipe]
    assert set(np.unique(paths[:,6])) in ({-1}, {ids[model.NAMES[0]]})
    footprint = checks.footprint_stats(paths, roles)
    print(footprint,flush=True)
    assert not footprint['floating'] and footprint['second_layer_join_mm2'] > 14
    sections = cross_sections(paths, roles, fit, folder)
    return dict(archive=sha(archive), gcode=gcode, native=proof, footprint=footprint, tower=tower,
                machine=read(folder/'machine.json'), sections=sections,
                views={k:sha(folder/k) for k in ('top_1.png','plate_1.png','sections.png')})


def package(work):
    proof = read(PLATE/'checks.json')
    assert proof['layout'] == sha(LAYOUT) and proof['part'] == sha(model.GRIP)
    fit = read(model.OUT/'fit.json')
    assert fit['part'] == proof['part'] and fit['guide'] == sha(model.NEW)
    for stage in ('primary','reopened'):
        run = proof[stage]
        assert run['archive'] == run['machine']['archive_sha256'] == sha(work/stage/'Complete.gcode.3mf')
        assert run['machine']['machine']['passed'] and run['machine']['parts'] == model.NAMES
        assert all(sha(work/stage/k)==h for k,h in run['views'].items())
    reports = [PLATE/'checks.json', LAYOUT.with_suffix('.frame.json'), model.OUT/'fit.json']
    file = checks.package(work/'primary/Complete.gcode.3mf', PLATE/KIT, set(model.NAMES), reports)
    result = read(PLATE/'print-only.json')
    assert result['sha256'] == sha(file)
    assert result['reviewed_reports_sha256']=={p.name:sha(p) for p in reports}
    with ZipFile(file) as z:
        assert z.testzip() is None
        obj, = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert obj.get('name') == model.NAMES[0] and obj.get('skipped') == 'false'
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest() == result['gcode_sha256'] == proof['primary']['gcode']
    print(file.name, result['sha256'])


def cross_sections(paths, roles, fit, folder):
    from PIL import Image
    from grip124 import RIBS, LENGTH, CREST
    name, = model.NAMES
    transform = read(LAYOUT.with_suffix('.frame.json'))['parts'][name]['assembly_to_machine']
    centre = np.array(transform)[:2,3]
    origin = centre - 16.
    grid = checks.GRID
    shape = (int(32/grid),)*2
    groups = np.rint(paths[:,7]*5).astype(int)
    total = int(round(5*LENGTH))
    assert np.array_equal(np.unique(groups),np.arange(1,total+1))
    layers = np.searchsorted(groups,np.arange(1,total+2))
    evidence = []
    preview = Image.new('RGB',(shape[1]*3,shape[0]*2),'white')
    sections = (1,2,10,48,total//2,total-2)
    for index,(start,end) in enumerate(zip(layers,layers[1:]),1):
        row = paths[start:end]
        x,y = (row[:,:2]-centre).T
        radius = np.hypot(x,y)
        half = row[:,3]*.5
        angle = (np.degrees(np.arctan2(y,x))-90)%360
        inner = radius-half
        # Below the first layer the removable foot joins the split. Above
        # that, no extrusion is allowed to bridge the two rounded lips.
        slot = float((abs(x)-half)[y>0].min())*2
        mask = checks.footprint(row,origin,shape)
        joint = None if index==1 else float((before & mask).sum())*grid**2
        if index in sections:
            preview.paste(Image.fromarray(np.where(mask[::-1],0,255).astype('uint8')),
                         ((sections.index(index)%3)*shape[1], (sections.index(index)//3)*shape[0]))
        h = (index-.5)/5.
        target = np.interp(min(h,LENGTH-h), *zip(*CREST))
        lands = []
        for a in RIBS:
            rib = inner[abs(angle-a)<6.]
            assert len(rib)
            lands.append(float(np.min(rib)))
        evidence.append([index, float(np.min(inner)),float(np.max(radius+half)),slot,
                         joint or 0, float(target), *lands])
        before = mask
    preview.save(folder/'sections.png')
    table = np.array(evidence)
    land = table[np.isclose(table[:,5],3.88)]
    repeat = table[1:]
    middle = repeat[(repeat[:,0]>=90)&(repeat[:,0]<total-90)]
    details = dict(layers=total, first_body_join_mm2=round(float(repeat[0,4]),3),
                   least_join_mm2=round(float(repeat[:,4].min()),3),
                   least_slot_mm=round(float(repeat[:,3].min()),3),bore_min_radius_mm=round(float(table[:,1].min()),4),
                   smallest_middle_radius_mm=round(float(middle[:,1].min()),4),
                   foot_diameter_mm=round(float(table[0,2]*2),3),outside_diameter_mm=round(float(repeat[:,2].max()*2),3),
                   grip_radii_mm=np.round([land[:,6:].min(axis=0),land[:,6:].max(axis=0)],4).tolist())
    print(details,flush=True)
    np.savetxt(folder/'section-samples.csv',table,fmt='%.5f',delimiter=',')
    assert details['least_slot_mm'] > .8
    assert 3.81 < land[:,6:].min() and land[:,6:].max() < 3.95
    assert details['bore_min_radius_mm']>3.80 and details['smallest_middle_radius_mm']>3.98
    assert details['least_join_mm2']>15 and details['foot_diameter_mm']>27
    return details


if __name__ == '__main__':
    (package if '--package' in sys.argv else qualify)(Path(sys.argv[1]))
