"""Select the eight checked companion objects from the editable R100 two-tab project."""
import hashlib
import json
import os
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

from inventory100 import EXPECTED, inventory, metaval

ACCESSORIES = tuple(name for name in EXPECTED if name != "Key_Carrier")


def select_accessories(source, frame, out):
    model = "3D/3dmodel.model"
    config = "Metadata/model_settings.config"
    layers = "Metadata/layer_config_ranges.xml"
    settings = "Metadata/project_settings.config"
    with ZipFile(source) as archive:
        files = {name: archive.read(name) for name in archive.namelist()}
    m, c, r = [ET.fromstring(files[key]) for key in (model, config, layers)]
    profile = json.loads(files[settings])
    ns = m.tag.partition("}")[0] + "}"
    build = m.find(ns + "build")
    resources = m.find(ns + "resources")
    carrier = next(
        o for o in c.findall("object") if metaval(o, "name") == "Key_Carrier"
    )
    key = carrier.get("id")
    original_order = [o.get("objectid") for o in build]
    if original_order[0] != key:
        raise ValueError("Unexpected source object order")
    dead = {key, *(p.get("id") for p in carrier.findall("part"))}
    for res in list(resources):
        if res.get("id") in dead:
            resources.remove(res)
    build.remove(build[0])
    c.remove(carrier)
    plate = c.find("plate")
    plate.remove(
        next(
            i for i in plate.findall("model_instance") if metaval(i, "object_id") == key
        )
    )
    for i in list(c.find("assemble")):
        if i.get("object_id") == key:
            c.find("assemble").remove(i)
    # Bambu assigns layer-range records by one-based build index, independently of mesh IDs.
    # Shift the accessory indices with their owners so the paddle retains its bridge settings.
    for obj in list(r):
        ordinal = int(obj.get("id"))
        if original_order[ordinal - 1] == key:
            r.remove(obj)
        else:
            obj.set("id", str(ordinal - 1))
    plate.find("metadata[@key='plater_name']").set(
        "value", "R100 touch hinge and eight accessories"
    )
    # This plate ends at 9.8 mm. Narrow the camera tower rim again for cooled release.
    profile["prime_tower_brim_width"] = "6"
    inventory(m, c, profile, expected=ACCESSORIES)
    ET.register_namespace("", ns[1:-1])
    for name, root in [(model, m), (config, c), (layers, r)]:
        files[name] = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    files[settings] = json.dumps(profile, indent=2).encode()
    layout = out / "layout.3mf"
    with ZipFile(layout, "w", ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    kept = {}
    for name in ACCESSORIES:
        part = frame["parts"][name]
        path = (source.parent / part["source"]).resolve(strict=True)
        if hashlib.sha256(path.read_bytes()).hexdigest() != part["source_sha256"]:
            raise ValueError(f"{name} donor mesh has changed")
        kept[name] = {**part, "source": os.path.relpath(path, out)}
    (out / "layout.frame.json").write_text(
        json.dumps(
            {
                "parts": kept,
                "layout_sha256": hashlib.sha256(layout.read_bytes()).hexdigest(),
            },
            indent=2,
        )
        + "\n"
    )
