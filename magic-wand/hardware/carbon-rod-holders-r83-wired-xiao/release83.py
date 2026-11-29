"""Release the six-owner plate only after both native runs pass the same working-space checks."""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
from zipfile import ZipFile
import json,sys

from plate83 import NAMES,OUT,R82,HOLDER,KEEPER,read,write
import release61


PRINT='R83-Wired-XIAO-and-Click-Retainer-A1-mini-PETG-print-only.3mf'
NATIVE='OP1-hinge.gcode.3mf'
REPORTS=('OP1-hinge.gcode.native.json','separation-and-machine.json','bed-edges.json','bases.json',
         'layers.json','brim-release.json','click-pads.json','click-tines.json','click-routes.json','wired-routes.json','donor-process.json')


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def inspect_working(report):
    for name in ('holder','keeper','cable_clip'):
        for route,row in report[name].items():
            for obstruction in row['obstructed_poses']:
                types=set(obstruction['bead_counts'])
                # This one disposable skirt is removed before the wires and board are fitted.
                assert name=='keeper' and route=='top_wiring' and types=={'Brim'},(name,route,obstruction)
    from strap83 import BRIDGE_FEED_MM_S
    assert report['bridge_feed_and_feature']
    assert all(row['speed_mm_s']<=BRIDGE_FEED_MM_S+.05 for row in report['bridge_feed_and_feature'].values())
    assert report['holder_roof_spans']
    for span in report['holder_roof_spans']:
        assert span['two_anchors'] and span['mm']<13.6 and span['bend_mm']<.25
        assert all(report['bridge_feed_and_feature'][str(n)]['part_fan_pwm']>=250 for n in span['gcode_lines'])
    for r in report['usb_surround_layers']:
        assert len(r['individual_side_strips'])==2
        assert all(x['bead_coverage_fraction']>.94 for x in r['individual_side_strips'].values())
        assert r['printed_attachment_band_mm2']>3.
    assert len(report['usb_surround_layers'])==3
    assert min(row['deposited_section_mm2'] for row in report['right_paw_neck'])>4.5
    for span in report['keeper_starting_spans']:
        assert span['two_anchors'] and span['bend_mm']<.2 and span['mm']<13.,span
    for rows in report['keeper_shoulder_welds'].values():
        assert len(rows)>=2 and all(i['area_mm2']>.9*i['probe_mm2'] for i in rows)
    catch=report['catch_sections']
    for name in ('lift_root','lift_edge'):
        assert all(i['deposited']>.90 for i in catch[name]),(name,catch[name])
    assert all(i['after_brim_removal']<.10 for i in catch['spring_slit'])
    assert max(i['deposited'] for i in catch['spring_slit'] if i['z_mm']>.201)<.10
    solid=[i['deposited'] for i in catch['stop'] if i['design']>.97]
    clear=[i['deposited'] for i in catch['stop'] if i['design']<.01]
    assert len(solid)>=2 and min(solid)>.9 and len(clear)>=2 and max(clear)<.08


def pack(primary,reopened):
    checked={}
    reports=[]
    guide=OUT/'assembly-guide.json'
    holder_report=read(OUT/'usb-clearances.json')
    assert holder_report['worst_overlap_mm3']<.001
    assert all(r['complete_holder_end_overlap_mm3']<.001 for r in holder_report['metal_and_inserts'].values())
    assert all(r['new_overlap_mm3']<.001 for r in holder_report['cable_moulding_12_6x6_7'])
    harness=read(OUT/'harness-clearances.json')
    for row in harness['groups'].values():
        assert row['board_loading_holder_overlap_mm3']<.001 and row['board_loading_parked_keeper_overlap_mm3']<.001
        assert row['all_keepers_overlap_mm3']<.001 and row['side_entry_min_gap_lower_bound_mm']>.10
    assert not harness['wire_to_wire_overlap_mm3']
    assert max(harness['wire_to_components_max_overlap_mm3'].values())<.001
    assert max(harness['wire_to_rod_loading_overlap_mm3'].values())<.001
    design=read(OUT/'wired83.json')
    assert design['passes'] and set(design['parts'])=={HOLDER,KEEPER}
    layout=digest(primary/'layout.3mf')
    for name,folder,prefix in [('primary',primary,''),('reopened',reopened,'reopened-')]:
        assert digest(folder/'layout.3mf')==layout
        frame=read(folder/'layout.frame.json')
        assert frame['layout_sha256']==layout and set(frame['parts'])==set(NAMES)
        for row in frame['parts'].values():assert digest(OUT/row['source'])==row['source_sha256']
        sha=digest(folder/NATIVE)
        receipt=read(folder/'OP1-hinge.gcode.native.json')
        assert receipt['return_code']==0 and receipt['archive_sha256']==sha
        assert receipt['slice_input_sha256']==(layout if name=='primary' else checked['primary']['archive_sha256'])
        assert receipt['reopened_sliced_archive']==(name=='reopened')
        assert len(receipt['plates'])==1 and not receipt['plates'][0]['warning_message']
        with ZipFile(folder/NATIVE) as native:
            gcode=sha256(native.read('Metadata/plate_1.gcode')).hexdigest()
        checked[name]=dict(archive_sha256=sha,gcode_sha256=gcode)
        for f in REPORTS:
            report=read(folder/f)
            if f=='donor-process.json':
                assert report['matches_donor_process'] and report['native_gcode_sha256']==gcode
            else:assert report['archive_sha256']==sha,(name,f)
            if f=='wired-routes.json':inspect_working(report)
            if f=='brim-release.json':
                assert len(report['components'])==1
                brim=report['components'][0]
                assert brim['whole_connected_brim_area_mm2']>400 and brim['free_gap_to_permanent_near_slit_mm']>=.14
            if f=='click-routes.json':assert all(not r['obstructed_poses'] for sub in report['parts'].values() for r in sub.values())
            if f=='layers.json':assert set(report['parts'])==set(NAMES) and all(not r['completely_unsupported_starts'] for r in report['parts'].values())
            dest=OUT/(prefix+f);copyfile(folder/f,dest);reports.append(dest)
    for f in ('layout.3mf','layout.frame.json',NATIVE):copyfile(primary/f,OUT/f)
    review=OUT/'review.json'; write(review,dict(revision='R83',physical_fit_verified=False,
        print_trial_qualified=True,inventory=list(NAMES),layout_sha256=layout,assembly_guide_sha256=digest(guide),slices=checked))
    reports.extend([review,OUT/'wired83.json',OUT/'harness-clearances.json',OUT/'usb-clearances.json'])
    with ZipFile(primary/NATIVE) as z:(OUT/'tray.png').write_bytes(z.read('Metadata/top_1.png'))
    # Preserve the identical frozen file seen in Studio Preview. The native
    # packager's receipt already binds its non-editable model wrapper to the G-code.
    preview=primary/'ui-preview'
    if not (preview/PRINT).is_file():
        preview.mkdir(exist_ok=True)
        release61.package(OUT/NATIVE,preview/PRINT,set(NAMES))
    receipt=read(preview/'print-only.json')
    assert receipt['sha256']==digest(preview/PRINT) and receipt['source_sha256']==checked['primary']['archive_sha256']
    assert receipt['gcode_sha256']==checked['primary']['gcode_sha256'] and set(receipt['parts'])==set(NAMES)
    with ZipFile(preview/PRINT) as wrapper,ZipFile(OUT/NATIVE) as source:
        assert wrapper.testzip() is None and wrapper.read('Metadata/plate_1.gcode')==source.read('Metadata/plate_1.gcode')
    copyfile(preview/PRINT,OUT/PRINT)
    receipt['reviewed_reports_sha256']={p.name:digest(p) for p in reports}
    write(OUT/'print-only.json',receipt)


if __name__=='__main__':pack(Path(sys.argv[1]),Path(sys.argv[2]))
