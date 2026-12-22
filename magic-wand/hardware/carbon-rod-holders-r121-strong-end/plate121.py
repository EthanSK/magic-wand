"""A single inverted DFRobot holder with a smaller removable outer brim."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'carbon-rod-holders-r120-close-guide'))
import design121 as model
import design120 as ref
import release119 as recipe
from kit111 import unpack, write, save_frame, pair
from design119 import read

PLATE = model.OUT / 'plate'
LAYOUT = PLATE / 'layout.3mf'
KIT = 'R121-Reinforced-DFRobot-Paddle-A1-mini-PETG-print-only.3mf'
BRIM = '5'


def compose():
    recipe.GUIDE, recipe.PADDLE, recipe.LABEL = ref.NEW, model.PADDLE, model.LABEL
    recipe.LAYOUT, recipe.PLATE = LAYOUT, PLATE
    recipe.compose()
    # R120 remained attached but snapped when lifted. Keep the proven first
    # layer of the part and the tower. Reduce only the outside film to peel.
    data, mesh, cfg, bands = unpack(LAYOUT)
    obj, = cfg.findall('object')
    assert recipe.metaval(obj, 'name') == 'Touch_Paddle'
    assert recipe.metaval(obj, 'brim_type') == 'outer_only'
    pair.put(obj, 'brim_width', BRIM)
    frame = read(LAYOUT.with_suffix('.frame.json'))
    write(PLATE, data, mesh, cfg, bands, frame)
    save_frame(LAYOUT, frame)
    recipe.checks.check_layout(LAYOUT)


if __name__ == '__main__':
    job = Path(sys.argv[1])
    compose()
    first = recipe.reslice(LAYOUT, job / 'primary')
    recipe.reslice(first, job / 'reopened')
