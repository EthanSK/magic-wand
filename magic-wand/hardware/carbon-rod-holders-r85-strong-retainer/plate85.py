"""The matched fixed carrier, OP1 slider and replacement paddle, with the existing paddle base and front-only slider tie."""
from pathlib import Path
from os.path import relpath
import json
import sys
from zipfile import ZIP_DEFLATED, ZipFile
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
HARDWARE = HERE.parent
sys.path.insert(0, str(HARDWARE / "carbon-rod-holders-r82-click-retainer"))
import plate82
import plate78
import plate81
import design81
from plate_preview import embed
from plate52 import digest

REFERENCE = HARDWARE / "carbon-rod-holders-r84-raised-xiao/key-kit/exports"
PADDLE = "Touch_Paddle"
LID = "OP1_Lid_Stop"
CARRIER = "Key_Carrier"
NAMES = {PADDLE, LID, CARRIER}
TRIAL = "R85-Matched-Key-Carrier-Retainer-and-Paddle-A1-mini-PETG-print-only.3mf"


def parts():
    paddle = dict(next(row for row in plate78.parts() if row["name"] == PADDLE))
    carrier = dict(next(row for row in plate81.parts() if row["name"] == CARRIER))
    carrier["source"] = OUT / (CARRIER + "-assembly.stl")
    # Reuse the R84 key plate's clear front-left paddle position.
    x, y = paddle["bed_center"]
    paddle["bed_center"] = [x, y - 107]
    lid = dict(next(row for row in plate82.parts() if row["name"] == LID))
    # The front-left R84 cradle had rough strings. Retain its shape, bridge speed
    # and attachment. Slow the fast short fill moves on this replacement trial.
    paddle["wall_settings"] = {
        **paddle.get("wall_settings", {}),
        **{
            key: "35"
            for key in (
                "inner_wall_speed",
                "top_surface_speed",
                "gap_infill_speed",
                "internal_solid_infill_speed",
                "sparse_infill_speed",
                "overhang_2_4_speed",
            )
        },
    }
    lid["source"] = OUT / (LID + "-assembly.stl")
    for row in [paddle, lid, carrier]:
        row["mesh_reference"] = relpath(row["source"], OUT)
    return [paddle, lid, carrier]


def layout(folder):
    rows = parts()
    target = folder / "layout.3mf"
    plate82.plate80.kit.printer.write_layout(
        rows,
        target,
        plate82.plate80.kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
        "R85 matched key carrier, OP1 retainer and touch paddle",
        panel_builder=design81.panel_builder,
    )
    # Keep the complete prior A1 mini PETG process and cooling profile; only
    # the named paddle object has the local quality change above.
    profile = "Metadata/project_settings.config"
    with ZipFile(REFERENCE / "layout.3mf") as donor, ZipFile(target) as current:
        files = {key: current.read(key) for key in current.namelist()}
        files[profile] = donor.read(profile)
    # The checked R84 clip recipe uses a height range to make short gap-fill
    # and top-surface limits effective in Studio. Keep layer one separate.
    ranges_key = "Metadata/layer_config_ranges.xml"
    ranges = ET.fromstring(files[ranges_key])
    assert not list(ranges) and rows[0]["name"] == PADDLE
    obj = ET.SubElement(ranges, "object", id="1")
    old_layers = json.loads((REFERENCE / "layers.json").read_text())["parts"][PADDLE][
        "layers"
    ]
    band = ET.SubElement(
        obj, "range", min_z="0.2", max_z=str(round(0.2 * old_layers, 2))
    )
    for key, value in {"layer_height": "0.2", **rows[0]["wall_settings"]}.items():
        ET.SubElement(band, "option", opt_key=key).text = value
    files[ranges_key] = ET.tostring(ranges, encoding="utf-8", xml_declaration=True)
    with ZipFile(target, "w", ZIP_DEFLATED) as rebuilt:
        for key, data in files.items():
            rebuilt.writestr(key, data)
    frame_path = target.with_suffix(".frame.json")
    frame = json.loads(frame_path.read_text())
    frame["layout_sha256"] = digest(target)
    frame_path.write_text(json.dumps(frame, indent=2) + "\n")
    embed(target)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
