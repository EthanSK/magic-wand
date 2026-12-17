"""Derive the XIAO fitting sequence from the real R107 part and the R106 wand."""
from copy import deepcopy
from os.path import relpath
import numpy as np
from plate107 import BASE, OUT, NAME, digest, read, save, json
import design101 as spring
from route107 import wires, rail_motion

DONOR = BASE.parent / 'carbon-rod-holders-r106-socket-fit/exports/assembly-guide.json'
CHECK = 'Check the grip'
SLIDE = 'Slide towards the USB port'


def stl_vertices(path):
    records = np.dtype([('normal','<f4',3),('vertices','<f4',(3,3)),('attr','<u2')])
    return np.fromfile(path,dtype=records,offset=84)['vertices'].reshape(-1,3).astype(float)


def main():
    guide = read(DONOR)
    modules = guide['modules']
    modules.pop('xiao_latch')  # The old cutaway relies on a moving hook.
    for module in modules.values():
        for actor in module['actors'].values():
            for key in ('file','morphFile'):
                if key in actor:
                    actor[key] = relpath((DONOR.parent / actor[key]).resolve(strict=True), OUT)
    module = modules['xiao']
    module['note'] = ('The top wires help grip the clip in its grooves. The wire paths are examples. '
                      'Check your own insulation and leave slack at every solder joint.')
    actors = module['actors']
    assert 'r102-rod-grip' in actors['holder']['file']
    mesh = OUT / read(OUT/'manifest107.json')['files']['assembly']
    vertices = stl_vertices(mesh)
    displacement = spring.rail_flex(vertices)
    flex = rail_motion(mesh)
    actors['keeper'].update(label='XIAO wire clip',file=mesh.name,
        morphGeometries=[{'vertices':(vertices+displacement).round(6).tolist()}])
    actors['top_wiring'].update(label='Nine insulated leads under the clip',file=wires(actors))
    # Fit the clip over the wires from above. A sideways approach would sweep
    # an ear through the very leads we are asking the user to protect.
    board, approach, align, slide, test, lift, remove, settle, clear, take_out = module['steps']
    approach.update(title='Bring the clip down over the wires',
        caption='Leave slack at the joints. Fan the nine insulated leads under the clip. Keep the battery pair under the board.')
    align.update(title='Line up both sides',
        caption='Keep the thick ground splice clear. Line up both ends of the clip with the grooves.')
    slide.update(title=SLIDE,caption='Push both sides evenly to the ends of the grooves. Stop if a wire catches or pulls on a joint.')
    test.update(title=CHECK,caption='Give the clip a gentle pull. Check both edges stay in their grooves and the wires can still bend.')
    remove.update(title='Slide the clip back',caption='Hold the plastic at both sides. Slide it straight away from the USB port. Leave the wires slack.')
    clear.update(title='Lift the clip clear',caption='Once both sides clear the grooves, lift the clip off the wires.')
    for step in (board,approach,clear,take_out):
        for i,sample in enumerate(step['samples']):
            pose=sample['keeper']
            pose[3]=0
            if step is board or step is take_out:
                height=1.
            else:
                height=i/(len(step['samples'])-1)
                if step is approach:
                    height=1.-height
            pose[11]=round(spring.LIFT+18.*height,6)
    # Use the exact reverse poses for removal. There is no old tab to pry up.
    test['samples']=[deepcopy(slide['samples'][-1])]
    remove['samples']=deepcopy(slide['samples'][::-1])
    module['steps']=[board,approach,align,slide,test,remove,clear,take_out]
    for step in module['steps']:
        for sample in step['samples']:
            y=sample['keeper'][7]
            sample.setdefault('morphs',{})['keeper']=[flex(y)]
    # Reuse the main sequence for the close view. Do not keep the R101 tooth.
    detail=deepcopy(module)
    detail.update(label='XIAO clip and wires',rotation=[1.18,0.,0.],steps=detail['steps'][2:6])
    detail['actors'].pop('rod')
    for step in detail['steps']:
        for sample in step['samples']:
            sample.pop('rod')
    modules['xiao_latch']=detail
    mount,=[m for m in modules['whole']['rodMounts'] if m['id']=='xiao']
    mount['lastStep']=CHECK
    guide.update(revision='R107',physical_fit_verified=False)
    guide['print_components']={key:([NAME] if key=='xiao' else []) for key in guide['print_components']}
    files={a[k] for mod in modules.values() for a in mod['actors'].values() for k in ('file','morphFile') if k in a}
    guide['sources']=dict(r106_guide_sha256=digest(DONOR),
                          meshes_sha256={p:digest(OUT/p) for p in sorted(files)})
    (OUT/'assembly-guide.json').write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')


if __name__=='__main__':
    main()
