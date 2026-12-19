"""Independent service and insertion measurements on the exported assembly."""
import json
from pathlib import Path
import numpy as np

from check110 import Scene, OUT as PRIOR, relative_height, route_test
from check103 import gap, overlap, solid
from service108 import inspect_guide
from motion104 import box
from offaxis111 import scan, trials, spindle
from verify111 import key_digest


def path_check(scene, index, key, neighbours):
    poses=scene.mod['steps'][index]['samples']
    assert len(poses)>1 and poses[0][key]!=poses[-1][key]
    rows={n:[] for n in neighbours}
    stationary={n:scene.at(n,pose=poses[0]) for n in neighbours if all(p[n]==poses[0][n] for p in poses)}
    for pose in poses:
        obj=scene.at(key,pose=pose)
        for k in neighbours:
            other=stationary[k] if k in stationary else scene.at(k,pose=pose)
            g=gap(obj,other)
            rows[k].append((g,0 if g>0 else overlap(obj,other)))
    return {k:dict(poses=len(v),min_mm=min(x for x,y in v),peak_mm3=max(y for x,y in v),
                   fitted_mm=v[-1][0],fitted_mm3=v[-1][1]) for k,v in rows.items()}


def inserts(sc):
    # Separate deliberate board registration and clip action from
    # the path through the plastic. The seated crossbar touches the paddle.
    tests = {
        'touch_posts':(8,'post_bar',['cap']),
        'touch_board':(10,'sensor',['post_bar','cap']),
        'clip_left':(11,'clip_left',['post_bar','cap','sensor']),
        'clip_right':(11,'clip_right',['post_bar','cap','sensor']),
        'pin':(14,'hinge_pin',['carrier','cap']),
        'stop':(16,'paddle_stop',['carrier','cap','gravity_plug','connector','post_bar']),
    }
    for idx,name in enumerate(('rounded_locator','connector_locator'),5):
        tests[name]=(idx,name,['board','carrier','plug','housing','sockets','op1_tails','op1_barrels'])
    return {k:path_check(sc,*args) for k,args in tests.items()}


def hinge(sc):
    arm=sc.at('cap')
    deck=sc.at('carrier')
    pin=sc.at('hinge_pin')
    clip=sc.at('pin_clip')
    stop=sc.at('paddle_stop')
    y,z=spindle(sc)
    assert abs(overlap(pin,deck))<1e-4
    plate=sc.at('board')
    assert len(arm.decompose())==len(deck.decompose())==len(pin.decompose())==1
    def first(test, hi):
        assert not test(0) and test(hi)
        lo=0.
        for _ in range(13):
            x=(lo+hi)/2
            if test(x):hi=x
            else:lo=x
        return float(lo)
    def turn(p,t):
        a=np.radians(float(t))
        c,s=np.cos(a),np.sin(a)
        return p.transform([[1.,0.,0.,0.],[0.,c,-s,y*(1.-c)+z*s],[0.,s,c,z*(1.-c)-y*s]])
    press=float(max(np.degrees(np.arcsin(s['cap'][9])) for s in sc.mod['steps'][17]['samples']))
    play=[side*first(lambda d:overlap(arm.translate((side*d,0,0)),deck)>.00001,1.2) for side in (-1,1)]
    results=[]
    for sign in (-1,1):
        dz=sign*first(lambda t:overlap(stop.translate((0,0,sign*t)),deck)>.001,1.)
        bar=stop.translate((0,0,dz))
        limit=first(lambda d:overlap(turn(arm,-d),bar)>1e-5,14.)
        row=dict(bar_offset_mm=dz,catch_deg=limit)
        for k in ('gravity_plug','connector','sensor_lead','cap'):
            obj=sc.at(k)
            angles=np.linspace(0 if k=='cap' else -limit,press,13)
            row[k+'_to_stop_mm']=min(gap(turn(obj,t),bar) for t in angles)
        results.append(row)
    # Travel is limited by the cheek at the *current* angle. Do not force
    # the paddle past its lateral stop by combining incompatible extremes.
    extremes=[]
    for t in (-max(item['catch_deg'] for item in results),press):
        edge=turn(arm,t)
        extremes.extend(first(lambda x:overlap(edge.translate((d*x,0,0)),deck)>1e-6,1.2)
                        for d in (-1,1))
    free=float(np.floor(100*(min(*map(abs,play),*extremes)-.01))/100)
    assert 0<free<=.4
    minimum={}
    penetration={}
    def test(label,part,other):
        g=gap(part,other)
        if g==0: penetration[label]=max(penetration.get(label,0),overlap(part,other))
        minimum[label]=min(g,minimum.get(label,5))
    # Look for a new obstruction throughout the loaded stroke and free lift.
    # The axle and its keeper clip are fixed laterally even at the limits.
    bodies={k:sc.at(k) for k in ['sensor','connector','post_bar','gravity_plug','sensor_lead']}
    fixed={k:sc.at(k) for k in ['rounded_locator','connector_locator','sockets','plug','housing','board','op1_wire','op1_tails','op1_barrels','terminals']}
    for t in np.linspace(-max(r['catch_deg'] for r in results),press,21):
        p=turn(arm,t)
        c=turn(clip,t)
        test('clip_to_deck',c,deck)
        test('clip_to_pin',c,pin)
        for dx in (-free,0.,free):
            moved=p.translate((dx,0,0))
            test('arm_to_deck',moved,deck)
            test('arm_to_clip',moved,c)
            test('arm_to_pin',moved,pin)
            for name,w in fixed.items():
                test('arm_to_'+name,moved,w)
            for name,obj in bodies.items():
                s=turn(obj,t).translate((dx,0,0))
                test(name+'_to_deck',s,deck)
                test(name+'_to_clip',s,c)
                if name in ('post_bar','connector'):
                    test(name+'_to_board',s,plate)
                    test(name+'_to_lead',s,fixed['op1_wire'])
    return dict(pivot_yz_mm=[y,z],press_degrees=press,limits=results,side_play_mm=play,
                sampled_side_mm=free,minimum_gaps_mm=minimum,peak_overlaps_mm3=penetration)


def outer_keys(guide,scene,key,side):
    # Take the full rectangular cap footprint, including the empty corners
    # above its tapered waist. Treat the height as an estimate throughout.
    import re
    source=(guide.parents[2]/'carbon-rod-holders/assembly/assembly-data.mjs').read_text()
    def value(k):
        return json.loads(re.search(r'const '+k+r' = ([^;]+);',source).group(1))
    a,b=np.array(value('CHOC_CAP_OUTLINE'))/2
    z=value('CHOC_STEM_TOP')
    cap=box(-a,a,-b,b,z,z+value('CHOC_CAP_RISE'))
    keycaps=[cap.transform(np.array(key.mod['steps'][-1]['samples'][-1][f'switch_{k}']).reshape(3,4))
             for k in (0,2,3,4)]
    union=sum(keycaps[1:],keycaps[0])
    names=['sensor','cap','clip_left','clip_right','post_bar']
    out={}
    for name in names:
        moving=scene.part(name)
        poses={tuple(p[name]) for step in (17,19) for p in scene.mod['steps'][step]['samples']}
        out[name]=round(min(gap(union,moving.transform(np.array(p).reshape(3,4))) for p in poses)-side,5)
    assert min(out.values())>0
    return out


def run(guide):
    s=Scene(guide,'pin_hinge')
    k=Scene(guide,'key')
    result={'key_modules_sha256':key_digest(json.loads(guide.read_text())),'physical_fit_verified':False,'height':relative_height(k,s)}
    result['paths']=inserts(s)
    print('Insert',result['paths'],flush=True)
    result['hinge']=hinge(s)
    print('Hinge',result['hinge'],flush=True)
    result['off_axis']=scan(guide,trials(round(result['hinge']['sampled_side_mm'],4)))
    print('Sweep',result['off_axis'],flush=True)
    result['service']=inspect_guide(guide)
    result['outer_keycap_lower_bounds_mm']=outer_keys(guide,s,k,result['hinge']['sampled_side_mm'])
    result['paths_mm3']=route_test(k)
    prior=json.loads((PRIOR/'fit.json').read_text())
    print('Prior checks',list(prior),flush=True)
    for tag,record in result['paths_mm3'].items():
        reference=prior['paths_mm3'][tag]
        for field in ('maximum','installed','terminals'):
            assert record[field]<=reference[field]+.002,(tag,field,record,reference)
    assert min(result['hinge']['minimum_gaps_mm'].values())>0
    assert min(result['off_axis']['minima'][k] for k in ['case','rim','rounded_locator','connector_locator'])>0
    for name in ('rounded_locator','connector_locator'):
        assert result['paths'][name]['board']['peak_mm3']<.0001
        assert result['paths'][name]['carrier']['fitted_mm3']<.001
    assert result['paths']['stop']['cap']['min_mm']>.1
    assert result['paths']['touch_posts']['cap']['peak_mm3']<.001
    assert result['paths']['touch_board']['post_bar']['peak_mm3']<.001
    return result


if __name__=='__main__':
    import sys
    guide=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent/'exports/assembly-guide.json'
    r=run(guide)
    output=Path(sys.argv[2]) if len(sys.argv)>2 else guide.parent/'fit.json'
    output.write_text(json.dumps(r,indent=2,allow_nan=False)+'\n')
