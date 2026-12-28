"""One complete A1 mini Wand. Normal daytime profile with a local finish pass."""
from pathlib import Path
import sys
import numpy as np

from design141 import NEW, OUT, LABEL, PART, CREDIT as PADDLE_CREDIT, r108, r110
from plate140 import (
    SOURCE, TIES, ALL_FIXTURES as FIXTURES, CREDIT, MARK, PITCH, pose, pair,
    unpack, key_kit, metaval, export, reslice, build as net_mount,
)
from plate139 import PADDLE, plate135

PLATE = OUT / "plate"
LAYOUT = PLATE / "layout.3mf"
KIT = "R141-Braced-Hinge-Full-Wand-A1-mini-PETG-print-only.3mf"
SCOPE = key_kit.ARCHIVED_WAND
NAMES = key_kit.plan(NEW, scope=SCOPE)


def brace(cfg, resources, items, frame):
    """Back the entire new arm face while keeping the peel gap and guide exits."""
    i = NAMES.index(PADDLE)
    obj = cfg.findall("object")[i]
    assert metaval(obj, "name") == PADDLE and obj.get("id") == items[i].get("objectid")
    mat = np.linalg.inv(pose(items[i])) @ frame["parts"][PADDLE]["assembly_to_machine"]
    raw = r108.load(PART).transform(mat[:3])
    part = r110.on_grid(r110.on_grid(raw))
    assert abs(part.volume() - raw.volume()) < .003 and abs(part.bounding_box()[2]) < .001
    r110.tight(PADDLE, part)
    # Only the disposable seating pad carries the paddle's development mark.
    pad = plate135.foot(part, credit=PADDLE_CREDIT)
    export(resources, obj, part, obj.find("part").get("id"))
    export(resources, obj, pad, "1350")
    # The first arm lines are overhang walls on the release face. Slow these
    # and the exposed last courses separately. Leave PETG wipe and retraction
    # at the established filament settings.
    for setting, value in [
        ("overhang_4_4_speed", 8), ("overhang_totally_speed", 8),
        ("bridge_speed", 12), ("top_surface_speed", 21), ("gap_infill_speed", 24),
    ]:
        pair.put(obj, setting, str(value))


def build():
    return net_mount(target=PLATE, names=NAMES, guide=NEW, label=LABEL, fixtures=FIXTURES,
                     scope=SCOPE, revise_paddle=brace, paddle_part=PART, paddle_credit=PADDLE_CREDIT)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    reslice(reslice(build(), folder / "primary"), folder / "reopened")
