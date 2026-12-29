"""Run a shared keyboard build stage for the left-facing mount. See README.md."""
from pathlib import Path
import runpy
import sys


def main():
    folder = Path(__file__).resolve().parent
    source = folder.parent / 'carbon-rod-holders-r143-keyboard-mount'
    sys.path.insert(0, str(source))
    import keyboard_profile

    # Select the variant before loading any CAD, plate or Blender modules.
    keyboard_profile.current = keyboard_profile.Profile(folder, 144, -1, 'GPT6.3', 'GPT-6.3 Astra', split_controls=True)
    index = sys.argv.index('--') + 1 if '--' in sys.argv else 1
    stages = ('design', 'plate', 'audit', 'render')
    if len(sys.argv) <= index or sys.argv[index] not in stages:
        raise SystemExit('Choose a stage: ' + ', '.join(stages))
    stage = sys.argv.pop(index)
    runpy.run_path(str(source / f'{stage}143.py'), run_name='__main__')


if __name__ == '__main__':
    main()
