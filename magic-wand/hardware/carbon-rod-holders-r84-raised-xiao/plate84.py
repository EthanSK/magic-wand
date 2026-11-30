"""Prepare the single changed XIAO holder with six easy-release ties on the checked R83 tray. — GPT-6.2 Astra"""
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED
import sys
import numpy as np
from design84 import HERE, OUT, HOLDER, LIFT, REAR_FACE_Y, FRONT_Y, r83, h
from plate83 import MODEL, SETTINGS, RANGES, read, write
from plate52 import tag, decode, resource, value
from plate_preview import embed
from strap83 import first_strap_layers


def digest(p):
    return sha256(Path(p).read_bytes()).hexdigest()


def layout(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    source = r83.OUT / "layout.3mf"
    previous = read(r83.OUT / "layout.frame.json")
    assert digest(source) == previous["layout_sha256"]
    with ZipFile(source) as donor:
        files = {n: donor.read(n) for n in donor.namelist()}
    model, settings, ranges = [ET.fromstring(files[n]) for n in (MODEL, SETTINGS, RANGES)]
    owner = next(
        n for n in settings.findall("object") if n.find("metadata[@key='name']").get("value") == HOLDER
    )
    oid = owner.get("id")
    resources = model.find(tag("resources"))
    build = model.find(tag("build"))
    assembly = resources.find(f"{tag('object')}[@id='{oid}']")
    permanent, pads = [c.get("objectid") for c in assembly.find(tag("components"))]
    originals = {i: resources.find(f"{tag('object')}[@id='{i}']") for i in (permanent, pads)}
    old, pad = (decode(originals[i]) for i in (permanent, pads))
    native_file = OUT / f"{HOLDER}-SOURCE-REQUIRES-PREPARATION.stl"
    shape = h.h22.read(native_file)
    # Every R83 shoulder now stands 3.30 mm higher over the rod. The four independent feet
    # follow the permanent shoulder contacts, leaving the same six locally narrow breaks.
    fixed_pad = pad.translate((0, LIFT, 0))
    sections = []
    for z in (0.10, 0.30):
        prior = sorted(p.area() for p in (old.slice(z) ^ pad.slice(z)).decompose())
        now = sorted(p.area() for p in (shape.slice(z) ^ fixed_pad.slice(z)).decompose())
        assert len(now) == len(prior) == 6 and np.allclose(prior, now, atol=0.004), (z, prior, now)
        sections.append(dict(layer_mid_mm=z, individual_foot_contacts_mm2=now))
    for n in list(resources):
        if n is not assembly:
            resources.remove(n)
    resource(resources, tag, int(permanent), HOLDER, shape)
    resource(resources, tag, int(pads), "Four removable feet", fixed_pad)
    index = next(i for i, n in enumerate(build, 1) if n.get("objectid") == oid)
    for n in list(build):
        if n.get("objectid") != oid:
            build.remove(n)
    for n in settings.findall("object"):
        if n is not owner:
            settings.remove(n)
    plate = settings.find("plate")
    for inst in plate.findall("model_instance"):
        if inst.find("metadata[@key='object_id']").get("value") != oid:
            plate.remove(inst)
    value(plate, "plater_name", "R84 raised XIAO holder")
    for n in list(ranges):
        if int(n.get("id")) != index:
            ranges.remove(n)
    obj = list(ranges)[0]
    obj.set("id", "1")
    # Native speed options apply to the first two layers of each new rear PCB stop,
    # preserving the same recipe on the rest of the holder and the timelapse tower.
    low, high, options = first_strap_layers(FRONT_Y - REAR_FACE_Y)
    span = ET.SubElement(obj, "range", min_z=low, max_z=high)
    for k, val in options.items():
        ET.SubElement(span, "option", opt_key=k).text = val
    ET.register_namespace("", tag("")[1:-1])
    for key, node in ((MODEL, model), (SETTINGS, settings), (RANGES, ranges)):
        files[key] = ET.tostring(node, encoding="utf-8", xml_declaration=True)
    target = folder / "layout.3mf"
    with ZipFile(target, "w", ZIP_DEFLATED) as arc:
        for key, data in files.items():
            arc.writestr(key, data)
    frame = previous["parts"][HOLDER].copy()
    src = OUT / f"{HOLDER}-assembly.stl"
    frame.update(source=src.name, source_sha256=digest(src))
    design = read(OUT / "raised84.json")["parts"][HOLDER]
    base = read(r83.OUT / "wired83.json")["parts"][HOLDER]
    assert (
        np.allclose(base["print_to_assembly"], design["print_to_assembly"])
        and digest(native_file) == design["stl_sha256"]
    )
    framing = dict(
        parts={HOLDER: frame}, layout_sha256=digest(target), pad_bonds=sections, donor_sha256=digest(source)
    )
    write(folder / "layout.frame.json", framing)
    embed(target)
    framing["layout_sha256"] = digest(target)
    write(folder / "layout.frame.json", framing)


if __name__ == "__main__":
    layout(Path(sys.argv[1]))
