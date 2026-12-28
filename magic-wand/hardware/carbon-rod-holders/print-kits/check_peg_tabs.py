"""Verify disconnected waste, joint, wedge seating and actual kit in both native passes. No Send."""
from pathlib import Path
from types import SimpleNamespace
import sys
import numpy as np
from PIL import Image

from peg_tabs import NEW, GUIDE, EXPORTS, FIXTURES, SOURCE, PLUGS, SPARES, base, key_kit, checks, pose, unpack, read, sha
from audit136 import section, verify118, save, material
from audit130 import count
from audit139 import xiao_fit
import audit140 as mount
import audit141 as brace
import contact139 as contact
from tracks137 import study


def footprints(rows, xy, view):
    """Trace actual first-layer widths from the pull head to the two-layer pad."""
    rows = rows.copy()
    # Centre both the narrow tip and pad within contact139's 18.4 mm field.
    rows[:,:2] -= xy + np.array([0.,4.75])
    assert np.max(np.abs(rows[:,:2])) < contact.EDGE-.48
    def mask(z):
        return contact.footprint(contact.course(rows,z))
    one, two = mask(.2), mask(.4)
    def islands(layer):
        return len(checks.lost_islands(layer,np.zeros_like(layer),[0.,0.]))
    y = np.arange(one.shape[0])*contact.PITCH-contact.EDGE+4.75
    tie = (y>3.36)&(y<4.34)
    # Continuous first layer with a single thin attachment only. Layer 2
    # must leave daylight between the pad and the end of the permanent head.
    widths = one[tie].sum(axis=1)*contact.PITCH
    area = lambda a: round(float(a.sum())*contact.PITCH**2,3)
    stats = dict(l1_components=islands(one),l2_components=islands(two),
                 bed_mm2=area(one),tie_min_mm=round(float(widths.min()),3),
                 tie_max_mm=round(float(widths.max()),3),
                 plug_backed_mm2=area((one&two)[y<3.36]),pad_backed_mm2=area((one&two)[y>4.34]))
    art = np.full((*one.shape,3),248,dtype=np.uint8)
    art[one]=[221,144,40]
    art[two]=[14,67,125]
    art[one&two]=[6,124,95]
    Image.fromarray(art[::-1]).save(view)
    print(view.stem,stats,flush=True)
    assert stats['l1_components']==1 and stats['l2_components']==2 and not two[tie].any()
    assert stats['bed_mm2']>60 and stats['pad_backed_mm2']>48 and stats['plug_backed_mm2']>10
    assert .85 < widths.min() <= widths.max() < 1.5
    assert (rows[rows[:,7]>.41,1]+4.75).max() < 3.3
    return stats


def audit(work, scope):
    layout = EXPORTS/scope/'layout.3mf'
    frame = read(layout.with_suffix('.frame.json'))
    assert frame['guide']==sha(NEW) and frame['layout_sha256']==sha(layout)
    assert sha(SOURCE)==frame['parent_layout_sha256']
    assert all(sha(layout.parent/e['source'])==e['source_sha256'] for e in frame['parts'].values())
    fit = NEW.parent/'assembly-fit.json'
    assert read(fit)['guide']==sha(NEW)
    for path,digest in GUIDE['sources']['meshes_sha256'].items():
        assert sha(NEW.parent/path)==digest
    names=key_kit.plan(NEW,scope=scope)
    assert names==frame['names']
    recipe=SimpleNamespace(LAYOUT=layout,NAMES=names,SCOPE=scope,TIES=base.TIES)
    checks.NAMES=verify118.NAMES=names
    settings=checks.check_layout(layout,FIXTURES)
    motion=verify118.motion_settings(layout)
    _,mesh,_,_=unpack(layout)
    positions={n:pose(it)[:2,3] for n,it in zip(names,mesh.find('{*}build'),strict=True)}
    prior=read(base.PLATE/'checks.json')
    report=dict(layout=sha(layout),guide=sha(NEW),physical_fit_verified=False)

    def inspect(v,roles,ids,parts,folder):
        result = {}
        if scope=='wand':
            result=mount.review(v,roles,ids,parts,folder,guide=base.NEW)
            result['assembly']=brace.details(v,roles,ids,parts)
            result['badges']=mount.badges(v,roles,ids,folder,plate=base)
        result['xiao']=xiao_fit(v,roles,ids,parts,spares=SPARES)
        assert len(result['xiao']['locks'])==2*len(PLUGS)
        pads={}
        for n in PLUGS:
            actual=material(v,roles,ids[n])
            assert len(actual)==np.count_nonzero((v[:,6]==ids[n])&(v[:,5]!=roles.index('Prime tower')))
            pads[n]=footprints(actual,positions[n],folder/(n+'.png'))
        result['tabs']=pads
        return result

    for tag in ('primary','reopened'):
        f=work/tag/'Complete.gcode.3mf'
        assert verify118.motion_settings(f,motion['profile'])==motion
        data=section(f,settings,frame,recipe=recipe,guide=NEW,review=inspect)
        data['weight']=count(f)
        if scope=='wand':
            data['tracks']=study(f,layout,base.NEW)
        data['gaps_min_mm']=min(data['full_width_gaps'].values())
        old=prior[tag]['holder']['assembly']
        fit_now=data['holder']['xiao']
        for name in PLUGS:
            parent=SPARES.get(name,name)
            assert data['parts'][name]['layers']==12
            for side in ('_-1','_1'):
                at=fit_now['locks'][name+side]
                ref=old['locks'][parent+side]
                assert abs(at['tab_overlap_mm']-ref['tab_overlap_mm'])<.06,(name,side,at,ref)
            for depth,width in fit_now['slots'][name]['thickness_at_z_mm'].items():
                assert abs(width-old['slots'][parent]['thickness_at_z_mm'][depth])<.04,(name,depth,width)
        report[tag]=data
        save(f.parent/'checked.json',data)
    for n in names:
        a,b=[report[t]['parts'][n] for t in ('primary','reopened')]
        assert a['layers']==b['layers']
        for k in ('contact_mm2','second_layer_join_mm2','with_brim_mm2'):
            assert abs(a[k]-b[k])<max(.5,.02*a[k]),(n,k,a,b)
    proofs=[layout.parent/'checks.json',layout.with_suffix('.frame.json'),fit]
    save(proofs[0],report)
    label = 'XIAO-Holder-and-Spare-Plugs' if scope=='xiao' else 'Wand-and-Spare-XIAO-Plugs'
    out=layout.parent/('R142-'+label+'-A1-mini-PETG-print-only.3mf')
    package=checks.package(work/'primary/Complete.gcode.3mf',out,set(names),proofs)
    kit=key_kit.check(NEW,[package],scope=scope)
    assert kit['plates'][0]['gcode']==report['primary']['gcode_sha256']
    assert read(layout.parent/'print-only.json')['reviewed_reports_sha256']=={f.name:sha(f) for f in proofs}
    save(layout.parent/'kit.json',kit)
    key_kit.check(NEW,[package],scope=scope,receipt=layout.parent/'kit.json')
    print(scope,len(names),kit['plates'][0]['sha256'],flush=True)


if __name__=='__main__':
    root, group = sys.argv[1:]
    audit(Path(root)/group,group)
