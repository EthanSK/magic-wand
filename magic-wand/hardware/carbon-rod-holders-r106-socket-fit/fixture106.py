"""Run the R105 support and breakaway checks on one native carrier."""
from pathlib import Path
import json
import re
import runpy
import subprocess
import sys
from unittest.mock import patch

from joints105 import LAYERS, TOOLS, run
from review106 import ROOT, sha


def inspect(root):
    frame = root / 'layout.frame.json'
    evidence = json.loads(frame.read_text())
    assert list(evidence['parts']) == ['Key_Carrier']
    assert sha(root / 'layout.3mf') == evidence['layout_sha256']
    run('withdrawal.py', root / 'layout.3mf', root / 'shape.json')
    evidence['print_only_supports'] = [
        name for name in evidence['print_only_supports'] if name.startswith('External split rod-rim')
    ]
    ring = root / 'ring.frame.json'
    ring.write_text(json.dumps(evidence) + '\n')
    subprocess.run([sys.executable, next(ROOT.glob('*-r102-*/audit102.py')), root], check=True)
    sys.path[:0] = [str(TOOLS), str(next(ROOT.glob('*-r52-snap-seat')))]
    from tower_check52 import q
    original = q.extrusion_points

    def single_carrier(text, *args, **kwargs):
        # Studio emits the short label for a one-object plate. Interpret the
        # same ID as the kit parser without changing the archive or line numbers.
        code, count = re.subn(r'^; OBJECT_ID: (\d+)$',
                              r'; start printing object, unique label id: \1', text, flags=re.M)
        assert count > 0
        return original(code, *args, **kwargs)

    for folder in (root, root / 'reopened'):
        archive = folder / 'OP1-hinge.gcode.3mf'
        run('ties.py', archive, frame, folder / 'ties.json')
        run('crossings.py', archive, folder / 'cross.json')
        for script, source, name, extra in (
            ('riser.py', ring, 'peel.json', []),
            ('layers.py', frame, 'load-paths.json', ['--layers', *map(str, (*LAYERS, *range(245, 266)))]),
        ):
            argv = [TOOLS / script, '--archive', archive, '--frame', source,
                    '--hardware', ROOT, '--out', folder / name, *extra]
            with patch.object(sys, 'argv', list(map(str, argv))), patch.object(q, 'extrusion_points', single_carrier):
                runpy.run_path(str(TOOLS / script), run_name='__main__')


if __name__ == '__main__':
    inspect(Path(sys.argv[1]))
