"""Prepare nine key-holder pieces at their verified poses, with gentle motion on the two small pin clips. — GPT-6.2 Astra"""
from pathlib import Path
import os
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "complete-kit"))
import kit84 as kit

EXPORTS = HERE / "exports"
EXCLUDE = {"XIAO_Rod_Holder", "XIAO_Near_Keeper", "Cable_Clip_12_Wire"}
NAMES = tuple(k for k in kit.PARTS if k not in EXCLUDE)
CLIPS = ("Pin_Clip", "Pin_Clip_Spare")
ARCHIVE_NAME = "R84-Nine-Key-Holder-Parts-No-XIAO-A1-mini-PETG-print-only.3mf"
# Keep the distinct slower first layer. Above it, 35 mm/s is the existing outer-wall rate. — GPT-6.2 Astra
CLIP_SPEEDS = {
    key: "35"
    for key in (
        "inner_wall_speed",
        "outer_wall_speed",
        "gap_infill_speed",
        "top_surface_speed",
    )
}
CLIP_ACCEL = {
    key: "500"
    for key in (
        "default_acceleration",
        "outer_wall_acceleration",
        "inner_wall_acceleration",
        "top_surface_acceleration",
    )
}


def layout(folder):
    folder.mkdir(parents=True, exist_ok=True)
    donor = kit.EXPORTS / "layout.3mf"
    frame = kit.read(kit.EXPORTS / "layout.frame.json")
    assert frame["layout_sha256"] == kit.digest(donor)
    with ZipFile(donor) as original:
        files = {name: original.read(name) for name in original.namelist()}
    model, config, ranges = (
        ET.fromstring(files[k]) for k in (kit.MODEL, kit.OPTIONS, kit.RANGES)
    )
    resources, build, plate = (
        model.find(kit.tag("resources")),
        model.find(kit.tag("build")),
        config.find("plate"),
    )
    owners = config.findall("object")
    for i, owner in enumerate(owners, 1):
        name = kit.owner_name(owner)
        id = owner.get("id")
        if name in EXCLUDE:
            parent = resources.find(f"{kit.tag('object')}[@id='{id}']")
            for ref in parent.find(kit.tag("components")):
                node = resources.find(
                    f"{kit.tag('object')}[@id='{ref.get('objectid')}']"
                )
                assert node is not None
                resources.remove(node)
            resources.remove(parent)
            config.remove(owner)
            build.remove(build.find(f"{kit.tag('item')}[@objectid='{id}']"))
            for inst in plate.findall("model_instance"):
                if inst.find("metadata[@key='object_id']").get("value") == id:
                    plate.remove(inst)
            band = ranges.find(f"object[@id='{i}']")
            if band is not None:
                ranges.remove(band)
        if name in CLIPS:
            for key, value in CLIP_ACCEL.items():
                item = owner.find(f"metadata[@key='{key}']")
                if item is None:
                    item = ET.Element("metadata", key=key)
                    owner.insert(len(owner.findall("metadata")), item)
                item.set("value", value)
            assert ranges.find(f"object[@id='{i}']") is None
            obj = ET.SubElement(ranges, "object", id=str(i))
            band = ET.SubElement(obj, "range", min_z=".2", max_z="1.2")
            for key, val in dict(
                layer_height="0.2", **CLIP_SPEEDS, **CLIP_ACCEL
            ).items():
                ET.SubElement(band, "option", opt_key=key).text = val
    assert [kit.owner_name(o) for o in config.findall("object")] == list(NAMES)
    kit.value(plate, "plater_name", "R84 nine key holder parts - no XIAO")
    ET.register_namespace("", kit.tag("")[1:-1])
    for key, node in ((kit.MODEL, model), (kit.OPTIONS, config), (kit.RANGES, ranges)):
        files[key] = ET.tostring(node, encoding="utf-8", xml_declaration=True)
    target = folder / "layout.3mf"
    with ZipFile(target, "w", ZIP_DEFLATED) as z:
        for key, data in files.items():
            z.writestr(key, data)
    frame["parts"] = {n: frame["parts"][n] for n in NAMES}
    for row in frame["parts"].values():
        row["source"] = os.path.relpath(kit.EXPORTS / row["source"], EXPORTS)
    frame.update(
        layout_sha256=kit.digest(target), complete_layout_sha256=kit.digest(donor)
    )
    kit.write(target.with_suffix(".frame.json"), frame)
    kit.embed(target)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
