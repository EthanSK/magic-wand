"""Check the assembly, exact executable, fixture and both slice reports."""
from plate110 import PLATE, OUT, DONOR, NAMES, changes
from verify108 import read, verify, digest


def verify_release():
    changes()
    kit=verify(OUT,DONOR,NAMES)
    fixture=read(PLATE/'fixture.json')
    fit=read(OUT/'fit.json')
    assert fit['guide']==kit['guide_sha256']==digest(OUT/'assembly-guide.json')
    assert fixture['layout']==kit['frame']['layout_sha256']==fixture['release']['geometry_sha256']
    assert not fit['physical_fit_verified']
    for label in ('primary','reopened'):
        report=kit[label]
        trial=fixture[label]
        assert trial['source']==report['archive']==trial['peel']['archive_sha256']
        assert trial['ties']['gcode_sha256']==report['gcode_sha256']
        assert set(trial['load-paths']['parts'])==set(NAMES)
        assert not any(part['floating'] for part in report['parts'].values())
        assert not trial['peel']['riser_unsupported_components']
        assert trial['peel']['all_riser_layers_present']
        assert trial['peel']['actual_unfilled_gap_mm']>=.19
        assert trial['peel']['intervening_deposit_directly_between_fixture_and_its_overhang_mm2']==0
        for level in ('97','98','99'):
            assert all(tie['count']>=1 for tie in trial['cross'][level])
        assert report['fit']['stroke']['switch']['clearance_lower_bound_mm']>.15
        print(label,'verified,',report['materials']['used_g'],'g PETG')


if __name__=='__main__':
    verify_release()
