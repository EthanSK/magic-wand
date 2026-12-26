"""Build the Wand guide from the exact fitted solids. Run after design137.py."""
import json
import os
import sys
import numpy as np
from design137 import (before, OUT, NEW, H, PRIOR, LABEL, CHANGES, r108,
                       inward, RISE, fitting_path)
from design136 import sha, read, register_assembly, derive, first_lift, shorten_lift

OVER = 'Move the paddle over the holder'
DOWN = 'Lower the paddle'
UP = 'Lift out the paddle'
AWAY = 'Move the paddle clear'
CLICK = 'Press and release the touch pad'


def shifted(sample, actors, transform):
    pose = dict(sample)
    for name in actors:
        m = np.vstack((np.reshape(sample[name],(3,4)), [0.,0.,0.,1.]))
        pose[name] = (transform@m).ravel().round(9).tolist()
    return pose


def path(module):
    """Keep the assembled touch board, contacts, clips, plug and wires together.
    Fit them with no pack in place. The press and whole build share this path.
    """
    sequence = {step['title']: step for step in module['steps']}
    start, end = [sequence[DOWN]['samples'][i] for i in (0, -1)]
    movers = [a for a in end if a!='morphs' and end[a] != start[a]]
    assert {'cap','sensor','sensor_lead','gravity_plug','post_bar','clip_left','clip_right'} <= set(movers)
    z = start['cap'][11] - end['cap'][11]
    travel = inward()
    offsets = fitting_path(z - RISE)
    def horizontal(t):
        return travel(t,-RISE*t)
    # Drop the repeated station at the change of direction. Both sequences
    # follow exactly the same path. No separate animated rail or catch.
    descent = [shifted(end, movers, v) for j,v in enumerate(offsets)
               if j == 0 or not np.allclose(v, offsets[j-1])]
    for key in (OVER, AWAY):
        if key not in sequence:
            continue
        step = sequence[key]
        step['samples'] = [shifted(s, movers, horizontal(t))
                           for s,t in zip(step['samples'],np.linspace(0.,1.,len(step['samples']))[::1 if key==OVER else -1])]
    sequence[OVER]['caption'] = ('Leave the battery out. Hold the paddle just ahead of the hinge, '
                                  'with the two arms between the battery rails.')
    corner = next(i for i,f in enumerate(descent) if f['cap'][11] <= RISE+1.e-7)
    lower, seat = descent[:corner+1], descent[corner:]
    assert len(lower)>1 and len(seat)>1
    sequence[DOWN].update(samples=lower, duration=2.3,
                          caption='Lower the paddle between the rails. Angle the touch end slightly to the left.')
    module['steps'].insert(module['steps'].index(sequence[DOWN])+1,
                           dict(title='Seat the paddle under the rails', duration=1.6, samples=seat,
                                caption='Slide the paddle back and down. Straighten it as the hinge holes line up.'))
    sequence['Slide in the hinge pin']['caption'] = 'Slide the pin in from the right. Keep the wire clear of the hinge.'
    if UP in sequence:
        module['steps'].insert(module['steps'].index(sequence[UP]),
                               dict(title='Free the paddle',duration=1.6,samples=seat[::-1],
                                    caption='Slide the paddle towards the keys and up a little to clear the stops.'))
        sequence[UP].update(samples=lower[::-1],duration=2.3,
                            caption='Lift the paddle out between the rails.')
    if AWAY in sequence:
        sequence[AWAY]['caption'] = 'Keep the wires loose as you move the paddle clear.'
    for one,two in ((OVER,DOWN),(UP,AWAY)):
        if two in sequence:
            assert all(sequence[one]['samples'][-1][a] == sequence[two]['samples'][0][a] for a in movers)


def guide():
    limit=first_lift(r108.load(CHANGES['cap']),r108.load(CHANGES['carrier']))
    parts=read(PRIOR)['print_components']
    parts['keys'].remove('Battery_Rails')
    doc=derive(PRIOR,OUT,'R137',CHANGES,parts)
    files=doc['sources']['meshes_sha256']
    for name,m in doc['modules'].items():
        actors=m['actors']
        if 'holder' in actors and 'holder' in CHANGES:
            m['status']='R137 · XIAO holder'
        if 'carrier' not in actors:
            continue
        m['status']=LABEL
        actors['carrier']['label']='Two-key holder with battery rails'
        if 'battery_rails' in actors:
            files.pop(actors.pop('battery_rails')['file'],None)
            m['steps']=[s for s in m['steps'] if s['title'] not in (before.START,before.LEAVE)]
            for step in m['steps']:
                for f in step['samples']:
                    f.pop('battery_rails',None)
                if step['title']=='Slide in the battery':
                    step['caption']='Fit the hinge pin and clip first. Slide the disconnected battery in from the right. Keep the wires slack and stop if it catches.'
                elif step['title']==CLICK:
                    shorten_lift(step['samples'],limit-.01)
        if 'cap' in actors:
            m['note']='Fit the paddle and pin before the battery. The two stops under the rails limit lift. Check the switch returns freely.'
        if name in ('dfr','pin_hinge'):
            path(m)
    for trial in doc['gripTrials']:
        for actor in trial.get('module',{}).get('actors',{}).values():
            for key in ('file','morphFile'):
                if key in actor:
                    src=(PRIOR.parent/actor[key]).resolve(strict=True)
                    actor[key]=os.path.relpath(src,OUT)
                    files[actor[key]]=sha(src)
    data=json.dumps(doc,separators=(',',':'),allow_nan=False)
    assert 'battery_rails' not in data and 'Battery_Rails' not in data
    NEW.write_text(data+'\n')
    print('Stop, degrees',limit,'Guide',sha(NEW),flush=True)


if __name__=='__main__':
    if '--register' in sys.argv:
        assert read(OUT/'fit.json')['guide']==sha(NEW)
        assert read(H/'carbon-rod-holders/assembly/catalog.json')['current'] in ('r136','r137')
        register_assembly(NEW,'r137',LABEL,make_current=True,group_keys=True)
        assert read(OUT/'fit.json')['guide']==sha(NEW)
    else:
        guide()
