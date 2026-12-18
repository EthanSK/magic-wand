from pathlib import Path
import sys

BASE=Path(__file__).resolve().parent
OUT=BASE/'exports'
PLATE=OUT/'plate'
R108=BASE.parent/'carbon-rod-holders-r108-hinge-clip'
DONOR=R108/'exports/assembly-guide.json'
sys.path.insert(0,str(R108))
from plate108 import CLIPS,build_plate

# New "slotty things" share a single plate with the revised carrier and
# thumb lip. Use this mapping both for assembly and the final print.
REPLACEMENTS={'Lift_Stop_Bar':OUT/'models/Lift_Stop_Bar-assembly.stl',
              **{k:OUT/'Pin_Clip-assembly.stl' for k in CLIPS}}
NAMES=list(REPLACEMENTS)
