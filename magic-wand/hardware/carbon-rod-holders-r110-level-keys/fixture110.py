"""Clearance and cut-away checks on the actual combined toolpaths."""
import os
from pathlib import Path
import sys
from plate110 import OUT, PLATE, digest
from plate107 import read, save
from joints105 import inspect
from windows104 import measure


def check(first, second):
    build=Path(os.environ['AGENT_SCRATCH_DIR'])/'fixture'
    (build/'keys').mkdir(parents=True)
    (build/'layout.3mf').symlink_to(PLATE/'layout.3mf')
    (build/'keys/layout.frame.json').symlink_to(PLATE/'layout.frame.json')
    result={'layout':digest(PLATE/'layout.3mf')}
    for name,source in [('primary',first),('reopened',second)]:
        folder=build if name=='primary' else build/name
        folder.mkdir(exist_ok=True)
        (folder/'OP1-hinge.gcode.3mf').symlink_to(source.resolve())
        inspect(folder)
        windows=measure(source)
        assert min(x['min_clear_diagonal_mm'] for x in windows['holes'])>2.5
        assert min(x['min_sampled_mm'] for x in windows['links'])>=.8
        result[name]={key:read(folder/(key+'.json')) for key in ('ties','cross','peel','load-paths')}
        result[name].update(windows=windows,source=digest(source))
    result['release']=read(build/'shape.json')
    save(PLATE/'fixture.json',result)


if __name__=='__main__':
    check(*map(Path,sys.argv[1:]))
