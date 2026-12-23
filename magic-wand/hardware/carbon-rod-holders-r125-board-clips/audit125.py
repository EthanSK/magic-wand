"""Inspect native toolpaths, the cap seats and the matched printed post profiles."""
from hashlib import sha256
from pathlib import Path
import sys
import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from PIL import Image

from plate125 import model, SOURCE, LAYOUT, PLATE, KIT, checks, ORDER, GRIP, BAR, LEFT, RIGHT
from kit111 import save, PROFILE, metaval
from design121 import read, sha
from paths118 import program, material
import verify118, audit121, audit123, audit124


def qualify(work,cradle):
    guide = read(model.NEW)
    fit = read(model.OUT/'fit.json')
    frame = read(LAYOUT.with_suffix('.frame.json'))
    assert guide['revision']=='R125' and fit['guide']==sha(model.NEW)
    assert sum(guide['print_components'].values(),[])==model.NAMES
    for path,h in guide['sources']['meshes_sha256'].items():
        assert sha(model.OUT/path)==h
    for part in frame['parts'].values():
        assert sha(PLATE/part['source'])==part['source_sha256']
    assert frame['layout_sha256']==sha(LAYOUT)
    verify118.NAMES = [BAR,LEFT,RIGHT]
    reference = verify118.motion_settings(SOURCE)
    verify118.NAMES = [GRIP]
    lower = verify118.motion_settings(audit124.LAYOUT)
    assert lower['profile']==reference['profile']
    reference[GRIP]=lower[GRIP]
    checks.NAMES = verify118.NAMES = ORDER
    assert verify118.motion_settings(LAYOUT)==reference
    old = read(audit123.PLATE/'checks.json')
    assert sha(cradle)==old['primary']['archive']
    orig, labels = program(cradle)
    coords,roles,_ = checks.q.extrusion_points(orig,.046)
    seat = material(coords,roles,labels[audit123.PADDLE])
    sizes = read(audit123.LAYOUT.with_suffix('.frame.json'))['parts']
    sizes[BAR] = frame['parts'][BAR]
    report = dict(layout=sha(LAYOUT),guide=sha(model.NEW),fitted_cradle=sha(cradle),physical_fit_verified=False)
    for stage in ['primary','reopened']:
        report[stage]=inspect(work/stage,reference,frame['parts'],seat,sizes)
    for field in ('footprint','sections','caps','bar'):
        assert report['primary'][field]==report['reopened'][field],field
    save(PLATE/'checks.json',report)


def inspect(folder,ref,parts,seat,sizes):
    archive = folder/'Complete.gcode.3mf'
    proof = read(archive.with_suffix('.native.json'))
    assert proof['archive_sha256']==sha(archive) and proof['return_code']==0
    assert len(proof['plates'])==1 and not proof['plates'][0]['warning_message']
    base = checks.check_layout(LAYOUT)
    assert verify118.motion_settings(archive,ref['profile'])==ref
    with ZipFile(archive) as z:
        cfg = json.loads(z.read(PROFILE))
        checks.native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),model.NAMES)
        for obj in ET.fromstring(z.read('Metadata/model_settings.config')).findall('object'):
            assert metaval(obj,'enable_support')=='0'
            assert metaval(obj,'brim_type')=='no_brim'
        for key in ('plate_1.png','top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        digest = sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    for key in ('timelapse_type','enable_prime_tower','filament_colour','filament_type',
                'printer_model','nozzle_diameter','curr_bed_type'):
        assert cfg[key] == base[key]
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
    checks.audit(archive,LAYOUT,folder/'machine.json',expected=set(ORDER))
    tower = checks.measure(archive)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    raw,ids = program(archive)
    assert set(ids)==set(ORDER)
    v,roles,_ = checks.q.extrusion_points(raw,.046)
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    wipe = v[:,5]==roles.index('Prime tower')
    assert np.array_equal(np.unique(v[wipe,7]),np.unique(v[:,7]))
    rows = {k:material(v,roles,ids[k]) for k in ORDER}
    footprints = {k:checks.footprint_stats(p,roles) for k,p in rows.items()}
    print('Beds',footprints,flush=True)
    for x in footprints.values():
        assert not x['floating'] and x['second_layer_join_mm2']>14
    caps = {name:cap_inspection(rows[name],parts[name],folder/(name+'.png')) for name in (LEFT,RIGHT)}
    bar = audit123.posts(seat,rows[BAR],sizes)
    old = read(audit124.LAYOUT.with_suffix('.frame.json'))['parts'][GRIP]
    assert old['assembly_to_machine']==parts[GRIP]['assembly_to_machine']
    sections = audit124.cross_sections(rows[GRIP],roles,read(model.GRIP.parent/'fit.json'),folder)
    return dict(archive=sha(archive),gcode=digest,native=proof,footprint=footprints,tower=tower,bar=bar,
                machine=read(folder/'machine.json'),sections=sections,caps=caps,
                views={f.name:sha(f) for f in sorted(folder.glob('*.png'))})


def cap_inspection(p,part,image):
    # The top is printed flat. Reject a missing tooth, filled channel,
    # empty roof or any dropped arm on either side of the post.
    side = -1 if image.stem==LEFT else 1
    pos = (np.array(part['assembly_to_machine'])@[side*model.CX,model.CY-1.32,model.TOP,1])[:2]
    p=p[np.all(np.abs(p[:,:2]-pos)<2.65,axis=1)]
    origin=pos-3.
    n=int(round(6./checks.GRID))
    cells = Image.new('L',(n*6,n*3),255)
    levels = np.unique(p[:,7])
    print(image.name,levels,flush=True)
    assert len(levels)==18
    widths = []
    for i,z in enumerate(levels):
        row=p[p[:,7]==z]
        mask=checks.footprint(row,origin,(n,n))
        cells.paste(Image.fromarray(np.where(mask[::-1],0,255).astype('uint8')),((i%6)*n,(i//6)*n))
        x,y=(row[:,:2]-pos).T
        if i<3:
            assert mask[n//2,n//2]
        elif i<16:
            lane=(abs(y+.36)<.24)
            assert (x[lane]<0).any() and (x[lane]>0).any()
            width=2*(np.abs(x[lane])-row[lane,3]*.5).min()
            widths.append(round(float(width),4))
        else:
            assert mask[int((3+1.02)/checks.GRID),n//2]
    cells.save(image)
    print('Cap opening',widths,flush=True)
    assert min(widths[:6])>2.60 and min(widths[6:])>1.65 and max(widths[-4:])<2.40
    assert max(a-b for a,b in zip(widths,widths[1:])) < .63
    return dict(channel_widths=widths,roof_layers=3,tooth_layers=2)


def package(work):
    report=read(PLATE/'checks.json')
    assert report['layout']==sha(LAYOUT) and report['guide']==sha(model.NEW)
    for stage in ('primary','reopened'):
        path=work/stage
        result=report[stage]
        assert result['archive']==sha(path/'Complete.gcode.3mf')==result['machine']['archive_sha256']
        assert result['machine']['machine']['passed'] and set(result['machine']['parts'])==set(ORDER)
        assert all(sha(path/k)==h for k,h in result['views'].items())
    files=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),model.OUT/'fit.json']
    dest=checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(ORDER),files)
    result=read(PLATE/'print-only.json')
    assert result['reviewed_reports_sha256']=={p.name:sha(p) for p in files}
    assert result['sha256']==sha(dest) and result['gcode_bytes_unchanged']
    with ZipFile(dest) as z:
        assert z.testzip() is None
        objs=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(o.get('name') for o in objs)==sorted(ORDER)
        assert all(o.get('skipped')=='false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==report['primary']['gcode']==result['gcode_sha256']
    print(dest.name,result['sha256'])


if __name__=='__main__':
    work=Path(sys.argv[1])
    if sys.argv[2]=='--package':
        package(work)
    else:
        qualify(work,Path(sys.argv[2]))
