"""Compose the twelve installed pieces from the checked print layouts, with their individual bases. — GPT-6.2 Astra"""
import json
import os
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

from plate52 import digest, tag, value
from plate_preview import embed

HERE = Path(__file__).resolve().parent
EXPORTS = HERE / "exports"
HARDWARE = HERE.parent.parent
DONORS = {
    "paddle": HARDWARE
    / "carbon-rod-holders-r78-low-battery"
    / "exports"
    / "print-mechanisms",
    "keys": HARDWARE / "carbon-rod-holders-r81-breakaway-base" / "exports",
    "fittings": HARDWARE / "carbon-rod-holders-r83-wired-xiao" / "exports",
    "raised": HERE.parent / "wide-base" / "exports",
}
# Native machine translations in millimetres, preserving every donor's orientation. — GPT-6.2 Astra
PARTS = {
    "Key_Carrier": ("keys", 0, 0),
    "Touch_Paddle": ("paddle", 0, -107),
    "OP1_Lid_Stop": ("fittings", 0, 0),
    "Pin_Clip": ("fittings", 0, 114),
    "Pin_Clip_Spare": ("fittings", 0, 114),
    "DFR_Clip_Left": ("keys", 10, 50),
    "DFR_Clip_Right": ("keys", 66, 60),
    "Hinge_Pin": ("keys", -31, 57),
    "DFR_Post_Bar": ("keys", -84, 82),
    "XIAO_Rod_Holder": ("raised", 0, 0),
    "XIAO_Near_Keeper": ("fittings", 0, 0),
    "Cable_Clip_12_Wire": ("fittings", 5, 0),
}
PRINT = "R84-Complete-Wand-Holder-Kit-A1-mini-PETG-print-only.3mf"
MODEL = "3D/3dmodel.model"
OPTIONS = "Metadata/model_settings.config"
RANGES = "Metadata/layer_config_ranges.xml"
ARCHIVE = "OP1-hinge.gcode.3mf"


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n")


def owner_name(node):
    return node.find("metadata[@key='name']").get("value")


def layout(folder):
    folder.mkdir(parents=True, exist_ok=True)
    with ZipFile(DONORS["raised"] / "layout.3mf") as template:
        files = {key: template.read(key) for key in template.namelist()}
    model, config, ranges = (ET.fromstring(files[k]) for k in (MODEL, OPTIONS, RANGES))
    resources, build = model.find(tag("resources")), model.find(tag("build"))
    resources.clear()
    build.clear()
    ranges.clear()
    for owner in config.findall("object"):
        config.remove(owner)
    plate = config.find("plate")
    for node in plate.findall("model_instance"):
        plate.remove(node)
    value(plate, "plater_name", "R84 complete wand holder kit")
    frames = {}
    donors = {}
    next_id = 1
    for index, (name, (group, dx, dy)) in enumerate(PARTS.items(), 1):
        source_dir = DONORS[group]
        source = source_dir / "layout.3mf"
        record = read(source.with_suffix(".frame.json"))
        donors[group] = digest(source)
        assert record["layout_sha256"] == donors[group]
        with ZipFile(source) as donor:
            m, c, r = (ET.fromstring(donor.read(k)) for k in (MODEL, OPTIONS, RANGES))
        obj = next(o for o in c.findall("object") if owner_name(o) == name)
        old = obj.get("id")
        builds = list(m.find(tag("build")))
        which, item = next(
            (i, v) for i, v in enumerate(builds, 1) if v.get("objectid") == old
        )
        nodes = {n.get("id"): n for n in m.find(tag("resources"))}
        parent = nodes[old]
        remap = {}
        for ref in parent.find(tag("components")):
            original = ref.get("objectid")
            child = nodes[original]
            assert child.find(tag("mesh")) is not None
            remap[original] = str(next_id)
            next_id += 1
            child.set("id", remap[original])
            ref.set("objectid", remap[original])
            resources.append(child)
        for part in obj.findall("part"):
            part.set("id", remap[part.get("id")])
        new = str(next_id)
        next_id += 1
        parent.set("id", new)
        resources.append(parent)
        obj.set("id", new)
        config.insert(index - 1, obj)
        item.set("objectid", new)
        xf = item.get("transform").split()
        xf[9], xf[10] = str(float(xf[9]) + dx), str(float(xf[10]) + dy)
        item.set("transform", " ".join(xf))
        build.append(item)
        inst = ET.SubElement(plate, "model_instance")
        for key, val in [
            ("object_id", new),
            ("instance_id", "0"),
            ("identify_id", new),
        ]:
            ET.SubElement(inst, "metadata", key=key, value=val)
        for band in r.findall(f"object[@id='{which}']"):
            band.set("id", str(index))
            ranges.append(band)
        frame = record["parts"][name]
        base = source_dir
        if group == "paddle":
            base = source_dir.parent
        if group == "raised":
            base = HERE.parent / "exports"
        mesh = (base / frame["source"]).resolve()
        assert digest(mesh) == frame["source_sha256"]
        frame["source"] = os.path.relpath(mesh, EXPORTS)
        frame["assembly_to_machine"][0][3] += dx
        frame["assembly_to_machine"][1][3] += dy
        frames[name] = frame
    ET.register_namespace("", tag("")[1:-1])
    for key, node in [(MODEL, model), (OPTIONS, config), (RANGES, ranges)]:
        files[key] = ET.tostring(node, encoding="utf-8", xml_declaration=True)
    target = folder / "layout.3mf"
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        for key, data in files.items():
            archive.writestr(key, data)
    write(
        target.with_suffix(".frame.json"),
        dict(parts=frames, donor_layout_sha256=donors, layout_sha256=digest(target)),
    )
    embed(target)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
