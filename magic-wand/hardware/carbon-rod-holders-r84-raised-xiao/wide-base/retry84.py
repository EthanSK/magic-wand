"""Prepare a separate, wider set of four removable feet for the unchanged R84 holder. — GPT-6.2 Astra"""
from copy import deepcopy
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED
import sys


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from design84 import HOLDER, OUT
from plate84 import MODEL, SETTINGS, RANGES, decode, digest, embed, read, resource, tag, value, write
from solid_pad_plate import solid_pads

DISTANCE = 8.0
PRINT = "R84-Raised-XIAO-Wide-Base-A1-mini-PETG-print-only.3mf"


def layout(folder):
    folder.mkdir(exist_ok=True, parents=True)
    source = OUT / "layout.3mf"
    frame = read(OUT / "layout.frame.json")
    assert digest(source) == frame["layout_sha256"]
    with ZipFile(source) as original:
        files = {key: original.read(key) for key in original.namelist()}
    model = ET.fromstring(files[MODEL])
    settings = ET.fromstring(files[SETTINGS])
    assembly = settings.find("object")
    assert len(settings.findall("object")) == 1
    assert assembly.find("metadata[@key='name']").get("value") == HOLDER
    resources = model.find(tag("resources"))
    parent = resources.find(f"{tag('object')}[@id='{assembly.get('id')}']")
    core_ref, pad_ref = parent.find(tag("components"))
    assert core_ref.get("transform") is None and pad_ref.get("transform") is None
    node = lambda ref: resources.find(f"{tag('object')}[@id='{ref.get('objectid')}']")
    core_node, pad_node = node(core_ref), node(pad_ref)
    original_core_xml = ET.tostring(core_node)
    core, old = decode(core_node), decode(pad_node)
    new = solid_pads(old, core, DISTANCE, HOLDER)
    assert len(new.decompose()) == 4
    before_necks = []
    areas = []
    for mid in (0.10, 0.30):
        core_layer = core.slice(mid)
        before, after = old.slice(mid), new.slice(mid)
        old_contact = before ^ core_layer
        new_contact = after ^ core_layer
        assert len(old_contact.decompose()) == len(new_contact.decompose()) == 6
        assert (new_contact - old_contact).area() + (old_contact - new_contact).area() < 0.001
        areas.append(
            {
                "layer_mid_mm": mid,
                "old_total_mm2": (core_layer + before).area(),
                "new_total_mm2": (core_layer + after).area(),
                "old_pads_mm2": before.area(),
                "new_pads_mm2": after.area(),
            }
        )
        before_necks.append(sorted(row.area() for row in new_contact.decompose()))
    assert new.bounding_box()[5] < 0.401
    resources.remove(pad_node)
    resource(resources, tag, int(pad_ref.get("objectid")), "Four wider removable feet", new)
    assert ET.tostring(core_node) == original_core_xml
    plate = settings.find("plate")
    value(plate, "plater_name", "R84 raised XIAO holder wide base")
    # The larger plate changes the phase of straight top fill. On layer four
    # it can miss the interior of one small front PCB stop altogether. Concentric
    # top fill puts a road inside each perimeter, independent of the pattern origin.
    ranges = ET.fromstring(files[RANGES])
    owner = ranges.find("object")
    preceding = next(row for row in owner if row.get("min_z") == "0.4" and row.get("max_z") == "0.8")
    front_stops = deepcopy(preceding)
    preceding.set("max_z", "0.6")
    front_stops.set("min_z", "0.6")
    ET.SubElement(front_stops, "option", opt_key="top_surface_pattern").text = "concentric"
    owner.insert(list(owner).index(preceding) + 1, front_stops)
    ET.register_namespace("", tag("")[1:-1])
    for name, root in ((MODEL, model), (SETTINGS, settings), (RANGES, ranges)):
        files[name] = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    target = folder / "layout.3mf"
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        for key, data in files.items():
            archive.writestr(key, data)
    frame = deepcopy(frame)
    frame["layout_sha256"] = digest(target)
    frame["donor_sha256"] = digest(source)
    frame["conditional_wider_feet"] = dict(
        extension_mm=DISTANCE,
        height_mm=0.4,
        feet=4,
        common_tie_areas_mm2=before_necks,
        areas=areas,
        permanent_assembly_sha256=digest(OUT / frame["parts"][HOLDER]["source"]),
    )
    write(folder / "layout.frame.json", frame)
    embed(target)
    print("Four feet, six identical ties.", areas[0], flush=True)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
