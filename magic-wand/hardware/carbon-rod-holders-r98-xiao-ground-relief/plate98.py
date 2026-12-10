"""Slice one R98 XIAO holder and check its ground splice passage."""
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import sys
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
PUBLIC = OUT / "plate"
HOLDER = "XIAO_Rod_Holder"
NAMES = {HOLDER}
PRINT = "R98-XIAO-Ground-Relief-Holder-A1-mini-PETG-print-only.3mf"
TITLE = "R98 XIAO ground splice holder"
R84 = HERE.parent / "carbon-rod-holders-r84-raised-xiao"
sys.path.insert(0, str(R84 / "complete-kit"))
for sibling in HERE.parent.glob("carbon-rod-holders-r*"):
    sys.path.append(str(sibling))
from gauges98 import route_examples
import plate94
import kit84 as kit
import check84kit
import fitkit
import routes84
import wiring83
import sections84
from plate84 import resource, decode, tag, read, write, digest, embed
from beads82 import pad_perimeter

v = check84kit.v
d = routes84.d
SOURCE = OUT / (HOLDER + "-assembly.stl")


def main(folder: Path, shell: Path) -> None:
    reopened = folder / "reopened"
    if "--reuse-slices" not in sys.argv:
        layout = compose(folder)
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
        reports[label] = check(directory, spaces)
    with patch.object(kit, "PRINT", PRINT), patch.object(kit, "PARTS", dict.fromkeys(NAMES)):
        check84kit.wrap(folder)
    write(folder / "review.json", dict(job=TITLE, parts=sorted(NAMES), checks=reports,
          shell_sha256=digest(shell), source_sha256=digest(SOURCE), print_sha256=digest(folder/PRINT),
          splice_measured=False, physical_fit_verified=False))
    for src, dst in ((folder, PUBLIC), (reopened, PUBLIC/"reopened")):
        dst.mkdir(parents=True, exist_ok=True)
        for name in src.glob("*.json"):
            if src == reopened and name.name == "layout.frame.json":
                continue
            shutil.copyfile(name, dst/name.name)
    for name in ("layout.3mf", kit.ARCHIVE, PRINT, "left-exit.svg"):
        shutil.copyfile(folder/name, PUBLIC/name)
        assert digest(folder/name) == digest(PUBLIC/name)


def compose(folder: Path, *, tower_brim_mm: float = plate94.previous.TOWER_BRIM_MM) -> Path:
    # Keep the checked R84 holder orientation, breakaway feet and slower rear-stop layers.
    with patch.object(kit, "PARTS", {n: kit.PARTS[n] for n in NAMES}):
        kit.layout(folder)
    layout = folder / "layout.3mf"
    frame = read(layout.with_suffix(".frame.json"))
    parts = frame["parts"]
    with ZipFile(layout) as z:
        files = {k: z.read(k) for k in z.namelist()}
    model, config, ranges = [ET.fromstring(files[k]) for k in (kit.MODEL, kit.OPTIONS, kit.RANGES)]
    resources = model.find(tag("resources"))
    build = model.find(tag("build"))
    plate = config.find("plate")
    kit.value(plate, "plater_name", TITLE)
    options = json.loads(files["Metadata/project_settings.config"])
    options["prime_tower_brim_width"] = str(tower_brim_mm)
    files["Metadata/project_settings.config"] = json.dumps(options, indent=2).encode()
    objects = {o.get("id"): o for o in resources}
    owners = {kit.owner_name(o): o for o in config.findall("object")}
    holder, = list(build)
    assert holder.get("objectid") == owners[HOLDER].get("id")
    core, pads = objects[holder.get("objectid")].find(tag("components"))
    xf = np.asarray(parts[HOLDER]["assembly_to_machine"])
    xf[:3, 3] -= np.asarray(holder.get("transform").split()[9:], float)
    shape = d.h.h22.read(SOURCE).transform(xf[:3])
    original = objects[core.get("objectid")]
    foot = decode(objects[pads.get("objectid")])
    for mid in (.1, .3):
        bonds = lambda body: sorted(p.area() for p in (body.slice(mid) ^ foot.slice(mid)).decompose())
        assert len(bonds(shape)) == 6 and np.allclose(bonds(shape), bonds(decode(original)), atol=.004)
    resources.remove(original)
    resource(resources, tag, int(core.get("objectid")), HOLDER, shape)
    parts[HOLDER].update(source=os.path.relpath(SOURCE, PUBLIC), source_sha256=digest(SOURCE))
    ET.register_namespace("", tag("")[1:-1])
    for key, tree in ((kit.MODEL, model), (kit.OPTIONS, config), (kit.RANGES, ranges)):
        files[key] = ET.tostring(tree, encoding="utf-8", xml_declaration=True)
    with ZipFile(layout, "w", ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    write(layout.with_suffix(".frame.json"), frame)
    embed(layout)
    return layout


def d7_example() -> list:
    # R83 omitted D7. Add an independent outboard lane beside the existing D8 example,
    # without relabelling switch positions or claiming a measured solder/bend envelope.
    with patch.object(wiring83, "ACTIVE", wiring83.ACTIVE | {"D7"}):
        route = wiring83.routes()[0]["D7"]
    for i, (_, y, z) in enumerate(route[3:], 3):
        route[i] = (6.25, y, z)
    return route


def check(folder: Path, spaces: dict, *, tower_brim_mm: float = plate94.previous.TOWER_BRIM_MM) -> dict:
    archive = folder / kit.ARCHIVE
    frame = read(folder / "layout.frame.json")
    receipt = read(archive.with_suffix(".native.json"))
    assert receipt["archive_sha256"] == digest(archive) and receipt["return_code"] == 0
    assert not receipt["plates"][0]["warning_message"]
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    assert frame["layout_sha256"] == digest(folder / "layout.3mf")
    assert set(frame["parts"]) == NAMES
    for row in frame["parts"].values():
        assert digest((PUBLIC/row["source"]).resolve()) == row["source_sha256"]
    with ZipFile(archive) as z:
        program = z.read("Metadata/plate_1.gcode")
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        owners = plate.findall("object")
        assert len(owners) == 1 and {o.get("name") for o in owners} == NAMES
        assert all(o.get("skipped") == "false" for o in owners)
        filament, = plate.findall("filament")
        assert filament.get("type") == "PETG" and filament.get("used_for_support") == "false"
        cfg = json.loads(z.read("Metadata/project_settings.config"))
        assert cfg["printer_model"] == "Bambu Lab A1 mini" and cfg["nozzle_diameter"] == ["0.4"]
        assert cfg["curr_bed_type"] == "Textured PEI Plate" and float(cfg["layer_height"]) == .2
        assert float(cfg["prime_tower_brim_width"]) == tower_brim_mm
    v.audit(archive, folder/"layout.3mf", folder/"separation-and-machine.json", NAMES)
    bases = v.bases(archive)
    write(folder/"bases.json", bases)
    assert set(bases["parts"]) == NAMES | {"wipe_tower"}
    v.verify(bases, minimum_base_mm2={HOLDER:1458, "wipe_tower":1200})
    assert bases["tower"]["minimum_other_part_gap_first_two_layers_mm"] > 3
    layers = v.inspect(archive)
    write(folder/"layers.json", layers)
    assert set(layers["parts"]) == NAMES and not layers["native_support_moves"]
    assert all(not r["completely_unsupported_starts"] for r in layers["parts"].values())
    print("Checking structural sections", flush=True)
    with patch.object(sections84.d, "OUT", OUT):
        sections84.inspect(folder)
    print("Checking working spaces", flush=True)
    routes84.check(folder, spaces)
    interfaces = fittings(folder, frame["parts"])
    write(folder/"interfaces.json", interfaces)
    return dict(archive_sha256=digest(archive), gcode_sha256=sha256(program).hexdigest(),
                filament=filament.attrib, holder_routes=len(spaces), minimum_gap_mm=bases["minimum_base_gap_mm"],
                proofs={f.name:digest(f) for f in folder.glob("*.json") if f.name not in ("review.json","print-only.json","layout.frame.json")})


def fittings(folder: Path, frames: dict) -> dict:
    archive = folder/kit.ARCHIVE
    points, labels = fitkit.read_native(archive)
    holder = d.h.h22.read(SOURCE).transform(np.asarray(frames[HOLDER]["assembly_to_machine"])[:3])
    normal = ~np.isin(points[:, 5], [i for i, role in enumerate(labels) if role in ("Skirt", "Prime tower")])
    bases = [points[normal & np.isclose(points[:, 7], z)] for z in (.2, .4)]
    ties = pad_perimeter(bases, holder, offset=.35)
    assert 1.9 < ties["section_mm2"] < 2.4 and len(ties["layers"][0]["crossings"]) == 6
    return dict(archive_sha256=digest(archive), holder_ties=ties)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
