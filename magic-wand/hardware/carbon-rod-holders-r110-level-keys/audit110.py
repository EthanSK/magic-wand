"""Check the actual combined slices before packaging a single executable plate."""
from pathlib import Path
from zipfile import ZipFile
import json
import sys
from plate110 import PLATE, OUT, NAMES, LABEL, digest, DONOR
from audit108 import check, checks, save
from paths110 import fittings, np
import paths106
import roof106
import stroke105


def analyse(archive, frame, rise):
    with ZipFile(archive) as z:
        text=z.read('Metadata/plate_1.gcode').decode()
    assert '; wall_generator = arachne' in text
    # Apply the inverse local deck motion before checking the same
    # socket bearing sections against the R106 press-fit reference.
    tf=np.array(frame['Key_Carrier']['assembly_to_machine'])
    tf[1,3]+=rise
    rows,roles,all_lines=paths106.read(text,tf)
    info=fittings(all_lines,roles,frame)
    carrier=rows[(rows[:,6]==2)]
    collars=paths106.analyse(carrier,roles)
    assert len(collars)==8
    for name,value in collars.items():
        assert -.12<value['minimum_radial_gap_mm']<0 and value['layers_close_to_collar']>=2, (name,value)
        assert all(-.12<g<0 for g in value['gap_per_rib_mm'].values()),(name,value)
    info['collars']=collars
    # Compare the relocated upper bridge in its original socket frame.
    key=json.loads((roof106.OUT/'assembly-guide.json').read_text())['modules']['key']
    info['socket_roof']=roof106.inspect(archive,tf,key)
    del rows,all_lines,text,carrier
    # A fixed-height paddle uses the validated 153 offsets and press
    # poses of the matching OP1 button. Check both revised lower loops.
    # The new curved ridge stops just below the former flat datum. Stroke105
    # uses the nominal 20.97 plane. Bound that error at the moving switch
    # and at the fixed stops, rather than assuming an exact printed height.
    x,y,h=np.asarray(frame['Touch_Paddle']['assembly_to_machine'])[:3,3]
    assert np.allclose([x,y],[107,20.65])
    drop=20.97-h
    assert 0<=drop<.05
    stroke105.assess(archive)
    report=json.loads((archive.parent/'stroke.json').read_text())
    assert report['sha256']==digest(archive)
    sw=report['switch']
    sw['datum_uncertainty_mm']=round(float(drop),5)
    sw['clearance_lower_bound_mm']=round(float(sw['worst_shifted_clearance_mm']-drop-.002),4)
    assert sw['clearance_lower_bound_mm']>.15
    # Even the full crest difference at the nose only needs a small
    # change of resting angle. The lift stop is checked at both extremes.
    rotation=np.rad2deg(np.arcsin((drop+.002)/46.719))
    sw['max_rest_shift_deg']=round(float(rotation),4)
    assert rotation<.07 and min(sw['tip_gap_mm'])-drop>-.05
    for side in ('left','right'):
        item=report['section'][side]
        # R105 measured the original rectangle at the ear. At the loop
        # itself the replacement bar lacks the lowest 0.2 mm layer.
        from design109 import RELIEF
        item['free_lift_at_guide']=round(item['free_lift_at_guide']+RELIEF,4)
        item['min_vertical_margin_mm']=round(float(min(item['floor_gap_pressed'],
            item['moving_roof_gap_pressed'],item['free_lift_at_guide'])-drop-.002),4)
        assert item['min_vertical_margin_mm']>.4
    info['stroke']=report
    return info


def qualify(first,second,rise):
    result=check(PLATE,NAMES,first,second)
    result['guide_sha256']=digest(OUT/'assembly-guide.json')
    for name,path in [('primary',first),('reopened',second)]:
        item=result[name]
        item['fit']=analyse(path,result['frame']['parts'],rise)
        assert item['parts']['Lift_Stop_Bar']['second_layer_join_mm2']>60
        assert item['parts']['Key_Carrier']['contact_mm2']>1800
    report=PLATE/'checks.json'
    save(report,result)
    checks.package(first,PLATE/LABEL,set(NAMES),[report])


if __name__=='__main__':
    from plate110 import changes
    from verify108 import verify
    qualify(*map(Path,sys.argv[1:]),changes()[0])
    verify(OUT, DONOR, NAMES)
