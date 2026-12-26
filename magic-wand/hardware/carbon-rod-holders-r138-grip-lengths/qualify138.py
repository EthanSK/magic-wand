"""Derive reusable print geometry and an evidence-bound, read-only parts list.

The assembly source stays clean. The editable qualification fixture carries
the sacrificial foot for each design. It has no machine commands. Pending
counts and physical outcomes are private to the printer, never in this file.
"""
from pathlib import Path
import hashlib
import json
import math
import shutil
import sys
from zipfile import ZipFile

from plate138 import trial, read, sha, OUT, PARTS, TRIALS, PROFILE, credit
from kit111 import save


def fingerprint(archive):
    with ZipFile(archive) as z:
        cfg=json.loads(z.read(PROFILE))
        return hashlib.sha256(json.dumps(cfg,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def qualify(work):
    report=read(work/'audit.json')
    fit=read(OUT/'fit.json')
    frame=read(work/'layout.frame.json')
    layout=work/'layout.3mf'
    assert fit['guide']==report['guide']==sha(trial.NEW)
    assert report['layout']==frame['layout_sha256']==sha(layout)
    assert frame['names']==list(PARTS)
    assert report['primary']['gcode']==report['reopened']['gcode']
    audit=dict(guide=fit['guide'],layout=report['layout'],reopen_max_change=report['reopen_max_change'],
               physical_fit_verified=False)
    for tag in ('primary','reopened'):
        meta=report[tag]
        archive=work/tag/'Complete.gcode.3mf'
        assert sha(archive)==meta['archive']
        assert meta['native']['return_code']==0 and not meta['native']['plates'][0]['warning_message']
        assert set(meta['sections'])==set(PARTS)
        audit[tag]={k:meta[k] for k in ('gcode','weight','sections')}
    save(OUT/'checks.json',audit)
    fixture=OUT/'qualification.3mf'
    with ZipFile(layout) as z:
        assert not any(n.lower().endswith('.gcode') for n in z.namelist())
    shutil.copyfile(layout,fixture)
    inventory=dict(schema='optional-parts-1',fixture=fixture.name,fixture_sha256=sha(fixture),
                   qualification='checks.json',qualification_sha256=sha(OUT/'checks.json'),
                   profile=fingerprint(layout),sliced=fingerprint(archive),items={})
    for key in PARTS:
        spec=fit['grips'][key]
        g=TRIALS[key]
        proof=report['primary']['sections'][key]
        assert proof['narrow_islands']==0 and proof['contacts']==10 and proof['gauges']['full_gauge_clear']
        assert proof['credit']==credit(key)
        assert sha(OUT/spec['file'])==spec['sha256']==frame['parts'][key]['source_sha256']
        # Allow the entire tower extension, pad, extra height and time
        # when offering one part. Check actual marginal cost on re-slice.
        inventory['items'][key]=dict(file=spec['file'],sha256=spec['sha256'],verified=True,
            height_mm=g.length,rests=g.count,toe_degrees=spec['toe_degrees'],label=credit(key),
            envelope=[-18.6,-23.1,28.7,23.1],gap_mm=6.,grams=math.ceil(g.length*.18),
            seconds=math.ceil(g.length*92))
    save(OUT/'stock.json',inventory)


if __name__=='__main__':
    qualify(Path(sys.argv[1]))
