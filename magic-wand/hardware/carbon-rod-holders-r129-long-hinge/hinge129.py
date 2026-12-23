"""Check two-key-long-hinge against the actual long holder. Default: current guide.
Run with the guarded CAD runner. A path argument tests a proposed guide instead.
"""
from pathlib import Path
import sys
import numpy as np
from design129 import PRIOR, Scene
from design125 import H, read


def verify(path):
    ref = Scene(PRIOR,'pin_hinge')
    candidate = Scene(path,'dfr')
    original = dimensions(ref)
    if 'hinge_pin' not in candidate.mod['actors']:
        raise ValueError("Missing long hinge. The upper black press needs leverage for scrolling.")
    actual = dimensions(candidate)
    # The STL/export grid is much finer than print tolerances. Do not
    # silently spend those tolerances on a change to the locked spacing.
    if not np.allclose(original,actual,rtol=0.,atol=.002):
        raise ValueError(f'Long hinge changed (mm): reference {original}, proposed {actual}')
    return dict(zip(('click_end_to_button','button_to_top','button_to_axis',
                     'upper_edge_to_axis','electrode_end_to_axis'),np.round(actual,4).tolist()))


def dimensions(scene):
    frame = scene.mod['steps'][17 if scene.path==PRIOR else -1]['samples'][-1]
    def limits(k):
        return np.array(scene.at(k,pose=frame).bounding_box())[[1,4]]
    lo,hi = limits('carrier')
    pivot = limits('hinge_pin').mean()
    button = limits('plunger').mean()
    return [button-lo,hi-button,pivot-button,pivot-limits('sensor')[1],pivot-limits('flat_electrode')[1]]


def current():
    directory = H/'carbon-rod-holders/assembly'
    index = read(directory/'catalog.json')
    return (directory/next(v['guide'] for v in index['versions'] if v['id']==index['current'])).resolve()


if __name__=='__main__':
    print(verify(Path(sys.argv[1]).resolve() if len(sys.argv)>1 else current()))
