"""Verify both native passes of the mixed R129/R131 plate and the packaged bytes."""
from hashlib import sha256
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from combined131 import PLATE, LAYOUT, KIT, SOURCES, keys, grips, CARRIER, BRIM_MM, FIXTURES, TIES
from audit108 import checks, check
import audit129
import audit131
from paths118 import program, material
from design121 import read, sha
from kit111 import save
import verify118


def carrier_foot(v, roles, idx):
    """Measure actual joined paths. Do not count separate support islands."""
    foot = v[(v[:,7] < .21) & (v[:,6] == idx) & (v[:,5] != roles.index('Prime tower'))]
    rim = foot[:,5] == roles.index('Brim')
    support = np.isin(foot[:,5], [i for i,r in enumerate(roles) if r.startswith('Support')])
    assert rim.any() and (support & rim).sum() == 0
    origin = np.floor(foot[:,:2].min(0)) - 2
    dims = tuple(np.ceil((np.ceil(foot[:,:2].max(0))+2-origin)[::-1]/checks.GRID).astype(int))
    solid = checks.footprint(foot[~(rim | support)], origin, dims)
    joined = checks.footprint(foot[~support], origin, dims)
    islands = checks.lost_islands(joined, np.zeros_like(joined), origin)
    largest = max(islands, key=lambda row:row['area_mm2'])
    x0,y0,x1,y1 = largest['machine_xy_bounds']
    assert not checks.lost_islands(joined, solid, origin)
    return dict(largest_connected_mm2=largest['area_mm2'], islands=len(islands),
                x_span_mm=round(x1-x0,2), y_span_mm=round(y1-y0,2),
                holder_with_pads_mm2=round(float(solid.sum())*checks.GRID**2,2))


def check_pads(v, roles, idx, frame, ties=TIES):
    """Check every tie and both pad joints, without credit for support or brim."""
    origin, dims = np.array([-40.,-40.]), (800,800)
    m = np.asarray(frame['assembly_to_machine'])
    keep = (v[:,6] == idx) & (v[:,5] != roles.index('Prime tower'))
    rows = v[keep & ((v[:,7] <= .41) | ((v[:,7] >= 32.) & (v[:,7] < 33.1)))]
    rows[:,:2] = (rows[:,:2]-m[:2,3]) @ m[:2,[0,2]]
    is_support = np.isin(rows[:,5], [i for i,r in enumerate(roles) if r.startswith('Support')])
    layers = np.rint(rows[:,7]*5).astype(int)
    assert checks.GRID == .1
    result = {}
    for n in (1,2):
        solid = rows[(layers==n) & ~is_support & (rows[:,5]!=roles.index('Brim'))]
        stamp = checks.footprint(solid, origin, dims)
        islands = checks.lost_islands(stamp, np.zeros_like(stamp), origin)
        widths = []
        for x,w,a,b in ties:
            strip = stamp[round((a+40)*10):round((b+40)*10)+1,
                          round((x-w/2+40)*10)+1:round((x+w/2+40)*10)]
            widths.append(round(float(strip.sum(axis=1).min())*checks.GRID, 2))
        assert len(islands) == 1 and min(widths) >= 1.9, (n,widths,len(islands))
        result[str(n)] = dict(tie_widths_mm=widths, solid_islands=len(islands))
    # The new lower-key ledges start on layer 165. Look at the actual
    # interface directly below both and preserve the single release layer.
    for n in (163,164):
        prop = rows[(layers==n) & is_support]
        contact = checks.footprint(prop, origin, dims)
        def span(x0, x1):
            strip = contact[511:531, round((x0+40)*10):round((x1+40)*10)]
            return round(float(strip.any(axis=0).sum())*checks.GRID, 1)
        backing = [span(-30,-11),span(12.8,30)]
        result[f'support_span_layer_{n}_mm'] = backing
        if n == 163:
            assert min(backing) > 12, backing
        else:
            assert max(backing) == 0, backing
    return result


def verify(work, *, plate=PLATE, kit=KIT, inspect_clip=audit129.cap_inspection,
           assembly=None, stud_check=None, ties=TIES, sections=audit129.sections):
    layout = plate/'layout.3mf'
    frame = read(layout.with_suffix('.frame.json'))
    names = keys.NAMES + audit131.NAMES
    assert frame['names'] == names and len(names) == 18
    reference, guides = {}, {}
    for source, parts in zip(SOURCES, (keys.NAMES, audit131.NAMES), strict=True):
        root = source.parent.parent
        guide = root/'assembly-guide.json'
        guides[root.parent.name] = sha(guide)
        assert read(root/'fit.json')['guide'] == sha(guide)
        assert sorted(sum(read(guide)['print_components'].values(), [])) == sorted(parts)
        assert sha(source) == frame['layouts'][root.parent.name]
        verify118.NAMES = parts
        settings = verify118.motion_settings(source)
        if reference:
            assert settings['profile'] == reference['profile']
        reference.update(settings)
    verify118.NAMES = names
    assert verify118.motion_settings(layout) == reference
    stages = [work/phase/'Complete.gcode.3mf' for phase in ('primary','reopened')]
    for file in stages:
        assert verify118.motion_settings(file,reference['profile']) == reference
    cache = work/'combined-evidence.json'
    if not cache.is_file():
        save(cache,check(plate,names,*stages,fixtures=FIXTURES))
    report = read(cache)
    assert report['frame'] == frame and frame['layout_sha256'] == sha(layout)
    if assembly:
        actual = read(assembly)
        assert read(assembly.parent/'fit.json')['guide'] == sha(assembly)
        assert sorted(sum(actual['print_components'].values(), [])) == sorted(names)
        guides[assembly.parent.parent.name] = sha(assembly)
    report['guides'] = guides
    parts = frame['parts']
    specs = read(grips.PLATE.parent/'fit.json')['grips']
    for file in stages:
        folder = file.parent
        record = report[folder.name]
        raw, ids = program(file)
        assert set(ids) == set(names) and sha(file) == record['archive']
        assert sha256(raw.encode()).hexdigest() == record['gcode_sha256']
        record['machine'] = read(folder/'machine.json')
        assert record['machine']['machine']['passed'] and record['machine']['archive_sha256'] == sha(file)
        assert set(record['machine']['parts']) == set(names)
        v,roles,_ = checks.q.extrusion_points(raw,.06)
        foot = carrier_foot(v,roles,ids[CARRIER])
        print(folder.name, foot, flush=True)
        record['carrier_foot'] = foot
        assert foot['islands'] == 1 and foot['largest_connected_mm2'] > 2550
        assert foot['holder_with_pads_mm2'] > 2000 and foot['y_span_mm'] > 60
        assert record['parts'][CARRIER]['second_layer_join_mm2'] > 2000
        record['carrier_pads'] = check_pads(v, roles, ids[CARRIER], parts[CARRIER], ties)
        print(folder.name,record['carrier_pads'],flush=True)
        with ZipFile(file) as z:
            cfg = ET.fromstring(z.read('Metadata/model_settings.config'))
            obj, = [o for o in cfg.findall('object') if o.find("metadata[@key='name']").get('value') == CARRIER]
            assert float(obj.find("metadata[@key='brim_width']").get('value')) == BRIM_MM
        audit129.work = folder
        record['holder'] = sections(v,roles,ids,parts,inspect_clip=inspect_clip)
        if stud_check:
            record['holder']['studs'] = stud_check(v,roles,ids,parts)
        print(folder.name, 'key kit checked',flush=True)
        record['grips'] = {}
        for name,g in audit131.TRIALS.items():
            rows = material(v,roles,ids[name])
            assert len(rows) == np.count_nonzero((v[:,6]==ids[name]) & (v[:,5]!=roles.index('Prime tower')))
            centre = np.array(parts[name]['assembly_to_machine'])[:2,3]
            assert parts[name]['source_sha256'] == specs[name]['sha256']
            record['grips'][name] = audit131.verify_grip(g,rows,centre,folder/name,specs[name])
        del v
        record['views'] = {f.relative_to(folder).as_posix():sha(f) for f in sorted(folder.rglob('*.png'))}
    for name in audit131.NAMES:
        a,b = (np.loadtxt(f.parent/name/'sections.csv',delimiter=',') for f in stages)
        delta = np.max(np.abs(a-b),axis=0)
        assert np.all(delta <= [0,.02,.02,.2,.2,.003]), (name,delta)
        report.setdefault('reopened_difference',{})[name] = delta.round(4).tolist()
    save(plate/'checks.json', report)
    files = [plate/'checks.json', layout.with_suffix('.frame.json')]
    out = checks.package(stages[0],plate/kit,set(names),files)
    receipt = read(plate/'print-only.json')
    assert receipt['sha256']==sha(out)
    assert receipt['reviewed_reports_sha256']=={f.name:sha(f) for f in files}
    with ZipFile(out) as z:
        assert z.testzip() is None
        objs = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(o.get('name') for o in objs) == sorted(names)
        assert all(o.get('skipped') == 'false' for o in objs)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==report['primary']['gcode_sha256']
    print('Checked',len(names),sha(out),flush=True)


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
