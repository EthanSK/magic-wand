"""Validate the two offline artifacts and the exact release that the viewer will load."""
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from hashlib import sha256

from guide104 import HERE, OUT, PRIOR, CARRIER, MOVING, sha


def read(path):
    return json.loads(path.read_text())


def verify():
    cleaned=read(OUT/'clean104.json')
    final=read(OUT/'click104.json')
    assert cleaned['passes'] and not cleaned['failed']
    for generation in (cleaned,final):
        for source,expected in generation['source_sha256'].items():
            assert sha(HERE/source)==expected,source
    for mesh,details in final['written'].items():
        assert sha(OUT/mesh)==details['sha256'],mesh
    group=final['holder']['deck_openings']
    assert group['cut'] and len(group['best_grid']['at_xy_mm'])==3
    pattern=read(OUT/'windows.json')
    button=read(OUT/'button.json')
    sections=read(OUT/'sections.json')
    catalog=HERE.parent/'carbon-rod-holders/assembly/catalog.json'
    data=read(catalog)
    choices={v['id']:v for v in data['versions']}
    assert len(choices)==len(data['versions'])
    guide_path=OUT/'assembly-guide.json'
    assert (catalog.parent/choices['r104']['guide']).resolve() == guide_path
    guide=read(guide_path)
    assert guide['revision']=='R104' and not guide['physical_fit_verified']
    assert guide['sources']['r103_guide_sha256']==sha(PRIOR/'assembly-guide.json')
    for name,code in guide['sources']['meshes_sha256'].items():
        assert sha(OUT/name)==code,name
    for key in ('key','dfr','battery','pin_hinge','op1_clips','finger_rest'):
        m=guide['modules'][key]
        assert m['actors']['carrier']['file']==CARRIER[0]
        if key in ('dfr','pin_hinge'):
            assert m['actors']['carrier']['morphFile']==CARRIER[1]
            assert m['actors']['cap']['file']=='models/'+MOVING[0]
            assert sha(OUT/m['actors']['paddle_stop']['file'])==sha(OUT/'models'/MOVING[1])
            sample=m['steps'][17]['samples']
            stop=sample[0]['paddle_stop']
            assert all(p['paddle_stop']==stop for p in sample)
            assert abs(sample[0]['plunger'][11]-sample[len(sample)//2]['plunger'][11]-.809)<.001
    for folder,names in [('print-keys',{'Key_Carrier'}),('print-pair',{'Touch_Paddle','Lift_Stop_Bar'})]:
        root=OUT/folder
        receipt=read(root/'print-only.json')
        assert set(receipt['parts'])==names
        record=root/'qualification.json'
        assert sha(record)==receipt['reviewed_reports_sha256'][record.name]
        verified=read(record)
        assert not verified['physical_fit_verified'] and set(verified['slices'])=={'primary','reopened'}
        assert verified['slices']['primary']['tower']['archive_sha256']==receipt['source_sha256']
        for stage,recorded in verified['slices'].items():
            original=recorded['tower']['archive_sha256']
            if folder=='print-keys':
                cut=pattern[stage]
                assert cut['source']==original and not recorded['warnings']
                assert [h['xy'] for h in cut['holes']]==group['best_grid']['at_xy_mm']
                assert min(h['min_clear_diagonal_mm'] for h in cut['holes'])>2.5
                assert len(cut['links'])==2 and min(link['min_sampled_mm'] for link in cut['links'])>=.8
                assert recorded['interfaces']['unsupported_starts']==0
                for side in ('left','right'):
                    old=sections['R103'][side]
                    new=sections[stage][side]
                    for dimension in ('moving_roof_gap_pressed','side_gap','floor_gap_pressed','white_plug_gap_pressed'):
                        assert new[dimension]>old[dimension]
            else:
                assert button[stage]['input_sha256']==original
                assert button[stage]['case_margin_mm']>0 and max(button[stage]['button_gap_mm'])<.03
                assert button[stage]['auxiliary_samples_at_case']==0
        if folder=='print-keys':
            assert verified['actual_sections']==sections
            assert sha(OUT/'motion.json')==verified['geometry_report_sha256']
            assert sha(OUT/CARRIER[0])==verified['part']['source_sha256']
            assert sha(root/'layout.3mf')==verified['layout_sha256']
        else:
            assert all(sha(OUT/'models'/f)==verified['models'][f] for f in MOVING)
            assert sha(next(root.glob('*editable.3mf')))==verified['editable']
        archive=root/receipt['file']
        assert sha(archive)==receipt['sha256'] and receipt['gcode_bytes_unchanged']
        with ZipFile(archive) as z:
            assert z.testzip() is None
            assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==receipt['gcode_sha256']
            assert not ET.fromstring(z.read('3D/3dmodel.model')).findall('{*}build/{*}item')
            objects=ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
            assert len(objects)==len(names) and {o.get('name') for o in objects if o.get('skipped')=='false'}==names
        print('Checked',archive.name,sorted(names))
    motion=read(OUT/'motion.json')
    fit=read(OUT/'fit.json')
    assert fit['new_open_mm3']<.001
    assert max(v[1] for v in fit['new_contact_per_route_samples_and_mm3'].values())<.001
    assert not motion['physical_fit_verified']
    release=motion['R104']
    contact=release['button_alignment']
    assert contact['poses']==153 and contact['min_intersection_after_0p01_mm3']>0
    assert contact['min_case_clearance_mm']>0 and contact['max_gap_mm']<.01
    assert release['swing_open_overlap_mm3']<.001
    assert min(release['pad_free_lift_mm'])>1 and max(release['pad_free_lift_mm'])<2
    insertion=read(OUT/'insertion.json')
    assert insertion['case_worst_shift_mm']>0 and insertion['insert_guide_overlap_mm3']<.001
    assert insertion['post_bar_new_contact_mm3']<.001
    report=read(OUT/'material.json')
    grid=read(OUT/'grid-comparison.json')
    assert grid['cut_carrier_sha256']==sha(OUT/CARRIER[0])
    assert grid['with_grid']['model_g']==report['release']['carrier']['model_g']
    assert grid['with_grid']['source_layout']==report['release']['carrier']['source_layout']==sha(OUT/'print-keys/layout.3mf')
    assert report['release']['pair_archive']==sha(next((OUT/'print-pair').glob('*print-only.3mf')))
    assert round(grid['uncut']['model_g']-grid['with_grid']['model_g'],5)==grid['saved_g']>0
    assert round(report['previous']['estimated_g']-report['release']['estimated_g'],4)==report['saved_g']>0
    print('Comparative contact probe',release['contact_area_comparison'])
    print('Direct engagement',contact)
    print('Estimated saving in grams',report['saved_g'],'of which grid',grid['saved_g'])
    print('Guide assets',len(guide['sources']['meshes_sha256']),'R104')


if __name__=='__main__':
    verify()
