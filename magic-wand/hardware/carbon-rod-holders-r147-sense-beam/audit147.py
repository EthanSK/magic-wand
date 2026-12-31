"""Qualify the two XIAO parts and four matching lock pegs on native Studio paths."""
from pathlib import Path
from types import SimpleNamespace
import sys
import numpy as np

from design147 import sha, read, GUIDE, OUT
from plate147 import PLATE, SOURCE, LAYOUT, FIXTURES, checks, key_kit, unpack, pose
from check_peg_tabs import footprints, PLUGS, SPARES, xiao_fit
from audit136 import section, verify118, save, material
from audit130 import count
from tracks147 import keeper, stamp, contact

NAME='R147-XIAO-Lower-Edge-A1-mini-PETG-print-only.3mf'


def inspect(v,roles,ids,parts,folder):
    fit=xiao_fit(v,roles,ids,parts,spares=SPARES,keeper_check=keeper)
    assert len(fit['locks'])==2*len(PLUGS)
    tabs={}
    _,model,_,_=unpack(LAYOUT)
    names=key_kit.plan(GUIDE,scope="xiao")
    positions={n:pose(it)[:2,3] for n,it in zip(names,model.find("{*}build"),strict=True)}
    for name in PLUGS:
        rows=material(v,roles,ids[name])
        tabs[name]=footprints(rows,positions[name],
                              folder/(name+'.png'))
    frame=read(LAYOUT.with_suffix('.frame.json'))
    return dict(xiao=fit,tabs=tabs,mark=stamp(v,roles,ids,frame,folder),
                support=contact(v,roles,ids,parts,folder))


def audit(work):
    frame=read(LAYOUT.with_suffix('.frame.json'))
    fit=OUT/'fit.json'
    assert read(fit)['guide']==sha(GUIDE)==frame['guide']
    assert frame['layout_sha256']==sha(LAYOUT) and frame['parent_layout_sha256']==sha(SOURCE)
    assert all(sha(PLATE/e['source'])==e['source_sha256'] for e in frame['parts'].values())
    for name,digest in read(GUIDE)['sources']['meshes_sha256'].items():
        assert sha(OUT/name)==digest
    names=key_kit.plan(GUIDE,scope='xiao')
    assert names==frame['names'] and len(names)==6
    recipe=SimpleNamespace(LAYOUT=LAYOUT,NAMES=names,SCOPE='xiao')
    checks.NAMES=verify118.NAMES=names
    settings=checks.check_layout(LAYOUT,FIXTURES)
    motion=verify118.motion_settings(LAYOUT)
    report=dict(layout=sha(LAYOUT),guide=sha(GUIDE),physical_fit_verified=False)
    for tag in ('primary','reopened'):
        f=work/tag/'Complete.gcode.3mf'
        assert verify118.motion_settings(f,motion['profile'])==motion
        data=section(f,settings,frame,recipe=recipe,guide=GUIDE,review=inspect)
        data['weight']=count(f)
        data['minimum_gap']=min(data['full_width_gaps'].values())
        for name in PLUGS:
            assert data['parts'][name]['layers']==12
        report[tag]=data
        save(f.parent/'checked.json',data)
    proofs=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),fit]
    save(proofs[0],report)
    package=checks.package(work/'primary/Complete.gcode.3mf',PLATE/NAME,set(names),proofs)
    kit=key_kit.check(GUIDE,[package],scope='xiao')
    assert kit['plates'][0]['gcode']==report['primary']['gcode_sha256']
    assert read(PLATE/'print-only.json')['reviewed_reports_sha256']=={p.name:sha(p) for p in proofs}
    save(PLATE/'kit.json',kit)
    key_kit.check(GUIDE,[package],scope='xiao',receipt=PLATE/'kit.json')
    print('Checked',kit['plates'][0]['sha256'])


if __name__=='__main__':
    audit(Path(sys.argv[1]))
