"""Regenerate the main assembly from the same fitted meshes used for the physical parts."""
from pathlib import Path
import json
import os
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
DONOR = HERE.parent/'carbon-rod-holders-r110-level-keys/exports/assembly-guide.json'
sys.path.insert(0,str(DONOR.parent.parent))
from guide110 import BOARD, CATALOG, derive, digest

LABEL = 'R111 · Compact key holder and touchpad'
POSTS = ('rounded_locator', 'connector_locator')
IDENTITY = np.eye(4)[:3].ravel().tolist()


def hinge_motion(pivot, angle):
    c,s = np.cos(angle),np.sin(angle)
    a = np.eye(4)
    a[1:3,1:3] = [[c,-s],[s,c]]
    a[1:3,3] = pivot-a[1:3,1:3]@pivot
    return a


def offset(actor, shift):
    a = np.eye(4)
    a[:3] = np.asarray(actor).reshape(3,4)
    a[:3,3] += shift
    return a


def post_steps(view):
    # Fit the OP1 to the plug above the opening. Insert the two headed
    # posts AFTER seating the board. Reverse this order to remove the board.
    steps = view['steps']
    first,second = steps[:2]
    lead = next(i for i,t in enumerate(steps) if t['title']=='Press the lead into its channel')
    assert lead == 6
    for step in steps[2:lead+1]:
        for sample in step['samples']:
            for name in POSTS:
                sample.pop(name, None)
    steps[5].update(title='Seat the OP1 board',caption='Lower the board into the guide. Line up both holes and check that the board sits flat.')
    rest = steps[lead]['samples'][-1]
    assert 'board' in rest
    together = dict(rest)
    for idx,(name,step) in enumerate(zip(POSTS,(first,second))):
        step['samples'] = [dict(together,**{name:p[name]}) for p in step['samples']]
        together[name] = step['samples'][-1][name]
        step['caption'] = ('Fit the post at the rounded end.' if not idx else 'Fit the post beside the white plug.')+' Face the flat towards the white plug. Press straight down until the head sits on the board.'
        for ann in view.get('annotations',[]):
            if ann['actor']==name:
                ann.update(step=step['title'],title=step['title'])
    steps[:lead+1] = steps[2:lead+1]+[first,second]
    if any(t['title']=='Lift the board off both bumps' for t in steps):
        at = next(i for i,t in enumerate(steps) if t['title']=='Free the lead from its channel')
        for step in steps[at:]:
            for sample in step['samples']:
                for name in POSTS:
                    sample.pop(name,None)
        steps[at+1].update(title='Lift the OP1 board',caption='Support both ends and lift the board with the white plug still connected.')
        steps[at:at] = [dict(title='Remove the '+stem+' post',caption='Release the post from below and lift it out.',
                             duration=step['duration'],samples=step['samples'][::-1])
                        for stem,step in [('connector-end',second),('rounded-end',first)]]


def move(doc,pivot,shifts,press_deg,lift_deg,service_deg):
    pivot=np.array(pivot)
    for key,view in doc['modules'].items():
        if 'carrier' not in view['actors']:
            continue
        view['status']=LABEL
        if 'post_bar' in view['actors']:
            view['actors']['post_bar']['label']='Touch-board bar with two upright posts'
        if key in ('pin_hinge','dfr','op1_clips'):
            post_steps(view)
            view['note']='Seat the OP1 board before fitting both posts.'+(' Slide the stop out before lifting the paddle.' if 'cap' in view['actors'] else '')
        for ann in view.get('annotations',[]):
            if ann['actor'] in ('pin_clip','paddle_stop'):
                ann['point']=(np.asarray(ann['point'])+shifts[ann['actor']]).round(6).tolist()
        for step in view['steps']:
            title=step['title']
            if title=='Press in the pin clip':
                step['caption']='Push the clip into the centre groove of the pin until the jaws slip past the narrowest point.'
            if title=='Tape Every Socket':
                step.update(title='Check the four sockets',caption='Check each socket sits flat. Keep the wire joints clear of the rod and leave room for the battery to slide in.')
            if title=='Insert the two-post bar':
                step['caption']='With the paddle off the holder, guide both posts up through the holes together. Hold the bar in place while you fit the touch board and clips.'
            if title=='Lift and lower the paddle':
                step['caption']='With the stop out, raise and lower the front of the paddle. Keep the touch lead clear of the hinge.'
            for pose in step['samples']:
                for name,delta in shifts.items():
                    if name in pose and np.any(delta):
                        pose[name]=offset(pose[name],delta)[:3].round(9).ravel().tolist()
        if key not in ('pin_hinge','dfr'):
            continue
        rest=view['steps'][16]['samples'][-1]
        for step in view['steps'][17:]:
            if step['title'] not in ('Press and release the touch pad','Lift and lower the paddle'):
                continue
            opening=step['title'].startswith('Lift')
            samples=step['samples']
            old=[np.arcsin(s['cap'][9]) for s in samples]
            for w,t in zip(samples,old):
                # Scale the old timing, not the distance from the new pivot.
                a=np.radians(press_deg*t/max(old) if t>0 else -(service_deg if opening else lift_deg)*t/min(old))
                rot=hinge_motion(pivot,a)
                for n in ('cap','pin_clip',*sorted(BOARD)):
                    w[n]=(rot@offset(rest[n],[0,0,0]))[:3].round(9).ravel().tolist() if abs(a)>1.e-8 else rest[n].copy()
            assert samples[0]==samples[-1]
            assert all(w['hinge_pin']==rest['hinge_pin'] for w in samples)
    return doc


def register():
    entry=dict(id='r111',label=LABEL,guide=os.path.relpath(OUT/'assembly-guide.json',CATALOG.parent),groupKeys=True)
    text=CATALOG.read_text()
    old=json.loads(text)
    if any(e['id']=='r111' for e in old['versions']):
        assert old['current']=='r111' and entry in old['versions']
        return
    assert old['current']=='r110'
    addition=json.dumps(entry,indent=2,ensure_ascii=False).replace('\n','\n    ')
    text=text.replace('"current": "r110"','"current": "r111"',1)
    text=text.replace('"versions": [','"versions": [\n    '+addition+',',1)
    assert json.loads(text)=={**old,'current':'r111','versions':[entry,*old['versions']]}
    CATALOG.write_text(text)


def key_view(design):
    meshes=OUT/'models'
    changed={'carrier':OUT/'key-carrier.stl','cap':meshes/'Touch_Paddle-assembly.stl',
             'rounded_locator':meshes/'OP1_Rounded_End_Post.stl','connector_locator':meshes/'OP1_Connector_End_Post.stl'}
    if (meshes/'DFR_Post_Bar-assembly.stl').exists():
        changed['post_bar']=meshes/'DFR_Post_Bar-assembly.stl'
    doc=derive(DONOR,OUT,'R111',changed,{'keys':[p.stem.removesuffix('-assembly') if k!='carrier' else 'Key_Carrier' for k,p in changed.items()]})
    old=json.loads((DONOR.parent/'design110.json').read_text())
    board=design['touch_board']
    move_y=old['board_back']-board['back_from_r105']
    assert abs(board['board_edge_y']-(-7.7495+move_y))<.002
    shifts={k:[0,move_y,0] for k in BOARD}
    if 'post_bar' in changed:
        # The new bar is modelled in place. Retain the donor's relative
        # entry and removal paths, removing its absolute seat offset.
        fitted=doc['modules']['pin_hinge']['steps'][16]['samples'][-1]['post_bar']
        shifts['post_bar']=(-np.array(fitted)[3::4]).tolist()
    pivot=design['pivot_yz']
    pin_delta=[0.,*np.subtract(pivot,design['old_pivot_yz'])]
    shifts.update(battery=design['battery']['move'],pin_clip=pin_delta,hinge_pin=pin_delta,paddle_stop=design['lift_stop']['bar_offset'])
    click=design['click']
    target=np.degrees(np.arcsin(.809/click['lever_mm']))
    assert abs(target-click['degrees']['click'])<.002
    lift=design['lift_stop']['free_lift_degrees']['bar_on_deck']*.9
    return move(doc,pivot,shifts,target,lift,30.)


def xiao_view(doc):
    from copy import deepcopy
    spec=json.loads((OUT/'sense111.json').read_text())
    for name,sha in spec['sha256'].items():
        assert digest(HERE/name)==sha,name
    parts=spec['parts']
    mod=doc['modules']['xiao']
    actors=mod['actors']
    assert digest(OUT/actors['keeper']['file'])==parts['keeper']['sha256']
    assert digest(OUT/actors['holder']['file'])==parts['holder']['r102_sha256']
    actors['holder']['file']=os.path.relpath(HERE/parts['holder']['file'],OUT)
    mod.update(stagedActors=True,note='Run the nine top wires under the strap. Leave the battery leads underneath. Pull both pegs out before sliding the clip back.')
    pre,approach,align,slide,test,back,clear,out=mod['steps']
    assert slide['title']=='Slide towards the USB port' and test['title']=='Check the grip'
    # Both pegs are instances of the same part. Take their spacing from
    # the two mirrored openings in the same file that creates the holder.
    file=parts['peg']['file']
    cx=np.mean(np.asarray(spec['box'][file])[[0,3]])
    assert abs(cx-np.mean(spec['holder']['slot']['x']))<1e-5
    home=deepcopy(slide['samples'][-1])
    extras=[]
    for idx,side in enumerate(('right','left')):
        actor='lock_'+side
        actors[actor]=dict(label='USB stop peg ('+side+')',file=os.path.relpath(HERE/file,OUT),color='#8c66dc')
        samples=[]
        for lift in np.linspace(9.,0.,37):
            pose=deepcopy(home)
            pose[actor]=offset(IDENTITY,[-2*idx*cx,0.,lift])[:3].round(6).ravel().tolist()
            samples.append(pose)
        home=samples[-1]
        extras.append(dict(title='Fit the '+side+' peg',duration=2.4,samples=samples,
            caption='Slide the clip fully towards the USB port. Push the peg down behind the tab until snug.' if not idx else
                    'Fit the matching peg on the other side. If it resists, check the clip is fully in.'))
    test.update(caption='Pull the clip gently away from the USB port. Both tabs should stop against the pegs. Check the wires still have slack.',samples=[home])
    undo=[dict(title='Remove the '+side+' peg',duration=2.1,samples=step['samples'][::-1],
               caption='Pull the head straight up or push the tip up from below. Keep the wires slack.')
          for side,step in zip(('left','right'),extras[::-1])]
    back.update(caption='With both pegs out, ease the strap back. Grip the tabs when they emerge and slide the clip clear.')
    mod['steps']=[pre,approach,align,slide,*extras,test,*undo,back,clear,out]
    view=deepcopy(mod)
    view.update(label='XIAO clip and lock pegs',rotation=[.75,.15,0.],steps=view['steps'][2:-2],
                frameBounds=[[-16,-22,6],[16,8,30]])
    view['actors'].pop('rod')
    for step in view['steps']:
        for pose in step['samples']:
            pose.pop('rod',None)
    doc['modules']['xiao_latch']=view
    doc['print_components']['xiao']=['XIAO_Rod_Holder']+['XIAO_Keeper_Lock_Peg']*parts['peg']['count']
    files={a[k] for mod in doc['modules'].values() for a in mod['actors'].values() for k in ('file','morphFile') if k in a}
    doc['sources']['meshes_sha256']={n:digest(OUT/n) for n in sorted(files)}


def guide():
    design=json.loads((OUT/'design111.json').read_text())
    for name,sha in design['sha256'].items():
        assert digest(HERE/name)==sha,name
    doc=key_view(design)
    from kit111 import FITTINGS
    doc["print_components"]["keys"].extend(FITTINGS)
    xiao_view(doc)
    assert not doc['physical_fit_verified']
    for name,sha in doc['sources']['meshes_sha256'].items():
        assert digest(OUT/name)==sha
    (OUT/'assembly-guide.json').write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')


if __name__=='__main__':
    if sys.argv[1:]==['--register']:
        from verify111 import check_keys, check_locks
        doc=json.loads((OUT/'assembly-guide.json').read_text())
        check_keys(doc)
        check_locks(doc)
        register()
    else:
        guide()
