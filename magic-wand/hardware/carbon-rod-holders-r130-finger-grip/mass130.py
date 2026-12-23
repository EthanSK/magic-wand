"""Slice both sleeves without removal rings so the carried mass is comparable."""
import os
from pathlib import Path
import subprocess
import sys

import numpy as np

from plate130 import PLATE, from_solid, unpack, write, model
from plate128 import LAYOUT as SOURCE
from design121 import read, r108, sha
from kit111 import SLICE, save
from mass104 import count


def compare():
    results = {}
    layout = SOURCE
    for label in ['net','finger']:
        folder = Path(os.environ['AGENT_SCRATCH_DIR'])/label
        folder.mkdir()
        frame = read(layout.with_suffix('.frame.json'))
        assert frame.pop('layout_sha256')==sha(layout)
        slot = frame['parts'][model.NAMES[0]]
        source = layout.parent/slot['source']
        assert sha(source)==slot['source_sha256']
        if label=='finger':
            source = model.GRIP
            fit=read(model.OUT/'fit.json')
            assert fit['part']==sha(source)
        data,mesh,settings,bands = unpack(layout)
        item, = mesh.find('{*}build')
        world = np.eye(4)
        world[:3] = np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
        local = np.linalg.inv(world)@np.asarray(slot['assembly_to_machine'])
        if label=='finger':
            local=np.array(fit['assembly_to_upright'])
        grip = r108.load(source).transform(local[:3])
        part, = settings.findall('object/part')
        node = mesh.find("{*}resources/{*}object[@id='%s']" % part.get('id'))
        from_solid(node,grip,mesh.tag.split('}')[0]+'}')
        project = write(folder,data,mesh,settings,bands,frame)
        output = folder/'bare.gcode'
        subprocess.run([sys.executable,SLICE,project,output],check=True,
                       env={**os.environ,'AGENT_SCRATCH_DIR':str(folder)})
        results[label] = dict(source=sha(source),**count(output))
    results['added_g'] = round(results['finger']['model_g']-results['net']['model_g'],3)
    print(results)
    save(PLATE.parent/'mass.json',results)


if __name__=='__main__':
    compare()
