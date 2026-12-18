"""Use exported solids and real guide poses. No print actions or claims about hand feel."""
from plate110 import OUT,DONOR,digest
from guide110 import BOARD
from check103 import solid,gap,overlap
from check109 import insertion
from service108 import inspect_guide
from registration109 import measure
from check106 import positions
from pathlib import Path
import json
import numpy as np


class Scene:
    def __init__(self,path,name):
        self.path=path
        self.mod=json.loads(path.read_text())['modules'][name]
        self.parts={}

    def part(self,name):
        if name not in self.parts:
            self.parts[name]=solid(self.path.parent/self.mod['actors'][name]['file'])
        return self.parts[name]

    def at(self,name,index=16,pose=None):
        if pose is None:
            pose=self.mod['steps'][index]['samples'][-1]
        return self.part(name).transform(np.asarray(pose[name]).reshape(3,4))


def route_test(scene):
    # R106 has deliberate local contact on *plastic* socket collars.
    # Compare the entire insertion against those exact fitted paths.
    carrier=scene.part('carrier')
    paths={}
    for name,idx in [('socket_0',1),('socket_2',2),('socket_3',3),('socket_4',3),
                     *[(f'switch_{i}',5) for i in [0,2,3,4]],('battery',6)]:
        part=scene.part(name)
        poses=list(positions(scene.mod,name,idx))
        floor=np.min([p[:,3] for p in poses],axis=0)+np.array(part.bounding_box()[:3])-1
        ceil=np.max([p[:,3] for p in poses],axis=0)+np.array(part.bounding_box()[3:])+1
        assert all(np.allclose(p[:,:3],poses[-1][:,:3]) for p in poses),name
        # Only localise where there is no rotation in the assembly pose.
        region=carrier
        if np.allclose(poses[-1][:,:3],np.eye(3)):
            region=carrier.trim_by_plane((1,0,0),float(floor[0])).trim_by_plane((-1,0,0),float(-ceil[0]))
        contacts=None
        if name.startswith('socket_'):
            pieces=sorted(part.decompose(),key=lambda a:-a.volume())
            assert len(pieces)==3
            contacts=pieces[1]+pieces[2]
        peak,side,terminals=0.,0.,0.
        for p in poses:
            amount=overlap(region,part.transform(p.tolist()))
            peak=max(peak,amount)
            if not np.allclose(p[:2],poses[-1][:2]):
                side=max(side,amount)
            if amount and contacts is not None:
                terminals=max(terminals,overlap(region,contacts.transform(p.tolist())))
        paths[name]=dict(maximum=peak,slide=side,terminals=terminals,installed=amount,poses=len(poses))
        print(name,paths[name],flush=True)
    return paths


def relative_height(key,hinge):
    fitted=[key.at(f'switch_{n}',6).bounding_box()[-1] for n in [0,2,3,4]]
    rim=np.array(fitted)+3.
    target=hinge.at('flat_electrode').bounding_box()[-1]
    board=hinge.at('sensor').bounding_box()
    shell=hinge.at('cap').bounding_box()
    return dict(estimated_keycap_rims_mm=rim.tolist(),active_touch_face_mm=target,
                estimated_steps_mm=(target-rim).round(4).tolist(),
                forward_projection_past_board_mm=round(board[1]-shell[1],4),
                touch_centre_y_mm=round(sum(hinge.at('flat_electrode').bounding_box()[1::3])/2,4))


def run(path):
    key=Scene(path,'key')
    hinge=Scene(path,'pin_hinge')
    data=dict(guide=digest(path),height=relative_height(key,hinge),physical_fit_verified=False)
    print(data,flush=True)
    data['paths_mm3']=route_test(key)
    return data


if __name__=='__main__':
    import sys
    if '--prior' in sys.argv:
        data=run(DONOR)
        Path(sys.argv[2]).write_text(json.dumps(data,indent=1)+'\n')


def sweep(scene):
    """Test relative motion of the board, paddle and retainer against fixed hardware."""
    from check103 import d
    turn=d.base.rotate
    lever=scene.at('cap')
    bar=scene.at('paddle_stop')
    base=scene.at('carrier')
    pin=scene.at('hinge_pin')
    plug=scene.at('gravity_plug')
    port=scene.at('connector')
    clip=scene.at('pin_clip')
    wires=scene.at('sensor_lead')
    button=scene.at('plunger')
    case=scene.at('switch')-button.project().extrude(25)
    fixed={k:scene.at(k) for k in ('housing','rounded_locator','connector_locator','board','plug')}
    assert all(len(o.decompose())==1 for o in (lever,base,pin,bar,clip))
    report={'board_assembly_overlap_mm3':{k:overlap(lever,scene.at(k)) for k in sorted(BOARD)}}
    # Seek the actual catch on both extremes of the bar's vertical slide.
    stops=[]
    x0,y0,z0,x1,y1,z1=scene.at('flat_electrode').bounding_box()
    for up in (-1,1):
        lo,hi=0.,1.
        assert overlap(bar.translate((0,0,up)),base)>.001
        for _ in range(13):
            off=(lo+hi)/2
            if overlap(bar.translate((0,0,up*off)),base)>1.e-5:
                hi=off
            else:
                lo=off
        test=bar.translate((0,0,up*lo))
        a,b=0.,8.
        assert overlap(turn(lever,-b),test)>.001
        for _ in range(14):
            mid=(a+b)/2
            if overlap(turn(lever,-mid),test)>1e-5:
                b=mid
            else:
                a=mid
        assert 2.70<a<4.3,a
        theta=np.deg2rad(a)
        lift=(42.9-(y0+y1)/2)*np.sin(theta)+((z0+z1)/2-12.7)*(np.cos(theta)-1)
        values={'bar_offset_mm':up*lo,'catch_deg':a,'lift_at_active_centre_mm':float(lift)}
        for name,obj in [('plug',plug),('connector',port),('wire',wires)]:
            values[name+'_stop_gap_mm']=min(gap(turn(obj,float(t)),test) for t in np.linspace(-a,1.011,13))
        values['press_to_stop_mm']=min(gap(turn(lever,float(t)),test) for t in np.linspace(0,1.011,13))
        print('Stop',values,flush=True)
        stops.append(values)
    report['stops']=stops
    sweep=[]
    for t in np.r_[np.linspace(-stops[-1]['catch_deg'],0,13)[:-1],np.linspace(0,.992,17),1.011]:
        pose=turn(lever,float(t))
        mid=turn(clip,float(t))
        row=dict(angle=float(t),fixed=min(gap(pose,obj) for obj in fixed.values()),
                 case=gap(pose,case),holder=gap(pose,base),pin=gap(pose,pin),
                 clip_to_holder=gap(mid,base),pin_clip_to_plug=gap(mid,turn(plug,float(t))),
                 plug_to_holder=gap(turn(plug,float(t)),base),wire_to_holder=gap(turn(wires,float(t)),base))
        if t>=0:
            plunger=button.translate((0,0,-46.719*np.sin(np.deg2rad(t))))
            row.update(plunger_gap=gap(pose,plunger),plunger_overlap=overlap(pose,plunger),
                       engaged_mm2=overlap(pose,plunger.translate((0,0,.025)))/.025)
        sweep.append(row)
    report['minima']={k:min(r[k] for r in sweep if k in r) for k in sweep[-1] if k!='angle'}
    report['max_button_gap']=max(r.get('plunger_gap',0) for r in sweep)
    report['max_button_overlap']=max(r.get('plunger_overlap',0) for r in sweep)
    report['samples']=len(sweep)
    print('Sweep',report['minima'],flush=True)
    return report


def complete():
    source=OUT/'assembly-guide.json'
    rec=run(source)
    prior=run(DONOR)
    rec['reference']=prior
    hinge=Scene(source,'pin_hinge')
    rec['travel']=sweep(hinge)
    rec['registration']=measure(source)
    rec['service']=inspect_guide(source)
    rec['stop_insertion']=insertion(source)
    (OUT/'fit.json').write_text(json.dumps(rec,indent=1,allow_nan=False)+'\n')
    for name,stats in rec['paths_mm3'].items():
        for field in ('maximum','slide','terminals','installed'):
            assert stats[field]<=prior['paths_mm3'][name][field]+.002,(name,field,stats)
    assert max(abs(v) for v in rec['height']['estimated_steps_mm'])<.2
    motion=rec['travel']
    for k,v in motion['minima'].items():
        if k not in ('plunger_gap','plunger_overlap'):
            assert v>0,(k,v)
    assert motion['max_button_gap']<.01 and motion['max_button_overlap']<.002
    for stop in motion['stops']:
        assert min(v for k,v in stop.items() if 'gap_mm' in k or 'press_to_stop' in k)>.15


if __name__=='__main__' and '--prior' not in sys.argv:
    complete()
