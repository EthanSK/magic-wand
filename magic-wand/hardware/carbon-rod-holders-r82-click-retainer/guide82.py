"""Show the fitted repair parts and the actual press, insertion, release and removal sequence."""
from hashlib import sha256
import json
from os.path import relpath
from pathlib import Path
import sys

from plate82 import OUT, LID, CLIP, plate80
from guide76 import register_assembly


def three_presses(press):
    """Show one centred press and one on each lower corner, returning to rest after each."""
    import math
    import numpy as np
    from routes80 import b,transform
    centre, peak = press[0], press[len(press)//2]
    moving = [k for k in centre if k not in ('morphs','plunger') and centre[k]!=peak[k]]
    assert 'cap' in moving and 'post_bar' in moving and 'sensor' in moving
    lengths = [np.linalg.norm(transform(sample,'cap')[:3,3]-transform(centre,'cap')[:3,3]) for sample in press]
    station = np.array([0.,b.STATION[1],b.FREE_TOP-.8])
    result=list(press)
    for side in (-1,1):
        for index,(sample,depth) in enumerate(zip(press,lengths)):
            if index==0:
                continue
            fraction=depth/max(lengths)
            angle=math.radians(side*.45*fraction)
            c,h=math.cos(angle),math.sin(angle)
            pose=np.eye(4)
            pose[:3,:3]=[[c,0,h],[0,1,0],[-h,0,c]]
            pose[:3,3]=station-pose[:3,:3]@station+[side*.16*fraction,0,0]
            frame=dict(sample)
            for key in moving:
                frame[key]=(pose@transform(sample,key))[:3].round(7).ravel().tolist()
            result.append(frame)
    return result


def write(current=False, draft=False):
    source = plate80.OUT / 'assembly-guide.json'
    guide = json.loads(source.read_bytes())
    replacements = {LID:OUT/LID, CLIP:OUT/CLIP}
    hashes, observed = {}, set()
    for module in guide['modules'].values():
        if 'status' in module:
            module['status'] = 'R82 · Physical fit untested'
        for key, actor in module['actors'].items():
            if key == 'lid':
                actor['label'] = 'Sliding OP1 board retainer and paddle lift stop'
            if key == 'pin_clip':
                actor['label'] = 'Hinge pin retaining clip'
            for field in ('file','morphFile'):
                if field not in actor:
                    continue
                original = (source.parent / actor[field]).resolve()
                path = replacements.get(original.name,original)
                if path != original:
                    observed.add(original.name)
                reference = relpath(path,OUT)
                actor[field] = reference
                if reference not in hashes:
                    hashes[reference] = sha256(path.read_bytes()).hexdigest()
        steps = {s['title']:s for s in module['steps']}
        press = steps.get('Press the lower half of the pad')
        if press:
            press['samples'] = three_presses(press['samples'])
            press['duration'] = 5.6
            press['caption'] = 'Press and release the middle, then each lower corner. Check that the paddle returns on its own.'
        for title in ('Fit the OP1 retainer','Remove the OP1 retainer'):
            if title not in steps:
                continue
            step = steps[title]
            insertion = title.startswith('Fit')
            step['caption'] = ('Slide the retainer in level on both rails until the latch seats.'
                               if insertion else 'Release the latch and slide the retainer out towards the front.')
            if press:
                # The old guide pictured the paddle at rest but said to press
                # it. A fully pressed foot hits the slider plate in mid-travel.
                step['caption'] = 'Let the paddle rest on the switch. ' + step['caption']
        if 'Press in the pin clip' in steps:
            steps['Press in the pin clip']['caption'] = ('Slide one clip into the middle groove of the hinge pin until its jaws pass the narrowest point. '
                                                         'Keep the other clip as a spare.')
    assert observed == set(replacements)
    guide['revision'] = 'R82'
    guide['physical_fit_verified'] = False
    guide['print_components']['keys'] = ['OP1_Lid_Stop', 'Pin_Clip', 'Pin_Clip_Spare']
    guide['optional_components']['note'] = ('Reuse the assembled key holder, paddle, hinge pin, post bar and both touch-board clips. '
                                            'Fit one of the two new hinge pin clips and keep the other as a spare.')
    guide['sources'] = dict(generator_sha256=sha256(Path(__file__).read_bytes()).hexdigest(),
                            upstream_guide_sha256=sha256(source.read_bytes()).hexdigest(), meshes_sha256=hashes)
    path = OUT / 'assembly-guide.json'
    path.write_text(json.dumps(guide, separators=(',',':'),allow_nan=False)+'\n')
    if draft:
        return
    register_assembly(path,'r82','R82 · Sliding retainer and hinge pin clip',group_keys=True,make_current=current)


if __name__ == '__main__':
    write('--current' in sys.argv,'--draft' in sys.argv)
