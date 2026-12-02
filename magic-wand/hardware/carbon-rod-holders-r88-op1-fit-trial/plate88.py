"""Prepare the flat four-station OP1 gauge on the previously qualified A1 mini PETG plate."""
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from design88 import PART_NAME as NAME

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
PRIOR = HERE.parent / "carbon-rod-holders-r87-friction-op1"
sys.path.insert(0, str(PRIOR))
import plate87

TRIAL = "R88-OP1-Fit-Gauge-A1-mini-PETG-print-only.3mf"
SOURCE = OUT / "op1-fit-gauge.stl"


def layout(folder):
    plate = folder / "layout.3mf"
    gauge = dict(name=NAME, source=SOURCE, mesh_reference=SOURCE.name,
                 assembly_to_print=np.eye(4), bed_center=[112, 106], brim_mm=0,
                 wall_settings={"brim_type": "no_brim"})
    kit = plate87.plate85.plate82.plate80.kit
    kit.printer.write_layout([gauge], plate, kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
                             "R88 OP1 board fit gauge")
    settings = "Metadata/project_settings.config"
    with ZipFile(plate) as original, ZipFile(PRIOR / "exports/layout.3mf") as donor:
        files = {name: original.read(name) for name in original.namelist()}
        files[settings] = donor.read(settings)
    with ZipFile(plate, "w", ZIP_DEFLATED) as archive:
        for name, value in files.items():
            archive.writestr(name, value)
    plate87.plate85.embed(plate)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
