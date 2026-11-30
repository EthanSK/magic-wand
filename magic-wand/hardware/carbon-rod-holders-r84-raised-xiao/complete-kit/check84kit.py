"""Measure all actual owners in the combined native tray and compare the packed routes with the donor prints. — GPT-6.2 Astra"""
from hashlib import sha256
from pathlib import Path
import json
import sys
from zipfile import ZipFile

import numpy as np

import kit84 as kit

sys.path.insert(0, str(kit.HERE.parent))
from audit82 import v
from plate81 import verify_bases
from audit61 import MINIMA
import release61


def bed(folder):
    archive = folder / kit.ARCHIVE
    frame = kit.read(folder / "layout.frame.json")
    receipt = kit.read(folder / "OP1-hinge.gcode.native.json")
    assert frame["layout_sha256"] == kit.digest(folder / "layout.3mf")
    assert set(frame["parts"]) == set(kit.PARTS)
    assert all(
        kit.digest(kit.EXPORTS / row["source"]) == row["source_sha256"]
        for row in frame["parts"].values()
    )
    assert (
        receipt["archive_sha256"] == kit.digest(archive)
        and not receipt["return_code"]
        and not receipt["plates"][0]["warning_message"]
    )
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    v.audit(
        archive,
        folder / "layout.3mf",
        folder / "separation-and-machine.json",
        set(kit.PARTS),
    )
    print("machine and component spacing", flush=True)
    bases = v.bases(archive)
    kit.write(folder / "bases.json", bases)
    minima = {
        n: max(
            MINIMA.get(n, 0),
            0.97
            * kit.read(
                kit.DONORS[grp]
                / ("wide-bases.json" if grp == "paddle" else "bases.json")
            )["parts"][n]["connected_base_mm2"],
        )
        for n, (grp, _, _) in kit.PARTS.items()
    }
    minima["Key_Carrier"] = (
        0.97
        * kit.read(kit.DONORS["keys"] / "bases.json")["parts"]["Key_Carrier"][
            "first_layer_total_mm2"
        ]
    )
    verify_bases(bases, minimum_base_mm2={n: minima[n] for n in kit.PARTS})
    print("all first and second layers", flush=True)
    layers = v.inspect(archive)
    kit.write(folder / "layers.json", layers)
    assert set(layers["parts"]) == set(kit.PARTS) and not layers["native_support_moves"]
    assert all(not v["completely_unsupported_starts"] for v in layers["parts"].values())
    print("all layer support", flush=True)


def wrap(folder):
    target = folder / kit.PRINT
    release61.package(folder / kit.ARCHIVE, target, set(kit.PARTS))
    with ZipFile(folder / kit.ARCHIVE) as native, ZipFile(target) as package:
        gcode = native.read("Metadata/plate_1.gcode")
        assert gcode == package.read("Metadata/plate_1.gcode")
        print(kit.digest(target), sha256(gcode).hexdigest(), flush=True)


if __name__ == "__main__":
    for arg in sys.argv[2:]:
        globals()[sys.argv[1]](Path(arg))
