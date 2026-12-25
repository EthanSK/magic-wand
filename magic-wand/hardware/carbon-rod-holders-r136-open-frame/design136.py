"""Two-key open frame. All dimensions are fitted mm. +Y points to the hinge."""
import json
import os
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design135 import NEW as PRIOR, Scene, derive, read, sha, register_assembly, r108, r110
from design125 import box, solid, mf, M
from rails134 import hinge_frame, PRIOR as BASE, two, END, MOUTH, CELL as OLD_CELL

OUT=HERE/'exports'
NEW=OUT/'assembly-guide.json'
CHANGES=dict(carrier=OUT/'key-carrier.stl',cap=OUT/'Touch_Paddle-assembly.stl',
             hinge_pin=OUT/'Hinge_Pin-assembly.stl')
SADDLE=OUT/'Battery_Rails-assembly.stl'
C=mf.CrossSection
PAIR=two.pair
DIAMONDS=[(-8.75,3.35-4.30*i) for i in range(2)]+[(-6.60,5.50-4.30*i) for i in range(2)]
CLEAR=.23
SOLE=19.30+CLEAR
BED=20.63
CELL=(OLD_CELL[0],OLD_CELL[1],BED+2.16)
REAR=42.05
PIN=13.85


def relief():
    # The outside struts carry the key frames back to the two long rails.
    mask=C([[(13.20,9.25),(25.48,9.25),(13.20,18.44)]])
    window=mask.offset(-.73).offset(.73,circular_segments=48)
    windows=PAIR(window.extrude(5).translate((0,0,6.55)))
    diamond=C([[(-1.44,0),(0,-1.44),(1.44,0),(0,1.44)]])
    holes=C.batch_boolean([diamond.translate(xy) for xy in DIAMONDS],mf.OpType.Add)
    return windows,holes.extrude(6.).translate((0.,0.,5.96))


REAR_RADIUS=3.94


def funnel(body):
    """Slight take-up at the previously neutral split ring. — GPT-6.3 Astra"""
    # Leave the 7.76 mm front spring seat and intermediate skirt alone.
    # Change the inside surface only. Both entry rims and the split remain open.
    def tighten(vertices):
        pts=np.array(vertices,copy=True)
        x,y,z=pts.T
        r=np.hypot(x,z)
        weight=np.clip(np.minimum((y-29.05)/.14,(32.56-y)/.40),0.,1.)
        weight*=np.clip((4.14-r)/.13,0.,1.)
        scale=1.-weight*(4.-REAR_RADIUS)/np.maximum(r,1.)
        x*=scale
        z*=scale
        return pts
    def lead(y0,y1,r0,r1):
        return M.cylinder(y1-y0,r0,r1,120).rotate((-90,0,0)).translate((0,y0,0))
    # The front and rear outside mouths guide the rod from either end.
    # Ease the inside entry to the second spring as well.
    return (body.warp_batch(tighten)-lead(8.98,9.52,4.198,3.85)
            -lead(29.04,29.50,4.168,3.92)-lead(32.0,32.8,3.92,4.305))


def carrier():
    raw=hinge_frame(Scene(BASE,'pin_hinge').at('carrier'))
    # Replace the crossbar ears. Keep the axle bores, post seats and split ring locations.
    raw-=PAIR(box((10.71,25.01,11.11),(15.,32.94,18.)))
    raw-=PAIR(box((11.32,25.8,10.84),(15.,43.,18.)))
    # Seat the full eye below the axle. An open lower arc would leave
    # two isolated extrusions when the bore closes on the way up.
    raw-=PAIR(box((11.32,33.16,9.24),(15.,43.,12.)))
    # The toes slide under these bridges. The axle blocks withdrawal.
    bridge=box((10.96,25.54,10.74),(14.23,28.26,14.52))
    bridge-=box((11.28,25.83,10.84),(13.41,28.5,13.28))
    # Two short landing faces each side physically limit rail drop. The
    # relief between them avoids a long sliding fit. Print from the rear.
    lands=box((11.44,25.75,10.30),(13.28,28.65,11.10))
    lands+=box((11.44,35.30,8.83),(13.28,41.42,9.48))
    raw+=PAIR(lands)
    windows,holes=relief()
    return funnel(raw+PAIR(bridge)-windows-holes)


def paddle(part):
    # Lose both hanging loops, keeping the board seat and all four R135 guides.
    return part-PAIR(box((6.82,25.85,7.5),(11.,33.34,13.65)))


def shaft(old):
    # Keep the centre groove, bearing faces and the two original tapered ends.
    reach=PIN-old.bounding_box()[3]
    def span(lo,hi):
        return old^box((lo,35,10),(hi,41,16))
    barrel=span(-9.,9.)
    for dx in (-1,1):
        end=span(8.7,12.) if dx>0 else span(-12.,-8.7)
        section=span(8.45,8.95) if dx>0 else span(-8.95,-8.45)
        ext=(reach*dx,0.,0.)
        barrel+=M.batch_hull([section,section.translate(ext)])+end.translate(ext)
    return barrel


def saddle():
    # The rigid shelves do two jobs. Their lower faces stop the paddle.
    # The flat upper faces support the cell. The rear tie goes OVER the cable.
    roof=BED+4.32
    ztop=roof+1.0
    x0,x1=END-1.2,MOUTH
    # Keep the wire corridor open and the front corners clear of the PCB.
    side=two.side
    shell=side([(28.33,SOLE),(41.63,SOLE),(REAR,SOLE+.42),(REAR,ztop-.45),
                (41.60,ztop),(28.46,ztop),(27.88,ztop-.58),(27.88,20.15)],x0,x1)
    footprint=C([[(6.70,28.31),(11.52,28.31),(11.97,27.68),
                  (14.,27.68),(14.,43.),(6.32,43.),(6.32,28.69)]])
    keep=PAIR(footprint.extrude(10.).translate((0.,0.,18.)))
    keep+=box((-8.,41.05,22.85),(8.,REAR,25.46))
    # Clear the guides even with the hinge rocking from side to side.
    keep-=PAIR(box((6.,26.,18.),(11.55,28.40,23.)))
    shell^=keep
    # Open most of the top over the middle. Leave broad, smooth lands
    # at both ends and a flared mouth. Keep the leads clear at the mouth.
    shell-=box((-8.2,26.,roof-.1),(8.2,40.75,28.))
    room=box((END,28.80,BED),(15.,41.10,roof))
    for x,sign,flare in [(x1,1.,.64),(6.32,-1.,.39),(-6.32,1.,.39)]:
        def cut(t,d):
            return box((t-.01,28.8-d,BED-d),(t+.01,41.1+d,roof+d))
        room+=M.batch_hull([cut(x-sign*flare,0.),cut(x+sign*.02,flare)])
    # Leave shelf material at both short-pack corners and strip weight
    # from the sides between them. Round the mouth of each cutout.
    void=C([[(4.,30.9),(7.36,30.9),(9.74,33.28),(9.74,34.02),
             (6.45,37.31),(4.,37.31)]])
    void=void.offset(-.58).offset(.58,circular_segments=32)
    shell-=PAIR(void.extrude(4.).translate((0,0,18.)))
    shell-=room
    # Close the fork with the same removable pin used by the paddle.
    cheek=side([(28.58,11.12),(33.57,11.12),(35.19,9.50),(41.5,9.50),(REAR,10.05),(REAR,20.3),
                (28.58,20.3)],11.56,13.55)
    cheek+=side([(26.12,11.43),(26.40,11.12),(29.,11.12),
                 (29.,13.08),(26.40,13.08),(26.12,12.80)],11.56,13.16)
    bore=M.cylinder(4.,1.83,1.83,80).rotate((0,90,0)).translate((10.35,37.90,12.70))
    # Self-supporting apex over the pin when the rear is on the plate.
    bore+=side([(35.40,12.70),(37.9,10.90),(37.9,14.50)],10.35,14.35)
    # Trim the cheeks away from the two load paths.
    window=C([[(29.88,16.20),(31.22,14.52),(35.25,16.6),(36.87,18.35),(31.40,18.35)]])
    window=window.offset(-.70).offset(.70,circular_segments=32)
    vent=window.extrude(4).transform([[0,0,1,10],[1,0,0,0],[0,1,0,0]])
    # Remove the unused webs behind the toe and above the pivot.
    trim=C([[(29.38,10.),(33.66,10.),(33.66,11.24),(32.11,12.79),(30.15,11.00)]])
    trim=trim.offset(-.54).offset(.54,circular_segments=32)
    notch=trim.extrude(4).transform([[0,0,1,10],[1,0,0,0],[0,1,0,0]])
    return shell+PAIR(cheek-bore-vent-notch)


def make():
    scene=Scene(PRIOR,'press')
    return dict(carrier=carrier(),cap=paddle(scene.at('cap',-1)),
                hinge_pin=shaft(scene.at('hinge_pin',-1)).translate((0.,2.4,3.57)),
                battery_rails=saddle())


def export():
    OUT.mkdir(exist_ok=True)
    for name,shape in make().items():
        body=solid(shape)
        print(name,body.bounding_box(),body.volume(),flush=True)
        assert len(body.decompose())==1,[(v.volume(),v.bounding_box()) for v in body.decompose()]
        r110.tight(name,body)
        r108.save(({**CHANGES,'battery_rails':SADDLE})[name],body)


LABEL='R136 · Two keys and removable battery rails'
AUTHOR='GPT 6.3'
START='Slide on the battery rails'
LEAVE='Slide off the battery rails'
IDENTITY=[1.,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.,0.]


def slide(pose,remove=False):
    samples=[]
    for dy in np.linspace(0.,19.,39)[::1 if remove else -1]:
        mat=IDENTITY.copy()
        mat[7]=float(dy)
        samples.append(dict(pose,battery_rails=mat))
    return dict(title=LEAVE if remove else START,duration=2.6,samples=samples,
                caption=('Hold the paddle down and slide the empty rails back. Keep the cable clear.'
                         if remove else 'Slide the empty rails over the hinge from the back. Guide both feet into the slots and keep the cable between the shelves.'))


def rotate_up(degrees):
    from math import cos,sin,radians
    from design111 import PIVOT
    y,z=PIVOT
    c,s=cos(radians(degrees)),sin(radians(degrees))
    return np.array([[1,0,0,0],[0,c,s,y*(1-c)-z*s],[0,-s,c,z*(1-c)+y*s],[0,0,0,1.]])


def first_lift(part,stop):
    lo,hi=0.,6.
    for _ in range(16):
        mid=(lo+hi)/2
        if part.transform(rotate_up(mid)[:3]).min_gap(stop,.2)<.0005:
            hi=mid
        else:
            lo=mid
    assert .6<lo<1.65,lo
    return lo


def shorten_lift(samples,limit):
    # Reuse every down-click and return. Only the old upward excursion
    # changes. Rotate the moving stack about the real axis and keep the
    # plunger at its original rest height.
    peak=max(samples,key=lambda f:f['cap'][6])
    rest=samples[0]
    movers=[k for k in rest if k!='morphs' and rest[k]!=peak[k]]
    assert 'cap' in movers and 'plunger' not in movers
    scale=limit/np.arcsin(peak['cap'][6])
    for f in samples:
        if f['cap'][6]<=0.:
            continue
        move=rotate_up(scale*np.arcsin(f['cap'][6]))
        for k in movers:
            t=np.eye(4)
            t[:3]=np.array(rest[k]).reshape(3,4)
            f[k]=(move@t)[:3].round(9).ravel().tolist()


def guide():
    limit=first_lift(r108.load(CHANGES['cap']),r108.load(SADDLE))
    print('Stop angle',limit,flush=True)
    doc=derive(PRIOR,OUT,'R136',CHANGES,read(PRIOR)['print_components'])
    names=doc['print_components']['keys']
    names[names.index('Lift_Stop_Bar')]='Battery_Rails'
    files=doc['sources']['meshes_sha256']
    files[SADDLE.name]=sha(SADDLE)
    delta=np.subtract(CELL,OLD_CELL)
    for name,m in doc['modules'].items():
        actors=m['actors']
        if 'carrier' not in actors:
            continue
        m['status']=LABEL
        actors['carrier']['label']='Two-key holder'
        if 'paddle_stop' in actors:
            files.pop(actors.pop('paddle_stop')['file'],None)
            m['note']='The empty battery rails limit lift. Remove the battery before taking out the hinge pin.'
            m['annotations']=[a for a in m.get('annotations',[]) if a.get('actor')!='paddle_stop']
        if name not in ('key','dfr','pin_hinge','battery','press'):
            continue
        actors['battery_rails']=dict(file=SADDLE.name,color='#df9a3e',label='Battery rails and paddle stops')
        if 'cap' in actors:
            actors['cap']['label']='Touch paddle with corner guides'
        updated=[]
        for i,s in enumerate(m['steps']):
            hardware=name in ('dfr','pin_hinge')
            if hardware and i in (16,18,19):
                continue
            if hardware and i==14:
                updated.append(slide(updated[-1]['samples'][-1]))
                s['caption']='Line up the rails, holder and paddle. Slide the pin through from the right.'
            if hardware and i==20:
                s['caption']='Disconnect and remove the battery. Pull the centre clip straight back.'
            if hardware and i==21:
                s['caption']='Push one end of the pin with a fingertip and pull it out from the other side.'
            if name=='key' and s['title']=='Slide in the battery':
                s['caption']='Fit the paddle, rails, pin and clip first. Slide the disconnected pack in from the right without squeezing it.'
            if s['title']=='Press and release the touch pad':
                shorten_lift(s['samples'],limit-.01)
            for f in s['samples']:
                f.pop('paddle_stop',None)
                if 'hinge_pin' in f:
                    f['hinge_pin'][3]*=32./28.
                if 'battery' in f:
                    f['battery'][3:12:4]=(np.array(f['battery'][3:12:4])+delta).round(9).tolist()
                if (hardware and 14<=i<=21) or name in ('press','battery') or (name=='key' and 'battery' in f):
                    f['battery_rails']=IDENTITY.copy()
            updated.append(s)
            if hardware and i==21:
                updated.append(slide({k:v for k,v in s['samples'][-1].items() if k!='hinge_pin'},True))
        m['steps']=updated
    for trial in doc['gripTrials']:
        for actor in trial.get('module',{}).get('actors',{}).values():
            for key in ('file','morphFile'):
                if key in actor:
                    src=(PRIOR.parent/actor[key]).resolve(strict=True)
                    actor[key]=os.path.relpath(src,OUT)
                    files[actor[key]]=sha(src)
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')


if __name__=='__main__':
    if '--register' in sys.argv:
        assert read(OUT/'fit.json')['guide']==sha(NEW)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r135','r136')
        register_assembly(NEW,'r136',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'fit.json')['guide']==sha(NEW)
    else:
        export()
        guide()
