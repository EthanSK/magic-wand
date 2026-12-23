"""Show the two lower keys with the real pin and paddle, net grip and high cell."""
import json
import os
import sys
from design129 import PRIOR, OUT, GUIDE, CELL, FILES, two
from design125 import register_assembly, read, H
from design128 import NEW as NET
from guide126 import lower, finish, GOLD

LABEL = 'R129 · Two keys and high hinge'
PARTS = dict(Long_Hinge_Holder='carrier', Touch_Paddle='cap', DFR_Post_Bar='post_bar',
             OP1_Rounded_End_Post='rounded_locator', OP1_Connector_End_Post='connector_locator',
             Lift_Stop_Bar='paddle_stop', Hinge_Pin='hinge_pin', Pin_Clip='pin_clip',
             Pin_Clip_Spare='pin_clip', DFR_Clip_Left='clip_left', DFR_Clip_Right='clip_right',
             Cell_Stop='gate')


def build():
    doc = read(PRIOR)
    mods = doc['modules']
    mods['grip'] = read(NET)['modules']['grip']
    for key in list(doc):
        if key.endswith('_changes'):
            del doc[key]
    doc.update(revision='R129',physical_fit_verified=False,optional_components={},
               print_components=dict(keys=list(PARTS),battery=[],cable=[],xiao=[],grip=[]))
    wire = lead(mods['dfr'])
    for name,m in mods.items():
        actors = m['actors']
        for actor in actors.values():
            for field in ('file','morphFile'):
                if field in actor:
                    src = (NET if name=='grip' else PRIOR).parent/actor[field]
                    actor[field] = os.path.relpath(src.resolve(strict=True),OUT)
        if 'carrier' not in actors:
            continue
        m['status'] = LABEL
        actors['carrier'] = dict(file=FILES['carrier'],color=GOLD,label='Two-key holder and battery sleeve')
        for key in set(actors).intersection(PARTS.values()):
            actors[key]['color'] = GOLD
        if 'op1_wire' in actors:
            actors['op1_wire']['morphFile'] = wire
        for s in m['steps']:
            if s['title']=='Press the lead into its channel':
                s.update(title='Route the mouse lead',caption='Run the lead through the side gap in front of the battery. Leave slack at the plug.')
            if s['title']=='Free the lead from its channel':
                s.update(title='Free the mouse lead',caption='With the switch out, ease the lead down through the side gap in front of the battery.')
            if s['title']=='Withdraw the hinge pin':
                s['caption']='Push the hinge pin out sideways.'
            if s['title']=='Press and release the touch pad':
                s['caption']='Check the click near the centre and higher up on the black area. Release the board and check it returns freely.'
    lower(mods,{0:0,2:0},CELL,dict(file=FILES['gate'],label='Battery stop',color=GOLD))
    # The same small stop now goes in from the back of the wand.
    for name in ('key','battery','finger_rest'):
        for s in mods[name]['steps']:
            if s['title']=='Fit the battery stop':
                s['caption']='Push the stop in from underneath beside the leads. Check the pack can move slightly without rubbing the stop.'
            if s['title']=='Remove the battery':
                s['caption']='Disconnect the pack and pull the stop out from underneath.'
            for f in s['samples']:
                if 'gate' in f:
                    f['gate'][11] = -abs(f['gate'][11]) + 0.
    finish(doc,GUIDE)
    # The R126 detail frame stops short of the hinge and underside stop.
    # Include the protruding lead above the bearing when framing the click.
    mods['press']['frameBounds'] = [[-34,-19,-14],[34,48,25]]
    GUIDE.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')



def lead(module):
    """Sweep the loose OP1 tail out through the open side ahead of the cell.
    Keep the connector end and the original vertex order for threading."""
    import numpy as np
    from spring_view87 import TRIANGLE
    raw = (two.OUT/'lead-under-sleeve.stl').read_bytes()
    faces = np.frombuffer(raw[84:],dtype=TRIANGLE).copy()
    origin = np.array(module['steps'][7]['samples'][-1]['op1_wire']).reshape(3,4)[:,3]
    xyz = faces['vertices'].astype(float)+origin
    x,y,z = xyz.transpose(2,0,1)
    distance = np.maximum(y-17.,0.)
    radius = 7.6
    angle = np.minimum(distance/radius,np.pi/2)
    end = np.maximum(0.,distance-radius*np.pi/2)
    centre = 7.6 + .14*np.minimum(distance,10.) - .14*np.maximum(0.,distance-13.)
    bent = np.stack((7.6+radius-(7.6+radius-x+.14*np.minimum(distance,10.))*np.cos(angle)+end,
                     17.+(radius+centre-x)*np.sin(angle),z),axis=-1)
    faces['vertices'] = np.where((distance>0)[...,None],bent,xyz)-origin
    v = faces['vertices']
    normals = np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0])
    faces['normal'] = normals/np.maximum(np.linalg.norm(normals,axis=1)[:,None],1e-15)
    path = OUT/'op1-side-exit.stl'
    path.write_bytes(raw[:84]+faces.tobytes())
    return path.name


if __name__=='__main__':
    if '--register' in sys.argv:
        from hinge129 import verify
        verify(GUIDE)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r128','r129')
        register_assembly(GUIDE,'r129',LABEL,make_current=True,group_keys=True)
    else:
        build()
