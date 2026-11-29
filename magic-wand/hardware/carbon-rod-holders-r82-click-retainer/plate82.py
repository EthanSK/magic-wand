"""Build the small retainer repair plate for a previously assembled key holder."""
from functools import lru_cache
from os.path import relpath
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
sys.path.insert(0, str(HERE.parent / 'carbon-rod-holders-r80-board-posts'))
import full80
import plate80

R81 = HERE.parent / 'carbon-rod-holders-r81-breakaway-base/exports'
CLIP = 'Pin_Clip-assembly.stl'
LID = 'OP1_Lid_Stop-assembly.stl'
PRINT = 'R82-Click-Retainer-A1-mini-PETG-print-only.3mf'


@lru_cache(maxsize=1)
def parts():
    from design82 import PAD_OPTIONS
    replacements = {'OP1_Lid_Stop': OUT / LID, 'Pin_Clip': OUT / CLIP, 'Pin_Clip_Spare': OUT / CLIP}
    rows = []
    for old in full80.parts():
        name = old['name']
        if name not in replacements:
            continue
        source = replacements[name]
        pose = old['assembly_to_print'].copy()
        pose[2,3] -= full80.previous.b.load(source).transform(pose[:3]).bounding_box()[2]
        row = dict(old, source=source, assembly_to_print=pose, mesh_reference=relpath(source, OUT))
        if name == 'OP1_Lid_Stop':
            row['panel'] = dict(PAD_OPTIONS)
        rows.append(row)
    assert {r['name'] for r in rows} == set(replacements)
    return rows


def layout(folder):
    from plate_preview import embed
    target = folder / 'layout.3mf'
    folder.mkdir(parents=True, exist_ok=True)
    plate80.kit.printer.write_layout(parts(), target, plate80.kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
                                     'R82 click retainer and hinge pin clips', panel_builder=full80.previous.old.previous.panel_builder)
    embed(target)


if __name__ == '__main__':
    action, *folders = sys.argv[1:]
    if action == 'package':
        from release82 import release
        release(*map(Path,folders))
    elif action == 'layout':
        layout(Path(folders[0]))
    else:
        raise ValueError(action)
