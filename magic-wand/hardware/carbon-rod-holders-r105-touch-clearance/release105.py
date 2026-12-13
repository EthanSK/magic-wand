"""Bind independently verified slices, machine checks and assembly CAD. No Send."""
from hashlib import sha256
from shutil import copyfile

from kit105 import *
from seams105 import lower_seam
from audit103 import package, sha
from audit105 import check_layout, native_plate


def read(path):
    return json.loads(path.read_text())


def check(folder, layout):
    path=folder/'OP1-hinge.gcode.3mf'
    receipt=read(path.with_suffix('.native.json'))
    beads=read(folder/'beads.json')
    mechanism=read(folder/'stroke.json')
    machine=read(folder/'machine.json')
    fixtures=read(folder/'peel.json')
    ties=read(folder/'ties.json')
    load=read(folder/'load-paths.json')
    crossing=read(folder/'cross.json')
    assert receipt['return_code']==0 and not receipt['plates'][0]['warning_message']
    assert sha(path)==receipt['archive_sha256']==machine['archive_sha256']==beads['archive']==load['archive_sha256']
    assert sha(path)==mechanism['sha256']==beads['tower']['archive_sha256']
    assert machine['layout_sha256']==sha(layout)
    with ZipFile(path) as z:
        native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),NAMES)
        seam=lower_seam(z.read('Metadata/plate_1.gcode').decode())
        code=sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
        assert code==beads['gcode_sha256']==ties['gcode_sha256']
    commands=machine['machine']
    assert fixtures['archive_sha256']==sha(path)
    # The machine check hashes the whole sliced archive. The tie and
    # bead checks above hash its extracted G-code stream individually.
    assert commands['project_sha256']==sha(path) and commands['passed']
    assert commands['first_object_nozzle_target_c']==245 and commands['first_object_bed_target_c']==60
    assert commands['ending_heater_targets_c']==[0,0] and commands['printing_temperature_wait_present']
    assert commands['machine_limits_unchanged'] and machine['minimum_separation_mm']>1
    assert set(crossing)=={'1','2','96','97','98','99'}
    for level,rows in crossing.items():
        assert len(rows)==2
        for row in rows:
            closed=int(level in seam and row['lane']==6.85 and row['name']=='lower')
            assert row['count']+closed>=2 and row['longest_mm']>1.5
    for l in ('1','2'):
        t=ties['layers'][l]
        assert t['connected_from_carrier_deck']>1800 and min(t['tie_widths_at_y_7'])>=.8
        assert all(t['both_pad_interiors_reached'])
    assert all(ties['layers'][str(n)]['reaches_outboard_tip_positive'] and
               ties['layers'][str(n)]['reaches_outboard_tip_negative'] for n in range(96,100))
    assert not load['parts']['Key_Carrier']['completely_unsupported_starts']
    assert fixtures['actual_unfilled_gap_mm']==.2 and not fixtures['intervening_deposit_directly_between_fixture_and_its_overhang_mm2']
    assert fixtures['all_fixture_min_radial_rod_clearance_mm']>0 and fixtures['all_fixture_min_pouch_rectangle_clearance_mm']>0
    assert fixtures['all_riser_layers_present'] and not fixtures['riser_unsupported_components']
    assert set(beads['parts'])==set(NAMES)
    assert all(not x['floating'] and x['second_layer_join_mm2']>3 for x in beads['parts'].values())
    assert min(beads['full_width_gaps'].values())>1
    assert beads['tower_layers']==beads['parts']['Key_Carrier']['layers']
    assert min(mechanism['switch'][k] for k in ('aligned_clearance_mm','worst_shifted_clearance_mm'))>0
    return dict(machine=commands,paths=beads,mechanism=mechanism,
                time_s=receipt['plates'][0]['total_predication'],
                fixture_to_rod_mm=fixtures['all_fixture_min_radial_rod_clearance_mm'],
                fixture_to_pouch_mm=fixtures['all_fixture_min_pouch_rectangle_clearance_mm'],
                release_gap_mm=fixtures['actual_unfilled_gap_mm'],ties=ties['layers']['1'],
                brace_crossings=crossing,lower_neck_seam=seam,warnings=[])


def finish(root):
    layout=root/'layout.3mf'
    check_layout(layout)
    data=read(root/'manifest.json')
    assert data['layout']==sha(layout)
    design=read(OUT/'design105.json')
    assert design['source_sha256']['design105.py']==sha(HERE/'design105.py')
    assert all(sha(OUT/name)==record['sha256'] for name,record in design['written'].items())
    guide=read(OUT/'assembly-guide.json')
    assert guide['revision']=='R105' and not guide['physical_fit_verified']
    assert all(sha(OUT/name)==code for name,code in guide['sources']['meshes_sha256'].items())
    frame=read(root/'keys/layout.frame.json')
    assert frame['parts']['Key_Carrier']['source_sha256']==sha(OUT/'key-carrier.stl')
    assert sha(root/'keys/layout.3mf')==data['parts']['Key_Carrier']['source']==frame['layout_sha256']
    assert sha(root/'pair/layout.3mf')==data['parts']['Touch_Paddle']['source']
    data.update(revision='R105',physical_fit_verified=False,
                meshes={str(p.relative_to(OUT)):sha(p) for p in OUT.rglob('*.stl')},
                travel=sha(OUT/'motion.json'),guide=sha(OUT/'assembly-guide.json'))
    shape=read(root/'shape.json')
    assert shape['unintended_carrier_intersection_mm3']==0 and shape['continuous_20mm_sweep_after_cut']['carrier_overlap_mm3']==0
    data['brace_release']=shape['continuous_20mm_sweep_after_cut']
    data['slices']={label:check(folder,layout) for label,folder in [('primary',root),('reopened',root/'reopened')]}
    printed=OUT/'print'
    printed.mkdir(exist_ok=True)
    report=printed/'qualification.json'
    prev.write_json(report,data)
    copyfile(layout,printed/'layout.3mf')
    printfile=printed/'R105-Complete-Magic-Wand-A1-mini-PETG-print-only.3mf'
    package(root/'OP1-hinge.gcode.3mf',printfile,set(NAMES),(report,))
    with ZipFile(printfile) as z:
        assert not ET.fromstring(z.read(MODEL)).find('{*}build').findall('{*}item')
        native_plate(ET.fromstring(z.read('Metadata/slice_info.config')),NAMES)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==data['slices']['primary']['paths']['gcode_sha256']
    for path in (layout,printfile):
        with ZipFile(path) as z:
            for name in z.namelist():
                content=z.read(name).lower()
                assert not any(term in content for term in (b'/users/',b'/private/',b'agent workspace',b'codex/2026',b'192.168.')),name
    print('Qualified',sha(printfile),flush=True)


if __name__=='__main__':
    finish(Path(sys.argv[1]))
