"""Place only the changed fixed carrier on the established removable PETG base."""
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r85-strong-retainer"))
import plate85
from plate81 import v

CARRIER = plate85.CARRIER
NAMES = {CARRIER}
SOURCE = Path("models/key-carrier.stl")
REFERENCE = HERE.parent / "carbon-rod-holders-r86-sliderless-op1/exports"
TRIAL = "R87-Friction-OP1-Key-Carrier-A1-mini-PETG-print-only.3mf"


def layout(folder):
    folder.mkdir(parents=True, exist_ok=True)
    row = dict(next(r for r in plate85.plate81.parts() if r["name"] == CARRIER))
    row.update(source=OUT / SOURCE, mesh_reference=SOURCE.as_posix())
    kit = plate85.plate82.plate80.kit
    target = folder / "layout.3mf"
    kit.printer.write_layout(
        [row],
        target,
        kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
        "R87 key carrier with OP1 friction peg",
        panel_builder=plate85.design81.panel_builder,
    )
    settings = "Metadata/project_settings.config"
    with ZipFile(target) as created, ZipFile(REFERENCE / target.name) as reference:
        members = {key: created.read(key) for key in created.namelist()}
        members[settings] = reference.read(settings)
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        for key, value in members.items():
            archive.writestr(key, value)
    plate85.embed(target)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
