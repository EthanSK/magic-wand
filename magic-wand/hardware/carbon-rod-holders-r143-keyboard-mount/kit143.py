"""Turn the audited slice into the keyboard mount's print kit. Offline only, never sends.

The clip and the ball belong together, and they fit a Wand you already have. The
kit planner checks both native passes and the exact file that would be printed.
Run it after audit143.py, on the same work folder. — Claude Opus 5.6
"""
from pathlib import Path
import json
import sys

from keyboard_profile import current
from plate143 import HERE, LAYOUT, OUT, PLATE, checks, digest

sys.path.insert(0, str(HERE.parents[2] / '.agents/skills/magic-wand-print-design/scripts'))
import key_kit

GUIDE = OUT / 'assembly-guide.json'


def pack(work: Path) -> Path:
    reports = [PLATE / 'checks.json', LAYOUT.with_suffix('.frame.json')]
    audit, frame = (json.loads(path.read_text()) for path in reports)
    assert audit['guide'] == digest(GUIDE) and audit['layout'] == frame['layout_sha256'] == digest(LAYOUT)
    names = key_kit.plan(GUIDE, scope='keyboard')
    assert names == frame['names']
    for run in ('primary', 'reopened'):
        native = work / run / 'Complete.gcode.3mf'
        assert audit[run]['archive'] == digest(native), run
        key_kit.check(GUIDE, [native], scope='keyboard')
    target = PLATE / f'{current.revision}-Keyboard-Mount-A1-mini-PETG-print-only.3mf'
    package = checks.package(work / 'primary/Complete.gcode.3mf', target, set(names), reports)
    kit = key_kit.check(GUIDE, [package], scope='keyboard')
    assert kit['plates'][0]['gcode'] == audit['primary']['gcode']
    (PLATE / 'kit.json').write_text(json.dumps(kit, indent=2) + '\n')
    key_kit.check(GUIDE, [package], scope='keyboard', receipt=PLATE / 'kit.json')
    return target


if __name__ == '__main__':
    print(pack(Path(sys.argv[1]).resolve()).name)
