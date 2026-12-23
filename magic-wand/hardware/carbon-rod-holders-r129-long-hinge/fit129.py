"""Verify fitted exports and moving parts, independently of the constructive solids."""
import subprocess
import numpy as np
from design129 import OUT,GUIDE,PRIOR,CELL,Scene,box,M,two
from design126 import save,sha,read,H
from guide129 import NET
from fit126 import seated_lead,cell_check,op1_entry,routes,cap,thumb_reach
from hinge129 import verify


def inspect():
    doc = read(GUIDE)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    for p,h in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/p)==h
    subprocess.run(['node', H/'carbon-rod-holders-r126-two-keys/view126.mjs', GUIDE],check=True)
    assert doc['modules']['grip']['steps']==read(NET)['modules']['grip']['steps']
    ref = Scene(PRIOR,'pin_hinge')
    scene = Scene(GUIDE,'press')
    dfr,key = Scene(GUIDE,'dfr'),Scene(GUIDE,'key')
    fixed = {k:scene.at(k,-1) for k,v in scene.mod['actors'].items() if 'file' in v}
    fixed.update(rod=ref.at('rod'),keycap_0=cap(-21),keycap_2=cap(21))
    body = fixed['carrier']
    result = dict(guide=sha(GUIDE),physical_fit_verified=False,spacing_mm=verify(GUIDE))
    print(result,flush=True)
    result['press'] = press(scene,fixed)
    result['battery'] = service(key,fixed)
    result['mounting_radii_mm'] = mounting(fixed,dfr)
    result['thumb_to_keys_mm'] = thumb_reach(fixed['flat_electrode'],fixed)
    for name,zone in [('keys',box((-36,-22,-8),(36,8.14,20))),
                      ('left_rest',box((-31,8.35,-8),(-6,14.1,6.3))),
                      ('right_rest',box((14.31,8.35,-8),(31,15.,6.3)))]:
        old = ref.at('carrier')
        assert abs((body^zone).volume()-(old^zone).volume())<.12,name
    # Reuse the two exact grip lands. Their small intentional overlap is
    # unchanged, and the new back of the sleeve cannot press on the tube.
    rod = fixed['rod']
    assert abs((ref.at('carrier')^rod).volume()-(body^rod).volume())<.001
    result['lead_gaps_mm'] = seated_lead(scene,[body,fixed['battery'],rod,fixed['gate']])
    result['plug_and_lead_overlap_mm3'] = op1_entry(dfr)
    result['socket_and_switch_fit_mm3'] = routes(dfr,key,fixed,{k:fixed[k] for k in
        ('cap','sensor','clip_left','clip_right','connector','paddle_stop')},entry=False)
    result['hardware'] = insertion(ref,Scene(GUIDE,'pin_hinge'),body)
    save(OUT/'fit.json',result)


def press(scene,fixed):
    frames = scene.mod['steps'][0]['samples']
    baseline = Scene(PRIOR,'dfr').mod['steps'][17]['samples']
    for reference,posed in zip(baseline,frames,strict=True):
        assert all(posed[k]==v for k,v in reference.items())
    moving = ('cap','post_bar','sensor','clip_left','clip_right','connector','gravity_plug','sensor_lead')
    end = fixed['sensor'].bounding_box()[4]
    pivot = np.mean(np.array(fixed['hinge_pin'].bounding_box())[[1,4]])
    button = np.mean(np.array(fixed['plunger'].bounding_box())[[1,4]])
    ref_edge = fixed['flat_electrode'].bounding_box()[4]
    result = {}
    for y in [0,6,15,20,24]:
        result[str(y)] = {k:dict(arm_mm=round(float(axis-y),4),
            relative_force=round(float((axis-button)/(axis-y)),3) if axis>y else None)
            for k,axis in [('long',pivot),('short',two.AXIS)]}
    travel = [frames[0]['plunger'][11]-f['plunger'][11] for f in frames]
    assert .8<max(travel)<.82 and frames[0]==frames[-1]
    # A 9 mm contact patch on the black strip, centred between the caps.
    # It is a geometric probe, not an assumption about thumb size or touch.
    patch = M.cylinder(13.,4.5,4.5,64).translate((0,20.,fixed['sensor'].bounding_box()[5]))
    assert ref_edge<15.5 and end>24.5
    body = fixed['carrier']
    clearance,thumb,obstruction = [],[],[]
    for i,f in enumerate(frames):
        assert all(f[k]==frames[0][k] for k in ('carrier','battery','gate','hinge_pin','paddle_stop'))
        datum = np.vstack([np.array(f['sensor']).reshape(3,4),[0,0,0,1]])
        rest = np.vstack([np.array(frames[0]['sensor']).reshape(3,4),[0,0,0,1]])
        probe = patch.transform((datum@np.linalg.inv(rest))[:3])
        for k in moving:
            part = scene.at(k,pose=f)
            if k in ('clip_left','clip_right','sensor_lead'):
                thumb.append(probe.min_gap(part,5.))
            if k in ('cap','connector','gravity_plug','sensor_lead'):
                clearance.append(part.min_gap(fixed['battery'],22.))
                obstruction.append((body^part).volume())
    print('press',max(obstruction),min(thumb),min(clearance),flush=True)
    assert max(obstruction)<.0002 and min(thumb)>.8 and min(clearance)>8.
    return dict(samples=len(frames),max_stroke_mm=round(max(travel),4),
        battery_clearance_mm=round(min(clearance),3),probe_to_caps_lead_mm=round(min(thumb),3),lever=result)


def service(key,fixed):
    cell = fixed['battery']
    delta = cell.bounding_box()[1]-fixed['sensor'].bounding_box()[4]
    assert delta>1.
    # The flared mouth, stop head, cell leads and both removal paths face out.
    for f in key.mod['steps'][-1]['samples']:
        g = key.at('gate',pose=f)
        assert min(g.min_gap(fixed[k],3.) for k in ('battery','rod','paddle_stop'))>.4
    # Model the full opening at both leading corners during insertion.
    # A lead from the pouch must also have a continuous exit past the pin.
    slide = key.mod['steps'][-2]['samples']
    for f in slide:
        pack = key.at('battery',pose=f)
        assert min(pack.min_gap(fixed[k],3.) for k in ('rod','cap','paddle_stop'))>1.
    headroom = box((13.25,CELL[1]-4.,CELL[2]-1.45),(20.,CELL[1]-1.3,CELL[2]+1.45))
    assert all(headroom.min_gap(fixed[k],2.)>.35 for k in ('carrier','gate'))
    return dict(board_edge_to_cell_mm=round(delta,4),slide_gap_mm=cell_check(key,fixed))


def mounting(fixed,dfr):
    # The entire bar moves with the paddle. Bound the two holes in the
    # board's own frame while seating it and sliding the cap teeth in.
    bottom,top = fixed['sensor'].bounding_box()[2::3]
    results = {}
    for sign,name in [(-1,'clip_left'),(1,'clip_right')]:
        x,y = sign*two.CX,two.CY
        def profile(part,ceiling):
            section = part ^ box((x-2.,y-2.,bottom+.001),(x+2.,y+2.,ceiling))
            return np.asarray(section.to_mesh().vert_properties)[:,:2]
        def to_rest(f):
            def matrix(frame):
                return np.vstack([np.array(frame['sensor']).reshape(3,4),[0,0,0,1]])
            seated = matrix(dfr.mod['steps'][-1]['samples'][-1])
            return dfr.at(name,pose=f).transform((seated@np.linalg.inv(matrix(f)))[:3])
        shapes = dict(post=profile(fixed['post_bar'],top+two.END+.1),
                      tooth=np.vstack([profile(to_rest(f),top-.001)
                                       for f in dfr.mod['steps'][11]['samples']]))
        for pitch in (15.,2*two.CX):
            row = results.setdefault(str(pitch),{})
            for part,points in shapes.items():
                radius = np.linalg.norm(points-[sign*pitch/2,y],axis=1).max()
                row[part] = round(max(row.get(part,0.),float(radius)),5)
    assert max(results[str(2*two.CX)].values())<1.5
    print('Hole sensitivity',results,flush=True)
    return results


def insertion(ref,scene,body):
    report = {}
    for step,keys in [(2,['board','housing']),(3,['board','housing']),(13,['cap','connector']),
                      (14,['hinge_pin']),(15,['pin_clip']),(16,['paddle_stop']),(19,['cap','connector'])]:
        for key in keys:
            frames = scene.mod['steps'][step]['samples']
            def overlap(target):
                return max((scene.at(key,pose=f)^target).volume() for f in frames)
            peak = overlap(body)
            if peak>.0001:
                assert peak<=overlap(ref.at('carrier'))+.0001,(step,key,peak)
            report[f'{step} / {key}'] = round(peak,6)
    return report


if __name__=='__main__':
    inspect()
