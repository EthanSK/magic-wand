"""Re-use the checked R119 single-part print orientation and support mask."""
import sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'carbon-rod-holders-r119-guided-paddle'))
import release119 as recipe
import design120 as model

PLATE=model.OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R120-Close-Guide-DFRobot-Paddle-A1-mini-PETG-print-only.3mf'


def compose():
    assert model.NAMES == recipe.NAMES == ['Touch_Paddle']
    recipe.GUIDE,recipe.PADDLE,recipe.LABEL=model.GUIDE,model.PADDLE,model.LABEL
    recipe.LAYOUT,recipe.PLATE=LAYOUT,PLATE
    recipe.compose()


if __name__ == '__main__':
    job=Path(sys.argv[1])
    compose()
    first=recipe.reslice(LAYOUT,job/'primary')
    recipe.reslice(first,job/'reopened')
