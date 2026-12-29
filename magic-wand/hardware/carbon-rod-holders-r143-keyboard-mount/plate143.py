"""Make an editable prototype plate. Offline only. — GPT-6.3 Astra"""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

import numpy as np
import trimesh

from plate111 import pair, unpack, write, save_frame, metaval
from plate131 import checks
from kit111 import reslice

HERE = Path(__file__).resolve().parent
from keyboard_profile import current
OUT = current.output
PLATE = OUT / "plate"
LAYOUT = PLATE / "layout.3mf"
TEMPLATE = HERE.parent / "carbon-rod-holders-r142-round-plug/exports/qualification.3mf"


def digest(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


def compose(parts: list[Path]) -> Path:
    """Keep the proven A1 mini profile and discard every donor shape and height override. — GPT-6.3 Astra"""
    data, model, options, ranges = unpack(TEMPLATE)
    plate, build = options.find("plate"), model.find("{*}build")
    resources = model.find("{*}resources")
    obj = options.find("object")
    instance = plate.find("model_instance")
    item = build[0]
    assert obj.get("id") == item.get("objectid") == metaval(instance, "object_id")
    skin = resources.find("{*}object[@id='%s']" % obj.find("part").get("id"))
    group = resources.find("{*}object[@id='%s']" % obj.get("id"))
    assert metaval(obj, "enable_support") == "0" and metaval(obj, "brim_type") == "no_brim"
    for root, tag in [(plate, "model_instance"), (options, "object"), (resources, "{*}object"),
                      (build, "{*}item"), (options.find("assemble"), "assemble_item"), (ranges, "object")]:
        for old in root.findall(tag):
            root.remove(old)
    pair.put(plate, "plater_name", f"{current.revision} · Keyboard mount · Fit test")
    meshes = [trimesh.load_mesh(path) for path in parts]
    assert len(meshes) == 2
    # Keep this one row behind the timelapse tower. A larger revision must be repacked.
    gap = 9.
    span = sum(mesh.extents[0] for mesh in meshes) + gap * (len(meshes) - 1)
    cursor = (180 - span) / 2
    assert cursor > 5
    frame = {"names": [], "parts": {}, "profile_source_sha256": digest(TEMPLATE)}
    for index, (source, mesh) in enumerate(zip(parts, meshes, strict=True)):
        name = source.name.removesuffix("-print.stl")
        assert mesh.is_volume and mesh.body_count == 1 and abs(mesh.bounds[0, 2]) < .001, name
        assert mesh.extents[1] < 96 and mesh.extents[2] < 176
        position = np.eye(4)
        position[:3, 3] = (cursor - mesh.bounds[0, 0], 124 - mesh.bounds[:, 1].mean(), -mesh.bounds[0, 2])
        cursor += mesh.extents[0] + gap
        leaf_id, parent_id = str(current.number*10 + 2*index), str(current.number*10 + 2*index + 1)
        owner, part, parent, place, link = map(deepcopy, (obj, skin, group, item, instance))
        leaf, = owner.findall("part")
        for record, metadata, number in [(part, leaf, leaf_id), (parent, owner, parent_id)]:
            record.set("id", number)
            metadata.set("id", number)
            pair.put(metadata, "name", name)
            if record.get("name"):
                record.set("name", name)
        parent.find("{*}components/{*}component").set("objectid", leaf_id)
        pair.replace(part.find("{*}mesh"), mesh, model.tag.split("}")[0]+"}")
        resources.extend((part, parent))
        place.set("objectid", parent_id)
        place.set("transform", " ".join(map(str, position[:3].T.flatten())))
        build.append(place)
        for key in ("object_id", "identify_id"):
            pair.put(link, key, parent_id)
        plate.append(link)
        options.insert(index, owner)
        # Retain an explicit layer range in both Studio exports for the shared verifier.
        block = ET.SubElement(ranges, "object", id=str(index+1))
        band = ET.SubElement(block, "range", min_z="0.4", max_z="0.8")
        ET.SubElement(band, "option", opt_key="layer_height").text="0.2"
        frame["names"].append(name)
        frame["parts"][name] = dict(source="../"+source.name, source_sha256=digest(source),
                                     print_to_machine=position.tolist(), volume_mm3=round(mesh.volume, 3))
    PLATE.mkdir(exist_ok=True)
    write(PLATE, data, model, options, ranges, frame)
    save_frame(LAYOUT, frame)
    # Slicing the same source twice should leave the editable archive byte-identical.
    with ZipFile(LAYOUT) as archive:
        members = {key: archive.read(key) for key in archive.namelist()}
    with ZipFile(LAYOUT, "w") as archive:
        for key, value in members.items():
            archive.writestr(ZipInfo(key), value, compress_type=ZIP_DEFLATED, compresslevel=6)
    frame["layout_sha256"] = digest(LAYOUT)
    LAYOUT.with_suffix(".frame.json").write_text(json.dumps(frame, indent=2) + "\n")
    checks.NAMES = frame["names"]
    checks.check_layout(LAYOUT)
    return LAYOUT


if __name__ == "__main__":
    guide = json.loads((OUT / "assembly-guide.json").read_text())
    project = compose([OUT / (key + "-print.stl") for key in guide["print_components"]["keyboard"]])
    if len(sys.argv) > 1:
        folder = Path(sys.argv[1]).resolve()
        first = reslice(project, folder / "primary")
        reslice(first, folder / "reopened")
