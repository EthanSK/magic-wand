"""Run a shared keyboard build stage for the mount that swings straight to pointing. See README.md."""
from pathlib import Path
import runpy
import sys


def select_profile():
    folder = Path(__file__).resolve().parent
    source = folder.parent / 'carbon-rod-holders-r143-keyboard-mount'
    sys.path.insert(0, str(source))
    import keyboard_profile

    # Select the variant before loading any CAD, plate or Blender modules.
    # Keys left, XIAO right, as in R144. The hook now opens the way the XIAO
    # swings, and a rubber band can firm up the joint. — Claude Opus 5.6
    keyboard_profile.current = keyboard_profile.Profile(
        folder, 145, -1, 'OPUS5.6', 'Claude Opus 5.6',
        split_controls=True, hook_away=True, band_ledge=True, short_fork=True)
    return source


def main():
    source = select_profile()
    index = sys.argv.index('--') + 1 if '--' in sys.argv else 1
    stages = ('design', 'plate', 'audit', 'kit', 'render')
    if len(sys.argv) <= index or sys.argv[index] not in stages:
        raise SystemExit('Choose a stage: ' + ', '.join(stages))
    stage = sys.argv.pop(index)
    runpy.run_path(str(source / f'{stage}143.py'), run_name='__main__')


if __name__ == '__main__':
    main()
