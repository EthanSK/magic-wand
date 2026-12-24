"""Qualify actual primary and reopened paths against the long hinged mechanism."""
from pathlib import Path
import sys
import numpy as np
from plate129 import PLATE,NAMES,KIT,sha,read
from design129 import CELL,RISE,OFFSET,two
from audit126 import audit,holder,radius,paths
from audit125 import cap_inspection
from paths118 import material,journals,cradle_contact
import paths110
import audit120
import audit121
import audit123


def sections(v,roles,ids,frame,*,inspect_clip=cap_inspection, inspect_holder=None, stop_to_r129=None):
    report = {}
    for k in ('DFR_Clip_Left','DFR_Clip_Right'):
        report[k] = inspect_clip(material(v,roles,ids[k]),frame[k],work/(k+'.png'))
    for k in ('Pin_Clip','Pin_Clip_Spare'):
        layers = paths110.clip_section(v,frame[k])
        assert len(layers)==6
        for row in layers:
            assert abs(row['mouth']-paths110.MOUTH*2)<.075 and 1.86<row['seat']<2.02
            assert row['min_leg']>.76 and min(row['slot'],row['middle'])>.5
            assert row['bridge_fraction']>.98 and row['continuous_rows']>=14
        report[k] = layers
    # Compare the dual OP1 post openings in the same fitted coordinates.
    report['posts'] = journals(v,roles,dict(ids,Key_Carrier=ids[NAMES[0]]),
                               dict(frame,Key_Carrier=frame[NAMES[0]]))
    for kind,p in paths(v,roles,ids[NAMES[0]],frame[NAMES[0]]):
        report[kind] = (inspect_holder or carrier)(p,kind)
    for kind,p in paths(v,roles,ids['Cell_Stop'],frame['Cell_Stop']):
        if kind!='part':
            assert kind=='brim'
            continue
        if stop_to_r129:
            p = stop_to_r129(p)
        x,y,z,r = p.T
        shaft = (z<-two.BODY[0][2]-.65-OFFSET)&(z>-two.ROOF+.95-OFFSET)
        d = np.hypot(x-two.STOP[0],y-two.STOP[1]-RISE)+r
        narrow = min(float(d[abs(z-t)<.001].max()) for t in np.unique(z[shaft]))
        assert narrow>.73
        report['stop_radius_mm'] = round(narrow,4)
    bar = frame['Lift_Stop_Bar']['assembly_to_machine']
    x,y = v[:,0]-bar[0][3],v[:,1]-bar[1][3]-29.4
    for side in (-1,1):
        data = (v[:,6]==ids['Lift_Stop_Bar'])&(abs(y)<1.)
        for name,lo,hi,start in [('land',11.25,12.85,1),('relief',8.36,10.33,1+round(paths110.RELIEF/.2))]:
            layers = np.unique(np.rint(v[data&(x*side>lo)&(x*side<hi),7]*5).astype(int)).tolist()
            assert layers==list(range(start,7)),(side,name,layers)
            report[f'{side}_{name}'] = layers
    report['paddle'] = paddle(v,roles,ids,frame)
    return report


def carrier(p,kind):
    x,y,z,r = p.T
    result = holder(p,kind,{0:0,2:0},CELL)
    # Horizontal pin axis. Use the rounded deposited edge in XZ, and
    # half a layer along Y. Never count a removable brim as a bearing.
    from design111 import PIVOT
    dy = y-PIVOT[0]
    effective = np.hypot(dy,np.maximum(0.,abs(z-PIVOT[1])-r+.1))-.1
    cheeks = (abs(x)>8.9)&(abs(x)<11.3)
    pin = effective[cheeks]
    if len(pin):
        result['bearing_radius_mm'] = round(float(pin.min()),4)
        assert pin.min()>1.50,result
    slot = (abs(x)<13.4)&(abs(x)>11.1)&(y>28.2)&(y<30.6)&(z>11.5)&(z<12.25)
    result['slide_core'] = int(slot.sum())
    result['stop_radius'] = radius(p,(two.STOP[0],two.STOP[1]+RISE),(z<-5.38)&(z>-12.))
    print(kind,result,flush=True)
    assert not result['battery'] and result['stop_radius']>.71
    if kind!='brim':
        assert not result['slide_core']
    if kind=='support':
        assert not ((abs(x)<11.)&(y>26.)&(z>8.)).any()
    if kind=='part':
        for sign in [-1,1]:
            # Two webs join both long sides of the sleeve directly to the
            # back of the bearing block. Every layer must span the throat.
            area = (x*sign>10.8)&(x*sign<13.8)&(abs(z)<1.)&(y>33.5)&(y<41.5)
            bands = np.unique(np.round(y[area],3))
            widths = [np.ptp(x[area&(abs(y-t)<.001)])+2*np.median(r[area&(abs(y-t)<.001)]) for t in bands]
            result[f'{sign}_web_mm'] = round(float(min(widths)),3)
            assert len(bands)>=39 and min(widths)>2.25
    return result


def paddle(v,roles,ids,parts):
    part = parts['Touch_Paddle']
    rows = v[v[:,6]==ids['Touch_Paddle']]
    arm = material(v,roles,ids['Touch_Paddle'])
    bar = material(v,roles,ids['DFR_Post_Bar'])
    audit121.model = audit120.model = audit123.model
    foot = cradle_contact(v,roles,work/'contact.png',ids)
    assert foot['second_join_mm2']>450 and foot['unconnected_rim_mm2']<1
    rails = audit121.rails(arm,part,work/'rail-sections.png')
    ref = read(audit123.PLATE/'checks.json')['primary']['rails']
    assert all(q['min_section_mm2']>=ref[k]['min_section_mm2']*.98 for k,q in rails.items())
    return dict(rails=rails,foot=foot,posts=audit123.posts(arm,bar,parts),
                engagement=audit121.engagement(arm,part),oval=audit120.oval(arm,part,work/'oval.png'),
                guide=audit120.faces(rows,roles,part,work))


if __name__=='__main__':
    work = Path(sys.argv[1])
    audit(work,PLATE,NAMES,KIT,sections)
