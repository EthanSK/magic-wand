"""Verify actual R137 exports, access, hand-contact regions and handoffs, in fitted mm."""
from pathlib import Path
from itertools import product
import numpy as np
import trimesh
from design137 import (before, PRIOR, NEW, OUT, Scene, box, CHANGES, PAIR, M, END, EDGE, BED, ROOF,
                       FRONT, BACK, key_windows)
from design136 import sha, read, CELL
from fit136 import installed, first_contact, CY, ring_checks, cells, verify, save
from guide137 import CLICK
from paths118 import post


def dependencies():
    doc=read(NEW)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    assert read(PRIOR.parent/'fit.json')['guide']==sha(PRIOR)
    assert doc['physical_fit_verified'] is False
    for det in ['paddle_stop','Lift_Stop_Bar','battery_rails','Battery_Rails','Slide on the battery rails','Slide off the battery rails']:
        assert det not in str(doc)
    for src,checksum in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/src)==checksum,src
    for name,m in doc['modules'].items():
        for k,a in m['actors'].items():
            if k in CHANGES:
                assert (OUT/a['file']).resolve()==CHANGES[k]
        assert all(set(f)-{'morphs'}<=set(m['actors']) for step in m['steps'] for f in step['samples'])
    for src in CHANGES.values():
        mesh=trimesh.load_mesh(src)
        assert mesh.is_volume and mesh.is_watertight and len(mesh.split(only_watertight=False))==1,src
    for label in ['press','dfr','pin_hinge']:
        motion=next(s for s in doc['modules'][label]['steps'] if s['title']==CLICK)['samples']
        for f,g in zip(motion,doc['modules']['press']['steps'][0]['samples'],strict=True):
            assert all(f[k]==g[k] for k in ['cap','sensor','plunger','hinge_pin','pin_clip','carrier'])
    return verify(NEW)


def delta(a,b):
    return abs((a-b).volume())+abs((b-a).volume())


def bearing(old,new):
    v={}
    parts=['cap','carrier']
    for k in ['switch','hinge_pin','plunger','connector_locator','rounded_locator','clip_left','clip_right','post_bar','board','socket_0','socket_2']:
        assert delta(old[k],new[k])<.0001,k
    # Continuous edge of the mirrored finger zone and the two curved edges.
    for name,zone in [
            ('guard',box((-31.45,7.52,-7.95),(-6.09,25.30,6.36))),
            ('bottom', box((-35.9,-21.95,-7.95),(-13.28,-7.26,21.9)))]:
        part=new['carrier']^zone
        compare=new['carrier'].mirror((1.,0.,0.))^zone
        error=delta(part,compare)
        print('Matched',name,part.volume(),error,flush=True)
        assert part.volume()>10. and error<.01
        v['mirror_error_'+name+'_mm3']=round(error,6)
    # Maintain all surfaces that face the rod. No reduction of its split root.
    zone=box((-5.9,8.9,-6.),(5.9,36.1,5.98))
    assert delta(old['carrier']^zone,new['carrier']^zone)<.005
    v['rod']=ring_checks(installed(before.PRIOR)['carrier'],new['carrier'])
    # The board, guides, switch oval and overhang that support the thumb.
    contact=box((-14.,-11.,8.8),(14.,25.67,21.2))
    error=delta(old['cap']^contact,new['cap']^contact)
    assert error<.006,error
    shoulder=box((-14.,-11.,19.302),(14.,31.,20.898))
    board=new['sensor']^shoulder
    wall=new['cap']^shoulder
    play=[first_contact(board,wall,'side_mm',sign,CY) for sign in [-1,1]]
    assert max(play)<.143,play
    v.update(contact_error_mm3=round(error,6),board_play_per_side_mm=play)
    return v


def connector(old,rest):
    checks={}
    # Measure the whole approach, including the insertion angle, the turn
    # over the top edge and seating the board with the plug attached.
    for key,guide,body in [('r136',PRIOR,old['carrier']),('r137',NEW,rest['carrier'])]:
        scene=Scene(guide,'dfr')
        lows={}
        for idx,k in [(0,'plug'),(1,'plug'),(2,'plug'),(3,'plug'),(3,'housing')]:
            low=min(scene.at(k,pose=f).min_gap(body,1.5)
                    for f in scene.mod['steps'][idx]['samples'])
            lows[str(idx)+'_'+k]=round(low,5)
        # With both corners of the plug present, the centre of the short
        # cross-piece beside the D-shaped hole sets a different minimum.
        for name,u1,u2 in [('left',-3.45,-2.05),('right',1.8,2.75)]:
            tip=post.b.to_world(box((u1,13.275,4.35),(u2,16.925,7.45)))
            lows[name+'_corner']=round(tip.min_gap(body,1.),5)
            # Measure entry at the deck separately from the narrower piece
            # by the split rod ring below z 6.75. That spring must stay intact.
            lip=post.b.to_world(box((u1,13.275,7.26),(u2,16.925,7.45)))
            lows[name+'_mouth']=round(lip.min_gap(body,1.),5)
        print('Connector',key,lows,flush=True)
        checks[key]=lows
    prior,after=checks.values()
    assert after['0_plug']>prior['0_plug']+.15
    for k in ('left_mouth','right_mouth'):
        assert after[k]>prior[k]+.15,(k,after,prior)
    assert min(after['left_corner'],after['right_corner'])>.29
    assert all(after[k]>=prior[k]-.001 for k in prior)
    # No cutting into either working post. Compare the whole seated shape,
    # including both ends of the bore and the keying flats.
    for k in ('connector_locator','rounded_locator'):
        assert (rest[k]^rest['carrier']).volume()<.0001
    return checks


def pack(rest,guide=NEW):
    # Use the old six-length sweep on the fused shape. The front, rear,
    # roof and floor datums are shared. The right outer edge has moved.
    result=cells(dict(battery_rails=rest['carrier']))
    for mm,data in result['lengths_mm'].items():
        data['projection_mm']=round(END+.25+float(mm)-EDGE,3)
    path=Scene(guide,'battery')
    assert path.mod['steps'][0]['samples'][-1]['battery']==Scene(guide,'press').mod['steps'][0]['samples'][0]['battery']
    pieces={k:rest[k] for k in ('cap','sensor','gravity_plug','connector','sensor_lead','pin_clip','hinge_pin','carrier')}
    gaps={}
    for step in path.mod['steps']:
        for f in step['samples']:
            cell=path.at('battery',pose=f)
            for k,v in pieces.items():
                gaps[k]=min(gaps.get(k,2.),round(cell.min_gap(v,2.),5))
    print('Battery entry',gaps,flush=True)
    assert min(gaps.values())>.18
    result['pack_minima_mm']=gaps
    result['slot_mm']=[round(BACK-FRONT,3),round(ROOF-BED,3)]
    return result


def mass_zones(r):
    body=r['carrier']
    zones=[('battery_frame_and_hinge',box((-35,25,-6),(34,44,28))),
           ('finger_and_rod',box((-35,-22,-6),(34,25,6.4))),
           ('switch_banks',PAIR(box((13.,-22,6.4),(35.,9.25,28)))),
           ('braces',PAIR(box((13.,9.25,6.4),(35.,25.,28))))]
    parts={name:(zone^body).volume() for name,zone in zones}
    parts['central_deck']=body.volume()-sum(parts.values())
    assert min(parts.values())>0.
    parts['battery_frame_and_hinge']+=r['battery_rails'].volume() if 'battery_rails' in r else 0.
    parts['holder']=sum(parts.values())
    parts['paddle']=r['cap'].volume()
    return {k:round(v*.00127,5) for k,v in parts.items()}


def fit():
    results=dict(guide=sha(NEW),physical_fit_verified=False,hinge_mm=dependencies())
    old,rest=installed(PRIOR),installed(NEW)
    results['solid_petg_g']={'r136':mass_zones(old),'r137':mass_zones(rest)}
    print('Mass',results['solid_petg_g'],flush=True)
    results['retained']=bearing(old,rest)
    results['op1']=connector(old,rest)
    results['battery']=pack(rest)
    assert read(OUT/'motion.json')['guide']==sha(NEW)
    results['motion']=sha(OUT/'motion.json')
    save(OUT/'fit.json',results)
    print('Checked',sha(NEW),flush=True)


if __name__=='__main__':
    fit()
