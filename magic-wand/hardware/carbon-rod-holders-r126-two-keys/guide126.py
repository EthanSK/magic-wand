"""Build the two-key view from the same fitted parts as the print and fit checks."""
import json
import os
import sys
import subprocess
import numpy as np
from design126 import (H, PRIOR, OUT, GUIDE, GROVE, FILES, MOUNT, EYES, SHIFT,
                       Scene, read, sha)
from design125 import register_assembly
from plate126 import NAMES

LABEL='R126 · Two keys and Grove touch'
GOLD='#af7933'
GROVE_PARTS=dict(sensor=('Grove touch board (reference)','#226bb5'),
                 electrode=('Touch area','#e3b94d'),connector=('Four-pin socket','#eee9de'),
                 sensor_plug=('Grove plug (reference)','#fdfbf4'),
                 sensor_parts=('Components (reference)','#37393f'))
MOVING=(*GROVE_PARTS,'cap','sensor_lead')
STROKE=.40


def build():
    doc=read(PRIOR)
    mods=doc['modules']
    del mods['pin_hinge']
    for name in list(doc):
        if name.endswith('_changes'):
            del doc[name]
    doc.update(revision='R126',physical_fit_verified=False,optional_components={},
               print_components=dict(keys=NAMES,battery=[],cable=[],xiao=[],grip=[]))
    for key,m in mods.items():
        for actor in m['actors'].values():
            for prop in ('file','morphFile'):
                if prop in actor:
                    actor[prop]=relative(PRIOR.parent/actor[prop])
        if 'carrier' not in m['actors']:
            continue
        m['status']=LABEL
        for k,title in [('carrier','Two-key holder'),('connector_locator','OP1 post with rear guide')]:
            if k in m['actors']:
                m['actors'][k]=printed(k,title)
        if 'rounded_locator' in m['actors']:
            m['actors']['rounded_locator']['color']=GOLD
        for s in m['steps']:
            s['caption']=s['caption'].replace('the hinge end','the battery')
    direct(mods['dfr'])
    lower(mods)
    finish(doc,GUIDE)


def finish(doc,destination):
    mods=doc['modules']
    detail=subprocess.run(['node',OUT.parent/'press126.mjs'],text=True,
                          input=json.dumps(doc),capture_output=True,check=True)
    mods['press']=json.loads(detail.stdout)
    paths=sorted({actor[p] for m in mods.values() for actor in m['actors'].values()
                  for p in ('file','morphFile') if p in actor})
    doc['sources']=dict(parent_guide_sha256=sha(PRIOR),meshes_sha256={p:sha(destination.parent/p) for p in paths})
    destination.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')


def direct(m):
    # Keep the tested sequence for threading and seating the OP1. Its plug
    # goes in from below before the Grove lead occupies the adjacent slot.
    for k in ['annotations','annotationsByStep']:
        m.pop(k,None)
    steps=m['steps'][:8]
    needed={k for s in steps for f in s['samples'] for k in f}
    actors={k:v for k,v in m['actors'].items() if k in needed}
    for k,(label,color) in GROVE_PARTS.items():
        actors[k]=dict(label=label,color=color,file=relative(GROVE/(k+'.stl')))
    actors.update(cap=printed('cap','Click shoe'),guide_front=printed('guide_front','Front pin'),
                  guide_rear=printed('guide_front','Rear pin'),
                  sensor_lead=dict(file=FILES['sensor_lead'],label='Space for the lead',color='#51555c'))
    m.update(actors=actors,steps=steps,label='Grove touch and mouse click',
             note='Trial fit. Check the socket, both board holes and the lead against the actual sensor before assembly.')
    drop(steps,{'cap':np.eye(4)},'Seat the click shoe',
         'Lower the rim over the mouse switch. The oval underneath rests on the button.')
    drop(steps,{**{k:MOUNT for k in GROVE_PARTS},'sensor_lead':np.eye(4)},'Lower the touch board',
         'Connect the plug first. Feed the loose wires down through the left opening. Leave enough slack for a click.')
    drop(steps,{'guide_front':np.eye(4),'guide_rear':shift(*np.subtract(EYES[1],EYES[0]))},
         'Fit both guide pins','Support each post from underneath. Leave the board free to move below both heads.')
    rest=steps[-1]['samples'][-1]
    samples=[]
    for t in np.linspace(0,1,61):
        travel=STROKE*np.sin(np.pi*t)**2
        samples.append({**rest,**{k:move(rest[k],dz=-travel) for k in (*MOVING,'plunger')}})
    steps.append(step('Press and release the touch pad',
        'Check the centre and the blue corner. The board should return freely. Check touch release separately.',samples))


def lower(mods,shifts=SHIFT,location=(0.,24.50,11.05),stop=None):
    key=mods['key']
    key.update(note='Fit both sockets off the rod. Support them while inserting the switches.',
               attachCaption='Fit both sockets, switches and caps. Leave the battery disconnected.')
    key['steps']=[key['steps'][i] for i in [0,1,2,4,5]]
    key['steps'][1]['caption']='Start beside the rod channel. Slide the socket out between the finger rest and plate, then press it into its seat.'
    key['steps'][3]['title']='Check both sockets'
    # Rotate the actual Micron reference about its centre. Keep its own
    # frame so a change to the bought model is visible in every view.
    stock=Scene(PRIOR,'key').part('battery')
    centre=np.array(stock.bounding_box()).reshape(2,3).mean(0)
    cell=np.eye(4)
    cell[:2,:2]=[[0,1],[-1,0]]
    cell[:3,3]=location-cell[:3,:3]@centre
    fitted=pose(cell)
    for name in ['key','finger_rest','battery']:
        m=mods[name]
        a=m['actors']
        for k in ['socket_3','socket_4','switch_3','switch_4']:
            a.pop(k,None)
        a['gate']=stop or printed('gate','Battery stop')
        for s in m['steps']:
            for f in s['samples']:
                for k in list(f):
                    if k not in a:
                        del f[k]
                    elif k.startswith(('socket_','switch_')):
                        f[k]=move(f[k],dx=shifts[int(k[-1])])
                f['battery']=move(fitted,dx=34)
        if name=='finger_rest':
            m['note']='Check finger clearance under both keys and leave the wire exits clear.'
            m['steps'][0]['caption']=m['note']
            for f in m['steps'][0]['samples']:
                f.update(battery=fitted,gate=pose(np.eye(4)))
            continue
        if name=='battery':
            m.update(note='Disconnect the pack before fitting or removing it.',stagedActors=True,
                     frameBounds=key['frameBounds'])
            m['steps']=m['steps'][:1]
        steps=m['steps']
        base=steps[-1]['samples'][-1]
        if name=='battery':
            steps.clear()
        slide=[{**base,'battery':move(fitted,dx=34*(1-t))} for t in np.linspace(0,1,35)]
        steps.append(step('Slide in the battery','Slide the disconnected pack in from the right with its leads trailing. Keep the wires clear of the stop.',slide))
        drop(steps,{'gate':np.eye(4)},'Fit the battery stop','Insert the stop beside the leads. Check the pack can move slightly without rubbing the pin.')
        if name=='battery':
            steps.append(step('Remove the battery','Disconnect the pack, then lift out the stop.',steps[-1]['samples'][::-1]))
            steps.append(step('Slide the pack out','Ease the pack out to the right. Keep the leads slack.',slide[::-1]))


def drop(steps,matrices,title,caption):
    base=steps[-1]['samples'][-1]
    steps.append(step(title,caption,[{**base,**{k:pose(shift(0,0,z)@matrix)
                       for k,matrix in matrices.items()}} for z in np.linspace(24.,0.,31)]))


def step(title,caption,samples):
    return dict(title=title,caption=caption,duration=2.4,samples=samples)


def pose(m):
    return (m[:3].round(9)+0.).ravel().tolist()


def shift(x=0,y=0,z=0):
    m=np.eye(4)
    m[:3,3]=[x,y,z]
    return m


def move(p,dx=0,dz=0):
    m=np.eye(4)
    m[:3]=np.array(p).reshape(3,4)
    return pose(shift(dx,0,dz)@m)


def printed(k,title):
    return dict(file=FILES[k],color=GOLD,label=title)


def relative(p):
    return os.path.relpath(p.resolve(strict=True),OUT)


if __name__=='__main__':
    if '--register' in sys.argv:
        catalog=read(H/'carbon-rod-holders/assembly/catalog.json')
        assert '--current' not in sys.argv or catalog['current'] in ('r125','r126')
        register_assembly(GUIDE,'r126',LABEL,make_current='--current' in sys.argv,group_keys=True)
    else:
        build()
