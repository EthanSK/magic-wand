"""Assemble the removable grip on the lower end of the stock tube. — GPT-6.3 Astra"""
from pathlib import Path
import json
import sys
import subprocess

import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from design123 import NEW as GUIDE
from design121 import derive, r108, r110, sha, read, register_assembly
from kit111 import save

from grip124 import OUT, PART as GRIP, build, LENGTH
NEW = OUT/'assembly-guide.json'
NAMES = ['Lower_Grip']
LABEL = 'R124 · Lower grip'


def pose(y):
    return [1,0,0,0, 0,1,0,round(float(y),6), 0,0,1,0]


def check_assembly():
    # Prove clearance over the slide, not just at the final position. The
    # rod is the sole intended contact. Everything else stays above the grip.
    assembly = json.loads(subprocess.check_output(
        ['node', HERE/'view124.mjs', GUIDE, NEW], text=True))
    import trimesh
    rows = {}
    for key, matrix in assembly['sample'].items():
        if key in ('morphs', 'grip_sleeve'):
            continue
        actor = assembly['actors'][key]
        if 'file' in actor:
            path = (OUT/actor['file']).resolve()
            mesh = trimesh.load_mesh(path,process=False)
            points = np.asarray(mesh.vertices)
        elif 'geometry' in actor and 'vertices' in actor['geometry']:
            points = np.asarray(actor['geometry']['vertices']).reshape(-1,3)
        else:
            raise ValueError((key,list(actor)))
        # Include both ends of every shape change, even for a partially
        # deflected latch. All interpolated points lie within these bounds.
        coordinates = [points]
        if 'morphFile' in actor:
            coordinates.append(trimesh.load_mesh(OUT/actor['morphFile'],process=False).vertices)
        coordinates.extend(np.array(g['vertices']).reshape(-1,3) for g in actor.get('morphGeometries',[]))
        points = np.vstack(coordinates)
        T = np.array(matrix).reshape(3,4)
        axial = points@T[1,:3] + T[1,3]
        rows[key] = [float(axial.min()), float(axial.max())]
    rod = rows.pop('rod')
    assert np.allclose(rod,[-325,175])
    nearest = min(rows, key=lambda k:rows[k][0])
    axial = trimesh.load_mesh(GRIP,process=False).bounds[:,1]
    samples = [p['sleeve'][7] for step in read(NEW)['modules']['grip']['steps']
               for p in step['samples']]
    assert np.all(np.diff(samples)>=0)
    assert axial[1]+min(samples) < rod[0]
    assert axial[0]+max(samples) > rod[0]
    clearance = rows[nearest][0] - (axial[1]+max(samples))
    assert clearance >= 1.99, (nearest,clearance)
    return dict(steps=assembly['steps'],rod_y=rod,closest=nearest,
                lower_bound_clearance_mm=float(clearance),other_extents_y=rows)


def guide():
    doc = derive(GUIDE,OUT,'R124',{}, {})
    doc['sources']['meshes_sha256'][GRIP.name] = sha(GRIP)
    doc['print_components']['grip'] = NAMES
    whole = doc['modules']['whole']
    start = whole['steps'][0]['samples'][0]['rod']
    stock = read(H/'assembly-blueprint/manifest.json')['products']['tube']
    tip = start[7] - stock['nominal_stock_length_mm']
    lo,hi = np.asarray(r108.load(GRIP).bounding_box()).reshape(2,3)[:,1]
    reach = tip-hi-6
    settle = 0.
    closeup = [[-18,lo-7,-16],[18,hi+8,16]]
    def slide(y):
        return dict(rod=start, sleeve=pose(y))
    def window(y):
        return [[-18,lo+y-7,-16],[18,hi+y+8,16]]
    entry = reach + 12.
    steps = [dict(title='Line up the grip',
                  caption='Start below the keys with the open end of the rod. Keep the wires outside the grip.',
                  duration=1.8, frameBounds=[window(reach)[0],window(entry)[1]],
                  samples=[slide(dy) for dy in np.linspace(reach,entry,25)]),
             dict(title='Slide the grip onto the lower end',
                  caption='Slide the grip up the rod. Leave room below the finger guard.',
                  duration=3.2, frameBounds=[window(reach)[0],window(settle)[1]],
                  samples=[slide(dy) for dy in np.linspace(entry,settle,101)]),
             dict(title='Check the lower grip',
                  caption='Rest your index finger on the guard. Adjust the grip for your other fingers and check that it stays put.',
                  duration=2.4, frameBounds=closeup, samples=[slide(settle)])]
    doc['modules']['grip'] = dict(label='Lower grip',status=LABEL,frameBounds=closeup,
        frameEachStep=True,stagedActors=True,rotation=[.56,.24,-.47],
        actors=dict(rod=whole['actors']['rod'],sleeve=dict(label='Slide-on grip',
                    file=GRIP.name,color='#d89e49')),steps=steps)
    whole['rodMounts'].append(dict(id='grip',onStock=True))
    whole['finalCaption']='Check the grip, the keys and the touchpad. Keep the wires clear of your fingers.'
    NEW.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')
    return check_assembly()


def generate():
    build()
    report = read(OUT/'design124.json')
    assert report['part'] == sha(GRIP)
    assembly = guide()
    upright = [*report['assembly_to_print'],[0,0,0,1]]
    save(OUT/'fit.json',dict(part=sha(GRIP),guide=sha(NEW),report=sha(OUT/'design124.json'),
         assembly_to_upright=upright,assembly=assembly,physical_fit_verified=False))
    print('Rod poses checked:',assembly['steps'],'steps, closest:',assembly['closest'],
          assembly['lower_bound_clearance_mm'],'mm clear')


if __name__ == '__main__':
    if '--register' in sys.argv:
        fit = read(OUT/'fit.json')
        assert fit['part'] == sha(GRIP) and fit['guide'] == sha(NEW)
        assert fit['assembly'] == check_assembly()
        register_assembly(NEW,'r124',LABEL,make_current=True,group_keys=True)
    else:
        generate()
