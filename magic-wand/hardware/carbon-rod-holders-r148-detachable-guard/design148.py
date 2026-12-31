"""Two removable index guards. Fitted coordinates in mm. +Y is the hinge. +Z is the key face."""
from pathlib import Path
import sys
import numpy as np
ROOT = Path(__file__).resolve().parent
H = ROOT.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from clips146 import PART as DONOR, M, C, r108, r110, mf
from design137 import box, PAIR
from plate137 import rounded
from design147 import GUIDE as PRIOR, sha, read, stl_vertices, hinge, register_assembly
import json
from copy import deepcopy
import os
OUT=ROOT/'exports'
GUIDE=OUT/'assembly-guide.json'
PART=OUT/'key-carrier.stl'
GUARDS={'guard_left':'Left_Finger_Guard','guard_right':'Right_Finger_Guard'}
REV='R148'
CREDIT='GPT 6.3 '+REV
LABEL=REV+' · Removable finger guards'
SEAT = 5.20
TIP = 11.9
LOWER = ((14.74,-3.94),(27.86,-3.94))
UX,UY = 16.68,19.1
LAND = 4.80

def rim(x,y,w,h,z,b,r=.42):
    return rounded(x-w/2,y-h/2,x+w/2,y+h/2,r).extrude(b-z).translate((0,0,z))

def blend(*items):
    return M.batch_hull(list(items))

def side(points, y, depth):
    return C([points]).extrude(depth).rotate((90,0,0)).translate((0,y+depth/2,0))

def lower(x,y,outer):
    # Both stops are in added stock under the seat. The outer pocket floats in X.
    pad=rim(x,y,4.52,4.92,SEAT,9.14,.76)
    # The carrier prints from +Y. Grow each added floor from the
    # solid margin beside the switch post, clear of its hole.
    edge=x+(.91 if outer else -.91)
    pad+=blend(rim(edge,.64,1.34,.84,8.15,9.15,.23),
               rim(x,y+1.40,4.38,1.76,SEAT,8.72,.39))
    # Keep the entire tapered entrance around the two switch locating
    # posts. The diagonal support must stay outside the insertion path.
    pad-=M.cylinder(3.38,1.40,1.40,64).translate((26.5 if outer else 15.5,0.,6.59))
    opening=rim(x,y,2.45+(.42 if outer else 0),2.57,SEAT-.2,7.85,.35)
    foot=rim(x,y,4.24,4.56,SEAT-.72,SEAT,.88)
    shoulder=blend(foot,rim(x+(-.86 if outer else .76),y+2.84,2.4,2.65,2.99,3.41,1.1))
    peg=blend(rim(x,y,2.06,2.2,5.03,7.23,.24),rim(x,y,1.46,1.6,7.53,7.56,.22))
    return pad,opening,shoulder+peg

def upper():
    # A broad shoulder carries the push. The leaf only stops withdrawal.
    x,y=UX,UY
    deck=rim(x,y,6.44,6.8,LAND,TIP,.68)
    land=rim(x,y-.24,6.1,4.64,LAND-1.14,LAND,.69)
    brace=blend(land,rim(16.8,15.12,2.62,3.2,2.28,2.65,1.21))
    web=blend(rim(12.49,24.14,2.28,1.9,7.45,10.45,.41),
              rim(x,y-.65,6.30,5.32,LAND,TIP,.65))
    hole=rim(x,y,3.84,4.48,4.35,12.60,.18)
    rail=side([(-1.76,4.65),(-.40,4.65),(-.62,5.6),(-.62,11.13),(-.23,11.64),(-.23,12.44),(-.41,12.66),(-1.45,12.66),(-1.76,11.96)],y,4.16)
    leaf=side([(.39,4.65),(1.76,4.65),(1.76,12.08),(2.35,12.08),(2.35,12.54),
               (1.58,13.76),(.85,13.76),(.66,13.43),(.66,5.68)],y,4.16)
    return deck+web,hole,brace+(rail+leaf).translate((x,0,0))

def design():
    body=r108.load(DONOR)
    # Retain the curved skin-contact surface, fork and both branches.
    cut=box((10.,-9.,-7.),(32.,25.,5.55))
    original=body ^ cut
    keep=box((10.,-9.,-7.),(32.,12.2,4.80))+box((10.,12.,-7.),(32.,25.,3.05))
    guard=original ^ keep
    body-=PAIR(cut+box((11.14,16.45,5.),(16.,24.3,7.269)))
    pads,holes,add=upper()
    for i,(x,y) in enumerate(LOWER):
        p,h,f=lower(x,y,i)
        pads+=p
        holes+=h
        add+=f
    frame=r110.on_grid((body+PAIR(pads))-PAIR(holes))
    # Round-off where the new roots meet the original cast underside.
    pieces=sorted(frame.decompose(),key=lambda m: -m.volume())
    assert sum(abs(p.volume()) for p in pieces[1:])<1e-5
    frame=pieces[0]
    right=guard+add
    return frame,right.mirror((1,0,0)),right


def flex(points):
    # Assembly illustration of the required tip displacement. This is
    # a displacement test, not a material strength or fatigue result.
    out=points.copy()
    u=np.abs(out[:,0])-UX
    move=(u>.20)&(abs(out[:,1]-UY)<2.081)&(out[:,2]>LAND)
    t=np.clip((out[:,2]-LAND)/(12.08-LAND),0.,1.)
    out[move,0]-=np.sign(out[move,0])*.65*(t*t*(3.-t)/2)[move]
    return out


def shape_files():
    OUT.mkdir(exist_ok=True)
    models=design()
    for p,m in zip([PART,*[OUT/(k+'.stl') for k in GUARDS]],models,strict=True):
        assert m.status()==mf.Error.NoError and len(m.decompose())==1
        r108.save(p,m)
        a=r108.load(p)
        assert len(a.decompose())==1 and abs(a.volume()-m.volume())<.002
        print(p.name,a.volume(),a.bounding_box(),flush=True)


def install(fitted):
    # A straight push. The tip moves inward before it crosses the rim,
    # then springs out. The shoulder seats before either peg bottoms.
    frames=[]
    for d in np.linspace(13,0,66):
        f=deepcopy(fitted)
        for key in GUARDS:
            f[key]=f['carrier'].copy()
            f[key][11]-=round(float(d),5)
            f.setdefault('morphs',{})[key]=round(float(np.clip((9.2-d)/1.0,0,1)*np.clip(d/.16,0,1)),5)
        frames.append(f)
    return frames


def guide():
    doc=read(PRIOR)
    assert read(PRIOR.parent/'fit.json')['guide']==sha(PRIOR)
    old=doc['sources']['meshes_sha256']
    seen,hashes={},{}
    guards={}
    for role,name in GUARDS.items():
        p=OUT/(role+'.stl')
        hashes[p.name]=sha(p)
        guards[role]=dict(file=p.name,color='#e6af54',label=name.replace('_',' ').capitalize(),
                          morphGeometries=[dict(vertices=flex(stl_vertices(p)).round(5).tolist())])
    mods=doc['modules']
    for mod in [*mods.values(),*[g['module'] for g in doc['gripTrials'] if 'module' in g]]:
        prefixes=[]
        for key,actor in mod['actors'].items():
            for field in ('file','morphFile'):
                if field not in actor:continue
                src=actor[field]
                p=(PRIOR.parent/src).resolve(strict=True)
                if src not in seen:
                    seen[src]=sha(p)
                    assert seen[src]==old[src]
                if p==DONOR.resolve():
                    assert key.endswith('carrier')
                    prefixes.append(key[:-7])
                    p=PART
                    actor['label']='Two-key holder with guard seats'
                rel=os.path.relpath(p,OUT)
                hashes[rel]=sha(p) if p==PART else old[src]
                actor[field]=rel
        for prefix in prefixes:
            if mod.get('status','').startswith('R146'):
                mod['status']=LABEL
            mod['actors'].update({prefix+k:a for k,a in guards.items()})
            for step in mod['steps']:
                if mod is mods['key'] and step is not mod['steps'][-1]:continue
                if mod is mods['wire_clips'] and step is not mod['steps'][-1]:continue
                for f in step['samples']:
                    if prefix+'carrier' in f:
                        f.update({prefix+k:f[prefix+'carrier'] for k in guards})
    assert old==seen
    doc.update(revision=REV,physical_fit_verified=False,
               sources=dict(parent_guide_sha256=sha(PRIOR),meshes_sha256=hashes))
    doc['print_components']['keys'].extend(GUARDS.values())
    key=mods['key']
    steps=key['steps']
    key['note']='Leave the guards off until both sockets, switches and wires are in place.'
    seat=steps[3]['samples'][0]
    for i in range(3):
        sample=deepcopy(seat)
        frames=[]
        for dz in np.linspace(9.,0.,46) if i else [9.]:
            f=deepcopy(sample)
            for j,role in enumerate(['socket_0','socket_2'],1):
                f[role][11]-=9. if j>i else round(float(dz),4) if j==i else 0.
            frames.append(f)
        steps[i]['samples']=frames
        if i:
            steps[i].update(title='Press in the '+('right' if i==1 else 'left')+' socket',
                            caption='With the underside facing you, push the black socket straight into its holes. Keep the wires loose.')
    assert steps[-2]['title'].startswith('Tuck')
    action=dict(title='Push both guards into place',duration=4.5,
                caption='Line up each long tab with the upper hole. Push the two short feet into their pockets until the upper tab catches. Keep the wires clear.',
                samples=install(steps[-2]['samples'][0]))
    steps.insert(-1,action)
    rest=deepcopy(action['samples'][-1])
    removal=list(reversed(deepcopy(action['samples'])))
    removal[0]['morphs']={k:1. for k in GUARDS}
    mods['finger_rest']=dict(label='Fit the finger guards',status=LABEL,rotation=[-.46,3.34,-.04],
        frameBounds=[[-32,-11,-14],[32,30,12]],stagedActors=True,
        note='Fit the black sockets first. The two lower feet sit below the keys.',
        actors=key['actors'],steps=[
            dict(title='Check both finger guards',caption='Each guard covers the metal contacts. Both feet should sit flat.',duration=1.8,samples=[rest]),
            dict(title='Release the guards',caption='Press each upper tab towards the rod from the key side, then pull the guard straight out from underneath.',duration=3.4,samples=removal),
            dict(title='Leave the sockets accessible',caption='Keep the four wires slack and clear of the guard seats.',duration=1.8,samples=[removal[-1]]),action])
    for step in mods['finger_rest']['steps']:
        for f in step['samples']:
            f.pop('battery',None)
    GUIDE.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    print('Long hinge',hinge(GUIDE),sha(GUIDE))


if __name__=='__main__':
    if sys.argv[1:]==['--register']:
        assert read(OUT/'fit.json')['guide']==sha(GUIDE)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r147','r148')
        register_assembly(GUIDE,REV.lower(),LABEL,make_current=True,group_keys=True)
    else:
        shape_files()
        guide()
