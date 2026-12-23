"""Two Chocs, the OP1 and a rocking DFRobot board. Reuse the R125 cap paths."""
from pathlib import Path
import os
import sys
import numpy as np
import design127 as cad
from design126 import H, PRIOR, read, sha
from guide126 import lower, finish, pose, move, step, shift, GOLD
from design125 import register_assembly

OUT=cad.OUT
GUIDE=OUT/'assembly-guide.json'
LABEL='R127 · Two keys and DFRobot'
PARTS={'Direct_Holder':'carrier','OP1_Rounded_End_Post':'rounded_locator',
       'OP1_Connector_End_Post':'connector_locator','DFR_Clip_Left':'clip_left',
       'DFR_Clip_Right':'clip_right','Contact_Pad':'button','Cell_Stop':'cell_stop'}
BOARD=('sensor','electrode','flat_electrode','connector','gravity_plug','sensor_lead','button')
CAPS=('clip_left','clip_right')
SHOW=.40
LIMIT=.60


def build():
    doc=read(PRIOR)
    mods=doc['modules']
    del mods['pin_hinge']
    for k in list(doc):
        if k.endswith('_changes'):
            del doc[k]
    doc.update(revision='R127',physical_fit_verified=False,optional_components={},
               print_components=dict(keys=list(PARTS),battery=[],cable=[],xiao=[],grip=[]))
    path=lead(mods['dfr'])
    for key,m in mods.items():
        for actor in m['actors'].values():
            for prop in ('file','morphFile'):
                if prop in actor:
                    actor[prop]=os.path.relpath((PRIOR.parent/actor[prop]).resolve(strict=True),OUT)
        a=m['actors']
        if 'carrier' not in a:
            continue
        m['status']=LABEL
        a['carrier']=dict(file=cad.FILES['carrier'],color=GOLD,label='Two-key holder and battery sleeve')
        for k in ('rounded_locator','connector_locator',*CAPS):
            if k in a:
                a[k]['color']=GOLD
        if 'sensor_lead' in a:
            a['sensor_lead']['label']='Gravity lead above the battery sleeve'
        if 'op1_wire' in a:
            a['op1_wire']['morphFile']=path.name
        for s in m['steps']:
            s['caption']=s['caption'].replace('the hinge end','the battery')
            if s['title']=='Press the lead into its channel':
                s.update(title='Route the mouse lead',caption='Curve the lead under the sleeve beside the rod. Leave space to unplug it.')
    thread(mods['dfr'])
    # The service view shows removal along the reverse of that same
    # plug and wire path. Its earlier straight path hits the right arm.
    service=mods['op1_clips']['steps']
    for i,step_in in enumerate(mods['dfr']['steps'][:8]):
        rod=service[i]['samples'][0]['rod']
        assert all(f['rod']==rod for f in service[i]['samples'])
        with_rod=[dict(f,rod=rod) for f in step_in['samples']]
        service[i].update(title=step_in['title'],caption=step_in['caption'],samples=with_rod)
        service[-1-i]['samples']=with_rod[::-1]
    service[-5].update(title='Free the mouse lead',caption='With the switch out, free the lead from below the sleeve.')
    service[-4]['caption']='Raise the OP1 with the white plug connected. Bring both forward to pass the arm.'
    service[-1]['caption']='Lower the plug beside the right arm. Move it back over the opening and ease it through.'
    direct(mods['dfr'])
    lower(mods,{0:0,2:0},cad.CELL_AT,dict(file=cad.FILES['cell_stop'],label='Battery stop',color=GOLD))
    finish(doc,GUIDE)


def thread(m):
    # The white OP1 plug comes up on its side. Once its lower face is
    # clear of the deck, move the plug and the loose lead towards the
    # click end together. Return above the socket, below the shoulders.
    steps=m['steps']
    first=steps[0]['samples']
    t=(11.35+16.2)/32.
    before,after=first[27:29]
    gap=1.78
    def offset(f,amount):
        out=f.copy()
        for k,mat in f.items():
            if k in ('carrier','morphs'):
                continue
            out[k]=mat.copy()
            out[k][7]=round(mat[7]-gap*amount,9)
        return out
    a=before.copy()
    for k in ('plug','op1_lead'):
        a[k]=before[k].copy()
        a[k][11]=round(a[k][11]+32.*t-27.,9)
    steps[0]['samples']=first[:28]+[offset(a,i/10) for i in range(11)]+[offset(f,1) for f in first[28:]]
    steps[0]['caption']='Lift the plug on its side. Just above the deck, move it towards the mouse button to pass the right arm.'
    for s in steps[1:3]:
        s['samples']=[offset(f,1) for f in s['samples']]
    steps[3]['samples']=[offset(f,np.clip((f['plug'][11]-8.30)/3.,0,1)) for f in steps[3]['samples']]


def direct(m):
    for k in ['annotations','annotationsByStep']:
        m.pop(k,None)
    old=m['steps']
    steps=old[:8]
    needed={k for s in steps for f in s['samples'] for k in f}|set(BOARD+CAPS)
    actors={k:v for k,v in m['actors'].items() if k in needed}
    actors['button']=dict(file=cad.FILES['button'],color=GOLD,label='Thin contact pad')
    m.update(actors=actors,steps=steps,label='DFRobot and mouse click',
             note='Trial fit. Check the switch returns freely at both sides of the gold pad. Stop if the board bends.')
    # The board is lowered only after its lead and small contact pad are fitted.
    base=steps[-1]['samples'][-1]
    installed=old[16]['samples'][-1]
    down={k:move(installed[k],dz=cad.LOWER) for k in BOARD if k!='button'}
    down['button']=pose(np.eye(4))
    above={k:move(v,dz=20) for k,v in down.items()}
    steps.append(step('Line up the contact pad',
        'Connect the Gravity lead. Dry-fit first, with the battery out. Align the notch to the centre of the lower edge. Check for free return before adding thin film.',
        [{**base,**above,'button':move(above['button'],dz=-z)} for z in np.linspace(10.,0.,21)]))
    steps.append(step('Seat the DFRobot board',
        'Lower both holes together without force. The shoulders support the board. Keep the plug between the arms.',
        [{**base,**{k:move(v,dz=z) for k,v in down.items()}} for z in np.linspace(20.,0.,41)]))
    frames=[]
    # R125 demonstrates the caps with the board to one side. Bring the
    # same relative motion to the fixed posts on the two-key carrier.
    for f in old[11]['samples']:
        caps={}
        for k in CAPS:
            x=installed[k][3]-old[11]['samples'][-1][k][3]
            z=installed[k][11]-old[11]['samples'][-1][k][11]+cad.LOWER
            caps[k]=move(f[k],dx=x,dz=z)
        frames.append({**base,**down,**caps})
    steps.append(step('Fit the flat caps','Slide each cap under the head. Rock the small tooth down into the hole. Leave the board free to rock.',frames))
    rest=frames[-1]
    steps.append(step('Press and release the touch pad',
        'Press over the mouse switch, then release. Check both sides return freely. The battery stays still.',
        [pressed(rest,SHOW*np.sin(np.pi*t)**2) for t in np.linspace(0,1,61)]))


def pressed(rest,distance):
    if distance<1.e-10:
        return rest.copy()
    tilt=cad.press(distance)
    f=rest.copy()
    for k in (*BOARD,*CAPS):
        mat=np.eye(4)
        mat[:3]=np.array(rest[k]).reshape(3,4)
        f[k]=pose(tilt@mat)
    f['plunger']=move(rest['plunger'],dz=-distance)
    return f


def lead(m):
    # The R91 posed lead is a reference, not a wiring change. Keep the
    # plug and vertex order so the threading animation still interpolates.
    from spring_view87 import TRIANGLE
    src=PRIOR.parent/m['actors']['op1_wire']['morphFile']
    blob=src.read_bytes()
    faces=np.frombuffer(blob[84:],dtype=TRIANGLE).copy()
    xyz=faces['vertices'].astype(float)
    origin=m['steps'][7]['samples'][-1]['op1_wire']
    y=xyz[:,:,1]+origin[7]
    t=np.clip((y-12.95)/4.,0,1)
    xyz[:,:,2]-=3.05*(t*t*(3-2*t))
    faces['vertices']=xyz
    normals=np.cross(xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0])
    faces['normal']=normals/np.maximum(np.linalg.norm(normals,axis=1)[:,None],1e-15)
    path=OUT/'lead-under-sleeve.stl'
    path.write_bytes(blob[:84]+faces.tobytes())
    return path


if __name__=='__main__':
    if '--register' in sys.argv:
        catalog=read(H/'carbon-rod-holders/assembly/catalog.json')
        assert catalog['current'] in ('r125','r127')
        register_assembly(GUIDE,'r127',LABEL,make_current='--current' in sys.argv,group_keys=True)
    else:
        build()
