"""Check all grip variants against the paths from both fresh Studio slices.

The trial layout is a test fixture, never an instruction to submit a plate.
The same per-part tests accept translated placements in a main job.
"""
from pathlib import Path
from zipfile import ZipFile
import json
import sys
import numpy as np
from PIL import Image
from plate138 import TRIALS, OUT, PARTS, PROFILE, credit, read, sha, trial
from audit130 import native_paths, scan_net, checks, verify118, count
from audit131 import fit
from kit111 import save


def check_grip(g,rows,centre,dest):
    dest.mkdir(exist_ok=True)
    xyz=rows[:,:2]-centre
    x,y=xyz.T
    radius=np.linalg.norm(xyz,axis=1)
    levels=np.rint(rows[:,7]*5).astype(int)
    half=rows[:,3]*.5
    # Isolate the sacrificial label. Its engraved counters are deliberately
    # small, stand on two solid layers and must be backed at every level.
    lettering=(levels>2)&(levels<=4)&(x< -10.)
    assert np.min(x[lettering]-half[lettering])> -18.25
    assert np.max(x[lettering]+half[lettering])< -11.75
    origin=centre+[-20.,-24.]
    shape=(480,510)
    marks=[]
    for layer in range(1,5):
        mask=checks.footprint(rows[levels==layer],origin,shape)
        if layer>1:
            assert not checks.lost_islands(mask,mask&before,origin),(g.key,layer)
        if layer>=3:
            mark=mask[:,:95]
            assert (mark & before[:,:95]).sum() > .96*mark.sum()
            marks.append(mark)
        before=mask
    assert np.mean(marks[0]!=marks[1])<.05
    Image.fromarray(np.where(np.vstack([m.T for m in marks]),0,255).astype('uint8')).save(dest/'label.png')
    assert (levels==1).any() and np.max(levels)==round(g.length*5)
    report,rays,table=scan_net(rows[~lettering],centre,dest,g.net,g.hold,g.phase,
                               4.5+3.9*g.grow,terminal_surfaces=True)
    assert table[0,4]>1570 and table[1,3]>1100
    sleeve=(levels==2)&((radius<7.6)|((x>0)&(np.abs(y)<6.)))
    rim=(levels==2)&~sleeve
    assert sleeve.any() and rim.any()
    # The discarded brace has air between it and the body above L1.
    from shapely import points, STRtree
    index=STRtree(points(xyz[rim]))
    ij,d=index.query_nearest(points(xyz[sleeve]),all_matches=False,return_distance=True)
    d=d[np.argsort(ij[0])]
    gap=(d-half[sleeve]-half[rim].max()-.08).min()
    assert gap>.75, (g.key, gap)
    assert report['windows']==g.windows and report['longest_opening_mm']<2*g.step
    assert all(rays[i].all() for i in [1,2,-2,-1])
    assert min(table[1:4,1].min(),table[-4:,1].min())>4.15
    assert 27.8 < report['maximum_radius_mm'] <28.65
    # Keep the entire single peel layer for the support audit. The finger
    # envelope above it uses only the finished grip and its first intact ring.
    body=rows[sleeve | ((levels>2)&~lettering)]
    report.update(foot_area_mm2=round(float(table[0,4]),2),peel_thickness_mm=.2,
                  min_rim_clearance_mm=round(float(gap),3),credit=credit(g.key))
    report['gauges']=fit(g,body,centre,dest)
    assert report['gauges']['full_gauge_clear']
    return report

def audit(work):
    layout=work/'layout.3mf'
    spec=read(layout.with_suffix('.frame.json'))
    source=read(OUT/'fit.json')
    assert spec['layout_sha256']==sha(layout)
    assert spec['names']==list(PARTS)
    assert source['guide']==sha(trial.NEW)
    assert read(trial.NEW)['sources']['parent_guide_sha256']==sha(trial.PRIOR)
    verify118.NAMES=checks.NAMES=list(PARTS)
    settings=verify118.motion_settings(layout)
    result=dict(guide=sha(trial.NEW),layout=sha(layout),physical_fit_verified=False)
    for tag in ('primary','reopened'):
        folder=work/tag
        data,rows=native_paths(folder,settings,layout,list(PARTS))
        data['sections']={}
        for name,g in TRIALS.items():
            part=spec['parts'][name]
            assert part['source_sha256']==source['grips'][name]['sha256']==sha(OUT/source['grips'][name]['file'])
            centre=np.array(part['assembly_to_machine'])[:2,3]
            data['sections'][name]=check_grip(g,rows.pop(name),centre,folder/name)
        data['weight']=count(folder/'Complete.gcode.3mf')
        result[tag]=data
    for name in PARTS:
        a,b=(np.loadtxt(work/k/name/'sections.csv',delimiter=',') for k in ('primary','reopened'))
        delta=np.abs(a-b).max(axis=0)
        assert np.all(delta<=[0,.02,.02,.2,.2,.003]),delta
        result.setdefault('reopen_max_change',{})[name]=delta.round(5).tolist()
    assert abs(result['primary']['weight']['model_g']-result['reopened']['weight']['model_g'])<.01
    save(work/'audit.json',result)


if __name__=='__main__':
    audit(Path(sys.argv[1]))
