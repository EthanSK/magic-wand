"""Check each trial against the same sliced contact and support tests as R130."""
from pathlib import Path
import sys
import numpy as np
from hashlib import sha256
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from plate131 import trial as model, SOURCE, LAYOUT, PLATE, KIT, checks
from kit111 import save
from design121 import read, sha
from grip131 import TRIALS, BELOW_KEYS
from audit130 import scan_net, native_paths
from hand130 import draw_profile
from mass104 import count
import verify118

NAMES = list(TRIALS)


def fit(g,paths,centre,folder):
    """Sweep the three oval gauges past every printed layer, including rounded tips.

    Use the projected bead rectangles, keeping gaps behind the climbing rests.
    Check at the seated height, then along the entire release route. A capsule
    enclosing the bead in scaled coordinates handles each oblique segment.
    """
    levels = np.rint(paths[:,7]*5).astype(int)-1
    heights = np.arange(1,levels.max()+2)/5.
    x = paths[:,0]-centre[0]
    half = paths[:,3]/2
    fingers = np.array(list(g.fingers.values()))
    assert np.min(np.diff(fingers[:,1]))>=22.
    draw_profile(folder,heights,x,half,levels,fingers[:,1],fingers[:,0],fingers[:,2:4]/2.)
    # The actual annular skirt is peeled away. Use the body for layer one.
    keep=levels>=1
    points=np.stack([x[keep],heights[levels[keep]]-.1],axis=1)
    widths=half[keep]+.04
    fits={}
    for key,(r,z,depth,breadth,out) in g.fingers.items():
        assert out+breadth/2<=g.length+BELOW_KEYS+.001
        assert r-depth/2>=4
        axes=np.array([depth,breadth])/2
        path=np.array(g.way_out(key))/axes
        # The offset rectangle includes half a layer on either side.
        # Its distance from the swept centre segment is minimized either at
        # an endpoint or with a rectangle corner normal to the segment.
        gap=np.sqrt(1.4)  # Lower bound outside the search region
        for a,b in zip(path,path[1:]):
            start=points/axes-a
            box=np.stack([widths,np.where(levels[keep]==1,.3,.1)],axis=1)/axes
            v=b-a
            lo=np.maximum(np.maximum(-start,start-v)-box,0.)
            near=np.einsum('ij,ij->i',lo,lo)<1.4
            if not np.any(near):
                continue
            p,d=start[near],box[near]
            for end in [p,p-v]:
                gap=min(gap,np.linalg.norm(np.maximum(np.abs(end)-d,0.),axis=1).min())
            for sign in [[1,1],[-1,1],[1,-1],[-1,-1]]:
                u=p+sign*d
                t=np.clip((u@v)/(v@v),0.,1.)
                gap=min(gap,np.linalg.norm(u-t[:,None]*v,axis=1).min())
        fits[key]=round(float(gap),5)
    print(g.key,'minimum clearance ratios for 16 × 22 mm',fits,flush=True)
    # A ratio of one admits the entire 16 × 22 gauge. Report the
    # unscaled result too, even if the conservative bead envelope grazes
    # it. Homothetic shrinking scales every normalized distance equally.
    assert min(fits.values()) > .9875
    return dict(ratios_16x22=fits, guaranteed_gauge_mm=[15.8,21.725],
                full_gauge_clear=min(fits.values())>=1)


def inspect_brace(g, rows, centre, dest, report, table):
    """Verify the discard and peel seam before isolating the usable grip."""
    assert abs(report['first_layer_reach_mm'] - 25.) < .25
    assert table[0, 4] > 1200 and table[1, 3] > 600 and table[2, 3] > 300
    radius = np.linalg.norm(rows[:, :2] - centre, axis=1)
    levels = np.rint(rows[:, 7] * 5).astype(int)
    half = rows[:, 3] / 2
    # Above the single peel layer every bead must be fully on one side
    # of the cut. Check the gap to the sleeve on both stiffening layers.
    gaps = []
    for layer in (2, 3):
        sleeve = (radius < 7) & (levels == layer)
        brace = (radius >= 7) & (levels == layer)
        outer = (radius[sleeve] + half[sleeve]).max()
        inner = (radius[brace] - half[brace]).min()
        assert outer < 7 < inner and inner - outer > 1.
        gaps.append(round(float(inner - outer), 4))
    # Bound the plastic remaining around the cut. The inner opening is
    # unchanged. Every extrusion from layer four up is retained.
    cleaned = rows[(levels > 3) | (radius < 6.55)]
    peeled = dest / 'peel'
    peeled.mkdir(exist_ok=True)
    body, rays, after = scan_net(cleaned, centre, peeled, g.net, g.hold, g.phase,
                                 4.5 + 3.9*g.grow, terminal_surfaces=True)
    assert np.array_equal(after[3:], table[3:])
    assert abs(body['first_body_join_mm2'] - 52) < 2
    assert body['windows'] == g.windows and body['longest_opening_mm'] < 2*g.step
    assert all(rays[i].all() for i in [1, 2, -2, -1])
    report['removable_foot'] = dict(clearance_above_tear_seam_mm=gaps, seam_height_mm=.2)
    report['cleaned_body_test'] = body
    return cleaned


def verify_grip(g,rows,centre,dest,spec):
    dest.mkdir(exist_ok=True)
    report,rays,table=scan_net(rows,centre,dest,g.net,g.hold,g.phase,4.5+3.9*g.grow,terminal_surfaces=True)
    assert report['windows']==spec['windows']==g.windows
    assert report['longest_opening_mm']<2*g.step
    assert all(rays[i].all() for i in [1,2,-2,-1])
    assert min(table[1:4,1].min(),table[-4:,1].min())>4.15
    assert abs(report['maximum_radius_mm']-spec['max_radius_mm'])<.55
    if g.flat:
        height,_,half,reach,_=g.flat
        toe=reach-half+np.sqrt(half**2-(height-.1)**2)
        assert abs(report['first_layer_reach_mm']-max(toe,14.))<.25
    else:
        rows = inspect_brace(g, rows, centre, dest, report, table)
    report['gauges']=fit(g,rows,centre,dest)
    return report


def inspect(folder,reference,parts,specs):
    archive=folder/'Complete.gcode.3mf'
    result,rows=native_paths(folder,reference,LAYOUT,NAMES)
    result['sections']={}
    for name,g in TRIALS.items():
        centre=np.array(parts[name]['assembly_to_machine'])[:2,3]
        result['sections'][name]=verify_grip(g,rows.pop(name),centre,folder/name,specs[name])
    result['views']={p.relative_to(folder).as_posix():sha(p) for p in sorted(folder.rglob('*.png'))}
    result['weight']=count(archive)
    return result


def qualify(work):
    guide,fit=read(model.NEW),read(model.OUT/'fit.json')
    frame=read(LAYOUT.with_suffix('.frame.json'))
    assert guide['revision']=='R131' and fit['guide']==sha(model.NEW)
    assert guide['sources']['parent_guide_sha256']==sha(model.PRIOR)
    assert sum(guide['print_components'].values(),[])==frame['names']==NAMES
    assert frame['layout_sha256']==sha(LAYOUT)
    for name,spec in frame['parts'].items():
        assert sha(PLATE/spec['source'])==spec['source_sha256']==fit['grips'][name]['sha256']
    for src,digest in guide['sources']['meshes_sha256'].items():
        assert sha(model.OUT/src)==digest
    verify118.NAMES=['Lower_Grip','DFR_Clip_Left']
    ref=verify118.motion_settings(SOURCE)
    reference={'profile':ref['profile'],**{k:ref['Lower_Grip'] for k in NAMES}}
    verify118.NAMES=checks.NAMES=NAMES
    assert verify118.motion_settings(LAYOUT)==reference
    report=dict(layout=sha(LAYOUT),guide=sha(model.NEW),physical_fit_verified=False)
    for k in ('primary','reopened'):
        report[k]=inspect(work/k,reference,frame['parts'],fit['grips'])
    for name in NAMES:
        a,b=(np.loadtxt(work/k/name/'sections.csv',delimiter=',') for k in ('primary','reopened'))
        delta=np.abs(a-b).max(axis=0)
        print(name,'reopened differences',delta,flush=True)
        assert np.all(delta<=[0,.02,.02,.2,.2,.003]),delta
        report.setdefault('reopen_max_change',{})[name]=delta.round(5).tolist()
    spread=abs(report['primary']['weight']['model_g']-report['reopened']['weight']['model_g'])
    assert spread<.01,spread
    save(PLATE/'checks.json',report)


def package(work):
    report = read(PLATE/'checks.json')
    assert report['layout']==sha(LAYOUT) and report['guide']==sha(model.NEW)
    fit = read(model.OUT/'fit.json')
    assert fit['guide']==sha(model.NEW)
    for stage in ('primary','reopened'):
        run = report[stage]
        assert run['archive']==run['machine']['archive_sha256']==sha(work/stage/'Complete.gcode.3mf')
        assert run['machine']['machine']['passed'] and set(run['machine']['parts'])==set(NAMES)
        assert all(sha(work/stage/k)==h for k,h in run['views'].items())
    files = [PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),model.OUT/'fit.json']
    file = checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(NAMES),files)
    receipt = read(PLATE/'print-only.json')
    assert receipt['sha256']==sha(file)
    assert receipt['reviewed_reports_sha256']=={p.name:sha(p) for p in files}
    with ZipFile(file) as z:
        assert z.testzip() is None
        objects = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate/object')
        assert sorted(obj.get('name') for obj in objects)==sorted(NAMES)
        assert all(obj.get('skipped')=='false' for obj in objects)
        assert sha256(z.read('Metadata/plate_1.gcode')).hexdigest()==receipt['gcode_sha256']==report['primary']['gcode']
    print(file.name,receipt['sha256'])


if __name__=='__main__':
    (package if '--package' in sys.argv else qualify)(Path(sys.argv[1]))
