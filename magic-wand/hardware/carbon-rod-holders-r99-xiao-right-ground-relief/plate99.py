"""Prepare the corrected single-holder plate with the established R98 print process."""
import argparse
import sys
from pathlib import Path
from unittest.mock import patch
import shutil

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r98-xiao-ground-relief"))
import plate98 as prior
from plate98 import (HOLDER, NAMES, kit, plate94, routes84, read, write, digest, d,
                     d7_example, check84kit)
from gauges99 import route_examples

OUT = HERE / "exports"
PUBLIC = OUT / "plate"
SOURCE = OUT / (HOLDER + "-assembly.stl")
PRINT = "R99-XIAO-Right-Ground-Holder-A1-mini-PETG-print-only.3mf"
TITLE = "R99 XIAO right ground splice holder"
COMPACT_PRINT = "R99-XIAO-Compact-Tower-A1-mini-PETG-print-only.3mf"


def main(folder: Path, shell: Path, *, original_tower=False, reuse_slices=False) -> None:
    """Check a new plate or reproduce the original released print."""
    if original_tower:
        public, print_name, tower_brim_mm = PUBLIC, PRINT, plate94.previous.TOWER_BRIM_MM
    else:
        # Ethan wants the video calibration piece to peel off with less force.
        # Narrow its brim while keeping the tower body and holder feet as sliced.
        public, print_name, tower_brim_mm = PUBLIC / "compact-tower", COMPACT_PRINT, 8

    with patch.multiple(prior, OUT=OUT, PUBLIC=public, SOURCE=SOURCE, TITLE=TITLE):
        qualify(folder, shell, public, print_name, tower_brim_mm, reuse_slices)


def qualify(folder: Path, shell: Path, public: Path, print_name: str, tower_brim_mm: float, reuse_slices: bool) -> None:
    reopened = folder / "reopened"
    if not reuse_slices:
        layout = prior.compose(folder, tower_brim_mm=tower_brim_mm)
        primary, _ = plate94.native.slice_file(folder, layout)
        reopened.mkdir(exist_ok=True)
        for name in ("layout.3mf", "layout.frame.json"):
            shutil.copyfile(folder / name, reopened / name)
        plate94.native.slice_file(reopened, primary)
    assert digest(shell) == "151e21639bbafdd5dc28b7d9c2d4f684b1cdd2dada1430d3089d2fab720a28d5"
    assert digest(folder / "layout.3mf") == digest(reopened / "layout.3mf")
    with patch.dict(routes84.top, {"D7_example": d7_example()}):
        spaces = routes84.routes(shell, read(d.OUT / "yaw-legal.json"))
    assert {"top_D8", "top_D7_example"} <= spaces.keys()
    # A clearance gauge for the wider passage, not a measurement of Ethan's splice.
    spaces["right_splice_window"] = [d.h.box(2.65, 10.15, -5, 5, 7.50, 10.15)]
    baseline = HERE.parent / "carbon-rod-holders-r97-xiao-wire-relief/exports" / SOURCE.name
    spaces.update(route_examples(folder, SOURCE, baseline))
    reports = {}
    for label, directory in (("primary", folder), ("reopened", reopened)):
        print("Auditing", label, flush=True)
        reports[label] = prior.check(directory, spaces, tower_brim_mm=tower_brim_mm)
    with patch.object(kit, "PRINT", print_name), patch.object(kit, "PARTS", dict.fromkeys(NAMES)):
        check84kit.wrap(folder)
    write(folder / "review.json", dict(job=TITLE, parts=sorted(NAMES), checks=reports,
          shell_sha256=digest(shell), source_sha256=digest(SOURCE), print_sha256=digest(folder/print_name),
          splice_measured=False, physical_fit_verified=False))
    for src, dst in ((folder, public), (reopened, public/"reopened")):
        dst.mkdir(parents=True, exist_ok=True)
        for name in src.glob("*.json"):
            if src == reopened and name.name == "layout.frame.json":
                continue
            shutil.copyfile(name, dst/name.name)
    for name in ("layout.3mf", kit.ARCHIVE, print_name, "right-exit.svg"):
        shutil.copyfile(folder/name, public/name)
        assert digest(folder/name) == digest(public/name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("shell", type=Path)
    parser.add_argument("--original-tower", action="store_true")
    parser.add_argument("--reuse-slices", action="store_true")
    args = parser.parse_args()
    main(args.folder, args.shell, original_tower=args.original_tower, reuse_slices=args.reuse_slices)
